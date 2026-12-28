// docs/bit-square/ground.js: the sky's colours, the mountains and the clouds of the square, and its
// ground: snow, hill, path, the paved square, the frozen pond, the cave and the soil.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const { make } = S.sprites;
  const { R, rng, hex, mix, disc, dither, at3, piece } = S.pixels;
  const { W, H, GY, DEPTH, FACE, HILL, PLAZA, POND, CAVE, slope, hill, inside } = L;

  // ── sky ──
  const SKY = {
    day: ['#3aa3e3', '#5cb9ee', '#86cff3', '#b2e3f4', '#d9f2ee', '#f7f3dd'],
    dusk: ['#2b3a78', '#514f93', '#90609a', '#d4758c', '#f49d7c', '#ffd394'],
    night: ['#0a1335', '#0e1c49', '#15305f', '#1e4674', '#2b5d86', '#3b7391'],
  };
  const skyAt = (t) => SKY.day.map((c, i) => at3(c, SKY.dusk[i], SKY.night[i], t));
  function sky(t, h) {
    const c = make(16, h),
      g = c.getContext('2d'),
      cols = skyAt(t);
    for (let y = 0; y < h; y++) {
      const p = (y / (h - 1)) * (cols.length - 1),
        i = Math.min(cols.length - 2, Math.floor(p));
      for (let x = 0; x < 16; x++) R(g, x, y, 1, 1, cols[dither(x, y, p - i) ? i + 1 : i]);
    }
    return c;
  }
  // A ridge that repeats, as a mask in two tones (rock and snow), coloured for the hour by tint().
  function ridge(w, base, amp, seed, snow, trees) {
    const c = make(w, GY + 4),
      g = c.getContext('2d'),
      r = rng(seed),
      k = [0, 1, 2].map(() => r() * 6.28),
      tau = Math.PI * 2;
    const top = (x) =>
      Math.round(
        base -
          amp * (0.5 * Math.sin((x / w) * tau * 2 + k[0]) + 0.3 * Math.sin((x / w) * tau * 5 + k[1]) + 0.14 * Math.sin((x / w) * tau * 13 + k[2])),
      );
    for (let x = 0; x < w; x++) {
      const y = top(x);
      R(g, x, y, 1, c.height - y, '#000000');
      R(g, x, y, 1, snow + ((x * 7) % 5), '#ffffff');
    }
    if (trees)
      for (let x = 8; x < w - 10; x += 9 + Math.floor(r() * 16)) {
        const y = top(x) + 3,
          s = 6 + Math.floor(r() * 7);
        for (let i = 0; i < s; i++) {
          const hw = Math.floor(i * 0.62);
          R(g, x - hw, y - s * 2 + i * 2, hw * 2 + 1, 2, '#000000');
          if (i % 3 === 0) R(g, x - hw, y - s * 2 + i * 2, hw + 1, 1, '#ffffff');
        }
      }
    return c;
  }
  function tint(mask, rock, snow) {
    const c = make(mask.width, mask.height),
      g = c.getContext('2d'),
      a = hex(rock),
      b = hex(snow);
    g.drawImage(mask, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4)
      if (d.data[i + 3]) {
        const p = d.data[i] > 128 ? b : a;
        d.data[i] = p[0];
        d.data[i + 1] = p[1];
        d.data[i + 2] = p[2];
      }
    g.putImageData(d, 0, 0);
    return c;
  }
  function cloud(seed) {
    const r = rng(seed),
      w = 50 + Math.floor(r() * 50),
      c = make(w, 26),
      g = c.getContext('2d');
    R(g, 3, 16, w - 6, 7, '#ffffff');
    R(g, 0, 18, w, 4, '#ffffff');
    for (let i = 0; i < 6; i++) {
      const cw = 12 + Math.floor(r() * 18),
        x = 5 + Math.floor(r() * (w - cw - 10)),
        h = 5 + Math.floor(r() * 10);
      R(g, x, 17 - h, cw, h, '#ffffff');
      R(g, x + 2, 15 - h, cw - 4, 2, '#ffffff');
    }
    R(g, 3, 22, w - 6, 1, '#d3e8f3');
    R(g, 9, 21, w - 26, 1, '#e8f3f8');
    return c;
  }

  // ── the ground: snow, hill, path, the paved square, the frozen pond, soil ──
  const SNOW = ['#d9e7f2', '#e4eff7', '#eef5fa', '#f7fbfe'],
    ROCK = '#8f7ba3',
    ROCK_DARK = '#7b668f',
    SOIL = '#4a2742';
  const pathAt = (x) => 54 + 7 * Math.sin(x / 74) + 3 * Math.sin(x / 31);
  function snowColumn(g, x, r) {
    const top = Math.round(GY - hill(x)),
      fall = (h) => Math.max(0, h(x - 1) - h(x)),
      steep = fall(slope),
      jump = fall(hill);
    for (let d = 0; d < DEPTH + 4; d++) {
      const p = (d / (DEPTH + 4)) * (SNOW.length - 1),
        i = Math.min(SNOW.length - 2, Math.floor(p)),
        y = top + d;
      let c = SNOW[dither(x, y, p - i) ? i + 1 : i];
      const shade = d < 18 ? jump : steep; // the bump shades only its own top
      if (shade > 0.1 && dither(x, y, shade * 0.9)) c = mix(c, '#b9cfe1', 0.55);
      const off = Math.abs(d - pathAt(x));
      if (off < 5 && (off < 4 || r() < 0.5) && r() < Math.min(x - 104, HILL.back + 80 - x) / 46) c = r() < 0.12 ? '#b7c9d8' : '#cbdae6';
      R(g, x, y, 1, 1, d < 2 ? '#ffffff' : c);
    }
    const edge = top + DEPTH + 4,
      k = x > W / 2 ? x - W : x; // the rock goes on across the point where the landscape begins again
    for (let y = edge; y < FACE; y++) {
      const wave = y + 3 * Math.sin(k / 17) + 2 * Math.sin(k / 7 + y / 9),
        layer = Math.floor(wave / 9),
        crack = wave - layer * 9 < 1.2 && Math.sin(k / 11 + layer * 2.1) > -0.35;
      R(g, x, y, 1, 1, crack ? ROCK_DARK : dither(x, y, 0.28 + 0.24 * Math.sin(layer * 1.9)) ? '#83708f' : ROCK);
    }
    if (edge < FACE) {
      const hang = 3 + ((x * 7) % 5) + ((x * 13) % 11 === 0 ? 4 : 0);
      R(g, x, edge - 1, 1, Math.min(hang, FACE - edge + 1), '#ffffff');
      R(g, x, edge - 1 + Math.min(hang, FACE - edge), 1, 1, '#a9c8df');
    }
  }
  function paving(g) {
    const r = rng(12),
      { x: cx, y: cy, rx, ry } = PLAZA;
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++) {
        const e = inside(PLAZA, cx + x, cy + y);
        if (e > 1 || (e > 0.9 && r() < (e - 0.9) * 9)) continue;
        const row = Math.floor((y + ry) / 5),
          joint = (y + ry) % 5 === 0 || (x + rx + (row & 1) * 6) % 12 === 0;
        const tone = ((row * 31 + Math.floor((x + rx + (row & 1) * 6) / 12) * 17) % 7) / 7;
        R(g, cx + x, GY + cy + y, 1, 1, joint ? '#a792b0' : mix('#c6b4cc', '#b7a3bf', tone));
      }
  }
  function pond(g) {
    const { x: cx, y: cy, rx, ry } = POND,
      y0 = GY + cy,
      r = rng(3);
    disc(g, cx, y0 + 1, rx + 3, '#ffffff', ry + 3);
    disc(g, cx, y0 - 1, rx, '#7db9d4', ry);
    disc(g, cx, y0 + 1, rx, '#a6dbee', ry - 1);
    for (let i = 0; i < 26; i++) {
      const x = Math.round(cx + (r() * 2 - 1) * rx * 0.8),
        y = Math.round(y0 + (r() * 2 - 1) * ry * 0.8),
        w = 6 + Math.round(r() * 22);
      if (inside(POND, x + w, y - GY) < 0.86 && inside(POND, x, y - GY) < 0.86) R(g, x, y, w, 1, r() < 0.6 ? '#c9edf7' : '#8fcbe2');
    }
  }
  // By night the snow on its edge darkens with the rest, the soil keeps the colour of the page under it.
  function soil(g, edge = true) {
    const r = rng(77);
    R(g, 0, FACE + (edge ? 0 : 6), W, H - FACE, SOIL);
    if (edge)
      for (let x = 0; x < W; x++) {
        const d = 2 + ((x * 11) % 5 < 2 ? 1 : 0) + ((x * 7) % 13 === 0 ? 2 : 0);
        R(g, x, FACE - 1, 1, d, '#ffffff');
        R(g, x, FACE - 1 + d, 1, 1, '#a9c8df');
      }
    for (let i = 0; i < 270; i++)
      R(g, Math.round(r() * (W - 12)), Math.round(FACE + 6 + r() * 11), 3 + Math.round(r() * 8), 1, r() < 0.5 ? '#3d1f37' : '#5a3150');
  }
  function cave(g) {
    const { x, y, w, h } = CAVE;
    const arch = (grow, c) => {
      for (let i = 0; i < h - 1; i++) {
        const hw = Math.round((w / 2) * Math.sqrt(Math.min(1, (i + 2) / 13))) + grow;
        R(g, x - hw, y - h + i + 2 - grow, hw * 2, 1, c);
      }
    };
    arch(3, '#6c587f');
    arch(0, '#1d1230');
    for (const [dx, len] of [
      [-12, 6],
      [-7, 4],
      [3, 7],
      [9, 4],
      [13, 5],
    ]) {
      R(g, x + dx, y - h + 5, 2, len, '#dff1fa');
      R(g, x + dx, y - h + 5 + len, 1, 2, '#ffffff');
    }
    R(g, x - 19, y - 1, 38, 2, '#ffffff');
  }
  const ground = () =>
    piece({
      x: 0,
      y: 60,
      w: W,
      h: H - 60,
      draw(g) {
        const r = rng(5);
        for (let x = 0; x < W; x++) snowColumn(g, x, r);
        paving(g);
        pond(g);
        soil(g);
        cave(g);
      },
      lights: (g) => soil(g, false),
    });

  Object.assign(L, { sky, skyAt, ridge, tint, cloud, ground });
})();
