'use strict';
// GET /capture/monitors: the screens the capture engine can record, for the Deck
// editor's screen picker. `id` is what a Record key saves: the engine's id for the
// monitor, which survives a reconnect where the engine's own numbering does not.
// `name` is for people. A read, open to paired devices: the Deck editor on a phone
// needs the same list (feature-routes.test.mjs).

const { _captureHost } = require('./capture-engine-host.js');

const MONITORS_TIMEOUT_MS = 5000;
const ID_MAX = 256;
const NAME_MAX = 64;
// The engine writes these; a value with a control character is not one of them.
const PRINTABLE = /^\P{Cc}+$/u;

function monitorOf(m) {
  if (!m || typeof m.id !== 'string' || !m.id || m.id.length > ID_MAX || !PRINTABLE.test(m.id)) return null;
  const name = typeof m.name === 'string' && PRINTABLE.test(m.name) ? m.name.slice(0, NAME_MAX) : '';
  return {
    id: m.id,
    name,
    width: Number.isInteger(m.width) && m.width > 0 ? m.width : 0,
    height: Number.isInteger(m.height) && m.height > 0 ? m.height : 0,
    primary: m.primary === true,
  };
}

function createMonitorsRead(host) {
  return async function read(_req, _res, { json }) {
    if (!host.available()) { json({ ok: false, error: 'unavailable', monitors: [] }); return; }
    try {
      const r = await host.request('monitors', {}, { timeoutMs: MONITORS_TIMEOUT_MS });
      // No list is no answer: the editor would read every saved screen as disconnected.
      if (!r || r.ok === false || !Array.isArray(r.monitors)) { json({ ok: false, error: r?.error || 'failed', monitors: [] }); return; }
      json({ ok: true, monitors: r.monitors.map(monitorOf).filter(Boolean) });
    } catch (e) {
      console.warn(`[capture] the screens could not be listed: ${e?.message || e}`);
      json({ ok: false, error: 'failed', monitors: [] });
    }
  };
}

module.exports = { routes: { 'GET /capture/monitors': createMonitorsRead(_captureHost) }, createMonitorsRead };
