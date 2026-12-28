'use strict';
// A widget's WebSocket to a program on this PC (local-sockets.js), relayed by the dashboard host for
// a frame it runs: open on a port the manifest declares and the person granted, short text to send,
// keep while the page shows it, take its large messages, close. Never JSONP. Gated like /sdk/fetch (isSdkSensitive in
// server.js), so no other site can drive it; the sockets close when the engine stops.

const { readBody } = require('../http/read-body.js');
const { sdkFeatureEnabled } = require('./grants.js');
const localSockets = require('./local-sockets.js');
const { SEND_MAX_BYTES } = require('./socket-limits.js');

// A message of SEND_MAX_BYTES as JSON: a control character takes six bytes there.
const BODY_MAX_BYTES = SEND_MAX_BYTES * 6 + 1024;
const THIS_PC = ['localhost', '127.0.0.1', '[::1]'];

// The port of a ws: address on this PC, with nothing but a path and query; 0 for anything else.
function portOf(raw) {
  let url = null;
  try { url = new URL(String(raw || '')); } catch { return 0; }
  if (url.protocol !== 'ws:' || !THIS_PC.includes(url.hostname) || url.username || url.password) return 0;
  return Number(url.port) ? Number(url.port) : 0;
}

async function open(pkg, body) {
  const port = portOf(body.url);
  if (!port) return { ok: false, error: 'bad_url' };
  if (!(pkg.localPorts || []).includes(port)) return { ok: false, error: 'host_not_allowed' };
  const url = new URL(String(body.url));
  return localSockets.open({ pkg: pkg.id, port, path: url.pathname + url.search, asApp: pkg.localAsApp === true });
}

async function socket(req, _res, { json }, { sdkPackagesCached }) {
  try {
    if (!sdkFeatureEnabled()) { json({ ok: false, error: 'sdk_disabled' }); return; }
    const body = JSON.parse(await readBody(req, BODY_MAX_BYTES) || '{}');
    const pkgId = String(body.pkg || '');
    const pkg = (await sdkPackagesCached()).packages.find((p) => p.id === pkgId);
    if (!pkg) { json({ ok: false, error: 'unknown_package' }); return; }
    if (body.op === 'open') json(await open(pkg, body));
    else if (body.op === 'send') json(localSockets.send(pkgId, String(body.socket || ''), body.data));
    else if (body.op === 'keep') json(localSockets.keep(pkgId, body.sockets));
    else if (body.op === 'take') json(localSockets.take(pkgId, String(body.socket || '')));
    else if (body.op === 'close') json(localSockets.close(pkgId, String(body.socket || '')));
    else json({ ok: false, error: 'bad_request' });
  } catch (e) {
    json({ ok: false, error: e?.code === 'PAYLOAD_TOO_LARGE' ? 'payload_too_large' : 'bad_request' });
  }
}

module.exports = { routes: { 'POST /sdk/socket': socket }, stop: localSockets.closeAll };
