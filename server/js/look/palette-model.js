'use strict';
// The "+" panel's model: which widgets it offers, under which category, and
// what each filter shows. Pure, so the rules are testable without a DOM; the
// panel itself (dashboard-palette.js) only draws what this returns.
//
// Two kinds of entry live side by side: a built-in widget (by its widget id)
// and a widget installed from the Store (by its package id). The generic
// "custom" host tile is never an entry: a package IS the thing the user adds,
// and the host tile is how it is placed, not something to pick.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PaletteModel = api;
})(typeof window !== 'undefined' ? window : null, function () {
  // The panel's categories, in the order they are shown. `other` is last and
  // only appears when something lands in it.
  const CATEGORIES = ['productivity', 'media', 'system', 'streaming', 'other'];
  const CATEGORY_KEY = {
    productivity: 'palette_cat_productivity', media: 'palette_cat_media',
    system: 'palette_cat_system', streaming: 'palette_cat_streaming', other: 'palette_cat_other',
  };
  // Built-in widgets by category, for this panel and the Xenon menu's Add list. An id
  // in none of them lands in `other`, so nothing is lost.
  const WIDGET_CATEGORIES = [
    { labelKey: 'palette_cat_productivity', ids: ['agenda', 'calendar', 'tasks', 'timer', 'notes', 'weather', 'search', 'transfer', 'stocks', 'football', 'news', 'notifications', 'vitals', 'bit', 'phone'] },
    { labelKey: 'palette_cat_media', ids: ['media', 'lyrics', 'chat', 'chatgpt', 'browser', 'slideshow'] },
    { labelKey: 'palette_cat_system', ids: ['system', 'perf', 'screen', 'fans', 'power', 'battery', 'disk', 'devclean', 'audio', 'mic', 'secondscreen', 'remote', 'smarthome', 'unifi', 'lighting', 'claude', 'openaicodex', 'antigravity'] },
    { labelKey: 'palette_cat_streaming', ids: ['twitch', 'twitchwatch', 'youtube', 'youtubelive', 'obs', 'discord', 'spotify', 'streamerbot', 'wavelink', 'sonar', 'deck'] },
  ];
  // The Store's categories are a different vocabulary (they describe packs and
  // themes too), so a widget's catalog category is translated, never shown raw.
  const FROM_CATALOG = {
    system: 'system', 'smart-home': 'system', media: 'media',
    streaming: 'streaming', deck: 'streaming', tools: 'productivity',
    style: 'other', fun: 'other',
  };
  const MANIFEST_CATEGORIES = ['productivity', 'media', 'system', 'streaming'];

  // The tiles with a picture, for this panel and the Xenon menu's Add list. Each is drawn
  // by the tile's real code (tools/tile-previews/shoot.mjs); a tile off this list keeps
  // its icon.
  const PREVIEW_TILES = Object.freeze([
    'agenda', 'audio', 'battery', 'bit', 'browser', 'calendar', 'chat', 'chatgpt', 'claude', 'comb', 'deck', 'devclean',
    'discord', 'disk', 'fans', 'football', 'lighting', 'lyrics', 'media', 'mic', 'news', 'notes',
    'notifications', 'obs', 'openaicodex', 'antigravity', 'perf', 'phone', 'power', 'remote', 'search', 'slideshow',
    'smarthome', 'sonar', 'spotify', 'stocks', 'streamerbot', 'system', 'tasks', 'timer', 'transfer', 'twitch',
    'twitchwatch', 'unifi', 'vitals', 'wavelink', 'weather', 'youtube', 'youtubelive',
  ]);
  const STORE_SHOTS = 'https://assets.xenon-app.com/community/shots/';

  function previewPath(id) {
    return PREVIEW_TILES.includes(id) ? `assets/tile-previews/${id}.webp` : null;
  }

  // A Store entry's first picture; a widget that never came from the Store has none.
  function storeShot(entry) {
    return entry && entry.id && (entry.shots || entry.screenshot)
      ? STORE_SHOTS + encodeURIComponent(entry.id) + '.webp' : null;
  }

  // A package's category: its own manifest first (the author knows best), then
  // the catalog entry it was installed from, then "other".
  function packageCategory(pkg, catalogEntry) {
    const own = pkg && typeof pkg.category === 'string' ? pkg.category : '';
    if (MANIFEST_CATEGORIES.includes(own)) return own;
    const cat = catalogEntry && typeof catalogEntry.category === 'string' ? catalogEntry.category : '';
    return FROM_CATALOG[cat] || 'other';
  }

  // The catalog entry a package came from, when it can be proved: the catalog
  // publishes a standalone widget under its pkgId; a widget that arrived inside a
  // bundle inherits the bundle's entry through the install receipt. A package
  // imported from a pasted code has neither, and that is an honest "unknown".
  function catalogEntryForPackage(pkgId, entries, receipts) {
    if (!pkgId || !Array.isArray(entries)) return null;
    const direct = entries.find((e) => e && e.pkgId === pkgId);
    if (direct) return direct;
    for (const r of Array.isArray(receipts) ? receipts : []) {
      if (!r || r.source !== 'catalog' || !r.sourceId) continue;
      const ids = r.resources && Array.isArray(r.resources.widgetIds) ? r.resources.widgetIds : [];
      if (!ids.includes(pkgId)) continue;
      const hit = entries.find((e) => e && (e.id === r.sourceId
        || (e.limited && e.limited.dropId && String(r.sourceId).startsWith(e.limited.dropId + '-'))));
      if (hit) return hit;
    }
    return null;
  }

  // A built-in widget's category from the panel's category table
  // ([{ labelKey, ids }], WIDGET_CATEGORIES above).
  function builtinCategory(id, table) {
    for (const c of Array.isArray(table) ? table : []) {
      if (c && Array.isArray(c.ids) && c.ids.includes(id)) {
        const hit = Object.keys(CATEGORY_KEY).find((k) => CATEGORY_KEY[k] === c.labelKey);
        if (hit) return hit;
      }
    }
    return 'other';
  }

  // Every entry the panel offers, built-ins first in the order given, then the
  // installed packages by name. `custom` is dropped from the built-ins.
  //   builtins: [{ id, base }]   packages: [pkg]   catalog: entries[]   receipts: contentInstalls[]
  function buildEntries({ builtins, packages, table, catalog, receipts }) {
    const out = [];
    for (const b of Array.isArray(builtins) ? builtins : []) {
      if (!b || !b.id) continue;
      const base = b.base || b.id;
      if (base === 'custom') continue;
      out.push({ kind: 'builtin', id: b.id, base, category: builtinCategory(base, table), installed: false });
    }
    const pkgs = (Array.isArray(packages) ? packages : [])
      .filter((p) => p && p.id && p.name && p.surface !== 'ambient' && p.tile !== false)
      .slice()
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    for (const pkg of pkgs) {
      const entry = catalogEntryForPackage(pkg.id, catalog, receipts);
      out.push({ kind: 'pkg', id: pkg.id, base: 'custom', pkg, category: packageCategory(pkg, entry), installed: true });
    }
    return out;
  }

  // The built-in widgets the panel cannot add because they are already on the
  // dashboard, so it can say where they are instead of leaving them out without a
  // word ("where did my Weather go?" is what an absent entry looks like to the
  // person who put it there). Same rules as the offer itself: a widget that is
  // visible and not in a tab group is placed; one that can be duplicated is offered
  // again as a copy; a tab in a group is offered (it is pulled out). In tab mode the
  // only ones worth naming are the other tabs of the tile being added to.
  //   widgets: layout.widgets   ids: every built-in id   pageId: where the panel was opened
  //   groupOf(id): the id of the tab group holding it, or null
  //   isDuplicable(id)   table: the category table   tabTarget/members: tab mode
  // Each entry says where it is: { type: 'here' } on the page the panel was opened
  // from, { type: 'page', page } on another one, { type: 'tab' } in this tile.
  function placedBuiltins({ widgets, ids, pageId, groupOf, isDuplicable, table, tabTarget, members }) {
    const w = widgets && typeof widgets === 'object' ? widgets : {};
    const out = [];
    if (tabTarget) {
      for (const id of Array.isArray(members) ? members : []) {
        if (!id || id === tabTarget || id === 'custom' || String(id).includes('~') || !w[id]) continue;
        out.push({ kind: 'placed', id, base: id, category: builtinCategory(id, table), where: { type: 'tab' } });
      }
      return out;
    }
    for (const id of Array.isArray(ids) ? ids : []) {
      if (id === 'custom' || !w[id] || w[id].visible === false) continue;
      if (typeof groupOf === 'function' && groupOf(id)) continue;
      if (typeof isDuplicable === 'function' && isDuplicable(id)) continue;
      const where = w[id].page && w[id].page !== pageId ? { type: 'page', page: w[id].page } : { type: 'here' };
      out.push({ kind: 'placed', id, base: id, category: builtinCategory(id, table), where });
    }
    return out;
  }

  // 'all' | 'installed' | a category id.
  function filterEntries(entries, filter) {
    const list = Array.isArray(entries) ? entries : [];
    if (!filter || filter === 'all') return list;
    if (filter === 'installed') return list.filter((e) => e.installed);
    return list.filter((e) => e.category === filter);
  }

  // The filters worth offering for these entries: "all", "installed" when a
  // Store widget is present (or `alwaysInstalled`, so the empty state can point
  // at the Store), then each category that has something in it.
  function availableFilters(entries, alwaysInstalled) {
    const list = Array.isArray(entries) ? entries : [];
    const out = ['all'];
    if (alwaysInstalled || list.some((e) => e.installed)) out.push('installed');
    for (const c of CATEGORIES) if (list.some((e) => e.category === c)) out.push(c);
    return out;
  }

  // [[category, entries]] in the panel's order, empty categories left out.
  function groupByCategory(entries) {
    const list = Array.isArray(entries) ? entries : [];
    return CATEGORIES.map((c) => [c, list.filter((e) => e.category === c)]).filter(([, l]) => l.length);
  }

  return {
    CATEGORIES, CATEGORY_KEY, WIDGET_CATEGORIES, FROM_CATALOG, PREVIEW_TILES,
    previewPath, storeShot, packageCategory, catalogEntryForPackage, builtinCategory,
    buildEntries, placedBuiltins, filterEntries, availableFilters, groupByCategory,
  };
});
