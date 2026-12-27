// Bit kit for Xenon widgets: the Bit engine and XenonBit.mount(host).set(bitStreamData).
// Copy it into your widget package and load it before your own script. See docs/WIDGET_SDK.md, "Your own Bit".

// ---- bit-clips.js
;(function (root, factory) {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitClips = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* Bit, drawn. Every pose and animation of Xenon's guardian as plain data:
   * cells on Bit's 12x12 grid, frames with a duration, nothing that draws.
   * bit.js turns a frame into rectangles; the app, the site, the Maker and the
   * export tool all read the same data, so Bit moves the same everywhere.
   *
   * THE BODY NEVER CHANGES (brand rule). What Bit does shows in its face, in
   * what it holds or wears, in what floats around it and in its color.
   *
   * Coordinates are Bit's grid: the body spans x 2..9, y 0..10 (antenna on
   * top, feet on y 10), the floor is y 11. The stage around it runs x -3..14,
   * y -5..12, so hats, sparks and rain have room. A cell is [x, y, w, h].
   *
   * A frame: { ms, eyes, mouth, brows, cheeks, ex, dx, dy, sx, sy, tint, glitch }
   *   eyes/mouth/brows name a shape below (defaults: open, flat, none);
   *   ex lists extras: 'name' or ['name', dx, dy, opacity];
   *   dx/dy move the body, sx/sy squash it from the feet (sx < 0 mirrors);
   *   tint names a mood color or 'r,g,b'; glitch splits the body in color.
   * A clip: { id, kind: mood|fidget|react, frames, loop, when, weight, rare, wears, takes }:
   *   wears: a thing of the wardrobe Bit puts on for the clip; takes: what it sets down meanwhile,
   *   a place ('hand') or a thing. The things in a clip are drawn in bit-props.js.
   */

  const INK = '#0d1117';

  const MOOD_RGB = Object.freeze({
    idle: '255,215,94',
    listen: '255,215,94',
    think: '180,160,255',
    work: '110,231,135',
    done: '110,231,135',
    happy: '110,231,135',
    worry: '255,166,87',
    angry: '255,90,95',
    sleep: '138,180,248',
    hot: '255,128,96',
    cold: '150,205,255',
    w0: '110,231,135',
    w1: '94,234,212',
    w2: '125,211,252',
    w3: '255,215,94',
  });

  const BODY = [[6, 0], [6, 1], [3, 2, 6], [2, 3, 8, 6], [3, 9, 6], [3, 10, 2], [7, 10, 2]];

  const EYES = Object.freeze({
    open: [[4, 4, 1, 2], [7, 4, 1, 2]],
    blink: [[4, 5], [7, 5]],
    happy: [[3, 5], [4, 4], [5, 5], [6, 5], [7, 4], [8, 5]],
    up: [[5, 4], [8, 4]],
    left: [[3, 4, 1, 2], [6, 4, 1, 2]],
    right: [[5, 4, 1, 2], [8, 4, 1, 2]],
    down: [[4, 6], [7, 6]],
    wide: [[3, 4, 2, 2], [7, 4, 2, 2]],
    wink: [[3, 5], [4, 4], [5, 5], [7, 4, 1, 2]],
    squint: [[3, 5, 2], [7, 5, 2]],
    dizzy: [[3, 4], [5, 4], [4, 5], [3, 6], [5, 6], [7, 4], [9, 4], [8, 5], [7, 6], [9, 6]],
    hearts: { fill: '#ff5a6e', cells: [[3, 4], [5, 4], [3, 5, 3], [4, 6], [7, 4], [9, 4], [7, 5, 3], [8, 6]] },
    shades: [[3, 4, 2, 2], [7, 4, 2, 2], [5, 4, 2, 1]],
    stars: { fill: '#ffe58a', cells: [[4, 4], [3, 5, 3], [4, 6], [7, 4], [6, 5, 3], [7, 6]] },
    none: [],
  });

  const MOUTHS = Object.freeze({
    flat: [[5, 7, 2]],
    smile: [[4, 7], [5, 8, 2], [7, 7]],
    grin: [[3, 7], [4, 8, 4], [8, 7]],
    open: [[5, 7, 2, 2]],
    yawn: [[4, 6, 4, 3]],
    sad: [[4, 8], [5, 7, 2], [7, 8]],
    low: [[5, 8, 2]],
    wavy: [[4, 8], [5, 7], [6, 8], [7, 7]],
    whistle: [[6, 7]],
    none: [],
  });

  const BROWS = Object.freeze({
    up: [[4, 3], [7, 3]],
    angry: [[3, 3, 2], [7, 3, 2]],
    none: [],
  });

  const CHEEKS = { fill: '#ff8fa3', cells: [[2, 6], [9, 6]], opacity: 0.85 };

  // Extras. attach: false = the part stays put while the body moves (rain,
  // stars, a UFO); back: true = drawn behind the body.
  const P = (fill, cells, opts) => Object.freeze({ fill, cells, attach: true, back: false, ...opts });
  const SPARK = '#ffe58a';
  const PARTS = Object.freeze({
    spark: P(SPARK, [[6, -2], [5, -1], [7, -1]]),
    sparkBig: P(SPARK, [[6, -4], [6, -3], [4, -1], [8, -1], [6, -2], [5, -1], [7, -1]]),
    armsOut: P('body', [[0, 6, 2], [10, 6, 2]]),
    armsUp: P('body', [[1, 4], [0, 3], [10, 4], [11, 3]]),
    armL: P('body', [[1, 4], [0, 3]]),
    armR: P('body', [[10, 4], [11, 3]]),
    armLOut: P('body', [[0, 6, 2]]),
    armROut: P('body', [[10, 6, 2]]),
    waveA: P('body', [[10, 5], [11, 4], [12, 3]]),
    waveB: P('body', [[10, 5], [11, 4], [11, 3]]),
    dot1: P('body', [[9, 1]]),
    dot2: P('body', [[10, 0]]),
    dot3: P('body', [[11, -1]]),
    z: P('#8ab4f8', [[0, 0, 3], [1, 1], [0, 2, 3]], { attach: false }),
    zSmall: P('#8ab4f8', [[0, 0, 2], [0, 1, 2]], { attach: false }),
    sweat: P('#4fc3f7', [[10, 4]]),
    tear: P('#7dd3fc', [[4, 6]]),
    waveIn: P('body', [[0, 5, 1, 2], [11, 5, 1, 2]]),
    waveOut: P('body', [[-2, 4, 1, 4], [13, 4, 1, 4]], { opacity: 0.6 }),
    note: P('#b4a0ff', [[0, 2, 2, 2], [1, -1, 1, 3], [2, -1]], { attach: false }),
    heart: P('#ff5a6e', [[0, 0], [2, 0], [0, 1, 3], [1, 2]], { attach: false }),
    star: P('#ffffff', [[1, 0], [0, 1, 3], [1, 2]], { attach: false, line: true }),
    dot: P('#ffffff', [[0, 0]], { attach: false, line: true }),
    exclaim: P('#ffd75e', [[0, 0, 1, 3], [0, 4]], { attach: false, line: true }),
    question: P('#ffd75e', [[0, 0, 2], [2, 1], [1, 2], [1, 4]], { attach: false, line: true }),
    steam: P('#a6b1ad', [[0, 0], [1, -1]], { attach: false, opacity: 0.8 }),
    drop: P('#7dd3fc', [[0, 0, 1, 2]], { attach: false, opacity: 0.85 }),
    shadesGlint: P('#ffffff', [[3, 4], [7, 4]], { opacity: 0.7 }),
    ball: P('#ff5a6e', [[0, 0]], { attach: false }),
    beam: P('#ffe58a', [[3, -3, 6, 15]], { attach: false, back: true, opacity: 0.18 }),
    confetti: P('#ff5a6e', [[0, 0]], { attach: false }),
    confettiB: P('#5eead4', [[0, 0]], { attach: false }),
    confettiC: P('#ffd75e', [[0, 0]], { attach: false }),
    confettiD: P('#b4a0ff', [[0, 0]], { attach: false }),
    puff: P('#f0f3f1', [[0, 0], [2, 0], [1, 1]], { attach: false, opacity: 0.7 }),
    hotSteam: P('#f0f3f1', [[0, 0], [1, -1], [0, -2]], { attach: false, opacity: 0.5 }),
    tongue: P('#ff8fa3', [[6, 8]]),
  });

  // ── frame helpers ──────────────────────────────────────────────
  const F = (ms, props) => Object.freeze({ ms, ...props });
  const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const flat = (a) => a.flat(Infinity);
  const CONF = ['confetti', 'confettiB', 'confettiC', 'confettiD'];
  const W = ['w0', 'w1', 'w2', 'w3'];

  // Confetti falling from fixed starting points; i is the frame index.
  const confettiAt = (i) =>
    [[-2, -4], [1, -5], [4, -3], [9, -5], [12, -4], [14, -2], [-1, -1]].map(([x, y], k) => [
      CONF[k % CONF.length],
      x + ((i + k) % 2),
      y + i * 2,
      i > 3 ? 1 - (i - 3) * 0.25 : 1,
    ]);

  // ── mood loops: what Bit does while in a state ────────────────
  const MOODS = [
    { id: 'idle', frames: [F(1300, {}), F(1100, { sy: 1.05, sx: 0.98 }), F(1300, {}), F(1100, { sy: 1.05, sx: 0.98 }), F(110, { eyes: 'blink' })] },
    {
      id: 'listen',
      frames: [
        F(260, { eyes: 'wide', ex: ['waveIn'] }),
        F(260, { eyes: 'wide', ex: ['waveIn', 'waveOut'] }),
        F(260, { eyes: 'wide', ex: ['waveOut'] }),
        F(260, { eyes: 'wide' }),
      ],
    },
    {
      id: 'think',
      frames: [
        F(340, { eyes: 'up', ex: ['dot1'] }),
        F(340, { eyes: 'up', ex: ['dot1', 'dot2'] }),
        F(420, { eyes: 'up', ex: ['dot1', 'dot2', 'dot3'] }),
        F(380, { eyes: 'left', ex: ['dot1', 'dot2', 'dot3'] }),
        F(300, { eyes: 'up' }),
      ],
    },
    {
      id: 'work',
      frames: times(8, (i) =>
        F(170, {
          mouth: 'smile',
          ex: [i % 2 ? 'armsOut' : 'armsUp', 'spark'],
          dy: i % 2 ? 0 : -1,
          sy: i % 4 === 3 ? 0.92 : 1,
          tint: W[Math.floor(i / 2) % 4],
        }),
      ),
    },
    {
      id: 'talk',
      frames: [
        F(140, { mouth: 'open' }),
        F(110, { mouth: 'smile' }),
        F(170, { mouth: 'open' }),
        F(100, { mouth: 'flat' }),
        F(130, { mouth: 'open' }),
        F(150, { mouth: 'smile' }),
        F(120, { mouth: 'open', dy: -0.5 }),
        F(160, { mouth: 'flat' }),
      ],
    },
    { id: 'happy', frames: [F(700, { mouth: 'smile', tint: 'happy' }), F(700, { mouth: 'smile', tint: 'happy', dy: -0.5 })] },
    {
      id: 'worry',
      frames: [
        F(420, { brows: 'up', mouth: 'low', ex: [['sweat', 0, 0, 1]] }),
        F(420, { brows: 'up', mouth: 'low', ex: [['sweat', 0, 1, 1]] }),
        F(420, { brows: 'up', mouth: 'low', ex: [['sweat', 0, 2, 0.4]] }),
        F(500, { brows: 'up', mouth: 'low', eyes: 'left' }),
      ],
    },
    {
      id: 'sleep', home: true, // asleep in its home, when it has one (bit.js)
      frames: [
        F(700, { eyes: 'blink', mouth: 'low', ex: [['z', 9, -2, 0.35]] }),
        F(700, { eyes: 'blink', mouth: 'low', sy: 1.03, ex: [['z', 9, -3, 1]] }),
        F(700, { eyes: 'blink', mouth: 'low', sy: 1.03, ex: [['z', 10, -4, 0.7], ['zSmall', 8, -1, 0.5]] }),
        F(700, { eyes: 'blink', mouth: 'low', ex: [['zSmall', 8, -2, 1]] }),
      ],
    },
    {
      id: 'drowsy',
      frames: [
        F(900, { eyes: 'blink', mouth: 'low' }),
        F(500, { eyes: 'blink', mouth: 'low', dy: 1 }),
        F(250, { eyes: 'open', mouth: 'low', dy: 0 }),
        F(900, { eyes: 'blink', mouth: 'low', ex: [['zSmall', 9, -2, 0.8]] }),
      ],
    },
    {
      id: 'angry',
      frames: [
        F(200, { brows: 'angry', mouth: 'sad', dx: -0.5 }),
        F(200, { brows: 'angry', mouth: 'sad', dx: 0.5 }),
      ],
    },
  ].map((c) => ({ kind: 'mood', loop: true, tint: c.id in MOOD_RGB ? c.id : 'idle', ...c }));

  // ── idle fidgets: small surprises while Bit waits ─────────────
  const FIDGETS = [
    {
      id: 'lookAround',
      frames: [F(600, { eyes: 'left' }), F(250, {}), F(600, { eyes: 'right' }), F(300, {})],
    },
    { id: 'doubleBlink', frames: [F(90, { eyes: 'blink' }), F(110, {}), F(90, { eyes: 'blink' }), F(400, {})] },
    {
      id: 'yawn',
      frames: [
        F(250, { eyes: 'blink', mouth: 'open', sy: 1.03 }),
        F(800, { eyes: 'blink', mouth: 'yawn', sy: 1.07, ex: ['armsUp'] }),
        F(300, { eyes: 'blink', mouth: 'low' }),
        F(400, {}),
      ],
    },
    {
      id: 'stretch',
      frames: [
        F(200, { ex: ['armsOut'] }),
        F(700, { eyes: 'happy', mouth: 'smile', sy: 1.1, sx: 0.94, ex: ['armsUp'] }),
        F(200, { sy: 0.94, sx: 1.04 }),
        F(300, { mouth: 'smile' }),
      ],
    },
    {
      id: 'hop',
      frames: [
        F(120, { sy: 0.88, sx: 1.06 }),
        F(140, { dy: -2, sy: 1.06, mouth: 'smile' }),
        F(140, { dy: -3, mouth: 'smile', eyes: 'happy' }),
        F(120, { dy: -1 }),
        F(110, { sy: 0.9, sx: 1.05 }),
        F(300, {}),
      ],
    },
    {
      id: 'spin',
      frames: [1, 0.5, 0.12, -0.5, -1, -0.5, 0.12, 0.5, 1].map((sx, i) =>
        F(i === 8 ? 300 : 70, { sx, mouth: i > 2 && i < 7 ? 'smile' : 'flat', dy: i > 1 && i < 7 ? -1 : 0 }),
      ),
    },
    {
      id: 'wave',
      frames: flat([
        times(3, () => [F(200, { mouth: 'smile', ex: ['waveA'] }), F(200, { mouth: 'smile', ex: ['waveB'] })]),
        [F(300, { mouth: 'smile', eyes: 'happy' })],
      ]),
    },
    {
      id: 'antennaSpark',
      frames: [
        F(120, { eyes: 'up', ex: ['spark'] }),
        F(120, { eyes: 'up', ex: ['sparkBig'] }),
        F(120, { eyes: 'up', ex: ['spark'] }),
        F(120, { eyes: 'up', ex: ['sparkBig'] }),
        F(400, { eyes: 'happy', mouth: 'smile' }),
      ],
    },
    {
      id: 'dance',
      frames: flat(
        times(4, (i) => [
          F(180, { dx: -1, mouth: 'smile', eyes: 'happy', ex: ['armL', ['note', 12, -3 - i, 1]] }),
          F(180, { dx: 1, dy: -1, mouth: 'smile', eyes: 'happy', ex: ['armR', ['note', -2, -2 - i, 0.8]] }),
        ]),
      ),
    },
    {
      id: 'sneeze',
      frames: [
        F(300, { eyes: 'squint', mouth: 'open', sy: 1.04 }),
        F(300, { eyes: 'squint', mouth: 'open', sy: 1.08, dy: -0.5 }),
        F(120, { eyes: 'blink', mouth: 'open', sy: 0.85, sx: 1.12, ex: ['sparkBig', ['puff', 9, 6, 1], ['puff', 0, 6, 1]] }),
        F(160, { eyes: 'dizzy', mouth: 'flat', ex: [['puff', 10, 5, 0.6], ['puff', -1, 5, 0.6]] }),
        F(450, { eyes: 'dizzy', mouth: 'wavy', dx: 0.5 }),
        F(300, { mouth: 'smile' }),
      ],
    },
    { id: 'wink', frames: [F(700, { eyes: 'wink', mouth: 'smile', cheeks: true }), F(250, {})] },
    {
      id: 'peek',
      frames: [
        F(160, { dy: 3 }),
        F(160, { dy: 7 }),
        F(500, { dy: 10, noShadow: true }),
        F(400, { dy: 6, eyes: 'left' }),
        F(400, { dy: 6, eyes: 'right' }),
        F(140, { dy: -2, eyes: 'wide', mouth: 'grin' }),
        F(400, { mouth: 'smile' }),
      ],
    },
    {
      id: 'whistle',
      frames: times(6, (i) =>
        F(260, { eyes: 'up', mouth: 'whistle', ex: [['note', 11 + (i % 2), -1 - i, 1 - i * 0.12]] }),
      ),
    },
    {
      id: 'idea',
      frames: [
        F(300, { eyes: 'up' }),
        F(140, { eyes: 'wide', ex: [['bulb', 0, 1, 0.5]] }),
        F(700, { eyes: 'wide', mouth: 'grin', dy: -1, ex: ['bulb'] }),
        F(300, { mouth: 'smile' }),
      ],
    },
    {
      id: 'juggle',
      frames: times(8, (i) => {
        const arc = [[0, 2], [1, -1], [3, -3], [5, -4], [7, -3], [9, -1], [10, 2], [5, -4]];
        const [x, y] = arc[i];
        return F(130, { eyes: 'up', mouth: 'smile', ex: ['armsUp', ['ball', x + 1, y, 1]] });
      }),
    },
    {
      id: 'bow',
      frames: [F(200, { dy: 1, eyes: 'happy', sy: 0.94 }), F(500, { dy: 2, eyes: 'happy', sy: 0.9 }), F(300, { mouth: 'smile' })],
    },
    {
      id: 'cool',
      frames: [
        F(160, { mouth: 'flat', ex: [['shadesGlint', 0, -3, 0]], eyes: 'open' }),
        F(900, { eyes: 'shades', mouth: 'grin', ex: ['shadesGlint'] }),
        F(300, { eyes: 'shades', mouth: 'smile' }),
        F(300, {}),
      ],
    },
    {
      id: 'reading',
      takes: ['hand'],
      frames: flat([
        times(3, () => [F(700, { eyes: 'down', ex: ['openBook'] }), F(200, { eyes: 'blink', ex: ['openBook'] })]),
        [F(400, { eyes: 'happy', ex: ['openBook'] })],
      ]),
    },
  ].map((c) => ({ kind: 'fidget', weight: 3, ...c }));

  // Rare fidgets: a handful of lucky moments.
  const RARE = [
    {
      id: 'ufo',
      frames: flat([
        times(3, (i) => F(180, { eyes: 'up', ex: [['ufo', 0, i - 2, 1], ['ufoLights', 0, i - 2, i % 2]] })),
        times(4, (i) => F(200, { eyes: 'wide', mouth: 'open', dy: -i, ex: ['beam', 'ufo', ['ufoLights', 0, 0, i % 2]] })),
        [F(140, { eyes: 'dizzy', dy: 0, sy: 0.85, sx: 1.08, ex: [['ufo', 0, -3, 0.6]] })],
        [F(500, { eyes: 'dizzy', mouth: 'wavy' })],
      ]),
    },
    {
      id: 'glitch',
      frames: [
        F(80, { glitch: 1 }),
        F(60, { glitch: 2, dx: 1 }),
        F(80, { glitch: 1, eyes: 'none', mouth: 'none' }),
        F(60, { glitch: 2, dx: -1 }),
        F(400, { eyes: 'wide' }),
      ],
    },
    {
      id: 'love',
      frames: times(6, (i) =>
        F(220, { eyes: 'hearts', mouth: 'smile', cheeks: true, dy: i % 2 ? -0.5 : 0, ex: [['heart', 10, -1 - i, 1 - i * 0.15]] }),
      ),
    },
    {
      id: 'moonwalk',
      frames: [
        ...times(5, (i) => F(160, { dx: -i * 0.8, sx: -1, eyes: 'shades', mouth: 'grin', dy: i % 2 ? -0.5 : 0 })),
        ...times(5, (i) => F(160, { dx: -3.2 + i * 0.8, eyes: 'shades', mouth: 'grin', dy: i % 2 ? -0.5 : 0 })),
        F(300, { mouth: 'smile' }),
      ],
    },
  ].map((c) => ({ kind: 'fidget', rare: true, weight: 0.35, ...c }));

  // Fidgets that only fit a moment: the hour, the weather, what the PC does.
  const rainAt = (i) => [[-2, -3], [1, -5], [13, -4], [4, -2], [14, 1], [-1, 2]].map(([x, y], k) => ['drop', x, y + ((i * 3 + k * 2) % 9), 0.85]);
  const snowAt = (i) => [[-2, -3], [1, -5], [12, -4], [4, -2], [12, -3], [-1, 2], [10, -5]].map(([x, y], k) => ['snow', x + ((i + k) % 2), y + ((i * 2 + k * 3) % 12), 0.9]);
  const CONTEXT = [
    {
      id: 'coffee',
      when: { hours: [6, 11] },
      takes: ['hand'],
      frames: [
        F(500, { ex: ['mug', ['steam', 12, 3, 0.8]] }),
        F(500, { ex: ['mug', ['steam', 11, 2, 0.6]] }),
        F(700, { eyes: 'happy', mouth: 'none', ex: [['mug', -4, 2], ['steam', 11, 5, 0.6]] }),
        F(500, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['mug'] }),
      ],
    },
    {
      id: 'stargaze',
      when: { hours: [21, 5] },
      frames: times(6, (i) =>
        F(380, {
          eyes: 'up',
          mouth: i > 3 ? 'smile' : 'flat',
          ex: [['star', -2, -4, i % 2 ? 1 : 0.3], ['dot', 12, -3, i % 3 ? 0.4 : 1], ['star', 11, -1, i % 2 ? 0.3 : 1], ['dot', 1, -4, i % 2 ? 1 : 0.4]],
        }),
      ),
    },
    {
      id: 'umbrella',
      when: { weather: ['rain', 'storm', 'drizzle'] },
      takes: ['hand'],
      frames: times(8, (i) => F(150, { eyes: i % 4 === 3 ? 'up' : 'open', ex: [...rainAt(i), 'umbrella'] })),
    },
    {
      id: 'snow',
      when: { weather: ['snow'] },
      wears: 'scarf',
      frames: times(8, (i) => F(200, { eyes: 'up', mouth: i > 4 ? 'smile' : 'flat', ex: snowAt(i) })),
    },
    {
      id: 'sunny',
      when: { hot: true },
      frames: [
        F(300, { tint: 'hot', mouth: 'open', ex: ['tongue', 'sweat'] }),
        F(300, { tint: 'hot', mouth: 'open', eyes: 'squint', ex: ['tongue', ['sweat', 0, 1, 1]] }),
        F(900, { tint: 'hot', eyes: 'shades', mouth: 'grin', ex: ['shadesGlint'] }),
      ],
    },
    {
      id: 'shiver',
      when: { cold: true },
      wears: 'scarf',
      frames: times(8, (i) => F(90, { tint: 'cold', eyes: 'squint', mouth: 'none', dx: i % 2 ? 0.5 : -0.5 })),
    },
    {
      id: 'headbang',
      when: { music: true },
      wears: 'headset',
      frames: times(8, (i) =>
        F(220, { dy: i % 2, eyes: 'happy', mouth: 'smile', ex: [['note', i % 4 < 2 ? 12 : -3, -2 - (i % 4), 1]] }),
      ),
    },
    {
      id: 'gaming',
      when: { gaming: true },
      takes: ['hand'],
      frames: [
        F(300, { eyes: 'left', ex: ['gamepad'] }),
        F(200, { eyes: 'right', ex: ['gamepad'], dx: 0.5 }),
        F(200, { eyes: 'left', ex: ['gamepad'], dx: -0.5 }),
        F(500, { eyes: 'wide', mouth: 'open', ex: ['gamepad', ['exclaim', 12, -3, 1]] }),
        F(400, { eyes: 'happy', mouth: 'grin', ex: ['gamepad'] }),
      ],
    },
    {
      id: 'overheat',
      when: { cpuHot: true },
      frames: times(6, (i) =>
        F(220, { tint: 'hot', mouth: 'open', eyes: i % 3 ? 'squint' : 'open', ex: ['tongue', ['sweat', 0, i % 3, 1], ['hotSteam', 3 + (i % 2) * 5, -1 - (i % 3), 0.5]] }),
      ),
    },
    {
      id: 'pumpkin',
      when: { season: 'halloween' },
      takes: ['hand', 'prop'],
      frames: [
        F(400, { ex: [['pumpkin', 0.5, 2.5]] }),
        F(140, { dy: -2, eyes: 'wide', mouth: 'open', ex: [['pumpkin', 0.5, 2.5], 'armL'] }),
        F(600, { eyes: 'wide', mouth: 'grin', ex: [['pumpkin', 0.5, 2.5], 'armL'] }),
        F(400, { eyes: 'happy', mouth: 'smile', ex: [['pumpkin', 0.5, 2.5]] }),
      ],
    },
    {
      id: 'santa',
      when: { season: 'christmas' },
      wears: 'santaHat',
      frames: times(8, (i) => F(200, { eyes: i > 5 ? 'happy' : 'open', mouth: 'smile', ex: snowAt(i) })),
    },
    {
      id: 'party',
      when: { season: ['birthday', 'newyear'] },
      wears: 'partyHat',
      frames: times(6, (i) => F(180, { eyes: 'happy', mouth: 'grin', dy: i % 2 ? -1 : 0, ex: ['armsUp', ...confettiAt(i)] })),
    },
  ].map((c) => ({ kind: 'fidget', weight: 6, ...c }));

  // ── reactions: Bit answers something that just happened ───────
  const REACTS = [
    {
      id: 'hello',
      frames: flat([
        [F(120, { sy: 0.9 }), F(140, { dy: -2, ex: ['sparkBig'] })],
        times(2, () => [F(180, { mouth: 'smile', ex: ['waveA', 'spark'] }), F(180, { mouth: 'smile', ex: ['waveB', 'spark'] })]),
        [F(300, { eyes: 'happy', mouth: 'smile' })],
      ]),
    },
    {
      id: 'welcomeBack',
      frames: [
        F(300, { eyes: 'wide', mouth: 'open', ex: [['exclaim', 11, -4, 1]] }),
        F(120, { sy: 0.86, sx: 1.08 }),
        F(160, { dy: -3, eyes: 'happy', mouth: 'grin', ex: ['armsUp'] }),
        F(160, { dy: -2, eyes: 'happy', mouth: 'grin', ex: ['armsUp'] }),
        F(110, { sy: 0.9 }),
        F(600, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['waveA'] }),
      ],
    },
    {
      id: 'celebrate',
      frames: times(7, (i) =>
        F(i === 6 ? 500 : 150, {
          eyes: 'happy',
          mouth: 'grin',
          tint: i === 6 ? 'happy' : W[i % 4],
          dy: [0, -2, -3, -2, 0, -1, 0][i],
          sy: i === 4 ? 0.88 : 1,
          ex: ['armsUp', 'sparkBig', ...confettiAt(i)],
        }),
      ),
    },
    {
      id: 'nod',
      frames: [F(160, { dy: 1, eyes: 'happy', mouth: 'smile' }), F(160, { mouth: 'smile' }), F(160, { dy: 1, eyes: 'happy', mouth: 'smile' }), F(400, { mouth: 'smile' })],
    },
    {
      id: 'oops',
      frames: [
        F(200, { eyes: 'wide', mouth: 'open', tint: 'worry', ex: [['question', 11, -4, 1]] }),
        F(400, { brows: 'up', mouth: 'low', tint: 'worry', ex: ['sweat', ['question', 11, -4, 1]] }),
        F(500, { brows: 'up', mouth: 'wavy', tint: 'worry', ex: ['armsOut', ['sweat', 0, 1, 1]] }),
        F(400, { brows: 'up', mouth: 'low', tint: 'worry' }),
      ],
    },
    {
      id: 'recharge',
      frames: [
        ...times(5, (i) =>
          F(140, {
            eyes: 'up',
            tint: 'sleep',
            ex: [[-3, -5], [14, -5], [-3, 6], [14, 6]].map(([x, y]) => ['spark', (x - 6) * (1 - i / 4), (y + 1) * (1 - i / 4), 1]),
          }),
        ),
        F(120, { eyes: 'stars', tint: 'idle', ex: ['sparkBig'], sy: 0.88 }),
        F(160, { eyes: 'stars', tint: 'idle', dy: -3, mouth: 'grin', ex: ['sparkBig', 'armsUp'] }),
        F(600, { eyes: 'happy', tint: 'idle', mouth: 'smile', cheeks: true, ex: ['spark'] }),
      ],
    },
    {
      id: 'giggle',
      frames: [
        F(90, { sy: 0.85, sx: 1.1, eyes: 'squint', mouth: 'grin' }),
        ...times(5, (i) => F(80, { dx: i % 2 ? 0.5 : -0.5, eyes: 'squint', mouth: 'grin', cheeks: true })),
        F(300, { mouth: 'smile', cheeks: true }),
      ],
    },
    {
      id: 'surprised',
      frames: [F(80, { sy: 1.1, eyes: 'wide', mouth: 'open', ex: [['exclaim', 11, -4, 1]] }), F(500, { eyes: 'wide', mouth: 'open', ex: [['exclaim', 11, -4, 1]] }), F(300, { mouth: 'smile' })],
    },
    {
      id: 'thanks',
      frames: [
        F(200, { dy: 1, sy: 0.92, eyes: 'happy', mouth: 'smile' }),
        F(500, { dy: 2, sy: 0.88, eyes: 'happy', mouth: 'smile', cheeks: true }),
        ...times(4, (i) => F(200, { eyes: 'hearts', mouth: 'smile', cheeks: true, ex: [['heart', 10, -1 - i, 1 - i * 0.2]] })),
      ],
    },
    {
      id: 'goodbye',
      frames: flat([
        times(2, () => [F(200, { mouth: 'smile', ex: ['waveA'] }), F(200, { mouth: 'smile', ex: ['waveB'] })]),
        [F(400, { eyes: 'happy', mouth: 'smile' }), F(500, { eyes: 'blink', mouth: 'low', tint: 'sleep' })],
      ]),
    },
  ].map((c) => ({ kind: 'react', ...c }));

  // Which reaction a tap on Bit plays, in turn.
  const POKES = Object.freeze(['giggle', 'surprised', 'spin', 'hop', 'wink']);

  const CLIPS = Object.freeze([...MOODS, ...FIDGETS, ...RARE, ...CONTEXT, ...REACTS]);

  return { INK, MOOD_RGB, BODY, EYES, MOUTHS, BROWS, CHEEKS, PARTS, CLIPS, POKES };
});

