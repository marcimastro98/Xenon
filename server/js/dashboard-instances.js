'use strict';
// Pure, requireable helpers for multi-instance widgets ("copies"). Shared by the
// client (window.DashboardInstances) and the server (require). No DOM/browser use.

// '~' separates a base widget id from a copy suffix; it never appears in a widget id.
function baseWidgetOf(instanceId) {
  return String(instanceId == null ? '' : instanceId).split('~')[0];
}

// Widgets converted to multi-instance and therefore safe to DUPLICATE (each phase
// adds more). Until a widget is here, the add/tab flows keep their single-instance
// (move) behaviour for it.
// `discord` is duplicable although its data comes from ONE local connection: a
// second tile is a second VIEW of it, and each keeps its own open tab (see
// server/js/discord-widget/tabs.js `tabOf`). Asked for on Discord by someone who wanted the
// notification feed above and the voice controls below, on one screen.
const DUPLICABLE_WIDGETS = new Set(['system', 'media', 'mic', 'audio', 'agenda', 'calendar', 'tasks', 'timer', 'notes', 'chat', 'deck', 'remote', 'browser', 'custom', 'discord']);
function isDuplicable(instanceId) { return DUPLICABLE_WIDGETS.has(baseWidgetOf(instanceId)); }

// Of the duplicable widgets, those whose COPIES are live mirrors of ONE shared
// primary instance — the primary physically owns the real interactive content
// (the System tile hosts the Volume/Microphone panes, Chat the single AI session,
// the Agenda host its sub-tabs, Media the now-playing). For these the primary must
// never be left hidden while a copy survives on another page: the copy would be
// left as a dead, non-interactive clone. Independent-per-instance widgets
// (deck/browser/remote) are deliberately excluded — each of their copies stands on
// its own and must never be swapped for the primary (that would shuffle a Deck's
// keys or a Browser's address).
const MIRROR_WIDGETS = new Set(['system', 'media', 'chat', 'mic', 'audio', 'agenda', 'calendar', 'tasks', 'timer', 'notes']);
function isMirrorWidget(instanceId) { return MIRROR_WIDGETS.has(baseWidgetOf(instanceId)); }

function makeCopyId(widgetId, existingIds) {
  const has = existingIds instanceof Set
    ? (id) => existingIds.has(id)
    : (id) => Array.isArray(existingIds) && existingIds.includes(id);
  let id;
  do { id = widgetId + '~' + Math.random().toString(36).slice(2, 6); } while (has(id));
  return id;
}

// Per-tile visual style. Additive + optional: a tile with no override stores no
// `style` at all (returns null), so an un-styled layout stays clean. Whitelisted
// exactly like every other layout field — unknown keys are dropped, which also
// makes this the security boundary for style arriving inside an imported preset.
const TILE_FONTS = ['inherit', 'inter', 'pressstart', 'vt323'];
function _tileHex(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : '';
}

// ── Per-tile DECOR (images + effects) ───────────────────────────────────────
// The image layer of a tile's style: a background picture, an ornamental frame
// and decorative overlay images (a dragon in a corner…).
// Images arrive one of three ways, each allowlisted: an inline base64 data URI
// (imported presets / the skill), a locally-uploaded `/uploads/…` file (manual),
// or a curated `preset` id that resolves to a bundled `/assets/decor/…` asset.
// Curated frames/overlays carry NO bytes, so a curated look keeps a share code
// tiny. Everything is clamped and budgeted so the layout blob can't balloon.
const TILE_DECOR_FITS = ['cover', 'contain', 'tile'];
const TILE_OVERLAY_ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
// Allowlisted id sets for curated assets, derived from the single manifest in
// tile-decor-presets.js (id → label/url) so adding a curated asset is ONE edit.
// Loaded before this file in index.html; require() covers node (server + tests).
const _TDP = (typeof window !== 'undefined' && window.TileDecorPresets)
  || (() => { try { return require('./look/tile-decor-presets.js'); } catch { return null; } })();
