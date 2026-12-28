// docs/bit-square/lively.js: the parts of the landscape that move: the fire, the tree's lights, the
// station's clock, the stage with what is shown on it, the pond's fish and who sleeps in the cave.
// Each one is drawn at every frame over its still picture. Needs props.js and life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const { CALM } = V;
  const { GY } = L;
  const { R, mix, disc, glow } = S.pixels;
  const mod = (v, n) => ((v % n) + n) % n;
  const rnd = Math.round;

  // Small pictures as rectangles: x, y, width, height.
  const NOTE = [[2, 0, 1, 6], [3, 0, 4, 1], [6, 0, 1, 5], [0, 5, 3, 2], [4, 4, 3, 2]]; // prettier-ignore
  const BEAMS = ['#ff8fa3', '#7ad7ff', '#ffd75e', '#b98bea', '#6ee787', '#ffb347'];
  const TREE_COLOURS = ['#ff5a6e', '#ffd75e', '#7ad7ff', '#ff9d5c'];

  // ── the stage ──
  const { STAGE } = L;
  const boards = GY + STAGE.y + 5 - STAGE.high;
  function beams(g, t, night) {
    const strong = V.playing ? 0.2 + night * 0.14 : 0.07 + night * 0.06;
    const quick = V.playing === 'guitar' ? 2.4 : 0.7;
    g.globalAlpha = strong;
    BEAMS.forEach((c, i) => {
      const x = STAGE.x - 52 + i * 21;
      const s = Math.sin((CALM ? 1 : t) * quick + i * 1.3) * 20;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x - 1, GY - 71);
      g.lineTo(x + 3, GY - 71);
      g.lineTo(x + s + 13, boards);
      g.lineTo(x + s - 12, boards);
      g.fill();
    });
    g.globalAlpha = 1;
  }
  function notes(g, t) {
    if (CALM) return;
    for (let i = 0; i < 9; i++) {
      const u = mod(t * 0.4 + i / 9, 1);
      const x = rnd(STAGE.x - 70 + i * 17 + Math.sin(t * 2 + i) * 5);
      const y = rnd(boards - 14 - u * 78);
      g.globalAlpha = 1 - u;
      for (const [a, b, w, h] of NOTE) R(g, x + a, y + b, w, h, ['#ffd75e', '#ff8fa3', '#7ad7ff'][i % 3]);
    }
    g.globalAlpha = 1;
  }
  /** Over everyone: the notes of who plays. */
  function music(g, t) {
    if (V.playing === 'guitar') notes(g, t);
  }

  // ── the rest ──
  function tree(g, t, night) {
    L.star(g);
    L.TREE_LIGHTS.forEach(([x, y], i) => {
      const on = CALM || Math.sin(t * 2.2 + i * 1.7) > -0.3;
      const c = TREE_COLOURS[i % 4];
      R(g, x, y, 3, 3, on ? c : mix(c, '#1f5f45', 0.6));
      if (on && night > 0.5) glow(g, x + 1, y + 1, 5, c, 0.1);
    });
  }
  /** The time where the person is. */
  function clock(g) {
    const now = new Date();
    const { x, y } = L.CLOCK;
    const hand = (turn, long, c) => {
      for (let i = 0; i <= long; i++) R(g, rnd(x + Math.sin(turn) * i), rnd(y - Math.cos(turn) * i), 1, 1, c);
    };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) * (Math.PI / 6), 3, '#b5304b');
    hand(now.getMinutes() * (Math.PI / 30), 5, '#2a1430');
  }
  // Each tongue of the fire: where, how wide, how tall, its colour, when it moves.
  const FLAMES = [
    [-5, 5, 13, '#e8542f', 0],
    [1, 6, 17, '#f0742f', 1.7],
    [-3, 6, 12, '#ffb03a', 3.1],
    [0, 4, 8, '#ffe27a', 4.4],
  ];
  function fire(g, t, night) {
    const { x } = L.FIRE;
    const base = GY + L.FIRE.y - 3;
    if (night > 0.3) {
      g.globalAlpha = 0.09 * night;
      for (const k of [1, 0.75, 0.5]) disc(g, x, base + 2, rnd(84 * k), '#ff9d3c', rnd(27 * k));
      glow(g, x, base - 8, 26, '#ffc65e', 0.07 * night);
    }
    for (const [dx, w, tall, c, p] of FLAMES) {
      const h = tall + Math.sin(t * 9 + p) * 2.4 + Math.sin(t * 15 + p * 2) * 1.6;
      for (let i = 0; i < h; i++) {
        const half = (w * (1 - i / h) * (0.8 + 0.2 * Math.sin(i + t * 8))) / 1.4;
        R(g, rnd(x + dx - half + Math.sin(t * 6 + i / 3 + p) * (i / h) * 2), base - i, Math.max(1, rnd(half * 2)), 1, c);
      }
    }
    if (CALM) return;
    for (let i = 0; i < 7; i++) {
      const u = mod(t * 0.42 + i / 7, 1);
      g.globalAlpha = 1 - u;
      R(g, rnd(x + Math.sin(i * 9 + u * 5) * (4 + u * 9)), rnd(base - 14 - u * 44), 1, 1, i % 2 ? '#ffd75e' : '#ff9d3c');
    }
    g.globalAlpha = 1;
  }
  /** Two eyes in the cave, when somebody sleeps there, and a fish under the ice. */
  function under(g, t) {
    if (V.cave && mod(t, 3.7) >= 0.16) for (const dx of [-6, 3]) R(g, L.CAVE.x + dx, L.CAVE.y - 16, 3, 4, '#ffd75e');
    const turn = t * 0.24;
    const x = rnd(L.POND.x + Math.cos(turn) * 84);
    const y = rnd(GY + L.POND.y + 3 + Math.sin(turn * 2) * 11);
    g.globalAlpha = 0.3;
    disc(g, x, y, 9, '#2d6f92', 3);
    R(g, x + (Math.sin(turn) > 0 ? 8 : -12), y - 3, 4, 7, '#2d6f92');
    g.globalAlpha = 1;
  }
  function smoke(g, t, night, houses) {
    if (CALM) return;
    for (const {
      smoke: [x, y],
    } of houses) {
      for (let i = 0; i < 4; i++) {
        const u = mod(t * 0.22 + i / 4 + x * 0.01, 1);
        g.globalAlpha = 0.5 * (1 - u);
        disc(g, rnd(x + Math.sin(u * 5 + i) * 3 + u * 7), rnd(y - u * 26), 1 + rnd(u * 3), night > 0.5 ? '#8fa0c8' : '#ffffff');
      }
    }
    g.globalAlpha = 1;
  }

  S.lively = Object.freeze({ beams, music, tree, clock, fire, under, smoke });
})();