// ---- bit-color.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitColor = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* Colour maths for personal Bits. Palettes are designed in OKLCH because
   * equal steps there look equal to the eye, so 16 hues at one lightness read
   * as one family. Contrast is WCAG's, the same rule the app's themes use. */

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  function toGamma(c) {
    return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }

  function toLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function oklabToLinearRgb(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }

  function inGamut(rgb) {
    return rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
  }

  function hex(rgb) {
    return '#' + rgb.map((c) => Math.round(clamp01(toGamma(c)) * 255).toString(16).padStart(2, '0')).join('');
  }

  /**
   * OKLCH to '#rrggbb'. Out-of-gamut colours keep lightness and hue and lose
   * chroma until they fit, so a vivid blue never turns into a different blue.
   * @param {number} L 0..1  @param {number} C chroma  @param {number} h degrees
   */
  function oklch(L, C, h) {
    const rad = (((h % 360) + 360) % 360) * (Math.PI / 180);
    const at = (c) => oklabToLinearRgb(L, c * Math.cos(rad), c * Math.sin(rad));
    let rgb = at(C);
    if (inGamut(rgb)) return hex(rgb);
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    rgb = at(lo);
    return hex(rgb);
  }

  function parseHex(value) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(value));
    if (!m) throw new Error(`Not a colour: ${value}`);
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /** '#rrggbb' to [L, C, h], for deriving shades of a fixed brand colour. */
  function toOklch(value) {
    const [r, g, b] = parseHex(value).map((c) => toLinear(c / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const h = (Math.atan2(bb, a) * 180) / Math.PI;
    return [L, Math.hypot(a, bb), (h + 360) % 360];
  }

  function luminance(value) {
    const [r, g, b] = parseHex(value).map((c) => toLinear(c / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /** WCAG contrast ratio between two '#rrggbb' colours, 1..21. */
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** '#rrggbb' to 'r,g,b', the form bit.js tints take. */
  function triplet(value) {
    return parseHex(value).join(',');
  }

  return { oklch, toOklch, contrast, luminance, parseHex, triplet };
});

// ---- bit-genes.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitGenes = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* What a personal Bit can be, as plain data. The body shape is never a gene
   * (brand rule, bit-clips.js): every Bit is recognisably Bit, and what makes
   * one unique is its colours, markings, antenna tip, eyes, cheeks and
   * character. Cells use Bit's 12x12 grid like bit-clips.js.
   *
   * Every variant has a tier: c(ommon), u(ncommon) or r(are). A gene first
   * draws a tier with TIER_ODDS, then a variant inside it, so the odds a
   * birth card shows are exact: tier odds / variants in that tier.
   *
   * NEVER reorder or remove an entry: decoded Bits refer to these ids, and a
   * fingerprint registered on the hub must keep meaning the same look. New
   * variants go at the end of their list, with a decoder version bump. */

  const TIER_ODDS = Object.freeze({ c: 0.8, u: 0.17, r: 0.03 });

  // 16 hues x 4 tones = 64 palettes. Hue in OKLCH degrees.
  const HUES = Object.freeze([
    ['rose', 10], ['red', 28], ['coral', 45], ['orange', 62], ['gold', 80], ['lemon', 100], ['lime', 120], ['green', 142],
    ['mint', 162], ['teal', 185], ['cyan', 210], ['sky', 232], ['blue', 255], ['indigo', 275], ['violet', 300], ['magenta', 330],
  ]);

  // Lightness never under 0.66, so the ink face keeps at least 4.5:1 contrast.
  const TONES = Object.freeze([
    { id: 'pastel', L: 0.89, C: 0.085, tier: 'c' },
    { id: 'vivid', L: 0.78, C: 0.19, tier: 'c' },
    { id: 'deep', L: 0.66, C: 0.16, tier: 'u' },
    { id: 'muted', L: 0.74, C: 0.05, tier: 'u' },
  ]);

  // The logo Bit's green (docs/images/bit.svg): 1 Bit in 512 is born classic.
  const CLASSIC = '#6ee787';
  const CLASSIC_ODDS = 1 / 512;
  const SHINY_ODDS = 1 / 4096;

  /* Markings. `role: 'mark'` paints in the Bit's shadow or accent colour and
   * stays off the face (x 3..8, y 3..8) so eyes and mouth always read;
   * `role: 'cream'` is a light patch that may sit under the face, because ink
   * on cream reads even better. bit-look.js clips every cell to the body. */
  const PATTERNS = Object.freeze([
    { id: 'plain', tier: 'c', role: 'none', cells: [] },
    { id: 'cap', tier: 'c', role: 'mark', cells: [[3, 2, 6]] },
    { id: 'socks', tier: 'c', role: 'mark', cells: [[3, 10, 2], [7, 10, 2]] },
    { id: 'boots', tier: 'c', role: 'mark', cells: [[3, 9, 6], [3, 10, 2], [7, 10, 2]] },
    { id: 'sides', tier: 'c', role: 'mark', cells: [[2, 3, 1, 6], [9, 3, 1, 6]] },
    { id: 'ears', tier: 'c', role: 'mark', cells: [[3, 2], [8, 2], [2, 3], [9, 3]] },
    { id: 'antenna', tier: 'c', role: 'mark', cells: [[6, 0, 1, 2]] },
    { id: 'skirt', tier: 'c', role: 'mark', cells: [[2, 7, 1, 2], [9, 7, 1, 2], [3, 9, 6]] },
    { id: 'belt', tier: 'c', role: 'mark', cells: [[3, 9, 6]] },
    { id: 'topknot', tier: 'c', role: 'mark', cells: [[6, 0, 1, 2], [5, 2, 2]] },
    { id: 'dipped', tier: 'c', role: 'mark', cells: [[2, 6, 1, 3], [9, 6, 1, 3], [3, 9, 6], [3, 10, 2], [7, 10, 2]] },
    { id: 'stripes', tier: 'u', role: 'mark', cells: [[2, 3], [9, 3], [2, 5], [9, 5], [2, 7], [9, 7], [3, 9, 6]] },
    { id: 'half', tier: 'u', role: 'mark', cells: [[3, 2, 3], [2, 3, 1, 6], [3, 9, 3], [3, 10, 2]] },
    { id: 'points', tier: 'u', role: 'mark', cells: [[3, 2], [8, 2], [2, 3], [9, 3], [3, 10, 2], [7, 10, 2], [6, 0, 1, 2]] },
    { id: 'hood', tier: 'u', role: 'mark', cells: [[3, 2, 6], [2, 3, 1, 3], [9, 3, 1, 3], [6, 0, 1, 2]] },
    { id: 'spots', tier: 'u', role: 'mark', cells: [[4, 2], [2, 5], [9, 7], [7, 9], [3, 9], [9, 3]] },
    { id: 'diagonal', tier: 'u', role: 'mark', cells: [[3, 2, 2], [2, 3, 1, 2], [7, 9, 2], [9, 7, 1, 2], [7, 10, 2]] },
    { id: 'oneside', tier: 'u', role: 'mark', cells: [[9, 3, 1, 6], [8, 2], [7, 9, 2], [7, 10, 2]] },
    { id: 'muzzle', tier: 'u', role: 'cream', cells: [[4, 6, 4, 3]] },
    { id: 'mask', tier: 'u', role: 'cream', cells: [[3, 3, 6, 3]] },
    { id: 'bib', tier: 'u', role: 'cream', cells: [[4, 8, 4], [3, 9, 6]] },
    { id: 'face', tier: 'r', role: 'cream', cells: [[3, 3, 6, 6]] },
    { id: 'check', tier: 'r', role: 'mark', cells: [[3, 2], [5, 2], [7, 2], [2, 4], [2, 6], [2, 8], [9, 3], [9, 5], [9, 7], [4, 9], [6, 9], [8, 9]] },
    { id: 'frame', tier: 'r', role: 'mark', cells: [[3, 2, 6], [2, 3, 1, 6], [9, 3, 1, 6], [3, 9, 6]] },
  ]);

  const PATTERN_COLORS = Object.freeze([
    { id: 'shadow', tier: 'c' },
    { id: 'accent', tier: 'c' },
  ]);

  /* Antenna tips, on top of the antenna (6,0)-(6,1). `stem` cells take the
   * body colour; `light` cells glow in the mood colour, so the tip is also
   * how a personal Bit shows its mood. Tips stay in rows -1 and -2: Bit jumps
   * up to 3 cells and the stage ends at y -5, and hats need the room. */
  const TIPS = Object.freeze([
    { id: 'bulb', tier: 'c', stem: [], light: [[6, -1]] },
    { id: 'bead', tier: 'c', stem: [[6, -1]], light: [[6, -2]] },
    { id: 'capsule', tier: 'c', stem: [], light: [[6, -2, 1, 2]] },
    { id: 'bar', tier: 'c', stem: [], light: [[5, -1, 3]] },
    { id: 'orb', tier: 'c', stem: [], light: [[5, -2, 3, 2]] },
    { id: 'tee', tier: 'c', stem: [[6, -1]], light: [[5, -2, 3]] },
    { id: 'leaf', tier: 'u', stem: [[6, -1]], light: [[7, -2]] },
    { id: 'sprout', tier: 'u', stem: [[6, -1]], light: [[5, -2], [7, -2]] },
    { id: 'twin', tier: 'u', stem: [[5, -1, 3]], light: [[5, -2], [7, -2]] },
    { id: 'arrow', tier: 'u', stem: [[6, -1]], light: [[5, -1], [7, -1], [6, -2]] },
    { id: 'flag', tier: 'u', stem: [[6, -2, 1, 2]], light: [[7, -2, 2]] },
    { id: 'beam', tier: 'u', stem: [], light: [[4, -1, 5]] },
    { id: 'chunk', tier: 'u', stem: [], light: [[6, -2, 2, 2]] },
    { id: 'cup', tier: 'r', stem: [], light: [[5, -1, 3], [5, -2], [7, -2]] },
    { id: 'hook', tier: 'r', stem: [[6, -1], [7, -1]], light: [[8, -2]] },
    { id: 'dish', tier: 'r', stem: [[6, -1]], light: [[4, -2, 5]] },
  ]);

  // Eye colours: all dark enough to keep 4.5:1 on every palette and on cream.
  const EYES = Object.freeze([
    { id: 'ink', tier: 'c', L: null },
    { id: 'navy', tier: 'c', L: 0.25, C: 0.07, h: 255 },
    { id: 'cocoa', tier: 'c', L: 0.25, C: 0.05, h: 55 },
    { id: 'forest', tier: 'u', L: 0.25, C: 0.06, h: 145 },
    { id: 'plum', tier: 'u', L: 0.25, C: 0.07, h: 320 },
    { id: 'teal', tier: 'u', L: 0.25, C: 0.05, h: 195 },
    { id: 'wine', tier: 'r', L: 0.25, C: 0.08, h: 15 },
    { id: 'violet', tier: 'r', L: 0.25, C: 0.09, h: 290 },
  ]);

  // Cheeks show when a clip blushes; `always` keeps them on, softer.
  const CHEEKS = Object.freeze([
    { id: 'pink', tier: 'c', fill: '#ff8fa3', always: false },
    { id: 'peach', tier: 'c', fill: '#ffb08a', always: false },
    { id: 'lilac', tier: 'u', fill: '#c9a7ff', always: false },
    { id: 'coral', tier: 'u', fill: '#ff7a70', always: false },
    { id: 'rosy', tier: 'u', fill: '#ff8fa3', always: true },
    { id: 'freckles', tier: 'r', fill: 'shadow', always: true, cells: [[2, 5], [9, 5], [2, 7], [9, 7]] },
  ]);

  // Character: rhythm of fidgets and how big reactions are (bit-director.js).
  const TEMPERAMENTS = Object.freeze(['lively', 'calm', 'curious', 'sleepy', 'dramatic', 'shy'].map((id) => ({ id, tier: 'c' })));

  // A favourite fidget, played twice as often (ids from bit-clips.js).
  const QUIRKS = Object.freeze(
    ['hop', 'spin', 'wave', 'antennaSpark', 'dance', 'sneeze', 'wink', 'peek', 'whistle', 'juggle', 'cool', 'reading'].map((id) => ({ id, tier: 'c' })),
  );

  // Chiptune voice: pitch multiplier and oscillator for Bit's sounds.
  const VOICES = Object.freeze(
    [['low', 0.8, 'square'], ['warm', 0.9, 'triangle'], ['mid', 1, 'square'], ['soft', 1, 'triangle'], ['bright', 1.12, 'square'], ['tiny', 1.25, 'triangle'], ['buzzy', 0.95, 'sawtooth'], ['chirpy', 1.35, 'square']].map(
      ([id, pitch, wave]) => ({ id, tier: 'c', pitch, wave }),
    ),
  );

  return { TIER_ODDS, HUES, TONES, CLASSIC, CLASSIC_ODDS, SHINY_ODDS, PATTERNS, PATTERN_COLORS, TIPS, EYES, CHEEKS, TEMPERAMENTS, QUIRKS, VOICES };
});

// ---- bit-genome.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const genes = node ? require('./bit-genes.js') : root.Xenon.bitGenes;
  const color = node ? require('./bit-color.js') : root.Xenon.bitColor;
  const mod = factory(genes, color);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitGenome = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (G, color) => {
  'use strict';

  /* A personal Bit's DNA. The hub issues and signs a 64-bit seed (16 hex
   * characters); this file turns it into genes, always the same way on every
   * PC, in the browser, in a widget and on the hub. Each gene draws from its
   * own stream (seed + gene name), so adding a gene later never changes the
   * genes a Bit already has. Pure: no clock, no Math.random. */

  const VERSION = 1;
  const SEED_RE = /^[0-9a-f]{16}$/;

  // ── deterministic randomness ──────────────────────────────────
  function hash32(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  // mulberry32: a 32-bit generator, exact in every JS engine.
  function stream(seed, label) {
    let a = hash32(`${seed}:${label}`);
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Draw a tier with TIER_ODDS (only tiers the list has), then a variant. */
  function pickTiered(list, rand) {
    const tiers = ['c', 'u', 'r'].filter((t) => list.some((v) => v.tier === t));
    const total = tiers.reduce((s, t) => s + G.TIER_ODDS[t], 0);
    let roll = rand() * total;
    let tier = tiers[tiers.length - 1];
    for (const t of tiers) {
      roll -= G.TIER_ODDS[t];
      if (roll < 0) {
        tier = t;
        break;
      }
    }
    const pool = list.filter((v) => v.tier === tier);
    return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  }

  /** The exact chance of one variant of a gene, from the tier rules above. */
  function odds(list, id) {
    const v = list.find((x) => x.id === id);
    if (!v) return 0;
    const tiers = ['c', 'u', 'r'].filter((t) => list.some((x) => x.tier === t));
    const total = tiers.reduce((s, t) => s + G.TIER_ODDS[t], 0);
    return G.TIER_ODDS[v.tier] / total / list.filter((x) => x.tier === v.tier).length;
  }

  // ── palettes ──────────────────────────────────────────────────
  function paletteFrom(L, C, h) {
    return Object.freeze({
      body: color.oklch(L, C, h),
      shadow: color.oklch(L - 0.14, C * 1.05, h),
      accent: color.oklch(Math.max(0.68, L - 0.04), Math.max(0.1, C), h + 150),
      cream: color.oklch(0.95, 0.025, h),
      // Outline for light backgrounds, where a pale body would fade away.
      line: color.oklch(0.45, Math.min(C, 0.12), h),
    });
  }

  const PALETTES = Object.freeze(
    G.TONES.flatMap((tone) =>
      G.HUES.map(([hue, h]) => Object.freeze({ id: `${hue}-${tone.id}`, tier: tone.tier, ...paletteFrom(tone.L, tone.C, h) })),
    ),
  );
  const CLASSIC = Object.freeze({ id: 'classic', tier: 'r', ...paletteFrom(...color.toOklch(G.CLASSIC)), body: G.CLASSIC });
  const BY_PALETTE = new Map([...PALETTES, CLASSIC].map((p) => [p.id, p]));

  function palette(id) {
    return BY_PALETTE.get(id) || null;
  }

  // ── decoding ──────────────────────────────────────────────────
  function normalizeSeed(seed) {
    const s = String(seed == null ? '' : seed).trim().toLowerCase();
    return SEED_RE.test(s) ? s : null;
  }

  /**
   * Seed to genes. Throws on a malformed seed: a Bit must never be built
   * from data that did not come from the hub or the local fallback.
   * @param {string} seed 16 hex characters
   */
  function decode(seed) {
    const s = normalizeSeed(seed);
    if (!s) throw new Error('Bit seed must be 16 hex characters');
    const pick = (list, label) => pickTiered(list, stream(s, label)).id;
    const classic = stream(s, 'classic')() < G.CLASSIC_ODDS;
    const pattern = G.PATTERNS.find((p) => p.id === pick(G.PATTERNS, 'pattern'));
    const patternColor = pattern.role === 'mark' ? pick(G.PATTERN_COLORS, 'patternColor') : pattern.role;
    return Object.freeze({
      v: VERSION,
      seed: s,
      classic,
      shiny: stream(s, 'shiny')() < G.SHINY_ODDS,
      palette: classic ? 'classic' : pick(PALETTES, 'palette'),
      pattern: pattern.id,
      patternColor,
      tip: pick(G.TIPS, 'tip'),
      eyes: pick(G.EYES, 'eyes'),
      cheeks: pick(G.CHEEKS, 'cheeks'),
      temperament: pick(G.TEMPERAMENTS, 'temperament'),
      quirk: pick(G.QUIRKS, 'quirk'),
      voice: pick(G.VOICES, 'voice'),
    });
  }

  /**
   * What makes a Bit look unique, as one string. The hub keeps it UNIQUE, so
   * no two registered Bits ever look the same. Character, quirk and voice
   * are left out on purpose: two Bits that only behave differently would
   * still look identical in a picture.
   */
  function fingerprint(g) {
    return [g.palette, g.pattern, g.patternColor, g.tip, g.eyes, g.cheeks, g.shiny ? 'shiny' : 'plain'].join('.');
  }

  /** Every distinct fingerprint the genes can produce, for the hub's alarm. */
  function lookCount() {
    const colourings = G.PATTERNS.reduce((s, p) => s + (p.role === 'mark' ? G.PATTERN_COLORS.length : 1), 0);
    return (PALETTES.length + 1) * colourings * G.TIPS.length * G.EYES.length * G.CHEEKS.length * 2;
  }

  const tierOf = (list, id) => list.find((x) => x.id === id)?.tier || 'c';

  /**
   * The chance of each visible trait, rarest first, for the birth card, with its tier: c(ommon),
   * u(ncommon) or r(are). Every variant of a tier has the same odds, so a common one says little.
   * @returns {{gene: string, id: string, tier: string, chance: number, oneIn: number}[]}
   */
  function rarity(g) {
    const paletteChance = g.classic ? G.CLASSIC_ODDS : (1 - G.CLASSIC_ODDS) * odds(PALETTES, g.palette);
    const pattern = G.PATTERNS.find((p) => p.id === g.pattern);
    const traits = [
      { gene: 'palette', id: g.palette, tier: g.classic ? 'r' : tierOf(PALETTES, g.palette), chance: paletteChance },
      { gene: 'pattern', id: g.pattern, tier: tierOf(G.PATTERNS, g.pattern), chance: odds(G.PATTERNS, g.pattern) },
      { gene: 'tip', id: g.tip, tier: tierOf(G.TIPS, g.tip), chance: odds(G.TIPS, g.tip) },
      { gene: 'eyes', id: g.eyes, tier: tierOf(G.EYES, g.eyes), chance: odds(G.EYES, g.eyes) },
      { gene: 'cheeks', id: g.cheeks, tier: tierOf(G.CHEEKS, g.cheeks), chance: odds(G.CHEEKS, g.cheeks) },
    ];
    if (pattern && pattern.role === 'mark') {
      traits.push({ gene: 'patternColor', id: g.patternColor, tier: tierOf(G.PATTERN_COLORS, g.patternColor), chance: odds(G.PATTERN_COLORS, g.patternColor) });
    }
    if (g.shiny) traits.push({ gene: 'shiny', id: 'shiny', tier: 'r', chance: G.SHINY_ODDS });
    return traits.map((t) => ({ ...t, oneIn: Math.round(1 / t.chance) })).sort((a, b) => a.chance - b.chance);
  }

  const lookChance = (g) => rarity(g).reduce((p, t) => p * t.chance, 1);

  /** How many Bits it takes, on average, to see this whole look once: every visible gene's odds together. */
  const lookOneIn = (g) => Math.round(1 / lookChance(g));

  /**
   * Each gene as groups of variants with the same odds: [chance of one variant, share of Bits in the group].
   * @param {{id: string, tier: string}[]} list
   * @param {number} [scale] the share of Bits that draw from this list at all
   * @param {(v: any) => number} [split] how many ways one variant splits again (a marking's colours)
   * @returns {[number, number][]}
   */
  function groupsOf(list, scale = 1, split = () => 1) {
    const out = new Map();
    for (const v of list) {
      const chance = scale * odds(list, v.id) * split(v);
      out.set(chance, (out.get(chance) || 0) + scale * odds(list, v.id));
    }
    return [...out];
  }

  // Every look's odds with the share of Bits that have looks that likely, built once: a few hundred
  // groups, since variants of one tier share their odds.
  let lookGroups = null;
  function allLooks() {
    if (lookGroups) return lookGroups;
    const marks = G.PATTERN_COLORS.length;
    const genes = [
      [[G.CLASSIC_ODDS, G.CLASSIC_ODDS], ...groupsOf(PALETTES, 1 - G.CLASSIC_ODDS)],
      groupsOf(G.PATTERNS, 1, (p) => (p.role === 'mark' ? 1 / marks : 1)),
      groupsOf(G.TIPS),
      groupsOf(G.EYES),
      groupsOf(G.CHEEKS),
      [[G.SHINY_ODDS, G.SHINY_ODDS], [1, 1 - G.SHINY_ODDS]],
    ];
    lookGroups = genes.reduce((acc, groups) => acc.flatMap(([c, s]) => groups.map(([c2, s2]) => [c * c2, s * s2])), [[1, 1]]);
    return lookGroups;
  }

  /**
   * How many Bits in a hundred have a more common look than this one, rounded down: 0 for the
   * most common looks. It moves from Bit to Bit where "1 in N" for one gene does not.
   */
  function rarerThan(g) {
    const mine = lookChance(g) * (1 + 1e-9); // the same odds computed in another order are not "more common"
    const share = allLooks().reduce((s, [chance, part]) => (chance > mine ? s + part : s), 0);
    return Math.min(99, Math.floor(share * 100 + 1e-9));
  }

  return { VERSION, PALETTES, palette, normalizeSeed, decode, fingerprint, lookCount, rarity, lookOneIn, rarerThan, odds, stream };
});

// ---- bit-look.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const deps = node
    ? [require('./bit-clips.js'), require('./bit-genes.js'), require('./bit-genome.js'), require('./bit-color.js')]
    : [root.Xenon.bitClips, root.Xenon.bitGenes, root.Xenon.bitGenome, root.Xenon.bitColor];
  const mod = factory(deps[0], deps[1], deps[2], deps[3]);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitLook = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (clips, G, genome, color) => {
  'use strict';

  /* Genes (bit-genome.js) plus what the Bit wears, turned into a `look`:
   * ready-made coloured cells that bit.js paints around the fixed body.
   * bit.js stays a plain painter; every decision about colour lives here. */

  const { BODY, CHEEKS, INK } = clips;
  const OUTLINE_BELOW = 3; // contrast with the background under which Bit gets an outline
  const FLOOR_ROW = 11; // the floor's row (bit.js FLOOR_Y): a ride whose top row is 9 lifts Bit by 2
  const SHINE = '#ffffff';
  const SPARKLE = '#fff6c8';

  function unitCells(list) {
    const out = [];
    for (const [x, y, w = 1, h = 1] of list) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([x + i, y + j]);
    }
    return out;
  }

  const BODY_SET = new Set(unitCells(BODY).map(([x, y]) => `${x},${y}`));
  const inBody = ([x, y]) => BODY_SET.has(`${x},${y}`);
  // Eyes, brows and mouth live here; only light (cream) markings may sit under them.
  const inFace = ([x, y]) => x >= 3 && x <= 8 && y >= 3 && y <= 8;

  const byId = (list, id) => list.find((v) => v.id === id);

  // The half-cell ring around rectangles, and under them unless they let it show through, where it falls off the
  // body: on a ground that needs Bit's outline (outlineFor) what it wears or holds gets the same one, or a white
  // shoe is lost on a white page.
  function ring(rects, fill) {
    if (!fill || !rects.length) return [];
    const on = new Set();
    for (const r of rects) {
      for (let y = Math.round(r.y * 2); y < Math.round((r.y + r.h) * 2); y++) {
        for (let x = Math.round(r.x * 2); x < Math.round((r.x + r.w) * 2); x++) on.add(`${x},${y}`);
      }
    }
    const around = new Set();
    for (const at of on) {
      const [x, y] = at.split(',').map(Number);
      for (const [i, j] of [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (!inBody([Math.floor(i / 2), Math.floor(j / 2)]) && j < FLOOR_ROW * 2) around.add(`${i},${j}`);
      }
    }
    const { o } = rects[0];
    return [...around].filter((at) => o === 1 || !on.has(at)).map((at) => { const [x, y] = at.split(',').map(Number); return { x: x / 2, y: y / 2, w: 0.5, h: 0.5, fill, o }; });
  }
  const cellRects = (cells, fill, o = 1) => cells.map(([x, y]) => ({ x, y, w: 1, h: 1, fill, o }));

  function markings(pattern, roleColor, pal) {
    if (!pattern || pattern.role === 'none') return [];
    const fill = pattern.role === 'cream' ? pal.cream : pal[roleColor] || pal.shadow;
    const cells = unitCells(pattern.cells).filter((c) => inBody(c) && (pattern.role === 'cream' || !inFace(c)));
    return cellRects(cells, fill);
  }

  function eyeColor(id) {
    const e = byId(G.EYES, id);
    return e && e.L != null ? color.oklch(e.L, e.C, e.h) : INK;
  }

  function cheeks(id, pal) {
    const c = byId(G.CHEEKS, id) || G.CHEEKS[0];
    const fill = c.fill === 'shadow' ? pal.shadow : c.fill;
    const opacity = c.cells ? 1 : c.always ? 0.6 : CHEEKS.opacity;
    return { fill, always: c.always, opacity, cells: c.cells || CHEEKS.cells };
  }

  // A shiny Bit: a gloss on the top-left of the head and a twinkle beside it.
  function shine(shiny) {
    if (!shiny) return [];
    return [...cellRects([[3, 2], [4, 2], [2, 3]], SHINE, 0.75), ...cellRects(unitCells([[10, -2], [9, -1, 3], [10, 0]]), SPARKLE)];
  }

  function resolveFill(fill, pal) {
    if (fill === 'ink') return INK;
    return pal[fill] || fill;
  }

  /* Worn items (bit-wardrobe.js), each split by layer: `back` goes behind
   * the body, `face` over the face (glasses), the rest over the body. Off the
   * body, a home goes behind everything, a ride under the feet (`lift`: the rows
   * Bit stands on it) and a prop on the floor beside it; a move draws nothing on
   * Bit (its cells are the bits that fly, bit-companion/warp.js). Its shoes come
   * first: what hangs at its neck falls over them. `box` (cell edges) lets bit.js set an item down in a clip it would not fit; `raise` is
   * how far a hat lifts the antenna's tip, so it stands on top of it, and `tip`
   * the tip up there, boxed like an item. With an `outline` each has its ring,
   * but the home, which is a ground itself. */
  const OFF_BODY = { home: 'home', ride: 'ride', prop: 'prop' };
  const MAX_LIFT = 2;
  const ANTENNA = { x: 6, top: 0 };
  const onHat = ({ x0, x1, y0 }, raise) => ({ id: `tip ${x0} ${x1} ${y0 - raise}`, slot: 'head', box: { x0, x1, y0: y0 - raise } });
  const shoesFirst = (a, b) => Number(b.slot === 'feet') - Number(a.slot === 'feet');
  function wornItems(items, pal, outline, tip) {
    return (items || []).filter((item) => item.slot !== 'move').sort(shoesFirst).map((item) => {
      const out = { id: item.id, slot: item.slot, behind: [], over: [], face: [], home: [], ride: [], prop: [], lift: 0, raise: 0 };
      const slotLayer = OFF_BODY[item.slot] || (item.slot === 'back' ? 'behind' : item.slot === 'face' ? 'face' : 'over');
      const all = [];
      for (const part of item.fine || item.layers) {
        const fill = resolveFill(part.fill, pal);
        const rects = part.cells.map(([x, y, w = 1, h = 1]) => ({ x, y, w, h, fill, o: part.o == null ? 1 : part.o }));
        all.push(...rects);
        out[(!OFF_BODY[item.slot] && part.layer) || slotLayer].push(...rects);
      }
      for (const layer of ['behind', 'over', 'face', 'ride', 'prop']) if (out[layer].length) out[layer].unshift(...ring(out[layer], outline));
      const top = (rects) => Math.min(...rects.map((r) => r.y));
      out.box = { x0: Math.min(...all.map((r) => r.x)), x1: Math.max(...all.map((r) => r.x + r.w)), y0: top(all) };
      if (item.slot === 'ride') out.lift = Math.min(MAX_LIFT, Math.max(0, FLOOR_ROW - out.box.y0));
      if (item.slot === 'head') out.raise = Math.max(0, ANTENNA.top - top(all.filter((r) => r.x < ANTENNA.x + 1 && r.x + r.w > ANTENNA.x)));
      if (out.raise) out.tip = onHat(tip.box, out.raise);
      return out;
    });
  }

  // The antenna's tip: `stem` with its ring under it, the cells that light up, and its box for bit.js.
  function tipOf(tip, pal, outline) {
    const cells = unitCells([...tip.stem, ...tip.light]);
    const xs = cells.map((c) => c[0]);
    return {
      stem: [...ring(cellRects(cells, pal.body), outline), ...cellRects(unitCells(tip.stem), pal.body)],
      light: unitCells(tip.light),
      box: { x0: Math.min(...xs), x1: Math.max(...xs) + 1, y0: Math.min(...cells.map((c) => c[1])) },
    };
  }

  // On a light ground a dressed Bit always has its outline: what it wears may be white.
  function outlineFor(pal, background, dressed) {
    if (!/^#[0-9a-f]{6}$/i.test(background || '')) return null;
    const light = color.luminance(background) > 0.4;
    if (!(light && dressed) && color.contrast(pal.body, background) >= OUTLINE_BELOW) return null;
    return light ? pal.line : pal.cream;
  }

  /**
   * @param {{ palette: string, pattern: string, patternColor: string, tip: string, eyes: string, cheeks: string, shiny: boolean }} g
   *   genes from bitGenome.decode()
   * @param {{worn?: object[], background?: string}} [opts]
   *   worn: item definitions from bitWardrobe; background: '#rrggbb' behind Bit
   */
  function lookOf(g, opts = {}) {
    const pal = genome.palette(g.palette);
    if (!pal) throw new Error(`Unknown Bit palette: ${g.palette}`);
    const outline = outlineFor(pal, opts.background, !!opts.worn?.length);
    const tip = tipOf(byId(G.TIPS, g.tip) || G.TIPS[0], pal, outline);
    const dress = (items) => wornItems(items, pal, outline, tip);
    const puts = new Map(); // what a clip puts on it, got ready once
    return Object.freeze({
      body: pal.body,
      accent: pal.accent,
      marks: [...markings(byId(G.PATTERNS, g.pattern), g.patternColor, pal), ...shine(g.shiny)],
      tip,
      eyes: eyeColor(g.eyes),
      cheeks: cheeks(g.cheeks, pal),
      worn: dress(opts.worn),
      wear: (item) => puts.get(item) || puts.set(item, dress([item])[0]).get(item),
      ringed: (rects) => [...ring(rects, outline), ...rects],
      outline,
    });
  }

  return { lookOf, ring, unitCells, inBody, inFace };
});

// ---- bit-art-head.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitArtHead = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* What Bit wears on its head, drawn by hand: a letter is a colour (bit-wardrobe.js INKS) and two letters
   * make a cell, so a thing has twice the detail of the body and is known by its outline. `at` is where the
   * first letter sits, in cells. The head's top row is y 2, its antenna x 6; a hat ends by y 3, above the
   * brows, and may cover the antenna: its tip then sits on top of the hat (bit.js). */
  return {
    // Knitted, with a ribbed cuff: the antenna's light is its pompom.
    beanie: { at: [1.5, -1], rows: [
      '......oOOOOo......',
      '....oOOOOOOOOo....',
      '...oOOOOOOOOOOo...',
      '..oEEEEEEEEEEEEo..',
      '..oOOOOOOOOOOOOo..',
      '.oOoOoOoOoOoOoOoO.',
      '.oOoOoOoOoOoOoOoO.',
      '.oOoOoOoOoOoOoOoO.',
    ] },
    // Its peak points to the side.
    cap: { at: [2, -0.5], rows: [
      '......rRRRRr..........',
      '...rRRRRRRRRRRr.......',
      '..rRRRWWWWRRRRRr......',
      '..RRRWWRRWWRRRRR......',
      '.rRRRRWWWWRRRRRRr.....',
      '.rRRRRRRRRRRRRRRRRRRR.',
      '.rrrrrrrrrrrrrRRRRRRRR',
    ] },
    nightcap: { at: [1.5, -1], rows: [
      '......bbBBBBbb........',
      '....bBBBBBBYBBBBb.....',
      '...bBYBBBBBBBBBBBb....',
      '..bBBBBBYBBBBYbbBBb...',
      '..bBBBBBBBBBBBb.bBBb..',
      '.WWWWWWWWWWWWWWW.bWWW.',
      'WWwWWWwWWWwWWWwWWWWWWW',
      '.wwwwwwwwwwwwwww..WWW.',
    ] },
    // A band round its head for who gives it all, its tails flying from the knot.
    headband: { at: [1.5, 1.5], rows: [
      '......................RRR',
      '.RRRRRRRRRRRRRRRRR.rRRRRr',
      '.RRRRRRRRRRRRRRRRRrRRRr..',
      '.rrrrrrrrrrrrrrrrrrRRRR..',
      '..................rr.rRRr',
      '.......................rR',
    ] },
    flower: { at: [7, -1], rows: [
      '..PPP.PPP.',
      '.PPPPPPPPP',
      '.PPPpYYpPP',
      '..PpYOOYp.',
      '.PPpYOOYpP',
      'PPPPpYYpPP',
      'PPPPPpPPPP',
      '.PP.PPP.P.',
    ] },
    headset: { at: [0.5, 0], rows: [
      '......sSSSSSSSSs......',
      '....sSSSSSSSSSSSSs....',
      '...sSSs........sSSs...',
      '..sSs............sSs..',
      '..sS..............Ss..',
      '..sS..............Ss..',
      '.sSSs............sSSs.',
      'sSCCs............sCCSs',
      'sSCCs............sCCSs',
      'sSCCs............sCCSs',
      'sSCCs............sCCSs',
      'sSCCs............sCCSs',
      '.sSSs............sSSs.',
      '..s...................',
      '..ss..................',
      '...ssss...............',
      '......RR..............',
    ] },
    // Wired: the white wires meet on its chest.
    earbuds: { at: [1.5, -1], rows: [
      '..................VVVV',
      '..................V..V',
      '..................V..V',
      '.................VV.VV',
      '.................VV.VV',
      '......................',
      '......................',
      '......................',
      '.WW............WW.....',
      'WWW............WWW....',
      'WWw............wWW....',
      '.WW............WW.....',
      '..W............W......',
      '..W............W......',
      '..W............W......',
      '..W...........WWWWWW..',
      '..W...........WccccW..',
      '..W...........WcCCcW..',
      '...W..........WWWWWW..',
      '....WWWWWWWWWWWWwwWW..',
      '..............WWwwWW..',
      '..............wWWWWw..',
    ] },
    bandana: { at: [1.5, -0.5], rows: [
      '......bBBBBb............',
      '...bBBBWBBBBWBBb........',
      '..bBBBWBWBBWBWBBb.......',
      '..BBBBBWBBBBWBBBB.......',
      '.bBBBBBBBBBBBBBBBb.bBBb.',
      '.WBWBWBWBWBWBWBWBWbBBBBb',
      '.bbbbbbbbbbbbbbbbbBBbb..',
      '..................bBBBb.',
      '...................bBBb.',
    ] },
    bucketHat: { at: [1, -1], rows: [
      '.....GGGGGGGGGG.....',
      '....GGGGGGGGGGGG....',
      '....GGgGGGGGGGGG....',
      '....GGGGGGGGGGGG....',
      '....gggggggggggg....',
      '...GGGGGGGGGGGGGG...',
      '.GGgGgGgGgGgGgGgGGG.',
      'GGGGGGGGGGGGGGGGGGGG',
      'gggg............gggg',
    ] },
    bow: { at: [0.5, -0.5], rows: [
      'PPP.....PPP',
      'PPPPP.PPPPP',
      'PHHPPpPPHHP',
      'PHPPpPpPPHP',
      'PPPPpPpPPPP',
      'PPPPPpPPPPP',
      'pPPPp.pPPPp',
      'ppp.....ppp',
    ] },
    beret: { at: [0.5, -0.5], rows: [
      '........rr..........',
      '....rrrRRRRRRrrr....',
      '..rRRRRRRRRRRRRRr...',
      '.rRPRRRRRRRRRRRRRr..',
      'rRPRRRRRRRRRRRRRRr..',
      'rRRRRRRRRRRRRRRRr...',
      '.rrrrrrrrrrrrrrr....',
    ] },
    seedling: { at: [1, -1], rows: [
      '.ggg......',
      'gGGGg..gg.',
      'gGGGGggGGg',
      '.gGGggGGGg',
      '..gggGGGg.',
      '.....Ggg..',
      '....nGNn..',
      '....NNNNn.',
    ] },
    goggles: { at: [1.5, 0], rows: [
      '...yYYYYy..yYYYYy...',
      '..yYcccCYyyYcccCYy..',
      'nnYcWWCCCYYcWWCCCYnn',
      'NNYcWCCCCYYcWCCCCYNN',
      'nnYCCCCcCYYCCCCcCYnn',
      '..yYCCCCYyyYCCCCYy..',
      '...yyyyyy..yyyyyy...',
    ] },
    topHat: { at: [1, -1], rows: [
      '....sSSSSSSSSSSs....',
      '....sSLSSSSSSSSs....',
      '....sSLSSSSSSSSs....',
      '....sSLSSSSSSSSs....',
      '....rRRRRRRRRRRr....',
      '....rRRRRRRRRRRr....',
      'sSSSSSSSSSSSSSSSSSSs',
      '.ssssssssssssssssss.',
    ] },
    santaHat: { at: [1.5, -1], rows: [
      '......rrRRRRRrr.........',
      '....rRRRRRRRRRRRr.......',
      '...rRRRRRRRRRRRRRRr.....',
      '..rRRRRRRRRRRRrrRRRr....',
      '..rRRRRRRRRRRRRr.rRRWW..',
      '.WWWWWWWWWWWWWWWW.WWWWW.',
      'WWWwWWWwWWWwWWWwWWWWWWW.',
      '.wwwwwwwwwwwwwwww..WWW..',
    ] },
    antlers: { at: [-0.5, -2], rows: [
      '.TT...TT..........TT...TT.',
      '.NN...NN..........NN...NN.',
      '.NNN..NN..........NN..NNN.',
      '..NNN.NNNN......NNNN.NNN..',
      '...NNNNNN........NNNNNN...',
      '.....nNNN........NNNn.....',
      '......nNNN......NNNn......',
      '.......nNN......NNn.......',
      '.......nNN......NNn.......',
    ] },
    witchHat: { at: [0, -2], rows: [
      '...vvvv.................',
      '..vVVVVvv...............',
      '..vvvVVVVv..............',
      '.....vVVVVVv............',
      '......vVVVVVVVv.........',
      '......vVVVVVVVVv........',
      '.....oOOOYYYYOOOo.......',
      '.....oOOOYvvYOOOOo......',
      '.vvVVVVVVYYYYVVVVVVVvvv.',
      'vvvvvvvvvvvvvvvvvvvvvvvv',
    ] },
    // A paper cone in stripes: the antenna's light is its tuft.
    partyHat: { at: [3, -1.5], rows: [
      '......PP......',
      '.....pPPB.....',
      '....pPPBBB....',
      '....PPBBBP....',
      '...PPBBBPPP...',
      '..pPBBBPPPBB..',
      '..PBBBPPPBBB..',
      '.WWPWWPWWPWWP.',
      '.ww.ww.ww.ww..',
    ] },
  };
});

