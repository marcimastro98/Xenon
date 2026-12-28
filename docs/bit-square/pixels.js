// docs/bit-square/pixels.js: the tools the square's landscape is drawn with, in the pixels of Bit's own
// drawings: rectangles, discs, mixed and dithered colours, and a piece of landscape drawn once by day
// and once by night. Needs sprites.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { make } = S.sprites;

  const R = (g, x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const rng = (s) => () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const hex = (c) => {
    const n = parseInt(c.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  };
  const mix = (a, b, t) => {
    const p = hex(a),
      q = hex(b);
    return (
      '#' +
      p
        .map((v, i) =>
          Math.round(v + (q[i] - v) * t)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    );
  };
  const disc = (g, cx, cy, r, c, ry = r) => {
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.8))));
      R(g, cx - w, cy + y, w * 2 + 1, 1, c);
    }
  };

  /** A soft light: three rounds, one inside the other. */
  const glow = (g, x, y, r, c, a) => {
    g.globalAlpha = a;
    for (const k of [1, 0.62, 0.3]) disc(g, Math.round(x), Math.round(y), Math.round(r * k), c);
    g.globalAlpha = 1;
  };

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const dither = (x, y, f) => f * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5;
  const at3 = (a, b, c, t) => (t < 0.5 ? mix(a, b, t * 2) : mix(b, c, t * 2 - 1)); // day, dusk, night

  // ── the signs: a picture says the same in every language ──
  const SIGNS = {
    music: ['..aaaaaaa', '..aaaaaaa', '..a.....a', '..a.....a', '..a.....a', 'aaa...aaa', 'aaa...aaa'],
    cocoa: ['..b..b...', '...b..b..', 'aaaaaaa..', 'aaaaaaaaa', 'aaaaaaa.a', 'aaaaaaaaa', '.aaaaa...'],
    train: ['.a....aaa', '.a....a.a', 'aaaaa.a.a', 'aaaaaaaaa', 'aaaaaaaaa', '.bb...bb.', '.bb...bb.'],
  };
  const SIGN_INK = { a: '#fff3e2', b: '#ffd75e' };
  function sign(g, cx, y, id) {
    const rows = SIGNS[id];
    const w = rows[0].length + 8;
    const x0 = Math.round(cx - w / 2);
    R(g, x0 + 1, y, w - 2, 13, '#2a1430');
    R(g, x0, y + 1, w, 11, '#2a1430');
    R(g, x0 + 1, y + 1, w - 2, 1, '#5d3a63');
    rows.forEach((row, j) => [...row].forEach((ink, i) => SIGN_INK[ink] && R(g, x0 + 4 + i, y + 3 + j, 1, 1, SIGN_INK[ink])));
    return [x0, w];
  }
  const snowOn = (g, x, y, w) => {
    R(g, x, y - 1, w, 1, '#ffffff');
    if (w > 10) R(g, x + 2, y - 2, w - 5, 1, '#ffffff');
  };

  // ── a piece: drawn by day; by night the same picture, darkened, with its lights on ──
  function piece({ x, y, w, h, draw, lights, depth = 0 }) {
    const paint = (fn, c = make(w, h)) => {
      const g = c.getContext('2d');
      g.translate(-x, -y);
      fn(g);
      g.setTransform(1, 0, 0, 1, 0, 0);
      return c;
    };
    const day = paint(draw),
      night = make(w, h),
      g = night.getContext('2d');
    g.drawImage(day, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(14,20,72,.56)';
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    if (lights) paint(lights, night);
    return { x, y, depth, day, night };
  }

  S.pixels = Object.freeze({ R, rng, hex, mix, disc, glow, dither, at3, sign, snowOn, piece });
})();
