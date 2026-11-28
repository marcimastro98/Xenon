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
  const A = (fill, cells, opts) => P(fill, cells, { attach: true, ...opts });
  const INK = '#3b4250';
  const STEEL = '#a6b1ad';
  const PAPER = '#f0f3f1';
  const CARD = '#c08a5b';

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
    // Held things move with Bit (A); things in the world stay put (P).
    fanA: A(STEEL, [[10, 6], [11, 4, 1, 2], [12, 3, 1, 2]]),
    fanB: A(STEEL, [[10, 6], [11, 6, 1, 2], [12, 6, 1, 2]]),
    guitar: A('#ff5a6e', [[1, 7, 3, 2], [2, 9]]),
    neck: A(CARD, [[4, 7], [5, 6], [6, 5], [7, 4], [8, 3]]),
    lid: A(INK, [[3, 7, 6, 2]]),
    lidMark: A('accent', [[5, 7, 2, 1]], { opacity: 0.9 }),
    keys: A(STEEL, [[2, 9, 8, 1]]),
    check: P('#7be38f', [[10, 0], [11, 1], [12, 0], [13, -1], [14, -2]]),
    signPost: A(CARD, [[11, 0, 1, 5]]),
    signBoard: A(PAPER, [[9, -3, 5, 3]]),
    signLines: A(STEEL, [[10, -2, 3, 1]]),
    watch: A('#ffd75e', [[0, 6]]),
    box: P(CARD, [[0, 0, 3, 3]]),
    tape: P(PAPER, [[1, 0, 1, 3]]),
    wrenchA: A(STEEL, [[10, 5], [11, 4], [12, 3], [12, 2], [13, 3]]),
    wrenchB: A(STEEL, [[10, 5], [11, 5], [12, 5], [13, 4], [13, 6]]),
    gift: P('accent', [[3, 8, 6, 3]]),
    ribbon: P('#ffd75e', [[5, 8, 2, 3], [3, 9, 6, 1]]),
    giftLid: P('accent', [[2, 7, 8, 1]]),
    spk: P('#ffe58a', [[1, 0], [0, 1, 3], [1, 2]]),
    glass: A('#7dd3fc', [[10, 5, 2, 3]], { opacity: 0.85 }),
    glassUp: A('#7dd3fc', [[8, 6, 2, 2]], { opacity: 0.85 }),
    cone: A(CARD, [[10, 6, 1, 2]]),
    scoop: A('#ff8fa3', [[10, 4, 2, 2]]),
    snowBase: P(PAPER, [[11, 8, 3, 3]]),
    snowHead: P(PAPER, [[11.5, 6, 2, 2]]),
    snowFace: P(INK, [[12, 6.5, 0.5, 0.5], [13, 6.5, 0.5, 0.5]]),
    snowNose: P('#ff9f43', [[13.5, 7, 0.8, 0.5]]),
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
  const lap = ['lid', 'lidMark', 'keys'];
  const sign = ['signPost', 'signBoard', 'signLines', 'armR'];
  const pad = ['controller', 'pad', 'btnA', 'btnB'];
  const gift = (lidDy, o = 1) => [['gift', 0, 0, 1], ['ribbon', 0, 0, 1], ['giftLid', 0, lidDy, o]];
  const sparks = (n) => [[1, -4], [5, -5], [9, -4]].slice(0, n).map(([x, y]) => ['spk', x, y, 1]);
  const box = (y) => [['box', 4.5, y, 1], ['tape', 4.5, y, 1]];

  const REACT = [
    { id: 'fanSelf', frames: held(8, 180, (i) => ({ tint: 'hot', eyes: 'squint', mouth: 'open', ex: [i % 2 ? 'fanB' : 'fanA', ['sweat', -9, i % 2, 1]] })) },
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
      frames: [
        F(300, { eyes: 'down', ex: pad }),
        F(200, { dy: 1, eyes: 'squint', brows: 'angry', ex: pad }),
        F(700, { eyes: 'squint', brows: 'angry', mouth: 'flat', ex: pad }),
        F(300, { eyes: 'wink', mouth: 'grin', ex: pad }),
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
      frames: held(8, 200, (i) => ({
        dy: i % 2,
        eyes: i % 4 < 2 ? 'happy' : 'squint',
        mouth: i % 4 < 2 ? 'grin' : 'open',
        ex: ['guitar', 'neck', i % 2 ? 'armROut' : 'armR', ['note', i % 2 ? 12 : 11, -3 - (i % 3), 1]],
      })),
    },
    {
      id: 'laptop',
      frames: [
        F(300, { eyes: 'down', ex: lap }),
        ...held(6, 160, (i) => ({ eyes: 'down', dy: i % 2 ? 0.3 : 0, ex: [...lap.slice(0, i % 3 ? 1 : 2), 'keys'] })),
        F(500, { eyes: 'up', mouth: 'flat', ex: lap }),
      ],
    },
    { id: 'allDone', frames: [F(200, { dy: 1, eyes: 'happy' }), F(800, { eyes: 'wink', mouth: 'grin', ex: ['armR', 'check'] }), F(300, { mouth: 'smile', ex: [['check', 0, 0, 0.6]] })] },
    {
      id: 'sign',
      frames: [F(160, { eyes: 'up', ex: [['signBoard', 0, 3, 0.4], 'signPost', 'armR'] }), F(900, { eyes: 'right', mouth: 'open', ex: sign }), F(400, { eyes: 'open', mouth: 'smile', ex: sign })],
    },
    {
      id: 'watch',
      frames: [
        F(400, { eyes: 'left', ex: ['armLOut', 'watch'] }),
        F(300, { eyes: 'down', ex: ['armLOut', 'watch'] }),
        F(500, { eyes: 'wide', mouth: 'open', ex: ['armLOut', 'watch', ['exclaim', -2, -3, 1]] }),
        F(300, { eyes: 'open', mouth: 'flat' }),
      ],
    },
    {
      id: 'catchBox',
      frames: [
        F(200, { eyes: 'up', ex: box(-5) }),
        F(140, { eyes: 'up', mouth: 'open', ex: ['armsUp', ...box(-3)] }),
        F(160, { sy: 0.92, eyes: 'squint', ex: ['armsUp', ...box(-1.5)] }),
        F(600, { eyes: 'happy', mouth: 'smile', ex: ['armsUp', ...box(-1)] }),
      ],
    },
    { id: 'wrench', frames: [...held(6, 180, (i) => ({ eyes: 'squint', mouth: 'flat', ex: [i % 2 ? 'wrenchB' : 'wrenchA'] })), F(500, { eyes: 'happy', mouth: 'smile', ex: ['wrenchA', 'spark'] })] },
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
      frames: [
        F(300, { eyes: 'right', ex: ['glass'] }),
        F(200, { eyes: 'open', ex: ['armR', 'glassUp'] }),
        ...held(3, 260, (i) => ({ eyes: 'blink', mouth: 'none', dy: i === 1 ? 0.3 : 0, ex: ['armR', 'glassUp'] })),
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
      id: 'icecream', when: { hot: true },
      frames: [
        F(400, { eyes: 'right', ex: ['cone', 'scoop'] }),
        ...held(4, 220, (i) => ({ eyes: 'happy', mouth: i % 2 ? 'open' : 'smile', ex: ['cone', 'scoop', ...(i % 2 ? ['tongue'] : [])] })),
        F(600, { eyes: 'happy', mouth: 'smile', ex: ['cone', ['scoop', 0, 0.5, 1]] }),
      ],
    },
    {
      id: 'snowman', when: { weather: ['snow'] },
      frames: [
        F(400, { eyes: 'right', ex: ['scarf', 'snowBase'] }),
        F(400, { eyes: 'right', ex: ['scarf', 'snowBase', 'snowHead'] }),
        F(300, { eyes: 'right', mouth: 'open', ex: ['scarf', 'snowBase', 'snowHead', 'snowFace'] }),
        F(1000, { eyes: 'happy', mouth: 'grin', ex: ['scarf', 'snowBase', 'snowHead', 'snowFace', 'snowNose'] }),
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
