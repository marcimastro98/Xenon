;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const clips = node ? require('./bit-clips.js') : root.Xenon.bitClips;
  const wardrobe = node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe;
  // Extra packs (the clips' things, the hatch, life moments). In a page one loaded before this file waits
  // in Xenon.bitPacks, one loaded after calls addPack(); a page that skips one just lacks it.
  const packs = node ? [require('./bit-props.js'), require('./bit-stage-art.js'), require('./bit-clips-life.js'), require('./bit-clips-move.js'), require('./bit-acts-art-head.js'), require('./bit-acts-art-body.js'), require('./bit-acts-art-hand.js'), require('./bit-acts-head.js'), require('./bit-acts-body.js'), require('./bit-acts-hand.js')] : (root.Xenon?.bitPacks) || [];
  const mod = factory(clips, packs, wardrobe);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bit = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (data, packs, wardrobe) => {
  'use strict';

  /* Bit's renderer: a clip frame in, plain rectangles out. Pure, so the same
   * output feeds the live SVG player, the export tool and the tests. Layers
   * are drawn in order: shadow, back extras, glitch ghosts, body (with its
   * face and attached extras, moved by the frame's transform), front extras. */

  const { INK, MOOD_RGB, BODY, EYES, MOUTHS, BROWS, CHEEKS, POKES } = data;
  const PARTS = Object.assign({}, data.PARTS);
  const CLIPS = [...data.CLIPS];

  // The stage around Bit's 12x12 grid; see bit-clips.js for the coordinates.
  const STAGE = Object.freeze({ x: -3, y: -5, w: 18, h: 17 });
  const PIVOT_X = 6;
  const FLOOR_Y = 11;
  const GLITCH = ['255,90,95', '94,234,212'];

  const BY_ID = new Map(CLIPS.map((c) => [c.id, c]));
  const clip = (id) => BY_ID.get(id) || null;

  /** Adds a clip pack's parts and clips; an id already known keeps its first definition. */
  function addPack(pack) {
    for (const [name, part] of Object.entries((pack?.PARTS) || {})) if (!(name in PARTS)) PARTS[name] = part;
    for (const c of (pack?.CLIPS) || []) {
      if (BY_ID.has(c.id)) continue;
      CLIPS.push(c);
      BY_ID.set(c.id, c);
    }
  }
  packs.forEach(addPack);

  const rgb = (tint) => MOOD_RGB[tint] || (/^\d{1,3},\d{1,3},\d{1,3}$/.test(tint) ? tint : MOOD_RGB.idle);

  function shapeCells(shape) {
    if (!shape) return { fill: INK, cells: [] };
    return Array.isArray(shape) ? { fill: INK, cells: shape } : shape;
  }

  function rects(cells, fill, dx = 0, dy = 0, o = 1) {
    return cells.map(([x, y, w = 1, h = 1]) => ({ x: x + dx, y: y + dy, w, h, fill, o }));
  }

  // An extra is 'name' or ['name', dx, dy, opacity]; unknown names are skipped. A part is cells of one
  // colour, or a drawing of several (`layers`, bit-props.js). On a ground that needs Bit's outline an arm, a
  // drawing and a `line` part have it too.
  function extra(entry, bodyFill, accent, look) {
    const [name, dx = 0, dy = 0, op = 1] = Array.isArray(entry) ? entry : [entry];
    const part = PARTS[name];
    if (!part || op <= 0) return null;
    const o = op * (part.opacity == null ? 1 : part.opacity);
    const colour = (fill) => (fill === 'body' ? bodyFill : fill === 'accent' ? accent : fill);
    const drawn = (part.layers || [part]).flatMap((l) => rects(l.cells, colour(l.fill), dx, dy, o));
    return { part, rects: look?.outline && (part.line ?? (part.layers || part.fill === 'body')) ? look.ringed(drawn) : drawn };
  }

  // A personal look (bit-look.js) recolours the ink eyes and brings its own cheeks.
  function face(frame, look) {
    const eyes = shapeCells(EYES[frame.eyes || 'open'] || EYES.open);
    const mouth = shapeCells(MOUTHS[frame.mouth || 'flat'] || MOUTHS.flat);
    const brows = shapeCells(BROWS[frame.brows || 'none'] || BROWS.none);
    const eyeFill = look && eyes.fill === INK ? look.eyes : eyes.fill;
    const out = [...rects(eyes.cells, eyeFill), ...rects(mouth.cells, mouth.fill), ...rects(brows.cells, brows.fill)];
    const ch = look ? look.cheeks : CHEEKS;
    if (frame.cheeks || ch.always) out.unshift(...rects(ch.cells, ch.fill, 0, 0, frame.cheeks ? Math.max(ch.opacity, CHEEKS.opacity) : ch.opacity));
    return out;
  }

  // The look's markings, worn items and antenna tip, whose light shows the mood or, over it, the colour of
  // what Bit has to tell. The tip comes last, standing on the hat if it wears one, so nothing ever hides it.
  function personal(look, mood, worn, lit) {
    const up = -worn.raise;
    const light = lit || { fill: mood, o: 1 };
    return [...look.marks, ...worn.over, ...look.tip.stem.map((r) => ({ ...r, y: r.y + up })), ...rects(look.tip.light, light.fill, 0, up, light.o)];
  }
  // The classic Bit has no light of its own: a sign lights a bulb on top of its antenna.
  const BULB = [[6, -1]];

  // A half-cell ring of the body shape, so a pale Bit stays visible on a pale background.
  function outline(fill) {
    return [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].flatMap(([dx, dy]) => rects(BODY, fill, dx, dy));
  }

  // Body transform: move by dx/dy, scale from the middle of the feet.
  function transform(frame) {
    const dx = frame.dx || 0;
    const dy = frame.dy || 0;
    const sx = frame.sx == null ? 1 : frame.sx;
    const sy = frame.sy == null ? 1 : frame.sy;
    if (!dx && !dy && sx === 1 && sy === 1) return null;
    return { dx, dy, sx, sy, px: PIVOT_X, py: FLOOR_Y };
  }

  /* A worn item that would leave the stage in any frame of a clip is set down
   * for that whole clip (a held mug in the moonwalk) instead of being cut off.
   * Cached per clip and item: the answer depends only on the item's cells. */
  const fitCache = new WeakMap();
  function inStage(frame, box) {
    const { dx, dy, sx, sy } = transform(frame) || { dx: 0, dy: 0, sx: 1, sy: 1 };
    const xs = [box.x0, box.x1].map((v) => dx + PIVOT_X + sx * (v - PIVOT_X));
    const top = dy + FLOOR_Y + sy * (box.y0 - FLOOR_Y);
    return Math.min(...xs) >= STAGE.x - 0.01 && Math.max(...xs) <= STAGE.x + STAGE.w + 0.01 && top >= STAGE.y - 0.01;
  }
  // A ride lifts the body and what it wears by its `lift` and follows only the body's moves; a home
  // and a prop never move (validate() keeps them on the stage).
  const LAYERS = ['behind', 'over', 'face', 'home', 'ride', 'prop'];
  function fits(c, w, lift) {
    const cache = fitCache.get(c) || fitCache.set(c, new Map()).get(c);
    const key = `${w.id}:${lift}`;
    if (!cache.has(key)) {
      const at = (f) => (w.slot === 'ride' ? { dx: f.dx, dy: f.dy } : { ...f, dy: (f.dy || 0) - lift });
      cache.set(key, w.slot === 'home' || w.slot === 'prop' || c.frames.every((f) => inStage(at(f), w.box)));
    }
    return cache.get(key);
  }
  // What it has on in a clip: its own things, less what it sets down meanwhile (`takes`), and what the clip
  // puts on it (`wears`) in the place of its own.
  function outfit(look, c, frame) {
    const on = c.wears ? look.wear(wardrobe.item(c.wears)) : null;
    const down = [...(c.takes || []), ...(frame.takes || [])];
    const kept = look.worn.filter((w) => w.slot !== on?.slot && !down.includes(w.slot) && !down.includes(w.id));
    return on ? [...kept, on] : kept;
  }
  function wornFor(look, c, frame) {
    const out = { behind: [], over: [], face: [], home: [], ride: [], prop: [], lift: 0, raise: 0 };
    const on = outfit(look, c, frame);
    const ride = on.find((w) => w.slot === 'ride');
    if (ride && fits(c, ride, 0)) out.lift = ride.lift;
    for (const w of on) {
      if (!fits(c, w, out.lift)) continue;
      for (const k of LAYERS) out[k].push(...w[k]);
      // The antenna's tip on top of its hat; where that would take it off the stage, it stays where it is.
      if (w.raise && fits(c, w.tip, out.lift)) out.raise = w.raise;
    }
    return out;
  }

  // A sign (bit-signs.js signal()) on its computer's screen, in a clip with one (`screen`, the screen's
  // cells): what the clip shows there (code, its game) gives way to it.
  const onScreen = (s, e) => Array.isArray(e) && e[1] >= s.x && e[1] < s.x + s.w && e[2] >= s.y && e[2] < s.y + s.h;
  const screenRects = ({ screen, dot }) => screen.map((h) => ({ x: h.x, y: h.y, w: dot, h: dot, fill: '#' + h.hex, o: 1 }));
  // On a ride, a step is a glide: no bob, no squash, no dust.
  const glide = (frame) => ({ ...frame, dy: 0, sx: 1, sy: 1, ex: (frame.ex || []).filter((e) => e[0] !== 'dust') });

  /**
   * Render one frame of a clip to layers of rectangles.
   * @param {object|string} clipOrId  a clip from bit-clips.js or its id
   * @param {number} index            frame index (wraps)
   * @param {{tint?: string, home?: boolean, signal?: {tip: string, dot: number, screen: Array<{x: number, y: number, hex: string}>}|null, look?: { body: string, accent: string, outline?: string } & Record<string, any>}} [opts]  tint overrides the clip's color;
   *   look (bit-look.js) draws a personal Bit, whose mood then lights the antenna tip; its home shows
   *   behind it with `home` or in a clip that rests there (`home: true`, sleep), its prop beside it
   *   unless it is on its way somewhere (`travel: true`); signal is what it has to tell (bit-signs.js
   *   signal()): its antenna's light (a frame's `tip` dims it) and, in a clip at its computer, the screen
   * @returns {{ layers: Array<{ transform: object|null, clipFloor: boolean, rects: Array }> }}
   */
  function renderFrame(clipOrId, index = 0, opts = {}) {
    const c = typeof clipOrId === 'string' ? clip(clipOrId) : clipOrId;
    if (!c?.frames.length) throw new Error(`Unknown Bit clip: ${clipOrId}`);
    const look = opts.look || null;
    const at = c.frames[((index % c.frames.length) + c.frames.length) % c.frames.length];
    const worn = look ? wornFor(look, c, at) : null;
    const frame = worn?.ride.length && c.travel ? glide(at) : at;
    const mood = `rgb(${rgb(frame.tint || opts.tint || c.tint)})`;
    const fill = look ? look.body : mood;
    const t = transform(worn?.lift ? { ...frame, dy: (frame.dy || 0) - worn.lift } : frame);

    const back = [];
    const front = [];
    const attached = c.wears && !look ? wardrobe.item(c.wears).layers.flatMap((l) => rects(l.cells, l.fill)) : [];
    const arms = []; // under what it wears, so a thing in its hand stays whole; over what the clip gives it to hold
    const sign = opts.signal?.tip ? opts.signal : null;
    const screen = sign && c.screen ? c.screen : null;
    const lit = sign ? { fill: '#' + sign.tip, o: frame.tip == null ? 1 : frame.tip } : null;
    for (const entry of frame.ex || []) {
      if (screen && onScreen(screen, entry)) continue;
      const e = extra(entry, fill, look ? look.accent : fill, look);
      if (!e) continue;
      (e.part.back ? back : !e.part.attach ? front : e.part.fill === 'body' && !c.takes ? arms : attached).push(...e.rects);
    }

    const layers = [];
    if (worn?.home.length && (opts.home || c.home)) layers.push({ transform: null, clipFloor: false, rects: worn.home });
    if (!frame.noShadow) {
      const lift = Math.max(0, -(frame.dy || 0));
      const w = Math.max(2, 6 - lift);
      layers.push({ transform: null, clipFloor: false, rects: [{ x: PIVOT_X - w / 2 + (frame.dx || 0), y: FLOOR_Y, w, h: 0.6, fill, o: 0.16 }] });
    }
    if (worn?.prop.length && !c.travel) layers.push({ transform: null, clipFloor: false, rects: worn.prop });
    if (back.length) layers.push({ transform: null, clipFloor: false, rects: back });
    if (frame.glitch) {
      const off = frame.glitch;
      GLITCH.forEach((g, k) => {
        const shift = k ? off : -off;
        layers.push({ transform: t, clipFloor: true, rects: rects(BODY, `rgb(${g})`, shift, 0, 0.75) });
      });
    }
    if (look?.outline) layers.push({ transform: t, clipFloor: true, rects: outline(look.outline) });
    if (worn?.behind.length) layers.push({ transform: t, clipFloor: true, rects: worn.behind });
    if (worn?.ride.length) layers.push({ transform: transform({ dx: frame.dx, dy: frame.dy }), clipFloor: true, rects: worn.ride });
    const own = look ? personal(look, mood, worn, lit) : lit ? rects(BULB, lit.fill, 0, 0, lit.o) : [];
    layers.push({ transform: t, clipFloor: true, rects: [...rects(BODY, fill), ...arms, ...own, ...attached, ...(worn ? worn.face : []), ...face(frame, look)] });
    if (front.length) layers.push({ transform: null, clipFloor: false, rects: front });
    if (screen && sign.screen.length) layers.push({ transform: null, clipFloor: false, rects: screenRects(sign) });
    return { layers };
  }

  const round = (n) => Math.round(n * 1000) / 1000;

  function transformAttr(t) {
    if (!t) return '';
    const tx = round(t.dx + t.px - t.px * t.sx);
    const ty = round(t.dy + t.py - t.py * t.sy);
    return `translate(${tx} ${ty}) scale(${round(t.sx)} ${round(t.sy)})`;
  }

  /**
   * A layer's rects as paths, one per run of the same colour, in paint order.
   * Bit is painted anti-aliased on purpose: crispEdges snaps every cell on its
   * own, so at 2.5 device pixels a cell (a 20 px icon at 150%) one eye comes out
   * 2 px wide and the other 3. One path per colour leaves no seam between cells.
   * @returns {{d: string, fill: string, o: number}[]}
   */
  function paths(rects) {
    const out = [];
    for (const r of rects) {
      const seg = `M${round(r.x)} ${round(r.y)}h${round(r.w)}v${round(r.h)}h${round(-r.w)}z`;
      const last = out[out.length - 1];
      if (last && last.fill === r.fill && last.o === r.o) last.d += seg;
      else out.push({ d: seg, fill: r.fill, o: r.o });
    }
    return out;
  }

  /**
   * One frame as standalone SVG markup, for the export tool and static
   * images. Only numbers and colors from bit-clips.js go in, never user text.
   */
  function frameSvg(clipOrId, index = 0, opts = {}) {
    const { layers } = renderFrame(clipOrId, index, opts);
    const size = opts.size || 144;
    const clipId = /^[A-Za-z][\w-]{0,40}$/.test(opts.clipId || '') ? opts.clipId : 'bitfloor';
    const body = layers
      .map((l) => {
        const rs = paths(l.rects)
          .map((p) => `<path d="${p.d}" fill="${p.fill}"${p.o < 1 ? ` opacity="${round(p.o)}"` : ''}/>`)
          .join('');
        const tr = transformAttr(l.transform);
        const g = `<g${tr ? ` transform="${tr}"` : ''}>${rs}</g>`;
        return l.clipFloor ? `<g clip-path="url(#${clipId})">${g}</g>` : g;
      })
      .join('');
    const bg = opts.background ? `<rect x="${STAGE.x}" y="${STAGE.y}" width="${STAGE.w}" height="${STAGE.h}" fill="${opts.background}"/>` : '';
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${STAGE.x} ${STAGE.y} ${STAGE.w} ${STAGE.h}" width="${size}" height="${round((size * STAGE.h) / STAGE.w)}">` +
      `<defs><clipPath id="${clipId}"><rect x="${STAGE.x}" y="${STAGE.y}" width="${STAGE.w}" height="${FLOOR_Y - STAGE.y}"/></clipPath></defs>` +
      bg +
      body +
      '</svg>'
    );
  }

  /** The frame a still pose shows: the longest one, usually the clearest face. */
  function stillIndex(c) {
    let best = 0;
    c.frames.forEach((f, i) => { if (f.ms > c.frames[best].ms) best = i; });
    return best;
  }

  const duration = (clipOrId) => ((typeof clipOrId === 'string' ? clip(clipOrId) : clipOrId)?.frames || []).reduce((s, f) => s + f.ms, 0);

  return {
    STAGE,
    stillIndex,
    INK,
    MOOD_RGB,
    POKES,
    parts: PARTS,
    clips: CLIPS,
    clip,
    addPack,
    rgb,
    renderFrame,
    paths,
    frameSvg,
    transformAttr,
    duration,
  };
});
