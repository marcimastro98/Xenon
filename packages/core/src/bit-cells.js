;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitCells = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  // A rendered Bit frame (bit.renderFrame) as the solid cells it fills, and frames as one grid of
  // letters on a palette of up to 16 colours: what the Windows popup (server/bit/sprite.js) and
  // Bit on the desktop (js/bit-companion/desk.js, drawn by the shell) are given. Only numbers and
  // the engine's own colours go in. What Bit wears is drawn in half cells (bit-wardrobe.js): a map
  // of them (FINE to a cell of Bit's, on a side) keeps it as drawn, one of whole cells its shape.

  const LETTERS = 'ABCDEFGHIJKLMNOP';
  const FINE = 2;
  const FLOOR_Y = 11; // bit.js: what a layer clips at the floor ends here

  /** '#rrggbb' or 'rgb(r, g, b)' as 'rrggbb'; '' for anything else. */
  function hex(fill) {
    const s = String(fill || '').trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s.slice(1);
    const m = s.match(/^rgb\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)$/);
    return m ? m.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('') : '';
  }

  /**
   * Every solid cell of a frame, painted in order: a later rect covers an earlier one. The floor
   * shadow and soft marks (under half opacity) stay off, and so does what the floor clips. In half
   * cells with `per` FINE, else in whole ones, each the colour most of it has.
   * @typedef {{ dx: number, dy: number, sx: number, sy: number, px: number, py: number }} Move
   * @typedef {{ x: number, y: number, w: number, h: number, fill: string, o?: number }} Rect
   * @param {Array<{ transform: object|null, clipFloor?: boolean, rects: Rect[] }>} layers as bit.renderFrame gives them
   * @param {number} [per] cells of the map to one of Bit's, on a side: 1 or FINE
   * @returns {Map<string, string>} 'x,y' -> 'rrggbb'
   */
  function cells(layers, per = 1) {
    const out = new Map();
    for (const layer of layers) {
      const t = /** @type {Move} */ (layer.transform || { dx: 0, dy: 0, sx: 1, sy: 1, px: 0, py: 0 });
      const X = (v) => t.dx + t.px + t.sx * (v - t.px);
      const Y = (v) => t.dy + t.py + t.sy * (v - t.py);
      for (const r of layer.rects) {
        const fill = hex(r.fill);
        if (!fill || (r.o ?? 1) < 0.5) continue;
        const [xa, xb] = [X(r.x), X(r.x + r.w)].sort((a, b) => a - b);
        const bottom = layer.clipFloor ? Math.min(Y(r.y + r.h), FLOOR_Y) : Y(r.y + r.h);
        for (let y = Math.round(Y(r.y) * FINE); y < Math.round(bottom * FINE); y++) {
          for (let x = Math.round(xa * FINE); x < Math.round(xb * FINE); x++) out.set(`${x},${y}`, fill);
        }
      }
    }
    return per === FINE ? out : whole(out);
  }

  // Half cells as whole ones: the colour most of the four have, nothing where fewer than two are filled.
  function whole(half) {
    const at = new Map();
    for (const [key, fill] of half) {
      const cell = key.split(',').map((n) => Math.floor(Number(n) / FINE)).join();
      if (!at.has(cell)) at.set(cell, []);
      at.get(cell).push(fill);
    }
    const share = (fills, fill) => fills.filter((f) => f === fill).length;
    return new Map([...at].filter(([, fills]) => fills.length >= FINE)
      .map(([cell, fills]) => [cell, fills.reduce((best, fill) => (share(fills, fill) > share(fills, best) ? fill : best))]));
  }

  // How far two colours are to the eye: green weighs most, blue least ("redmean").
  function apart(a, b) {
    const [p, q] = [a, b].map((c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
    const [r, g, bl] = p.map((v, i) => v - q[i]);
    const mean = (p[0] + q[0]) / 2;
    return (2 + mean / 256) * r * r + 4 * g * g + (2 + (255 - mean) / 256) * bl * bl;
  }

  /** Each colour used (with how many cells have it) and the one it is drawn with: itself while there are
   *  letters for all; past that the two closest become one, the more used of them, until they fit. */
  function fitted(used) {
    const as = new Map([...used.keys()].map((c) => [c, c]));
    const left = [...used].map(([c, n]) => ({ c, n }));
    while (left.length > LETTERS.length) {
      let pair = [0, 1];
      let least = Infinity;
      for (let i = 0; i < left.length; i++) {
        for (let j = i + 1; j < left.length; j++) {
          const d = apart(left[i].c, left[j].c);
          if (d < least) [least, pair] = [d, [i, j]];
        }
      }
      const [keep, drop] = left[pair[0]].n >= left[pair[1]].n ? pair : [pair[1], pair[0]];
      for (const [c, to] of as) if (to === left[drop].c) as.set(c, left[keep].c);
      left[keep].n += left[drop].n;
      left.splice(drop, 1);
    }
    return as;
  }

  /**
   * Frames' cells as one grid: their common box (or the sides given, cutting what falls outside),
   * the colours in order (up to 16, see fitted), and each frame as rows of letters, '.' where nothing is.
   * @param {Map<string, string>[]} maps
   * @param {{ max?: number, x0?: number, x1?: number, y0?: number, y1?: number }} [opts] max cells on a side
   * @returns {{ palette: string[], frames: string[][] } | null} null when it does not fit
   */
  function grid(maps, opts = {}) {
    const max = opts.max || 24;
    const xy = maps.flatMap((m) => [...m.keys()].map((k) => k.split(',').map(Number)));
    if (!xy.length) return null;
    const x0 = opts.x0 ?? Math.min(...xy.map((p) => p[0]));
    const x1 = opts.x1 ?? Math.max(...xy.map((p) => p[0]));
    const y1 = opts.y1 ?? Math.max(...xy.map((p) => p[1]));
    const y0 = opts.y0 ?? Math.min(...xy.filter((p) => p[0] >= x0 && p[0] <= x1).map((p) => p[1]), y1);
    if (x1 - x0 >= max || y1 - y0 >= max) return null;
    const size = [x1 - x0 + 1, y1 - y0 + 1];
    const used = new Map();
    const drawn = maps.map((m) => Array.from({ length: size[1] }, (_, j) => Array.from({ length: size[0] }, (__, i) => {
      const c = m.get(`${x0 + i},${y0 + j}`);
      if (c) used.set(c, (used.get(c) || 0) + 1);
      return c;
    })));
    const as = fitted(used);
    const palette = [...new Set(as.values())];
    const letter = new Map([...as].map(([c, to]) => [c, LETTERS[palette.indexOf(to)]]));
    return { palette, frames: drawn.map((rows) => rows.map((row) => row.map((c) => (c ? letter.get(c) : '.')).join(''))) };
  }

  return { LETTERS, FINE, FLOOR_Y, hex, cells, grid };
});
