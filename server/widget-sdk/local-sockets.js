'use strict';
// A widget's WebSocket to a program on this PC (localPorts), opened by the engine on its behalf: the
// frame still has no network. Mostly one way: what the program sends reaches the widget's frames over
// SSE `sdk_socket`; the widget may send only short text (a subscribe message), at most one a second.
// A socket lives while the page that opened it keeps confirming it, and closes the moment its grant
// goes (revoked, paused, safe mode) or the engine stops. What the program says before the page's first
// confirmation is held (a program often sends its state the moment it accepts), then passed on: the
// page learns the socket's id from the answer to `open`, after the program may already have spoken.

const crypto = require('node:crypto');
const WebSocket = require('ws');
const { sdkGrantsFor } = require('./grants.js');
const { localPortRefusal } = require('./local-ports.js');
const { probeRefused } = require('./local-port-fetch.js');
const { debuggerPath } = require('./local-ports.js');
const { broadcastSSE } = require('../http/sse-clients.js');

const MAX_SOCKETS_PER_PACKAGE = 4;
const SEND_MAX_BYTES = 1024;
const SEND_MIN_INTERVAL_MS = 1000;
const MESSAGE_MAX_BYTES = 64 * 1024;
// A visualizer may send 60 frames a second; more than this many a second are dropped, not queued.
const MESSAGES_PER_SECOND = 30;
const KEEP_MS = 60000;
const SWEEP_MS = 15000;
const HANDSHAKE_TIMEOUT_MS = 5000;
const PATH_MAX = 1024;

/** @type {Map<string, { pkg: string, port: number, ws: import('ws').WebSocket, keptAt: number, sentAt: number, second: number, count: number, held: object[] | null }>} */
const sockets = new Map();
/** Opens still connecting, per package: they count toward its limit, or a burst would pass it. */
const opening = new Map();
let sweepTimer = null;

const granted = (pkg, port) => sdkGrantsFor(pkg).localPorts.includes(port) && localPortRefusal(port) === '';
const tell = (socket, pkg, event, extra = {}) => broadcastSSE('sdk_socket', { pkg, socket, event, ...extra });

function drop(id, reason) {
  const s = sockets.get(id);
  if (!s) return;
  sockets.delete(id);
  try { s.ws.terminate(); } catch { /* already closed */ }
  tell(id, s.pkg, 'close', { reason });
  if (!sockets.size && sweepTimer) { clearInterval(sweepTimer); sweepTimer = null; }
}

function sweep() {
  const now = Date.now();
  for (const [id, s] of sockets) {
    if (!granted(s.pkg, s.port)) drop(id, 'not_granted');
    else if (now - s.keptAt > KEEP_MS) drop(id, 'gone');
  }
}

function relayMessage(id, data, isBinary) {
  const s = sockets.get(id);
  if (!s) return;
  const second = Math.floor(Date.now() / 1000);
  if (second !== s.second) { s.second = second; s.count = 0; }
  if (++s.count > MESSAGES_PER_SECOND) return;
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(/** @type {ArrayBuffer} */ (data));
  const extra = isBinary ? { data: buf.toString('base64'), binary: true } : { data: buf.toString('utf8') };
  if (!s.held) tell(id, s.pkg, 'message', extra);
  else if (s.held.length < MESSAGES_PER_SECOND) s.held.push(extra);
}

// Connects on one address; resolves with what `adopt` returns when the program accepted, rejects with
// its error. `adopt` takes the socket in the tick it opens, so no message and no error goes unheard.
function connect(host, port, path, adopt) {
  return new Promise((resolve, reject) => {
    // The origin a sandboxed widget frame really has: a program that checks origins (a debugger
    // does) turns it away as it would the frame itself.
    const ws = new WebSocket(`ws://${host}:${port}${path}`, {
      origin: 'null', followRedirects: false, perMessageDeflate: false, maxPayload: MESSAGE_MAX_BYTES, handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
    });
    ws.once('open', () => { ws.removeAllListeners('error'); resolve(adopt(ws)); });
    ws.once('error', reject);
  });
}

