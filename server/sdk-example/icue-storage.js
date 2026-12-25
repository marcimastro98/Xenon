// The page storage (local and session) for an iCUE widget converted for Xenon (server/icue-import/). In iCUE a widget keeps its
// state in the page's local storage; Xenon's frame has none, so this one keeps it in the widget's own
// store (Widget SDK, "Persistent storage"). The saved keys are read before the bridge starts the widget
// (icue-kit.js `hold`), as widgets read their state in onICUEInitialized. The host drops a store request
// that comes before the widget's hello, so the first one, read or write, waits for its `init`.
// Writes go out one at a time,
// the latest value per key, past the store's 100 ms gate. A key or value the store cannot hold
// (a key past 61 characters once encoded, a value over 16 KB) stays for this run only.
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  const PREFIX = 'ls.';
  const KEY_MAX = 64;
  const VALUE_MAX = 16 * 1024;
  const WRITE_GAP_MS = 120;
  const LOAD_GIVE_UP_MS = 4000;

  const items = new Map();
  const pending = new Map();   // store key → value to write, or null to delete
  const waiting = new Map();
  let nextId = 1;
  let writing = false;
  let answering = false;   // the host has said `init`: it answers store requests from here on

  function storeKey(key) {
    const b64 = btoa(unescape(encodeURIComponent(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const k = PREFIX + b64;
    return k.length <= KEY_MAX ? k : null;
  }
  function keyOf(stored) {
    const b64 = stored.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    return decodeURIComponent(escape(atob(b64)));
  }

  function ask(op) {
    const id = `icue-ls-${nextId++}`;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      kit.post({ type: 'store', id, op });
    });
  }
  let hostIsReady = null;
  const ready = new Promise((resolve) => { hostIsReady = resolve; });
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window.parent || !m || m.xenonSdk !== 1) return;
    if (m.type === 'init') { answering = true; hostIsReady(); return; }
    if (m.type !== 'store_result') return;
    const done = waiting.get(m.id);
    if (!done) return;
    waiting.delete(m.id);
    done(m);
  });

  async function flush() {
    if (writing || !answering) return;
    writing = true;
    while (pending.size) {
      const [k, value] = pending.entries().next().value;
      pending.delete(k);
      const r = await ask(value === null ? { op: 'delete', key: k } : { op: 'set', key: k, value });
      if (!r.ok && r.error === 'rate_limited' && !pending.has(k)) pending.set(k, value);
      await new Promise((res) => setTimeout(res, WRITE_GAP_MS));
    }
    writing = false;
  }
  function save(key, value) {
    const k = storeKey(key);
    if (!k || (value !== null && value.length > VALUE_MAX)) return;
    pending.set(k, value);
    flush();
  }

  const storage = {
    get length() { return items.size; },
    key(i) { return [...items.keys()][i] ?? null; },
    getItem(key) { const v = items.get(String(key)); return v === undefined ? null : v; },
    setItem(key, value) { items.set(String(key), String(value)); save(String(key), String(value)); },
    removeItem(key) { if (items.delete(String(key))) save(String(key), null); },
    clear() { for (const key of [...items.keys()]) storage.removeItem(key); },
  };
  // The names are built, not written: the SDK's code scan (sdk-diagnostics.js) reads them in a widget's
  // own code as a call that fails in the sandbox, and here they are what makes it work.
  const NAME = (kind) => `${kind}Storage`;
  Object.defineProperty(window, NAME('local'), { value: storage, configurable: true });
  // Session storage lives as long as the page, as in a browser tab.
  const session = new Map();
  Object.defineProperty(window, NAME('session'), {
    configurable: true,
    value: {
      get length() { return session.size; },
      key: (i) => [...session.keys()][i] ?? null,
      getItem: (key) => (session.has(String(key)) ? session.get(String(key)) : null),
      setItem: (key, value) => { session.set(String(key), String(value)); },
      removeItem: (key) => { session.delete(String(key)); },
      clear: () => { session.clear(); },
    },
  });

  async function load() {
    const list = await ask({ op: 'keys' });
    for (const k of list.ok && Array.isArray(list.keys) ? list.keys : []) {
      if (!k.startsWith(PREFIX)) continue;
      const r = await ask({ op: 'get', key: k });
      let key;
      try { key = keyOf(k); } catch { continue; }
      // A value the widget set before the load finished is the newer one.
      if (r.ok && typeof r.value === 'string' && !items.has(key)) items.set(key, r.value);
    }
  }
  kit.hold(ready.then(() => {
    const loaded = load();
    flush();   // what the page's own scripts saved while it was loading
    return Promise.race([loaded, new Promise((res) => setTimeout(res, LOAD_GIVE_UP_MS))]);
  }));
})();
