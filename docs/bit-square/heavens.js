// docs/bit-square/heavens.js: the sky over the square: hours, sun and moon, clouds, mountains; by night
// the northern lights. It goes by slower than the ground, so it is drawn straight on the screen's canvas, each layer
// where it is to the screen's own pixel: at whole pixels of the drawing it shook against the ground.
// What flies in it is sky-things.js. Needs ground.js and life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const { CALM } = S.life;
  const { R, mix, disc, at3, glow } = S.pixels;
  const { GY } = L;
  const mod = (v, n) => ((v % n) + n) % n;
  const rnd = Math.round;
  const FAR = L.ridge(620, 118, 34, 9, 9, false);
  const NEAR = L.ridge(840, 164, 16, 31, 3, true);
  const clouds = Array.from({ length: 7 }, (_, i) => ({
    img: L.cloud(40 + i * 7),
    x: i * 170 + 30,
    y: 50 + ((i * 37) % 54),
    v: 1.4 + (i % 3) * 0.8,
  }));
  const stars = Array.from({ length: 110 }, () => [Math.random(), Math.random() * 130, Math.random() * 6]);
  // x, y, width and height of each, from the middle of the moon.
  const CRATERS = [
    [-7, -5, 5, 3],
    [2, 3, 7, 4],
    [4, -7, 4, 2],
  ];
  const kept = { night: -1, from: null };
  let g;
  let wide;
  let snap; // the nearest point that falls on a whole pixel of the screen

  const tile = (img, off, y) => {
    for (let x = -snap(mod(off, img.width)); x < wide; x += img.width) g.drawImage(img, x, y);
  };

  // Curtains of light that breathe, on clear nights.
  function lights(t, n, top) {
    const strong = ((n - 0.85) / 0.15) * (0.55 + 0.45 * Math.sin(t * 0.13));
    if (strong <= 0) return;
    for (let x = 0; x < wide; x += 3) {
      const a = Math.sin(x / 47 + t * 0.21) + 0.6 * Math.sin(x / 19 - t * 0.33);
      const y = top + a * 9 + Math.sin(x / 90) * 10;
      const tall = 26 + 13 * Math.sin(x / 13 + t * 0.9) + 8 * Math.sin(x / 5.3 - t * 1.3);
      const c = mix('#5fe6b2', '#b07cf0', rnd((0.5 + 0.5 * Math.sin(x / 120 + t * 0.07)) * 10) / 10);
      g.globalAlpha = 0.2 * strong;
      R(g, x, rnd(y), 3, rnd(tall), c);
      g.globalAlpha = 0.16 * strong;
      R(g, x, rnd(y + tall * 0.55), 3, rnd(tall * 0.4), '#c9ffe9');
    }
    g.globalAlpha = 1;
  }

  // ── what depends on the hour, kept until the hour changes ──
  let skyImg;
  let farImg;
  let nearImg;
  function hours(night, from, onsky) {
    if (night === kept.night && kept.from === from) return;
    Object.assign(kept, { night, from });
    skyImg = L.sky(night, Math.max(1, GY - from));
    farImg = L.tint(FAR, at3('#8fbfe0', '#8a6fa3', '#1d3363', night), at3('#ffffff', '#f3cfd0', '#6d8fbd', night));
    nearImg = L.tint(NEAR, at3('#5fae9c', '#6b5a92', '#15305a', night), at3('#f4fbff', '#e6bfcb', '#54779f', night));
    onsky?.(L.skyAt(night)[0], night);
  }
  function sunAndMoon(w, cy, n) {
    const x = rnd(w * 0.76);
    const top = Math.max(74, cy + 28);
    const sun = rnd(top + n * 150) - cy;
    const moon = rnd(top + (1 - n) * 120) - cy;
    if (n < 0.7) {
      glow(g, x, sun, 26, '#fff3c4', 0.16);
      disc(g, x, sun, 14, at3('#fff6cf', '#ffd394', '#ffd394', n));
    }
    if (n <= 0.6) return;
    glow(g, x, moon, 25, '#cfe0ff', 0.06);
    disc(g, x, moon, 13, '#f3f0dc');
    for (const [dx, dy, a, b] of CRATERS) R(g, x + dx, moon + dy, a, b, '#d8d4bd');
  }
  /** A shooting star, now and then. */
  function shooting(t, n, w, cy) {
    const shot = mod(t, 23) / 0.9;
    if (n <= 0.9 || shot >= 1) return;
    for (let i = 0; i < 16; i++) {
      g.globalAlpha = (1 - i / 16) * (1 - shot);
      R(g, rnd(w * 0.2 + shot * 130 - i * 2), rnd(64 + shot * 42 - i * 0.65) - cy, 2, 1, '#ffffff');
    }
    g.globalAlpha = 1;
  }

  /** All that is behind the ground, on a canvas scaled to the drawing's pixels. fine: `snap`; x: how far the view has gone along the square; cy: its first row;
   *  rest: that row when it follows nobody up, where the sky's colours begin. */
  function paint(to, { t, dt, n, x, cy, rest, w, h, fine, onsky }) {
    g = to;
    snap = fine;
    wide = w;
    const night = rnd(n * 24) / 24;
    const from = Math.max(0, rest);
    hours(night, from, onsky);
    if (cy < from) R(g, 0, 0, w, from - cy, L.skyAt(night)[0]);
    for (let i = 0; i < w; i += 16) g.drawImage(skyImg, i, from - cy);
    if (n > 0.5) {
      for (const [a, y, p] of stars) {
        g.globalAlpha = (n * 2 - 1) * (0.45 + 0.55 * Math.abs(Math.sin(t * 0.7 + p)));
        R(g, rnd(a * w), rnd(y + 40) - cy, 1, 1, '#ffffff');
      }
      g.globalAlpha = 1;
    }
    // On a low view the top of the sky is out of sight: what hangs there comes down, and so do the peaks.
    const lift = Math.max(0, cy - 44);
    lights(t, n, lift ? 14 : 34);
    sunAndMoon(w, cy, n);
    g.globalAlpha = 1 - n * 0.8;
    for (const c of clouds) {
      const y = 50 + lift + (c.y - 50) * (1 - lift / 70);
      g.drawImage(c.img, snap(mod(c.x + t * c.v - x * 0.12, w + 160) - 110), rnd(y) - cy);
    }
    g.globalAlpha = 1;
    if (!CALM) shooting(t, n, w, cy);
    tile(farImg, x * 0.2, rnd(lift * 0.9) - cy);
    if (!CALM) S.skyThings.fireworks(g, { dt, t, n, w, h });
    S.skyThings.balloon(g, { t, n, cy, x, w, snap });
    tile(nearImg, x * 0.46, -cy);
  }
  S.heavens = Object.freeze({ paint });
})();
