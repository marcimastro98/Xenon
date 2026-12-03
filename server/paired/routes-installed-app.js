'use strict';
// The app added to the home screen of a phone or tablet (#181).
//   POST /api/remote-access/fullscreen  {value}  the manifest says `fullscreen` instead of
//   `standalone` (paired/routes.js), so Android hides its status and navigation bars, for a
//   tablet that is a desk screen. A phone reads the manifest again when it updates the app,
//   so it applies then, not at once.
// Loopback-only like the doors (REMOTE_ADMIN in refused-paths.js), and in CSRF_MUTATION_PATHS.

const { withHubSettingsLock } = require('../settings/write-lock.js');
const { nextSettingsRev } = require('../settings/settings-rev.js');
const { readHubSettingsForUpdate } = require('../settings/read.js');
const { writeHubSettings } = require('../settings/write.js');
const { hub } = require('../settings/current.js');
const { broadcastSSE } = require('../http/sse-clients.js');

module.exports = {
  routes: {
    'POST /api/remote-access/fullscreen': async (req, _res, { json, err500, readBody }) => {
      try {
        const body = JSON.parse(await readBody(req) || '{}');
        const value = body.value === true;
        await withHubSettingsLock(async () => {
          const cur = await readHubSettingsForUpdate();
          // The stored block is spread: this route owns one field of it, the doors stay as they are.
          const saved = await writeHubSettings({
            ...cur,
            remoteAccess: { ...(cur.remoteAccess || {}), fullscreen: value },
            rev: nextSettingsRev(cur.rev, body.rev),
          });
          hub.settings = saved;
          broadcastSSE('settings', { rev: saved.rev });
        });
        json({ ok: true, fullscreen: value });
      } catch (e) { err500(e.message); }
    },
  },
};
