'use strict';
// Pure, requireable helpers for the Deck widget. Shared by the client
// (window.DeckModel) and tests (require). No DOM/browser use.

const DECK_MIN = 1;
// Up to 8 keys per axis (Stream Deck XL is 8 wide): a wide deck screen needs more
// than 6 columns to fill edge-to-edge with square caps instead of letterboxing.
const DECK_MAX = 8;

// Target cell footprint (px, including the inter-key gap budget) for each key-size
// preset. Used by gridForSize to decide how many columns/rows fit a given tile so
// the deck shows "more, smaller keys" or "fewer, larger keys" as the user prefers.
const KEY_SIZES = { sm: 56, md: 76, lg: 104 };
const KEY_GAP = 10;
// Inter-key gap per key-size preset. MUST mirror `--deck-gap` in DeckPanel.css
// (7/10/13px by data-keysize): gridForSize computes how many caps fit using this
// same gap, so a mismatch makes the JS count disagree with the CSS square-cap
// edge and the grid letterboxes or overflows ("sfasa") at certain tile sizes.
const KEY_GAPS = { sm: 7, md: 10, lg: 13 };

// Per-key tap feedback animations (the visual played when a key fires) and image
// fit modes (how an uploaded picture sits inside the square cap).
const PRESS_FX = ['glow', 'press', 'stay', 'flash', 'off'];
const ICON_FITS = ['cover', 'contain', 'small'];

// Per-key styling enums. First entry is always the default (and is NOT persisted
// on the key — only non-default choices are stored, like pressColor).
const GRAD_DIRS = ['d', 'v', 'r'];                   // gradient direction: diagonal / vertical / radial
const LABEL_POSITIONS = ['bottom', 'top', 'hidden'];  // where the title sits on the cap
const STYLE_SIZES = ['md', 'sm', 'lg'];               // label / icon size presets
const KEY_ANIMS = ['none', 'breathe', 'shift'];       // ambient cap animation
const STATE_ANIMS = ['none', 'pulse', 'breathe', 'blink'];   // motion only while a key is on
// How a key answers a press (key.mode; 'button' is the default and never stored).
// A switch is key.toggle, as it always was. 'momentary' runs press/release and is
// on while held, 'repeat' runs tap again and again while held, 'cycle' steps
// through up to CYCLE_MAX faces, each with its own action.
const KEY_MODES = ['button', 'momentary', 'repeat', 'cycle'];
const CYCLE_MAX = 8;                 // states of a cycle key, the base face included
const AUTO_OFF_MAX_S = 3600;         // a switch turns itself off after at most an hour
// Every trigger slot a key can hold: the three gestures, a switch's tap when on,
// a momentary key's press and release, and a cycle key's states after the first.
// One list, so the editor, the share sanitizer and its import review agree.
const KEY_TRIGGERS = ['tap', 'tapOff', 'double', 'hold', 'press', 'release']
  .concat(Array.from({ length: CYCLE_MAX - 1 }, (_, i) => 'cycle' + (i + 1)));
// [min, max, default] in ms. Only values off the default are stored.
const KEY_TIMING = { hold: [300, 2000, 500], double: [150, 600, 260] };
const KEY_REPEAT = { delay: [100, 2000, 400], every: [50, 2000, 150] };
// Deck-level presentation enums (whole-device look).
const CAP_STYLES = ['lcd', 'flat', 'neon', 'glass', 'vivid'];  // key-cap material
const KEY_SHAPES = ['rounded', 'square', 'circle'];   // cap corner shape
// 'theme' paints the body with the dashboard's own tile surface, so it follows theme changes.
// 'glass': a clear body, light through it, no blur (a backdrop-filter is a per-frame GPU cost).
const PLATE_STYLES = ['graphite', 'carbon', 'steel', 'midnight', 'glass', 'theme', 'none']; // chassis faceplate

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampStr(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

// A colour field must be a clean hex (it is interpolated into CSS color-mix()
// at render time); anything else yields '' so the field is simply dropped.
function cleanHex(value) {
  const v = String(value == null ? '' : value).trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : '';
}

// Deck decoration image: an inline data: URI (own artwork — the same shape the key
// faces already carry) or a bundled /assets/decor asset. Bounded; anything else →
// '' so the field is simply dropped. Kept as data so it rides the deck config the
// way key images do (no dependency on the layout-scoped tile-asset GC).
const DECK_DECOR_MAX = 1500000;
// svg+xml accepted only as a base64 data: URI painted as a CSS/well image (secure
// static mode — no scripts/fetches), so pasted-SVG decor is safe. Never innerHTML.
const DECK_DECOR_RE = /^(?:data:image\/(?:png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}|\/assets\/decor\/[A-Za-z0-9._-]+)$/;
function deckDecorSrc(v) {
  const s = String(v == null ? '' : v).trim();
  return (s && s.length <= DECK_DECOR_MAX && DECK_DECOR_RE.test(s)) ? s : '';
}
// A two-stop colour gradient (both stops required) + angle. Carries no bytes, so
// a gradient look is always share-code friendly. Mirrors the tile _tileGrad.
function deckGrad(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const c1 = cleanHex(raw.c1), c2 = cleanHex(raw.c2);
  if (!c1 || !c2) return null;
  return { c1, c2, angle: clampInt(raw.angle, 0, 360, 135) };
}
// Free-form background behind the key grid (the "well"): an image, a colour
// gradient, or both (gradient layered over the image), plus fit/dim/blur.
function normalizeDeckWellImage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const src = deckDecorSrc(raw.src);
  const grad = deckGrad(raw.grad);
  if (!src && !grad) return null;
  const out = {
    fit: ['cover', 'contain', 'tile'].includes(raw.fit) ? raw.fit : 'cover',
    dim: clampInt(raw.dim, 0, 85, 30),
    blur: clampInt(raw.blur, 0, 20, 0),
  };
  if (src) out.src = src;
  if (grad) out.grad = grad;
  // Provenance: a look that arrived inside someone else's shared profile is
  // marked so exports can refuse to redistribute it (sticky across edits, like
  // every other imported flag). Must survive normalization or it dies on save.
  if (raw.imported === true) out.imported = true;
  return out;
}
// Styling for the now-playing / volume strip: a custom backdrop image, a colour
// gradient and/or an accent tint. Empty collapses to null.
function normalizeDeckMediaStyle(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const src = deckDecorSrc(raw.src);
  if (src) { out.src = src; out.dim = clampInt(raw.dim, 0, 85, 40); }
  const grad = deckGrad(raw.grad);
  if (grad) out.grad = grad;
  const accent = cleanHex(raw.accent);
  if (accent) out.accent = accent;
  if (raw.imported === true) out.imported = true;
  return (out.src || out.grad || out.accent) ? out : null;
}

// Visual presentation that belongs to one profile. Missing fields inherit the
// Deck instance defaults, while an explicit null decoration means "no artwork"
// even when an older instance-level default exists.
function normalizeDeckLook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  let seen = false;
  if (CAP_STYLES.includes(raw.capStyle)) { out.capStyle = raw.capStyle; seen = true; }
  if (KEY_SHAPES.includes(raw.keyShape)) { out.keyShape = raw.keyShape; seen = true; }
  if (PLATE_STYLES.includes(raw.plate)) { out.plate = raw.plate; seen = true; }
  if (Object.prototype.hasOwnProperty.call(raw, 'transparency') && Number.isFinite(Number(raw.transparency))) {
    out.transparency = clampInt(raw.transparency, 0, 100, 0);
    seen = true;
  }
  if (Object.prototype.hasOwnProperty.call(raw, 'wellImage')) {
    const value = normalizeDeckWellImage(raw.wellImage);
    if (value || raw.wellImage === null) { out.wellImage = value; seen = true; }
  }
  if (Object.prototype.hasOwnProperty.call(raw, 'mediaStyle')) {
    const value = normalizeDeckMediaStyle(raw.mediaStyle);
    if (value || raw.mediaStyle === null) { out.mediaStyle = value; seen = true; }
  }
  // Deck-wide on/off cues for every key that follows a state: a lit ring while
  // on, dimmed while off. Opt-in (absent = off), on top of each key's own look.
  if (raw.litRing === true) { out.litRing = true; seen = true; }
  if (raw.dimOff === true) { out.dimOff = true; seen = true; }
  // Keys without a colour of their own, the key well and the music strip take the
  // theme's accent, live (a CSS var, so a theme change repaints them).
  if (raw.themeColors === true) { out.themeColors = true; seen = true; }
  return seen ? out : null;
}

// Keep `raw` only when it is one of the allowed NON-DEFAULT choices (list[0] is
// the default and is never persisted — absent means default).
function optionalEnum(raw, list) {
  return (raw !== list[0] && list.includes(raw)) ? raw : '';
}

// Touch-slider targets a slider key can drive. Each maps to one existing
// registry action's absolute mode, so a slider never widens the action surface.
const SLIDER_TARGETS = ['volume', 'appVolume', 'spotifyVolume', 'obsInput', 'haLight', 'discordInput', 'discordOutput'];

function normalizeSlider(raw) {
  if (!raw || typeof raw !== 'object' || !SLIDER_TARGETS.includes(raw.target)) return null;
  const slider = { target: raw.target, orient: raw.orient === 'h' ? 'h' : 'v' };
  if (raw.target === 'appVolume') {
    slider.app = clampStr(raw.app, 120);
    if (!slider.app) return null;
  } else if (raw.target === 'haLight') {
    slider.entity = clampStr(raw.entity, 80);
    if (!slider.entity) return null;
  } else if (raw.target === 'obsInput') {
    slider.source = clampStr(raw.source, 200);
    if (!slider.source) return null;
  }
  return slider;
}

// Read a set of [min, max, default] timings; null when every one is the default.
function normalizeTimings(raw, spec) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const name of Object.keys(spec)) {
    const [min, max, def] = spec[name];
    const v = clampInt(raw[name], min, max, def);
    if (v !== def) out[name] = v;
  }
  return Object.keys(out).length ? out : null;
}

