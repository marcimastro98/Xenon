'use strict';
// Removing Xenon from Settings → About (uninstaller.js). This PC only: both addresses are in
// REMOTE_ADMIN, and the POST in CSRF_MUTATION_PATHS and wanting an Origin.
//
//   GET  /api/uninstall   { ok, supported, reason, platform, needsPassword }
//   POST /api/uninstall   { keepData: true|false }  →  { ok, log? } or { ok: false, error }

const path = require('node:path');
const { DATA_DIR } = require('../engine/paths.js');
const { createUninstaller } = require('./uninstaller.js');

const MAX_BODY_BYTES = 128;
const rawPort = Number(process.env.XENON_PORT);
const uninstaller = createUninstaller({
  root: path.join(__dirname, '..', '..'),
  dataDir: DATA_DIR,
  port: Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3030,
});

module.exports = {
  routes: {
    'GET /api/uninstall': async (_req, _res, { json, isRemote }) => {
      if (isRemote) { json({ ok: false, error: 'local_only' }); return; }
      json({ ok: true, ...uninstaller.info() });
    },
    'POST /api/uninstall': async (req, _res, { json, readBody, isRemote }) => {
      if (isRemote) { json({ ok: false, error: 'local_only' }); return; }
      // A browser names the page on every POST (which page: server/http/cross-site.js). A request
      // without one is another program, a Deck webhook key say: never Xenon's removal in one press.
      if (!req.headers.origin) { json({ ok: false, error: 'not_from_the_dashboard' }); return; }
      let keepData;
      try { keepData = JSON.parse(await readBody(req, MAX_BODY_BYTES))?.keepData; } catch { /* not JSON: refused below */ }
      // Nothing here defaults: a request that does not say what to keep removes nothing.
      if (typeof keepData !== 'boolean') { json({ ok: false, error: 'bad_request' }); return; }
      json(await uninstaller.start({ keepData }));
    },
  },
};
