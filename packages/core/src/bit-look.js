;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const deps = node
    ? [require('./bit-clips.js'), require('./bit-genes.js'), require('./bit-genome.js'), require('./bit-color.js')]
    : [root.Xenon.bitClips, root.Xenon.bitGenes, root.Xenon.bitGenome, root.Xenon.bitColor];
  const mod = factory(deps[0], deps[1], deps[2], deps[3]);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitLook = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (clips, G, genome, color) => {
  'use strict';

  /* Genes (bit-genome.js) plus what the Bit wears, turned into a `look`:
   * ready-made coloured cells that bit.js paints around the fixed body.
   * bit.js stays a plain painter; every decision about colour lives here. */

  const { BODY, CHEEKS, INK } = clips;
  const OUTLINE_BELOW = 3; // contrast with the background under which Bit gets an outline
  const FLOOR_ROW = 11; // the floor's row (bit.js FLOOR_Y): a ride whose top row is 9 lifts Bit by 2
  const SHINE = '#ffffff';
  const SPARKLE = '#fff6c8';

  function unitCells(list) {
    const out = [];
    for (const [x, y, w = 1, h = 1] of list) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([x + i, y + j]);
    }
    return out;
  }

  const BODY_SET = new Set(unitCells(BODY).map(([x, y]) => `${x},${y}`));
  const inBody = ([x, y]) => BODY_SET.has(`${x},${y}`);
  // Eyes, brows and mouth live here; only light (cream) markings may sit under them.
  const inFace = ([x, y]) => x >= 3 && x <= 8 && y >= 3 && y <= 8;

  const byId = (list, id) => list.find((v) => v.id === id);

  // The half-cell ring around rectangles, and under them unless they let it show through, where it falls off the
  // body: on a ground that needs Bit's outline (outlineFor) what it wears or holds gets the same one, or a white
  // shoe is lost on a white page.
  function ring(rects, fill) {
    if (!fill || !rects.length) return [];
    const on = new Set();
    for (const r of rects) {
      for (let y = Math.round(r.y * 2); y < Math.round((r.y + r.h) * 2); y++) {
        for (let x = Math.round(r.x * 2); x < Math.round((r.x + r.w) * 2); x++) on.add(`${x},${y}`);
      }
    }
    const around = new Set();
    for (const at of on) {
      const [x, y] = at.split(',').map(Number);
      for (const [i, j] of [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (!inBody([Math.floor(i / 2), Math.floor(j / 2)]) && j < FLOOR_ROW * 2) around.add(`${i},${j}`);
      }
    }
    const { o } = rects[0];
    return [...around].filter((at) => o === 1 || !on.has(at)).map((at) => { const [x, y] = at.split(',').map(Number); return { x: x / 2, y: y / 2, w: 0.5, h: 0.5, fill, o }; });
  }
  const cellRects = (cells, fill, o = 1) => cells.map(([x, y]) => ({ x, y, w: 1, h: 1, fill, o }));

  function markings(pattern, roleColor, pal) {
    if (!pattern || pattern.role === 'none') return [];
    const fill = pattern.role === 'cream' ? pal.cream : pal[roleColor] || pal.shadow;
    const cells = unitCells(pattern.cells).filter((c) => inBody(c) && (pattern.role === 'cream' || !inFace(c)));
    return cellRects(cells, fill);
  }

  function eyeColor(id) {
    const e = byId(G.EYES, id);
    return e && e.L != null ? color.oklch(e.L, e.C, e.h) : INK;
  }

  function cheeks(id, pal) {
    const c = byId(G.CHEEKS, id) || G.CHEEKS[0];
    const fill = c.fill === 'shadow' ? pal.shadow : c.fill;
    const opacity = c.cells ? 1 : c.always ? 0.6 : CHEEKS.opacity;
    return { fill, always: c.always, opacity, cells: c.cells || CHEEKS.cells };
  }

  // A shiny Bit: a gloss on the top-left of the head and a twinkle beside it.
  function shine(shiny) {
    if (!shiny) return [];
    return [...cellRects([[3, 2], [4, 2], [2, 3]], SHINE, 0.75), ...cellRects(unitCells([[10, -2], [9, -1, 3], [10, 0]]), SPARKLE)];
  }

  function resolveFill(fill, pal) {
    if (fill === 'ink') return INK;
    return pal[fill] || fill;
  }

  /* Worn items (bit-wardrobe.js), each split by layer: `back` goes behind
   * the body, `face` over the face (glasses), the rest over the body. Off the
   * body, a home goes behind everything, a ride under the feet (`lift`: the rows
   * Bit stands on it) and a prop on the floor beside it; a move draws nothing on
   * Bit (its cells are the bits that fly, bit-companion/warp.js). Its shoes come
   * first: what hangs at its neck falls over them. `box` (cell edges) lets bit.js set an item down in a clip it would not fit; `raise` is
   * how far a hat lifts the antenna's tip, so it stands on top of it, and `tip`
   * the tip up there, boxed like an item. With an `outline` each has its ring,
   * but the home, which is a ground itself. */
  const OFF_BODY = { home: 'home', ride: 'ride', prop: 'prop' };
  const MAX_LIFT = 2;
  const ANTENNA = { x: 6, top: 0 };
  const onHat = ({ x0, x1, y0 }, raise) => ({ id: `tip ${x0} ${x1} ${y0 - raise}`, slot: 'head', box: { x0, x1, y0: y0 - raise } });
  const shoesFirst = (a, b) => Number(b.slot === 'feet') - Number(a.slot === 'feet');
  function wornItems(items, pal, outline, tip) {
    return (items || []).filter((item) => item.slot !== 'move').sort(shoesFirst).map((item) => {
      const out = { id: item.id, slot: item.slot, behind: [], over: [], face: [], home: [], ride: [], prop: [], lift: 0, raise: 0 };
      const slotLayer = OFF_BODY[item.slot] || (item.slot === 'back' ? 'behind' : item.slot === 'face' ? 'face' : 'over');
      const all = [];
      for (const part of item.fine || item.layers) {
        const fill = resolveFill(part.fill, pal);
        const rects = part.cells.map(([x, y, w = 1, h = 1]) => ({ x, y, w, h, fill, o: part.o == null ? 1 : part.o }));
        all.push(...rects);
        out[(!OFF_BODY[item.slot] && part.layer) || slotLayer].push(...rects);
      }
      for (const layer of ['behind', 'over', 'face', 'ride', 'prop']) if (out[layer].length) out[layer].unshift(...ring(out[layer], outline));
      const top = (rects) => Math.min(...rects.map((r) => r.y));
      out.box = { x0: Math.min(...all.map((r) => r.x)), x1: Math.max(...all.map((r) => r.x + r.w)), y0: top(all) };
      if (item.slot === 'ride') out.lift = Math.min(MAX_LIFT, Math.max(0, FLOOR_ROW - out.box.y0));
      if (item.slot === 'head') out.raise = Math.max(0, ANTENNA.top - top(all.filter((r) => r.x < ANTENNA.x + 1 && r.x + r.w > ANTENNA.x)));
      if (out.raise) out.tip = onHat(tip.box, out.raise);
      return out;
    });
  }

  // The antenna's tip: `stem` with its ring under it, the cells that light up, and its box for bit.js.
  function tipOf(tip, pal, outline) {
    const cells = unitCells([...tip.stem, ...tip.light]);
    const xs = cells.map((c) => c[0]);
    return {
      stem: [...ring(cellRects(cells, pal.body), outline), ...cellRects(unitCells(tip.stem), pal.body)],
      light: unitCells(tip.light),
      box: { x0: Math.min(...xs), x1: Math.max(...xs) + 1, y0: Math.min(...cells.map((c) => c[1])) },
    };
  }

  // On a light ground a dressed Bit always has its outline: what it wears may be white.
  function outlineFor(pal, background, dressed) {
    if (!/^#[0-9a-f]{6}$/i.test(background || '')) return null;
    const light = color.luminance(background) > 0.4;
    if (!(light && dressed) && color.contrast(pal.body, background) >= OUTLINE_BELOW) return null;
    return light ? pal.line : pal.cream;
  }

  /**
   * @param {{ palette: string, pattern: string, patternColor: string, tip: string, eyes: string, cheeks: string, shiny: boolean }} g
   *   genes from bitGenome.decode()
   * @param {{worn?: object[], background?: string}} [opts]
   *   worn: item definitions from bitWardrobe; background: '#rrggbb' behind Bit
   */
  function lookOf(g, opts = {}) {
    const pal = genome.palette(g.palette);
    if (!pal) throw new Error(`Unknown Bit palette: ${g.palette}`);
    const outline = outlineFor(pal, opts.background, !!opts.worn?.length);
    const tip = tipOf(byId(G.TIPS, g.tip) || G.TIPS[0], pal, outline);
    const dress = (items) => wornItems(items, pal, outline, tip);
    const puts = new Map(); // what a clip puts on it, got ready once
    const worn = dress(opts.worn);
    return Object.freeze({
      body: pal.body,
      accent: pal.accent,
      marks: [...markings(byId(G.PATTERNS, g.pattern), g.patternColor, pal), ...shine(g.shiny)],
      tip,
      eyes: eyeColor(g.eyes),
      cheeks: cheeks(g.cheeks, pal),
      worn,
      ids: Object.freeze(worn.map((item) => item.id)), // what it wears, for its acts (bit-acts-kit.js)
      wear: (item) => puts.get(item) || puts.set(item, dress([item])[0]).get(item),
      ringed: (rects) => [...ring(rects, outline), ...rects],
      outline,
    });
  }

  return { lookOf, ring, unitCells, inBody, inFace };
});