// One further face of a cycle key: only what differs from the base face.
function normalizeCycleFace(raw) {
  const face = {};
  if (!raw || typeof raw !== 'object') return face;
  const label = clampStr(raw.label, 40);
  if (label) face.label = label;
  const icon = normalizeStateIcon(raw.icon);
  if (icon) face.icon = icon;
  for (const f of ['color', 'color2', 'iconColor', 'labelColor']) {
    const c = cleanHex(raw[f]);
    if (c) face[f] = c;
  }
  return face;
}

// How an action key behaves when pressed (see KEY_MODES). Each piece is kept
// only where it means something, so a plain button stores none of it.
function normalizeKeyBehavior(raw, key) {
  const mode = optionalEnum(raw.mode, KEY_MODES);
  if (mode) key.mode = mode;
  // Switch: each tap flips the key between on and off. The off tap runs
  // triggers.tapOff when there is one (else tap again). With no bound state
  // the key keeps its own on/off as a named Deck state (see keyStateBinding).
  // A behaviour replaces it: a key is one or the other.
  else if (raw.toggle === true) key.toggle = true;
  const held = mode === 'momentary' || mode === 'repeat';
  // Ask for a second tap before running, for keys that are costly to hit by
  // mistake (shut down, end stream). A key that acts while held cannot wait.
  if (raw.confirm === true && !held) key.confirm = true;
  const timing = held ? null : normalizeTimings(raw.timing, KEY_TIMING);
  if (timing) key.timing = timing;
  // A switch that turns itself off: seconds after it was turned on.
  if (key.toggle) {
    const autoOff = clampInt(raw.autoOff, 0, AUTO_OFF_MAX_S, 0);
    if (autoOff) key.autoOff = autoOff;
  }
  if (mode === 'repeat') {
    const repeat = normalizeTimings(raw.repeat, KEY_REPEAT);
    if (repeat) key.repeat = repeat;
  }
  if (mode === 'cycle') {
    const faces = Array.isArray(raw.cycle) ? raw.cycle.slice(0, CYCLE_MAX - 1).map(normalizeCycleFace) : [];
    key.cycle = faces.length ? faces : [{}];
    // A cycle key's faces are its states; it follows no other state.
    delete key.state;
    delete key.stateStyle;
    delete key.dimOff;
    delete key.unlit;
  }
}

// The shortcut rule lives in js/deck/deck-shortcuts.js. A page that loads the model
// without that file keeps the stored text as it is, so normalizing there can
// never delete a shortcut set somewhere else.
let _deckShortcuts = null;
function keyShortcut(raw) {
  if (!_deckShortcuts) {
    if (typeof window !== 'undefined' && window.DeckShortcuts) _deckShortcuts = window.DeckShortcuts;
    else if (typeof require === 'function') {
      try { _deckShortcuts = require('./deck-shortcuts.js'); } catch { /* not beside the model */ }
    }
  }
  if (_deckShortcuts) return _deckShortcuts.normalizeShortcut(raw);
  return typeof raw === 'string' ? clampStr(raw, 40) : '';
}

function normalizeKey(raw, cols, rows) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind === 'folder' ? 'folder' : (raw.kind === 'action' ? 'action' : (raw.kind === 'slider' ? 'slider' : null));
  if (!kind) return null;
  const key = {
    // id assigned once on normalization; re-normalizing the same raw object yields a new id.
    id: clampStr(raw.id, 64) || ('k_' + Math.random().toString(36).slice(2, 8)),
    kind,
    title: clampStr(raw.title, 40),
    icon: normalizeIcon(raw.icon),
    // Tap feedback animation played when the key fires (glow ring by default).
    press: PRESS_FX.includes(raw.press) ? raw.press : 'glow',
  };
  // Accent must be a clean hex colour (it is interpolated into a CSS color-mix()
  // at render time); anything else is dropped so the key simply has no tint.
  const bg = cleanHex(raw.bg);
  if (bg) key.bg = bg;
  // Optional second accent → the cap face becomes a two-colour gradient. Only
  // meaningful alongside a primary accent; the direction defaults to diagonal.
  const bg2 = bg ? cleanHex(raw.bg2) : '';
  if (bg2) {
    key.bg2 = bg2;
    const dir = optionalEnum(raw.bgDir, GRAD_DIRS);
    if (dir) key.bgDir = dir;
  }
  // Optional backdrop picture: a separate layer UNDER the icon/label (unlike an
  // icon of type 'image', which IS the face). `dim` darkens it for legibility.
  if (raw.bgImage && typeof raw.bgImage === 'object') {
    const value = clampStr(raw.bgImage.value, ICON_MAX.image);
    if (/^(data:image\/|blob:|https?:\/\/)/i.test(value)) {
      // dim = legibility scrim (0–85%); blur = backdrop softening in px (0–20).
      key.bgImage = { value, dim: clampInt(raw.bgImage.dim, 0, 85, 35), blur: clampInt(raw.bgImage.blur, 0, 20, 0) };
    }
  }
  // Optional icon / label styling (absent = theme defaults).
  const iconColor = cleanHex(raw.iconColor);
  if (iconColor) key.iconColor = iconColor;
  const labelColor = cleanHex(raw.labelColor);
  if (labelColor) key.labelColor = labelColor;
  const labelPos = optionalEnum(raw.labelPos, LABEL_POSITIONS);
  if (labelPos) key.labelPos = labelPos;
  const labelSize = optionalEnum(raw.labelSize, STYLE_SIZES);
  if (labelSize) key.labelSize = labelSize;
  if (raw.labelBold === true) key.labelBold = true;
  const iconSize = optionalEnum(raw.iconSize, STYLE_SIZES);
  if (iconSize) key.iconSize = iconSize;
  // Ambient cap animation (renderer keeps these cheap: opacity/transform layers).
  const anim = optionalEnum(raw.anim, KEY_ANIMS);
  if (anim) key.anim = anim;
  // Optional colour for the tap-feedback effect (glow / blink / hold tint). Same hex
  // validation as the accent; dropped when absent so the effect uses its default.
  const pressColor = cleanHex(raw.pressColor);
  if (pressColor) key.pressColor = pressColor;
  if (kind === 'folder') {
    key.folder = normalizeFolder(raw.folder, cols, rows);
  } else if (kind === 'slider') {
    // A touch fader: continuous control over one target. No triggers/state —
    // the drag itself is the interaction. Invalid target → the key drops.
    key.slider = normalizeSlider(raw.slider);
    if (!key.slider) return null;
  } else {
    key.triggers = (raw.triggers && typeof raw.triggers === 'object' && !Array.isArray(raw.triggers))
      ? Object.assign({}, raw.triggers)
      : {};
    // A keyboard shortcut that runs this key from anywhere on the PC.
    const shortcut = keyShortcut(raw.shortcut);
    if (shortcut) key.shortcut = shortcut;
    if (raw.state && typeof raw.state === 'object' && raw.state.source) {
      key.state = { source: clampStr(raw.state.source, 32) };
      if (raw.state.scene) key.state.scene = clampStr(raw.state.scene, 200);
      if (raw.state.input) key.state.input = clampStr(raw.state.input, 200);
      // Streamer.bot global binding: the global's name (+ optional value to match).
      if (raw.state.name) key.state.name = clampStr(raw.state.name, 200);
      if (raw.state.value != null) key.state.value = clampStr(raw.state.value, 200);
      // Home Assistant entity binding: the entity id whose live state drives .is-on.
      if (raw.state.entity) key.state.entity = clampStr(raw.state.entity, 80);
      // Output-device binding: the device id the key is on for (same id the
      // audioDevice picker stores; 260 = the action's own cap).
      if (raw.state.device) key.state.device = clampStr(raw.state.device, 260);
      // Recording binding: screen id (or 'primary') or target ('window') so
      // two Record keys on different screens do not both light at once.
      if (raw.state.screen) key.state.screen = clampStr(raw.state.screen, 256);
      if (raw.state.target === 'screen' || raw.state.target === 'window') key.state.target = raw.state.target;
      // Backfill screen/target for keys saved before per-screen binding existed.
      if (key.state.source === 'recordingOn' && !key.state.screen && !key.state.target) {
        const inferred = inferRecordingScope(key.triggers);
        if (inferred.target) key.state.target = inferred.target;
        if (inferred.screen) key.state.screen = inferred.screen;
      }
    }
    // Optional alternate face while the bound state is ON (a toggle key that
    // changes glyph/label/colour per state). Same caps/validation as the base face.
    if (raw.stateStyle && typeof raw.stateStyle === 'object') {
      const ss = {};
      const ssIcon = normalizeStateIcon(raw.stateStyle.icon);
      if (ssIcon) ss.icon = ssIcon;
      const ssLabel = clampStr(raw.stateStyle.label, 40);
      if (ssLabel) ss.label = ssLabel;
      const ssColor = cleanHex(raw.stateStyle.color);
      if (ssColor) ss.color = ssColor;
      // The rest of the lit face: its own icon and label colours, a second
      // colour for a gradient, a glowing ring and a motion that plays only
      // while on (a recording key that pulses), so on and off read at a glance.
      const ssIconColor = cleanHex(raw.stateStyle.iconColor);
      if (ssIconColor) ss.iconColor = ssIconColor;
      const ssLabelColor = cleanHex(raw.stateStyle.labelColor);
      if (ssLabelColor) ss.labelColor = ssLabelColor;
      // A second colour alone fades from the key's own colour: the editor offers
      // it on its own, and dropping it made the pick do nothing.
      const ssColor2 = cleanHex(raw.stateStyle.color2);
      if (ssColor2) ss.color2 = ssColor2;
      if (raw.stateStyle.ring === true) ss.ring = true;
      const ssAnim = optionalEnum(raw.stateStyle.anim, STATE_ANIMS);
      if (ssAnim) ss.anim = ssAnim;
      if (Object.keys(ss).length) key.stateStyle = ss;
    }
    // Dim the face while the key is off, so the lit one stands out in a row.
    if (raw.dimOff === true) key.dimOff = true;
    // The user chose one face over the state its action brings (Instant Replay on...):
    // remembered so the editor does not bring that state back on the next open.
    if (raw.unlit === true && !key.state) key.unlit = true;
    normalizeKeyBehavior(raw, key);
    // Optional live value shown ON the key face (a ticking timer countdown, an
    // SDK widget's published state text) — rendered via textContent, never markup.
    if (raw.live && typeof raw.live === 'object' && DECK_LIVE_SOURCES.includes(raw.live.source)) {
      key.live = { source: raw.live.source };
      if (raw.live.name) key.live.name = clampStr(raw.live.name, 200);
      // A Vitals key names one of the fixed meters; anything else follows the emptiest.
      if (key.live.source === 'vitals' && !DECK_VITALS_METERS.includes(key.live.name)) key.live.name = 'lowest';
    }
    // Optional LED reaction: light the RGB when this key fires ('press') or while
    // its bound state is active ('state'). Requires a valid hex colour, else dropped.
    const lightColor = raw.light && typeof raw.light === 'object' ? cleanHex(raw.light.color) : '';
    if (lightColor) {
      key.light = {
        when: raw.light.when === 'state' ? 'state' : 'press',
        color: lightColor,
        style: ['solid', 'breathing', 'cycle'].includes(raw.light.style) ? raw.light.style : 'solid',
      };
    }
  }
  return key;
}

