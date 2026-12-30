'use strict';
// GET /api/starter/facts: { ok, found: [signs] }, what the first run's "What do you use it
// for?" recommends from (js/usage-ask/preset-step.js). Read-only. A paired device never runs
// the first run: the address is in REMOTE_DENY (paired/refused-paths.js).
// GET /api/starter/hardware: { ok, pump, lights, fans }, what the first run and Bit's card can show of
// this PC (hardware.js). Refused to a paired device too: it is about the PC, and so is what follows.
// POST /api/starter/browser: the dashboard in the browser instead of the app (browser.js).

const { getInstalledApps } = require('../search/installed-apps-list.js');
const { getSystemInfo } = require('../system/system-info.js');
const { createFacts } = require('./facts.js');
const { createHardware } = require('./hardware.js');
const { createBrowserChoice } = require('./browser.js');

function createRead(facts) {
  return async function read(_req, _res, { json }) {
    json({ ok: true, found: await facts.found() });
  };
}

// Each part loads its own feature only when asked, and none of them is started for it.
const hardware = createHardware({
  pump: () => require('../pump-screen/index.js').offer(),
  lights: () => require('../lights/lighting.js').lookAround(),
  fans: async () => {
    const airflow = require('../airflow/index.js');
    return airflow.available() ? airflow.menuState() : null;
  },
});

module.exports = {
  routes: {
    'GET /api/starter/hardware': async (_req, _res, { json }) => { json({ ok: true, ...await hardware.found() }); },
    'GET /api/starter/facts': createRead(createFacts({
      listApps: getInstalledApps,
      readPower: async () => (await getSystemInfo()).power,
    })),
    'POST /api/starter/browser': createBrowserChoice(),
  },
  createRead,
};
