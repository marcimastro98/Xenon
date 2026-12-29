// What Bit can ask for on one tile (style_tile), in plain words, and how it lands in the
// style: the same working copy the style window edits, so anything Bit makes can be
// changed by hand after. Shared with the server, which answers with the real choices
// when a name does not exist.
(() => {
  'use strict';

  const from = (name, file) => (typeof window !== 'undefined' && window[name])
    || (typeof require === 'function' ? require(file) : null);
  const Material = from('TileMaterial', './tile-material.js');
  const Decor = from('TileDecorPresets', './tile-decor-presets.js');
  const Shapes = from('TileShapePresets', './tile-shape-presets.js');
  const Schema = from('TileDecorSchema', './tile-decor-schema.js');
  const Model = from('TileStyleDecorModel', './tile-style-decor-model.js');
  const Work = from('TileStyleWork', './tile-style-work.js');

  const ids = (list) => list.map((entry) => entry.id);
  const HEX = /^#[0-9a-f]{6}$/i;
  // Where a sticker goes, in percent of the tile.
  const PLACES = Object.freeze({
    'top-left': [13, 16], top: [50, 12], 'top-right': [87, 16],
    left: [10, 50], center: [50, 50], right: [90, 50],
    'bottom-left': [13, 84], bottom: [50, 88], 'bottom-right': [87, 84],
  });
  const STICKER_SIZE = 16;
  // A big one moves in, whole, rather than being cut by the side it is near.
  const EDGE_CLEAR = [5, 95];
  const MAX_STICKERS = 8;
  const FIRST_PATTERN_OPACITY = 14;
  const REMOVABLE = ['colors', 'background', 'frame', 'stickers', 'pattern', 'glow', 'edge_bar', 'shape', 'buttons', 'all'];

  // Argument → the names it may carry. "none" is always allowed: it takes the part off.
  const CHOICES = {
    look: ids(Decor.TILE_DECOR_LOOKS),
    frame: ids(Decor.TILE_DECOR_FRAMES),
    pattern: Schema.TILE_PATTERN_KINDS,
    pattern_fade: Schema.TILE_PATTERN_FADES,
    edge_bar: Schema.TILE_BAR_SIDES,
    edge_bar_follows: Schema.TILE_BAR_FOLLOWS,
    frame_when: Schema.TILE_DECOR_WHENS,
    glow_when: Schema.TILE_DECOR_WHENS,
    shape: [...ids(Shapes.TILE_SHAPES), 'triangles'],
    buttons: Schema.TILE_CONTROL_VARIANTS,
  };
  // Colours that may also be the word "accent", then those that may not.
  const FLEX_COLORS = ['frame_color', 'pattern_color', 'glow_color', 'edge_bar_color'];
  const HEX_COLORS = ['text', 'accent', 'gradient_from', 'gradient_to', 'frame_color2', 'buttons_color'];
  /** @type {Record<string, [number, number, string]>} */
  const NUMBERS = {
    opacity: [0, 1, 'panelAlpha'], corners: [0, 2, 'radius'],
    border: [0, 2, 'borderStrength'], shadow: [0, 2, 'shadowStrength'],
  };
  const DETAILS = ['frame_width', 'pattern_opacity', 'pattern_size', 'glow_inside', 'glow_around', 'gradient_angle'];

  const fail = (error, more) => ({ ok: false, error, ...more });
  const plain = (value) => (value === 'none' ? '' : value);
  const given = (value) => value !== undefined && value !== null && value !== '';

  function stickersMiss(stickers) {
    if (!Array.isArray(stickers)) return fail('bad_stickers', { hint: 'stickers is a list of { sticker, place, size, color, motion, behind }.' });
    const names = ids(Decor.TILE_DECOR_OVERLAYS);
    const wrong = stickers.findIndex((s) => !names.includes(s?.sticker));
    if (wrong >= 0) return fail('unknown_sticker', { got: String(stickers[wrong]?.sticker ?? ''), choices: names });
    if (stickers.some((s) => given(s.place) && !PLACES[s.place])) return fail('unknown_place', { choices: Object.keys(PLACES) });
    if (stickers.some((s) => given(s.motion) && !Schema.TILE_OVERLAY_ANIMS.includes(s.motion))) return fail('unknown_motion', { choices: Schema.TILE_OVERLAY_ANIMS });
    if (stickers.some((s) => given(s.when) && s.when !== 'none' && !Schema.TILE_DECOR_WHENS.includes(s.when))) return fail('unknown_when', { choices: Schema.TILE_DECOR_WHENS });
    if (stickers.some((s) => given(s.color) && s.color !== 'accent' && !HEX.test(s.color))) return fail('bad_color', { field: 'stickers.color', hint: 'Use #RRGGBB or "accent".' });
    return null;
  }

  // What stops a request (null = nothing does), so Bit names the real choices instead of
  // saying "done".
  function requestMiss(ask = {}) {
    const keys = [...Object.keys(CHOICES), ...FLEX_COLORS, ...HEX_COLORS, ...Object.keys(NUMBERS), ...DETAILS, 'stickers', 'remove'];
    const asked = keys.filter((key) => given(ask[key]));
    if (ask.material || ask.tint || !asked.length) {
      const miss = Material.requestMiss(ask);
      if (miss) return miss;
    }
    const name = Object.keys(CHOICES).find((key) => given(ask[key]) && ask[key] !== 'none' && !CHOICES[key].includes(ask[key]));
    if (name) return fail(`unknown_${name}`, { got: String(ask[name]), choices: CHOICES[name] });
    const flex = FLEX_COLORS.find((key) => given(ask[key]) && ask[key] !== 'accent' && !HEX.test(ask[key]));
    if (flex) return fail('bad_color', { field: flex, hint: 'Use #RRGGBB or "accent".' });
    const hex = HEX_COLORS.find((key) => given(ask[key]) && ask[key] !== 'none' && !HEX.test(ask[key]));
    if (hex) return fail('bad_color', { field: hex, hint: 'Use #RRGGBB, or "none" for the colour of the theme.' });
    const number = [...Object.keys(NUMBERS), ...DETAILS].find((key) => given(ask[key]) && !Number.isFinite(Number(ask[key])));
    if (number) return fail('bad_number', { field: number });
    if (given(ask.gradient_from) !== given(ask.gradient_to)) return fail('gradient_needs_two_colors');
    if (given(ask.remove) && ![ask.remove].flat().every((part) => REMOVABLE.includes(part))) return fail('unknown_part', { choices: REMOVABLE });
    return given(ask.stickers) ? stickersMiss(ask.stickers) : null;
  }

  function removeParts(work, parts) {
    const all = parts.includes('all');
    const off = (part) => all || parts.includes(part);
    const empty = Model.decorWorkingCopy(null);
    if (all) Material.applyMaterial(work, 'theme');
    if (all) Object.values(NUMBERS).forEach(([, , key]) => { work[key] = null; });
    if (off('colors')) {
      Object.keys(Work.COLORS).forEach((key) => { work[key] = ''; });
      Object.assign(work, { font: 'inherit', contrastGuard: null, panelGrad: { c1: '', c2: '', angle: 135 } });
    }
    if (off('background')) work.decor.bg = empty.bg;
    if (off('frame')) work.decor.frame = empty.frame;
    if (off('stickers')) work.decor.overlays = [];
    if (off('pattern')) work.decor.pattern = empty.pattern;
    if (off('glow')) work.decor.glow = empty.glow;
    if (off('edge_bar')) work.decor.bar = empty.bar;
    if (off('shape')) Object.assign(work.shape, { preset: '', path: '', inset: null });
    if (off('buttons')) work.controls = Model.controlsWorkingCopy(null);
  }

  // The first number is what the part gets when it is new and nobody said how much.
  const amount = (value, fallback) => (given(value) ? Number(value) : fallback);
  const colorOr = (value, current) => (given(value) ? value : current);

  function applyFrame(frame, ask) {
    if (given(ask.frame)) {
      const width = frame.preset || frame.src ? frame.width : 16;
      Object.assign(frame, Model.decorWorkingCopy(null).frame, { width, preset: ask.frame === 'none' ? '' : ask.frame });
    }
    if (given(ask.frame_color)) Object.assign(frame, { tint: ask.frame_color, tint2: '' });
    if (given(ask.frame_color2)) frame.tint2 = ask.frame_color2 === 'none' ? '' : ask.frame_color2;
    frame.width = amount(ask.frame_width, frame.width);
  }

  function applyPattern(pattern, ask) {
    if (given(ask.pattern)) {
      const fresh = !pattern.kind;
      pattern.kind = ask.pattern === 'none' ? '' : ask.pattern;
      if (fresh) pattern.opacity = FIRST_PATTERN_OPACITY;
    }
    pattern.color = colorOr(ask.pattern_color, pattern.color);
    pattern.opacity = amount(ask.pattern_opacity, pattern.opacity);
    pattern.size = amount(ask.pattern_size, pattern.size);
    if (given(ask.pattern_fade)) pattern.fade = ask.pattern_fade === 'none' ? '' : ask.pattern_fade;
  }

  function applyGlow(glow, ask) {
    glow.inner = amount(ask.glow_inside, glow.inner);
    glow.outer = amount(ask.glow_around, glow.outer);
    if (given(ask.glow_when)) glow.when = plain(ask.glow_when);
    if (given(ask.glow_color)) glow.color = ask.glow_color;
    else if (!glow.when || !given(ask.glow_when)) return;
    // A colour or a moment alone means "make it glow".
    if (!glow.inner && !glow.outer && !given(ask.glow_inside) && !given(ask.glow_around)) Object.assign(glow, { inner: 18, outer: 16 });
  }

  // Where a sticker of this size stands: whole inside the sides, and further in on a shape,
  // which has no corners to stand in.
  function spot(place, size, shape) {
    const [px, py] = PLACES[place];
    const safe = Shapes.tileShapeSafe(shape.preset);
    const pull = safe ? 1 - 2.2 * Math.max(...Object.values(safe)) / 100 : 1;
    const x = Math.min(EDGE_CLEAR[1] - size / 2, Math.max(EDGE_CLEAR[0] + size / 2, px));
    return [x, py].map((at) => Math.round(50 + (at - 50) * pull));
  }

  function applyDecor(decor, ask, shape) {
    if (given(ask.look)) Model.applyLook(decor, Decor.TILE_DECOR_LOOKS.find((look) => look.id === ask.look) || null);
    if (given(ask.gradient_from)) decor.bg = { ...decor.bg, src: '', grad: { c1: ask.gradient_from, c2: ask.gradient_to, angle: amount(ask.gradient_angle, decor.bg.grad.angle) } };
    applyFrame(decor.frame, ask);
    if (given(ask.frame_when)) decor.frame.when = plain(ask.frame_when);
    applyPattern(decor.pattern, ask);
    applyGlow(decor.glow, ask);
    if (given(ask.edge_bar)) decor.bar.side = plain(ask.edge_bar);
    if (given(ask.edge_bar_follows)) {
      decor.bar.follow = plain(ask.edge_bar_follows);
      if (decor.bar.follow && !given(ask.edge_bar)) decor.bar.side ||= 'around';
    }
    decor.bar.color = colorOr(ask.edge_bar_color, decor.bar.color);
    if (given(ask.stickers)) {
      decor.overlays = ask.stickers.slice(0, MAX_STICKERS).map((s) => {
        const size = amount(s.size, STICKER_SIZE);
        const place = PLACES[s.place] ? s.place : 'bottom-right';
        const [x, y] = spot(place, size, shape);
        return Model.overlayWork({
          preset: s.sticker, x, y, size, tint: s.color, anim: s.motion, when: plain(s.when),
          // Only the lower edge is free of buttons on every widget.
          layer: s.behind || !place.startsWith('bottom') ? 'behind' : 'above',
        });
      });
    }
  }

  // Writes a request over the working copy. `covered`: the content of this tile hides
  // what lies behind it (the Deck's case, a cover), so nothing may stay there.
  function apply(work, ask, { covered = false } = {}) {
    if (given(ask.remove)) removeParts(work, [ask.remove].flat());
    if (ask.material) Material.applyMaterial(work, ask.material);
    if (ask.tint) work.panel = plain(ask.tint);
    if (ask.text) work.text = plain(ask.text);
    if (ask.accent) work.accent = plain(ask.accent);
    Object.entries(NUMBERS).forEach(([name, [min, max, key]]) => {
      if (given(ask[name])) work[key] = Math.min(max, Math.max(min, Number(ask[name])));
    });
    if (given(ask.shape)) Object.assign(work.shape, { preset: ask.shape === 'none' ? '' : ask.shape, path: '', inset: null, face: ['circle', 'diamond', 'triangles'].includes(ask.shape) });
    if (given(ask.buttons)) work.controls.variant = plain(ask.buttons);
    if (given(ask.buttons_color)) work.controls.bg = plain(ask.buttons_color);
    applyDecor(work.decor, ask, work.shape);
    if (covered) Model.raise(work.decor);
    return work;
  }

  const api = { CHOICES, STICKERS: ids(Decor.TILE_DECOR_OVERLAYS), PLACES, REMOVABLE, requestMiss, apply };
  if (typeof window !== 'undefined') window.TileAsk = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
