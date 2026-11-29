'use strict';
// POST /api/starter/browser: the first question's "Prefer it in your browser?". The person at
// the PC asked, with a click, for the dashboard in their browser: the engine keeps that the
// tab is wanted at every sign-in (autoOpenArmed, the same request the switch in Settings
// makes) and that the browser is the dashboard's place (browserDashboard, browser-auto-open.js),
// then opens the tab now. The page has already saved "widgets only", so the app shows none.
//
// Another site cannot ask (CSRF_MUTATION_PATHS) and neither can a paired device, whose tab
// would open on a screen it is not looking at (REMOTE_DENY, paired/refused-paths.js).

const { PORT } = require('../engine/port.js');
const { updateHubSettingKey } = require('../settings/change-one.js');
const { openDashboardNow } = require('../install/sign-in-open.js');

async function keepTheChoice() {
  await updateHubSettingKey('browserDashboard', () => true);
  await updateHubSettingKey('autoOpenArmed', () => true);
}

/**
 * @param {{ keep?: () => Promise<void>, open?: (engine: { port: number }) => Promise<{ opened: boolean, why?: string }>, port?: number }} [deps]
 */
function createBrowserChoice({ keep = keepTheChoice, open = openDashboardNow, port = PORT } = {}) {
  return async function choose(_req, _res, { json, err500 }) {
    try {
      await keep();
    } catch (e) {
      err500('the choice was not saved: ' + (e?.message || e));
      return;
    }
    // Saved but not opened is still an answer: the page says where to find the dashboard.
    /** @type {{ opened: boolean, why?: string }} */
    let now = { opened: false, why: 'failed' };
    try { now = await open({ port }); } catch (e) { console.warn('[starter] the browser did not open:', e?.message || e); }
    json({ ok: true, opened: now.opened === true, address: 'http://127.0.0.1:' + port + '/' });
  };
}

module.exports = { createBrowserChoice };