// ---- bit-art-body.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitArtBody = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* What Bit wears over its eyes, at its neck, on its back and on its feet (bit-art-head.js says how a
   * drawing reads). The eyes move in x 3..9, y 4..6, the mouth in y 7..9, the feet are x 3..5 and 7..9.
   * What hangs at its neck starts at its sides and meets under the mouth, from y 9: closer, a scarf reads as
   * lips and a tie as a tongue. It falls over the shoes, so those keep to the sides of the middle. */
  return {
    glasses: { at: [1.5, 3], rows: [
      '...KKKKK..KKKKK...',
      '..KWWWWWKKWWWWWK..',
      '.KKWWWWWKKWWWWWKK.',
      '.K.KWWWWKKWWWWK.K.',
      '..KWWWWWKKWWWWWK..',
      '..KWWWWWKKWWWWWK..',
      '..KWWWWWKKWWWWWK..',
      '...KKKKK..KKKKK...',
    ] },
    monocle: { at: [5.5, 3], rows: [
      '..yYYYYy..',
      '.YYWWWWYY.',
      'yYWWWWWWYy',
      'YYWWWWWWYY',
      'YYWWWWWWYY',
      'yYWWWWWWYy',
      '.YYWWWWYY.',
      '..yYYYYyY.',
      '........y.',
      '........Y.',
      '........y.',
      '........Y.',
      '........y.',
    ] },
    scarf: { at: [-1.5, 7.5], rows: [
      '......RRW............WRR',
      '......RRWW..........WWRR',
      '......RRWWR........RWWRR',
      '..RRRRRRWWRRRRWWRRRRWWRR',
      'RWWRRRRrwwrrrrwwrrrrwwrr',
      'RWWRRRr.................',
      'W.WRr...................',
    ] },
    bowtie: { at: [2.5, 8.5], rows: [
      'RRR........RRR',
      'RPRRR.HH.RRRPR',
      'RPRRRRHHRRRRPR',
      'RRR........RRR',
    ] },
    // Gold, on a ribbon that comes down the sides.
    medal: { at: [2, 7], rows: [
      'BW............WB',
      'BW............WB',
      'bBW..........WBb',
      '.BBW........WBB.',
      '..bBWyYYYYyWBb..',
      '....yYYOOYYy....',
      '....YYOOOOYY....',
      '....yYYYYYYy....',
    ] },
    kerchief: { at: [2, 8.5], rows: [
      'RRWR........RWRR',
      'RRRRWRRRRRRWRRRR',
      '....rRRRRRRr....',
      '.....rWRRWr.....',
      '......rRRr......',
    ] },
    collar: { at: [2, 8.5], rows: [
      'RRRR........RRRR',
      'RRRRRRRRRRRRRRRR',
      '.rrrrryYYyrrrrr.',
      '.....yYYYYy.....',
      '.....yYnnYy.....',
    ] },
    tie: { at: [2, 8], rows: [
      'WW............WW',
      'WWWW........WWWW',
      '.WWWWWBBBBWWWWW.',
      '.wwwWWbBBbWWwww.',
      '......BBWB......',
      '......BWBb......',
    ] },
    lei: { at: [1, 7], rows: [
      '.PP..............PP.',
      'PYYP............PYYP',
      'PYYP............PYYP',
      '.PPWW..........WWPP.',
      '..WYYW..gPPg..WYYW..',
      '..WYYWggPYYPggWYYW..',
      '...WW...PYYP...WW...',
      '.........PP.........',
    ] },
    backpack: [
      { at: [0, 2.5], layer: 'behind', rows: [
        '..oooooooooooooooooooo..',
        '.oOOOOOOOOOOOOOOOOOOOOo.',
        '.oOOOOOOOOOOOOOOOOOOOOo.',
        '.oOOOOOOOOOOOOOOOOOOOOo.',
        '.oOOOOOOOOOOOOOOOOOOOOo.',
        '.oOOOOOOOOOOOOOOOOOOOOo.',
        '.ooooOOOOOOOOOOOOOOoooo.',
        'oYYYoOOOOOOOOOOOOOOoYYYo',
        'oYYYoOOOOOOOOOOOOOOoYYYo',
        'ooooOOOOOOOOOOOOOOOOoooo',
        'oOOOoOOOOOOOOOOOOOOoOOOo',
        'oOOOoOOOOOOOOOOOOOOoOOOo',
        'oOOOoOOOOOOOOOOOOOOoOOOo',
        '.oooooooooooooooooooooo.',
      ] },
      { at: [2.5, 2], layer: 'over', rows: [
        '.nN........Nn.',
        'nN..........Nn',
        'nN..........Nn',
        'nN..........Nn',
        'nN..........Nn',
        'nN..........Nn',
        'nN..........Nn',
        'YY..........YY',
        'YY..........YY',
        'nN..........Nn',
        'nN..........Nn',
        'nN..........Nn',
        '.nN........Nn.',
      ] },
    ],
    guitar: { at: [-2.5, -1], rows: [
      '...NNN......',
      '..LNNNL.....',
      '..LNNNL.....',
      '...NNN......',
      '....Nn......',
      '....Nn......',
      '....LL......',
      '....Nn......',
      '....Nn......',
      '....LL......',
      '....Nn......',
      '....Nn......',
      '.rr.Nn.rr...',
      '.rRrNnrRRr..',
      '.rRRNnRRRr..',
      '..rRNnRRr...',
      '..rRKKWRr...',
      '.rRWKKWWRr..',
      '.rRWLLWWRr..',
      '.rRRLLWRRr..',
      '.rRRRRRRRr..',
      '..rrrrrrr...',
    ] },
    // Blue: what goes at the neck, right above them, is mostly red.
    sneakers: { at: [1.5, 9], rows: [
      '...BBBBB..BBBBB...',
      '..BBWBWB..BWBWBB..',
      '.WWBBBBB..BBBBBWW.',
      '.WWWWWWW..WWWWWWW.',
    ] },
    boots: { at: [1.5, 8.5], rows: [
      '...TTTTT..TTTTT...',
      '...nNYYN..NYYNn...',
      '...nNNNN..NNNNn...',
      '..nNNYYN..NYYNNn..',
      '.KKKKKKK..KKKKKKK.',
    ] },
    // Two bunnies.
    slippers: { at: [1, 7.5], rows: [
      '.PP..PP......PP..PP.',
      '.PH..HP......PH..HP.',
      '.PH..HP......PH..HP.',
      'PHHHHHHP....PHHHHHHP',
      'HHKHHKHH....HHKHHKHH',
      'HHHPPHHH....HHHPPHHH',
      'PPPPPPPP....PPPPPPPP',
    ] },
    rainBoots: { at: [1.5, 8.5], rows: [
      '..YYYY......YYYY..',
      '..yyyy......yyyy..',
      '..YHYYY....YYYHY..',
      '.YYYYYY....YYYYYY.',
      '.yyyyyy....yyyyyy.',
    ] },
  };
});