const TILE_FRAME_PRESETS = _TDP ? _TDP.TILE_DECOR_FRAMES.map(f => f.id) : [];
// Colour, glow, motion, pattern, glow and edge bar, plus the tile's controls.
// Absent (a stale page), those fields are dropped rather than trusted.
const _TDS = (typeof window !== 'undefined' && window.TileDecorSchema)
  || (() => { try { return require('./look/tile-decor-schema.js'); } catch { return null; } })();
const TILE_OVERLAY_PRESETS = _TDP ? _TDP.TILE_DECOR_OVERLAYS.map(o => o.id) : [];
// Per-image char caps (a data URI is ~1.37× the byte size). Generous but bounded.
const TILE_BG_MAX_CHARS = 1500000;      // ~1.1 MB background picture
const TILE_OVERLAY_MAX_CHARS = 900000;  // ~660 KB per overlay/frame
const TILE_DECOR_TOTAL_MAX = 3500000;   // whole-decor inline-bytes budget
const TILE_MAX_OVERLAYS = 8;
// svg+xml is accepted only as a base64 data: URI used as a CSS/border image — the
// browser renders it in secure static mode (no scripts, no external fetches), so
// pasted SVG decor is safe. Never route these into innerHTML.
const TILE_IMG_DATA_RE = /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;
const TILE_IMG_LOCAL_RE = /^\/(?:uploads|assets\/decor)\/[A-Za-z0-9._-]+$/;
// Returns a cleaned, allowlisted image src or '' — the boundary for any image
// reference reaching a tile (manual, imported or curated).
function _tileImageSrc(v, maxChars) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!s || s.length > (maxChars || TILE_BG_MAX_CHARS)) return '';
  return (TILE_IMG_LOCAL_RE.test(s) || TILE_IMG_DATA_RE.test(s)) ? s : '';
}
function _tileNum(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
}
// A two-stop colour gradient (both stops required) with an optional angle. Used
// as a tile/well background — either on its own or as a tint layered over an
// image. Carries no bytes, so it is always share-code friendly.
function _tileGrad(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const c1 = _tileHex(raw.c1), c2 = _tileHex(raw.c2);
  if (!c1 || !c2) return null;
  const g = { c1, c2 };
  const ang = _tileNum(raw.angle, 0, 360);
  if (ang != null) g.angle = Math.round(ang);
  return g;
}
// ── Per-tile SHAPE (the silhouette) ─────────────────────────────────────────
// A tile is a rectangle unless it says otherwise. A shape is either a curated
// preset id (carries no bytes) or an author's own SVG path in a unit square.
// The path is NEVER interpolated into CSS or markup: the renderer puts it in
// setAttribute('d', …) on an SVG <path>, which is inert. It is still validated
// hard here, because this is the boundary an imported preset arrives through:
// an allowlisted character set (no '<', no '"', no '(' — so no url(), no
// element, no comment), a length cap and a command-count cap.
const _TSP = (typeof window !== 'undefined' && window.TileShapePresets)
  || (() => { try { return require('./look/tile-shape-presets.js'); } catch { return null; } })();