async function openOn(port, path, adopt) {
  for (const host of ['127.0.0.1', '[::1]']) {
    try {
      if (await probeRefused(host, port, true)) return null;
      return await connect(host, port, path, adopt);
    } catch (e) {
      if (host === '[::1]' || /** @type {NodeJS.ErrnoException} */ (e).code !== 'ECONNREFUSED') throw e;
    }
  }
  return null;
}

/** @param {{ pkg: string, port: number, path: string }} req */
async function open({ pkg, port, path }) {
  if (!granted(pkg, port)) return { ok: false, error: 'port_not_granted' };
  if (typeof path !== 'string' || !path.startsWith('/') || path.length > PATH_MAX) return { ok: false, error: 'bad_url' };
  if (debuggerPath(path)) return { ok: false, error: 'blocked_address' };
  const pending = opening.get(pkg) || 0;
  if ([...sockets.values()].filter((s) => s.pkg === pkg).length + pending >= MAX_SOCKETS_PER_PACKAGE) return { ok: false, error: 'too_many_sockets' };
  const adopt = (/** @type {import('ws').WebSocket} */ ws) => {
    const id = 'ls_' + crypto.randomBytes(8).toString('hex');
    sockets.set(id, { pkg, port, ws, keptAt: Date.now(), sentAt: 0, second: 0, count: 0, held: [] });
    ws.on('message', (data, isBinary) => relayMessage(id, data, isBinary));
    ws.on('close', () => drop(id, 'closed'));
    ws.on('error', () => drop(id, 'error'));
    return id;
  };
  let id;
  opening.set(pkg, pending + 1);
  try { id = await openOn(port, path, adopt); } catch { return { ok: false, error: 'connect_failed' }; } finally {
    const left = (opening.get(pkg) || 1) - 1;
    if (left > 0) opening.set(pkg, left); else opening.delete(pkg);
  }
  if (!id) return { ok: false, error: 'blocked_address' };
  if (!granted(pkg, port)) { drop(id, 'not_granted'); return { ok: false, error: 'port_not_granted' }; }
  if (!sweepTimer) { sweepTimer = setInterval(sweep, SWEEP_MS); sweepTimer.unref(); }
  return { ok: true, socket: id };
}

function owned(pkg, id) {
  const s = sockets.get(id);
  return s && s.pkg === pkg ? s : null;
}

function send(pkg, id, text) {
  const s = owned(pkg, id);
  if (!s) return { ok: false, error: 'unknown_socket' };
  if (!granted(s.pkg, s.port)) { drop(id, 'not_granted'); return { ok: false, error: 'port_not_granted' }; }
  if (typeof text !== 'string' || Buffer.byteLength(text) > SEND_MAX_BYTES) return { ok: false, error: 'bad_message' };
  const now = Date.now();
  if (now - s.sentAt < SEND_MIN_INTERVAL_MS) return { ok: false, error: 'rate_limited' };
  s.sentAt = now;
  s.ws.send(text, { binary: false });
  return { ok: true };
}

// The page still shows these sockets' widgets: they stay open another KEEP_MS, and what a new one
// heard before the page knew it is passed on. `gone` names the ones that are no longer open.
function keep(pkg, ids) {
  const now = Date.now();
  const gone = [];
  for (const id of Array.isArray(ids) ? ids.slice(0, MAX_SOCKETS_PER_PACKAGE * 4) : []) {
    const s = owned(pkg, id);
    if (!s) { if (typeof id === 'string') gone.push(id); continue; }
    s.keptAt = now;
    const held = s.held;
    s.held = null;
    for (const extra of held || []) tell(id, pkg, 'message', extra);
  }
  return { ok: true, gone };
}

function close(pkg, id) {
  if (owned(pkg, id)) drop(id, 'closed');
  return { ok: true };
}

function closeAll() {
  for (const id of [...sockets.keys()]) drop(id, 'stopped');
}

module.exports = {
  open, send, keep, close, closeAll, sweep,
  SEND_MAX_BYTES, SEND_MIN_INTERVAL_MS, MESSAGES_PER_SECOND, MAX_SOCKETS_PER_PACKAGE, KEEP_MS,
};