// ---- bit-art-hand.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitArtHand = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* What Bit holds, and its house (bit-art-head.js says how a drawing reads). A thing is held on Bit's right by
   * a little arm of its own colour ('@') at x 10, y 6; the house fills the stage behind it, in quieter colours
   * of its own, so Bit stands out in its doorway. */
  const HUT = {
    M: '#b4573f', m: '#97432f', d: '#7a3425', Q: '#8d5a48', q: '#74463a', // roof, chimney
    A: '#7d583f', a: '#694732', F: '#a37a54', D: '#2b211c', t: '#8a5f3d', l: '#8b8178', // walls, frames, the dark inside
    Y: '#ffd77a', g: '#4f9a55', P: '#ff9cc0', W: '#fff3dc', // lit windows, flowers
  };
  return {
    mug: { at: [10, 4], rows: [
      '.WWWWW..',
      '.nnnnn..',
      '.WwWWWWW',
      '@WwWWW.W',
      '@WwWWW.W',
      '.WwWWWWW',
      '.WWWWW..',
      '.wwwww..',
    ] },
    camera: { at: [10, 4], rows: [
      '.SSS.RR.',
      'LLLLLLLL',
      'KKKwwKKK',
      '@KwccwKK',
      '@KwcCwKK',
      'KKKwwKKK',
      'KKKKKKKK',
      'LLLLLLLL',
    ] },
    lollipop: { at: [10, 1], rows: [
      '..RRRR..',
      '.RWWWWR.',
      'RWRRRRWR',
      'RWRWWRWR',
      'RWRWRRWR',
      'RWRRWWRR',
      '.RWRRRR.',
      '..RRRR..',
      '...WW...',
      '...WW...',
      '@@@WW...',
      '@@@WW...',
      '...WW...',
      '...ww...',
    ] },
    book: { at: [10, 4], rows: [
      '.bBBBBBB',
      '.bBBBBBB',
      '.bBYYYYB',
      '.bBYBBYB',
      '@bBYYYYB',
      '@bBBBBBB',
      '.bBBBBBB',
      '.bBBBBBB',
      '.bWWWWWW',
      '.bbbbRbb',
      '.....R..',
    ] },
    gamepad: { at: [10, 5], rows: [
      '..SSSSS.',
      '.SWSSSRS',
      '@WWWSYSG',
      '@SWSSSBS',
      '.SSSSSSS',
      '.SSs.sSS',
      '.Ss...sS',
    ] },
    balloon: { at: [10, -2], rows: [
      '.rRRRr..',
      'rRWRRRr.',
      'RWRRRRR.',
      'RRRRRRR.',
      'RRRRRRR.',
      'rRRRRRr.',
      '.rRRRr..',
      '..rRr...',
      '...r....',
      '...L....',
      '..L.....',
      '..L.....',
      '...L....',
      '...L....',
      '..L.....',
      '..L.....',
      '@@@.....',
      '@@@.....',
    ] },
    pumpkin: { at: [10, 3.5], rows: [
      '....gg..',
      '...gG...',
      '.oOooOo.',
      'oOoOOoOo',
      'OKOOOOKO',
      'OKKOOKKO',
      'OOOOOOOO',
      'OKOKKOKO',
      'oOKKKKOo',
      '.oOooOo.',
    ] },
    iceCream: { at: [10, 1.5], rows: [
      '...RR...',
      '...RR...',
      '..PPPP..',
      '.PPHPPP.',
      '.PPPPPP.',
      '.EEEEEE.',
      '.EEEEEE.',
      '.tTtTtT.',
      '@@TtTt..',
      '@@tTtT..',
      '...Tt...',
      '...tT...',
      '...t....',
    ] },
    hut: { at: [-3, -4], inks: HUT, rows: [
      '................dMmd....QQQQQQQ.....',
      '..............dMMmmMMd...qqqqq......',
      '............dMMmMMMMMmMd.qqqqq......',
      '..........dMMMmmMMMMmmMMMdQQQQ......',
      '........dMMMmMMMMMmMMMMMmMMdqq......',
      '......dMMMMmmMMMMmmMMMMmmMMMMd......',
      '....dMMMMmMMMMMmMMMMMmMMMMMmMMMd....',
      '..dmMMMMmmMMMMmmMMMMmmMMMMmmMMMMmd..',
      'dMMMMMmMMMMMmMMMMMmMMMMMmMMMMMmMMMMd',
      'dMMMMmmMMMMmmMMMMmmMMMMmmMMMMmmMMMMd',
      'dddddddddddddddddddddddddddddddddddd',
      '..aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa..',
      '..AAAAAAAAFFFFFFFFFFFFFFFFAAAAAAAA..',
      '..aaaaaaaFFFFFFFFFFFFFFFFFFaaaaaaa..',
      '..AAAAAAAFFDDDDDDDDDDDDDDFFAAAAAAA..',
      '..AFFFFFAFDDDDDDDDDDDDDDDDFAFFFFFA..',
      '..AFYFYFAFDDDDDDDDDDDDDDDDFAFYFYFA..',
      '..aFYFYFaFDDDDDDDDDDDDDDDDFaFYFYFa..',
      '..AFFFFFAFDDDDDDDDDDDDDDDDFAFFFFFA..',
      '..AFYFYFAFDDDDDDDDDDDDDDDDFAFYFYFA..',
      '..AFFFFFAFDDDDDDDDDDDDDDDDFAFFFFFA..',
      '..PgWgPgaFDDDDDDDDDDDDDDDDFaPgWgPg..',
      '..ttttttAFDDDDDDDDDDDDDDDDFAtttttt..',
      '..ttttttAFDDDDDDDDDDDDDDDDFAtttttt..',
      '..AAAAAAAFDDDDDDDDDDDDDDDDFAAAAAAA..',
      '..aaaaaaaFDDDDDDDDDDDDDDDDFaaaaaaa..',
      '..AAAAAAAFDDDDDDDDDDDDDDDDFAAAAAAA..',
      '..AAAAAAAFDDDDDDDDDDDDDDDDFAAAAAAA..',
      '..AAAAAAAFDDDDDDDDDDDDDDDDFAAAAAAA..',
      '..aaaaaallllllllllllllllllllaaaaaa..',
    ] },
  };
});