// Per-type value limits. An emoji is a handful of code points; a builtin is a
// short library id; an image is a data:/blob:/http(s) URL — a data URL of even a
// small downscaled icon runs to tens of thousands of chars, so it gets a far
// larger cap (clamping to 256 truncated it into a corrupt URL → broken image).
const ICON_MAX = { emoji: 32, builtin: 48, image: 1_500_000 };

function normalizeIcon(raw) {
  const type = raw && (raw.type === 'image' || raw.type === 'builtin') ? raw.type : 'emoji';
  let value = clampStr(raw && raw.value, ICON_MAX[type]);
  // An image value must be a safe, self-contained reference (no javascript:, etc.).
  // Anything else is dropped so the key falls back to its default glyph.
  if (type === 'image' && !/^(data:image\/|blob:|https?:\/\/)/i.test(value)) value = '';
  const icon = { type, value };
  // Image fit: how the picture sits in the cap — 'cover' (full-bleed, default),
  // 'contain' (whole image with padding), or 'small' (compact centred icon).
  if (type === 'image') icon.fit = ICON_FITS.includes(raw && raw.fit) ? raw.fit : 'cover';
  return icon;
}

// The active face's icon, which is now an icon like any other — a built-in
// vector, an uploaded image, or an emoji — rather than emoji only.
//
// It shipped as a bare string capped at ICON_MAX.emoji, which is what "a deck key
// can carry two faces" meant in practice: an emoji, a label and a colour. Someone
// who asked for two ICONS on one key, was told to set "the second icon" and went
// looking for the picker found a text box that takes 🔴. So it takes what the base
// face takes, through the same normalizeIcon and therefore the same validation —
// an image value still has to be a self-contained data:/blob:/https: reference,
// and anything else is dropped rather than rendered.
//
// A stored string keeps working and is read as the emoji it always was: these live
// in every saved profile and in every shared profile code, so an upgrade must not
// blank a key someone already set. Returning null for "nothing set" keeps the
// caller's `if (ssIcon)` test honest — normalizeIcon answers with a shaped object
// even for an empty value, which would otherwise persist an icon nobody chose.
function normalizeStateIcon(raw) {
  if (typeof raw === 'string') {
    const value = clampStr(raw, ICON_MAX.emoji);
    return value ? { type: 'emoji', value } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const icon = normalizeIcon(raw);
  if (!icon.value) return null;
  // An uploaded picture on the ACTIVE face is always the compact centred kind.
  // The other two fits turn the whole cap into the picture, which means adding a
  // full-bleed layer and a label scrim to the key and taking them away again on
  // every flip — a layout change twice a second on a key bound to a busy state,
  // where what was asked for is a glyph that swaps. Stored as 'small' rather than
  // quietly ignored at render time, so the saved key says what it will do.
  if (icon.type === 'image') icon.fit = 'small';
  return icon;
}

function emptyPage(slots) {
  return { keys: new Array(slots).fill(null) };
}

function normalizePage(raw, cols, rows) {
  const slots = cols * rows;
  const src = (raw && Array.isArray(raw.keys)) ? raw.keys : [];
  const keys = new Array(slots).fill(null);
  for (let i = 0; i < slots; i++) keys[i] = normalizeKey(src[i], cols, rows);
  return { keys };
}

function normalizeFolder(raw, cols, rows) {
  const slots = cols * rows;
  const src = (raw && Array.isArray(raw.pages) && raw.pages.length) ? raw.pages : [emptyPage(slots)];
  return { pages: src.map(p => normalizePage(p, cols, rows)) };
}

// A per-profile grid dimension from untrusted/persisted data: a real number is
// clamped into [DECK_MIN..DECK_MAX]; anything else — including null/''/0, which
// Number() coerces to 0 and clampInt would clamp to 1, collapsing the grid —
// falls back instead.
function profileDim(value, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= DECK_MIN ? Math.min(n, DECK_MAX) : fallback;
}

// Grow a cols×rows shape (rows first, then cols, within [1..8]) until it holds
// `need` slots — the one grow policy shared by load, reshape and template import.
function growToFit(cols, rows, need) {
  let c = cols, r = rows;
  while (c * r < need && r < DECK_MAX) r++;
  while (c * r < need && c < DECK_MAX) c++;
  return { cols: c, rows: r };
}

// Highest occupied slot index + 1 across a RAW (untrusted, not yet normalized)
// folder tree. Used at the load boundary: a profile whose declared shape
// undercounts its content must grow before normalizePage sizes (and would
// otherwise truncate) its pages. Depth-capped against crafted payloads.
function rawMaxOccupiedIndex(rawRoot) {
  let m = 0;
  const walk = (folder, depth) => {
    if (!folder || typeof folder !== 'object' || !Array.isArray(folder.pages) || depth > 8) return;
    for (const page of folder.pages) {
      const keys = (page && Array.isArray(page.keys)) ? page.keys : [];
      for (let i = keys.length - 1; i >= 0; i--) {
        if (keys[i]) { if (i + 1 > m) m = i + 1; break; }
      }
      for (const k of keys) if (k && k.kind === 'folder') walk(k.folder, depth + 1);
    }
  };
  walk(rawRoot, 0);
  return Math.min(m, DECK_MAX * DECK_MAX);
}

function normalizeProfile(raw, cols, rows, index) {
  const id = clampStr(raw && raw.id, 64) || ('prof_' + index);
  // Each profile owns its own grid shape. Legacy configs (profiles without
  // cols/rows) inherit the config-level shape, so nothing moves on upgrade.
  // The declared shape is then GROWN to hold the profile's actual content: a
  // stale/corrupt shape must never make normalizeFolder truncate placed keys.
  const declared = growToFit(
    profileDim(raw && raw.cols, cols),
    profileDim(raw && raw.rows, rows),
    rawMaxOccupiedIndex(raw && raw.root),
  );
  const pCols = declared.cols;
  const pRows = declared.rows;
  const prof = {
    id,
    name: clampStr(raw && raw.name, 40) || ('Profile ' + (index + 1)),
    cols: pCols,
    rows: pRows,
    root: normalizeFolder(raw && raw.root, pCols, pRows),
  };
  // Redistribution marker: profiles that arrived via a share code are someone else's work and can't be
  // re-exported (never set on own profiles; sanitizeDeckProfile strips it on export, so codes never carry it).
  if (raw && raw.imported === true) prof.imported = true;
  if (raw && raw.flow === true) prof.flow = true;   // a starter Deck: its keys take each screen's shape (grid-fit.js)
  if (prof.imported && /^xi_[a-z0-9]{8,32}$/.test(String(raw && raw.installId || ''))) {
    prof.installId = String(raw.installId);
  }
  const look = normalizeDeckLook(raw && raw.look);
  if (look) prof.look = look;
  return prof;
}

function normalizeDeckConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  // Config-level cols/rows survive as the LEGACY/default shape: profiles saved
  // before shapes became per-profile carry none of their own and inherit these.
  const cols = clampInt(src.cols, DECK_MIN, DECK_MAX, 3);
  const rows = clampInt(src.rows, DECK_MIN, DECK_MAX, 2);
  const rawProfiles = Array.isArray(src.profiles) && src.profiles.length ? src.profiles : [null];
  const profiles = rawProfiles.map((p, i) => normalizeProfile(p, cols, rows, i));
  const ids = new Set(profiles.map(p => p.id));
  const activeProfile = ids.has(src.activeProfile) ? src.activeProfile : profiles[0].id;
  // Presentation prefs (additive; older configs default sensibly):
  //  keySize  — visual key footprint preset, also drives auto-fit density
  //  autoFit  — recompute cols/rows from the tile size on resize (on by default)
  //  showMedia— dock the now-playing mini player under the key grid
  const keySize = ['sm', 'md', 'lg'].includes(src.keySize) ? src.keySize : 'md';
  const autoFit = src.autoFit !== false;
  const showMedia = src.showMedia === true;
  // Instance-level presentation defaults retained for old configs. Profiles can
  // override these fields independently through profile.look.
  //  capStyle — key-cap material (lcd / flat / neon / glass)
  //  keyShape — cap corner shape (rounded / square / circle)
  //  plate    — chassis faceplate finish (graphite / carbon / steel / midnight / none)
  const capStyle = CAP_STYLES.includes(src.capStyle) ? src.capStyle : 'lcd';
  const keyShape = KEY_SHAPES.includes(src.keyShape) ? src.keyShape : 'rounded';
  //  A Deck nothing was saved for is a new one and wears the dashboard's own tile; a saved
  //  config from before faceplates existed keeps the graphite it has always shown.
  const plate = PLATE_STYLES.includes(src.plate) ? src.plate : (src.profiles ? 'graphite' : 'theme');
  //  transparency — how much of the dashboard shows through the chassis and the
  //  key well, 0 (solid device, the look every existing deck has) to 100 (only
  //  the caps remain). The caps themselves are deliberately never faded: a
  //  translucent cap loses its label against a bright wallpaper.
  const transparency = clampInt(src.transparency, 0, 100, 0);
  // Smart Profiles: auto-switch the DISPLAYED profile to match the app in the
  // foreground. Rules pair a process exe name (lowercased, no ".exe" — the exact
  // shape gamedetect's foreground probe reports) with a profile NAME (names
  // survive share/copy; ids don't). The switch itself is a render-time override
  // that never writes activeProfile — only these rules persist.
  const autoSwitch = normalizeAutoSwitch(src.autoSwitch);
  // Decoration (additive; null = classic look): a free-form picture behind the key
  // grid and optional styling of the now-playing strip.
  let wellImage = normalizeDeckWellImage(src.wellImage);
  let mediaStyle = normalizeDeckMediaStyle(src.mediaStyle);
  // v4.5.2 migration: older profile imports wrote shared artwork onto the whole
  // Deck. Move imported decoration to the active imported profile so the user's
  // existing profiles immediately recover their original appearance.
  const importedTarget = profiles.find((p) => p.id === activeProfile && p.imported === true)
    || profiles.find((p) => p.imported === true);
  if (importedTarget && ((wellImage && wellImage.imported === true) || (mediaStyle && mediaStyle.imported === true))) {
    const look = Object.assign({}, importedTarget.look || {});
    if (wellImage && wellImage.imported === true && !Object.prototype.hasOwnProperty.call(look, 'wellImage')) {
      look.wellImage = wellImage;
      wellImage = null;
    }
    if (mediaStyle && mediaStyle.imported === true && !Object.prototype.hasOwnProperty.call(look, 'mediaStyle')) {
      look.mediaStyle = mediaStyle;
      mediaStyle = null;
    }
    importedTarget.look = normalizeDeckLook(look);
  }
  // Top-level cols/rows mirror the LARGEST profile shape, deliberately NOT the
  // active one: a surface still running the pre-per-profile model sizes EVERY
  // page at this top-level shape, so a mirror smaller than a sibling profile's
  // grid would make that stale client truncate the sibling's keys and sync the
  // loss. The max keeps a down-level reader grow-only — version skew can degrade
  // shapes, never delete keys. New code reads shapes via gridOf(), never these.
  const maxCols = profiles.reduce((m, p) => Math.max(m, p.cols), DECK_MIN);
  const maxRows = profiles.reduce((m, p) => Math.max(m, p.rows), DECK_MIN);
  return { version: 1, cols: maxCols, rows: maxRows, keySize, autoFit, showMedia, capStyle, keyShape, plate, transparency, wellImage, mediaStyle, profiles, activeProfile, autoSwitch };
}

