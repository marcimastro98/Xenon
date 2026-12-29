// The same widget on two screens. What a widget saves is read only as it starts, so a change made on
// another screen starts it again here. Two copies that keep saving by themselves would then restart
// each other for ever (that shipped in v4.6.1): every guard below is there for that. A change waits its
// turn and is not lost; the one exception is ECHO_MS.
'use strict';

(() => {
  // A burst of saves is one restart.
  const SETTLE_MS = 400;
  // After a restart, what the widget saves as it starts is stored but not announced. Short on purpose:
  // an edit made in here reaches the other screens only when it is saved again.
  const QUIET_MS = 4000;
  // At most one restart in this time: a change that arrives sooner waits for it to end.
  const COOLDOWN_MS = 15000;
  // This screen gave the key a new value a moment ago (a song's progress): longer than a one-second
  // beat plus the queue of saves behind it. The two copies are compared once it stops.
  const MOVING_MS = 3000;
  // A widget that stamps the time a few seconds after it starts stamps again after every restart. When a
  // key changed here since the restart comes back during the cooldown, that is either this echo or a
  // person going back and forth: it restarts the widget once in this time, then it is taken for the echo.
  const ECHO_MS = 5 * 60 * 1000;
  // A read of the store that does not answer in this time counts as unknown.
  const HELD_MS = 5000;
  // How long the last value saved here says what this copy shows.
  const SAID_MS = 10000;

  const keyOf = (key) => (typeof key === 'string' ? key.trim() : '');

  // surfaceId: this screen. isMounted(pkgId): it has a live frame here. held(pkgId, key): the stored
  // value now, undefined when unknown. remount(pkgId): start every frame of the widget again.
  function create({ surfaceId, isMounted, held, remount }) {
    const said = new Map();          // pkgId → [{ copy, key, json, at, changedAt }]: what each copy here saved
    const waiting = new Map();       // pkgId → Map(key changed elsewhere, '' = the whole store → heard only in the cooldown?)
    const restartedAt = new Map();   // pkgId → ts
    const changedHere = new Map();   // pkgId → Set of keys this screen changed since that restart
    const echoedAt = new Map();      // pkgId → ts of the last restart for a key of changedHere

    const sinceRestart = (pkgId) => Date.now() - (restartedAt.get(pkgId) ?? -Infinity);

    // Is a save from this widget the echo of its own restart?
    const isQuiet = (pkgId) => sinceRestart(pkgId) < QUIET_MS;

    // What the copies on this screen saved lately. Each speaks for itself: two of them that disagree
    // are not a value that moves.
    const recent = (pkgId) => (said.get(pkgId) || []).filter((it) => Date.now() - it.at < SAID_MS);
    const saidOf = (pkgId, key) => recent(pkgId).filter((it) => it.key === key);

    function saved(pkgId, op, copy) {
      if (op?.op === 'clear') said.delete(pkgId);
      const key = keyOf(op?.key);
      if (!key || (op.op !== 'set' && op.op !== 'delete')) return;
      const now = Date.now();
      const json = JSON.stringify(op.op === 'set' ? op.value : null);
      const list = recent(pkgId);
      const before = list.find((it) => it.copy === copy && it.key === key);
      const changedAt = before?.json === json ? before.changedAt : now;
      said.set(pkgId, [...list.filter((it) => it !== before), { copy, key, json, at: now, changedAt }]);
    }

    // The engine took a save from here, and it was a change.
    function changed(pkgId, op) {
      changedHere.set(pkgId, (changedHere.get(pkgId) || new Set()).add(op.op === 'clear' ? '' : keyOf(op.key)));
    }

    const isMoving = (pkgId, key) => saidOf(pkgId, key).some((it) => Date.now() - it.changedAt < MOVING_MS);

    async function isNews(pkgId, key) {
      if (!saidOf(pkgId, key).length) return true;
      const noAnswer = new Promise((resolve) => { setTimeout(resolve, HELD_MS); });
      const json = JSON.stringify(await Promise.race([held(pkgId, key), noAnswer]));
      return saidOf(pkgId, key).some((it) => it.json !== json);
    }

    const checkIn = (pkgId, ms) => setTimeout(() => check(pkgId), ms);

    async function check(pkgId) {
      const keys = waiting.get(pkgId);
      let news = false;
      for (const [key, cooling] of isMounted(pkgId) ? [...keys] : []) {
        const back = cooling && changedHere.get(pkgId)?.has(key);
        const isEcho = back && Date.now() - (echoedAt.get(pkgId) ?? -Infinity) < ECHO_MS;
        if (!isEcho && isMoving(pkgId, key)) continue;
        keys.delete(key);   // before asking: a change that lands meanwhile is asked again
        news = !isEcho && await isNews(pkgId, key);
        if (news && back) echoedAt.set(pkgId, Date.now());
        if (news) break;
      }
      const mounted = isMounted(pkgId);
      if (mounted && !news && keys.size) { checkIn(pkgId, MOVING_MS); return; }
      waiting.delete(pkgId);
      if (!mounted || !news) return;   // a frame mounted later reads the store by itself
      said.delete(pkgId);
      changedHere.delete(pkgId);
      restartedAt.set(pkgId, Date.now());
      remount(pkgId);
    }

    // SSE `sdk_store`: a store was written, and these widgets read it.
    function onChanged(payload) {
      if (!payload || typeof payload !== 'object') return;
      if (payload.origin && payload.origin === surfaceId) return;   // our own save
      const pkgs = Array.isArray(payload.pkgs) ? payload.pkgs : [payload.pkg];
      for (const pkgId of pkgs.filter(Boolean).map(String)) {
        if (!waiting.has(pkgId)) {
          waiting.set(pkgId, new Map());
          checkIn(pkgId, Math.max(SETTLE_MS, COOLDOWN_MS - sinceRestart(pkgId)));
        }
        const keys = waiting.get(pkgId);
        const key = keyOf(payload.key);
        keys.set(key, keys.get(key) !== false && sinceRestart(pkgId) < COOLDOWN_MS);
      }
    }

    return { saved, changed, isQuiet, onChanged };
  }

  window.CustomWidgetStoreSync = { create };
})();