// ---- bit-wardrobe.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const art = node
    ? { ...require('./bit-art-head.js'), ...require('./bit-art-body.js'), ...require('./bit-art-hand.js') }
    : { ...root.Xenon.bitArtHead, ...root.Xenon.bitArtBody, ...root.Xenon.bitArtHand };
  const mod = factory(art);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitWardrobe = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (ART) => {
  'use strict';

  /* What a personal Bit can wear, as plain data on Bit's 12x12 grid, in half cells: drawn twice as fine as
   * the body and in a thing's own colours, so it is known at a glance on any Bit (bit-art-*.js). A fill is
   * '#rrggbb' or a role of the Bit's own palette ('body', 'accent', 'shadow', 'cream', 'line', 'ink').
   * One item per slot; `back` is drawn behind the body, the rest over it, face items under the eyes so
   * Bit always looks out (a part may set `layer` itself). A hat may cover the antenna: its tip, which
   * shows the mood, is always drawn on top (bit.js). Every item stays above the floor and fits every mood
   * pose (where a big move such as moonwalk would take it off the stage, x -3..15 y -5..12, bit.js sets it
   * down for that clip), and has no hearts, confetti or glows: validate() and the Bit Lab check it. Ids are
   * permanent (owned items are stored by id). A season item has its season (SEASONS) and a shop
   * item its fixed price in Sparks. A supporters' item (its month 'YYYY-MM', one a month) and any
   * newer shop item come from the hub (addItems), in half cells as `fine` beside the whole cells an
   * older version draws (`layers`); both are kept through the hub's key entryOf(item) (server/bit/keep.js).
   * Beyond the body, four more places (PLACES), one thing each: a ride under its feet (Bit stands
   * on it), a prop on the floor beside it, its home behind everything, and a move: how it
   * teleports, whose cells are the bits that fly (MOVE_BASES, params). */

  const SLOTS = Object.freeze(['head', 'face', 'neck', 'back', 'feet', 'hand']);
  const PLACES = Object.freeze([...SLOTS, 'ride', 'prop', 'home', 'move']);
  const MOVE_BASES = Object.freeze(['crumble', 'beam', 'packet', 'glitch']); // the teleports of warp.js a move builds on
  // Where each place may draw, as edges [x0, x1, y0, y1]: the stage for the body, the two rows a ride
  // lifts Bit by, a move's bits in a 5x5 box. A prop also stays off the body's columns.
  const BOUNDS = Object.freeze({ ride: [-3, 15, 9, 11], move: [0, 5, 0, 5] });
  const STAGE = [-3, 15, -5, 11];
  const BESIDE = [2, 10];
  const CELLS_MAX = Object.freeze({ home: 288, move: 25 }); // a hub item's cells; a home fills the stage
  const maxCells = (slot) => CELLS_MAX[slot] || 160;
  const HALF = 0.5; // what Bit wears is drawn twice as fine as Bit
  const ANTENNA = 6; // its column
  const EYES = [4, 7]; // the column of each, open: a cell wide, from y 4
  const SOURCES = Object.freeze(['trait', 'season', 'supporter', 'shop', 'founder']);
  // The letters of a drawing (bit-art-*.js): a capital is the colour, its small letter the same in the shade.
  const INKS = Object.freeze({
    K: '#20242f', S: '#566178', s: '#363e50', L: '#a9b4c6', W: '#ffffff', w: '#c3ccd8', // black, slate, steel, white
    R: '#ee4b52', r: '#a3263c', P: '#ff9cc0', p: '#d8608f', H: '#ffd9e6', // red, pink, the light on them
    O: '#ff9433', o: '#c4571a', Y: '#ffd44f', y: '#c98a1c', // orange, gold
    G: '#62c96b', g: '#2c8449', C: '#5fd6e0', c: '#2588a6', // green, glass and teal
    B: '#4f8ff0', b: '#2a56ab', V: '#9268e0', v: '#5836a0', I: '#9ccfff', // blue, violet, ice
    N: '#a4673a', n: '#6b3e23', T: '#eab676', t: '#b9803f', E: '#f7e8c6', e: '#cdb387', // brown, tan, cream
    '@': 'body',
  });

  // The rectangles that cover the '#' of `rows`, two letters to a cell: runs along a row, the same run on the
  // next one joined to it.
  function covering(rows, [x, y]) {
    const cells = [];
    let above = [];
    rows.forEach((row, j) => {
      above = [...row.matchAll(/#+/g)].map(({ 0: run, index }) => {
        const same = above.find((r) => r.index === index && r.length === run.length);
        if (same) { same.cell[3] += HALF; return same; }
        const cell = [x + index * HALF, y + j * HALF, run.length * HALF, HALF];
        cells.push(cell);
        return { index, length: run.length, cell };
      });
    });
    return cells;
  }

  // The letters of `ink`, as '#', and those next to one that a later colour (`above`) paints over.
  const spread = (rows, ink, above) => rows.map((row, j) => [...row].map((c, i) => {
    const under = above.includes(c) && [row[i - 1], row[i + 1], rows[j - 1]?.[i], rows[j + 1]?.[i]].includes(ink);
    return c === ink || under ? '#' : '.';
  }).join(''));

  /**
   * A drawing as layers: a colour each, the one it has most of first and every other on top. A colour goes on
   * under the ones over it where they meet: cut edge to edge, the two would show a hairline of what is behind
   * them where a cell ends inside a pixel.
   * @param {object|object[]} art `{ at: [x, y], rows, layer?, inks? }` with `at` in cells, or a list of them
   */
  function drawn(art) {
    return [].concat(art).flatMap(({ at, rows, layer, inks = INKS }) => {
      const count = {};
      for (const ink of rows.join('').replaceAll('.', '')) count[ink] = (count[ink] || 0) + 1;
      const order = Object.keys(count).sort((a, b) => count[b] - count[a]);
      return order.map((ink, i) => ({ fill: inks[ink], ...(layer && { layer }), cells: covering(spread(rows, ink, order.slice(i + 1)), at) }));
    });
  }

  /** @typedef {{ id: string, slot: string, source: string, season?: string, month?: string, price?: number, layers: readonly object[], fine?: readonly object[], names?: Record<string, string>, offered?: boolean }} WardrobeItem */
  /** @type {(id: string, slot: string, source: string, extra?: { season?: string, month?: string, price?: number }) => Readonly<WardrobeItem>} */
  const I = (id, slot, source, extra = {}) => Object.freeze({ id, slot, source, ...extra, layers: Object.freeze(drawn(ART[id])) });
  const S = (season) => ({ season });
  const P = (price) => ({ price });

  // When each season's items are given: [month, day] to [month, day], both kept.
  // 'birthday' is the Bit's own week, from the day it hatched (server/bit/seasons.js).
  const SEASONS = Object.freeze({
    winter: [[12, 1], [2, 29]],
    christmas: [[12, 15], [12, 31]],
    spring: [[3, 20], [6, 20]],
    summer: [[6, 21], [9, 22]],
    halloween: [[10, 15], [11, 2]],
    birthday: null,
  });

  // In this order for good: a newborn's gift is picked by its place in it (birthItem).
  const ITEMS = Object.freeze([
    I('beanie', 'head', 'shop', P(50)),
    I('cap', 'head', 'shop', P(50)),
    I('nightcap', 'head', 'trait'),
    I('headband', 'head', 'trait'),
    I('flower', 'head', 'season', S('spring')),
    I('headset', 'head', 'trait'),
    I('earbuds', 'head', 'trait'),
    I('glasses', 'face', 'trait'),
    I('monocle', 'face', 'shop', P(150)),
    I('scarf', 'neck', 'season', S('winter')),
    I('bowtie', 'neck', 'shop', P(50)),
    I('medal', 'neck', 'founder'),
    I('backpack', 'back', 'trait'),
    I('sneakers', 'feet', 'shop', P(50)),
    I('boots', 'feet', 'shop', P(100)),
    I('mug', 'hand', 'trait'),
    I('camera', 'hand', 'trait'),
    // more of the shop
    I('bandana', 'head', 'shop', P(50)),
    I('bucketHat', 'head', 'shop', P(50)),
    I('bow', 'head', 'shop', P(50)),
    I('beret', 'head', 'shop', P(100)),
    I('seedling', 'head', 'shop', P(100)),
    I('goggles', 'head', 'shop', P(100)),
    I('topHat', 'head', 'shop', P(200)),
    I('kerchief', 'neck', 'shop', P(50)),
    I('collar', 'neck', 'shop', P(50)),
    I('tie', 'neck', 'shop', P(100)),
    I('slippers', 'feet', 'shop', P(50)),
    I('rainBoots', 'feet', 'shop', P(100)),
    I('lollipop', 'hand', 'shop', P(50)),
    I('book', 'hand', 'shop', P(100)),
    I('gamepad', 'hand', 'shop', P(100)),
    I('balloon', 'hand', 'shop', P(200)),
    I('guitar', 'back', 'shop', P(200)),
    // seasons: given to every Bit while the season lasts, kept for good
    I('santaHat', 'head', 'season', S('christmas')),
    I('antlers', 'head', 'season', S('winter')),
    I('witchHat', 'head', 'season', S('halloween')),
    I('pumpkin', 'hand', 'season', S('halloween')),
    I('partyHat', 'head', 'season', S('birthday')),
    I('lei', 'neck', 'season', S('summer')),
    I('iceCream', 'hand', 'season', S('summer')),
    // every Bit has this one (server/bit/model.js) and stands in its doorway
    I('hut', 'home', 'trait'),
  ]);

  const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
  // Items from the hub (the app's server/bit/items.js rebuilds each one first): a supporters' item
  // or a newer shop item, drawn like the ones above. One that breaks a rule, or takes an id of the
  // code, is dropped; the same id again replaces it (the hub changed it).
  const extra = new Map();
  let all = ITEMS;
  function addItems(list) {
    for (const it of Array.isArray(list) ? list : []) {
      let ok = false;
      try { ok = !BY_ID.has(it.id) && (it.source === 'supporter' || it.source === 'shop') && !validate(it).length; } catch { /* not an item */ }
      if (ok) extra.set(it.id, Object.freeze({ ...it }));
    }
    all = Object.freeze([...ITEMS, ...extra.values()]);
  }

  const item = (id) => BY_ID.get(id) || extra.get(id) || null;

  /** The parts an item is drawn with. */
  const drawingOf = (it) => it.fine || it.layers;
  /** How much an item draws, in cells: what maxCells() bounds. */
  const areaOf = (it) => drawingOf(it).reduce((sum, part) => sum + part.cells.reduce((n, [, , w = 1, h = 1]) => n + w * h, 0), 0);
  const onGrid = (v) => typeof v === 'number' && Number.isInteger(v / HALF);

  /**
   * The square that shows an item from close by on its Bit, for a card: the item (a hat with the eyes under
   * it) with a cell around it, `least` cells wide at least, moved over the Bit rather than past the stage or
   * under the floor, and never cutting an eye in two.
   * @returns {number[]} [x, y, w, h] in cells
   */
  function closeUp(it, least) {
    const cells = drawingOf(it).flatMap((part) => part.cells);
    if (it.slot === 'head') cells.push(...EYES.map((x) => [x, 4]));
    const span = (at) => [Math.min(...cells.map((c) => c[at])), Math.max(...cells.map((c) => c[at] + (c[at + 2] ?? 1)))];
    const [[x0, x1], [y0, y1]] = [span(0), span(1)];
    const side = Math.max(x1 - x0, y1 - y0, least) + 2;
    const left = Math.min(Math.max((x0 + x1 - side) / 2, STAGE[0] - HALF), STAGE[1] + 1 - side);
    const cut = EYES.find((x) => left > x - HALF && left < x + 1); // an eye its side would go through
    return [cut ? cut - HALF : left, Math.min((y0 + y1 - side) / 2, STAGE[3] + 1 - side), side, side];
  }

  /**
   * The problems with one item, empty when it keeps every rule.
   * @returns {string[]}
   */
  function validate(it) {
    const errors = [];
    if (!/^[a-z][a-zA-Z0-9]{1,31}$/.test(it.id || '')) errors.push('id');
    if (!PLACES.includes(it.slot)) errors.push('slot');
    if (!SOURCES.includes(it.source)) errors.push('source');
    if (it.source === 'season' && !Object.hasOwn(SEASONS, it.season)) errors.push('season');
    if (it.source === 'supporter' && !MONTH.test(it.month || '')) errors.push('month');
    if (it.source === 'shop' && !(Number.isInteger(it.price) && it.price >= 50 && it.price <= 300)) errors.push('price');
    if (it.slot === 'move' && !(MOVE_BASES.includes(it.params?.base) && Number.isInteger(it.params.ms) && it.params.ms >= 300 && it.params.ms <= 1500)) errors.push('params');
    const [x0, x1, y0, y1] = BOUNDS[it.slot] || STAGE;
    for (const part of [...it.layers, ...(it.fine || [])]) {
      if (!/^(#[0-9a-f]{6}|body|accent|shadow|cream|line|ink)$/i.test(part.fill)) errors.push(`fill ${part.fill}`);
      if (part.layer && !['behind', 'over', 'face'].includes(part.layer)) errors.push(`layer ${part.layer}`);
      for (const [x, y, w = 1, h = 1] of part.cells) {
        if (![x, y, w, h].every(onGrid) || w < HALF || h < HALF) errors.push(`off the grid ${x},${y}`);
        if (x < x0 || x + w > x1 || y < y0 || y + h > y1 || (it.slot === 'prop' && x + w > BESIDE[0] && x < BESIDE[1])) errors.push(`outside ${x},${y}`);
      }
    }
    // The antenna's tip stands on a hat that covers it (bit.js), so a hat covers both its halves or none.
    const top = (at) => Math.min(...drawingOf(it).flatMap((part) => part.cells).filter(([x, , w = 1]) => x <= at && x + w > at).map(([, y]) => y));
    if (it.slot === 'head' && top(ANTENNA) !== top(ANTENNA + HALF)) errors.push('half the antenna');
    return errors;
  }

  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  /** The month of `date` as 'YYYY-MM', in UTC: the app and the hub agree on when a month starts. */
  const monthOf = (date) => date.toISOString().slice(0, 7);
  /** The supporter items out by `date`: this month's and every one before it. */
  const supporterOut = (date) => all.filter((it) => it.source === 'supporter' && it.month <= monthOf(date));
  /** The hub's key of a supporter or shop item: 'bit-' and the id in kebab case (topHat → bit-top-hat). */
  const entryOf = (it) => `bit-${it.id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  /** What a Bit hatches wearing, one of the shop's cheapest, from `pick` in [0, 1) (its seed's 'birth-gift' stream): the hub reads it the same way. */
  const birthItem = (pick) => { const first = ITEMS.filter((it) => it.source === 'shop' && it.price === 50); return first[Math.min(first.length - 1, Math.floor(pick * first.length))].id; };

  /** One item per place, last one wins; unknown ids are dropped. */
  function outfit(ids) {
    const bySlot = new Map();
    for (const id of ids || []) {
      const it = item(id);
      if (it) bySlot.set(it.slot, it);
    }
    return PLACES.map((s) => bySlot.get(s)).filter(Boolean);
  }

  return { drawn, SLOTS, PLACES, MOVE_BASES, maxCells, SOURCES, SEASONS, get ITEMS() { return all; }, item, addItems, drawingOf, areaOf, closeUp, validate, outfit, monthOf, supporterOut, entryOf, birthItem };
});

// ---- bit-props.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe);
  if (node) module.exports = mod;
  else if (root.Xenon.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (wardrobe) => {
  'use strict';

  /* The things in Bit's clips (bit-clips*.js name them): what it holds, plays with or finds beside it,
   * drawn like what it wears, twice as fine as Bit and in their own colours, so each is known at a
   * glance (bit-art-head.js says how a drawing reads). The eyes and the mouth are painted over a
   * held thing, so one in front of Bit stays under its mouth, by y 8.5; each leaves half a cell free
   * at the sides of the stage for the outline it has on a light ground. A thing of the wardrobe is the
   * very same drawing; one a clip puts on Bit for its whole length is the clip's `wears` (bit.js). */

  const thing = (layers, attach, more) => Object.freeze({ layers: Object.freeze(layers), attach, back: false, ...more });
  const held = (at, rows) => thing(wardrobe.drawn({ at, rows }), true); // moves with Bit
  const placed = (at, rows, more) => thing(wardrobe.drawn({ at, rows }), false, more); // stays where it is
  const ON_IT = { line: false }; // a detail on another thing, which has the outline
  const own = (id, attach = true) => thing(wardrobe.item(id).layers, attach);

  const PARTS = Object.freeze({
    mug: own('mug'),
    iceCream: own('iceCream'),
    guitar: own('guitar'),
    pumpkin: own('pumpkin', false),
    // Its pad, held low with both hands.
    gamepad: held([2.5, 9], [
      '.SSWSSSSSSYSS.',
      'SSWWWSLLSRSGSS',
      'SSSWSSSSSSBSSS',
      'SSSs......sSSS',
    ]),
    openBook: held([1.5, 8], [
      '.WWWWWWWWWWWWWWWW.',
      'BWLLLLLWwwWLLLLLWB',
      'BWWWWWWWwwWWWWWWWB',
      'BWLLLLWWwwWLLLWWWB',
      'BWWWWWWWwwWWWWWWWB',
      'BBBBBBBBbbBBBBBBBB',
    ]),
    // Seen from behind, as somebody across the table sees it; its mark lights up as Bit types.
    laptop: held([2, 8], [
      '.LLLLLLLLLLLLLL.',
      '.LLLLLLLLLLLLLL.',
      '.LLLLLLSSLLLLLL.',
      '.LLLLLLSSLLLLLL.',
      '.LLLLLLLLLLLLLL.',
      'SSSSSSSSSSSSSSSS',
    ]),
    laptopMark: Object.freeze({ fill: 'accent', cells: [[5.5, 9]], attach: true, back: false }),
    umbrella: held([6.5, -4.5], [
      '.......LL.......',
      '....RRRWWRRR....',
      '..RRRRWWWWRRRR..',
      '.RRRRWWWWWWRRRR.',
      'RRRRRWWWWWWRRRRR',
      'RRRRRWWWWWWRRRRR',
      'r.rr.ww..ww.rr.r',
      ...Array(14).fill('.......LS.......'),
      '......@@@.......',
      '......@@@.......',
      '.......LS.......',
      '.......LS.LS....',
      '........LLL.....',
    ]),
    glass: held([10, 3.5], [
      '......RR',
      '.....R..',
      '.W..R..W',
      '.WCCRCCW',
      '.WCCRCCW',
      '@WCCCCCW',
      '@WCCCCCW',
      '.WcccccW',
      '..WWWWW.',
    ]),
    wrench: held([10, 1], [
      '..LL..LL',
      '..LL..LL',
      '..LLLLLL',
      '...LLLL.',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '@@@@@S..',
      '@@@@@S..',
      '....LS..',
      '...LLLL.',
      '...L..L.',
      '...LLLL.',
    ]),
    // A little fan with a handle, its blades in two places: they turn.
    fanA: held([9.5, 1], [
      '..LLLLLL..',
      '.LCC..CCL.',
      'LCCCC.CCCL',
      'LCCCccCC.L',
      'L..cWWc..L',
      'L.CCccCCCL',
      'LCCC.CCCCL',
      '.LCC..CCL.',
      '..LLLLLL..',
      '....SS....',
      '@@@@SS....',
      '@@@@SS....',
      '....SS....',
      '...SSSS...',
    ]),
    fanB: held([9.5, 1], [
      '..LLLLLL..',
      '.L.CCCC.L.',
      'L..CCCC..L',
      'LCC.cc.CCL',
      'LCCcWWcCCL',
      'LCC.cc.CCL',
      'L..CCCC..L',
      '.L.CCCC.L.',
      '..LLLLLL..',
      '....SS....',
      '@@@@SS....',
      '@@@@SS....',
      '....SS....',
      '...SSSS...',
    ]),
    clock: held([-2.5, 3.5], [
      '...yy.....',
      '..YYYY....',
      '.YWWKWY...',
      'YWWWKWWY..',
      'YWWWKWWY..',
      'YWWWKKKY@@',
      'YWWWWWWY@@',
      '.YWWWWY...',
      '..YYYY....',
    ]),
    sign: held([9, -3], [
      'NNNNNNNNNN',
      'NWWWWWWWWN',
      'NWSSSSSSWN',
      'NWWWWWWWWN',
      'NWSSSSWWWN',
      'NWWWWWWWWN',
      'NNNNNNNNNN',
      ...Array(9).fill('....Nn....'),
    ]),
    bulb: placed([10.5, -4.5], [
      '..YYYY..',
      '.YWYYYY.',
      'YWYYYYYY',
      'YWYYYYYY',
      'YYYoYoYY',
      '.YYooYY.',
      '..YYYY..',
      '..LLLL..',
      '..SSSS..',
      '...LL...',
    ]),
    parcel: placed([0, 0], [
      'TTTWWTTT',
      'NNNWWNNN',
      'NNNWWNNN',
      'NNNNNNNN',
      'NWWWNNNN',
      'nnnnnnnn',
    ]),
    gift: placed([3, 8.5], [
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'rrrrryyrrrrr',
    ]),
    giftLid: placed([2.5, 6.5], [
      '..YYY....YYY..',
      '..YyYYYYYYyY..',
      'RRRRRRYYRRRRRR',
      'rrrrrryyrrrrrr',
    ]),
    ufo: placed([2, -5], [
      '.....CCCCCC.....',
      '....CWWCCCCC....',
      '...CWCCCCCCCC...',
      '..SSSSSSSSSSSS..',
      'LLLLLLLLLLLLLLLL',
      '.SSLLSSLLSSLLSS.',
      '....ssssssss....',
    ]),
    ufoLights: placed([2, -2.5], ['...YY..YY..YY...'], ON_IT),
    // A flake: ice blue, so it is snow on a white page too, with no outline.
    snow: placed([0, 0], ['.I.', 'III', '.I.'], ON_IT),
    // A snowman, built one piece at a time.
    snowBase: placed([10.5, 7.5], [
      '..WWWW..',
      '.WWWWWW.',
      'WWWWKWWW',
      'WWWWWWWw',
      'WWWWKWWw',
      '.WWWWWw.',
      '..wwww..',
    ]),
    snowHead: placed([11, 4.5], [
      '..WWW..',
      '.WWWWW.',
      'WWWWWWW',
      'WWWWWWw',
      '.WWWWw.',
      '..www..',
    ]),
    snowFace: placed([11.5, 5.5], [
      'K..K.',
      '..OOO',
    ], ON_IT),
    snowHat: placed([11, 2.5], [
      '.SSSSS.',
      '.SSSSS.',
      '.RRRRR.',
      'SSSSSSS',
    ]),
  });

  return { PARTS, CLIPS: Object.freeze([]) };
});

// ---- bit.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const clips = node ? require('./bit-clips.js') : root.Xenon.bitClips;
  const wardrobe = node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe;
  // Extra packs (the clips' things, the hatch, life moments). In a page one loaded before this file waits
  // in Xenon.bitPacks, one loaded after calls addPack(); a page that skips one just lacks it.
  const packs = node ? [require('./bit-props.js'), require('./bit-clips-life.js'), require('./bit-clips-move.js')] : (root.Xenon?.bitPacks) || [];
  const mod = factory(clips, packs, wardrobe);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bit = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (data, packs, wardrobe) => {
  'use strict';

  /* Bit's renderer: a clip frame in, plain rectangles out. Pure, so the same
   * output feeds the live SVG player, the export tool and the tests. Layers
   * are drawn in order: shadow, back extras, glitch ghosts, body (with its
   * face and attached extras, moved by the frame's transform), front extras. */

  const { INK, MOOD_RGB, BODY, EYES, MOUTHS, BROWS, CHEEKS, POKES } = data;
  const PARTS = Object.assign({}, data.PARTS);
  const CLIPS = [...data.CLIPS];

  // The stage around Bit's 12x12 grid; see bit-clips.js for the coordinates.
  const STAGE = Object.freeze({ x: -3, y: -5, w: 18, h: 17 });
  const PIVOT_X = 6;
  const FLOOR_Y = 11;
  const GLITCH = ['255,90,95', '94,234,212'];

  const BY_ID = new Map(CLIPS.map((c) => [c.id, c]));
  const clip = (id) => BY_ID.get(id) || null;

  /** Adds a clip pack's parts and clips; an id already known keeps its first definition. */
  function addPack(pack) {
    for (const [name, part] of Object.entries((pack?.PARTS) || {})) if (!(name in PARTS)) PARTS[name] = part;
    for (const c of (pack?.CLIPS) || []) {
      if (BY_ID.has(c.id)) continue;
      CLIPS.push(c);
      BY_ID.set(c.id, c);
    }
  }
  packs.forEach(addPack);

  const rgb = (tint) => MOOD_RGB[tint] || (/^\d{1,3},\d{1,3},\d{1,3}$/.test(tint) ? tint : MOOD_RGB.idle);

  function shapeCells(shape) {
    if (!shape) return { fill: INK, cells: [] };
    return Array.isArray(shape) ? { fill: INK, cells: shape } : shape;
  }

  function rects(cells, fill, dx = 0, dy = 0, o = 1) {
    return cells.map(([x, y, w = 1, h = 1]) => ({ x: x + dx, y: y + dy, w, h, fill, o }));
  }

  // An extra is 'name' or ['name', dx, dy, opacity]; unknown names are skipped. A part is cells of one
  // colour, or a drawing of several (`layers`, bit-props.js). On a ground that needs Bit's outline an arm, a
  // drawing and a `line` part have it too.
  function extra(entry, bodyFill, accent, look) {
    const [name, dx = 0, dy = 0, op = 1] = Array.isArray(entry) ? entry : [entry];
    const part = PARTS[name];
    if (!part || op <= 0) return null;
    const o = op * (part.opacity == null ? 1 : part.opacity);
    const colour = (fill) => (fill === 'body' ? bodyFill : fill === 'accent' ? accent : fill);
    const drawn = (part.layers || [part]).flatMap((l) => rects(l.cells, colour(l.fill), dx, dy, o));
    return { part, rects: look?.outline && (part.line ?? (part.layers || part.fill === 'body')) ? look.ringed(drawn) : drawn };
  }

  // A personal look (bit-look.js) recolours the ink eyes and brings its own cheeks.
  function face(frame, look) {
    const eyes = shapeCells(EYES[frame.eyes || 'open'] || EYES.open);
    const mouth = shapeCells(MOUTHS[frame.mouth || 'flat'] || MOUTHS.flat);
    const brows = shapeCells(BROWS[frame.brows || 'none'] || BROWS.none);
    const eyeFill = look && eyes.fill === INK ? look.eyes : eyes.fill;
    const out = [...rects(eyes.cells, eyeFill), ...rects(mouth.cells, mouth.fill), ...rects(brows.cells, brows.fill)];
    const ch = look ? look.cheeks : CHEEKS;
    if (frame.cheeks || ch.always) out.unshift(...rects(ch.cells, ch.fill, 0, 0, frame.cheeks ? Math.max(ch.opacity, CHEEKS.opacity) : ch.opacity));
    return out;
  }

  // The look's markings, worn items and antenna tip, whose light shows the mood or, over it, the colour of
  // what Bit has to tell. The tip comes last, standing on the hat if it wears one, so nothing ever hides it.
  function personal(look, mood, worn, lit) {
    const up = -worn.raise;
    const light = lit || { fill: mood, o: 1 };
    return [...look.marks, ...worn.over, ...look.tip.stem.map((r) => ({ ...r, y: r.y + up })), ...rects(look.tip.light, light.fill, 0, up, light.o)];
  }
  // The classic Bit has no light of its own: a sign lights a bulb on top of its antenna.
  const BULB = [[6, -1]];

  // A half-cell ring of the body shape, so a pale Bit stays visible on a pale background.
  function outline(fill) {
    return [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].flatMap(([dx, dy]) => rects(BODY, fill, dx, dy));
  }

  // Body transform: move by dx/dy, scale from the middle of the feet.
  function transform(frame) {
    const dx = frame.dx || 0;
    const dy = frame.dy || 0;
    const sx = frame.sx == null ? 1 : frame.sx;
    const sy = frame.sy == null ? 1 : frame.sy;
    if (!dx && !dy && sx === 1 && sy === 1) return null;
    return { dx, dy, sx, sy, px: PIVOT_X, py: FLOOR_Y };
  }

  /* A worn item that would leave the stage in any frame of a clip is set down
   * for that whole clip (a held mug in the moonwalk) instead of being cut off.
   * Cached per clip and item: the answer depends only on the item's cells. */
  const fitCache = new WeakMap();
  function inStage(frame, box) {
    const { dx, dy, sx, sy } = transform(frame) || { dx: 0, dy: 0, sx: 1, sy: 1 };
    const xs = [box.x0, box.x1].map((v) => dx + PIVOT_X + sx * (v - PIVOT_X));
    const top = dy + FLOOR_Y + sy * (box.y0 - FLOOR_Y);
    return Math.min(...xs) >= STAGE.x - 0.01 && Math.max(...xs) <= STAGE.x + STAGE.w + 0.01 && top >= STAGE.y - 0.01;
  }
  // A ride lifts the body and what it wears by its `lift` and follows only the body's moves; a home
  // and a prop never move (validate() keeps them on the stage).
  const LAYERS = ['behind', 'over', 'face', 'home', 'ride', 'prop'];
  function fits(c, w, lift) {
    const cache = fitCache.get(c) || fitCache.set(c, new Map()).get(c);
    const key = `${w.id}:${lift}`;
    if (!cache.has(key)) {
      const at = (f) => (w.slot === 'ride' ? { dx: f.dx, dy: f.dy } : { ...f, dy: (f.dy || 0) - lift });
      cache.set(key, w.slot === 'home' || w.slot === 'prop' || c.frames.every((f) => inStage(at(f), w.box)));
    }
    return cache.get(key);
  }
  // What it has on in a clip: its own things, less what it sets down meanwhile (`takes`), and what the clip
  // puts on it (`wears`) in the place of its own.
  function outfit(look, c) {
    const on = c.wears ? look.wear(wardrobe.item(c.wears)) : null;
    const kept = look.worn.filter((w) => w.slot !== on?.slot && !c.takes?.includes(w.slot) && !c.takes?.includes(w.id));
    return on ? [...kept, on] : kept;
  }
  function wornFor(look, c) {
    const out = { behind: [], over: [], face: [], home: [], ride: [], prop: [], lift: 0, raise: 0 };
    const ride = look.worn.find((w) => w.slot === 'ride');
    if (ride && fits(c, ride, 0)) out.lift = ride.lift;
    for (const w of outfit(look, c)) {
      if (!fits(c, w, out.lift)) continue;
      for (const k of LAYERS) out[k].push(...w[k]);
      // The antenna's tip on top of its hat; where that would take it off the stage, it stays where it is.
      if (w.raise && fits(c, w.tip, out.lift)) out.raise = w.raise;
    }
    return out;
  }

  // A sign (bit-signs.js signal()) on its computer's screen, in a clip with one (`screen`, the screen's
  // cells): what the clip shows there (code, its game) gives way to it.
  const onScreen = (s, e) => Array.isArray(e) && e[1] >= s.x && e[1] < s.x + s.w && e[2] >= s.y && e[2] < s.y + s.h;
  const screenRects = ({ screen, dot }) => screen.map((h) => ({ x: h.x, y: h.y, w: dot, h: dot, fill: '#' + h.hex, o: 1 }));
  // On a ride, a step is a glide: no bob, no squash, no dust.
  const glide = (frame) => ({ ...frame, dy: 0, sx: 1, sy: 1, ex: (frame.ex || []).filter((e) => e[0] !== 'dust') });

  /**
   * Render one frame of a clip to layers of rectangles.
   * @param {object|string} clipOrId  a clip from bit-clips.js or its id
   * @param {number} index            frame index (wraps)
   * @param {{tint?: string, home?: boolean, signal?: {tip: string, dot: number, screen: Array<{x: number, y: number, hex: string}>}|null, look?: { body: string, accent: string, outline?: string } & Record<string, any>}} [opts]  tint overrides the clip's color;
   *   look (bit-look.js) draws a personal Bit, whose mood then lights the antenna tip; its home shows
   *   behind it with `home` or in a clip that rests there (`home: true`, sleep), its prop beside it
   *   unless it is on its way somewhere (`travel: true`); signal is what it has to tell (bit-signs.js
   *   signal()): its antenna's light (a frame's `tip` dims it) and, in a clip at its computer, the screen
   * @returns {{ layers: Array<{ transform: object|null, clipFloor: boolean, rects: Array }> }}
   */
  function renderFrame(clipOrId, index = 0, opts = {}) {
    const c = typeof clipOrId === 'string' ? clip(clipOrId) : clipOrId;
    if (!c?.frames.length) throw new Error(`Unknown Bit clip: ${clipOrId}`);
    const look = opts.look || null;
    const worn = look ? wornFor(look, c) : null;
    const at = c.frames[((index % c.frames.length) + c.frames.length) % c.frames.length];
    const frame = worn?.ride.length && c.travel ? glide(at) : at;
    const mood = `rgb(${rgb(frame.tint || opts.tint || c.tint)})`;
    const fill = look ? look.body : mood;
    const t = transform(worn?.lift ? { ...frame, dy: (frame.dy || 0) - worn.lift } : frame);

    const back = [];
    const front = [];
    const attached = c.wears && !look ? wardrobe.item(c.wears).layers.flatMap((l) => rects(l.cells, l.fill)) : [];
    const arms = []; // under what it wears, so a thing in its hand stays whole; over what the clip gives it to hold
    const sign = opts.signal?.tip ? opts.signal : null;
    const screen = sign && c.screen ? c.screen : null;
    const lit = sign ? { fill: '#' + sign.tip, o: frame.tip == null ? 1 : frame.tip } : null;
    for (const entry of frame.ex || []) {
      if (screen && onScreen(screen, entry)) continue;
      const e = extra(entry, fill, look ? look.accent : fill, look);
      if (!e) continue;
      (e.part.back ? back : !e.part.attach ? front : e.part.fill === 'body' && !c.takes ? arms : attached).push(...e.rects);
    }

    const layers = [];
    if (worn?.home.length && (opts.home || c.home)) layers.push({ transform: null, clipFloor: false, rects: worn.home });
    if (!frame.noShadow) {
      const lift = Math.max(0, -(frame.dy || 0));
      const w = Math.max(2, 6 - lift);
      layers.push({ transform: null, clipFloor: false, rects: [{ x: PIVOT_X - w / 2 + (frame.dx || 0), y: FLOOR_Y, w, h: 0.6, fill, o: 0.16 }] });
    }
    if (worn?.prop.length && !c.travel) layers.push({ transform: null, clipFloor: false, rects: worn.prop });
    if (back.length) layers.push({ transform: null, clipFloor: false, rects: back });
    if (frame.glitch) {
      const off = frame.glitch;
      GLITCH.forEach((g, k) => {
        const shift = k ? off : -off;
        layers.push({ transform: t, clipFloor: true, rects: rects(BODY, `rgb(${g})`, shift, 0, 0.75) });
      });
    }
    if (look?.outline) layers.push({ transform: t, clipFloor: true, rects: outline(look.outline) });
    if (worn?.behind.length) layers.push({ transform: t, clipFloor: true, rects: worn.behind });
    if (worn?.ride.length) layers.push({ transform: transform({ dx: frame.dx, dy: frame.dy }), clipFloor: true, rects: worn.ride });
    const own = look ? personal(look, mood, worn, lit) : lit ? rects(BULB, lit.fill, 0, 0, lit.o) : [];
    layers.push({ transform: t, clipFloor: true, rects: [...rects(BODY, fill), ...arms, ...own, ...attached, ...(worn ? worn.face : []), ...face(frame, look)] });
    if (front.length) layers.push({ transform: null, clipFloor: false, rects: front });
    if (screen && sign.screen.length) layers.push({ transform: null, clipFloor: false, rects: screenRects(sign) });
    return { layers };
  }

  const round = (n) => Math.round(n * 1000) / 1000;

  function transformAttr(t) {
    if (!t) return '';
    const tx = round(t.dx + t.px - t.px * t.sx);
    const ty = round(t.dy + t.py - t.py * t.sy);
    return `translate(${tx} ${ty}) scale(${round(t.sx)} ${round(t.sy)})`;
  }

  /**
   * A layer's rects as paths, one per run of the same colour, in paint order.
   * Bit is painted anti-aliased on purpose: crispEdges snaps every cell on its
   * own, so at 2.5 device pixels a cell (a 20 px icon at 150%) one eye comes out
   * 2 px wide and the other 3. One path per colour leaves no seam between cells.
   * @returns {{d: string, fill: string, o: number}[]}
   */
  function paths(rects) {
    const out = [];
    for (const r of rects) {
      const seg = `M${round(r.x)} ${round(r.y)}h${round(r.w)}v${round(r.h)}h${round(-r.w)}z`;
      const last = out[out.length - 1];
      if (last && last.fill === r.fill && last.o === r.o) last.d += seg;
      else out.push({ d: seg, fill: r.fill, o: r.o });
    }
    return out;
  }

  /**
   * One frame as standalone SVG markup, for the export tool and static
   * images. Only numbers and colors from bit-clips.js go in, never user text.
   */
  function frameSvg(clipOrId, index = 0, opts = {}) {
    const { layers } = renderFrame(clipOrId, index, opts);
    const size = opts.size || 144;
    const clipId = /^[A-Za-z][\w-]{0,40}$/.test(opts.clipId || '') ? opts.clipId : 'bitfloor';
    const body = layers
      .map((l) => {
        const rs = paths(l.rects)
          .map((p) => `<path d="${p.d}" fill="${p.fill}"${p.o < 1 ? ` opacity="${round(p.o)}"` : ''}/>`)
          .join('');
        const tr = transformAttr(l.transform);
        const g = `<g${tr ? ` transform="${tr}"` : ''}>${rs}</g>`;
        return l.clipFloor ? `<g clip-path="url(#${clipId})">${g}</g>` : g;
      })
      .join('');
    const bg = opts.background ? `<rect x="${STAGE.x}" y="${STAGE.y}" width="${STAGE.w}" height="${STAGE.h}" fill="${opts.background}"/>` : '';
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${STAGE.x} ${STAGE.y} ${STAGE.w} ${STAGE.h}" width="${size}" height="${round((size * STAGE.h) / STAGE.w)}">` +
      `<defs><clipPath id="${clipId}"><rect x="${STAGE.x}" y="${STAGE.y}" width="${STAGE.w}" height="${FLOOR_Y - STAGE.y}"/></clipPath></defs>` +
      bg +
      body +
      '</svg>'
    );
  }

  /** The frame a still pose shows: the longest one, usually the clearest face. */
  function stillIndex(c) {
    let best = 0;
    c.frames.forEach((f, i) => { if (f.ms > c.frames[best].ms) best = i; });
    return best;
  }

  const duration = (clipOrId) => ((typeof clipOrId === 'string' ? clip(clipOrId) : clipOrId)?.frames || []).reduce((s, f) => s + f.ms, 0);

  return {
    STAGE,
    stillIndex,
    INK,
    MOOD_RGB,
    POKES,
    parts: PARTS,
    clips: CLIPS,
    clip,
    addPack,
    rgb,
    renderFrame,
    paths,
    frameSvg,
    transformAttr,
    duration,
  };
});

