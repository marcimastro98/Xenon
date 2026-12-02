'use strict';

// What a package (share code kind 'bundle') holds, counted the same way everywhere: the
// import window, the "Create a package" summary, the Store card and its page, the site's
// catalog, the creators' build (xenon-creator build-preset) and Bit's dry run.
//
// It also reads the parts a package gained in 5.3.2, which travel as data and are applied
// through paths that already check them on the server:
//   icons    { manifest, icons }   an icon pack       -> POST /icon-pack
//   sounds   { manifest, clips }   a sound pack       -> POST /sound-pack
//   desktop  [{ widget, surface, position, size, show }] widgets on the desktop or the
//            overlay, placed like Bit places them    -> the layerPlace action
//   pump     { base, moments, leds, look, style, gauge } a pump screen's setup -> POST /pump
//   outfit   [item ids] what Bit wears. Never ownership: Bit puts on only the items the
//            person already has (POST /api/bit/wear refuses any other).
// Nothing here is trusted: each reader keeps known fields and caps the lists.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BundleContents = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // The order a package's contents are said in, everywhere.
  const PARTS = Object.freeze(['theme', 'wallpaper', 'bg', 'topbar', 'pages', 'widgets', 'scenes', 'decks',
    'icons', 'sounds', 'desktop', 'pump', 'outfit']);
  // The caps of preset-share.js (BUNDLE_MAX_WIDGETS, BUNDLE_MAX_DECKS), here for the new parts.
  const MAX_DESKTOP = 12;
  const MAX_OUTFIT = 6;                      // one item per place on Bit (bit-wardrobe.js SLOTS)
  const MAX_COUNT = 99;
  const PUMP_MAX_CHARS = 8000;
  // The choices of the layerPlace action (js/capabilities/capability-catalog.js).
  const SURFACES = Object.freeze(['desktop', 'overlay']);
  const POSITIONS = Object.freeze(['top-right', 'top-left', 'top', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']);
  const SIZES = Object.freeze(['medium', 'button', 'hud', 'small', 'large']);
  const SHOWS = Object.freeze(['always', 'gaming', 'notGaming']);
  // A built-in tile id or a Store widget's package id (js/layers/layers-model.js WIDGET_RE, PKG_RE).
  const WIDGET_RE = /^(?:[a-z][a-z0-9]{0,31}|[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/;
  const ITEM_RE = /^[a-z][a-zA-Z0-9]{1,31}$/;   // server/bit/items.js
  const PUMP_PARTS = Object.freeze(['base', 'moments', 'leds', 'look', 'style', 'gauge']);

  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const pick = (v, list) => (list.includes(v) ? v : list[0]);

  function readDesktop(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const r of raw.slice(0, MAX_DESKTOP)) {
      if (!isObject(r) || typeof r.widget !== 'string' || !WIDGET_RE.test(r.widget)) continue;
      out.push({ widget: r.widget, surface: pick(r.surface, SURFACES), position: pick(r.position, POSITIONS), size: pick(r.size, SIZES), show: pick(r.show, SHOWS) });
    }
    return out;
  }

  function readOutfit(raw) {
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((id) => typeof id === 'string' && ITEM_RE.test(id)))].slice(0, MAX_OUTFIT);
  }

  // A picture face keeps only Xenon's own art: a picture of the author's (an /uploads/ path)
  // is not in the package and would show nothing on another PC.
  function ownArt(face) {
    if (!isObject(face) || !Array.isArray(face.items)) return face;
    return { ...face, items: face.items.filter((it) => typeof it === 'string' && it.startsWith('art:')) };
  }

  // The parts of one screen's setup; the server's pump model checks every value again.
  function readPump(raw) {
    if (!isObject(raw) || !isObject(raw.base)) return null;
    const out = {};
    for (const key of PUMP_PARTS) if (raw[key] !== undefined) out[key] = raw[key];
    out.base = ownArt(out.base);
    if (Array.isArray(out.moments)) out.moments = out.moments.map((m) => (isObject(m) ? { ...m, show: ownArt(m.show) } : m));
    return JSON.stringify(out).length <= PUMP_MAX_CHARS ? out : null;
  }

  // An icon or sound pack as its own code carries it: a manifest and its list.
  const readPack = (raw, list) => (isObject(raw) && isObject(raw.manifest) && Array.isArray(raw[list]) && raw[list].length ? raw : null);

  const sized = (list) => (Array.isArray(list) ? list.filter(Boolean).length : 0);

  // { part: count } for the parts a package's data holds; none at all is {}.
  function count(data) {
    const d = isObject(data) ? data : {};
    const widgets = Array.isArray(d.widgets) ? d.widgets.filter(isObject) : [];
    const scenes = widgets.filter((w) => w.surface === 'ambient').length;
    const raw = {
      theme: isObject(d.theme) ? 1 : 0,
      wallpaper: d.wallpaper ? 1 : 0,
      bg: isObject(d.bg) && typeof d.bg.code === 'string' && d.bg.code.trim() ? 1 : 0,
      topbar: isObject(d.topbar) ? 1 : 0,
      pages: Array.isArray(d.pages) ? d.pages.filter((p) => isObject(p) && p.data).length : 0,
      widgets: widgets.length - scenes,
      scenes,
      decks: sized(d.decks),
      icons: readPack(d.icons, 'icons') ? 1 : 0,
      sounds: readPack(d.sounds, 'clips') ? 1 : 0,
      desktop: readDesktop(d.desktop).length,
      pump: readPump(d.pump) ? 1 : 0,
      outfit: readOutfit(d.outfit).length,
    };
    return normalize(raw) || {};
  }

  // A catalog entry's `contents`, rebuilt key by key; null when it says nothing.
  function normalize(raw) {
    if (!isObject(raw)) return null;
    const out = {};
    for (const part of PARTS) {
      const n = raw[part];
      if (Number.isInteger(n) && n > 0) out[part] = Math.min(n, MAX_COUNT);
    }
    return Object.keys(out).length ? out : null;
  }

  // [[part, count]] in the order they are said.
  const list = (contents) => Object.entries(normalize(contents) || {});

  // The words for each part (i18n keys bundle_has_*). A part that can be several says how
  // many: one template for one, one for more, so each language words its own plural.
  const ONE = Object.freeze({
    theme: 'Theme', wallpaper: 'Wallpaper', bg: 'Animated background', topbar: 'Top bar', icons: 'Icon pack',
    sounds: 'Sound pack', desktop: 'Desktop layout', pump: 'Pump screen', outfit: 'Outfit for Bit',
  });
  const MANY = Object.freeze({
    pages: ['{n} page', '{n} pages'], widgets: ['{n} widget', '{n} widgets'],
    scenes: ['{n} Ambient scene', '{n} Ambient scenes'], decks: ['{n} Deck profile', '{n} Deck profiles'],
  });

  // ["Theme", "3 widgets", ...] through `tr(key, fallback)`, the app's or the site's.
  function words(contents, tr) {
    const say = typeof tr === 'function' ? tr : (_k, f) => f;
    return list(contents).map(([part, n]) => {
      if (ONE[part]) return say('bundle_has_' + part, ONE[part]);
      const [one, more] = MANY[part];
      return n === 1 ? say('bundle_has_' + part + '_one', one).replace('{n}', '1')
        : say('bundle_has_' + part + '_many', more).replace('{n}', String(n));
    });
  }

  return Object.freeze({
    PARTS, MAX_DESKTOP, MAX_OUTFIT, SURFACES, POSITIONS, SIZES, SHOWS,
    count, normalize, list, words, readDesktop, readOutfit, readPump, readPack,
  });
});