function effectiveDeckLook(config, profileId) {
  const cfg = normalizeDeckConfig(config);
  const profile = cfg.profiles.find((p) => p.id === profileId) || cfg.profiles[0];
  const look = (profile && profile.look) || {};
  const own = (field) => Object.prototype.hasOwnProperty.call(look, field);
  return {
    capStyle: own('capStyle') ? look.capStyle : cfg.capStyle,
    keyShape: own('keyShape') ? look.keyShape : cfg.keyShape,
    plate: own('plate') ? look.plate : cfg.plate,
    transparency: own('transparency') ? look.transparency : cfg.transparency,
    wellImage: own('wellImage') ? look.wellImage : cfg.wellImage,
    mediaStyle: own('mediaStyle') ? look.mediaStyle : cfg.mediaStyle,
    litRing: look.litRing === true,
    dimOff: look.dimOff === true,
    themeColors: look.themeColors === true,
  };
}

// Update one profile's appearance without changing any sibling profile. The
// first edit snapshots inherited defaults so subsequent instance-default changes
// cannot silently alter a profile the user already customized.
function setProfileLook(config, profileId, patch) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const profile = cfg.profiles.find((p) => p.id === profileId) || cfg.profiles[0];
  if (!profile) return normalizeDeckConfig(cfg);
  const merged = Object.assign({}, effectiveDeckLook(cfg, profile.id), patch && typeof patch === 'object' ? patch : {});
  profile.look = normalizeDeckLook(merged);
  return normalizeDeckConfig(cfg);
}

const AUTO_SWITCH_MAX_RULES = 16;
function normalizeAutoSwitch(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rules = [];
  if (Array.isArray(src.rules)) {
    for (const r of src.rules) {
      if (rules.length >= AUTO_SWITCH_MAX_RULES) break;
      const exe = clampStr(r && r.exe, 60).toLowerCase().replace(/\.exe$/, '');
      const profile = clampStr(r && r.profile, 40);
      if (!exe || !profile) continue;
      if (rules.some((x) => x.exe === exe)) continue;   // one rule per app
      rules.push({ exe, profile });
    }
  }
  return {
    enabled: src.enabled === true,
    // 'default' = fall back to the manually-active profile when no rule matches;
    // 'stay' = keep showing the last matched profile until another rule fires.
    revert: src.revert === 'stay' ? 'stay' : 'default',
    rules,
  };
}

// How many columns/rows of `keySize` keys fit a tile of (width × height) px.
// Clamped to the deck's [1..8] range; falls back to a 3×2 grid for tiny/unknown
// sizes. The +gap maths matches the CSS grid's gap so the fit is honest.
function gridForSize(width, height, keySize) {
  const cell = KEY_SIZES[keySize] || KEY_SIZES.md;
  const gap = KEY_GAPS[keySize] || KEY_GAP;
  const w = Number(width), h = Number(height);
  // Half-pixel tolerance: fractional layout sizes (zoom compensation, cqw maths)
  // can land a hair under the exact multiple, which would flap the count by one
  // between resize events even though nothing visibly changed.
  const fit = (px, fallback) => {
    const n = Math.floor((px + gap + 0.5) / (cell + gap));
    return Number.isFinite(n) && n >= DECK_MIN ? Math.min(n, DECK_MAX) : fallback;
  };
  let cols = fit(w, 3), rows = fit(h, 2);
  // Square caps letterbox when the grid's column:row ratio doesn't match the screen:
  // the shorter axis sets the cap size and the longer axis is left with empty space.
  // Expand the count on each axis to that square cap size so the caps reach the edges
  // — a wide screen fills with more columns (Stream Deck XL style) instead of a
  // centred block flanked by empty columns.
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    const sq = Math.min((w - (cols - 1) * gap) / cols, (h - (rows - 1) * gap) / rows);
    if (sq > 0) {
      const fitAt = (px) => Math.max(DECK_MIN, Math.min(DECK_MAX, Math.floor((px + gap + 0.5) / (sq + gap))));
      cols = Math.max(cols, fitAt(w));
      rows = Math.max(rows, fitAt(h));
    }
  }
  return { cols, rows };
}

// Walk every page of ONE folder tree (a profile root + its nested folders),
// calling fn(page). Grid shape is per-profile, so occupancy and reshapes are
// measured per profile — another profile's busy pages must never constrain this one.
function eachFolderPage(folder, fn) {
  for (const page of folder.pages) {
    fn(page);
    for (const k of page.keys) if (k && k.kind === 'folder' && k.folder) eachFolderPage(k.folder, fn);
  }
}

// Largest number of placed keys on any single page of the folder tree — the floor
// below which its grid must not shrink, or keys would be lost.
function maxOccupied(folder) {
  let m = 0;
  eachFolderPage(folder, (page) => { const n = page.keys.filter(Boolean).length; if (n > m) m = n; });
  return m;
}

// Highest occupied SLOT INDEX + 1 across every page of the folder tree — i.e. the
// minimum number of slots needed to keep every key exactly where the user put it
// (gaps included). Used by { preserve } reshapes so the grid grows to hold a key
// at, say, slot 7 instead of repacking it forward.
function maxOccupiedIndex(folder) {
  let m = 0;
  eachFolderPage(folder, (page) => {
    for (let i = page.keys.length - 1; i >= 0; i--) {
      if (page.keys[i]) { if (i + 1 > m) m = i + 1; break; }
    }
  });
  return m;
}

// The ONE profile resolver: requested id → active profile → first. Every
// profile-scoped operation resolves through this so a stale id degrades to the
// same profile everywhere (a read/write pair resolving to DIFFERENT profiles
// would resize a profile the user isn't looking at).
function profileOf(cfg, profileId) {
  return cfg.profiles.find(p => p.id === profileId)
    || cfg.profiles.find(p => p.id === cfg.activeProfile)
    || cfg.profiles[0];
}

// The grid shape shown for `profileId` (falls back to the active profile). This is
// the read path for anything that renders or edits a specific profile's grid.
function gridOf(config, profileId) {
  const cfg = config && config.version ? config : normalizeDeckConfig(config);
  const prof = profileOf(cfg, profileId);
  return { cols: prof.cols, rows: prof.rows };
}

// Resize ONE profile's grid to cols×rows without ever dropping a placed key —
// `opts.profileId` picks the profile (default: the active one); the other
// profiles keep their own shape untouched. The grid is grown (rows first, then
// cols, within [1..8]) until it can hold that profile's busiest page. Modes:
//  { compact:true }  — keys are packed to the front of each page (no gaps).
//  { preserve:true } — keys keep their EXACT slot (gaps included); the grid grows
//                      to fit the highest occupied index so a key is never repacked.
//                      Used by auto-fit so a transient/smaller measurement can't
//                      compact the user's intentional layout.
//  default           — keys keep their slot unless a genuine shrink would truncate
//                      an occupied one, in which case that page is compacted as a
//                      safe fallback (used by the manual cols/rows steppers).
// Returns a NEW normalized config.
function reshapeDeckConfig(config, cols, rows, opts) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const prof = profileOf(cfg, opts && opts.profileId);
  reshapeProfileInPlace(prof, cols, rows, opts);
  return normalizeDeckConfig(cfg);
}

