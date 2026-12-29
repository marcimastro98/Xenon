// What a saved tile carries besides its place: its own style, its tab colours and,
// for a Browser tile, the address it shows. Pure; dashboard-presets.js reads it
// both ways (capture/normalize and insert).
'use strict';

(() => {
  const MAX_TABS = 6;             // the Browser tile's own cap
  const MAX_BROWSER_TILES = 32;   // how many tiles' addresses the settings keep
  const MAX_URL = 2048;

  // Re-validate a per-tile style through the shared normalizer — the SECURITY
  // boundary for style arriving inside an imported preset (unknown keys dropped).
  // Works in the browser (window global) and under node (require) for tests.
  function style(src) {
    const DI = (typeof window !== 'undefined' && window.DashboardInstances) ? window.DashboardInstances
      : (typeof require === 'function' ? require('../dashboard-instances.js') : null);
    return DI?.normalizeTileStyle ? DI.normalizeTileStyle(src) : null;
  }

  // A group's tab colours are keyed by each member's instance id, which a preset
  // does not keep (a copy gets a new id on install). They travel by base widget
  // id and are matched back to the new members when the group is built.
  function rekeyTabs(tileStyle, fromIds, toIds) {
    if (!tileStyle?.tabs?.items) return tileStyle;
    const items = {};
    fromIds.forEach((from, i) => {
      const to = toIds[i];
      if (to && !items[to] && Object.hasOwn(tileStyle.tabs.items, from)) items[to] = tileStyle.tabs.items[from];
    });
    return Object.assign({}, tileStyle, { tabs: Object.assign({}, tileStyle.tabs, { items }) });
  }

  // A Browser tile's setup as a preset keeps it: its tabs, the one in front and
  // whether the controls are hidden. null when there is nothing worth keeping.
  function browserSetup(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs)) return null;
    const tabs = raw.tabs.slice(0, MAX_TABS).map((tab) => ({ url: String(tab?.url || '').slice(0, MAX_URL) }));
    const chromeHidden = raw.chromeHidden === true;
    if (!chromeHidden && !tabs.some((tab) => tab.url)) return null;
    if (!tabs.length) tabs.push({ url: '' });
    const active = Math.max(0, Math.min(tabs.length - 1, Math.round(Number(raw.active)) || 0));
    return { tabs, active, chromeHidden };
  }

  // Adds the Browser setup to a single-tile preset's data, for a Browser only.
  function keepBrowser(data, raw) {
    const setup = data.widget === 'browser' ? browserSetup(raw) : null;
    if (setup) data.browser = setup;
    return data;
  }

  // The settings' per-tile addresses with `setup` stored for a new tile. A removed
  // copy leaves its entry behind and only so many are kept, so when there is no
  // room the entries of tiles that no longer exist go first.
  function seedBrowser(tiles, layout, id, setup) {
    const out = Object.assign({}, tiles);
    if (Object.keys(out).length >= MAX_BROWSER_TILES) {
      const alive = new Set(['browser', ...(layout?.copies || []).map((c) => c.id)]);
      Object.keys(out).forEach((key) => { if (!alive.has(key)) delete out[key]; });
    }
    out[id] = browserSetup(setup);
    return out;
  }

  // "127.0.0.1:8080" for the tab in front: enough to tell two presets apart, and
  // never the user name, password or query an address may carry.
  function browserHost(setup) {
    const url = String(setup?.tabs?.[setup.active]?.url || '').trim();
    if (!url) return '';
    try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : 'http://' + url).host; }
    catch { return ''; }
  }

  // A page's rows once it was arranged by hand (js/tile-arrange/): those it is on, or those it had before.
  function pageRows(o, key = 'rows') {
    return Number.isInteger(o?.[key]) && o[key] >= 4 && o[key] <= 96 ? o[key] : undefined;
  }

  // A page drawn as a honeycomb (js/comb/); a share code (`layout` given) names its
  // tiles by the widget they are.
  function comb(page, layout) {
    const Comb = (typeof window !== 'undefined' && window.CombFaces) ? window.CombFaces
      : (typeof require === 'function' ? require('../comb/comb-faces.js') : null);
    return (layout ? Comb?.portable(page, layout) : Comb?.normalize(page?.comb)) || undefined;
  }

  const api = { comb, pageRows, style, rekeyTabs, keepBrowser, seedBrowser, browserHost };
  if (typeof window !== 'undefined') window.PresetTileData = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
