// docs/bit-square/painter.js: one frame of the square: sky, train, ground, then everything that stands on
// it from the back to the front with the Bits among it, and the snow. The ground and what is on it are drawn
// small, a pixel each, and blown up in whole pixels; the sky and the snow go at their own speeds. Needs lively.js, heavens.js, train.js and camera.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const P = S.sprites;
  const V = S.life;
  const cam = S.camera;
  const live = S.lively;
  const { CALM } = V;
  const { W, H, GY } = L;
  const { R, disc, glow } = S.pixels;
  const mod = (v, n) => ((v % n) + n) % n;
  const rnd = Math.round;

  const low = P.make(8, 8);
  const g = low.getContext('2d');
  const { houses, things, doors } = L.standing();
  const ground = L.ground();
  const HEART = [[1, 0, 2, 1], [4, 0, 2, 1], [0, 1, 7, 2], [1, 3, 5, 1], [2, 4, 3, 1], [3, 5, 1, 1]]; // prettier-ignore
  const flakes = Array.from({ length: 120 }, () => ({
    x: Math.random() * 2000,
    y: Math.random() * H,
    vx: -4 - Math.random() * 8,
    vy: 9 + Math.random() * 16,
    s: Math.random() < 0.22 ? 2 : 1,
  }));
  let t = 0;
  let night = 0;

  /** The same picture by day and by night, one over the other as the light changes. */
  function both(day, dark, draw) {
    if (night < 1) draw(day);
    if (night > 0) {
      g.globalAlpha *= night;
      draw(dark);
    }
    g.globalAlpha = 1;
  }
  /** The Bit as it is now, its feet at that point. */
  function figure(a, x, feet, lit) {
    const flip = a.dir < 0 && (a.clip === 'walk' || a.clip === 'run');
    const i = P.frameAt(a.clip, a.ct);
    const draw = (dark) => {
      const s = P.sprite(a.look, a.clip, i, flip, dark);
      g.drawImage(s.img, s.x, s.y, P.W, P.H, rnd(x) - P.W / 2, feet - 32, P.W, P.H);
    };
    if (lit) draw(false);
    else both(false, true, draw);
  }
  function paintBit(a) {
    const gy = rnd(V.ground(a));
    const high = rnd(a.alt);
    const stage = a.task === 'stage' && a.alt > 0 && !a.legs.some((l) => l.air);
    g.globalAlpha = 0.2 * a.seen;
    disc(g, rnd(a.x), gy - (stage || a.alt < 0 ? high : 0), rnd(Math.min(13, Math.max(5, 13 - a.alt * 0.12))), '#1d2a52', 2);
    g.globalAlpha = a.seen;
    if (a.box) {
      const x = rnd(a.x) - P.W / 2;
      R(g, x + 5, gy - 5 - high, 27, 5, '#b98a56');
      R(g, x + 5, gy - 5 - high, 27, 1, '#dcb480');
    }
    const fire = night > 0.5 && Math.hypot(a.x - L.FIRE.x, (a.y - L.FIRE.y) * 2) < 74;
    figure(a, a.x, gy - high - (a.box ? 4 : 0), stage || fire || a.clip === 'sleep');
    g.globalAlpha = 1;
  }
  function paintSpark(p) {
    const x = rnd(p.x);
    const y = rnd(p.y);
    g.globalAlpha = p.ball ? 1 : 1 - p.life / p.max;
    if (p.flake) {
      R(g, x - 1, y, 3, 1, p.c);
      R(g, x, y - 1, 1, 3, p.c);
    } else if (p.heart) for (const [a, b, w, h] of HEART) R(g, x - 3 + a, y + b, w, h, p.c);
    else if (p.ball) {
      R(g, x - 2, y - 1, 4, 3, '#8fb4cf');
      R(g, x - 1, y - 2, 3, 4, '#ffffff');
    } else R(g, x, y, p.w || p.s, p.flat ? 1 : p.s, p.c);
  }

  // ── the landscape, once for each time it shows: `from` and `to` are what is in view of it ──
  const inView = (o, from, to) => o.x < to + 2 && o.x + o.day.width > from - 2;
  const still = (o) => both(o.day, o.night, (img) => g.drawImage(img, o.x, o.y));
  function paintGround(from, to) {
    S.train.paint(g, { both, figure, night });
    if (!inView(ground, from, to)) return;
    still(ground);
    live.under(g, t);
  }
  function paintThing(o) {
    still(o);
    if (o.tree) live.tree(g, t, night);
    if (o.stage) live.beams(g, t, night); // behind who plays
    if (o.clock) live.clock(g);
    if (o.fire) live.fire(g, t, night);
  }
  function paintPlace(from, to) {
    const seen = V.crowd.filter((a) => !a.aboard && a.x > from - 22 && a.x < to + 22).sort((a, b) => a.y - b.y);
    let next = 0;
    for (const o of things) {
      while (next < seen.length && seen[next].y < o.depth) paintBit(seen[next++]);
      if (inView(o, from, to)) paintThing(o);
    }
    while (next < seen.length) paintBit(seen[next++]);
    live.music(g, t);
    if (night > 0.3) for (const [x, depth] of L.LAMPS) glow(g, x, GY + depth - 41, 26, '#ffe7a6', 0.055 * night);
    live.smoke(g, t, night, houses);
    for (const p of V.sparks) if (p.x > from - 8 && p.x < to + 8) paintSpark(p);
    g.globalAlpha = 1;
  }
  function paintSnow(to, snap) {
    to.globalAlpha = 0.9 - night * 0.25;
    for (const f of flakes) {
      const x = mod(f.x + t * f.vx - cam.x * (f.s === 2 ? 1.1 : 0.85), low.width + 20) - 10;
      R(to, snap(x), snap(mod(f.y + t * f.vy, L.FACE) - cam.y), f.s, f.s, '#ffffff');
    }
    to.globalAlpha = 1;
  }

  /** One frame on the screen's canvas. now: { t, dt, night, onsky }. */
  function paint(to, now) {
    ({ t, night } = now);
    const cx = Math.floor(cam.x);
    const cy = Math.floor(cam.y);
    const { cell } = cam;
    const snap = (v) => rnd(v * cell) / cell;
    const down = -rnd((cam.y - cy) * cell);
    to.imageSmoothingEnabled = g.imageSmoothingEnabled = false;
    to.setTransform(cell, 0, 0, cell, 0, down);
    S.heavens.paint(to, {
      t,
      dt: now.dt,
      n: night,
      x: cam.x,
      cy,
      rest: Math.floor(cam.rest),
      w: low.width,
      h: GY - cy,
      fine: snap,
      onsky: now.onsky,
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, low.width, low.height);
    const first = Math.floor((cx - 40) / W);
    const last = Math.floor((cx + low.width + 40) / W);
    for (const part of [paintGround, paintPlace]) {
      for (let k = first; k <= last; k++) {
        g.setTransform(1, 0, 0, 1, k * W - cx, -cy);
        part(cx - k * W, cx - k * W + low.width);
      }
    }
    to.setTransform(1, 0, 0, 1, 0, 0);
    to.drawImage(low, -rnd((cam.x - cx) * cell), down, low.width * cell, low.height * cell);
    to.setTransform(cell, 0, 0, cell, 0, 0);
    if (!CALM) paintSnow(to, snap);
    to.setTransform(1, 0, 0, 1, 0, 0);
  }
  function fit() {
    low.width = Math.ceil(cam.vw) + 1;
    low.height = Math.ceil(cam.vh) + 1;
  }

  S.painter = Object.freeze({ paint, fit, doors });
})();
