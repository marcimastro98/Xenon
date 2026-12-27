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

  const { F, times, act, raining, wind } = kit;

  /* The acts of what Bit wears on its face, neck, back and feet (bit-acts-kit.js says what an act is). */

  /** Something going by from right to left, `reach` its way across the stage; it fades at both ends. */
  const passing = (name, from, y, i, step, reach) => {
    const at = (((from - i * step) % reach) + reach) % reach;
    return [name, -2.5 + at, y, Math.min(1, 0.4 + 0.6 * Math.floor(Math.min(at, reach - at)))];
  };

  // A sum on the board: line after line, a light on its lenses, and it comes out.
  const board = (n) => ['board', ...['sum1', 'sum2', 'sum3'].slice(0, n)];
  const writing = (n, y) => times(3, (i) => F(150, { eyes: 'right', ex: [...board(n), 'armROut', ['chalk', 10.5 + i * 1, y + (i % 2) * 0.5]] }));
  const glasses = act('glasses', [
    F(400, { eyes: 'right', ex: board(0) }), writing(0, 0), F(150, { eyes: 'right', ex: board(1) }), writing(1, 2),
    F(700, { eyes: 'up', mouth: 'low', ex: [...board(2), ['question', -1.5, -3, 1]] }),
    F(120, { eyes: 'none', mouth: 'flat', ex: [...board(2), 'lensShine'] }), F(120, { eyes: 'open', ex: board(2) }),
    F(700, { eyes: 'none', mouth: 'smile', ex: [...board(2), 'lensShine', 'armR'] }),
    writing(2, 4),
    F(160, { dy: -1, eyes: 'happy', mouth: 'grin', ex: [...board(3), 'armsUp'] }),
    F(1000, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: [...board(3), 'armL'] }),
  ], { takes: ['hand', 'prop'] });

  // Footprints: it follows them with a big lens, up to who made them.
  const TRAIL = [[-2, 10.5], [1.5, 11], [5, 10.5], [8.5, 11]];
  const prints = (n) => TRAIL.slice(0, n).map(([x, y]) => ['footprint', x, y - 0.5, 1]);
  const lens = (ms, n, f) => F(ms, { ...f, takes: ['monocle'], ex: [...prints(n), 'bigLens', ...(f.ex || [])] });
  const monocle = act('monocle', [
    F(400, { eyes: 'down', ex: prints(1) }), F(200, { eyes: 'down', ex: prints(2) }),
    lens(400, 2, { eyes: 'wide', mouth: 'low', dx: -1 }), lens(180, 3, { eyes: 'wide', mouth: 'low', dx: -0.5, dy: 0.5 }),
    lens(180, 3, { eyes: 'wide', mouth: 'low', dx: 0 }), lens(180, 4, { eyes: 'wide', mouth: 'low', dx: 0.5, dy: 0.5 }),
    lens(300, 4, { eyes: 'wide', mouth: 'low', dx: 1 }), lens(300, 4, { eyes: 'blink', mouth: 'low', dx: 1 }),
    lens(700, 4, { eyes: 'wide', brows: 'up', mouth: 'open', dx: 1, ex: [['ladybug', 11, 9]] }),
    times(5, (i) => F(150, { eyes: ['right', 'right', 'up', 'up', 'up'][i], mouth: 'smile', ex: [...prints(4), [i % 2 ? 'ladybug' : 'ladybugFly', 11 - i * 0.5, 7 - i * 2.5]] })),
    F(1000, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: [...prints(4), ['ladybug', 9, -3]] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // A gust takes the scarf; then it goes round once more, up to the nose.
  const gust = (i, f) => F(130, {
    eyes: 'squint', mouth: 'wavy', dx: i % 2 ? 0.5 : 0, ...f, takes: ['scarf'],
    ex: [...wind(i), i % 2 ? 'scarfWindA' : 'scarfWindB', passing('leaf', 12, 0, i, 2.5, 15.5), passing('leaf', 5, 6, i, 3, 15.5)],
  });
  const scarf = act('scarf', [
    F(350, { eyes: 'right', ex: wind(0) }), times(9, (i) => gust(i + 1, i > 5 ? { sy: 0.94, brows: 'angry' } : {})),
    F(130, { sx: 0.4, eyes: 'none', mouth: 'none', takes: ['scarf'], ex: ['scarfUp'] }), F(130, { sx: -1, eyes: 'none', mouth: 'none', takes: ['scarf'], ex: ['scarfUp'] }),
    F(130, { sx: 0.4, eyes: 'none', mouth: 'none', takes: ['scarf'], ex: ['scarfUp'] }),
    F(500, { eyes: 'open', mouth: 'none', takes: ['scarf'], ex: ['scarfUp'] }), F(150, { eyes: 'blink', mouth: 'none', takes: ['scarf'], ex: ['scarfUp'] }),
    F(1000, { eyes: 'happy', mouth: 'none', takes: ['scarf'], ex: ['scarfUp', 'armsOut'] }),
  ], { takes: ['prop'] });

  // One touch and the bow tie spins, up and up, until everything does.
  const TURN = ['bowDiagA', 'bowUp', 'bowDiagB'];
  const spun = (ms, part, f) => F(ms, { ...f, takes: ['bowtie'], ex: [part, ...(f.ex || [])] });
  const bowtie = act('bowtie', [
    F(350, { eyes: 'down', mouth: 'none', ex: ['armR'] }),
    times(3, (i) => spun(150, TURN[i], { eyes: 'down', mouth: 'none' })), times(3, (i) => spun(90, TURN[i], { eyes: 'wide', mouth: 'none' })),
    times(8, (i) => spun(110, i % 2 ? 'bowBlur' : 'bowUp', { dy: [-0.5, -1, -1.5, -2, -2, -2, -1.5, -1][i], noShadow: i > 1 && i < 7, eyes: i < 3 ? 'wide' : 'happy', mouth: 'none', ex: ['armsOut', ['windShort', 0.5, 11, 0.8], ['windShort', 9.5, 11, 0.8]] })),
    times(2, (i) => spun(160, TURN[i], { eyes: 'squint', mouth: 'none', sy: i ? 1 : 0.92 })),
    times(4, (i) => F(170, { dx: i % 2 ? 0.5 : -0.5, eyes: 'dizzy', mouth: 'wavy' })),
    F(900, { eyes: 'happy', mouth: 'smile', cheeks: true }),
  ], { takes: ['ride'] });

  // First place: up on the podium, paper falling, a hand on its heart.
  const PAPERS = ['paperR', 'paperY', 'paperB', 'paperG'];
  const papers = (i) => times(8, (k) => [PAPERS[k % 4], -2 + k * 2.1, -5 + ((k * 5 + i * 1.5) % 14), 1]);
  const medal = act('medal', [
    F(300, { eyes: 'up', ex: ['podium'], noShadow: true, dy: -2 }),
    times(6, (i) => F(150, { dy: -2, noShadow: true, eyes: i % 3 ? 'happy' : 'up', mouth: 'grin', ex: ['podium', i % 2 ? 'beamL' : 'beamR', i % 2 ? 'armR' : 'armL', ...papers(i)] })),
    F(700, { dy: -2, noShadow: true, eyes: 'blink', mouth: 'smile', ex: ['podium', 'beamL', 'beamR', ...papers(6)] }),
    times(6, (i) => F(150, { dy: -2, noShadow: true, sy: i % 2 ? 0.95 : 1, eyes: 'happy', mouth: 'grin', ex: ['podium', 'armsUp', i % 2 ? 'beamL' : 'beamR', ...papers(7 + i)] })),
    F(1000, { dy: -2, noShadow: true, eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['podium', 'armR', 'beamL', 'beamR', ...papers(13)] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // A walk among the trees, up to the top, and its flag there.
  const backpack = act('backpack', [
    times(12, (i) => F(150, { dy: i % 2 ? -0.5 : 0, dx: i % 4 < 2 ? 0 : 0.5, eyes: i > 6 && i < 9 ? 'up' : 'right', mouth: i > 5 ? 'whistle' : 'flat', ex: [passing('pine', 11, 2.5, i, 1, 13), passing('pine', 4.5, 2.5, i, 1, 13), passing('cloudFar', 9, -4.5, i, 0.5, 12.5), passing('bush', 6, 9.5, i, 2, 12), i % 2 ? 'armR' : 'armL', ...(i > 7 ? ['sweat'] : [])] })),
    F(200, { dy: -1, noShadow: true, eyes: 'squint', mouth: 'open', ex: ['peak', 'sweat'] }),
    F(150, { dy: -2, noShadow: true, eyes: 'wide', mouth: 'open', ex: ['peak', 'armsUp'] }),
    F(150, { dy: -2, noShadow: true, eyes: 'right', ex: ['peak', 'flagA', 'armROut'] }),
    times(5, (i) => F(200, { dy: -2, noShadow: true, eyes: 'happy', mouth: 'grin', ex: ['peak', i % 2 ? 'flagA' : 'flagB', 'armsUp'] })),
    F(1000, { dy: -2, noShadow: true, eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['peak', 'flagA', 'armL'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // On your marks: it runs, and breaks the tape.
  const run = (i, f) => F(90, {
    dy: i % 2 ? -1 : 0, dx: i % 2 ? 0.5 : 0, eyes: 'right', brows: 'angry', mouth: 'grin', ...f,
    ex: [...wind(i), ['speed', -2.5, 3 + (i % 3) * 2, 1], ['dust', -2.5 + (i % 2), 10, 0.8], i % 2 ? 'armL' : 'armROut', ...(f?.ex || [])],
  });
  const sneakers = act('sneakers', [
    F(400, { dy: 1, sy: 0.88, eyes: 'right', brows: 'angry' }), F(300, { dy: 1, sy: 0.84, eyes: 'right', brows: 'angry', ex: [['exclaim', 11, -3, 1]] }),
    times(11, (i) => run(i)), run(11, { ex: ['finish', 'tapeB'] }),
    F(130, { dx: 0.5, dy: -1, eyes: 'happy', mouth: 'open', ex: ['finish', 'tapeA', 'armsUp'] }),
    times(4, (i) => F(150, { dy: i % 2 ? 0 : -1.5, eyes: 'happy', mouth: 'grin', ex: ['finish', 'tapeA', 'armsUp'] })),
    F(1000, { eyes: 'happy', mouth: 'open', cheeks: true, ex: ['finish', 'tapeA', 'sweat', 'armR'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // Two stamps that shake the floor: somebody downstairs comes up to look.
  const stamping = (crack) => [
    F(250, { eyes: 'down', brows: 'angry', mouth: 'flat', ex: crack ? [crack] : [] }), F(160, { dy: -2, eyes: 'down', brows: 'angry', mouth: 'open', ex: [...(crack ? [crack] : []), 'armsUp'] }),
  ];
  const quake = (crack, up) => times(3, (i) => F(90, { dx: i % 2 ? 0.5 : -0.5, sy: i ? 1 : 0.86, eyes: 'squint', mouth: 'wavy', ex: [crack, ['stone', -2.5, 9.5 - [up, up * 1.5, 0][i], 1], ['stone', 10.5, 9.5 - [up, up / 2, 0][i], 1], ['dust', -2, 10, 0.8], ['dust', 11, 10, 0.8]] }));
  const boots = act('boots', [
    stamping(''), quake('crackS', 1.5), stamping('crackS'), quake('crackL', 3.5),
    F(400, { eyes: 'right', mouth: 'low', ex: ['crackL', 'hill'] }), F(130, { eyes: 'right', mouth: 'low', ex: ['crackL', 'moleUp', 'hill'] }),
    F(700, { eyes: 'wide', mouth: 'low', ex: ['crackL', 'mole', 'hill'] }),
    times(4, (i) => F(150, { eyes: 'wide', mouth: 'wavy', dx: -0.5, ex: ['crackL', i % 2 ? 'mole' : ['mole', 0, 0.5], 'hill', ['exclaim', 12, 1, 1]] })),
    F(130, { eyes: 'right', ex: ['crackL', 'moleUp', 'hill'] }),
    F(1000, { eyes: 'left', mouth: 'smile', cheeks: true, ex: ['crackL', 'hill', 'sweat'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // The rope goes round over its head, flies, and it has caught... a cactus.
  const kerchief = act('kerchief', [
    F(350, { eyes: 'right', ex: ['cactus'] }),
    times(8, (i) => F(i < 4 ? 160 : 110, { dx: i % 2 ? 0.5 : -0.5, eyes: i < 4 ? 'up' : 'squint', mouth: 'smile', ex: ['cactus', i % 2 ? 'lassoA' : 'lassoB', 'armR'] })),
    F(140, { dx: 0, eyes: 'right', mouth: 'open', ex: ['cactus', ['lassoA', 2.5, 3], 'armROut'] }),
    F(300, { eyes: 'happy', mouth: 'grin', ex: ['cactus', 'lassoTight', 'armROut'] }),
    times(4, (i) => F(140, { dx: i % 2 ? -1 : -0.5, eyes: 'squint', brows: 'angry', mouth: 'wavy', ex: ['cactus', 'lassoTight', 'armROut'] })),
    F(700, { eyes: 'wide', mouth: 'open', ex: ['cactus', 'cactusEyes', 'lassoTight', 'armROut'] }),
    F(1000, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['cactus', 'cactusEyes', 'lassoTight', 'armL', ['heart', 9.5, -2, 1]] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // A ball of wool: one pat, one more, and it is all wound up in it, the bell ringing.
  const WOOL = [10.5, 8, 10, 10.5];
  const collar = act('collar', [
    F(300, { eyes: 'right', ex: [['yarnA', 10.5, 7]] }), F(300, { eyes: 'right', dy: 1, sy: 0.9, mouth: 'low', ex: [['yarnA', 10.5, 7]] }),
    WOOL.map((x, i) => F(140, { eyes: 'right', mouth: 'grin', dx: i % 2 ? 0.5 : 0, ex: [[i % 2 ? 'yarnA' : 'yarnB', x, i === 1 ? 5.5 : 7], 'thread', 'armROut', i % 2 ? 'ringL' : 'ringR'] })),
    times(6, (i) => F(120, { sx: [0.4, 1, 0.4, 1, 0.4, 1][i], dy: i % 2 ? -1 : 0, eyes: 'happy', mouth: 'grin', ex: ['thread', ...(i > 2 ? ['tangle'] : []), i % 2 ? 'ringL' : 'ringR'] })),
    F(500, { eyes: 'wide', mouth: 'low', ex: ['thread', 'tangle'] }),
    times(4, (i) => F(110, { dx: i % 2 ? 0.5 : -0.5, eyes: 'squint', mouth: 'wavy', ex: ['thread', 'tangle', 'ringL', 'ringR'] })),
    F(1100, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['thread', 'tangle'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // A day at the office: three stamps, and the last one is good.
  const press = (n) => [
    F(150, { eyes: 'right', ex: ['papers', ['page', 0, -n * 0.5], ['stamp', 10.5, 1.5], 'armR'] }),
    F(110, { eyes: 'right', mouth: 'flat', dy: 0.5, ex: ['papers', ['page', 0, -n * 0.5], ['stamp', 10.5, 4.5 - n * 0.5], 'armROut'] }),
    F(130, { eyes: 'squint', mouth: 'flat', sy: 0.96, ex: ['papers', ['page', 0, -n * 0.5], ['stamp', 10.5, 4.5 - n * 0.5], 'armROut', ['dust', 7.5, 7.5, 0.6]] }),
  ];
  const tie = act('tie', [
    F(400, { eyes: 'right', ex: ['papers'] }), press(0), press(1), press(0), press(1),
    F(300, { eyes: 'blink', mouth: 'open', ex: ['papers', 'sweat'] }),
    F(900, { eyes: 'happy', mouth: 'grin', ex: ['papers', 'pageOk', 'armROut'] }),
    F(130, { dy: -1.5, eyes: 'happy', mouth: 'grin', ex: ['papers', 'pageOk', 'armsUp'] }),
    F(1000, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['papers', 'pageOk', 'armL'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // The slippers go off on their own, hop around it and come back to its feet.
  const HOPS = [[1, 7.5, 7, 7.5], [-0.5, 5.5, 8.5, 5.5], [-2.5, 7.5, 10.5, 7.5], [-2.5, 4.5, 10.5, 4.5], [-2.5, 7.5, 10.5, 7.5], [-2.5, 7.5, 10.5, 4], [-2.5, 4, 10.5, 7.5], [-2.5, 7.5, 10.5, 4], [-2.5, 4, 10.5, 7.5], [-2.5, 7.5, 10.5, 7.5], [-0.5, 5.5, 8.5, 5.5], [1, 7.5, 7, 7.5]];
  const slippers = act('slippers', [
    F(400, { eyes: 'down', mouth: 'low' }), F(110, { eyes: 'down', mouth: 'low', dx: 0.5 }), F(110, { eyes: 'down', mouth: 'low', dx: -0.5 }),
    HOPS.map(([x1, y1, x2, y2], i) => F(170, {
      eyes: i < 2 || i > 9 ? 'down' : i === 6 || i === 8 ? 'left' : i === 5 || i === 7 ? 'right' : 'wide', mouth: i < 5 ? 'open' : 'low', takes: ['slippers'], ex: [['bunny', x1, y1], ['bunny', x2, y2], ...(i === 4 ? [['question', 9, -4, 1]] : [])],
    })),
    F(130, { dy: -1, eyes: 'happy', mouth: 'low' }), F(1000, { eyes: 'happy', mouth: 'low', cheeks: true, ex: [['heart', 10, -1, 1]] }),
  ], { takes: ['prop', 'ride'] });

  // A slow dance by the sea.
  const lei = act('lei', [
    F(400, { eyes: 'right', mouth: 'smile', ex: ['sun', 'seaA', 'palm'] }),
    times(12, (i) => F(220, {
      dx: [-1, -0.5, 0.5, 1, 0.5, -0.5][i % 6], sy: i % 3 === 1 ? 0.95 : 1, eyes: i % 6 < 3 ? 'happy' : 'blink', mouth: 'smile', ex: ['sun', i % 2 ? 'seaA' : 'seaB', 'palm', i % 6 < 3 ? 'armLOut' : 'armROut', i % 6 < 3 ? 'armR' : 'armL', ...(i % 4 === 0 ? [['note', 3, -4 + (i % 3) * 0.5, 0.9]] : [])],
    })),
    F(1100, { eyes: 'wink', mouth: 'grin', cheeks: true, ex: ['sun', 'seaA', 'palm', 'armsUp'] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // In the wind: the cape behind it follows its body (dx, dy), lines of wind run past.
  const flown = (i, ms, f) => {
    const flap = i % 2 ? 'B' : 'A';
    const at = [f.dx || 0, f.dy || 0];
    return F(ms, { ...f, takes: ['cape'], ex: [...wind(i), [`cape${flap}`, ...at], [`capeFold${flap}`, ...at], 'capeTie', ...(f.ex || [])] });
  };
  const FLY = [[-1, 0], [-2, 0.5], [-2, 1], [-1.5, 1.5], [-1.5, 1.5], [-2, 1], [-2, 0.5], [-1.5, 0]];
  const cape = act('cape', [
     F(350, { eyes: 'right' }),
     flown(0, 160, { eyes: 'right', ex: ['armROut'] }),
     flown(1, 160, { eyes: 'right', brows: 'angry', mouth: 'smile', ex: ['armROut'] }),
     flown(2, 160, { sy: 0.88, sx: 1.05, eyes: 'right', brows: 'angry', mouth: 'smile' }),
     ...[...FLY, ...FLY.slice(2, 7)].map(([dy, dx], i) => flown(i + 3, 130, { dy, dx, noShadow: dy < -1.5, eyes: 'right', brows: 'angry', mouth: 'grin', ex: ['armROut'] })),
     flown(16, 150, { sy: 0.88, sx: 1.06, eyes: 'squint', mouth: 'smile' }),
     F(1000, { eyes: 'wink', mouth: 'grin', ex: ['armsOut'] }),
  ], { takes: ['ride'] });

  // Three beats on the ground, up among the clouds, and a bird comes to fly along.
  const beat = (i, ms, f) => F(ms, { ...f, takes: ['wings'], ex: [i % 2 ? 'wingsUp' : 'wingsDown', ...(f.ex || [])] });
  const GLIDE = [[-1, 0], [-1.5, 0], [-2, 0.5], [-2, 0.5], [-2, 0], [-2, 0], [-2, -0.5], [-2, -0.5], [-2, 0], [-1.5, 0], [-1, 0]];
  const wings = act('wings', [
    F(350, { eyes: 'up' }),
    times(4, (i) => beat(i + 1, 170, { dy: i % 2 ? -0.5 : 0, sy: i % 2 ? 1 : 0.95, eyes: 'up', mouth: i > 1 ? 'smile' : 'low', ex: i % 2 ? [['dust', -2, 10, 0.7], ['dust', 11, 10, 0.7]] : [] })),
    GLIDE.map(([dy, dx], i) => beat(i, 180, {
      dy, dx, noShadow: true, eyes: i < 3 ? 'wide' : i > 4 && i < 9 ? 'right' : 'happy', mouth: i < 3 ? 'open' : 'grin',
      ex: [['cloud', 7.5 - i * 0.9, 10, i && i < 10 ? 1 : 0.5], ...(i > 3 ? [[i % 2 ? 'birdA' : 'birdB', 10.5, -4.5 + (i % 3) * 0.5]] : []), ['feather', i % 2 ? -2 : -1.5, -1 + i]],
    })),
    beat(1, 160, { sy: 0.9, eyes: 'squint', mouth: 'smile' }),
    F(400, { eyes: 'up', mouth: 'low', ex: [['feather', 8.5, -3]] }), F(200, { eyes: 'up', mouth: 'low', ex: [['feather', 9.5, -1]] }),
    F(1000, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: [['feather', 10.5, 1]] }),
  ], { takes: ['hand', 'prop', 'ride'] });

  // One jump in the puddle: down, up and the water flies. `rainAt` adds the rain of the moment.
  const jump = (splash, rainAt, from) => [
    { ms: 150, sy: 0.86, sx: 1.08, eyes: 'down', mouth: 'low' },
    { ms: 130, dy: -2, eyes: 'wide', mouth: 'grin' },
    { ms: 130, dy: -2, eyes: 'happy', mouth: 'grin', ex: ['armsUp'] },
    { ms: 170, sy: 0.88, sx: 1.08, eyes: 'happy', mouth: 'grin', ex: [splash] },
    { ms: 170, eyes: 'happy', mouth: 'grin', ex: ['splashEnd'] },
  ].map(({ ms, ...f }, i) => F(ms, { ...f, ex: ['puddle', ...(f.ex || []), ...rainAt(from + i)] }));
  const splashing = (rainAt) => [
    F(500, { eyes: 'down', mouth: 'low', ex: ['puddle', ...rainAt(0)] }),
    ...jump('splashLow', rainAt, 1),
    ...jump('splashHigh', rainAt, 6),
    ...jump('splashHigh', rainAt, 11),
    F(800, { eyes: 'happy', mouth: 'smile', cheeks: true, ex: ['puddle', ...rainAt(16)] }),
  ];
  const rainBoots = act('rainBoots', splashing(() => []), { takes: ['prop', 'ride'] });
  const rainBootsRain = act('rainBoots', splashing(raining), { id: 'actRainBootsRain', when: { weather: ['rain', 'storm', 'drizzle'] }, takes: ['prop', 'ride'] });

  return { PARTS: Object.freeze({}), CLIPS: Object.freeze([glasses, monocle, scarf, bowtie, medal, backpack, cape, wings, sneakers, boots, kerchief, collar, tie, slippers, rainBoots, rainBootsRain, lei]) };
});