// ---- bit-clips-life.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else if (root.Xenon?.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon = root.Xenon || {};
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* Bit's life moments: its birth, the moments the director (bit-director.js) reacts with (the PC,
   * Xenon, the Vitals) and a few fidgets for the weather and the music. Same data shape as bit-clips.js
   * (full, may only shrink); bit.js adds these to its own. No hearts, confetti, star eyes or springy
   * bounces, and jumps stay within two cells so what it wears stays on. Unborn, a Bit lives in a little
   * old computer drawn in front of it that covers it whole (antenna tips included), so the body never
   * changes shape; the screen uses its accent colour. birth-fx.js draws its birth from the same parts. */

  const CASE = '#e6dfcd';
  const SHADE = '#c4b99f';
  const P = (fill, cells, opts) => Object.freeze({ fill, cells, attach: false, back: false, ...opts });

  const PARTS = Object.freeze({
    // The little computer an unborn Bit lives in ('hatch', 'egg').
    pcCase: P(CASE, [[2, -4, 8], [1, -3, 10, 11]]), pcBase: P(SHADE, [[1, 8, 10], [3, 9, 6], [2, 10, 8]]),
    pcScreen: P('#151a23', [[2, -2, 8, 7]]), pcSlot: P(SHADE, [[3, 6, 3]]), pcLed: P('#7be38f', [[8, 6]]), pcStandby: P('#e8a33d', [[8, 6]]),
    pcPrompt: P('accent', [[3, -1], [4, 0], [3, 1]]), pcCursor: P('accent', [[5, 1, 2]]),
    pcEyes: P('accent', [[4, 0, 1, 2], [7, 0, 1, 2]]), pcEyesL: P('accent', [[3, 0, 1, 2], [6, 0, 1, 2]]),
    pcEyesR: P('accent', [[5, 0, 1, 2], [8, 0, 1, 2]]), pcFlash: P('#f4fbff', [[2, -2, 8, 7]]),
    pcText1: P('accent', [[3, -1, 5]], { opacity: 0.7 }), pcText2: P('accent', [[3, 1, 3]], { opacity: 0.7 }),
    pcTrack: P('accent', [[3, 3, 6]], { opacity: 0.25 }), pcBar2: P('accent', [[3, 3, 2]]),
    pcBar4: P('accent', [[3, 3, 4]]), pcBar6: P('accent', [[3, 3, 6]]),
    pcChip: P(CASE, [[0, 0, 2, 2]]), pcBit: P('accent', [[0, 0]]),
    check: P('#7be38f', [[10, 0], [11, 1], [12, 0], [13, -1], [14, -2]]),
    spk: P('#ffe58a', [[1, 0], [0, 1, 3], [1, 2]]),
  });

  const F = (ms, props) => Object.freeze({ ms, ...props });
  const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

  // The computer, switched off or on (standby: off, with its amber light), with what its screen shows; dx shakes it.
  const pc = (screen = [], { on = false, standby = false, dx = 0 } = {}) => [['pcCase', dx, 0, 1], ['pcBase', 0, 0, 1], ['pcScreen', dx, 0, 1],
    ['pcSlot', dx, 0, 1], ...(on || standby ? [[on ? 'pcLed' : 'pcStandby', dx, 0, 1]] : []), ...screen.map((n) => [n, dx, 0, 1])];
  const shake = (n, ms, screen) => times(n, (i) => F(ms, { ex: pc(screen, { on: true, dx: i % 2 ? 0.5 : -0.5 }) }));
  // It comes apart: pieces of its case and bits of its screen fly out and fall (t time, o opacity).
  const CHIPS = [[1, -3, -1, -1], [5, -4, 0, -1.3], [9, -3, 1, -1], [0, 2, -1.4, -0.2], [10, 2, 1.4, -0.2], [2, 7, -1, 0.6], [8, 7, 1, 0.6]];
  const BITS = [[4, 0, -0.8, -1.5], [7, 0, 0.8, -1.5], [5, 2, -1.6, -0.4], [6, 2, 1.6, -0.4], [3, -1, -1.8, -1], [8, -1, 1.8, -1]];
  const fly = (list, t) => list.map(([x, y, ux, uy]) => [x + ux * t * 1.6, y + uy * t * 1.6 + t * t * 0.3]);
  const burst = (t, o) => [...fly(CHIPS, t).map(([x, y]) => ['pcChip', x, y, o]), ...fly(BITS, t).map(([x, y]) => ['pcBit', x, y, o])];
  const text = ['pcText1', 'pcText2'];

  const LIFE = [
    {
      id: 'hatch', frames: [
        F(500, { ex: pc(['pcPrompt', 'pcCursor']) }),
        F(250, { ex: pc(['pcPrompt']) }),
        F(250, { ex: pc(['pcPrompt', 'pcCursor'], { on: true }) }),
        F(450, { ex: pc(['pcText1'], { on: true }) }),
        F(450, { ex: pc(text, { on: true }) }),
        ...['pcBar2', 'pcBar4'].map((bar) => F(400, { ex: pc([...text, 'pcTrack', bar], { on: true }) })),
        ...shake(6, 70, [...text, 'pcBar6']),
        F(90, { ex: pc(['pcFlash'], { on: true }) }),
        F(70, { ex: pc([], { on: true }) }), F(110, { ex: pc(['pcFlash'], { on: true }) }), // it flickers
        F(110, { eyes: 'wide', ex: burst(0, 1) }),
        ...[[110, 1, 0.9], [120, 2, 0.6], [140, 3, 0.3]].map(([ms, t, o]) => F(ms, { eyes: 'wide', ex: burst(t, o) })),
        F(600, { eyes: 'wide' }),
        F(120, { eyes: 'blink' }),
        ...['left', 'right'].map((eyes) => F(450, { eyes })),
        F(160, { sy: 0.9 }),
        F(180, { dy: -2, eyes: 'happy', mouth: 'grin' }),
        F(140, { sy: 0.88, eyes: 'happy', mouth: 'smile' }),
        F(800, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['spark'] }),
        ...times(2, () => [F(220, { mouth: 'smile', ex: ['waveA'] }), F(220, { mouth: 'smile', ex: ['waveB'] })]).flat(),
        F(600, { mouth: 'smile' }),
      ],
    },
    // Unborn (the companion's places, its room): the cursor blinks, and two eyes peek out and look around.
    {
      id: 'egg', kind: 'mood', frames: [
        ...times(3, () => [F(550, { ex: pc(['pcPrompt', 'pcCursor']) }), F(550, { ex: pc(['pcPrompt']) })]).flat(),
        ...[[700, 'pcEyes'], [120], [500, 'pcEyes'], [600, 'pcEyesL'], [600, 'pcEyesR'], [500, 'pcEyes']]
          .map(([ms, eyes]) => F(ms, { ex: pc(eyes ? [eyes] : []) })),
      ],
    },
    // On its birth's stage (birth.js) it waits switched off: a dark screen and the standby light, until pressed.
    { id: 'pcOff', kind: 'mood', frames: [F(1000, { ex: pc([], { standby: true }) })] },
  ].map((c) => ({ kind: 'react', ...c }));

  // What the director reacts with (bit-director.js EVENTS names them).
  const held = (n, ms, fn) => times(n, (i) => F(ms, fn(i)));
  const gift = (lidDy, o = 1) => ['gift', ['giftLid', 0, lidDy, o]];
  const sparks = (n) => [[1, -4], [5, -5], [9, -4]].slice(0, n).map(([x, y]) => ['spk', x, y, 1]);
  const wrench = ['wrench', ['wrench', 0.5, 0.5]];

  const REACT = [
    { id: 'fanSelf', takes: ['hand'], frames: held(8, 180, (i) => ({ tint: 'hot', eyes: 'squint', mouth: 'open', ex: [i % 2 ? 'fanB' : 'fanA', ['sweat', -9, i % 2, 1]] })) },
    {
      id: 'panic',
      frames: [
        ...held(6, 110, (i) => ({ tint: 'hot', eyes: 'wide', mouth: 'open', dx: i % 2 ? 1 : -1, ex: ['sweat', ['sweat', -9, 0, 1], ['exclaim', 12, -4, 1]] })),
        F(500, { tint: 'hot', eyes: 'squint', mouth: 'wavy', ex: ['sweat'] }),
      ],
    },
    {
      id: 'wobble',
      frames: [
        ...held(6, 140, (i) => ({ eyes: 'dizzy', mouth: 'wavy', dx: [0.5, -0.5, 0.5, -0.5, 0.3, 0][i], sx: i % 2 ? 0.97 : 1.01 })),
        F(160, { eyes: 'blink' }),
        F(400, { mouth: 'flat' }),
      ],
    },
    {
      id: 'padReady',
      takes: ['hand'],
      frames: [
        F(300, { eyes: 'down', ex: ['gamepad'] }),
        F(200, { dy: 1, eyes: 'squint', brows: 'angry', ex: ['gamepad'] }),
        F(700, { eyes: 'squint', brows: 'angry', mouth: 'flat', ex: ['gamepad'] }),
        F(300, { eyes: 'wink', mouth: 'grin', ex: ['gamepad'] }),
      ],
    },
    {
      id: 'cheer',
      frames: [
        ...held(4, 200, (i) => ({ dy: i % 2 ? 0 : -1, eyes: 'happy', mouth: 'grin', ex: [i % 2 ? 'armsOut' : 'armsUp'] })),
        F(600, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['armsUp', 'spark'] }),
      ],
    },
    {
      id: 'airGuitar',
      takes: ['hand', 'guitar'], // the one on its back comes to the front
      frames: held(8, 200, (i) => ({
        dy: i % 2,
        eyes: i % 4 < 2 ? 'happy' : 'squint',
        mouth: i % 4 < 2 ? 'grin' : 'open',
        ex: [['guitar', 12, 0], 'armROut', ['note', i % 2 ? -3 : -2, -3 - (i % 3), 1]],
      })),
    },
    {
      id: 'laptop',
      takes: ['hand'],
      frames: [
        F(300, { eyes: 'down', ex: ['laptop'] }),
        ...held(6, 160, (i) => ({ eyes: 'down', dy: i % 2 ? 0.3 : 0, ex: i % 3 ? ['laptop', 'laptopMark'] : ['laptop'] })),
        F(500, { eyes: 'up', mouth: 'flat', ex: ['laptop', 'laptopMark'] }),
      ],
    },
    { id: 'allDone', frames: [F(200, { dy: 1, eyes: 'happy' }), F(800, { eyes: 'wink', mouth: 'grin', ex: ['armR', 'check'] }), F(300, { mouth: 'smile', ex: [['check', 0, 0, 0.6]] })] },
    {
      id: 'sign',
      takes: ['hand'],
      frames: [F(160, { eyes: 'up', ex: [['sign', 0, 3, 0.4], 'armR'] }), F(900, { eyes: 'right', mouth: 'open', ex: ['sign', 'armR'] }), F(400, { eyes: 'open', mouth: 'smile', ex: ['sign', 'armR'] })],
    },
    {
      id: 'watch',
      frames: [
        F(400, { eyes: 'left', ex: ['clock'] }),
        F(300, { eyes: 'left', mouth: 'low', ex: ['clock'] }),
        F(500, { eyes: 'wide', mouth: 'open', ex: ['clock', ['exclaim', -1.5, -3, 1]] }),
        F(300, { eyes: 'open', mouth: 'flat' }),
      ],
    },
    {
      id: 'catchBox',
      frames: [
        F(200, { eyes: 'up', ex: [['parcel', 4, -5]] }),
        F(140, { eyes: 'up', mouth: 'open', ex: ['armsUp', ['parcel', 4, -3]] }),
        F(160, { sy: 0.92, eyes: 'squint', ex: ['armsUp', ['parcel', 4, -1.5]] }),
        F(600, { eyes: 'happy', mouth: 'smile', ex: ['armsUp', ['parcel', 4, -1]] }),
      ],
    },
    { id: 'wrench', takes: ['hand'], frames: [...held(6, 180, (i) => ({ eyes: 'squint', mouth: 'flat', ex: [wrench[i % 2]] })), F(500, { eyes: 'happy', mouth: 'smile', ex: ['wrench', 'spark'] })] },
    {
      id: 'unbox',
      frames: [
        F(500, { eyes: 'down', ex: gift(0) }),
        F(160, { eyes: 'wide', ex: gift(-2) }),
        F(160, { eyes: 'wide', mouth: 'open', ex: gift(-4, 0.5) }),
        F(900, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: [...gift(-6, 0), 'sparkBig'] }),
      ],
    },
    {
      id: 'countSparks',
      frames: [
        ...times(3, (i) => [F(260, { eyes: ['left', 'up', 'right'][i], ex: sparks(i + 1) }), F(160, { dy: 1, eyes: 'happy', ex: sparks(i + 1) })]).flat(),
        F(700, { eyes: 'happy', mouth: 'smile', ex: sparks(3) }),
      ],
    },
    {
      id: 'bowThanks',
      frames: [
        F(260, { dy: 1, sy: 0.94, eyes: 'happy' }),
        F(900, { dy: 2, sy: 0.88, eyes: 'blink' }),
        F(200, { dy: 1, eyes: 'happy' }),
        F(700, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['spark'] }),
      ],
    },
    {
      id: 'sip',
      takes: ['hand'],
      frames: [
        F(300, { eyes: 'right', ex: ['glass'] }),
        ...held(4, 260, (i) => ({ eyes: i ? 'blink' : 'open', mouth: 'none', dy: i === 2 ? 0.3 : 0, ex: [['glass', -4.5, 2.5]] })),
        F(600, { eyes: 'happy', mouth: 'smile', ex: ['glass'] }),
      ],
    },
    {
      id: 'grow',
      frames: [
        F(300, { eyes: 'up', ex: ['spark'] }),
        F(200, { sy: 0.92 }),
        F(260, { sy: 1.08, eyes: 'wide', ex: ['sparkBig'] }),
        F(200, { sy: 1.04, eyes: 'wide', ex: ['sparkBig'] }),
        F(900, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['spark'] }),
      ],
    },
    // The wardrobe's turn and the card's photo, asked for by the person.
    {
      id: 'twirl',
      frames: [1, 0.5, 0.1, -0.5, -1, -0.5, 0.1, 0.5, 1].map((sx, i) =>
        F(i === 8 ? 600 : 80, { sx, eyes: i === 8 ? 'wink' : 'open', mouth: 'smile', ex: i > 2 && i < 7 ? ['armsOut'] : [] }),
      ),
    },
    {
      id: 'pose',
      frames: [
        F(200, { eyes: 'blink' }),
        F(700, { eyes: 'wink', mouth: 'grin', ex: ['armR'] }),
        F(700, { dx: -0.5, eyes: 'happy', mouth: 'smile', ex: ['armsOut'] }),
        F(700, { eyes: 'open', mouth: 'grin', cheeks: true, ex: ['armL', 'armR'] }),
      ],
    },
  ].map((c) => ({ kind: 'react', ...c }));

  // Idle fidgets for a hot day, snow and music.
  const FIDGETS = [
    {
      id: 'icecream', when: { hot: true }, takes: ['hand'],
      frames: [
        F(400, { eyes: 'right', ex: ['iceCream'] }),
        ...held(4, 220, (i) => ({ eyes: 'happy', mouth: i % 2 ? 'open' : 'smile', ex: ['iceCream', ...(i % 2 ? ['tongue'] : [])] })),
        F(600, { eyes: 'happy', mouth: 'smile', ex: ['iceCream'] }),
      ],
    },
    {
      id: 'snowman', when: { weather: ['snow'] }, wears: 'scarf', takes: ['hand', 'prop'],
      frames: [
        F(400, { eyes: 'right', ex: ['snowBase'] }),
        F(400, { eyes: 'right', ex: ['snowBase', 'snowHead'] }),
        F(300, { eyes: 'right', mouth: 'open', ex: ['snowBase', 'snowHead', 'snowFace'] }),
        F(1000, { eyes: 'happy', mouth: 'grin', ex: ['snowBase', 'snowHead', 'snowFace', 'snowHat'] }),
      ],
    },
    {
      id: 'shuffle', when: { music: true },
      frames: held(8, 200, (i) => ({ dx: [0, -1, 0, 1][i % 4], dy: i % 2 ? 0 : 0.5, eyes: 'happy', mouth: 'whistle', ex: [['note', i % 4 < 2 ? 12 : -3, -2 - (i % 3), 1]] })),
    },
    {
      id: 'sway', when: { music: true },
      frames: held(6, 420, (i) => ({ dx: i % 2 ? 0.5 : -0.5, sx: i % 2 ? 0.98 : 1, eyes: 'happy', mouth: 'smile', ex: [['note', 12 - (i % 3), -3 - (i % 2), 0.8]] })),
    },
  ].map((c) => ({ kind: 'fidget', ...c }));

  return { PARTS, CLIPS: Object.freeze([...LIFE, ...REACT, ...FIDGETS]) };
});

