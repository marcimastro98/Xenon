// The apps a Deck key can open, picked by name instead of by typing a path. The list carries ids
// only; the action of one app, its path included, is handed over when that app is picked.

const crypto = require('node:crypto');
const { getInstalledApps } = require('../search/installed-apps-list.js');
const { resolveStoreAppIcon, resolveAppIcons } = require('../programs/app-icons.js');

const idOf = (app) => crypto.createHash('sha256').update(app.kind + '\n' + app.target).digest('hex').slice(0, 16);

/** @returns {Promise<{ id: string, name: string }[]>} */
async function listDeckApps(installed = getInstalledApps) {
  const apps = await installed();
  return apps.map((app) => ({ id: idOf(app), name: app.name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

const readIcon = (app) => (app.kind === 'store'
  ? resolveStoreAppIcon(app.target)
  : resolveAppIcons([app.target]).then((icons) => icons[0] || null));

/** What a key needs to open the app with this id: its action, its name and its own icon. Null when it is gone. */
async function pickDeckApp(id, installed = getInstalledApps, icon = readIcon) {
  const app = (await installed()).find((one) => idOf(one) === id);
  if (!app) return null;
  const action = app.kind === 'store' ? { type: 'openStoreApp', appId: app.target } : { type: 'openApp', path: app.target };
  return { name: app.name, action, icon: await icon(app).catch(() => null) };
}

module.exports = { listDeckApps, pickDeckApp };
