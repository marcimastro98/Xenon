// docs/bit-square/sky-things.js: what flies over the square: fireworks when a show ends by night and now
// and then, and by day a Bit that waves from a hot-air balloon. Needs ground.js and life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const P = S.sprites;
  const V = S.life;
  const { between, pick } = V;
  const { R, glow, piece } = S.pixels;
  const mod = (v, n) => ((v % n) + n) % n;
  const rnd = Math.round;

  // ── fireworks ──
  const COLOURS = ['#ff5a6e', '#ffd75e', '#7ad7ff', '#6ee787', '#d59bff', '#ffa35e'];
  const BURNS = 1.7; // seconds
  const rockets = [];
  let next = 14;
  let party = 0;
  function launch(wide, high) {
    const seed = (_, i) => [(i / 30) * 6.283 + between(-0.1, 0.1), i % 3 ? between(26, 34) : between(12, 18)];
    const to = between(18, Math.max(26, high * 0.34));
    rockets.push({ x: between(0.12, 0.88) * wide, y: high, to, c: pick(COLOURS), life: 0, seeds: Array.from({ length: 30 }, seed) });
  }
  const queue = (count, gap) => {
    for (let i = 0; i < count; i++) rockets.push({ wait: i * gap });
  };
  function light(t) {
    if (V.party && V.party !== party) {
      party = V.party;
      queue(7, 0.45);
      next = t + 30;
    }
    if (t <= next) return;
    next = t + between(22, 34);
    queue(3, 0.6);
  }
  function rise(g, r, dt) {
    r.y -= dt * 130;
    g.globalAlpha = 0.9;
    R(g, rnd(r.x), rnd(r.y), 1, 4, '#ffe9b0');
    g.globalAlpha = 0.35;
    R(g, rnd(r.x), rnd(r.y) + 4, 1, 6, '#ffe9b0');
  }
  function open(g, r) {
    const out = 1 - Math.exp(-r.life * 3.2);
    const fall = r.life * r.life * 9;
    const size = r.life < 0.8 ? 2 : 1;
    if (r.life < 0.16) glow(g, r.x, r.to, 30, r.c, 0.18);
    g.globalAlpha = Math.min(1, (BURNS - r.life) * 1.3);
    for (const [a, d] of r.seeds)
      R(g, rnd(r.x + Math.cos(a) * d * out), rnd(r.to + Math.sin(a) * d * out + fall), size, size, d < 20 ? '#fff3c4' : r.c);
  }
  function fireworks(g, { dt, t, n, w, h }) {
    if (n > 0.8) light(t);
    for (const r of [...rockets]) {
      const gone = () => rockets.splice(rockets.indexOf(r), 1);
      if (r.wait != null) {
        r.wait -= dt;
        if (r.wait <= 0) {
          gone();
          launch(w, h);
        }
      } else if (r.y > r.to) rise(g, r, dt);
      else {
        r.life += dt;
        if (r.life > BURNS) gone();
        else open(g, r);
      }
    }
    g.globalAlpha = 1;
  }

  // ── a Bit up there, waving from the basket: small enough that its face clears the roofs ──
  const MIDDLE = 23; // columns of the balloon
  const BASKET = 62; // the row of its edge
  const ROOFS = 120; // the row of the landscape where the houses' roofs begin
  let ship = null;
  let guest = null;
  const hull = () =>
    piece({
      x: 0,
      y: 0,
      w: 46,
      h: 75,
      draw(c) {
        for (let y = 0; y < 40; y++) {
          const v = y < 21 ? Math.sqrt(1 - ((21 - y) / 21) ** 2) : 1 - ((y - 21) / 19) ** 1.7 * 0.62;
          const half = Math.round(22 * v);
          for (let x = -half; x <= half; x++) {
            const odd = Math.floor((x / Math.max(half, 1)) * 3.5 + 3.5) % 2;
            const shade = x > half * 0.72;
            R(c, MIDDLE + x, y + 1, 1, 1, odd ? (shade ? '#c93d4c' : '#ee5a60') : shade ? '#dcc9b4' : '#fff3e2');
          }
        }
        R(c, MIDDLE - 10, 40, 21, 2, '#5d3a63');
        for (const x of [-10, 10]) R(c, MIDDLE + x, 42, 1, BASKET - 42, '#6e4b35');
        R(c, MIDDLE - 13, BASKET, 27, 12, '#b97c46');
        R(c, MIDDLE - 13, BASKET, 27, 2, '#eebd84');
        for (let x = -10; x < 14; x += 5) R(c, MIDDLE + x, BASKET + 3, 1, 9, '#93573a');
      },
    });
  /** Under a low sky the balloon's top is out of the picture, never who is in it. */
  function balloon(g, { t, n, cy, x, w, snap }) {
    if (n > 0.5) return;
    ship ||= hull();
    const at = snap(mod(t * 5 + 300 - x * 0.24, w + 420) - 90);
    const y = Math.min(6 + Math.max(0, -cy), ROOFS - cy - BASKET) + snap(Math.sin(t * 0.5) * 3);
    if (at < -50 || at > w + 4) {
      guest = null;
      return;
    }
    guest ||= pick(S.crowd.bits) || null;
    if (guest) {
      const s = P.sprite(P.dress(guest, guest.worn), 'wave', P.frameAt('wave', (t * 1000) % P.timing('wave').total), false, false);
      g.save();
      g.beginPath();
      g.rect(at, y, 46, BASKET + 2);
      g.clip();
      g.drawImage(s.img, s.x, s.y, P.W, P.H, at + MIDDLE - P.W / 2, y + BASKET - 26, P.W, P.H);
      g.restore();
    }
    g.drawImage(ship.day, at, y);
  }

  S.skyThings = Object.freeze({ fireworks, balloon });
})();
