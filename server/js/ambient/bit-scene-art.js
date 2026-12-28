'use strict';
// What Bit's Ambient scene (bit-scene.js) draws in cells besides Bit and its theatre: the numbers of the
// clock and the things on its shelves, each as an SVG of whole or half cells. window.BitSceneArt.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const ROWS = 7;
  // The numbers, five cells wide and seven high; the colon is one wide.
  const DIGITS = {
    0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
    1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    2: ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
    3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
    4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
    5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
    6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
    7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
    8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
    9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
    ':': ['.', '.', '#', '.', '#', '.', '.'],
  };

  function svg(x, y, w, h, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    s.setAttribute('shape-rendering', 'crispEdges');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', cls);
    return s;
  }

  function path(s, d, fill) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    s.append(p);
  }

  /** A time such as "20:45", in the colour of the words. */
  function time(text) {
    let x = 0;
    let d = '';
    for (const char of String(text)) {
      const rows = DIGITS[char];
      if (!rows) continue;
      rows.forEach((row, y) => { [...row].forEach((c, i) => { if (c === '#') d += `M${x + i} ${y}h1v1h-1z`; }); });
      x += rows[0].length + 1;
    }
    const from = String(text)[0] === '1' ? 1 : 0; // a 1 has nothing in its first column: the clock starts at its stroke
    const w = Math.max(1, x - 1 - from);
    const s = svg(from, 0, w, ROWS, 'abit-digits');
    s.style.setProperty('--w', String(w));
    path(s, d, 'currentColor');
    return s;
  }

  /**
   * One thing off its Bit, framed on its own cells.
   * @param {object} item the wardrobe's item
   */
  function thing(item) {
    const parts = window.Xenon.bitWardrobe.drawingOf(item).filter((p) => p.fill !== 'body'); // the fingers that hold it
    const cells = parts.flatMap((p) => p.cells.map(([x, y, w = 1, h = 1]) => [x, y, x + w, y + h]));
    const edge = (at, pick) => pick(...cells.map((c) => c[at]));
    const [x0, y0, x1, y1] = [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)];
    const s = svg(x0, y0, x1 - x0, y1 - y0, 'abit-thing');
    s.style.setProperty('--w', String(x1 - x0));
    s.style.setProperty('--h', String(y1 - y0));
    for (const p of parts) path(s, p.cells.map(([x, y, w = 1, h = 1]) => `M${x} ${y}h${w}v${h}h${-w}z`).join(''), p.fill);
    return s;
  }

  window.BitSceneArt = Object.freeze({ time, thing });
})();
