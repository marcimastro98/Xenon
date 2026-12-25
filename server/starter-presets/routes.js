'use strict';
// GET /api/starter/facts: { ok, found: [signs] }, what the first run's "What do you use it
// for?" recommends from (js/usage-ask/preset-step.js). Read-only. A paired device never runs
// the first run: the address is in REMOTE_DENY (paired/refused-paths.js).
// POST /api/starter/browser: the dashboard in the browser instead of the app (browser.js).

const { getInstalledApps } = require('../search/installed-apps-list.js');
const { getSystemInfo } = require('../system/system-info.js');
const { createFacts } = require('./facts.js');
const { createBrowserChoice } = require('./browser.js');

function createRead(facts) {
  return async function read(_req, _res, { json }) {
    json({ ok: true, found: await facts.found() });
  };
}

module.exports = {
  routes: {
    'GET /api/starter/facts': createRead(createFacts({
      listApps: getInstalledApps,
      readPower: async () => (await getSystemInfo()).power,
    })),
    'POST /api/starter/browser': createBrowserChoice(),
  },
  createRead,
};
