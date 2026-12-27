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

  /* The acts of what Bit has on its head (bit-acts-kit.js says what an act is). */

  // Pulls its beanie down on its eyes against the snow, looks out from under it, and it is warm again.
  const beanieAt = (ms, down, f) => F(ms, { ...f, takes: ['beanie'], ex: [['hatBeanie', 0, down], ...(f.ex || [])] });
  const beanie = act('beanie', [
    F(300, { eyes: 'up', ex: snowing(0) }),
    times(4, (i) => F(110, { dx: i % 2 ? 0.5 : -0.5, eyes: 'squint', mouth: 'wavy', ex: [...snowing(i + 1), ['breath', 10.5, 6, 1]] })),
    beanieAt(130, 1.5, { eyes: 'none', mouth: 'low', ex: ['armsUp', ...snowing(5)] }),
    beanieAt(600, 3, { eyes: 'none', mouth: 'flat', sy: 0.95, ex: ['armsUp', ...snowing(6)] }),
    beanieAt(140, 3, { eyes: 'none', mouth: 'flat', dx: 0.5, ex: snowing(7) }),
    beanieAt(140, 3, { eyes: 'none', mouth: 'flat', dx: -0.5, ex: snowing(8) }),
    beanieAt(500, 1, { eyes: 'left', mouth: 'flat', ex: snowing(9) }),
    beanieAt(500, 1, { eyes: 'right', mouth: 'flat', ex: snowing(10) }),
    beanieAt(130, 2, { eyes: 'none', mouth: 'smile', sy: 0.92, ex: snowing(11) }),
    F(150, { dy: -1.5, eyes: 'happy', mouth: 'grin', ex: ['armsUp', ...snowing(12)] }),
    F(900, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: snowing(13) }),
  ]);

  // The cap goes on backwards and Bit rides its board: two pushes and a jump with it.
  const ride = (i, ms, f) => F(ms, { dy: -1, eyes: 'right', mouth: 'grin', ...f, takes: ['cap'], ex: ['capBack', i % 2 ? 'boardA' : 'boardB', ...wind(i), ...(f?.ex || [])] });
  const cap = act('cap', [
    F(250, { eyes: 'up', ex: ['armR'] }),
    F(90, { sx: 0.4, mouth: 'smile' }),
    F(250, { eyes: 'wink', mouth: 'grin', takes: ['cap'], ex: ['capBack', 'armL'] }),
    F(140, { dy: -2, eyes: 'down', mouth: 'low', takes: ['cap'], ex: ['capBack'] }),
    times(5, (i) => ride(i, 130, { dx: [-0.5, 0, 0.5, 0.5, 0][i], ex: i % 2 ? ['armsOut'] : [] })),
    ride(5, 140, { sy: 0.88, eyes: 'squint', mouth: 'flat' }),
    ride(6, 170, { dy: -2, eyes: 'wide', ex: ['armsUp'] }),
    ride(7, 170, { dy: -2, eyes: 'happy', ex: ['armsUp'] }),
    ride(8, 130, { sy: 0.9, eyes: 'happy' }),
    times(3, (i) => ride(9 + i, 130, { dx: [0.5, 0, -0.5][i], ex: i % 2 ? ['armsOut'] : [] })),
    F(900, { dy: -1, eyes: 'wink', mouth: 'grin', cheeks: true, takes: ['cap'], ex: ['capBack', 'boardA', 'armR'] }),
  ], { takes: ['ride'] });

  // It nods off, a bubble grows at its nose with every breath, until it bursts.
  const doze = (ms, bubble, f) => F(ms, { eyes: 'blink', mouth: 'low', tint: 'sleep', ...f, ex: ['moon', ['dot', 13, -4, 1], ['dot', 11, -1, 0.5], ...(bubble ? [bubble] : []), ...(f?.ex || [])] });
  const nightcap = act('nightcap', [
    F(600, { eyes: 'blink', mouth: 'yawn', sy: 1.05, tint: 'sleep', ex: ['moon', ['dot', 13, -4, 0.5]] }),
    doze(400, '', { dy: 0.5 }), doze(400, 'snoozeS'),
    doze(500, 'snoozeM', { sy: 1.03 }), doze(400, 'snoozeS'),
    doze(500, 'snoozeM', { sy: 1.03 }), doze(800, 'snoozeL', { sy: 1.05 }),
    F(120, { eyes: 'wide', mouth: 'open', dy: -1, ex: ['moon', ['drop', 8, 2, 1], ['drop', 13, 3, 1], ['drop', 12, 7, 1], ['drop', 10, 0, 1]] }),
    F(600, { eyes: 'wide', mouth: 'open', ex: ['moon', ['exclaim', 12, -3, 1]] }),
    F(400, { eyes: 'left', mouth: 'low', ex: ['moon'] }), F(400, { eyes: 'right', mouth: 'low', ex: ['moon'] }),
    doze(900, '', { mouth: 'smile', ex: [['zSmall', 10, 2, 1]] }),
  ]);

  // Two lifts with the bar over its head, the second one hard.
  const lift = (ms, y, f) => F(ms, { ...f, ex: [['barbell', 0, y], ...(f.ex || [])] });
  const headband = act('headband', [
    lift(350, 7.5, { eyes: 'down', mouth: 'low' }),
    lift(180, 7.5, { dy: 1, sy: 0.9, eyes: 'squint', brows: 'angry', mouth: 'flat' }),
    lift(160, 4.5, { eyes: 'squint', mouth: 'none', ex: ['armsOut'] }),
    lift(500, -1, { eyes: 'happy', mouth: 'grin', ex: ['armsHigh'] }),
    lift(180, 4.5, { sy: 0.94, eyes: 'squint', mouth: 'none', ex: ['armsOut'] }),
    lift(200, 7.5, { dy: 1, sy: 0.9, eyes: 'squint', mouth: 'open' }),
    lift(200, 4.5, { eyes: 'squint', brows: 'angry', mouth: 'none', ex: ['armsOut', 'sweat'] }),
    times(6, (i) => lift(100, i % 2 ? 0 : 0.5, { dx: i % 2 ? 0.5 : -0.5, eyes: 'squint', brows: 'angry', mouth: 'wavy', ex: ['armsHigh', ['sweat', 2, i % 3, 1]] })),
    lift(600, -1, { eyes: 'happy', mouth: 'grin', ex: ['armsHigh'] }),
    lift(140, 7.5, { sy: 0.9, eyes: 'squint', mouth: 'open', ex: [['dust', -2, 10, 1], ['dust', 11, 10, 1]] }),
    F(900, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: [['barbell', 0, 7.5], 'armsUp'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // A bee comes for the flower: Bit does not dare to move.
  /** @type {[number, number][]} */
  const BEE = [[10.5, 7], [10.5, 5], [10.5, 3], [10.5, 0.5], [9.5, -2], [7.5, -3.5]];
  const bee = (i, ms, [x, y], f) => F(ms, { ...f, ex: [[i % 2 ? 'beeA' : 'beeB', x, y], ...(f.ex || [])] });
  const flower = act('flower', [
    F(300, { eyes: 'right' }),
    BEE.map((at, i) => bee(i, 160, at, { eyes: i < 3 ? 'right' : 'up', mouth: i < 2 ? 'flat' : 'low' })),
    times(6, (i) => bee(i, 220, [7.5, -3], { eyes: i % 3 === 2 ? 'blink' : 'up', brows: 'up', mouth: 'wavy' })),
    [...BEE].reverse().slice(0, 5).map((at, i) => bee(i, 140, at, { eyes: i < 3 ? 'up' : 'right', mouth: 'low' })),
    F(900, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: [['twinkle', 11, -3.5]] }),
  ]);

  // It mixes: the levels rise and fall beside it, up to the drop.
  const LEVELS = [[1, 2, 2, 1], [2, 3, 2, 3], [3, 1, 4, 2], [2, 4, 3, 3], [4, 3, 5, 2], [3, 5, 2, 4], [5, 4, 6, 3], [4, 6, 5, 5], [6, 5, 7, 4]];
  const COLUMNS = [-2.5, -1, 11.5, 13];
  const levels = (row) => row.map((n, k) => [`eq${n}`, COLUMNS[k], 0]);
  const headset = act('headset', [
    F(300, { eyes: 'right', ex: ['armR'] }),
    LEVELS.map((row, i) => F(170, { dy: i % 2 ? 0.5 : 0, eyes: 'happy', mouth: i > 4 ? 'grin' : 'smile', ex: [...levels(row), i % 2 ? 'armL' : 'armR'] })),
    F(350, { eyes: 'squint', mouth: 'flat', sy: 0.92, ex: levels([1, 1, 1, 1]) }),
    times(4, (i) => F(150, { dy: i % 2 ? 0 : -1.5, eyes: 'happy', mouth: 'grin', ex: [...levels(i % 2 ? [5, 7, 6, 6] : [7, 6, 7, 7]), 'armsUp'] })),
    F(800, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: levels([2, 3, 3, 2]) }),
  ], { takes: ['prop'] });

  // The lights go round and it dances under the ball.
  const LIGHTS = ['lightC', 'lightP', 'lightV'];
  const floor = (i) => [i % 2 ? 'discoA' : 'discoB', ...[-2.5, 3, 8.5].map((x, k) => [LIGHTS[(k + i) % 3], x + (i % 2) * 1.5, 0])];
  const earbuds = act('earbuds', [
    F(300, { eyes: 'up', ex: floor(0) }),
    times(4, (i) => F(200, { dx: i % 2 ? 1 : -1, eyes: 'happy', mouth: 'smile', ex: [...floor(i), i % 2 ? 'armR' : 'armL'] })),
    [1, 0.4, -0.4, -1, -0.4, 0.4].map((sx, i) => F(90, { sx, eyes: 'happy', mouth: 'grin', ex: floor(i) })),
    times(4, (i) => F(200, { dx: [1, 0, -1, 0][i], dy: i % 2 ? -1 : 0, eyes: 'shades', mouth: 'grin', ex: [...floor(i), i % 2 ? 'armsUp' : 'armsOut'] })),
    F(1000, { eyes: 'shades', mouth: 'grin', ex: [...floor(1), 'armR'] }),
  ], { takes: ['hand'] });

  // A chest lands beside it, full of gold.
  const COINS = [[[10, 2], [12.5, 1]], [[9.5, 0], [13, -2]], [[8.5, -2.5], [13, -4]], [[7.5, -4], [13, -2]], [[-0.5, 1], [13, 1]]];
  const bandana = act('bandana', [
    F(250, { eyes: 'up', ex: [['chestShut', 0, -11]] }), F(90, { eyes: 'up', ex: [['chestShut', 0, -5]] }),
    F(120, { dy: -1.5, eyes: 'wide', mouth: 'open', ex: ['chestShut', ['dust', 7, 10, 1], ['dust', 12, 10, 0.6]] }),
    F(500, { eyes: 'right', mouth: 'low', ex: ['chestShut'] }),
    times(4, (i) => F(90, { eyes: 'right', ex: [['chestShut', i % 2 ? 0.5 : -0.5, 0]] })),
    COINS.map((at, i) => F(150, { eyes: 'wide', mouth: 'open', dy: i === 1 ? -1 : 0, ex: ['chestOpen', ...at.map(([x, y]) => ['coin', x, y])] })),
    F(900, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['chestOpen', 'armL', ['coin', -1, 1], ['twinkle', 11, 1], ['twinkle', -2, -2]] }),
  ], { takes: ['hand', 'prop'] });

  // Fishing: a long wait, a pull, and it was worth it.
  const bucketHat = act('bucketHat', [
    F(500, { eyes: 'right', mouth: 'whistle', ex: ['pond', 'rod', 'bobber'] }),
    F(500, { eyes: 'right', mouth: 'whistle', ex: ['pond', 'rod', ['bobber', 0, 0.5], ['note', -2, -3, 0.8]] }),
    F(500, { eyes: 'up', mouth: 'whistle', ex: ['pond', 'rod', 'bobber'] }),
    F(150, { eyes: 'right', ex: ['pond', 'rod', ['bobber', 0, 1.5]] }),
    F(400, { eyes: 'wide', mouth: 'open', ex: ['pond', 'rodBent', ['exclaim', -1, -3, 1]] }),
    times(6, (i) => F(110, { dx: i % 2 ? -0.5 : -1, eyes: 'squint', brows: 'angry', mouth: 'wavy', ex: ['pond', 'rodBent', ['drop', 12, 8 - (i % 3), 1]] })),
    F(130, { dy: -1.5, eyes: 'wide', mouth: 'open', ex: ['pond', 'rodCatch', 'fish', ['drop', 11, 7, 1], ['drop', 14, 8, 1]] }),
    times(4, (i) => F(170, { eyes: 'happy', mouth: 'grin', ex: ['pond', 'rodCatch', i % 2 ? 'fish' : 'fishFlip'] })),
    F(900, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['pond', 'rodCatch', 'fish', 'armL'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // The bow opens its wings, flies round its head and comes back.
  const ROUND = [[0, -1], [1, -3], [3, -4], [5.5, -4], [7.5, -2.5], [8.5, 0.5], [8.5, 3], [8, 0], [6, -3.5], [3.5, -4], [1.5, -3], [0, -1]];
  const bow = act('bow', [
    F(300, { eyes: 'left' }), F(100, { eyes: 'up', takes: ['bow'], ex: ['bowShut'] }), F(100, { eyes: 'up' }), F(100, { eyes: 'up', takes: ['bow'], ex: ['bowShut'] }),
    ROUND.map(([x, y], i) => F(130, { eyes: i > 3 && i < 8 ? 'right' : 'up', mouth: i ? 'smile' : 'open', takes: ['bow'], ex: [[i % 2 ? 'bowShut' : 'bowFly', x, y]] })),
    F(130, { sy: 0.94, eyes: 'squint', mouth: 'smile' }),
    F(900, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: [['twinkle', -2.5, -4.5]] }),
  ]);

  // It paints: the sky, the land, and itself in the middle.
  const paint = (ms, on, [x, y], f = {}) => F(ms, { eyes: 'right', ...f, ex: ['easel', ...on, 'armROut', ['brush', x, y]] });
  const beret = act('beret', [
    F(400, { eyes: 'right', ex: ['easel'] }),
    paint(170, [], [10.5, 2]), paint(170, ['paintSky'], [12, 2.5]), paint(170, ['paintSky'], [10.5, 3]),
    paint(170, ['paintSky'], [11, 4]), paint(170, ['paintSky', 'paintLand'], [12, 4.5]), paint(170, ['paintSky', 'paintLand'], [10.5, 5]),
    F(600, { eyes: 'up', mouth: 'low', ex: ['easel', 'paintSky', 'paintLand', ['question', -1.5, -4, 1]] }),
    times(4, (i) => paint(130, ['paintSky', 'paintLand', ...(i > 1 ? ['paintBit'] : [])], [11 + (i % 2), 3 + (i % 3) * 0.5], { eyes: 'squint' })),
    F(500, { eyes: 'right', mouth: 'smile', ex: ['easel', 'paintSky', 'paintLand', 'paintBit'] }),
    F(1000, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['easel', 'paintSky', 'paintLand', 'paintBit', 'armL', ['twinkle', 12, -2]] }),
  ], { takes: ['hand', 'prop'] });

  // A little cloud waters the sprout, and it blooms.
  const watered = (i) => [['rainCloud', 0.5, -5], ['rain', 1.5, -2.5 + (i % 2), 1], ['rain', 4.5, -2 + ((i + 1) % 2), 1]];
  const seedling = act('seedling', [
    F(200, { eyes: 'left', ex: [['rainCloud', -2.5, -5, 0.6]] }), F(200, { eyes: 'up', ex: [['rainCloud', -1, -5]] }),
    times(5, (i) => F(180, { eyes: 'up', mouth: 'low', ex: watered(i) })),
    F(180, { eyes: 'up', ex: [['rainCloud', 5, -5, 0.8]] }), F(180, { eyes: 'up', ex: [['rainCloud', 9.5, -5, 0.4]] }),
    times(4, (i) => F(100, { dx: i % 2 ? 0.5 : -0.5, eyes: 'up', mouth: 'flat' })),
    F(400, { sy: 0.94, eyes: 'up', mouth: 'open', takes: ['seedling'], ex: ['plantMid'] }),
    F(140, { sy: 0.9, eyes: 'squint', takes: ['seedling'], ex: ['plantMid'] }),
    F(500, { eyes: 'wide', mouth: 'open', takes: ['seedling'], ex: ['plantBig'] }),
    F(1100, { eyes: 'happy', mouth: 'grin', cheeks: true, takes: ['seedling'], ex: ['plantBig', 'armsUp'] }),
  ]);

  // Goggles down, contact: it takes off in a little plane.
  const flown = (i, ms, f) => F(ms, { eyes: 'none', mouth: 'grin', noShadow: true, ...f, takes: ['goggles'], ex: [...wind(i), ['gogglesOn', 0, 3], i % 2 ? 'planeA' : 'planeB', ...(f.ex || [])] });
  const PLANE = [[-1, 0], [-1.5, 0.5], [-2, 0.5], [-2, 0], [-1.5, 0], [-1.5, 0.5], [-2, 0.5], [-2, 0], [-1.5, 0], [-1, 0]];
  const goggles = act('goggles', [
    F(300, { eyes: 'up', ex: ['armsUp'] }),
    F(350, { eyes: 'none', mouth: 'smile', takes: ['goggles'], ex: [['gogglesOn', 0, 3], 'armsUp'] }),
    times(4, (i) => F(110, { eyes: 'none', mouth: 'smile', dy: i % 2 ? -0.5 : -1, takes: ['goggles'], ex: [['gogglesOn', 0, 3], i % 2 ? 'planeA' : 'planeB', ['dust', -2.5, 10, 0.8]] })),
    PLANE.map(([dy, dx], i) => flown(i, 160, { dy, dx, ex: [['cloud', 7.5 - i * 1.1, 9.5, i ? 0.9 : 0.4]] })),
    F(150, { eyes: 'none', mouth: 'smile', sy: 0.92, takes: ['goggles'], ex: [['gogglesOn', 0, 3]] }),
    F(900, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['armR'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // Presents jump out of the sack and pile up on the other side.
  const ARC = [[1, 3], [4, -3.5], [8, -4], [11, 1]];
  const tossed = (n, box, to) => ARC.map(([x, y], i) => F(110, {
    eyes: ['left', 'up', 'up', 'right'][i], mouth: 'smile', ex: ['sack', ...PILE.slice(0, n), [box, x, y], ...snowing(n * 4 + i), i < 2 ? 'armL' : 'armR'],
  })).concat(F(130, { eyes: 'right', mouth: 'grin', dy: -0.5, ex: ['sack', ...PILE.slice(0, n), to, ...snowing(n * 4 + 4)] }));
  const PILE = [['boxR', 11, 8], ['boxG', 11, 5], ['boxB', 11, 2]];
  const santaHat = act('santaHat', [
    F(300, { eyes: 'left', ex: ['sack', ...snowing(0)] }),
    PILE.map((to, n) => tossed(n, to[0], to)).flat(),
    F(1000, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['sack', ...PILE, 'armsUp', ...snowing(15)] }),
  ], { takes: ['hand', 'prop'] });

  // The lights on its antlers go on in turn, and then its nose.
  const antlers = act('antlers', [
    F(300, { eyes: 'up' }),
    times(6, (i) => F(200, { dy: i % 2 ? 0.5 : 0, eyes: 'happy', mouth: 'smile', ex: [i % 2 ? 'lightsA' : 'lightsB', ...snowing(i)] })),
    F(400, { eyes: 'down', mouth: 'low', ex: ['lightsA', ...snowing(6)] }),
    times(4, (i) => F(110, { eyes: 'wide', mouth: 'low', ex: ['lightsB', ...(i % 2 ? ['noseGlow', 'redNose'] : []), ...snowing(7)] })),
    times(4, (i) => F(200, { dy: i % 2 ? 0 : -1, eyes: 'happy', mouth: 'low', ex: [i % 2 ? 'lightsA' : 'lightsB', 'noseGlow', 'redNose', ...snowing(8 + i)] })),
    F(1100, { eyes: 'wink', mouth: 'low', ex: ['lightsA', 'lightsB', 'noseGlow', 'redNose', ...snowing(12)] }),
  ]);

  // It stirs its brew: a puff, and a bat flies out.
  const stir = (i, f) => F(170, { eyes: 'right', mouth: 'smile', ...f, ex: ['cauldron', ['ladle', i % 2 ? 0.5 : 0, 0], ['brew', 10 + (i % 3), 4 - (i % 2) * 1.5, 1], ['brew', 12.5 - (i % 2), 5 - (i % 3), 0.7]] });
  const BAT = [[9, 1], [7, -2], [4, -4.5], [1, -4], [-2, -2], [-2.5, -4.5]];
  const witchHat = act('witchHat', [
    times(6, (i) => stir(i, {})),
    F(300, { eyes: 'wide', mouth: 'low', ex: ['cauldron', 'ladle', ['brew', 10, 3, 1], ['brew', 12, 2, 1], ['brew', 11, 4.5, 1]] }),
    F(130, { dy: -1.5, eyes: 'wide', mouth: 'open', ex: ['cauldron', ['smoke', 9.5, 3], ['smoke', 11, 1]] }),
    F(130, { eyes: 'squint', mouth: 'open', ex: ['cauldron', ['smoke', 9, 1, 0.8], ['smoke', 11, -1, 0.6]] }),
    BAT.map(([x, y], i) => F(150, { eyes: ['right', 'up', 'up', 'up', 'left', 'left'][i], mouth: 'open', ex: ['cauldron', [i % 2 ? 'batA' : 'batB', x, y]] })),
    F(1000, { eyes: 'happy', mouth: 'grin', ex: ['cauldron', 'armL', ['batA', -2.5, -4.5]] }),
  ], { takes: ['hand', 'prop'] });

  // A wish, one long breath, and the candle is out.
  const lit = (i) => ['cake', i % 2 ? 'flameA' : 'flameB'];
  const partyHat = act('partyHat', [
    F(300, { eyes: 'right', mouth: 'smile', ex: lit(0) }), F(300, { eyes: 'happy', mouth: 'smile', ex: lit(1) }),
    times(4, (i) => F(200, { eyes: 'blink', mouth: 'smile', ex: [...lit(i), ['twinkle', 0, -4.5, i % 2 ? 1 : 0.5]] })),
    F(250, { eyes: 'right', mouth: 'open', sy: 1.04, ex: lit(0) }), F(350, { eyes: 'squint', mouth: 'open', sy: 1.08, sx: 1.04, ex: lit(1) }),
    times(4, (i) => F(110, { eyes: 'squint', mouth: 'whistle', dx: 0.5, sy: 0.96, ex: ['cake', ...(i < 2 ? [i % 2 ? 'flameA' : 'flameB'] : ['wick']), ['blow', 8 + i * 0.5, 5.5]] })),
    F(400, { eyes: 'right', mouth: 'flat', ex: ['cake', ['wick', 0, -0.5]] }),
    times(3, (i) => F(160, { dy: i % 2 ? 0 : -1.5, eyes: 'happy', mouth: 'grin', ex: ['cake', 'armsUp'] })),
    F(900, { eyes: 'happy', mouth: 'grin', cheeks: true, ex: ['cake', 'armL', ['twinkle', 11.5, 3]] }),
  ], { takes: ['hand', 'prop'] });

  // The red carpet rolls out under its feet.
  const crown = act('crown', [
    F(350, { eyes: 'left' }), F(160, { eyes: 'left', ex: ['carpetS'] }), F(160, { eyes: 'down', mouth: 'low', ex: ['carpetM'] }), F(300, { eyes: 'right', ex: ['carpetL'] }),
    F(400, { eyes: 'open', mouth: 'smile', ex: ['carpetL', 'sceptre'] }),
    times(4, (i) => F(220, { eyes: 'blink', mouth: 'smile', ex: ['carpetL', 'sceptre', [`twinkle`, i % 2 ? -1.5 : 0, i % 2 ? -3 : 0.5], ...(i % 2 ? [['twinkle', 7.5, -4.5]] : [])] })),
    F(300, { dy: 1, sy: 0.92, eyes: 'happy', mouth: 'smile', ex: ['carpetL', 'sceptre'] }),
    F(1100, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['carpetL', 'sceptre', 'armL', ['twinkle', -1.5, -3], ['twinkle', 7.5, -4.5]] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // The hat drawn as a thing in front, so what comes out of it goes up behind it and hides the antenna.
  const trick = (ms, what, up, f = {}) => F(ms, { ...f, takes: ['topHat'], ex: [[what, 0, 4 - up], 'actHat', ...(f.ex || ['wandUp'])] });
  const tap = (ms, more = []) => F(ms, { eyes: 'up', ex: ['wandTap', ...more] });
  const STARS = [['twinkle', 0, -4.5], ['twinkle', 10, -5]];
  const topHat = act('topHat', [
     F(350, { eyes: 'right', mouth: 'smile', ex: ['wandUp'] }),
     tap(140), F(140, { eyes: 'up', ex: ['wandUp'] }), tap(180, STARS),
     trick(120, 'rabbit', 1, { eyes: 'up' }),
     trick(120, 'rabbit', 2, { eyes: 'up' }),
     trick(110, 'rabbit', 3, { eyes: 'up', mouth: 'smile' }),
     trick(700, 'rabbit', 4, { eyes: 'up', mouth: 'smile' }),
     trick(120, 'rabbitBlink', 4, { eyes: 'up', mouth: 'smile' }),
     trick(600, 'rabbit', 4, { eyes: 'happy', mouth: 'grin' }),
     trick(110, 'rabbit', 2, { eyes: 'up' }),
     F(200, { eyes: 'up', ex: ['wandUp'] }),
     tap(180, STARS),
     trick(110, 'flowers', 2, { eyes: 'up' }),
     trick(110, 'flowers', 3.5, { eyes: 'up', mouth: 'smile' }),
     trick(500, 'flowers', 4, { eyes: 'happy', mouth: 'grin' }),
     trick(900, 'flowers', 4, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['armR', 'armL'] }),
  ], { takes: ['hand', 'ride'] });

  return { PARTS: Object.freeze({}), CLIPS: Object.freeze([beanie, cap, nightcap, headband, flower, headset, earbuds, bandana, bucketHat, bow, beret, seedling, goggles, topHat, santaHat, antlers, witchHat, partyHat, crown]) };
});
