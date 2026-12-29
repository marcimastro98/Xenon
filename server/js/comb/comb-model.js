'use strict';

// Where the hexagons of a honeycomb page go: regular ones, point up, as large as the room allows.
// Pure: a number of tiles and a box in, places in pixels out. Neighbouring rows sit half a hexagon
// apart, so every side meets another one.
(() => {
  const TALL = 2 / Math.sqrt(3);   // height of a regular hexagon that stands on its point, for a width of 1
  const STEP = 0.75;               // each row starts three quarters of a hexagon under the last
  // For a width of 1: how tall a piece is, and how far under a row the next one starts. A circle sits on the
  // hexagons' own lattice, a diamond slides half its height between two others.
  const PIECES = { hexagons: { tall: TALL, step: STEP * TALL }, circles: { tall: 1, step: STEP * TALL }, diamonds: { tall: 1, step: 0.5 } };
  const SLOPE = Math.sqrt(3) / 2;  // height of a triangle with equal sides, for a side of 1
  const COLUMN_CELL = 150;         // on a page that scrolls, the narrowest hexagon a finger and an eye like

  const ABOUT = 0.9;               // a tenth smaller still reads as the same size

  const sum = (list) => list.reduce((total, n) => total + n, 0);

  // Rows of `most` and `most - 1` in turn; what is too many comes off the last one.
  function alternating(count, most, first) {
    const rows = [];
    for (let left = count, i = 0; left > 0; i += 1) {
      const room = Math.max(1, most - ((i + first) % 2));
      rows.push(Math.min(room, left));
      left -= room;
    }
    return rows;
  }

  // As even as they come, the longer rows in the middle.
  function even(count, rows) {
    const list = Array(rows).fill(Math.floor(count / rows));
    const middleFirst = list.map((_, i) => i).sort((a, b) => Math.abs(a - (rows - 1) / 2) - Math.abs(b - (rows - 1) / 2));
    for (let i = 0; i < count % rows; i += 1) list[middleFirst[i]] += 1;
    return list;
  }

  // Every row on the same lattice, as near the middle as it lets it. Places in hexagon widths.
  function placed(rows) {
    const cells = [];
    const lean = (rows[0] / 2) % 1;
    rows.forEach((n, row) => {
      const shift = (row % 2) / 2 - lean;
      const start = Math.round(-n / 2 - shift) + shift;
      for (let i = 0; i < n; i += 1) cells.push({ x: start + i, row });
    });
    const left = Math.min(...cells.map((c) => c.x));
    return { cells: cells.map((c) => ({ ...c, x: c.x - left })), wide: Math.max(...cells.map((c) => c.x)) - left + 1 };
  }

  const highOf = (rows, { tall, step }) => (rows - 1) * step + tall;

  function choices(count) {
    const lists = [];
    for (let n = 1; n <= count; n += 1) lists.push(even(count, n), alternating(count, n, 0), alternating(count, n, 1));
    return lists.filter((rows) => sum(rows) === count);
  }

  const widthIn = (rows, { width, height, piece }) => Math.min(width / placed(rows).wide, height / highOf(rows.length, piece));

  // One more after the last: at the end of its row. Under it when that would push the others aside
  // and the hexagons stay about as large.
  function joined(rows, box) {
    const [beside, under] = [[...rows.slice(0, -1), rows.at(-1) + 1], [...rows, 1]];
    const pushes = placed(beside).wide > placed(rows).wide;
    return pushes && widthIn(under, box) > ABOUT * widthIn(beside, box) ? under : beside;
  }

  // The rows that give the largest hexagons in a box, and how wide those are.
  function largest(count, box) {
    let best = null;
    for (const rows of choices(count)) {
      const w = widthIn(rows, box);
      if (!best || w > best.w + 0.01) best = { rows, w };
    }
    return best;
  }

  // A page that may scroll does so only when the hexagons that fit in view would be too small.
  function arrange(count, box) {
    const { width, height, scroll } = box;
    const fit = height > 0 ? largest(count, box) : null;
    if (fit && !(scroll && fit.w < COLUMN_CELL)) return { rows: fit.rows, long: false };
    return { rows: alternating(count, Math.max(2, Math.floor(width / COLUMN_CELL)), 0), long: true };
  }

  // Triangles stand point down and point up in turn, each side against another; a row starts the other way
  // round from the one above it, so the rows meet too. In a single column the bases meet: point up, then down.
  function triangles(count, width, height) {
    let best = { side: 0, across: 1, rows: 1 };
    for (let rows = 1; rows <= count; rows += 1) {
      const across = Math.ceil(count / rows);
      const side = Math.min(width * 2 / (across + 1), height / (rows * SLOPE));
      if (side > best.side + 0.01) best = { side, across, rows };
    }
    const { side, across, rows } = best;
    const left = (width - side * (across + 1) / 2) / 2;
    const top = (height - side * SLOPE * rows) / 2;
    const cells = Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / across);
      const column = i % across;
      return { x: left + column * side / 2, y: top + row * side * SLOPE, row, down: (row + column) % 2 === (across > 1 ? 0 : 1) };
    });
    return { cell: { w: side, h: side * SLOPE }, height, cells };
  }

  /**
   * @param {number} count how many tiles
   * @param {{ width: number, height: number, scroll?: boolean, last?: boolean, full?: number, pieces?: string }} room
   *   `scroll`: may stand taller than the box (a phone's column). `last`: the last tile is an extra one that joins
   *   the rows as the others stand in a box `full` tall, so nothing moves when it comes. `pieces`: circles, diamonds or triangles instead of hexagons.
   * @returns {{ cell: { w: number, h: number }, height: number, cells: { x: number, y: number, row: number, down?: boolean }[] }}
   */
  function layout(count, { width, height, scroll, last, full, pieces }) {
    if (!(count > 0) || !(width > 0) || !(scroll || height > 0)) return { cell: { w: 0, h: 0 }, height: 0, cells: [] };
    if (pieces === 'triangles') return triangles(count, width, height);
    const piece = PIECES[pieces] || PIECES.hexagons;
    const joins = last && count > 1;
    let { rows, long } = arrange(joins ? count - 1 : count, { width, height: full || height, scroll, piece });
    if (joins && long) rows = arrange(count, { width, height: 0, scroll, piece }).rows;
    else if (joins) rows = joined(rows, { width, height, piece });
    const at = placed(rows);
    const w = Math.min(width / (long ? Math.max(at.wide, 2) : at.wide), long ? Infinity : height / highOf(rows.length, piece));
    const high = w * highOf(rows.length, piece);
    const left = (width - w * at.wide) / 2;
    const top = long ? 0 : (height - high) / 2;
    return {
      cell: { w, h: w * piece.tall },
      height: long ? high : Math.max(high, height),
      cells: at.cells.map((c) => ({ x: left + c.x * w, y: top + c.row * piece.step * w, row: c.row })),
    };
  }

  const api = { layout, TALL, STEP };
  (typeof window === 'undefined' ? globalThis : window).CombModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