// ---- bit-director.js
;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const bit = node ? require('./bit.js') : root.Xenon.bit;
  const mod = factory(bit);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitDirector = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (bit) => {
  'use strict';

  /* What Bit does next, and when: the part that keeps Bit from getting old.
   * Pure (time and randomness come in), so the same rules run in the app, the
   * Bit Lab and the tests. bit.js draws; this file only chooses.
   *
   * - fits() / pickFidget() / seasonOf(): which idle surprise fits the moment,
   *   never one of the last few played.
   * - createDirector(): one personal Bit's rhythm. Its temperament sets how
   *   often it moves and how much it reacts; its quirk is played twice as often.
   *   Reactions to what happens on the PC have a priority, a cooldown each and
   *   a cap per hour, and wait while a game runs or at night unless they matter.
   * - idleGap() / idleFidget(): a waiting player's next fidget at its pace. */

  const IDLE_GAP_MS = [7000, 16000];
  // How much a player moves (bit-player.js setPace): live loops its mood; slow and game rest on a
  // still pose between clips, slow with a fidget now and then, game with none; asleep and still don't fidget.
  const PACES = Object.freeze(['live', 'slow', 'game', 'asleep', 'still']);
  const SLOW_GAP_MS = [40000, 90000];
  const CALM_FACTOR = 2.5; // a player in a quieter place (the chat) waits this much longer
  const HOUR_MS = 3600000;
  const QUIRK_BOOST = 2;
  // Kept out of a personal Bit's idle pool: hearts read as filler (no-AI-slop rule).
  const NEVER_IDLE = new Set(['love']);

  // gap: idle pause factor; cap: reactions per hour factor; big: prefers the bigger clip
  const TEMPERAMENTS = Object.freeze({
    lively: { gap: 0.7, cap: 1.3, big: true },
    calm: { gap: 1.4, cap: 0.7, big: false },
    curious: { gap: 0.9, cap: 1, big: false },
    sleepy: { gap: 1.5, cap: 0.8, big: false },
    dramatic: { gap: 1, cap: 1.2, big: true },
    shy: { gap: 1.3, cap: 0.6, big: false },
  });

  /* A reaction: candidate clips (the first one this engine knows, or with
   * `big` the last), priority 1-3 (3 gets through a game and the night), the
   * pause before the same event may react again, and whether it may play
   * while a game runs. Clip ids from bit-clips.js and its packs. */
  const EVENTS = Object.freeze({
    hello: { clips: ['hello'], priority: 3, cooldown: 0 },
    welcomeBack: { clips: ['welcomeBack'], priority: 2, cooldown: 30 * 60000 },
    hatch: { clips: ['hatch'], priority: 3, cooldown: 0 },
    cpuHot: { clips: ['fanSelf', 'overheat'], priority: 2, cooldown: 20 * 60000 },
    gpuHot: { clips: ['fanSelf', 'overheat'], priority: 2, cooldown: 20 * 60000 },
    veryHot: { clips: ['panic', 'overheat'], priority: 2, cooldown: 20 * 60000 },
    fpsDrop: { clips: ['wobble', 'oops'], priority: 1, cooldown: 15 * 60000, gaming: true },
    gameStart: { clips: ['padReady', 'nod'], priority: 1, cooldown: 30 * 60000, gaming: true },
    gameEnd: { clips: ['cheer', 'celebrate'], priority: 2, cooldown: 10 * 60000 },
    trackChange: { clips: ['airGuitar', 'headbang'], priority: 1, cooldown: 10 * 60000 },
    claudeWorking: { clips: ['laptop'], priority: 1, cooldown: 20 * 60000 },
    claudeDone: { clips: ['allDone', 'nod'], priority: 2, cooldown: 5 * 60000 },
    notification: { clips: ['sign', 'surprised'], priority: 1, cooldown: 5 * 60000 },
    calendarSoon: { clips: ['watch', 'surprised'], priority: 2, cooldown: 10 * 60000 },
    doorbell: { clips: ['surprised'], priority: 3, cooldown: 20000 },
    download: { clips: ['catchBox', 'nod'], priority: 1, cooldown: 15 * 60000 },
    update: { clips: ['wrench', 'nod'], priority: 1, cooldown: 60 * 60000 },
    storeDrop: { clips: ['unbox', 'celebrate'], priority: 2, cooldown: 60 * 60000 },
    sparks: { clips: ['countSparks', 'thanks'], priority: 1, cooldown: 10 * 60000 },
    supporter: { clips: ['bowThanks', 'thanks'], priority: 3, cooldown: 0 },
    drink: { clips: ['sip', 'coffee'], priority: 2, cooldown: 20 * 60000 },
    birthday: { clips: ['party'], priority: 3, cooldown: 12 * HOUR_MS },
    stage: { clips: ['grow', 'celebrate'], priority: 3, cooldown: 0 },
    // Asked for by the person: the wardrobe's turn, the card's photo.
    wardrobe: { clips: ['twirl'], priority: 3, cooldown: 0 },
    photo: { clips: ['pose'], priority: 3, cooldown: 0 },
  });

  const DEFAULT_CAP = 6;
  const NIGHT = [0, 6];

  function inHours(range, hour) {
    const [a, b] = range;
    return a <= b ? hour >= a && hour <= b : hour >= a || hour <= b;
  }

  function oneOf(want, have) {
    return Array.isArray(want) ? want.includes(have) : want === have;
  }

  /** Does a clip's `when` fit the moment? Clips without `when` always fit. */
  function fits(c, ctx = {}) {
    const w = c.when;
    if (!w) return true;
    if (w.hours && !(Number.isFinite(ctx.hour) && inHours(w.hours, ctx.hour))) return false;
    if (w.weather && !oneOf(w.weather, ctx.weather)) return false;
    if (w.season && !oneOf(w.season, ctx.season)) return false;
    for (const flag of ['hot', 'cold', 'music', 'gaming', 'cpuHot']) {
      if (w[flag] && !ctx[flag]) return false;
    }
    return true;
  }

  /**
   * Pick the next idle fidget: weighted, fitted to the moment, never one of
   * the last few played, rare ones only now and then.
   * @param {object} ctx        { hour, weather, season, hot, cold, music, gaming, cpuHot }
   * @param {string[]} recent   ids played lately, newest last
   * @param {() => number} rand Math.random or a seeded stand-in
   * @param {{quirk?: string, personal?: boolean}} [favour] a personal Bit's quirk plays
   *   twice as often, and it never idles with hearts
   */
  function pickFidget(ctx = {}, recent = [], rand = Math.random, favour = {}) {
    const memory = new Set(recent.slice(-6));
    const usable = (c) => c.kind === 'fidget' && fits(c, ctx) && !(favour.personal && NEVER_IDLE.has(c.id));
    let pool = bit.clips.filter((c) => usable(c) && !memory.has(c.id));
    if (!pool.length) pool = bit.clips.filter((c) => usable(c) && c.id !== recent[recent.length - 1]);
    if (!pool.length) return null;
    const weight = (c) => (c.weight || 1) * (c.id === favour.quirk ? QUIRK_BOOST : 1);
    const total = pool.reduce((s, c) => s + weight(c), 0);
    let roll = rand() * total;
    for (const c of pool) {
      roll -= weight(c);
      if (roll < 0) return c.id;
    }
    return pool[pool.length - 1].id;
  }

  /** The season a date falls in, for seasonal fidgets; null most days. */
  function seasonOf(date, birthday) {
    const m = date.getMonth() + 1;
    const d = date.getDate();
    if (birthday && birthday.month === m && birthday.day === d) return 'birthday';
    if ((m === 12 && d === 31) || (m === 1 && d === 1)) return 'newyear';
    if (m === 10 && d >= 24) return 'halloween';
    if (m === 12 && d >= 20 && d <= 26) return 'christmas';
    return null;
  }

  const between = (range, rand) => range[0] + rand() * (range[1] - range[0]);

  // Without a personal Bit's director: the classic rhythm, any fidget that fits.
  const CLASSIC = Object.freeze({
    idleGapMs: () => between(IDLE_GAP_MS, Math.random),
    nextFidget: (ctx, recent) => pickFidget(ctx, recent),
  });

  /** The pause before a waiting player's next fidget at its pace, or 0: it waits for none. */
  function idleGap(rhythm, pace, ctx = {}, calm = false, rand = Math.random) {
    if (pace === 'slow') return between(SLOW_GAP_MS, rand);
    if (pace !== 'live') return 0;
    return rhythm.idleGapMs(ctx) * (calm ? CALM_FACTOR : 1);
  }

  /** The fidget it plays then: one of `only` (never the last one again), or the rhythm's pick. */
  function idleFidget(rhythm, ctx, recent, only, rand = Math.random) {
    if (!Array.isArray(only)) return rhythm.nextFidget(ctx, recent);
    const pool = only.filter((id) => bit.clip(id) && id !== recent[recent.length - 1]);
    return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
  }

  function clipFor(event, big) {
    const known = event.clips.filter((id) => bit.clip(id));
    if (!known.length) return null;
    return big ? known[known.length - 1] : known[0];
  }

  /**
   * One personal Bit's rhythm.
   * @param {{temperament?: string, quirk?: string}} [genes]  from bitGenome.decode()
   * @param {{cap?: number, rand?: () => number}} [opts] cap: reactions per hour (setting)
   */
  function createDirector(genes = {}, opts = {}) {
    const mood = TEMPERAMENTS[genes.temperament] || TEMPERAMENTS.calm;
    const rand = opts.rand || Math.random;
    const capOf = (perHour) => Math.max(0, Math.round((perHour == null ? DEFAULT_CAP : perHour) * mood.cap));
    let cap = capOf(opts.cap);
    const played = []; // times of reactions in the last hour
    const last = new Map(); // event -> time it last reacted

    function idleGapMs(ctx = {}) {
      const [lo, hi] = IDLE_GAP_MS;
      const night = Number.isFinite(ctx.hour) && inHours(NIGHT, ctx.hour) ? 2 : 1;
      return Math.round((lo + rand() * (hi - lo)) * mood.gap * night);
    }

    function nextFidget(ctx, recent) {
      return pickFidget(ctx, recent, rand, { quirk: genes.quirk, personal: true });
    }

    /**
     * The clip to play for something that happened, or null when Bit lets it
     * pass (unknown event, cooling down, over the hourly cap, a game or the
     * night and the event is not important enough).
     */
    function react(name, ctx = {}, now = Date.now()) {
      const ev = EVENTS[name];
      if (!ev) return null;
      const id = clipFor(ev, mood.big);
      if (!id) return null;
      if (ev.priority < 3) {
        if (ctx.gaming && !ev.gaming) return null;
        if (Number.isFinite(ctx.hour) && inHours(NIGHT, ctx.hour) && ev.priority < 2) return null;
        if (last.has(name) && now - last.get(name) < ev.cooldown) return null;
        while (played.length && now - played[0] >= HOUR_MS) played.shift();
        if (played.length >= cap) return null;
        played.push(now);
      }
      last.set(name, now);
      return id;
    }

    return {
      idleGapMs, nextFidget, react, temperament: genes.temperament || 'calm',
      get cap() { return cap; },
      /** The person's choice of how often (reactions an hour, before the temperament). */
      setCap(perHour) { if (Number.isFinite(perHour)) cap = capOf(perHour); },
    };
  }

  return { TEMPERAMENTS, EVENTS, IDLE_GAP_MS, PACES, CLASSIC, fits, pickFidget, seasonOf, createDirector, idleGap, idleFidget };
});

