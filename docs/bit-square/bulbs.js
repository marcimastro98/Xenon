// docs/bit-square/bulbs.js: the string of lights over the shop. They chase each other, then the power fails: in the
// dark one bulb at a time lights a letter on the wall, until there is a word, and the light bursts back. The cord at
// the end of the string turns them off and on. No bulb goes off and on more than three times a second. With reduced
// motion they are lit and still. Needs pixels.js, life.js and under.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { R, disc, dither } = S.pixels;
  const { CALM } = S.life;
  const CELL = 4; // screen pixels a pixel, as in under.js
  const ROWS = 34; // the height of the canvas, .rm-bulbs in rooms.css
  const WIRE = 7; // the row the wire hangs from
  const LETTERS = 20; // the row the letters are painted on
  const SPAN = 34; // from hook to hook
  const FRAME_MS = 50;
  const CORD = '#7a4a3a';
  const INK = '#2a1430';
  // lit, half lit, off, and what it throws on the wall
  const COLORS = [
    ['#ffd75e', '#d1a544', '#8f6c35', '#ffe99a'],
    ['#ff7d6b', '#cc5c50', '#8a4640', '#ffb3a3'],
    ['#7fd6ff', '#5ba6cc', '#4b7288', '#b9ebff'],
    ['#8fe08a', '#66ad66', '#4d7550', '#c3f2bd'],
  ];
  const WORDS = ['HELLO', 'BITVILLE', 'RUN'];
  const FONT = {
    B: ['aa.', 'a.a', 'aa.', 'a.a', 'aa.'],
    E: ['aaa', 'a..', 'aa.', 'a..', 'aaa'],
    H: ['a.a', 'a.a', 'aaa', 'a.a', 'a.a'],
    I: ['aaa', '.a.', '.a.', '.a.', 'aaa'],
    L: ['a..', 'a..', 'a..', 'a..', 'aaa'],
    N: ['aa.', 'a.a', 'a.a', 'a.a', 'a.a'],
    O: ['aaa', 'a.a', 'a.a', 'a.a', 'aaa'],
    R: ['aa.', 'a.a', 'aa.', 'a.a', 'a.a'],
    T: ['aaa', '.a.', '.a.', '.a.', '.a.'],
    U: ['a.a', 'a.a', 'a.a', 'a.a', 'aaa'],
    V: ['a.a', 'a.a', 'a.a', 'a.a', '.a.'],
  };

  // ── the show: how lit each bulb is at a moment ──
  const PLAY = 6; // seconds of games of light
  const FAIL = 1.8;
  const DARK = 0.7;
  const LETTER = 0.55;
  const HOLD = 2.6;
  const BURST = 1.6;
  const length = (word) => PLAY + FAIL + DARK + word.length * LETTER + HOLD + DARK + BURST;
  /** A number from 0 to 1, always the same for the same two. */
  const chance = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const GAMES = [
    (t, i) => (Math.sin(t * 5 - i * 0.7) > -0.2 ? 1 : 0), // a wave runs along the string
    (t, i) => (Math.floor(t * 3) % 4 === i % 4 ? 1 : 0), // one colour after the other
    (t, i) => (chance(i, Math.floor(t * 4 + chance(i, 1))) > 0.45 ? 1 : 0.5), // they twinkle
  ];
  /** The bulbs that spell the word: near each other, in the middle of the string. */
  function spelling(word, count) {
    const step = count >= word.length * 4 ? 2 : 1;
    const first = Math.max(0, Math.floor((count - (word.length - 1) * step) / 2));
    return [...word].map((_, k) => first + k * step);
  }
  /** At second t of a word's show: the light of each bulb, how dark the wall is, how many letters are out. */
  function moment(t, word, count) {
    const all = (f) => Array.from({ length: count }, (_, i) => f(i));
    if (t < PLAY) return { bulbs: all((i) => GAMES[Math.floor((t / PLAY) * GAMES.length)](t, i)), dusk: 0, letters: 0 };
    t -= PLAY;
    if (t < FAIL) return { bulbs: all((i) => (chance(i, Math.floor(t * 6 + chance(i, 2))) > t / FAIL ? 1 : 0)), dusk: t / FAIL, letters: 0 };
    t -= FAIL + DARK;
    const spelled = spelling(word, count);
    const written = word.length * LETTER;
    if (t < written + HOLD) {
      const letters = t < 0 ? 0 : Math.min(word.length, Math.floor(t / LETTER) + 1);
      const since = t - written; // the whole word: it stays, goes off twice, stays
      const lit = since < 1.1 || (since > 1.4 && since < 1.8) || since > 2.1;
      return { bulbs: all((i) => (lit && spelled.slice(0, letters).includes(i) ? 1 : 0)), dusk: 1, letters: lit ? letters : 0 };
    }
    t -= written + HOLD + DARK;
    if (t < 0) return { bulbs: all(() => 0), dusk: 1, letters: 0 };
    const reach = (t / 0.7) * (count / 2 + 1);
    return { bulbs: all((i) => (Math.abs(i - (count - 1) / 2) < reach ? 1 : 0)), dusk: Math.max(0, 1 - t / 0.7), letters: 0 };
  }

  // ── the string on this screen ──
  const canvas = document.getElementById('sq-bulbs');
  const cord = document.getElementById('sq-cord');
  const g = canvas.getContext('2d');
  let bulbs = []; // {x, y, color}
  let wire = null; // the wire and the cord's hook, drawn once
  let wall = null; // where the wall is: the earth above it is ragged
  let shade = null;
  let hook = 0;
  let on = true;
  let t = PLAY - 1.5; // whoever comes down sees the power fail before long
  let turn = 0;
  let pulled = 0;
  const drop = (x) => Math.round(Math.sin(((x % SPAN) / SPAN) * Math.PI) * 5);
  const layer = (w) => Object.assign(document.createElement('canvas'), { width: w, height: ROWS });

  function hang() {
    const w = Math.ceil(canvas.clientWidth / CELL);
    if (!w) return;
    Object.assign(canvas, { width: w, height: ROWS });
    hook = Math.floor((w - 12) / SPAN) * SPAN;
    bulbs = [];
    wire = layer(w);
    shade = layer(w);
    wall = new Path2D();
    const [line, dark] = [wire.getContext('2d'), shade.getContext('2d')];
    for (let x = 0; x < w; x++) {
      const y = WIRE + drop(x);
      const top = S.under.ceiling(x, ROWS);
      wall.rect(x, top, 1, ROWS - top);
      R(line, x, y, 1, 1, CORD);
      for (let v = top; v < ROWS; v++) if (dither(x, v, (ROWS - v) / 12)) R(dark, x, v, 1, 1, INK);
      if (x % SPAN === 0 || x % 7 !== 3 || Math.abs(x - hook) < 5 || x > w - 3) continue;
      R(line, x - 1, y + 1, 3, 1, CORD);
      bulbs.push({ x, y: y + 2, color: COLORS[(x * 3) % 4] });
    }
    cord.style.left = `${(hook + 0.5) * CELL}px`;
    draw();
  }

  function pool({ x, y, color }, dusk) {
    const rounds = [[7, 0.1 + 0.16 * dusk], [5, 0.12 + 0.24 * dusk], [3, 0.16 + 0.3 * dusk]]; // prettier-ignore
    for (const [r, a] of rounds) {
      g.globalAlpha = a;
      disc(g, x, y + 2, r, color[3]);
    }
    g.globalAlpha = 1;
  }
  function letter({ x, color }, sign) {
    g.globalAlpha = 0.85;
    disc(g, x, LETTERS + 2, 5, color[3]);
    g.globalAlpha = 1;
    FONT[sign].forEach((row, j) => [...row].forEach((k, i) => k === 'a' && R(g, x - 1 + i, LETTERS + j, 1, 1, INK)));
  }
  function draw() {
    if (!wire) return;
    const word = WORDS[turn % WORDS.length];
    const still = { bulbs: bulbs.map(() => (on ? 1 : 0)), dusk: 0, letters: 0 };
    const now = on && !CALM ? moment(t, word, bulbs.length) : still;
    g.clearRect(0, 0, canvas.width, ROWS);
    g.save();
    g.clip(wall);
    g.globalAlpha = 0.62 * now.dusk;
    g.drawImage(shade, 0, 0);
    g.globalAlpha = 1;
    bulbs.forEach((b, i) => now.bulbs[i] === 1 && pool(b, now.dusk));
    spelling(word, bulbs.length)
      .slice(0, now.letters)
      .forEach((at, k) => bulbs[at] && letter(bulbs[at], word[k]));
    g.restore();
    g.drawImage(wire, 0, 0);
    bulbs.forEach(({ x, y, color }, i) => {
      const lit = now.bulbs[i];
      R(g, x - 1, y, 3, 3, color[lit === 1 ? 0 : lit ? 1 : 2]);
      R(g, x - 1, y, lit === 1 ? 2 : 1, 1, lit === 1 ? '#ffffff' : color[lit ? 3 : 1]);
    });
    const low = WIRE + 9 + pulled;
    R(g, hook, WIRE, 1, low - WIRE, INK);
    R(g, hook - 1, low, 3, 4, INK);
    R(g, hook, low + 1, 1, 2, on ? '#ffd75e' : '#8f6c35');
  }

  // ── it runs only while it is on screen and lit ──
  let seen = false;
  let raf = 0;
  let last = 0;
  function tick(ms) {
    raf = 0;
    if (ms - last >= FRAME_MS) {
      t += Math.min(0.2, (ms - last) / 1000);
      last = ms;
      if (t >= length(WORDS[turn % WORDS.length])) [t, turn] = [0, turn + 1];
      draw();
    }
    wake();
  }
  function wake() {
    if (!raf && seen && on && !CALM && !document.hidden) raf = requestAnimationFrame(tick);
  }
  cord.addEventListener('click', () => {
    on = !on;
    cord.setAttribute('aria-pressed', String(on));
    if (on) t = length(WORDS[turn % WORDS.length]) - BURST; // the light bursts back
    pulled = CALM ? 0 : 2;
    draw();
    setTimeout(() => {
      pulled = 0;
      draw();
    }, 140);
    wake();
  });
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  let wide = innerWidth;
  addEventListener('resize', () => {
    if (wide === innerWidth) return; // a phone's bar comes and goes
    wide = innerWidth;
    hang();
  });
  cord.hidden = false;
  hang();
  S.bulbs = Object.freeze({ WORDS, FONT, length, moment, spelling });
})();
