'use strict';
// The Antigravity tile's routes (structure-conventions.md §5, listed in feature-routes.js).
//
//   GET  /api/antigravity             the tile's state; `?refresh` asks agy again
//   GET  /api/antigravity/history     the last turns of a conversation agy listed or a hook reported
//   POST /api/antigravity/ask         a turn from the tile; PC only (refused-paths.js)
//   POST /api/antigravity/cancel      stops a turn of the tile
//   POST /api/antigravity/decide      a tap on a card: allow, deny, or hand back to agy
//   POST /api/antigravity/link        writes Xenon's hook into agy's hooks.json; PC only
//   POST /api/antigravity/unlink      takes it out again; PC only
//   POST /api/antigravity/event       from hook.js, token only: what a session is doing
//   POST /api/antigravity/permission  from hook.js, token only: a tool call waiting on a person
//
// Every POST is in CSRF_MUTATION_PATHS (server.js), the hook ingest and the PC-only ones in
// REMOTE_DENY. The two ingest routes answer only from the bridge: 204 for an event, and for a
// permission `{}` (no decision) on every path that is not an explicit tap.

const { readBody } = require('../http/read-body.js');
const { broadcastSSE, sseClients } = require('../http/sse-clients.js');
const { _widgetPlaced } = require('../grid/widget-placed.js');
const { PORT } = require('../engine/port.js');
const { authorized } = require('./bridge-file.js');
const { createBridge, toHookOutput } = require('./bridge.js');
const { createRunner } = require('./runner.js');
const { payload, livePart } = require('./state.js');
const transcripts = require('./transcripts.js');
const link = require('./link.js');

const HOOK_BODY_MAX = 512 * 1024;

const placed = () => _widgetPlaced('antigravity');
const push = () => { if (placed()) broadcastSSE('antigravity', livePart({ bridge, runner })); };
const bridge = createBridge({ wanted: () => sseClients.size > 0 && placed(), onChange: push });
const runner = createRunner({ bridge, loadHistory: transcripts.loadHistory, onChange: push });
let repaired = false;

async function linkStatus() {
  if (!repaired) { repaired = true; await link.repair(PORT).catch(() => {}); }
  return link.status();
}

const forbidden = (res) => { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('Forbidden'); };
const bodyOf = async (req, max) => JSON.parse(await readBody(req, max)) || {};

module.exports = {
  routes: {
    'GET /api/antigravity': async (_req, _res, { json, err500, urlObj }) => {
      try { json(await payload({ bridge, runner, linkStatus, fresh: urlObj.searchParams.has('refresh') })); }
      catch (e) { err500(e.message); }
    },

    'GET /api/antigravity/history': async (_req, _res, { json, urlObj }) => {
      const id = String(urlObj.searchParams.get('id') || '');
      json({ ok: transcripts.ID_RE.test(id), messages: await transcripts.loadHistory(id) });
    },

    'POST /api/antigravity/ask': async (req, _res, { json, err500 }) => {
      try { json(await runner.start(await bodyOf(req))); } catch (e) { err500(e.message); }
    },

    'POST /api/antigravity/cancel': async (req, _res, { json, err500 }) => {
      try { json({ ok: runner.cancel(String((await bodyOf(req)).threadId || '')) }); } catch (e) { err500(e.message); }
    },

    'POST /api/antigravity/decide': async (req, _res, { json, err500 }) => {
      try {
        const b = await bodyOf(req);
        json({ ok: bridge.decide(String(b.id || ''), String(b.behavior || '')) });
      } catch (e) { err500(e.message); }
    },

    'POST /api/antigravity/link': async (_req, _res, { json, err500 }) => {
      try { const out = await link.link(PORT); push(); json(out); } catch (e) { err500(e.message); }
    },

    'POST /api/antigravity/unlink': async (_req, _res, { json, err500 }) => {
      try { bridge.stop(); const out = await link.unlink(); push(); json(out); } catch (e) { err500(e.message); }
    },

    'POST /api/antigravity/event': async (req, res) => {
      if (!await authorized(req)) { req.resume(); forbidden(res); return; }
      try { bridge.applyHook(await bodyOf(req, HOOK_BODY_MAX)); } catch { /* malformed or too big: ignored */ }
      res.writeHead(204); res.end();
    },

    'POST /api/antigravity/permission': async (req, res, { json }) => {
      if (!await authorized(req)) { req.resume(); forbidden(res); return; }
      let wait = null;
      try { wait = bridge.requestPermission(await bodyOf(req, HOOK_BODY_MAX)); } catch { /* malformed or too big */ }
      if (!wait) { json({}); return; }
      // agy gave up (Ctrl-C, its own timeout) and ended the hook: the card goes.
      const gone = () => bridge.cancel(wait.id);
      res.on('close', gone);
      const behavior = await wait.promise;
      res.off('close', gone);
      if (!res.writableEnded && !res.destroyed) json(toHookOutput(behavior));
    },
  },
  /** What holds an automatic update back: a card waiting on a person, a turn running. */
  busy: () => [...(bridge.pendingCount > 0 ? ['antigravity'] : []), ...(runner.activeCount > 0 ? ['antigravity_run'] : [])],
  stop: () => { bridge.stop(); runner.stop(); },
};