const TILE_SHAPE_PRESETS = _TSP ? _TSP.TILE_SHAPES.map(s => s.id) : [];
const TILE_SHAPE_FITS = ['stretch', 'fit'];
const TILE_SHAPE_PATH_MAX = 1024;
const TILE_SHAPE_CMD_MAX = 200;
const TILE_SHAPE_PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]+$/;
function normalizeTileShape(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const preset = typeof raw.preset === 'string' ? raw.preset.trim() : '';
  if (preset === 'triangles') return { preset, face: true };   // drawn, not cut: no outline of its own (comb/tile-dial.js)
  // A curated preset wins over a hand-written path: it is the reviewed geometry.
  if (preset && TILE_SHAPE_PRESETS.includes(preset)) out.preset = preset;
  if (!out.preset) {
    const d = typeof raw.path === 'string' ? raw.path.trim() : '';
    const cmds = d ? (d.match(/[A-Za-z]/g) || []).length : 0;
    if (d && d.length <= TILE_SHAPE_PATH_MAX && cmds <= TILE_SHAPE_CMD_MAX
      && TILE_SHAPE_PATH_RE.test(d) && /^[Mm]/.test(d) && /[Zz]/.test(d)) out.path = d;
  }
  if (!out.preset && !out.path) return null;
  if (TILE_SHAPE_FITS.includes(raw.fit) && raw.fit !== 'stretch') out.fit = raw.fit;   // the default is not stored
  const inset = _tileNum(raw.inset, 0, 25);
  if (inset != null) out.inset = Math.round(inset);
  if (['circle', 'diamond'].includes(out.preset) && raw.face === true) out.face = true;   // one thing, large (the same)
  return out;
}

// A widget's own glyph (manifest `icon`): the icon its tab and its "+" result
// show instead of the generic puzzle. The same inert-path contract as the shape
// above (validated here, rendered only through setAttribute('d') on an SVG
// <path>, never as markup), in the 24x24 box every built-in widget icon uses.
// It is drawn the way those are, a 2 px round stroke in the text colour, so a
// package's glyph sits in a tab bar as one of the family; `fill: true` asks for
// a solid glyph instead. Up to 4 paths (a glyph is often a few strokes).
const WIDGET_ICON_PATH_MAX = 600;
const WIDGET_ICON_CMD_MAX = 80;
const WIDGET_ICON_PATHS_MAX = 4;
function normalizeWidgetIcon(raw) {
  if (raw == null) return null;
  const src = typeof raw === 'string' || Array.isArray(raw) ? { path: raw } : raw;
  if (!src || typeof src !== 'object') return null;
  const list = Array.isArray(src.path) ? src.path : [src.path];
  const paths = [];
  for (const v of list) {
    const d = typeof v === 'string' ? v.trim() : '';
    const cmds = d ? (d.match(/[A-Za-z]/g) || []).length : 0;
    if (!d || d.length > WIDGET_ICON_PATH_MAX || cmds > WIDGET_ICON_CMD_MAX
      || !TILE_SHAPE_PATH_RE.test(d) || !/^[Mm]/.test(d)) return null;
    paths.push(d);
  }
  if (!paths.length || paths.length > WIDGET_ICON_PATHS_MAX) return null;
  const out = { path: paths };
  if (src.fill === true) out.fill = true;
  return out;
}