// The per-profile reshape core (mutates `prof` — callers own the clone).
function reshapeProfileInPlace(prof, cols, rows, opts) {
  const compact = !!(opts && opts.compact);
  const preserve = !!(opts && opts.preserve);
  const need = preserve ? maxOccupiedIndex(prof.root) : maxOccupied(prof.root);
  const { cols: c, rows: r } = growToFit(
    clampInt(cols, DECK_MIN, DECK_MAX, prof.cols),
    clampInt(rows, DECK_MIN, DECK_MAX, prof.rows),
    need,
  );
  const slots = c * r;
  eachFolderPage(prof.root, (page) => {
    let arr = page.keys;
    // Preserve never repacks (the grid was grown to fit every key's index above);
    // otherwise compact on request, or as a fallback when a shrink would truncate.
    if (!preserve && (compact || page.keys.slice(slots).some(Boolean))) arr = page.keys.filter(Boolean);
    const next = new Array(slots).fill(null);
    for (let i = 0; i < arr.length && i < slots; i++) next[i] = arr[i];
    page.keys = next;
  });
  prof.cols = c;
  prof.rows = r;
}

// Auto-fit: steer EVERY profile toward the same cols×rows target (the tile size
// is the same whichever profile is shown), each one growing independently to
// keep its own keys ({ preserve } semantics). ONE clone for the whole pass —
// configs can carry megabytes of image icons, so a per-profile reshapeDeckConfig
// loop would clone the config N times on every resize/fit.
function fitDeckGrids(config, cols, rows) {
  const src = config && config.version ? config : normalizeDeckConfig(config);
  // Steady state (every profile already at the clamped target) skips the clone:
  // this runs on the resize hot path, and normalized profiles always hold their
  // own occupancy, so an at-target shape has nothing left to grow.
  const c = clampInt(cols, DECK_MIN, DECK_MAX, src.cols);
  const r = clampInt(rows, DECK_MIN, DECK_MAX, src.rows);
  if (src.profiles.every(p => p.cols === c && p.rows === r)) return src;
  const cfg = cloneConfig(src);
  for (const prof of cfg.profiles) reshapeProfileInPlace(prof, c, r, { preserve: true });
  return normalizeDeckConfig(cfg);
}

// Fold a display-fitted config's grids back onto the canonical per-profile shapes
// of `prev` (the durable config), { preserve } semantics — used by saveConfig so
// an auto-fit override never drifts the saved grid. Profiles `prev` doesn't know
// (just added on the fitted view) keep the shape they were created with. One clone.
function foldDeckGrids(config, prev) {
  const src = config && config.version ? config : normalizeDeckConfig(config);
  const prevProfiles = (prev && Array.isArray(prev.profiles)) ? prev.profiles : [];
  // Cheap pre-check before the deep clone: folding is the exception (a live
  // display override whose shape actually differs), and this runs on every save.
  const stale = prevProfiles.filter(p => {
    const shown = src.profiles.find(x => x.id === p.id);
    return shown && (shown.cols !== p.cols || shown.rows !== p.rows);
  });
  if (!stale.length) return src;
  const cfg = cloneConfig(src);
  for (const p of stale) {
    const shown = cfg.profiles.find(x => x.id === p.id);
    reshapeProfileInPlace(shown, p.cols, p.rows, { preserve: true });
  }
  return normalizeDeckConfig(cfg);
}

// Walk `path` (array of folder key ids) from the active profile root, then pick
// `pageIndex` (clamped). Returns { folder, page, pageIndex, pageCount }.
function resolveView(config, nav) {
  const cfg = config && config.version ? config : normalizeDeckConfig(config);
  const profId = (nav && nav.profileId) || cfg.activeProfile;
  const profile = cfg.profiles.find(p => p.id === profId) || cfg.profiles[0];
  let folder = profile.root;
  const path = Array.isArray(nav && nav.path) ? nav.path : [];
  for (const keyId of path) {
    let next = null;
    for (const page of folder.pages) {
      const found = page.keys.find(k => k && k.kind === 'folder' && k.id === keyId);
      if (found) { next = found.folder; break; }
    }
    if (!next) break;
    folder = next;
  }
  const pageCount = folder.pages.length;
  if (pageCount === 0) return { folder, page: { keys: [] }, pageIndex: 0, pageCount: 0 };
  const pageIndex = clampInt(nav && nav.pageIndex, 0, pageCount - 1, 0);
  return { folder, page: folder.pages[pageIndex], pageIndex, pageCount };
}

function newKeyId() {
  return 'k_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

function newProfileId() {
  return 'prof_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

// Switch the active profile (no-op if the id is unknown). New normalized config.
function setActiveProfile(config, profileId) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  if (cfg.profiles.some(p => p.id === profileId)) cfg.activeProfile = profileId;
  return normalizeDeckConfig(cfg);
}

// Append a fresh, empty profile (one blank page, grid shaped like the profile
// you're leaving) and make it active. `name` is optional; falls back to
// "Profile N". New normalized config.
function addProfile(config, name) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const base = profileOf(cfg, cfg.activeProfile);
  const id = newProfileId();
  cfg.profiles.push({
    id,
    name: clampStr(name, 40) || ('Profile ' + (cfg.profiles.length + 1)),
    cols: base.cols,
    rows: base.rows,
    root: { pages: [emptyPage(base.cols * base.rows)] },
  });
  cfg.activeProfile = id;
  return normalizeDeckConfig(cfg);
}

// Extract a single profile (deep clone) for saving as a reusable preset. Falls
// back to the first profile when the id is unknown.
function getProfile(config, profileId) {
  const cfg = normalizeDeckConfig(config);
  const prof = cfg.profiles.find(p => p.id === profileId) || cfg.profiles[0];
  return cloneConfig(prof);
}

// Append a profile built from a saved preset/template (fresh id) and make it
// active. Only the NEW profile is sized: it starts from the shape the template
// declares (or the active profile's, for shapeless legacy templates) and is GROWN
// until it holds every key the template carries, so a richer preset never silently
// truncates — the reported "8-key profile came in with only 6" loss. The EXISTING
// profiles are never reshaped: installing a big catalog profile used to reflow
// every other profile's composition, and that coupling is exactly what per-profile
// grids remove. New normalized config.
// A profile name that no profile in `profiles` is already using.
//
// A copy keeps the name the user recognises it by — right up until a second copy
// of the same source lands and the switcher is two rows that read identically.
// Reported with five of them: "I have duplicate Nocturne Control entries (the one
// with the green bullet is the current one)". There is no way to tell those apart
// by looking, so from the second one on the copy is numbered, the way a file
// manager numbers a second download. The first copy is never touched: renaming
// something that isn't ambiguous yet would be the more annoying bug.
function uniqueProfileName(profiles, name) {
  const taken = new Set((profiles || []).map(p => String((p && p.name) || '').toLowerCase()));
  const base = clampStr(name, 40);
  if (!base || !taken.has(base.toLowerCase())) return base;
  for (let n = 2; n <= 99; n++) {
    const suffix = ' ' + n;
    // Trim the stem, not the number: "Nocturne Control 2" must stay ≤ the 40 a
    // name is clamped to, and truncating the suffix away would loop forever.
    const stem = base.length + suffix.length > 40 ? base.slice(0, 40 - suffix.length).trimEnd() : base;
    const candidate = stem + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return base;   // 99 namesakes: give up rather than spin
}

function addProfileFromTemplate(config, profileTemplate) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const active = profileOf(cfg, cfg.activeProfile);
  const tpl = (profileTemplate && typeof profileTemplate === 'object') ? profileTemplate : {};
  const id = newProfileId();
  // Normalize the template at FULL size first so its own declared (or stale)
  // shape can't truncate keys, then reshape down to the wanted shape through the
  // shared { preserve } core — it grows back as needed to hold every key.
  const prof = normalizeProfile(Object.assign({}, tpl, { id, cols: DECK_MAX, rows: DECK_MAX }), DECK_MAX, DECK_MAX, cfg.profiles.length);
  reshapeProfileInPlace(prof, profileDim(tpl.cols, active.cols), profileDim(tpl.rows, active.rows), { preserve: true });
  prof.name = uniqueProfileName(cfg.profiles, prof.name);
  cfg.profiles.push(prof);
  cfg.activeProfile = prof.id;
  return normalizeDeckConfig(cfg);
}

// Rename a profile (ignored if the id is unknown or the new name is blank).
function renameProfile(config, profileId, name) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const prof = cfg.profiles.find(p => p.id === profileId);
  const clean = clampStr(name, 40);
  if (prof && clean) prof.name = clean;
  return normalizeDeckConfig(cfg);
}

// Remove a profile, never dropping below one. If the removed profile was active,
// the first remaining profile becomes active. New normalized config.
function removeProfile(config, profileId) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  if (cfg.profiles.length <= 1) return normalizeDeckConfig(cfg);
  const idx = cfg.profiles.findIndex(p => p.id === profileId);
  if (idx === -1) return normalizeDeckConfig(cfg);
  cfg.profiles.splice(idx, 1);
  if (cfg.activeProfile === profileId) cfg.activeProfile = cfg.profiles[0].id;
  return normalizeDeckConfig(cfg);
}

function cloneConfig(config) {
  // structuredClone beats the JSON round-trip on big configs (image icons can
  // reach ~1.5MB per key); keep the JSON fallback for older embedded WebViews.
  return typeof structuredClone === 'function'
    ? structuredClone(config)
    : JSON.parse(JSON.stringify(config));
}

// Walk `path` (folder key ids) in a MUTABLE cloned config; return the folder
// object reached (deepest valid). Caller mutates it in place.
function folderAtPath(cfg, profileId, path) {
  const profile = profileOf(cfg, profileId);
  let folder = profile.root;
  for (const id of (path || [])) {
    let next = null;
    for (const page of folder.pages) {
      const k = page.keys.find(key => key && key.kind === 'folder' && key.id === id);
      if (k) { next = k.folder; break; }
    }
    if (!next) break;
    folder = next;
  }
  return folder;
}

