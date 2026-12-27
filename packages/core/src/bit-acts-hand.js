;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-acts-kit.js') : root.Xenon.bitActsKit);
  if (node) module.exports = mod;
  else if (root.Xenon.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (kit) => {
  'use strict';

  const { F, times, act, snowing, wind } = kit;

  /* The acts of what Bit holds, rides and lives in (bit-acts-kit.js says what an act is). */

  // A biscuit in the mug: the first dip is perfect, the second one is one too many.
  const steamAt = (i) => [['steam', 10.5, 2.5 - (i % 3), 0.8], ['steam', 12, 2 - ((i + 1) % 3), 0.6]];
  const dip = (part, y, ms, f) => F(ms, { eyes: 'right', ...f, ex: [[part, 10.5, y], 'mug'] });
  const mug = act('mug', [
    F(300, { eyes: 'right', ex: ['mug', ...steamAt(0)] }), dip('cookie', -1, 250), dip('cookie', 1, 150), dip('cookie', 2.5, 350, { mouth: 'low' }), dip('cookie', 0, 180),
    times(3, (i) => F(150, { eyes: 'happy', mouth: i % 2 ? 'open' : 'smile', ex: ['mug', [i ? 'cookieBit' : 'cookie', 7.5, 6]] })),
    dip('cookieBit', 0, 180), dip('cookieBit', 2.5, 500, { mouth: 'low' }),
    F(130, { eyes: 'wide', mouth: 'open', ex: ['mug', 'splashMug', ['cookieHalf', 10.5, 0]] }),
    F(700, { eyes: 'right', mouth: 'low', brows: 'up', ex: ['mug', 'ripple', ['cookieHalf', 10.5, 0]] }),
    F(500, { eyes: 'down', mouth: 'sad', ex: ['mug', 'ripple'] }),
    F(250, { eyes: 'right', mouth: 'smile', ex: ['mug', ['exclaim', -1, -3, 1]] }),
    times(3, (i) => F(200, { eyes: 'blink', mouth: 'low', dx: i % 2 ? 0.5 : 0, ex: [['mug', -3, 1]] })),
    F(1000, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['mug', ...steamAt(1)] }),
  ], { takes: ['hand'] });

  // A picture of you, and of itself: the flash, the paper comes out, it clears up.
  const camera = act('camera', [
    F(350, { eyes: 'open', mouth: 'smile', ex: ['camera', 'armL'] }),
    F(500, { eyes: 'none', mouth: 'low', ex: ['cameraUp', 'armsUp'] }), F(250, { eyes: 'none', mouth: 'low', dx: 0.5, ex: ['cameraUp', 'armsUp'] }), F(250, { eyes: 'none', mouth: 'low', dx: -0.5, ex: ['cameraUp', 'armsUp'] }),
    F(80, { eyes: 'none', mouth: 'low', ex: ['cameraUp', 'armsUp', 'flash', 'flashFar'] }), F(120, { eyes: 'none', mouth: 'low', ex: ['cameraUp', 'armsUp', 'flash'] }), F(250, { eyes: 'none', mouth: 'smile', ex: ['cameraUp', 'armsUp'] }),
    F(400, { eyes: 'right', mouth: 'low', ex: ['photo'] }),
    times(4, (i) => F(130, { eyes: 'right', mouth: 'whistle', dy: i % 2 ? -0.5 : 0, ex: ['photo'] })),
    F(500, { eyes: 'right', mouth: 'low', ex: ['photo', 'photoMid'] }), F(400, { eyes: 'wide', mouth: 'open', ex: ['photo', 'photoBit'] }),
    F(1300, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['photo', 'photoBit', 'armL', ['twinkle', 11, -1.5]] }),
  ], { takes: ['hand'] });

  // Lick after lick it gets smaller; then only the stick. A new one, of course.
  const lick = (part) => [F(220, { eyes: 'right', mouth: 'smile', ex: [part] }), F(150, { eyes: 'happy', mouth: 'open', dx: 0.5, ex: [part, 'lick'] }), F(150, { eyes: 'happy', mouth: 'open', dx: 0.5, dy: -0.5, ex: [part, 'lick'] })];
  const lollipop = act('lollipop', [
    lick('lollipop'), lick('lolly2'), lick('lolly3'), F(200, { eyes: 'happy', mouth: 'smile', ex: ['lolly3'] }),
    F(700, { eyes: 'wide', mouth: 'low', ex: ['lollyStick'] }), F(600, { eyes: 'down', mouth: 'sad', ex: ['lollyStick'] }),
    F(150, { eyes: 'up', mouth: 'low', ex: ['lollyStick', ['twinkle', 9.5, 1]] }), F(150, { eyes: 'up', mouth: 'open', ex: ['lolly3', ['twinkle', 12, 0]] }), F(150, { eyes: 'wide', mouth: 'open', ex: ['lolly2', ['twinkle', 9, -1]] }),
    F(1000, { eyes: 'hearts', mouth: 'grin', ex: ['lollipop', 'armL', ['twinkle', 11, -2]] }),
  ], { takes: ['hand'] });

  // It opens its book and the story stands up: a castle, and who guards it.
  const DRAGON = [[8.5, 0], [6.5, -2], [4, -4], [1, -4], [-1.5, -3], [-2.5, -1.5]];
  const story = (ms, more, f) => F(ms, { eyes: 'none', mouth: 'none', ...f, ex: ['openBook', ...more] });
  const book = act('book', [
    F(300, { eyes: 'right', ex: ['book'] }), F(400, { eyes: 'down', mouth: 'none', ex: ['openBook'] }), F(300, { eyes: 'left', mouth: 'none', ex: ['openBook'] }), F(300, { eyes: 'right', mouth: 'none', ex: ['openBook'] }),
    F(150, { eyes: 'wide', mouth: 'none', ex: ['openBook', ['twinkle', 2, 5], ['twinkle', 8, 5]] }), F(180, { eyes: 'wide', mouth: 'none', ex: ['openBook', 'castleS'] }), story(400, ['castleL']),
    DRAGON.map(([x, y], i) => story(170, ['castleL', [i % 2 ? 'dragonA' : 'dragonB', x, y]])),
    times(3, (i) => story(170, ['castleL', ['dragonA', 9.5, i % 2 ? -1 : -1.5], ...(i ? [['fire', 7, -0.5 - (i % 2) * 0.5]] : [])])),
    story(170, ['castleL']), F(150, { eyes: 'wide', mouth: 'none', ex: ['openBook', 'castleS'] }), F(250, { eyes: 'wide', mouth: 'none', ex: ['openBook'] }),
    F(1000, { eyes: 'stars', mouth: 'smile', ex: ['book', 'armL'] }),
  ], { takes: ['hand'] });

  // A solo: the amplifier shakes, sparks fly, and it ends in the air.
  const solo = (i, ms, f) => F(ms, { dx: i % 2 ? 0.5 : 0, eyes: 'squint', mouth: 'open', ...f, ex: [i % 2 ? 'ampLoud' : 'amp', 'guitarPlay', ...(f?.ex || [])] });
  const NOTES = [[-2, 1], [10.5, 0], [-2, -2], [11.5, -3], [0, -4]];
  const guitar = act('guitar', [
    F(350, { eyes: 'down', mouth: 'low', ex: ['amp', 'guitarPlay'] }),
    times(5, (i) => solo(i, 170, { eyes: 'happy', mouth: 'smile', ex: [['note', NOTES[i][0], NOTES[i][1], 1]] })),
    times(7, (i) => solo(i, 100, { dy: i % 2 ? -0.5 : 0, ex: [['bolt', i % 2 ? 11.5 : 9.5, 2 - (i % 3)], ['bolt', i % 2 ? -2 : 0, -2 - (i % 2)], ['note', NOTES[i % 5][0], NOTES[i % 5][1], 1]] })),
    F(200, { sy: 0.88, eyes: 'squint', ex: ['amp', 'guitarPlay'] }), solo(1, 150, { dy: -2, dx: 0, eyes: 'happy', mouth: 'grin' }), solo(1, 250, { dy: -2, dx: 0, eyes: 'happy', mouth: 'grin', ex: [['bolt', 11.5, 1], ['bolt', -2, -3]] }),
    solo(0, 150, { sy: 0.88, eyes: 'happy', mouth: 'grin' }), F(1100, { eyes: 'shades', mouth: 'grin', ex: ['amp', 'guitarPlay', 'armL'] }),
  ], { takes: ['back', 'hand', 'prop'] });

  // The light comes on inside, and somebody comes out of it.
  const GHOST = [[10.5, 0], [8.5, -3], [5.5, -4.5], [2, -4.5], [-1, -3], [-2.5, 0], [-2.5, 2.5]];
  const night = (ms, f) => F(ms, { ...f, ex: ['nightMoon', 'glow', 'pumpkinLit', ...(f.ex || [])] });
  const pumpkin = act('pumpkin', [
    F(350, { eyes: 'right', ex: ['nightMoon', 'pumpkin'] }), night(100, { eyes: 'right' }), F(100, { eyes: 'right', ex: ['nightMoon', 'pumpkin'] }), night(500, { eyes: 'right', mouth: 'low' }),
    night(150, { eyes: 'right', mouth: 'low', ex: [['ghostS', 11, 1.5]] }), GHOST.map(([x, y], i) => night(170, { eyes: ['right', 'up', 'up', 'up', 'left', 'left', 'left'][i], mouth: i > 3 ? 'open' : 'low', ex: [[i % 2 ? 'ghostA' : 'ghostB', x, y]] })),
    night(130, { dy: -1.5, eyes: 'wide', mouth: 'open', ex: [['ghostA', -2.5, 2.5], ['exclaim', 10, -3, 1]] }),
    times(4, (i) => night(110, { dx: i % 2 ? 0.5 : 1, eyes: 'wide', mouth: 'wavy', ex: [['ghostB', -2.5, 2 + (i % 2) * 0.5]] })),
    night(1100, { eyes: 'happy', mouth: 'grin', ex: [['ghostA', -2.5, 2.5], ['heart', 10, -2, 1]] }),
  ], { takes: ['hand', 'prop'] });

  // One scoop, two, three, four: it leans, it leans... and it is a hat.
  const SCOOPS = ['scoopP', 'scoopG', 'scoopE', 'scoopC'];
  const tower = (n, lean = 0) => ['cone', ...SCOOPS.slice(0, n).map((s, k) => [s, 10 + lean * k, 3 - k * 2.2 + (k ? 0.2 : 0)])];
  const iceCream = act('iceCream', [
    F(300, { eyes: 'right', ex: tower(1) }),
    [2, 3, 4].map((n) => [F(130, { eyes: 'up', mouth: 'open', ex: [...tower(n - 1), [SCOOPS[n - 1], 10, -5]] }), F(280, { eyes: n > 2 ? 'wide' : 'happy', mouth: 'grin', sy: 0.97, ex: tower(n) })]).flat(),
    times(6, (i) => F(170, { eyes: 'up', mouth: 'wavy', dx: i % 2 ? 0 : 0.5, ex: tower(4, [0.15, -0.3, 0.15, -0.6, -0.9, -1.2][i]) })),
    F(110, { eyes: 'up', mouth: 'open', ex: [...tower(2), ['scoopC', 5, -4], ['scoopE', 8, -3]] }),
    F(130, { eyes: 'squint', mouth: 'open', sy: 0.92, ex: [...tower(2), 'meltP'] }),
    F(700, { eyes: 'wide', mouth: 'low', ex: [...tower(2), 'meltP'] }),
    times(2, (i) => F(200, { eyes: 'up', mouth: i ? 'smile' : 'open', ex: [...tower(2), 'meltP'] })),
    F(1100, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: [...tower(2), 'meltP', 'armL'] }),
  ], { takes: ['hand', 'head', 'prop'] });

  // An evening outside its home: a fire, something sweet on a stick, smoke from the chimney.
  const evening = (i, ms, f) => F(ms, { ...f, ex: [['chimneySmoke', 9.5 + (i % 3) * 0.5, -4.5 - (i % 2) * 0.5, [0.8, 0.6, 0.4][i % 3]], 'logs', i % 2 ? 'fireA' : 'fireB', ...(f.ex || [])] });
  const hut = act('hut', [
    F(350, { eyes: 'right', ex: ['logs'] }), F(150, { eyes: 'right', mouth: 'low', ex: ['logs', ['twinkle', 11, 7.5]] }), evening(0, 250, { eyes: 'wide', mouth: 'open' }),
    times(8, (i) => evening(i + 1, 220, { eyes: i % 4 === 3 ? 'blink' : 'right', mouth: 'smile', ex: ['marshRaw'] })),
    times(4, (i) => evening(i + 9, 220, { eyes: 'right', mouth: 'open', ex: ['marshDone', ['steam', 12, 2.5 - (i % 2), 0.8]] })),
    times(3, (i) => evening(i + 13, 170, { eyes: 'happy', mouth: i % 2 ? 'low' : 'open' })),
    evening(16, 1100, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['armL'] }),
  ], { home: true, takes: ['hand', 'prop', 'ride'] });

  // Down the slope, faster and faster, over the bump and on.
  const going = (name, from, y, i, reach) => {
    const at = (((from - i * 2) % reach) + reach) % reach;
    return [name, -2.5 + at, y, at < 1 || at > reach - 1 ? 0.5 : 1];
  };
  const down = (i, ms, f) => F(ms, { eyes: 'right', mouth: 'grin', ...f, ex: [going('snowPine', 12, 5, i, 13), going('snowPine', 5, 5, i, 13), ...wind(i), ...snowing(i * 2), 'slope', ...(f.ex || ['spray'])] });
  const sled = act('sled', [
    F(300, { eyes: 'right', ex: ['slope', ...snowing(0)] }), F(250, { dx: -0.5, eyes: 'squint', mouth: 'flat', ex: ['slope', 'armLOut', ...snowing(1)] }),
    times(7, (i) => down(i + 1, 130, { dx: i % 2 ? -0.5 : 0, ...(i > 3 && { ex: ['spray', 'armsUp'] }) })),
    down(8, 110, { eyes: 'wide', mouth: 'open', ex: [['bump', 8.5, 9.5], 'spray'] }), down(9, 130, { dy: -0.5, eyes: 'wide', mouth: 'open', ex: [['bump', 4, 9.5], 'armsUp'] }),
    down(10, 200, { dy: -1, eyes: 'happy', ex: [['bump', 1, 9.5], 'armsUp'] }), down(11, 130, { dy: -0.5, eyes: 'happy', ex: [['bump', -2.5, 9.5], 'armsUp'] }),
    times(4, (i) => down(i + 12, 130, { dx: i % 2 ? -0.5 : 0, eyes: 'happy', ex: ['spray', 'armsUp'] })),
    F(1000, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['slope', 'armR', ...snowing(12)] }),
  ], { takes: ['prop'] });

  // From one ramp to the other, a turn in the air at each end.
  const roll = (dx, dy, ms, f = {}) => F(ms, { dx, dy, eyes: dx < 0 ? 'left' : 'right', mouth: 'smile', ...f, ex: ['ramps', ...(f.ex || [])] });
  const turned = (dx) => [0.4, -1, 0.4].map((sx) => roll(dx, -1, 100, { sx, eyes: 'happy', mouth: 'grin', ex: ['armsUp'] }));
  const skateboard = act('skateboard', [
    F(300, { eyes: 'right', ex: ['ramps'] }), roll(-1, 0, 150, { eyes: 'right', sy: 0.94, ex: ['armLOut'] }), roll(0, 0, 110), roll(1, 0, 110), roll(1.5, -0.5, 110, { ex: ['armsOut'] }),
    turned(1.5), roll(1.5, -0.5, 110, { eyes: 'left' }), roll(1, 0, 110, { eyes: 'left', sy: 0.92, ex: [['skateSpark', 10, 9.5]] }), roll(0, 0, 100, { eyes: 'left' }), roll(-1, 0, 100), roll(-1.5, -0.5, 110, { ex: ['armsOut'] }),
    turned(-1.5), roll(-1.5, -0.5, 110, { eyes: 'right' }), roll(-1, 0, 110, { eyes: 'right', sy: 0.92, ex: [['skateSpark', 0, 9.5]] }), roll(0, 0, 130, { eyes: 'happy', mouth: 'grin' }),
    roll(0, 0, 1000, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['armR'] }),
  ], { takes: ['prop'] });

  // The light goes out, and Bit does not like the dark: the fireflies come and lend it theirs.
  const FLIES = [[-2.5, -3], [0, -4.5], [4, -4], [8.5, -4.5], [13, -3], [-2, 1]];
  const flies = (i, near) => FLIES.map(([x, y], k) => {
    const sway = ((i + k) % 2) * 0.5;
    return ['firefly', Math.min(13, x + (11.5 - x) * near + sway), y + (5.5 - y) * near + sway, 1];
  });
  const dark = (ms, more, f) => F(ms, { eyes: 'wide', mouth: 'low', ...f, takes: ['lantern'], ex: ['lanternOut', ...more] });
  const lantern = act('lantern', [
    F(350, { eyes: 'right' }), dark(90, []), F(110, { eyes: 'right' }), dark(300, [], { eyes: 'right' }),
    times(4, (i) => dark(130, [], { dx: i % 2 ? 0.5 : -0.5, mouth: 'wavy' })),
    times(4, (i) => dark(230, flies(i, 0).slice(0, 2 + i), { eyes: 'up', mouth: i > 1 ? 'open' : 'low' })),
    [0.25, 0.5, 0.75, 1].map((near, i) => dark(170, flies(i, near), { eyes: i > 1 ? 'right' : 'up', mouth: 'open' })),
    times(4, (i) => F(200, { eyes: 'happy', mouth: 'grin', dy: i % 2 ? 0 : -1, ex: [...flies(i, 0), 'armsUp', ...(i % 2 ? [['twinkle', 11, 2]] : [])] })),
    F(1000, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: [...flies(0, 0).slice(0, 4), 'armL', ['twinkle', 11, 2]] }),
  ], { takes: ['hand'] });

  // Up with the balloon: how high and how far aside it is in each frame. A cloud goes by under its feet.
  const FLOAT = [[-1.5, 0.5], [-2, 1], [-2, 0.5], [-2, 0], [-2, -0.5], [-2, -1], [-2, -0.5], [-2, 0], [-1.5, 0.5]];
  const floating = FLOAT.map(([dy, dx], i) => F(230, {
    dy, dx, noShadow: true,
    eyes: ['wide', 'wide', 'down', 'down', 'happy', 'happy', 'happy', 'right', 'down'][i],
    mouth: i < 2 ? 'open' : i < 4 || i === 8 ? 'low' : 'grin',
    ex: ['actBalloon', ['cloud', 7.5 - i * 1.25, 9, [0.4, 0.8, 1, 1, 1, 1, 1, 0.7, 0.3][i]], ['cloudFar', 1.5 - i * 0.5, -4.5, [0, 0.5, 1, 1, 1, 1, 0.7, 0.4, 0][i]]],
  }));
  const balloon = act('balloon', [
     F(400, { eyes: 'up', ex: ['actBalloon'] }),
     F(180, { eyes: 'up', sy: 1.03, ex: [['actBalloon', 0, -1]] }),
     F(180, { eyes: 'wide', mouth: 'open', dy: -0.5, sy: 1.05, ex: [['actBalloon', 0, -1]] }),
     ...floating,
     F(200, { dy: -1, eyes: 'down', mouth: 'low', ex: ['actBalloon'] }),
     F(140, { sy: 0.88, sx: 1.06, eyes: 'squint', ex: ['actBalloon'] }),
     F(700, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['actBalloon'] }),
  ], { takes: ['hand', 'ride'] });

  // The buttons it presses fly out of the pad, left and right in turn, faster and faster.
  const POPS = ['popY', 'popB', 'popG', 'popR'];
  const pressed = (i) => [0, 1, 2].filter((age) => i - age >= 0).map((age) => {
    const k = i - age;
    return [POPS[k % 4], k % 2 ? 11 + age * 0.5 : -1 - age * 0.5, 6 - age * 3, [1, 0.8, 0.4][age]];
  });
  const mashing = times(10, (i) => F(i < 4 ? 190 : 120, {
    dx: i % 2 ? 0.5 : -0.5, dy: i % 2 ? 0 : 0.5,
    eyes: i < 4 ? 'down' : 'squint', brows: i < 4 ? 'none' : 'angry', mouth: i < 4 ? 'low' : 'open',
    ex: ['gamepad', ...pressed(i)],
  }));
  const gamepad = act('gamepad', [
     F(300, { eyes: 'down', mouth: 'low', ex: ['gamepad'] }),
     ...mashing,
     F(350, { eyes: 'wide', mouth: 'open', ex: ['gamepad'] }),
     F(160, { dy: -2, eyes: 'happy', mouth: 'grin', ex: ['armR', 'armL', 'trophy'] }),
     F(140, { sy: 0.92, eyes: 'happy', mouth: 'grin', ex: ['armR', 'armL', 'trophy'] }),
     F(160, { dy: -1, eyes: 'happy', mouth: 'grin', ex: ['armR', 'armL', 'trophy'] }),
     F(1000, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['armR', 'trophy'] }),
  ], { takes: ['hand'] });

  return { PARTS: Object.freeze({}), CLIPS: Object.freeze([mug, camera, lollipop, book, gamepad, balloon, guitar, pumpkin, iceCream, hut, sled, skateboard, lantern]) };
});
