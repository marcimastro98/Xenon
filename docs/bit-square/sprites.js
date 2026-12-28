// docs/bit-square/sprites.js: Bit as small pictures. Every frame of Xenon's own engine is drawn once, two
// pixels a cell (its finest detail), and kept on a few big sheets: the square draws from there, so
// eighty Bits at once cost little. Needs create/bit-kit.js first.
(() => {
  'use strict';
  const S = (window.BitSquare ||= {});
  const { bit: B, bitDirector, bitLook, bitWardrobe } = globalThis.Xenon;
  const { STAGE } = B;

  const PX = 2;
  const W = STAGE.w * PX;
  const H = STAGE.h * PX;
  const FLOOR = (11 - STAGE.y) * PX;
  const GROUND = '#eaf3fa'; // the snow: a pale or dressed Bit gets the engine's outline on it
  const SHADE = [16, 22, 74]; // how the night colours a Bit
  const SHADE_BY = 0.34;
  const COLS = 40;
  const ROWS = 40;
  const SHEETS = 6;

  const make = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const colours = new Map();
  function rgb(fill) {
    if (!colours.has(fill)) {
      const hex = () => [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16));
      const list = () =>
        fill
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
      colours.set(fill, fill[0] === '#' ? hex() : list());
    }
    return colours.get(fill);
  }

  // ── one frame, in pixels ──
  // The engine's own shadow is left out: the square draws one on the ground, also under who flies.
  const isShadow = (layer) => !layer.transform && layer.rects.length === 1 && layer.rects[0].h === 0.6;
  /** The rectangle where that layer's movement puts it. */
  function moved({ x, y, w, h }, t) {
    if (!t) return { x, y, w, h };
    const wide = w * t.sx;
    return {
      x: t.dx + t.px + t.sx * (x - t.px) + Math.min(0, wide),
      y: t.dy + t.py + t.sy * (y - t.py),
      w: Math.abs(wide),
      h: h * t.sy,
    };
  }
  const edge = (v) => Math.round(v * PX + 1e-6); // two parts that share an edge round it the same way
  function fill(px, rect, colour, o, floor, flip) {
    const x1 = Math.min(W, edge(rect.x + rect.w - STAGE.x));
    const y1 = Math.min(floor, edge(rect.y + rect.h - STAGE.y));
    for (let y = Math.max(0, edge(rect.y - STAGE.y)); y < y1; y++) {
      for (let x = Math.max(0, edge(rect.x - STAGE.x)); x < x1; x++) {
        const k = (y * W + (flip ? W - 1 - x : x)) * 4;
        const under = (px[k + 3] / 255) * (1 - o);
        const all = o + under;
        for (let q = 0; q < 3; q++) px[k + q] = (colour[q] * o + px[k + q] * under) / all;
        px[k + 3] = all * 255;
      }
    }
  }
  function paint(clip, index, look, flip, night) {
    const img = new ImageData(W, H);
    const px = img.data;
    for (const layer of B.renderFrame(clip, index, { look }).layers) {
      if (isShadow(layer)) continue;
      const floor = layer.clipFloor ? FLOOR : H;
      for (const r of layer.rects) fill(px, moved(r, layer.transform), rgb(r.fill), r.o, floor, flip);
    }
    if (!night) return img;
    for (let k = 0; k < px.length; k += 4) {
      if (px[k + 3]) for (let q = 0; q < 3; q++) px[k + q] += (SHADE[q] - px[k + q]) * SHADE_BY;
    }
    return img;
  }

  // ── the sheets ──
  const kept = new Map();
  const sheets = [];
  let used = 0;
  /** Where the picture of one frame is: { img, x, y }. */
  function sprite(look, clip, index, flip, night) {
    const key = `${look.key}|${clip}|${index}|${+flip}|${+night}`;
    let at = kept.get(key);
    if (at) return at;
    if (used === SHEETS * COLS * ROWS) {
      kept.clear();
      used = 0;
    }
    const sheet = Math.floor(used / (COLS * ROWS));
    const cell = used++ % (COLS * ROWS);
    sheets[sheet] ||= make(COLS * W, ROWS * H);
    at = { img: sheets[sheet], x: (cell % COLS) * W, y: Math.floor(cell / COLS) * H };
    at.img.getContext('2d', { willReadFrequently: true }).putImageData(paint(clip, index, look.drawn, flip, night), at.x, at.y);
    kept.set(key, at);
    return at;
  }

  const looks = new Map();
  /** A Bit's look with these things on. */
  /** How that Bit looks with those things on, on that ground: every drawing of the page starts here. */
  const look = (genes, worn = [], background = GROUND) => bitLook.lookOf(genes, { worn: bitWardrobe.outfit(worn), background });
  function dress(bit, worn) {
    const key = `${bit.number}:${worn.join()}`;
    if (!looks.has(key)) looks.set(key, { key, drawn: look(bit.genes, worn) });
    return looks.get(key);
  }

  // ── time ──
  const times = new Map();
  function timing(id) {
    if (!times.has(id)) {
      const c = B.clip(id);
      let sum = 0;
      times.set(id, { loop: !!c.loop, ends: c.frames.map((f) => (sum += f.ms)), total: sum });
    }
    return times.get(id);
  }
  function frameAt(id, ms) {
    const t = timing(id);
    const at = t.loop ? ms % t.total : Math.min(ms, t.total - 1);
    return t.ends.findIndex((end) => at < end);
  }

  /** The animation of that thing's own (bitDirector.actOf), or ''. */
  const actOf = (id) => bitDirector.actOf(id)?.id || '';

  /** A look alone on a small canvas, cut to the rows it fills. */
  function still(who, rows) {
    const s = sprite(who, 'idle', 0, false, false);
    const canvas = make(W, rows);
    canvas.getContext('2d').drawImage(s.img, s.x, s.y + H - rows - 2, W, rows, 0, 0, W, rows);
    return canvas;
  }

  S.sprites = Object.freeze({ W, H, make, sprite, still, look, dress, timing, frameAt, actOf });
})();