// Set (rawKey) or clear (rawKey=null) the slot at the resolved folder+page.
// Returns a NEW normalized config; the input is not mutated.
function setKeyAt(config, nav, slotIndex, rawKey) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const folder = folderAtPath(cfg, (nav && nav.profileId) || cfg.activeProfile, nav && nav.path);
  const pageIndex = clampInt(nav && nav.pageIndex, 0, folder.pages.length - 1, 0);
  const keys = folder.pages[pageIndex].keys;
  if (slotIndex >= 0 && slotIndex < keys.length) keys[slotIndex] = rawKey || null;
  return normalizeDeckConfig(cfg);
}

// A slot named by another page (the Xenon menu's window edits a key of a Deck placed
// on the screen) → { config, key }, or null when its profile, a folder on the way or
// its page is gone: setKeyAt would fall back to another page and change the wrong
// key. An auto-fitted tile can show more slots than the stored grid, where setKeyAt
// would drop the edit: the rows grow and every key keeps its index. Never mutates.
function slotSpot(config, nav, slotIndex) {
  let cfg = normalizeDeckConfig(config);
  const profile = cfg.profiles.find((p) => p.id === nav?.profileId);
  if (!profile || !Number.isInteger(slotIndex) || slotIndex < 0) return null;
  if (slotIndex >= profile.cols * profile.rows) {
    cfg = reshapeDeckConfig(cfg, profile.cols, Math.ceil((slotIndex + 1) / profile.cols), { preserve: true, profileId: profile.id });
  }
  let folder = profileOf(cfg, profile.id).root;
  for (const id of (Array.isArray(nav.path) ? nav.path : [])) {
    const holder = folder.pages.flatMap((page) => page.keys).find((key) => key && key.kind === 'folder' && key.id === id);
    if (!holder) return null;
    folder = holder.folder;
  }
  const page = folder.pages[nav.pageIndex];
  if (!page || slotIndex >= page.keys.length) return null;
  return { config: cfg, key: page.keys[slotIndex] || null };
}

// Swap the contents of two slots on the resolved folder+page (used by edit-mode
// drag-to-reorder). Swapping with an empty slot moves the key there. No-op if either
// index is out of range or they're equal. Returns a NEW normalized config.
function swapKeysAt(config, nav, indexA, indexB) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const folder = folderAtPath(cfg, (nav && nav.profileId) || cfg.activeProfile, nav && nav.path);
  const pageIndex = clampInt(nav && nav.pageIndex, 0, folder.pages.length - 1, 0);
  const keys = folder.pages[pageIndex].keys;
  if (indexA >= 0 && indexA < keys.length && indexB >= 0 && indexB < keys.length && indexA !== indexB) {
    const tmp = keys[indexA]; keys[indexA] = keys[indexB]; keys[indexB] = tmp;
  }
  return normalizeDeckConfig(cfg);
}

// Resolve a cross-page move to { folder, sourcePage, targetSlot }, or null when it
// cannot happen: no key in the source slot, target page missing or the same one, or
// the target page already full. Shared by canMoveKeyToPage and moveKeyToPage so the
// answer the view offers and the mutation it triggers can never disagree.
// A full target page is REFUSED rather than grown: appending past the page's slots
// would make normalizeProfile grow the shape to fit, silently reshaping every page
// of the profile (a 3x2 deck becomes 3x3) to accommodate one dropped key.
function planPageMove(cfg, nav, slotIndex, targetPageIndex) {
  const folder = folderAtPath(cfg, (nav && nav.profileId) || cfg.activeProfile, nav && nav.path);
  const sourcePage = clampInt(nav && nav.pageIndex, 0, folder.pages.length - 1, 0);
  if (!Number.isInteger(targetPageIndex) || targetPageIndex < 0 || targetPageIndex >= folder.pages.length) return null;
  if (targetPageIndex === sourcePage) return null;
  const keys = folder.pages[sourcePage].keys;
  if (!(slotIndex >= 0 && slotIndex < keys.length) || !keys[slotIndex]) return null;
  const targetSlot = folder.pages[targetPageIndex].keys.indexOf(null);
  if (targetSlot < 0) return null;
  return { folder, sourcePage, targetSlot };
}

// Whether dragging the key at slotIndex onto targetPageIndex would move it. The
// view asks BEFORE offering the drop, so a page with no room never lights up as a
// target and the drag falls back to a plain in-page reorder.
function canMoveKeyToPage(config, nav, slotIndex, targetPageIndex) {
  return planPageMove(normalizeDeckConfig(config), nav, slotIndex, targetPageIndex) != null;
}

// Move the key at slotIndex to the first free slot of another page in the same
// folder (edit-mode drag onto a pager arrow). No-op when the move is refused —
// see planPageMove. Returns a NEW normalized config; the input is not mutated.
function moveKeyToPage(config, nav, slotIndex, targetPageIndex) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const plan = planPageMove(cfg, nav, slotIndex, targetPageIndex);
  if (plan) {
    const source = plan.folder.pages[plan.sourcePage].keys;
    plan.folder.pages[targetPageIndex].keys[plan.targetSlot] = source[slotIndex];
    source[slotIndex] = null;
  }
  return normalizeDeckConfig(cfg);
}

// Append an empty page to the resolved folder, sized to the OWNING profile's
// grid. Returns a NEW normalized config.
function addPageAt(config, nav) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const profile = profileOf(cfg, nav && nav.profileId);
  const folder = folderAtPath(cfg, profile.id, nav && nav.path);
  folder.pages.push(emptyPage(profile.cols * profile.rows));
  return normalizeDeckConfig(cfg);
}

// The first empty slot of the active profile's top pages, for a key made outside
// a grid (the Xenon menu's keys): a full grid gets a new page, so a key always
// has a place. → { config, nav, slot }; `config` is new only when it grew.
function firstFreeSlot(config) {
  const cfg = normalizeDeckConfig(config);
  const profileId = cfg.activeProfile;
  const nav = (pageIndex) => ({ profileId, path: [], pageIndex });
  const pages = folderAtPath(cfg, profileId, []).pages;
  for (let i = 0; i < pages.length; i++) {
    const slot = pages[i].keys.findIndex((key) => !key);
    if (slot >= 0) return { config: cfg, nav: nav(i), slot };
  }
  return { config: addPageAt(cfg, nav(0)), nav: nav(pages.length), slot: 0 };
}

// Where a key sits among the top pages of a profile. → { nav, slot } or null.
function findTopKey(config, keyId) {
  const cfg = normalizeDeckConfig(config);
  for (const profile of cfg.profiles) {
    const pages = profile.root.pages;
    for (let i = 0; i < pages.length; i++) {
      const slot = pages[i].keys.findIndex((key) => key && key.id === keyId);
      if (slot >= 0) return { nav: { profileId: profile.id, path: [], pageIndex: i }, slot };
    }
  }
  return null;
}

// Remove the page at pageIndex from the resolved folder, keeping at least one.
// Returns a NEW normalized config.
function removePageAt(config, nav, pageIndex) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const folder = folderAtPath(cfg, (nav && nav.profileId) || cfg.activeProfile, nav && nav.path);
  if (folder.pages.length > 1 && pageIndex >= 0 && pageIndex < folder.pages.length) {
    folder.pages.splice(pageIndex, 1);
  }
  return normalizeDeckConfig(cfg);
}

// The per-key visual styling fields, treated as one unit by "copy style" /
// "apply style to page": everything about the LOOK of a cap — never its icon,
// title, actions or bindings.
const KEY_STYLE_FIELDS = ['bg', 'bg2', 'bgDir', 'bgImage', 'iconColor', 'labelColor', 'labelPos', 'labelSize', 'labelBold', 'iconSize', 'anim', 'press', 'pressColor'];

// Extract just the style fields of a key (for the style clipboard).
function keyStyleOf(key) {
  const style = {};
  if (!key || typeof key !== 'object') return style;
  for (const f of KEY_STYLE_FIELDS) if (key[f] !== undefined) style[f] = key[f];
  return style;
}

// Overwrite the style fields of every placed key on the resolved folder+page
// with `style`. Fields absent from `style` are CLEARED — a style is applied as
// a whole look, not merged over leftovers. Returns a NEW normalized config.
function applyStyleToPage(config, nav, style) {
  const cfg = cloneConfig(normalizeDeckConfig(config));
  const folder = folderAtPath(cfg, (nav && nav.profileId) || cfg.activeProfile, nav && nav.path);
  const pageIndex = clampInt(nav && nav.pageIndex, 0, folder.pages.length - 1, 0);
  const clean = keyStyleOf(style);
  folder.pages[pageIndex].keys.forEach((key) => {
    if (!key) return;
    for (const f of KEY_STYLE_FIELDS) delete key[f];
    Object.assign(key, cloneConfig(clean));
  });
  return normalizeDeckConfig(cfg);
}

// Live state sources a key can bind to. Booleans (mic/speaker/obsRecording/
// obsStreaming) read a flag from the snapshot; parameterised ones compare a
// stored value (obsScene→scene, obsInputMuted→input) against the snapshot.
const DECK_STATE_SOURCES = ['micMuted', 'speakerMuted', 'obsRecording', 'obsStreaming', 'obsScene', 'obsInputMuted', 'remoteConnected', 'remoteActive', 'sbGlobal', 'sdkState', 'scriptState', 'discordMuted', 'discordDeafened', 'mediaPlaying', 'spotifyPlaying', 'haEntity', 'timerRunning', 'outputDevice', 'lightsOn', 'benchmarkRunning', 'recordingOn', 'timelapseOn', 'stepsOn', 'replayOn'];

// HA state strings that read as "on" for an entity binding without an explicit
// value to match — covers switches/lights, covers, media, presence, locks,
// climate and vacuums with one shared, predictable rule.
const HA_ON_STATES = ['on', 'open', 'opening', 'playing', 'home', 'unlocked', 'active', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'cleaning', 'returning'];

