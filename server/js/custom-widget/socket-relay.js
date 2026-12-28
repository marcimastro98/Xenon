// A widget's WebSocket to a program on this PC (`localPorts`): the frame has no network, so it asks the
// host with `socket` messages (open, send, close) and the engine holds the socket
// (widget-sdk/local-sockets.js, POST /sdk/socket). What the program sends comes back over SSE
// `sdk_socket` and reaches only the frame that opened that socket, as `socket_event`. While the frame
// is on the page its sockets are confirmed to the engine; a frame that went away has them closed. The
// engine holds what a new socket hears until its first confirmation, sent right after the frame has
// its id, so the frame gets the program's first words too. A large message comes over SSE as a number
// (`ref`) and is taken from the engine here (`take`), so only this page receives it.
(() => {
  'use strict';

  const KEEP_EVERY_MS = 20000;
  // An answer that never comes must not hold what waits behind it.
  const ANSWER_LIMIT_MS = 15000;
  const THIS_PC = ['localhost', '127.0.0.1', '[::1]'];

  /** @typedef {{ entry: any, pkgId: string, post: Function, api: Function, queue: any[], taken: Map<number, any>,
   *   draining: boolean, released: boolean, sending: Promise<any> }} OwnedSocket */
  /** @type {Map<string, OwnedSocket>} */
  const owned = new Map();
  let keepTimer = null;

  const call = (api, body) => api('/sdk/socket', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    // Opening waits for the program, and the engine has its own limits there.
    signal: body.op === 'open' ? undefined : AbortSignal.timeout(ANSWER_LIMIT_MS),
  });

  // The frame hears everything in the order the program said it: while a large message is being
  // taken, what comes after it waits.
  async function drain(socket, s) {
    if (s.draining) return;
    s.draining = true;
    while (s.queue.length) {
      const said = s.queue.shift();
      const got = said.ref === undefined ? said : await large(socket, s, said.ref);
      if (s.released) return;
      if (got) s.post(s.entry, { type: 'socket_event', socket, event: said.event, data: got.data, binary: got.binary === true, reason: said.reason });
    }
    s.draining = false;
  }

  // One request brings everything waiting, so the next ones are often here already. A number that is
  // not among them is a message the engine let go.
  async function large(socket, s, ref) {
    if (!s.taken.has(ref)) {
      const d = await call(s.api, { pkg: s.pkgId, op: 'take', socket });
      for (const m of Array.isArray(d?.messages) ? d.messages : []) s.taken.set(m.ref, m);
    }
    const got = s.taken.get(ref);
    for (const old of s.taken.keys()) if (old <= ref) s.taken.delete(old);
    return got;
  }

  function release(socket, s) {
    owned.delete(socket);
    s.released = true;
    s.queue.length = 0;
  }

  // A socket the engine no longer has (closed while no page heard it) closes in its frame too.
  function forget(sockets) {
    for (const socket of sockets) {
      const s = owned.get(socket);
      if (!s) continue;
      owned.delete(socket);
      s.queue.push({ event: 'close', reason: 'closed' });
      drain(socket, s);
    }
  }

  function confirm(api, pkg, sockets) {
    return call(api, { pkg, op: 'keep', sockets }).then((d) => forget(Array.isArray(d?.gone) ? d.gone : []));
  }

  function keepTick() {
    const byPkg = new Map();
    for (const [socket, s] of owned) {
      if (!s.entry.frame?.isConnected) {
        release(socket, s);
        call(s.api, { pkg: s.pkgId, op: 'close', socket });
        continue;
      }
      if (!byPkg.has(s.pkgId)) byPkg.set(s.pkgId, { api: s.api, sockets: [] });
      byPkg.get(s.pkgId).sockets.push(socket);
    }
    for (const [pkg, { api, sockets }] of byPkg) confirm(api, pkg, sockets);
    if (!owned.size) { clearInterval(keepTimer); keepTimer = null; }
  }

  async function open(entry, grant, msg, post, api, reply) {
    let url = null;
    try { url = new URL(String(msg.url || '')); } catch { /* refused below */ }
    if (url?.protocol !== 'ws:' || !THIS_PC.includes(url.hostname) || !grant.localPorts.includes(Number(url.port))) {
      reply({ ok: false, error: 'port_not_granted' });
      return;
    }
    const d = await call(api, { pkg: entry.pkgId, op: 'open', url: url.href });
    if (!d) { reply({ ok: false, error: 'offline' }); return; }
    if (!d.ok) { reply({ ok: false, error: d.error, status: d.status }); return; }
    owned.set(d.socket, { entry, pkgId: entry.pkgId, post, api, queue: [], taken: new Map(), draining: false, released: false, sending: Promise.resolve() });
    if (!keepTimer) keepTimer = setInterval(keepTick, KEEP_EVERY_MS);
    reply({ ok: true, socket: d.socket });
    await confirm(api, entry.pkgId, [d.socket]);
  }

  async function relay(entry, grant, msg, post, api) {
    const id = (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null;
    const reply = (extra) => post(entry, Object.assign({ type: 'socket_result', id, op: msg.op }, extra));
    if (msg.op === 'open') { await open(entry, grant, msg, post, api, reply); return; }
    if (msg.op !== 'send' && msg.op !== 'close') { reply({ ok: false, error: 'bad_request' }); return; }
    const socket = String(msg.socket || '');
    const s = owned.get(socket);
    if (!s || s.entry !== entry) { reply({ ok: false, error: 'unknown_socket' }); return; }
    if (msg.op === 'close') release(socket, s);
    // One at a time: two requests sent together may arrive in either order.
    s.sending = s.sending.then(() => call(api, { pkg: entry.pkgId, op: msg.op, socket, data: msg.data }));
    const d = await s.sending;
    reply({ ok: !!d?.ok, socket, error: d ? d.error : 'offline' });
  }

  // SSE `sdk_socket`: every page hears every socket; only the one that opened it delivers.
  function onEvent(payload) {
    if (!payload || typeof payload !== 'object') return;
    const s = owned.get(String(payload.socket || ''));
    if (!s || s.pkgId !== payload.pkg) return;
    if (payload.event === 'close') owned.delete(payload.socket);
    s.queue.push(payload);
    drain(payload.socket, s);
  }

  window.CustomWidgetSocketRelay = { relay, onEvent };
})();