// ---- bit-player.js
;(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const bit = node ? require('./bit.js') : root.Xenon.bit;
  // Read when Bit idles, not now: a page may load bit-director.js after this file.
  const director = node ? () => require('./bit-director.js') : () => root.Xenon.bitDirector || null;
  const mod = factory(bit, director);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitPlayer = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (bit, director) {
  'use strict';

  /* Bit, alive: mounts an SVG in a host element and plays clips on it.
   * A mood loops; while Bit is idle a fidget plays now and then (fitted to
   * the moment, never the same twice in a row); react() plays one clip and
   * goes back to the mood. Stops itself while the page or the element is
   * hidden. Its pace (setPace, bitDirector.PACES) says how much it moves;
   * still (hold(true): the app's own freeze states) stops it, and a reaction
   * asked meanwhile waits, the last one only. Reduced motion shows still poses
   * and no fidgets. A page without bit-director.js gets no fidgets, never an error. */

  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  function el(name, attrs) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  }

  // The page's own Bit (BitApp.setOwn): every player without a look of its own draws it.
  let pageLook = null;
  const live = new Set();

  /** Every Bit in the page wears this look from now on (null: the classic Bit). */
  function useLook(look) {
    pageLook = look || null;
    for (const p of live) p.refresh();
  }
  const { stillIndex } = bit;

  /**
   * @param {Element} host
   * @param {object} [opts]
   * @param {string} [opts.mood]          starting mood clip id (default 'idle')
   * @param {string} [opts.label]         accessible name; omit for decorative
   * @param {boolean|string[]} [opts.fidgets] idle surprises (default true), or only these clip ids
   * @param {boolean} [opts.calm]         fewer surprises
   * @param {(mood: string) => boolean} [opts.breaks] moods besides 'idle' with surprises, at the calm pace
   * @param {boolean} [opts.reducedMotion] force still poses (default: OS setting)
   * @param {() => object} [opts.context] the moment, for bitDirector.fits()
   * @param {(id: string) => void} [opts.onClip] told when a clip starts
   * @param {() => void} [opts.onWake] told when it starts playing again after a stop
   * @param {() => object|null} [opts.look] a look of its own (a try-on), read every frame; default the page's (useLook)
   * @param {boolean} [opts.home] its home always behind it (its room), not only while it sleeps
   * @param {object|(() => object|null)} [opts.director] its rhythm (bitDirector.createDirector) or a getter; default the classic
   */
  function mount(host, opts = {}) {
    const id = `bit-floor-${++uid}`;
    const { STAGE } = bit;
    const svg = el('svg', { viewBox: `${STAGE.x} ${STAGE.y} ${STAGE.w} ${STAGE.h}`, class: 'xbit' });
    if (opts.label) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', opts.label);
    } else {
      svg.setAttribute('aria-hidden', 'true');
    }
    const defs = el('defs', {});
    const cp = el('clipPath', { id });
    cp.appendChild(el('rect', { x: STAGE.x, y: STAGE.y, width: STAGE.w, height: 11 - STAGE.y }));
    defs.appendChild(cp);
    const stage = el('g', {});
    svg.append(defs, stage);
    host.appendChild(svg);

    const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const state = {
      mood: bit.clip(opts.mood) ? opts.mood : 'idle',
      current: null, index: 0, timer: /** @type {ReturnType<typeof setTimeout> | 0} */ (0), idleTimer: /** @type {ReturnType<typeof setTimeout> | 0} */ (0), recent: [], pokes: 0, tint: null, running: false,
      pageVisible: typeof document === 'undefined' || !document.hidden,
      inView: true,
      held: false,
      pace: 'live',
      resolveReact: null,
      shown: null,
      drawn: 0,
      sign: null, // what it has to tell (bit-signs.js signal()), or null
    };

    const reduced = () => (opts.reducedMotion != null ? !!opts.reducedMotion : !!(motionQuery && motionQuery.matches));
    const rhythm = () => (typeof opts.director === 'function' ? opts.director() : opts.director) || director()?.CLASSIC || null;

    function draw(c, i) {
      const { layers } = bit.renderFrame(c, i, { tint: state.tint, look: opts.look ? opts.look() : pageLook, home: opts.home === true, signal: state.sign });
      state.shown = c;
      state.drawn = i;
      const groups = layers.map((l) => {
        const g = el('g', {});
        const tr = bit.transformAttr(l.transform);
        if (tr) g.setAttribute('transform', tr);
        for (const p of bit.paths(l.rects)) {
          const path = el('path', { d: p.d, fill: p.fill });
          if (p.o < 1) path.setAttribute('opacity', p.o);
          g.appendChild(path);
        }
        if (!l.clipFloor) return g;
        const wrap = el('g', { 'clip-path': `url(#${id})` });
        wrap.appendChild(g);
        return wrap;
      });
      stage.replaceChildren(...groups);
    }

    function clearTimers() {
      clearTimeout(state.timer);
      clearTimeout(state.idleTimer);
      state.timer = 0;
      state.idleTimer = 0;
    }

    function finishReact() { const done = state.resolveReact; state.resolveReact = null; if (done) done(); }

    // Between clips off the live pace: the mood's clearest frame, or asleep its sleeping pose.
    function rest() {
      const c = bit.clip(state.pace === 'asleep' && bit.clip('sleep') ? 'sleep' : state.mood);
      draw(c, stillIndex(c));
    }

    // fidgets: false none, an array of clip ids only those (the clock's calm Bit), else the rhythm's pick.
    function scheduleIdle() {
      clearTimeout(state.idleTimer);
      const d = director();
      const pace = rhythm();
      const busy = state.mood !== 'idle';
      if (!d || !pace || !state.running || reduced() || opts.fidgets === false || (busy && !opts.breaks?.(state.mood))) return;
      const ctx = () => (opts.context ? opts.context() : {});
      const gap = d.idleGap(pace, state.pace, ctx(), opts.calm || busy);
      if (!gap) return;
      state.idleTimer = setTimeout(() => {
        if (state.current && state.current.kind !== 'mood') return;
        const next = d.idleFidget(pace, ctx(), state.recent, opts.fidgets);
        if (next) play(next);
      }, gap);
    }

    function step() {
      const c = state.current;
      draw(c, state.index);
      if (reduced()) return;
      state.timer = setTimeout(() => {
        state.index += 1;
        if (state.index < c.frames.length) return step();
        if (c.kind === 'mood') {
          state.index = 0;
          return step();
        }
        finishReact();
        start(bit.clip(state.mood));
      }, c.frames[state.index].ms);
    }

    function start(c) {
      clearTimeout(state.timer);
      state.current = c;
      state.index = 0;
      if (opts.onClip) opts.onClip(c.id);
      if (reduced()) {
        draw(c, stillIndex(c));
        if (c.kind !== 'mood') state.timer = setTimeout(() => (finishReact(), start(bit.clip(state.mood))), bit.duration(c));
        return;
      }
      // Held, a reaction waits as the current clip and shows the rest pose, never its first frame.
      // A calm loop (bit-clips-move.js 'code', 'gamer') plays on the slow and game paces too.
      if (!state.running || (c.kind === 'mood' && state.pace !== 'live' && !(c.calm && /^(slow|game)$/.test(state.pace)))) {
        rest();
        if (state.running) scheduleIdle();
        return;
      }
      step();
      if (c.kind === 'mood') scheduleIdle();
    }

    function play(clipId) {
      const c = bit.clip(clipId);
      if (!c) return Promise.resolve();
      if (c.kind === 'mood') {
        setMood(clipId);
        return Promise.resolve();
      }
      finishReact();
      state.recent.push(c.id);
      if (state.recent.length > 12) state.recent.shift();
      return new Promise((resolve) => {
        state.resolveReact = resolve;
        start(c);
      });
    }

    function setMood(mood, tint) {
      if (!bit.clip(mood)) return;
      state.tint = tint || null;
      const same = state.mood === mood;
      state.mood = mood;
      if (same && state.current && state.current.kind === 'mood') return;
      finishReact();
      start(bit.clip(mood));
    }

    function poke() {
      const order = bit.POKES;
      return play(order[state.pokes++ % order.length]);
    }

    function updateRunning() {
      const should = state.pageVisible && state.inView && !state.held;
      if (should === state.running) return;
      state.running = should;
      if (!should) {
        clearTimers();
        if (state.current && state.current.kind !== 'mood') rest();
        return;
      }
      start(state.current && state.current.kind !== 'mood' ? state.current : bit.clip(state.mood));
      if (opts.onWake) opts.onWake();
    }

    function setPace(name) {
      const next = (director()?.PACES || ['live', 'still']).includes(name) ? name : 'live';
      if (next === state.pace) return;
      const was = state.running;
      state.pace = next;
      state.held = next === 'still';
      updateRunning();
      // A reaction playing ends into the new pace by itself; a mood starts again in it.
      if (was && state.running && (!state.current || state.current.kind === 'mood')) {
        clearTimers();
        start(bit.clip(state.mood));
      }
    }

    const onVisibility = () => {
      state.pageVisible = !document.hidden;
      updateRunning();
    };
    const onMotion = () => start(state.current || bit.clip(state.mood));
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            state.inView = entries.some((e) => e.isIntersecting);
            updateRunning();
          })
        : null;
    if (io) io.observe(svg);
    state.running = state.pageVisible && state.inView;
    start(bit.clip(state.mood));

    const api = {
      element: svg,
      setMood,
      play,
      poke,
      hold(held) {
        setPace(held ? 'still' : 'live');
      },
      setPace,
      get pace() { return state.pace; },
      /** Plays now: shown, on screen and not held. */
      get running() { return state.running; },
      get mood() { return state.mood; },
      get clip() { return state.current ? state.current.id : null; },
      /** What it has to tell (bit-signs.js signal(kind)), or null for none: its antenna and its computer's
       *  screen show it at once, on every frame. */
      sign(next) {
        state.sign = next && typeof next.tip === 'string' && Array.isArray(next.screen) ? next : null;
        if (state.shown) draw(state.shown, state.drawn || 0);
      },
      /** Draws the frame on screen again: after the look changed. */
      refresh() {
        if (state.shown) draw(state.shown, state.drawn || 0);
      },
      destroy() {
        clearTimers();
        finishReact();
        state.running = false;
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
        if (motionQuery && motionQuery.removeEventListener) motionQuery.removeEventListener('change', onMotion);
        if (io) io.disconnect();
        svg.remove();
        live.delete(api);
      },
    };
    live.add(api);
    return api;
  }

  return { mount, stillIndex, useLook, look: () => pageLook };
});

// ---- bit-clips-move.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else if (root.Xenon?.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon = root.Xenon || {};
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* Bit on the move: the loops it plays while it walks somewhere and when it sits down there.
   * Same data shape as bit-clips.js. The body never changes, so a step is a bob and a lean;
   * the walk itself is the place moving the Bit (bit-companion/desk.js), and a Bit going left
   * is the same clip mirrored by its place. Every loop faces right. A clip on its way somewhere is
   * `travel`: its prop stays behind, and on a ride a step is a glide (bit.js).
   * And the loops it rests in at its own desk (bit-companion/moments.js): coding while Claude Code or Codex
   * work, gaming while the person plays, and waiting there while it has something to tell (bit-signs.js:
   * its screen shows what, its antenna pulses in that colour). */

  const P = (fill, cells, opts) => Object.freeze({ fill, cells, attach: false, back: true, ...opts });
  const PARTS = Object.freeze({
    // Dust kicked up behind a step, on the floor line.
    dust: P('#a6b1ad', [[0, 0], [1, -1], [2, 0]], { opacity: 0.55 }),
    // Its own computer, on a little desk beside it: the monitor and the desk stay put while it bobs; one cell
    // of code at a time, and a hand that types.
    deskMonitor: P('#6b7686', [[10, 1, 5], [10, 6, 5], [10, 2, 1, 4], [14, 2, 1, 4]], { attach: false }),
    deskScreen: P('#14202c', [[11, 2, 3, 4]], { attach: false }),
    deskStand: P('#6b7686', [[12, 7]], { attach: false }),
    desk: P('#9a7650', [[10, 8, 5], [10, 9, 1, 2], [14, 9, 1, 2]], { attach: false }),
    handIn: P('body', [[10, 7]]),
    handOut: P('body', [[10, 7, 2, 1]]),
    codeA: P('#b4a0ff', [[0, 0]], { attach: false }),
    codeB: P('#6ee787', [[0, 0]], { attach: false }),
    codeC: P('#7dd3fc', [[0, 0]], { attach: false }),
    cursor: P('#f0f3f1', [[0, 0]], { attach: false }),
    // Bits of code that pop out of the top of the screen and float away: { } 1 0.
    bitOpen: P('#b4a0ff', [[1, 0], [0, 1], [1, 2]], { attach: false }),
    bitClose: P('#b4a0ff', [[0, 0], [1, 1], [0, 2]], { attach: false }),
    bitOne: P('#6ee787', [[0, 0], [1, 0, 1, 3]], { attach: false }),
    bitZero: P('#7dd3fc', [[0, 0, 3], [0, 2, 3], [0, 1], [2, 1]], { attach: false }),
    // The little game on its screen while the person plays: its ship, the one it shoots at, the shot.
    gameShip: P('#6ee787', [[0, 0]], { attach: false }),
    gameFoe: P('#ff5a6e', [[0, 0]], { attach: false }),
    gameShot: P('#ffe58a', [[0, 0]], { attach: false }),
  });

  const F = (ms, props) => Object.freeze({ ms, ...props });
  const SIGN = ['sign', 'armR'];
  // At its computer: the screen fills with code one cell at a time, a cursor blinking where the next goes.
  const PC = ['deskMonitor', 'deskScreen', 'deskStand', 'desk'];
  const CODE = [['codeA', 11, 2], ['codeA', 12, 2], ['codeB', 12, 3], ['codeB', 13, 3], ['codeC', 12, 4], ['codeB', 13, 4], ['codeC', 11, 5], ['codeC', 12, 5]];
  const typed = (n, blink, hand = 'handIn') => [...PC, hand, ...CODE.slice(0, n), ...(blink && n < CODE.length ? [['cursor', ...CODE[n].slice(1)]] : [])];
  // One bit of code out of the screen every third frame: it rises above the monitor and fades in four frames.
  const BITS = ['bitOpen', 'bitOne', 'bitClose', 'bitZero'];
  const FADE = [1, 0.8, 0.55, 0.3];
  const popped = (i) => [1, 4, 7, 10].flatMap((at, k) => {
    const age = i - at;
    return age >= 0 && age < FADE.length ? [[BITS[k], k % 2 ? 12 : 10, -2 - age, FADE[age]]] : [];
  });
  // The game: its ship along the bottom of the screen, the foe along the top, a shot between them; a hit
  // sends a star out of the screen.
  const SHIP = [12, 11, 11, 12, 13, 13, 12, 12];
  const FOE = [11, 12, 13, 13, 12, 12, 0, 0];
  const game = (i) => [...PC, 'gamepad', ['gameShip', SHIP[i], 5],
    ...(FOE[i] ? [['gameFoe', FOE[i], 2]] : []), ...(i % 3 === 1 ? [['gameShot', SHIP[i], 4]] : i % 3 === 2 ? [['gameShot', SHIP[i - 1], 3]] : []),
    ...(i === 6 ? [['star', 10, -3, 1]] : i === 7 ? [['star', 10, -4, 0.5]] : [])];
  // The screen's cells, where a sign shows while it sits here (bit-signs.js SCREEN, bit.js).
  const SCREEN = Object.freeze({ x: 11, y: 2, w: 3, h: 4 });
  const DESK = ['hand', 'prop']; // the desk stands where Bit holds things, and where a lantern would
  const step = (ms, lift, extra = {}) => [
    F(ms, { eyes: 'right', sx: 1.03, sy: 0.97, ...extra }),
    F(ms, { eyes: 'right', dy: -lift, ...extra, ex: [...(extra.ex || []), ['dust', -3, 10, 0.5]] }),
  ];

  const MOVES = [
    { id: 'walk', travel: true, frames: [...step(170, 0.5), ...step(170, 0.5, { mouth: 'smile' })] },
    { id: 'run', travel: true, frames: [...step(110, 1, { mouth: 'open' }), ...step(110, 1, { mouth: 'open', brows: 'up' })] },
    // Carrying news: the sign held up while it walks.
    { id: 'walkSign', travel: true, takes: ['hand'], frames: [...step(190, 0.5, { ex: SIGN }), ...step(190, 0.5, { mouth: 'smile', ex: SIGN })] },
    {
      id: 'sit',
      frames: [
        F(1700, { dy: 1, sx: 1.04, sy: 0.92 }),
        F(1500, { dy: 1, sx: 1.03, sy: 0.94, eyes: 'left' }),
        F(110, { dy: 1, sx: 1.04, sy: 0.92, eyes: 'blink' }),
        F(1600, { dy: 1, sx: 1.04, sy: 0.92 }),
      ],
    },
    // At its own computer while Claude Code or Codex work (bit-companion/moments.js): it types, reads, thinks.
    // calm: it plays on the slow pace too, at about three frames a second (bit-player.js).
    {
      id: 'code',
      calm: true,
      screen: SCREEN,
      takes: DESK,
      frames: [
        ...CODE.map((_, i) => F(260, { eyes: 'right', ex: [...typed(i, i % 2 === 0, i % 2 ? 'handOut' : 'handIn'), ...popped(i)] })),
        F(900, { eyes: 'right', mouth: 'smile', ex: [...typed(CODE.length), ...popped(8)] }),
        F(110, { eyes: 'blink', ex: [...typed(CODE.length), ...popped(9)] }),
        F(800, { eyes: 'up', ex: [...typed(CODE.length), ...popped(10)] }),
        F(500, { eyes: 'right', ex: [...typed(0, true), ...popped(11)] }),
      ],
    },
    // Gaming beside the person while a game runs, pad in hand, a little game on its screen. Calm too.
    {
      id: 'gamer',
      calm: true,
      screen: SCREEN,
      takes: DESK,
      frames: [
        ...SHIP.map((_, i) => F(i >= 6 ? 420 : 260, { eyes: 'right', mouth: i >= 6 ? 'smile' : 'flat', dy: i % 2 ? 0.3 : 0, ex: game(i) })),
        F(110, { eyes: 'blink', ex: game(0) }),
        F(600, { eyes: 'wide', ex: game(0) }),
      ],
    },
    // At its computer with something to tell: hands still on the desk, it looks at you, then at the screen
    // that says what, while its antenna pulses slowly in the sign's colour (a frame's `tip`, bit.js).
    {
      id: 'tell',
      calm: true,
      screen: SCREEN,
      takes: DESK,
      frames: [
        F(800, { mouth: 'smile', tip: 1, ex: [...PC, 'handIn'] }),
        F(800, { mouth: 'smile', tip: 0.4, ex: [...PC, 'handIn'] }),
        F(800, { eyes: 'right', tip: 1, ex: [...PC, 'handIn'] }),
        F(700, { eyes: 'right', tip: 0.4, ex: [...PC, 'handIn'] }),
        F(110, { eyes: 'blink', tip: 0.4, ex: [...PC, 'handIn'] }),
        F(800, { mouth: 'smile', tip: 1, ex: [...PC, 'handIn'] }),
        F(800, { mouth: 'smile', tip: 0.4, ex: [...PC, 'handIn'] }),
      ],
    },
  ].map((c) => ({ kind: 'mood', loop: true, tint: 'idle', ...c }));

  // Turning round: Bit narrows to a sliver, its place mirrors it, and it opens up the other way.
  const TURNS = [
    { id: 'turn', travel: true, frames: [F(80, { sx: 0.55, eyes: 'open' }), F(80, { sx: 0.15, eyes: 'open' })] },
  ].map((c) => ({ kind: 'react', ...c }));

  return { PARTS, CLIPS: Object.freeze([...MOVES, ...TURNS]) };
});

// ---- bit-signs.js
;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitSigns = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  // What the person's own Bit has to tell, never held up in its hand: the light on its antenna takes the
  // sign's colour, and on the screen of its little computer a picture says what it is (a check when
  // Claude Code or Codex finished, a "!" while one asks, a clock before an event, a bell when a timer
  // rang, a floppy disk for a full disk). Bit sits at that computer while it has something to tell
  // (moments.js rest() 'tell'); away from it only the antenna says it. Drawn by the engine with the body
  // (bit.js renderFrame `signal`): the same on the dashboard (js/bit-companion/signs.js), the desktop Bit
  // (desk-frames.js) and a widget's Bit (the Bit kit, from the SDK `bit` stream's `signal`).

  // The computer's screen on the stage (bit-clips-move.js deskScreen): three cells wide, four tall. Its
  // pictures are twice as fine as Bit, like what it wears: two letters to a cell.
  const SCREEN = Object.freeze({ x: 11, y: 2, w: 3, h: 4 });
  const DOT = 0.5;
  const INK = Object.freeze({ G: '3fd16b', Y: 'ffd23f', W: 'f2f4f7', B: '4a90e2', O: 'f5b83d', R: 'ff5a4d' });
  const SIGNS = Object.freeze({
    done: { tip: INK.G, screen: ['......', '.....G', '....GG', 'G..GG.', 'GGGG..', '.GG...', '......', '......'] },
    ask: { tip: INK.Y, screen: ['..YY..', '..YY..', '..YY..', '..YY..', '..YY..', '......', '..YY..', '..YY..'] },
    soon: { tip: INK.B, screen: ['......', '.WWWW.', 'WWBWWW', 'WWBWWW', 'WWBBBW', 'WWWWWW', '.WWWW.', '......'] },
    bell: { tip: INK.O, screen: ['..OO..', '.OOOO.', '.OOOO.', '.OOOO.', '.OOOO.', 'OOOOOO', '..OO..', '......'] },
    disk: { tip: INK.R, screen: ['......', 'RRWWR.', 'RRWWRR', 'RRRRRR', 'RWWWWR', 'RWRRWR', 'RWWWWR', '......'] },
  });
  const KINDS = Object.freeze(Object.keys(SIGNS));

  /** The screen's picture, squares of DOT cells { x, y, hex } from its top-left; [] for none or an unknown
   *  kind. The whole shape in its first colour, then the others over it, so no hairline shows between two. */
  function cells(kind) {
    const rows = Object.hasOwn(SIGNS, kind) ? SIGNS[kind].screen : [];
    const dots = rows.flatMap((row, y) => [...row].flatMap((ch, x) => (INK[ch] ? [{ x: x * DOT, y: y * DOT, hex: INK[ch] }] : [])));
    const first = dots[0]?.hex;
    return [...dots.map((d) => ({ ...d, hex: first })), ...dots.filter((d) => d.hex !== first)];
  }

  /** The antenna's colour for a sign ('rrggbb'), '' for none. */
  const tip = (kind) => (Object.hasOwn(SIGNS, kind) ? SIGNS[kind].tip : '');

  /** What bit.js renderFrame draws for a sign: { kind, tip, dot, screen } in stage cells; null for none. */
  function signal(kind) {
    if (!Object.hasOwn(SIGNS, kind)) return null;
    const screen = cells(kind).map((c) => ({ x: SCREEN.x + c.x, y: SCREEN.y + c.y, hex: c.hex }));
    return Object.freeze({ kind, tip: tip(kind), dot: DOT, screen });
  }

  return Object.freeze({ SCREEN, DOT, KINDS, cells, tip, signal });
});

// ---- kit-api.js
'use strict';
// The end of the Bit kit (server/bit/kit.js puts the engine before it): what a widget
// calls to draw the person's own Bit from the SDK `bit` stream. Never loaded by the
// dashboard. A widget copies the kit into its package (the frame runs no outside script):
//
//   const bit = XenonBit.mount(document.getElementById('bit'), { label: 'Bit' });
//   // on every `data` message of the `bit` stream, and on `theme`:
//   bit.set(m.data, { light: theme.appearance === 'light' });
//
// Not hatched yet: the egg. A move played on the dashboard (data.played) plays here too, and the
// sign of the moment (data.signal) lights its antenna and, at its computer, fills its screen; `signs: false`
// leaves it to you. What it does at rest on the dashboard (data.doing: 'code' at its computer while
// Claude Code or Codex work, 'gamer' while the person plays, 'tell' at its computer with a sign, 'listen',
// 'think' and 'talk' while the person talks with Bit) it does here too.
// `XenonBit.signs(player)` puts the same sign on a Bit drawn without mount, from its own
// player (the Maker's Bit layer).
// Its home (a worn item of place 'home') shows while it sleeps; `home: true` keeps it behind Bit always.
// `classic: true` draws the classic Bit with its own rhythm, as the app does where the person
// chose the classic Bit (data.everywhere === false).
(() => {
  const X = globalThis.Xenon;
  const BACKGROUND = { dark: '#15191c', light: '#f4f6f5' };
  const RESTS = ['idle', 'code', 'gamer', 'tell', 'listen', 'think', 'talk']; // bit-companion/moments.js

  /** The sign of the moment (shared/src/bit-signs.js) on the antenna and screen of `player`'s Bit (a bitPlayer). */
  function signer(player) {
    const S = X.bitSigns;
    let kept = '';
    return (kind) => {
      const next = S?.KINDS.includes(kind) ? kind : '';
      if (next !== kept) player.sign(next ? S.signal(next) : null);
      kept = next;
    };
  }

  function mount(host, opts = {}) {
    let look = null;
    let director = null;
    let seen = 0;
    let key = '';
    const player = X.bitPlayer.mount(host, {
      label: opts.label, mood: 'egg', look: () => look, director: () => director, home: opts.home === true,
    });
    const sign = opts.signs === false ? () => {} : signer(player);

    function set(data, { light = false, classic = false } = {}) {
      if (data?.ok !== true) return;
      if (data.hatched !== true || !data.genes) {
        look = null;
        key = '';
        player.setMood('egg');
        sign('');
        return;
      }
      const next = JSON.stringify([data.genes, data.worn, data.items, light, classic === true]);
      if (next !== key) {
        key = next;
        X.bitWardrobe.addItems(data.items); // the hub's items it wears, each checked again by the wardrobe
        look = classic === true ? null
          : X.bitLook.lookOf(data.genes, { worn: X.bitWardrobe.outfit(data.worn || []), background: light ? BACKGROUND.light : BACKGROUND.dark });
        director = X.bitDirector.createDirector(data.genes);
        if (player.mood === 'egg') player.setMood('idle');
        player.refresh();
      }
      sign(data.signal);
      // Waiting at its computer to tell something: with the signs left to the widget, it just rests.
      const doing = data.doing === 'tell' && opts.signs === false ? 'idle' : data.doing;
      const rest = RESTS.includes(doing) && X.bit.clip(doing) ? doing : null;
      if (rest && rest !== player.mood && RESTS.includes(player.mood)) player.setMood(rest);
      const p = data.played;
      if (p && p.at > seen) {
        // The first answer only says where things stand: a move from before is not replayed.
        if (seen) player.play(p.clip);
        seen = p.at;
      } else if (!seen) seen = 1;
    }

    return { set, play: (clip) => player.play(clip), destroy: () => player.destroy() };
  }

  globalThis.XenonBit = { mount, signs: signer, clips: () => X.bit.clips.map((c) => c.id) };
})();