function normalizeTileDecor(src) {
  if (!src || typeof src !== 'object') return null;
  const out = {};
  let bytes = 0;
  const spend = (s) => { if (s) bytes += s.length; };

  // Background (renders BEHIND the tile content): an image, a colour gradient,
  // or both (gradient layered over the image as a tint).
  if (src.bg && typeof src.bg === 'object') {
    const bg = {};
    const bsrc = _tileImageSrc(src.bg.src, TILE_BG_MAX_CHARS);
    if (bsrc) { bg.src = bsrc; spend(bsrc); }
    const grad = _tileGrad(src.bg.grad);
    if (grad) bg.grad = grad;
    if (bg.src || bg.grad) {
      if (TILE_DECOR_FITS.includes(src.bg.fit)) bg.fit = src.bg.fit;
      const dim = _tileNum(src.bg.dim, 0, 100); if (dim != null) bg.dim = Math.round(dim);
      const blur = _tileNum(src.bg.blur, 0, 20); if (blur != null) bg.blur = Math.round(blur);
      const op = _tileNum(src.bg.opacity, 0, 100); if (op != null) bg.opacity = Math.round(op);
      out.bg = bg;
    }
  }

  // Ornamental frame — a curated preset id OR an uploaded/data image (border-image).
  if (src.frame && typeof src.frame === 'object') {
    const frame = {};
    if (typeof src.frame.preset === 'string' && TILE_FRAME_PRESETS.includes(src.frame.preset)) {
      frame.preset = src.frame.preset;
    } else {
      const fsrc = _tileImageSrc(src.frame.src, TILE_OVERLAY_MAX_CHARS);
      if (fsrc) { frame.src = fsrc; spend(fsrc); }
    }
    if (frame.preset || frame.src) {
      const w = _tileNum(src.frame.width, 0, 40); if (w != null) frame.width = Math.round(w);
      if (_TDS) _TDS.tileFrameExtras(src.frame, frame);
      out.frame = frame;
    }
  }

  // Decorative overlays (render ABOVE the content, non-interactive).
  if (Array.isArray(src.overlays)) {
    const overlays = [];
    for (const raw of src.overlays) {
      if (overlays.length >= TILE_MAX_OVERLAYS) break;
      if (!raw || typeof raw !== 'object') continue;
      const ov = {};
      let osrc = '';
      if (typeof raw.preset === 'string' && TILE_OVERLAY_PRESETS.includes(raw.preset)) {
        ov.preset = raw.preset;
      } else {
        osrc = _tileImageSrc(raw.src, TILE_OVERLAY_MAX_CHARS);
        if (!osrc) continue;
        ov.src = osrc;
      }
      ov.anchor = TILE_OVERLAY_ANCHORS.includes(raw.anchor) ? raw.anchor : 'bottom-right';
      // Free placement: an explicit x/y (percent of the tile, overlay centre)
      // overrides the coarse anchor when BOTH are present, so a decoration can sit
      // exactly where the user dragged it rather than snapping to one of nine
      // corners. Guard against null (Number(null) === 0 would force a corner).
      if (raw.x != null && raw.y != null) {
        const ox = _tileNum(raw.x, 0, 100), oy = _tileNum(raw.y, 0, 100);
        if (ox != null && oy != null) { ov.x = Math.round(ox); ov.y = Math.round(oy); }
      }
      const size = _tileNum(raw.size, 1, 100); ov.size = size != null ? Math.round(size) : 40;
      const op = _tileNum(raw.opacity, 0, 100); if (op != null) ov.opacity = Math.round(op);
      const rot = _tileNum(raw.rotate, -180, 180); if (rot != null && Math.round(rot) !== 0) ov.rotate = Math.round(rot);
      if (raw.flip === true) ov.flip = true;
      if (_TDS) _TDS.tileOverlayExtras(raw, ov);
      overlays.push(ov); spend(osrc);
    }
    if (overlays.length) out.overlays = overlays;
  }

  if (_TDS) {
    const pattern = _TDS.normalizeTilePattern(src.pattern); if (pattern) out.pattern = pattern;
    const glow = _TDS.normalizeTileGlow(src.glow); if (glow) out.glow = glow;
    const bar = _TDS.normalizeTileBar(src.bar); if (bar) out.bar = bar;
  }

  // Over the inline-bytes budget → refuse wholesale (a hard, safe boundary).
  if (bytes > TILE_DECOR_TOTAL_MAX) return null;
  return Object.keys(out).length ? out : null;
}

// A tab group's own tab colours: the bar, and each tab by its member id. Only
// what the user set is stored; an empty tab entry is dropped.
const TILE_TAB_COLOR_KEYS = ['bg', 'text', 'activeBg', 'activeText'];
const TILE_TABS_MAX = 24;
const TILE_TAB_MEMBER_RE = /^[A-Za-z0-9_-]{1,48}(?:~[A-Za-z0-9_-]{1,16})?$/;
const TILE_TAB_RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
function normalizeTileTabs(src) {
  if (!src || typeof src !== 'object') return null;
  const out = {};
  const barBg = _tileHex(src.barBg);
  if (barBg) out.barBg = barBg;
  const items = {};
  const raw = src.items && typeof src.items === 'object' && !Array.isArray(src.items) ? src.items : {};
  Object.keys(raw).filter(mid => TILE_TAB_MEMBER_RE.test(mid) && !TILE_TAB_RESERVED.has(mid))
    .slice(0, TILE_TABS_MAX).forEach(mid => {
      const one = raw[mid] && typeof raw[mid] === 'object' ? raw[mid] : {};
      const entry = {};
      TILE_TAB_COLOR_KEYS.forEach(k => { const v = _tileHex(one[k]); if (v) entry[k] = v; });
      if (Object.keys(entry).length) items[mid] = entry;
    });
  if (Object.keys(items).length) out.items = items;
  return Object.keys(out).length ? out : null;
}

