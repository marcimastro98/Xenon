'use strict';

const { readBody } = require('../http/read-body.js');
const { getSnapshot } = require('./antigravity-service.js');
const agyBridge = require('./agy-bridge.js');
const agyLink = require('./agy-link.js');
const agyRun = require('./agy-run.js');
const { loadHistory } = require('./agy-history.js');

/** @type {Record<string, (req: any, res: any, context: any) => Promise<void>>} */
const branches = {
  'GET /api/antigravity': async (_req, _res, { json, err500, urlObj }) => {
    try {
      const refresh = urlObj.searchParams.has('refresh');
      const liveOnly = urlObj.searchParams.has('live');
      const [snap, linked] = await Promise.all([
        liveOnly ? getSnapshot({ cachedOnly: true }) : getSnapshot({ refresh }),
        agyLink.isLinked(),
      ]);
      json({ ...snap, linked, live: agyBridge.snapshot(), runs: agyRun.listRuns() });
    } catch (e) {
      err500(e.message);
    }
  },

  'GET /api/antigravity/history': async (_req, _res, { json, err500, urlObj }) => {
    try {
      const id = urlObj.searchParams.get('id') || '';
      const messages = await loadHistory(id);
      json({ ok: true, id, messages });
    } catch (e) {
      err500(e.message);
    }
  },

  'POST /api/antigravity/ask': async (req, _res, { json, err500 }) => {
    try {
      const b = JSON.parse(await readBody(req)) || {};
      json(await agyRun.startRun({
        prompt: b.prompt,
        conversationId: b.conversationId,
        threadId: b.threadId,
        model: b.model,
        mode: b.mode,
        effort: b.effort,
      }));
    } catch (e) {
      err500(e.message);
    }
  },

  'POST /api/antigravity/cancel': async (req, _res, { json, err500 }) => {
    try {
      const body = JSON.parse(await readBody(req));
      json(agyRun.cancelRun(body && (body.threadId || body.runId)));
    } catch (e) {
      err500(e.message);
    }
  },

  'POST /api/antigravity/event': async (req, res) => {
    if (!agyLink.validToken(req)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    let ev = null;
    try { ev = JSON.parse(await readBody(req)); } catch { /* malformed */ }
    if (ev) agyBridge.applyHook(ev);
    const eventName = ev && (ev.hookEventName || ev.hook_event_name);
    if (eventName === 'PreToolUse') {
      const decision = await agyBridge.awaitApproval(ev);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(decision));
      return;
    }
    res.writeHead(204);
    res.end();
  },

  'POST /api/antigravity/decide': async (req, _res, { json, err500 }) => {
    try {
      const b = JSON.parse(await readBody(req)) || {};
      json(agyBridge.decide(b.id, !!b.allow, b.reason));
    } catch (e) { err500(e.message); }
  },

  'POST /api/antigravity/link': async (_req, _res, { json, err500 }) => {
    try { json(await agyLink.link()); } catch (e) { err500(e.message); }
  },

  'POST /api/antigravity/unlink': async (_req, _res, { json, err500 }) => {
    try { json(await agyLink.unlink()); } catch (e) { err500(e.message); }
  },
};

module.exports = { branches };
