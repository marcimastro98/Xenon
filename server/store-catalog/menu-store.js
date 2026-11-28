'use strict';
// The Store as the Xenon menu window shows it (xenon-menu.js, capabilities/layers.js):
// the first picture of each installed widget, how many things this PC got from the
// Store have a newer version there, and how many of its news Bit has not been read. The count is the Store's own join
// (packages/core/src/store-updates.js), so the menu and the Store never disagree.
//
// The pictures and the versions come from the kept catalog. A first fetch that is
// slow must not hold the menu back: the cards then show their initials and the
// count is left out until the next opening, never a guessed number.

const MenuWidgets = require('../menu/menu-widgets.js');

// Guarded like community-catalog.js: a checkout whose postinstall has not linked
// server/shared yet must still serve the menu, only without the count.
let storeUpdates = null;
try { storeUpdates = require('../shared/src/store-updates.js'); }
catch { storeUpdates = null; }

const MENU_CATALOG_WAIT_MS = 500;

// What `ask` answers within the menu's wait, or null.
async function soon(ask) {
  let timer = null;
  const wait = new Promise((done) => { timer = setTimeout(done, MENU_CATALOG_WAIT_MS, null); });
  try {
    return await Promise.race([Promise.resolve().then(ask).catch(() => null), wait]);
  } finally {
    clearTimeout(timer);
  }
}

async function keptCatalog(fetchCatalog) {
  const out = await soon(fetchCatalog);
  return out && out.ok && Array.isArray(out.entries) ? out.entries : null;
}

// The Store's news this PC has not been told (store-drops/engine-drops.js read()).
async function unreadNews(news, pkgIds) {
  if (typeof news !== 'function') return null;
  const out = await soon(() => news(pkgIds));
  return out?.ok && Number.isInteger(out.unread) ? out.unread : null;
}

// deps: {
//   catalog()  -> Promise<{ ok, entries }>, the visible catalog (SWR-cached)
//   packages() -> Promise<[{ id, version, catalogVersion }]>, the installed widgets
//   installs   -> hubSettings.contentInstalls, the install receipts
//   news(pkgIds) -> Promise<{ ok, unread }>, the Store's news (optional)
// }
// -> { shots: { [pkgId]: picture }, updates: number | null, news: number | null }; null = not known now.
async function read({ catalog, packages, installs, news }) {
  const entries = await keptCatalog(catalog);
  if (!entries) return { shots: {}, updates: null, news: null };
  const shots = MenuWidgets.storeShots(entries);
  let list = [];
  try { list = await packages(); } catch { list = []; }
  const unread = await unreadNews(news, list.map((p) => p?.id).filter(Boolean));
  if (!storeUpdates) return { shots, updates: null, news: unread };
  const index = storeUpdates.buildIndex(list, installs);
  return { shots, updates: storeUpdates.findUpdates(entries, index).length, news: unread };
}

module.exports = { read, MENU_CATALOG_WAIT_MS };
