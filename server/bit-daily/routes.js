'use strict';
// The one thing Bit tells a day (index.js), for the dashboard, its pocket and a paired phone.
//
//   GET  /api/bit/day      { ok, today }: the fact as numbers a page puts in words (js/bit-companion/day-words.js),
//                          or null. Read-only; never what its button acts on.
//   POST /api/bit/day/did  { what } 'show' (the line beside Bit: first true for one screen only), 'open', 'why',
//                          'go' (its button, does.js: a game started, a folder opened, a quieter fan mode, { open } a
//                          screen, { pics } to show by GET /search/thumb) and 'undo'. The engine acts on what it
//                          kept, never on anything the page sends. In CSRF_MUTATION_PATHS.

const daily = require('./index.js');
const { WHAT } = require('./daily.js');

const MAX_BODY_BYTES = 128;

module.exports = {
  routes: {
    'GET /api/bit/day': async (_req, _res, { json }) => {
      json({ ok: true, today: await daily.today() });
    },
    'POST /api/bit/day/did': async (req, _res, { json, readBody, isRemote }) => {
      let what = '';
      try { what = JSON.parse(await readBody(req, MAX_BODY_BYTES))?.what; } catch { /* not JSON: refused below */ }
      if (!WHAT.includes(what)) { json({ ok: false, error: 'bad_request' }); return; }
      try { json(await daily.did(what, isRemote)); }
      catch (e) { console.warn(`bit-daily: ${what} failed: ${e.message}`); json({ ok: false, error: 'failed' }); }
    },
  },
  stop: daily.stop,
};