// Whether a Streamer.bot global value reads as "on". Booleans/numbers are literal;
// strings are truthy unless they're an explicit off-ish token — so a global set to
// "false"/"0"/"off" reads as OFF, which is what a toggle-mirroring key wants.
function isGlobalTruthy(v) {
  if (v == null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toLowerCase();
  return !(s === '' || s === '0' || s === 'false' || s === 'no' || s === 'off' || s === 'null');
}

// A named-value state binding (Streamer.bot global / SDK widget state): on while
// the named value in `bag` is truthy, or exactly equals state.value when given.
function matchNamedState(state, bag) {
  if (!state.name) return false;
  const v = bag ? bag[state.name] : undefined;
  if (v === undefined) return false;
  if (state.value != null && state.value !== '') return String(v) === String(state.value);
  return isGlobalTruthy(v);
}

// Live-value sources a key face can display (key.live). 'timer' shows a ticking
// countdown from the timers snapshot; 'sdkState' shows the label/value an SDK
// widget published for that state name; 'sensor' shows a live hardware reading
// (temps/load/fan/watts from the system snapshot, or `battery:<device>`);
// 'vitals' shows how full a Vitals meter is (snapshot.vitals).
const DECK_LIVE_SOURCES = ['timer', 'sdkState', 'sensor', 'vitals'];

// The meters a 'vitals' live key can follow (live.name): 'lowest' is whichever
// is emptiest right now, named on the face; the rest are the VitalsCore ids.
const DECK_VITALS_METERS = ['lowest', 'hydration', 'energy', 'stamina', 'focus', 'posture'];
// The tile's own thresholds (js/vitals/vitals.js LOW / EMPTY) and its warn/danger tokens.
const VITALS_LOW_PCT = 25;
const VITALS_EMPTY_PCT = 2;
const VITALS_LOW_COLOR = '#f0b84f';
const VITALS_EMPTY_COLOR = '#ff6268';

// The fixed sensor metrics a live key can bind to (live.name). Battery keys
// use the dynamic form 'battery:<device name>' instead.
const DECK_SENSOR_METRICS = ['cpu', 'gpu', 'cpuTemp', 'gpuTemp', 'liquidTemp', 'cpuFan', 'gpuFan', 'cpuWatts', 'gpuWatts', 'totalWatts', 'psuWatts'];

// Project the SSE 'system' payload into the flat bag the 'sensor' live source
// reads (snapshot.sensors). Kept pure so dashboard, Virtual Deck popup and
// tests share one shape. gpuFan carries a unit tag because NVIDIA reports a
// percent where LHM reports RPM.
function sensorsFromSystem(sys) {
  if (!sys || typeof sys !== 'object') return {};
  // Number(null)/Number('') are 0 — an absent reading must stay null, never
  // masquerade as a real 0W/0RPM value.
  const num = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
  const fans = Array.isArray(sys.fans) ? sys.fans : [];
  // kind === 'gpu' is the server's typed discriminator — never match on the
  // display name (a motherboard header can literally be called "GPU").
  const gpuFan = fans.find((f) => f && f.kind === 'gpu');
  const cpuFan = fans.find((f) => f && f.kind !== 'gpu' && Number.isFinite(Number(f.rpm)) && Number(f.rpm) > 0) || fans.find((f) => f && f.kind !== 'gpu');
  const p = (sys.power && typeof sys.power === 'object') ? sys.power : {};
  return {
    cpu: num(sys.cpu), gpu: num(sys.gpu),
    cpuTemp: num(sys.cpuTemp),
    gpuTemp: num(sys.gpuTemp),
    liquidTemp: num(sys.liquidTemp), // an AIO's coolant, while Airflow reads it
    cpuFan: cpuFan ? num(cpuFan.rpm) : null,
    gpuFan: gpuFan ? { rpm: num(gpuFan.rpm), pct: num(gpuFan.pct) } : null,
    cpuWatts: num(p.cpu),
    gpuWatts: num(p.gpu),
    totalWatts: num(p.total),
    psuWatts: num(p.psu),
  };
}

// Project the SSE 'battery' device list into the snapshot bag the
// 'battery:<name>' live keys read — lowercased names, like timersByLabel.
function batteriesByName(devices) {
  const byName = {};
  for (const d of (Array.isArray(devices) ? devices : [])) {
    if (!d || !d.name) continue;
    byName[String(d.name).toLowerCase()] = { percent: Number(d.percent), charging: d.charging === true };
  }
  return byName;
}

// RPM reads best short: 860 stays literal, 1240 → '1.2k'.
function formatRpmText(rpm) {
  if (!Number.isFinite(rpm)) return '';
  if (rpm >= 1000) return (Math.round(rpm / 100) / 10) + 'k';
  return String(Math.round(rpm));
}

// One sensor metric → the short text painted on the key face.
function formatSensorText(name, snapshot) {
  const metric = String(name || '');
  if (metric.startsWith('battery:')) {
    const bag = snapshot.batteries || {};
    const entry = bag[metric.slice('battery:'.length).toLowerCase()];
    if (!entry || !Number.isFinite(Number(entry.percent))) return '';
    return (entry.charging ? '⚡' : '') + Math.round(entry.percent) + '%';
  }
  const sensors = snapshot.sensors || {};
  const v = sensors[metric];
  if (metric === 'gpuFan') {
    if (!v || typeof v !== 'object') return '';
    if (Number.isFinite(v.rpm)) return formatRpmText(v.rpm);
    if (Number.isFinite(v.pct)) return Math.round(v.pct) + '%';
    return '';
  }
  if (!Number.isFinite(v)) return '';
  if (metric === 'cpu' || metric === 'gpu') return Math.round(v) + '%';
  if (metric === 'cpuTemp' || metric === 'gpuTemp' || metric === 'liquidTemp') return Math.round(v) + '°';
  if (metric === 'cpuFan') return formatRpmText(v);
  return Math.round(v) + 'W';   // cpuWatts / gpuWatts / totalWatts / psuWatts
}

// mm:ss (or h:mm:ss) for a timer snapshot entry. Running timers count down from
// endsAt; paused ones show their frozen remaining seconds.
function formatTimerText(t, now) {
  if (!t) return '';
  const secs = (t.status === 'running' && t.endsAt)
    ? Math.max(0, Math.round((t.endsAt - now) / 1000))
    : Math.max(0, Math.round(t.remainingSecs || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m >= 60) return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return m + ':' + String(s).padStart(2, '0');
}

// Project the raw /api/timers list into the snapshot shape formatLiveValue and
// the timerRunning state read: { [label]: { status, endsAt | remainingSecs } }.
// endsAt is derived HERE (startedAt + what's left of the duration) so every
// surface (dashboard, Virtual Deck popup) counts down identically.
// Keys are LOWERCASED: the server's timer actions match labels
// case-insensitively, so the snapshot lookups must too or a key bound to
// 'tea' toggles the tile-created timer 'Tea' without ever lighting its face.
function timersByLabel(timers) {
  const byLabel = {};
  for (const tm of (Array.isArray(timers) ? timers : [])) {
    if (!tm || !tm.label) continue;
    const left = Math.max(0, (Number(tm.durationSecs) || 0) - (Number(tm.pausedElapsed) || 0));
    byLabel[String(tm.label).toLowerCase()] = tm.status === 'running'
      ? { status: 'running', endsAt: (Number(tm.startedAt) || Date.now()) + left * 1000 }
      : { status: tm.status, remainingSecs: tm.status === 'done' ? 0 : left };
  }
  return byLabel;
}

// A Vitals meter on the key face: its percent, coloured like the tile when low.
// Vitals off, or the meter off, leaves the face empty.
function formatVitalsText(name, vitals) {
  if (!vitals || typeof vitals !== 'object' || !vitals.enabled || !Array.isArray(vitals.meters)) return { text: '' };
  const meters = vitals.meters.filter((m) => m && Number.isFinite(m.percent));
  const meter = name === 'lowest'
    ? meters.reduce((low, m) => (!low || m.percent < low.percent ? m : low), null)
    : meters.find((m) => m.id === name);
  if (!meter) return { text: '' };
  const pct = Math.max(0, Math.min(100, Math.round(meter.percent)));
  const out = { text: name === 'lowest' && meter.name ? clampStr(meter.name + ' ' + pct + '%', 24) : pct + '%' };
  if (pct <= VITALS_EMPTY_PCT) out.color = VITALS_EMPTY_COLOR;
  else if (pct <= VITALS_LOW_PCT) out.color = VITALS_LOW_COLOR;
  return out;
}

// Resolve a key's live binding against the state snapshot → { text, color? }.
// Pure so the renderer's ticker and the tests share one formatter. `now` is
// injectable for tests; the renderer passes Date.now().
function formatLiveValue(live, snapshot, now) {
  if (!live || typeof live !== 'object' || !snapshot || typeof snapshot !== 'object') return { text: '' };
  if (live.source === 'timer') {
    const bag = snapshot.timers || {};
    let entry = live.name ? bag[String(live.name).toLowerCase()] : null;   // bag keys are lowercased
    if (!entry && !live.name) {
      // Unnamed binding: follow the running timer that ends soonest.
      for (const t of Object.values(bag)) {
        if (t && t.status === 'running' && (!entry || (t.endsAt || Infinity) < (entry.endsAt || Infinity))) entry = t;
      }
    }
    return { text: formatTimerText(entry, typeof now === 'number' ? now : Date.now()) };
  }
  if (live.source === 'sdkState') {
    const meta = (snapshot.sdkStateMeta && live.name) ? snapshot.sdkStateMeta[live.name] : null;
    const value = (snapshot.sdkStates && live.name) ? snapshot.sdkStates[live.name] : undefined;
    const text = clampStr((meta && meta.label) || (value != null ? value : ''), 24);
    const out = { text };
    const color = meta && cleanHex(meta.color);
    if (color) out.color = color;
    return out;
  }
  if (live.source === 'sensor') {
    return { text: formatSensorText(live.name, snapshot) };
  }
  if (live.source === 'vitals') return formatVitalsText(live.name || 'lowest', snapshot.vitals);
  return { text: '' };
}

function evaluateKeyState(state, snapshot) {
  if (!state || typeof state !== 'object' || !snapshot || typeof snapshot !== 'object') return false;
  switch (state.source) {
    case 'micMuted':      return !!snapshot.micMuted;
    case 'speakerMuted':  return !!snapshot.speakerMuted;
    // The lighting system's master switch (Settings → Lighting, a Lights on/off key).
    case 'lightsOn':      return !!snapshot.lightsOn;
    // A benchmark recording the game's frame times (server/performance/benchmark.js).
    case 'benchmarkRunning': return !!snapshot.benchmarkRunning;
    // A screen or window recording in progress (server/screens/recorder.js).
    case 'recordingOn': {
      if (!snapshot.recordingOn) return false;
      if (state.target === 'window') return snapshot.recordingTarget === 'window';
      if (state.screen && state.screen !== 'active') {
        if (snapshot.recordingTarget && snapshot.recordingTarget !== 'screen') return false;
        if (state.screen === 'primary') return !!snapshot.recordingPrimary || snapshot.recordingScreen === 'primary';
        return !!snapshot.recordingScreen && snapshot.recordingScreen === state.screen;
      }
      return true;
    }
    // The same recorder taking a timelapse (`every` on SSE `recording`).
    case 'timelapseOn': return !!snapshot.timelapseOn;
    // The steps recorder running (server/screens/steps-recorder.js).
    case 'stepsOn': return !!snapshot.stepsOn;
    // Instant Replay keeping the last seconds right now (server/screens/replay.js).
    case 'replayOn': return !!snapshot.replayOn;
    case 'obsRecording':  return !!snapshot.obsRecording;
    case 'obsStreaming':  return !!snapshot.obsStreaming;
    case 'obsScene':      return !!state.scene && state.scene === snapshot.obsScene;
    case 'obsInputMuted':    return !!(state.input && snapshot.obsMutes && snapshot.obsMutes[state.input]);
    case 'remoteConnected': return !!snapshot.remoteConnected;
    case 'remoteActive':    return !!snapshot.remoteActive;
    // Named live values keyed by state.name: a Streamer.bot global (via the
    // `streamerbot` SSE event) or a state an SDK widget publishes over the bridge.
    // On while the value is truthy, or (when a value is given) exactly equals it.
    case 'sbGlobal':  return matchNamedState(state, snapshot.sbGlobals);
    case 'sdkState':  return matchNamedState(state, snapshot.sdkStates);
    // A state any local script set over POST /state/set — same named-value rule,
    // so a shell/AppleScript can drive a key's second face without an SDK widget.
    case 'scriptState': return matchNamedState(state, snapshot.scriptStates);
    case 'discordMuted':    return !!snapshot.discordMuted;
    case 'discordDeafened': return !!snapshot.discordDeafened;
    case 'mediaPlaying':    return !!snapshot.mediaPlaying;
    // "Spotify is playing": the media stream is playing AND its source is Spotify.
    case 'spotifyPlaying':  return !!snapshot.mediaPlaying && /spotify/i.test(String(snapshot.mediaSource || ''));
    // Home Assistant entity: on while its live state string reads as "on", or
    // (when state.value is given) exactly equals it — e.g. value "heat".
    case 'haEntity': {
      const entry = (state.entity && snapshot.haStates) ? snapshot.haStates[state.entity] : undefined;
      const v = entry && typeof entry === 'object' ? entry.state : entry;
      if (v == null) return false;
      if (state.value != null && state.value !== '') return String(v) === String(state.value);
      return HA_ON_STATES.includes(String(v).toLowerCase());
    }
    // A timer is counting down: the named one (by label), or any when unnamed.
    case 'timerRunning': {
      const bag = snapshot.timers || {};
      if (state.name) { const t = bag[String(state.name).toLowerCase()]; return !!(t && t.status === 'running'); }   // bag keys are lowercased
      return Object.values(bag).some((t) => t && t.status === 'running');
    }
    // The default audio output is this device: an Output device key lights for
    // its own device, a toggle key shows its second face for the second one.
    // Fed from the live audio list, so a change made in the OS shows up too.
    case 'outputDevice':    return !!state.device && state.device === snapshot.outputDevice;
    default:                return false;
  }
}

// The state a key's face follows: the one it is bound to, or for a switch with
// none its own named Deck state, 'deck.<key id>' (what fire() sets and clears).
function toggleStateName(key) {
  const id = String((key && key.id) || '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 58);
  return id ? 'deck.' + id : '';
}
function keyStateBinding(key) {
  if (!key || typeof key !== 'object' || key.mode === 'cycle') return null;
  if (key.state && key.state.source) return key.state;
  // A switch is on until tapped again, a momentary key while it is held.
  const name = (key.toggle || key.mode === 'momentary') ? toggleStateName(key) : '';
  return name ? { source: 'scriptState', name } : null;
}

// Whether any key, on any profile, page or folder, shows one of these live states.
// Read on stored configs, which are not normalized, so it trusts no shape; depth
// is capped as in rawMaxOccupiedIndex.
function deckUsesState(config, sources) {
  const wanted = new Set(sources);
  const inFolder = (folder, depth) => {
    if (!folder || !Array.isArray(folder.pages) || depth > 8) return false;
    return folder.pages.some((page) => page && Array.isArray(page.keys) && page.keys.some((key) => {
      const binding = keyStateBinding(key);
      if (binding && wanted.has(binding.source)) return true;
      return !!key && key.kind === 'folder' && inFolder(key.folder, depth + 1);
    }));
  };
  return !!config && Array.isArray(config.profiles) && config.profiles.some((p) => inFolder(p && p.root, 0));
}

// The hold and double-tap windows a key waits for, in ms.
function keyTiming(key) {
  const t = (key && key.timing) || {};
  return { hold: t.hold || KEY_TIMING.hold[2], double: t.double || KEY_TIMING.double[2] };
}
// How soon a repeat key starts repeating, and how often, in ms.
function keyRepeat(key) {
  const r = (key && key.repeat) || {};
  return { delay: r.delay || KEY_REPEAT.delay[2], every: r.every || KEY_REPEAT.every[2] };
}
// Which state a cycle key is in: 0 is its base face, 1.. its further faces. It is
// kept as its own Deck state, valued by state number ('1' is the first state),
// so every screen shows the same one and other keys can follow a state by value.
function cycleIndexOf(key, snapshot) {
  if (!key || !Array.isArray(key.cycle)) return 0;
  const bag = snapshot && snapshot.scriptStates;
  const v = bag ? bag[toggleStateName(key)] : undefined;
  const n = parseInt(v, 10);
  return (Number.isInteger(n) && n >= 1 && n <= key.cycle.length + 1) ? n - 1 : 0;
}
// Infer screen/target scope from a key's triggers when a legacy recordingOn
// state binding has neither, so existing multi-screen Record keys stay isolated.
function inferRecordingScope(triggers) {
  if (!triggers || typeof triggers !== 'object') return {};
  for (const name of ['tap', 'double', 'hold', 'tapOff', 'release']) {
    const raw = triggers[name];
    const first = Array.isArray(raw) ? raw[0] : (raw && Array.isArray(raw.steps) ? raw.steps[0] : raw);
    if (!first || first.type !== 'record') continue;
    const p = first.params || first;
    if (p.mode === 'reveal' || p.mode === 'stop') continue;
    if (p.target === 'window') return { target: 'window' };
    if (typeof p.screen === 'string' && p.screen && p.screen !== 'active') return { screen: clampStr(p.screen, 256) };
    return {};
  }
  return {};
}
// SSE `recording` → the two keys it lights: one recorder, a timelapse when it
// carries `every`, so a Record key stays dark during a timelapse and back.
// Also carries which screen/target is recording so two Record keys for different
// screens do not both turn active at once.
function recordingStates(d) {
  const on = !!(d && d.on);
  const lapse = on && !!d.every;
  return {
    recordingOn: on && !lapse,
    timelapseOn: lapse,
    recordingTarget: (on && typeof d.target === 'string') ? d.target : '',
    recordingScreen: (on && typeof d.screen === 'string') ? d.screen : '',
    recordingPrimary: !!(on && d.primary),
  };
}
// The trigger a cycle key runs in a state: tap for the first, cycle1.. after it.
function cycleTriggerName(index) {
  return index > 0 ? 'cycle' + index : 'tap';
}

const DECK_MODEL_API = { recordingStates, toggleStateName, keyStateBinding, deckUsesState, keyTiming, keyRepeat, cycleIndexOf, cycleTriggerName, KEY_MODES, KEY_TRIGGERS, CYCLE_MAX, KEY_TIMING, KEY_REPEAT, AUTO_OFF_MAX_S, STATE_ANIMS, uniqueProfileName, normalizeStateIcon, normalizeDeckConfig, normalizeDeckWellImage, normalizeDeckMediaStyle, normalizeDeckLook, effectiveDeckLook, setProfileLook, resolveView, setKeyAt, slotSpot, firstFreeSlot, findTopKey, addPageAt, removePageAt, newKeyId, newProfileId, setActiveProfile, addProfile, renameProfile, removeProfile, getProfile, addProfileFromTemplate, cloneConfig, evaluateKeyState, gridForSize, gridOf, reshapeDeckConfig, fitDeckGrids, foldDeckGrids, swapKeysAt, canMoveKeyToPage, moveKeyToPage, keyStyleOf, applyStyleToPage, KEY_STYLE_FIELDS, KEY_SIZES, KEY_GAPS, DECK_STATE_SOURCES, DECK_LIVE_SOURCES, DECK_VITALS_METERS, DECK_SENSOR_METRICS, SLIDER_TARGETS, formatLiveValue, timersByLabel, sensorsFromSystem, batteriesByName, DECK_MIN, DECK_MAX, PRESS_FX, ICON_FITS, GRAD_DIRS, LABEL_POSITIONS, STYLE_SIZES, KEY_ANIMS, CAP_STYLES, KEY_SHAPES, PLATE_STYLES };
if (typeof window !== 'undefined') {
  window.DeckModel = DECK_MODEL_API;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DECK_MODEL_API;
}
