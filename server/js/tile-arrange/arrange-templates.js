'use strict';

// The ready arrangements for the tiles a page already has, as rectangles: columns of stacked tiles
// on a wide screen, rows of tiles side by side on a tall one. Pure, like arrange-model.js.
(() => {
  const COLS = 24;
  const ROWS = 24;            // halves, thirds and quarters are all whole
  const TALL_ROWS = 48;       // the vertical layout's page (js/grid/dashboard-portrait.js)
  const MAX = 8;
  // The least room a tile gets, in px, before an arrangement is not offered; the tighter one only when
  // a crowded page leaves nothing else to offer.
  const LEAST = [{ w: 280, h: 170 }, { w: 200, h: 116 }];
  const FLATTEST = 6;         // width over height: past it a tile is a strip no widget fills

  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const whole = (total, n) => Array.from({ length: n }, (_, i) => Math.floor((total * (i + 1)) / n) - Math.floor((total * i) / n));

  // `n` tiles over `k` columns, as even as they come; the fuller columns last, or first.
  function counts(n, k, fullFirst) {
    const base = Math.floor(n / k);
    const list = Array.from({ length: k }, (_, i) => base + (i >= k - (n % k) ? 1 : 0));
    return fullFirst ? list.reverse() : list;
  }

  // Columns { size, n } into rectangles, one per tile, in reading order.
  function lay(columns, across, down, tall) {
    const slots = [];
    let at = 0;
    for (const { size, n } of columns) {
      let along = 0;
      for (const part of whole(down, n)) {
        slots.push(tall ? { x: along, y: at, w: part, h: size } : { x: at, y: along, w: size, h: part });
        along += part;
      }
      at += size;
    }
    return slots.length && at === across ? slots : null;
  }

  function shapes(n, across) {
    const out = [];
    const even = (k, fullFirst) => out.push(counts(n, k, fullFirst).map((c, i) => ({ size: whole(across, k)[i], n: c })));
    const big = (size, k, last) => {
      const rest = counts(n - 1, k, false).map((c, i) => ({ size: whole(across - size, k)[i], n: c }));
      out.push(last ? [...rest, { size, n: 1 }] : [{ size, n: 1 }, ...rest]);
    };
    if (n === 1) return [[{ size: across, n: 1 }]];
    for (const k of [n, ...[8, 6, 5, 4, 3, 2].filter((v) => v < n), 1]) {
      even(k, false);
      if (n % k) even(k, true);
    }
    for (const k of [1, 2, 3].filter((v) => v < n)) {
      const size = k === 1 ? (across * 2) / 3 : across / 2;
      big(size, k, false);
      big(size, k, true);
    }
    if (n === 3) out.push([across / 4, across / 2, across / 4].map((size) => ({ size, n: 1 })));
    return out;
  }

  /**
   * The arrangements worth offering for `n` tiles on a page of this size.
   * @param {number} n
   * @param {{ width: number, height: number, tall?: boolean }} page in layout px
   * @returns {{ rows: number, slots: { x: number, y: number, w: number, h: number }[] }[]}
   */
  function arrangements(n, page) {
    if (!(n > 0)) return [];
    return LEAST.map((least) => fitting(n, page, least)).find((list) => list.length) || [];
  }

  function fitting(n, { width, height, tall = false }, least) {
    const rows = tall ? TALL_ROWS : ROWS;
    const seen = new Set();
    const out = [];
    for (const columns of shapes(n, tall ? rows : COLS)) {
      if (sum(columns.map((c) => c.n)) !== n) continue;
      const slots = lay(columns, tall ? rows : COLS, tall ? COLS : rows, tall);
      const key = JSON.stringify(slots);
      if (!slots || seen.has(key)) continue;
      const poor = ({ w, h }) => {
        const px = { w: (w / COLS) * width, h: (h / rows) * height };
        return px.w < least.w || px.h < least.h || px.w > px.h * FLATTEST;
      };
      if (n > 1 && slots.some(poor)) continue;
      seen.add(key);
      out.push({ rows, slots });
    }
    return out.slice(0, MAX);
  }

  /**
   * Which tile takes which slot: the larger slots first, each to the tile that is nearest in place
   * and size, so an arrangement moves as little as it can.
   * @returns {Record<string, { x: number, y: number, w: number, h: number }>}
   */
  function assign(tiles, { rows, slots }, pageRows) {
    const left = [...tiles];
    const share = (r, all) => ({ x: (r.x + r.w / 2) / COLS, y: (r.y + r.h / 2) / all, a: (r.w * r.h) / (COLS * all) });
    const rects = {};
    for (const slot of [...slots].sort((a, b) => b.w * b.h - a.w * a.h || a.x - b.x || a.y - b.y)) {
      const to = share(slot, rows);
      const cost = (t) => {
        const from = share(t, pageRows);
        return Math.hypot(from.x - to.x, (from.y - to.y) / 2) + Math.abs(from.a - to.a);
      };
      const best = left.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      left.splice(left.indexOf(best), 1);
      rects[best.id] = { ...slot };
    }
    return rects;
  }

  const api = { arrangements, assign };
  if (typeof window !== 'undefined') window.ArrangeTemplates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