function normalizeTileStyle(src) {
  if (!src || typeof src !== 'object') return null;
  const out = { mode: src.mode === 'custom' ? 'custom' : 'inherit' };
  const accent = _tileHex(src.accent);
  const panel = _tileHex(src.panel);
  const text = _tileHex(src.text);
  if (accent) out.accent = accent;
  if (panel) out.panel = panel;
  if (text) out.text = text;
  // The panel background may be a two-colour gradient instead of a flat colour
  // (applied only in custom mode, like the other colour tokens).
  const panelGrad = _tileGrad(src.panelGrad);
  if (panelGrad) out.panelGrad = panelGrad;
  const mutedText = _tileHex(src.mutedText);
  if (mutedText) out.mutedText = mutedText;
  for (const key of ['surfaceAlt', 'controlColor', 'lineColor', 'accentText',
    'successColor', 'warningColor', 'dangerColor', 'infoColor']) {
    const value = _tileHex(src[key]);
    if (value) out[key] = value;
  }
  if (typeof src.contrastGuard === 'boolean') out.contrastGuard = src.contrastGuard;
  // 0 is allowed and means exactly that: no panel at all, only the widget's
  // content over the dashboard background. The old 0.05 floor made a fully
  // transparent card impossible to ask for.
  const pa = Number(src.panelAlpha);
  if (Number.isFinite(pa) && pa >= 0 && pa <= 1) out.panelAlpha = Math.round(pa * 100) / 100;
  const gb = Number(src.glassBlur);
  if (Number.isFinite(gb) && gb >= 0 && gb <= 40) out.glassBlur = Math.round(gb);
  const gs = Number(src.glassSaturate);
  if (Number.isFinite(gs) && gs >= 100 && gs <= 220) out.glassSaturate = Math.round(gs);
  // `scale`: the widget's text and keys, larger or smaller in the same space.
  for (const key of ['radius', 'borderStrength', 'shadowStrength', 'scale']) {
    const n = Number(src[key]);
    if (Number.isFinite(n) && n >= (key === 'scale' ? 0.8 : 0) && n <= 2) out[key] = Math.round(n * 100) / 100;
  }
  if (out.scale === 1) delete out.scale;
  if (TILE_FONTS.includes(src.font) && src.font !== 'inherit') out.font = src.font;
  // Shape, like decor, is orthogonal to the colour-token override: a tile can be
  // a hexagon while still following the global theme. Added before the "empty"
  // check below so a shape-only style counts as information.
  const shape = normalizeTileShape(src.shape);
  if (shape) out.shape = shape;
  // Decor (images + effects) is orthogonal to the colour-token override: it can
  // ride an otherwise-'inherit' tile, so a user can drop a dragon on a tile
  // without recolouring it. Added before the "empty" check so it counts.
  const decor = normalizeTileDecor(src.decor);
  if (decor) out.decor = decor;
  // The widget's own buttons and fields, also independent of the colour mode.
  const controls = _TDS ? _TDS.normalizeTileControls(src.controls) : null;
  if (controls) out.controls = controls;
  // A tab group's tab colours, also independent of the colour mode.
  const tabs = normalizeTileTabs(src.tabs);
  if (tabs) out.tabs = tabs;
  // A style that only says "inherit" with nothing set carries no information.
  if (out.mode === 'inherit' && Object.keys(out).length === 1) return null;
  return out;
}

