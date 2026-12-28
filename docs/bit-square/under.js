// docs/bit-square/under.js: the ground under the square, where the page goes down: the earth between one room and
// the next with what is buried in it, the lights along the shop's ceiling, and the three small pictures of how a
// Bit gets out in the square. Needs sprites.js and pixels.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { R, rng, disc } = S.pixels;
  const CELL = 4; // screen pixels a pixel, as large as the landscape's
  const STONE = ['#6d4a66', '#5a3a55', '#7d5a76'];
  const PLANK = 24; // the boards of the shop's wall, as in rooms.css
  const LIGHTS = ['#ffd75e', '#ff7d6b', '#7fd6ff', '#8fe08a'];

  // ── what is buried ──
  const bone = (g, x, y) => {
    R(g, x + 2, y + 1, 8, 2, '#e9dccb');
    for (const [dx, dy] of [[0, 0], [0, 2], [10, 0], [10, 2]]) R(g, x + dx, y + dy, 2, 2, '#e9dccb'); // prettier-ignore
  };
  const chest = (g, x, y) => {
    R(g, x, y, 14, 9, '#5b3018');
    R(g, x + 1, y + 1, 12, 7, '#a8683a');
    R(g, x + 1, y + 4, 12, 1, '#5b3018');
    R(g, x + 6, y + 3, 2, 3, '#ffd75e');
    R(g, x + 3, y - 1, 3, 1, '#ffd75e');
    R(g, x + 9, y - 1, 2, 1, '#ffe99a');
  };
  const gem = (g, x, y) => {
    R(g, x + 1, y, 5, 1, '#c9f1ff');
    R(g, x, y + 1, 7, 2, '#7fd6ff');
    R(g, x + 1, y + 3, 5, 1, '#4fb0e0');
    R(g, x + 2, y + 4, 3, 1, '#4fb0e0');
    R(g, x + 3, y + 5, 1, 1, '#4fb0e0');
  };
  const spiral = (g, x, y) => {
    disc(g, x + 5, y + 5, 5, '#b79a86');
    disc(g, x + 5, y + 5, 3, '#7a5c5a');
    disc(g, x + 5, y + 5, 1, '#b79a86');
  };
  const BURIED = { bone, chest, gem, spiral };

  function earth(g, w, y0, y1, r) {
    for (let i = 0; i < (w * (y1 - y0)) / 210; i++) {
      const x = Math.floor(r() * w);
      const y = y0 + Math.floor(r() * (y1 - y0 - 3));
      const size = 1 + Math.floor(r() * 3);
      disc(g, x, y + 1, size, STONE[Math.floor(r() * 3)], Math.max(1, size - 1));
    }
  }
  /** The lights hung along a ceiling, from hook to hook. */
  function lights(g, w, y) {
    for (let x = 0; x <= w; x++) {
      const drop = Math.round(Math.sin(((x % 34) / 34) * Math.PI) * 5);
      R(g, x, y + drop, 1, 1, '#7a4a3a');
      if (x % 34 && x % 7 === 3) {
        R(g, x - 1, y + drop + 1, 3, 1, '#7a4a3a');
        R(g, x - 1, y + drop + 2, 3, 3, LIGHTS[(x * 3) % 4]);
        R(g, x - 1, y + drop + 2, 1, 1, '#fff3e2');
      }
    }
  }
  /** One strip of earth: data-from is what is above, data-to the wall of the room under it. */
  function strip(canvas, at) {
    const { from, to, soil, things = '' } = canvas.dataset;
    const w = Math.ceil(canvas.clientWidth / CELL);
    const h = Math.ceil(canvas.clientHeight / CELL);
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    const r = rng(977 + at * 131);
    const room = to === soil ? 0 : 14; // how much of the strip is already the room below
    R(g, 0, 0, w, h, soil);
    if (from !== soil) {
      R(g, 0, 0, w, 3, '#6b3a1e'); // the floor of the room above
      R(g, 0, 0, w, 1, '#a8683a');
    }
    earth(g, w, 6, h - room - 3, r);
    const list = things.split(' ').filter((id) => BURIED[id]);
    list.forEach((id, i) =>
      BURIED[id](g, Math.round((w * (i + 0.55 + r() * 0.3)) / (list.length + 0.3)), 10 + Math.floor(r() * Math.max(1, h - room - 28))),
    );
    if (!room) return;
    let edge = h - room;
    for (let x = 0; x < w; x += 2) {
      edge = Math.min(h - room + 3, Math.max(h - room - 2, edge + Math.floor(r() * 3) - 1));
      R(g, x, edge, 2, h - edge, to);
      R(g, x, edge - 1, 2, 1, '#241027');
    }
    if (!('hung' in canvas.dataset)) return;
    for (let x = PLANK - 1; x < w; x += PLANK) R(g, x, h - room + 4, 1, room, '#e8b577'); // the shop's boards
    lights(g, w, h - room + 5);
  }

  // ── the fitting room: curtains, and the mirror with its bulbs ──
  function fitting(canvas) {
    const small = canvas.clientHeight < 200;
    const w = Math.ceil(canvas.clientWidth / (small ? 2 : CELL));
    const h = Math.ceil(canvas.clientHeight / (small ? 2 : CELL));
    if (!w || !h) return;
    Object.assign(canvas, { width: w, height: h });
    const g = canvas.getContext('2d');
    const floor = h - 15;
    R(g, 0, 0, w, h, '#a9cfdc');
    for (let x = 1; x < w; x += 8) R(g, x, 0, 4, h, '#b8dae5');
    R(g, 0, floor, w, 15, '#c98b52');
    R(g, 0, floor, w, 1, '#8a4f2c');
    for (let y = floor + 5; y < h; y += 5) R(g, 0, y, w, 1, '#b0733f');
    const [left, top, wide] = [17, 13, w - 34];
    R(g, left, top, wide, floor - top - 4, '#5b3018');
    R(g, left + 1, top + 1, wide - 2, floor - top - 6, '#ffd75e');
    R(g, left + 5, top + 5, wide - 10, floor - top - 14, '#5b3018');
    R(g, left + 6, top + 6, wide - 12, floor - top - 16, '#e4f3f7');
    for (let i = 0; i < 12; i++) R(g, left + 9 + i, top + 21 - i, 2, 1, '#ffffff');
    for (let i = 0; i < 7; i++) R(g, left + 15 + i, top + 22 - i, 1, 1, '#ffffff');
    for (let y = top + 2; y < floor - 8; y += 8) for (const x of [left + 2, left + wide - 4]) R(g, x, y, 2, 2, '#fffbe6'); // prettier-ignore
    for (let x = left + 10; x < left + wide - 8; x += 8) R(g, x, top + 2, 2, 2, '#fffbe6');
    disc(g, Math.floor(w / 2), h - 6, Math.floor(w * 0.36), '#7d1d33', 5);
    disc(g, Math.floor(w / 2), h - 7, Math.floor(w * 0.34), '#d0455d', 4);
    for (let i = 0; i < 12; i++) {
      const c = ['#9c2740', '#b8324c', '#d0455d', '#b8324c'][i % 4];
      R(g, i, 0, 1, h - 5 - (i % 3), c);
      R(g, w - 1 - i, 0, 1, h - 5 - (i % 3), c);
    }
    for (let x = 0; x < w; x++) R(g, x, 0, 1, 6 + Math.round(Math.abs(Math.sin((x / 12) * Math.PI)) * 3), x % 4 ? '#b8324c' : '#9c2740');
    R(g, 0, 0, w, 2, '#ffd75e');
  }

  // ── the three pictures: a touch, its room, out in the snow ──
  const PIC = { w: 72, h: 44 };
  let who = null; // the Bit of the fitting room: the pictures are of it, dressed as it is
  function bit(g, x, y, clip) {
    const s = S.sprites.sprite(who, clip, 2, false, false);
    g.drawImage(s.img, s.x, s.y, S.sprites.W, S.sprites.H, x, y - S.sprites.H + 2, S.sprites.W, S.sprites.H);
  }
  const HAND = [
    '..aa......',
    '..aa......',
    '..aa......',
    '..aaaaa...',
    '..aaaaaaa.',
    'aaaaaaaaaa',
    'aaaaaaaaaa',
    '.aaaaaaaaa',
    '..aaaaaaa.',
    '...aaaaaa.',
  ];
  const GEAR = ['...aaa...', '.a.aaa.a.', '.aaaaaaa.', 'aaa...aaa', 'aaa...aaa', 'aaa...aaa', '.aaaaaaa.', '.a.aaa.a.', '...aaa...'];
  const stamp = (g, rows, x, y, c) => rows.forEach((row, j) => [...row].forEach((k, i) => k === 'a' && R(g, x + i, y + j, 1, 1, c)));
  const PICTURES = {
    touch(g) {
      R(g, 0, 0, PIC.w, PIC.h, '#22303a');
      R(g, 0, 37, PIC.w, 7, '#31434f');
      bit(g, 4, 39, 'giggle');
      stamp(g, HAND, 41, 27, '#2a1430');
      stamp(g, HAND, 40, 26, '#fff3e2');
    },
    room(g) {
      R(g, 0, 0, PIC.w, PIC.h, '#f2c48a');
      R(g, 0, 37, PIC.w, 7, '#a8683a');
      R(g, 0, 37, PIC.w, 1, '#5b3018');
      R(g, 54, 5, 13, 13, '#2a1430');
      stamp(g, GEAR, 56, 7, '#ffd75e');
      bit(g, 4, 39, 'idle');
    },
    out(g) {
      R(g, 0, 0, PIC.w, PIC.h, '#5cbcf0');
      R(g, 0, 28, PIC.w, 16, '#f6fbff');
      for (const x of [3, 50, 68]) for (let i = 0; i < 11; i++) R(g, x - (i >> 1), 17 + i, (i >> 1) * 2 + 1, 1, '#2f8f66');
      disc(g, 25, 38, 27, '#a98fb5', 4); // the square's stones: white shoes would be lost on the snow
      disc(g, 25, 38, 25, '#bda6c7', 3);
      R(g, 53, 5, 16, 9, '#2a1430');
      R(g, 54, 6, 14, 7, '#46b86a');
      R(g, 61, 7, 6, 5, '#fff3e2');
      for (const [x, y] of [[3, 6], [47, 4], [50, 12], [62, 22]]) R(g, x, y, 1, 1, '#ffffff'); // prettier-ignore
      bit(g, 4, 39, 'cheer');
    },
  };
  function portray(genes, worn) {
    who = { key: `under:${JSON.stringify(genes)}:${worn}`, drawn: S.sprites.look(genes, worn) };
    for (const c of document.querySelectorAll('[data-picture]')) {
      Object.assign(c, { width: PIC.w, height: PIC.h });
      PICTURES[c.dataset.picture]?.(c.getContext('2d'));
    }
  }

  const strips = [...document.querySelectorAll('.rm-earth')];
  let wide = 0;
  function dig() {
    if (wide === innerWidth) return; // a phone's bar comes and goes: nothing to draw again
    wide = innerWidth;
    strips.forEach(strip);
    fitting(document.getElementById('sq-fit-room'));
  }
  addEventListener('resize', dig);
  dig();
  S.under = Object.freeze({ portray });
})();
