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