// Validate saved copies: known widget, page clamped to pageIds, geometry coerced,
// unique well-formed ids. Invalid entries are dropped.
function normalizeCopies(rawCopies, widgets, pageIds) {
  if (!Array.isArray(rawCopies)) return [];
  const validPages = new Set(Array.isArray(pageIds) ? pageIds : []);
  const firstPage = (pageIds && pageIds[0]) || 'dashboard';
  const seen = new Set();
  const out = [];
  rawCopies.forEach((c) => {
    if (!c || typeof c !== 'object') return;
    const id = String(c.id || '').trim();
    const widget = String(c.widget || '').trim();
    if (!id || id.indexOf('~') < 0 || seen.has(id)) return;
    if (!widgets || !widgets[widget]) return;
    seen.add(id);
    const item = {
      id,
      widget,
      x: Math.max(0, Math.round(Number(c.x)) || 0),
      y: Math.max(0, Math.round(Number(c.y)) || 0),
      w: Math.max(1, Math.round(Number(c.w)) || 1),
      h: Math.max(1, Math.round(Number(c.h)) || 1),
      page: validPages.has(c.page) ? c.page : firstPage,
    };
    const style = normalizeTileStyle(c.style);
    if (style) item.style = style;
    out.push(item);
  });
  return out;
}

// All tile placements on a page: visible primary widgets + copies, as
// { instanceId, widget, x, y, w, h }. Used for occupancy and the "+" drop-zone.
function placementsForPage(layout, pageId) {
  const out = [];
  const widgets = (layout && layout.widgets) || {};
  Object.keys(widgets).forEach((id) => {
    const w = widgets[id];
    if (w && w.visible && w.page === pageId) {
      out.push({ instanceId: id, widget: id, x: w.x || 0, y: w.y || 0, w: w.w || 1, h: w.h || 1 });
    }
  });
  (Array.isArray(layout && layout.copies) ? layout.copies : []).forEach((c) => {
    if (c && c.page === pageId) {
      out.push({ instanceId: c.id, widget: c.widget, x: c.x || 0, y: c.y || 0, w: c.w || 1, h: c.h || 1 });
    }
  });
  return out;
}

const _tileDecorExports = {
  normalizeTileDecor,
  TILE_DECOR_FITS, TILE_OVERLAY_ANCHORS,
  TILE_FRAME_PRESETS, TILE_OVERLAY_PRESETS, TILE_MAX_OVERLAYS,
  // The image-src allowlist, exported so the render path (dashboard-layout/presets-section-and-tile-decor.js
  // safeTileImageSrc) re-invokes the SAME validator at the DOM edge instead of
  // keeping a hand-copied regex pair that could drift.
  tileImageSrc: (v) => _tileImageSrc(v),
  // The shape validator, exported so the SDK manifest door (sdk-widgets.js) and
  // the render path use the SAME boundary a shared preset goes through.
  normalizeTileShape,
  TILE_SHAPE_PRESETS, TILE_SHAPE_FITS,
  // The widget-icon validator: the manifest door (sdk-widgets.js) and the
  // renderers (custom-widget.js) run the same boundary.
  normalizeWidgetIcon,
};
if (typeof window !== 'undefined') {
  window.DashboardInstances = { baseWidgetOf, makeCopyId, normalizeCopies, normalizeTileStyle, normalizeTileTabs, TILE_TAB_COLOR_KEYS, TILE_FONTS, placementsForPage, isDuplicable, DUPLICABLE_WIDGETS, isMirrorWidget, MIRROR_WIDGETS, ..._tileDecorExports };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { baseWidgetOf, makeCopyId, normalizeCopies, normalizeTileStyle, normalizeTileTabs, TILE_TAB_COLOR_KEYS, TILE_FONTS, placementsForPage, isDuplicable, DUPLICABLE_WIDGETS, isMirrorWidget, MIRROR_WIDGETS, ..._tileDecorExports };
}
