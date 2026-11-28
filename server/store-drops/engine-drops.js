'use strict';
// The engine's own reading of the Store's news: the catalog once its refresh has landed, the
// hub's live stock, this PC's receipts and install day, and which news Bit has already been
// read. One reader for the page (routes.js) and the menu's Store line.

const communityCatalog = require('../store-catalog/community-catalog.js');
const communityLimited = require('../store-catalog/community-limited.js');
const { bitMessages } = require('../ai/engine-bit-messages.js');
const { hub } = require('../settings/current.js');
const { select } = require('./drop-rules.js');

const NONE = Object.freeze({ ok: true, drops: [], unread: 0 });

/**
 * @param {{ catalog: () => Promise<any>, stock: (ids: string[]) => Promise<any>, settings: () => any,
 *   readIds: () => Promise<Set<string>>, now?: () => number }} deps
 */
function createDrops({ catalog, stock, settings, readIds, now = Date.now }) {
  /** @param {string[]} [pkgIds] the installed widgets, where the asker knows them */
  return async function read(pkgIds) {
    const s = settings() || {};
    if (s.monthlyDrops === false) return NONE;   // the switch is off: no card, no stage, no dot
    const out = await catalog();
    if (!out?.ok || !Array.isArray(out.entries)) return null;
    const ids = [...new Set(out.entries.filter((e) => e?.limited?.fulfillment === 'hub' && e.limited.dropId).map((e) => String(e.limited.dropId)))];
    // Best effort: with no answer the published numbers stand.
    const live = ids.length ? await stock(ids).then((r) => (r?.ok && r.drops) || {}, () => ({})) : {};
    const drops = select(out.entries, { now: now(), installs: s.contentInstalls, pkgIds, installedDay: s.firstRunDay, live });
    const read = await readIds().catch(() => new Set());
    /** @type {Array<Record<string, any>>} */
    const told = drops.map((d) => (read.has('drop:' + d.id) ? { ...d, read: true } : d));
    return { ok: true, drops: told, unread: told.filter((d) => !d.read).length };
  };
}

const read = createDrops({
  catalog: () => communityCatalog.fetchSettledCatalog(),
  stock: (ids) => communityLimited.fetchStatus(ids.join(',')),
  settings: () => hub.settings,
  readIds: async () => new Set((await bitMessages.view('dashboard')).messages.filter((m) => m.kind === 'drop' && m.readAt).map((m) => m.id)),
});

module.exports = { read, createDrops };
