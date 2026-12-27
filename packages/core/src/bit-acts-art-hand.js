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

  const { thing, held, plain, own } = kit;

  /* The things in the acts of what Bit holds, rides and lives in (bit-acts-hand.js). Drawings only. */

  const button = (ink) => thing([0, 0], [`.${ink}${ink}.`, `${ink}W${ink}${ink}`, `${ink.repeat(4)}`, `.${ink}${ink}.`]);
  const ON_IT = { line: false }; // a detail on another thing, which has the outline
  const BEHIND = { back: true };
  const scoop = (ink, light) => thing([0, 0], [`..${ink.repeat(4)}..`, `.${ink}${light}${ink.repeat(4)}.`, ink.repeat(8), ink.repeat(8), `.${ink.repeat(6)}.`]);

  const PARTS = Object.freeze({
    camera: own('camera'), book: own('book'), lollipop: own('lollipop'),
    cookie: thing([0, 0], ['.TTTT.', 'TTnTTT', 'TTTTnT', 'TnTTTT', 'TTTnTT', '.TTTT.']),
    cookieBit: thing([0, 0], ['.TTT..', 'TTnT..', 'TTTT..', 'TnTTTT', 'TTTnTT', '.TTTT.']),
    cookieHalf: thing([0, 0], ['TTnTTT', 'TTTTnT', '.TTTT.']),
    splashMug: thing([10, 1], ['..n..n..', 'n...n..n', '..nn.n..', '.nnnnn..'], ON_IT),
    ripple: thing([10.5, 3.5], ['..nn.', 'nnnnn'], ON_IT),

    // The camera at its eye, the flash, and the picture that comes out and clears up.
    cameraUp: held([3, 3], [
      '...LLLL..RR...', 'SSSSSSSSSSSSSS', 'KKKKKLLLLKKKKK', 'KKKKLccccLKKKK', 'KKKLcCWcccLKKK', 'KKKLcWccccLKKK', 'KKKKLccccLKKKK', 'KKKKKLLLLKKKKK', 'SSSSSSSSSSSSSS',
    ]),
    flash: plain('#ffffff', [[5.5, -1.5, 1, 2], [0, 4.5, 2, 1], [10, 4.5, 2, 1], [1, 0.5, 1.5, 1.5], [9.5, 0.5, 1.5, 1.5]], { opacity: 0.95 }),
    flashFar: plain('#ffffff', [[5.5, -4, 1, 1.5], [-2.5, 4.5, 1.5, 1], [13, 4.5, 1.5, 1], [-1, -1.5, 1.5, 1.5], [11.5, -1.5, 1.5, 1.5], [-1, 9, 1.5, 1.5], [11.5, 9, 1.5, 1.5]], { opacity: 0.9 }),
    photo: held([9.5, 2], ['WWWWWWWWWW', 'WSSSSSSSSW', 'WSSSSSSSSW', 'WSSSSSSSSW', 'WSSSSSSSSW', 'WSSSSSSSSW', 'WSSSSSSSSW', 'WWWWWWWWWW', '@WWWWWWWWW', '@WWWWWWWWW']),
    photoMid: thing([10, 2.5], ['IIIIIIII', 'IIILLIII', 'IILLLLII', 'IILLLLII', 'IILLLLII', 'IIILLIII'], ON_IT),
    photoBit: thing([10, 2.5], ['IIIYIIII', 'II@@@@II', 'I@K@@K@I', 'I@@@@@@I', 'I@@KK@@I', 'II@II@II'], ON_IT),

    lolly2: held([10, 1.5], ['.RRRR.', 'RWWWWR', 'RWRRWR', 'RWRWWR', 'RWWRRR', '.RRRR.', '..WW..', '..WW..', '..WW..', '@@WW..', '@@WW..', '..WW..', '..ww..']),
    lolly3: held([10, 2.5], ['..RR..', '.RWWR.', '.RWRR.', '..RR..', '..WW..', '..WW..', '..WW..', '@@WW..', '@@WW..', '..WW..', '..ww..']),
    lollyStick: held([10, 4.5], ['..WW..', '..WW..', '..WW..', '@@WW..', '@@WW..', '..WW..', '..ww..']),
    lick: plain('#ff8fa3', [[7, 7.5, 2, 1], [8.5, 7, 1, 1]], { attach: true }),

    // What stands up out of an open book.
    castleS: thing([2.5, 5.5], ['L..LL....LL..L', 'LLLLL....LLLLL', 'LLLLLLLLLLLLLL', 'LLKKLLnnLLKKLL', 'LLLLLLnnLLLLLL']),
    castleL: thing([2.5, 1], [
      '.RR........RR.', '.RRR......RRR.', '.K..........K.', 'L.L.L.LL.L.L.L', 'LLLLL.LL.LLLLL', 'LLLLLLLLLLLLLL', 'LKLLLLLLLLLLKL', 'LKLLLLKKLLLLKL', 'LLLLLLKKLLLLLL', 'SLLLLLLLLLLLLS', 'SLLLLnnnnLLLLS', 'SLLLnnnnnnLLLS', 'SLLLnnnnnnLLLS', 'SLLLnnnnnnLLLS',
    ]),
    dragonA: thing([0, 0], ['..GG......', 'GGKG..gg..', 'GGGGgggg..', '...GGgg..G', '...GGGGGGG', '...G..G...']),
    dragonB: thing([0, 0], ['..GG......', 'GGKG......', 'GGGG......', '...GGGG..G', '...GgggGGG', '...Gggg...']),
    fire: thing([0, 0], ['O.OO.', '.OYYO', 'O.OO.'], ON_IT),

    guitarPlay: held([-1, 5], [
      '.........................NNN', '......................NNnNNN', '.rr..rr............NNnNN....', 'rRRrrRRr........NNnNN.......', 'rRRRRRRRr....NNnNN..........', 'RRWWWRRRRrNNnNN.............', 'RRWKKKKKKKnNN...............', 'RRWWWRRRRr..................', 'rRRRRRRRr...................', 'rRRrrRRr....................', '.rr..rr.....................',
    ]),
    amp: thing([10.5, 6.5], ['KKKKKKKK', 'KRKYKYKK', 'KKKKKKKK', 'KSSSSSSK', 'KSssssSK', 'KSsLLsSK', 'KSssssSK', 'KSSSSSSK', 'KKKKKKKK'], BEHIND),
    ampLoud: thing([10.5, 6.5], ['KKKKKKKK', 'KRKYKYKK', 'KSSSSSSK', 'SSssssSS', 'SssLLssS', 'SssLLssS', 'SSssssSS', 'KSSSSSSK', 'KKKKKKKK'], BEHIND),
    bolt: thing([0, 0], ['..YYY', '.YYY.', 'YYYY.', '..YY.', '.YY..', '.Y...']),

    pumpkinLit: held([10, 3.5], ['....gg..', '...gG...', '.oOooOo.', 'oOoOOoOo', 'OYOOOOYO', 'OYYOOYYO', 'OOOOOOOO', 'OYOYYOYO', 'oOYYYYOo', '.oOooOo.']),
    glow: plain('#ffd44f', [[10.5, 3, 3, 1], [9.5, 4, 5, 1], [9, 5, 5.5, 2.5], [9.5, 7.5, 5, 1], [10.5, 8.5, 3, 0.5]], { back: true, opacity: 0.3 }),
    ghostS: thing([0, 0], ['.WW.', 'WWWW', 'WKKW', 'WWWW', 'W.WW'], { opacity: 0.9 }),
    ghostA: thing([0, 0], ['..WWWW..', '.WWWWWW.', 'WWKWWKWW', 'WWKWWKWW', 'WWWWWWWW', 'WWWKKWWW', 'WWWWWWWW', 'WWWWWWWW', 'WW.WW.WW'], { opacity: 0.9 }),
    ghostB: thing([0, 0], ['..WWWW..', '.WWWWWW.', 'WWKWWKWW', 'WWKWWKWW', 'WWWWWWWW', 'WWWKKWWW', 'WWWWWWWW', 'WWWWWWWW', '.WW..WW.'], { opacity: 0.9 }),
    nightMoon: thing([-2.5, -4.5], ['..YYYY..', '.YYYYYY.', 'YYYYyYYY', 'YYyYYYYY', 'YYYYYYYY', '.YYYYYY.', '..YYYY..'], BEHIND),

    cone: held([10, 5], ['EEEEEEEE', '.tTtTtT.', '@@TtTt..', '@@tTtT..', '...Tt...', '...tT...', '...t....']),
    scoopP: scoop('P', 'H'), scoopG: scoop('G', 'W'), scoopE: scoop('E', 'W'), scoopC: scoop('C', 'W'),
    meltP: held([3, 1], ['..PPPPPPPP..', '.PPHPPPPPPP.', 'PPHPPPPPPPPP', 'PPPPPPPPPPPP', 'PP.PPP.PP.PP', '.P..P...P...']),

    // Outside its home at night: the fire, a sweet on a stick, smoke from the chimney.
    logs: thing([9.5, 9.5], ['.NN....NN.', '..NNNNNN..', 'NNNnnnnNNN']),
    fireA: thing([10.5, 5.5], ['...O....', '..OO..O.', '..OYO.O.', '.OOYYOO.', '.OYYYYO.', 'OOYWWYO.', 'OYYWWYYO', '.OYYYYO.']),
    fireB: thing([10.5, 5.5], ['....O...', '.O..OO..', '.O.OYO..', '.OOYYOO.', '.OYYYYO.', '.OYWWYOO', 'OYYWWYYO', '.OYYYYO.']),
    marshRaw: held([9.5, 4], ['....WWW', '....WWW', '...nWWW', '..nn...', '.nn....', '@n.....', '@......']),
    marshDone: held([9.5, 4], ['....EEE', '....TET', '...nTTT', '..nn...', '.nn....', '@n.....', '@......']),
    chimneySmoke: thing([0, 0], ['.LL.', 'LLLL', '.LL.'], { opacity: 0.7, line: false, back: true }),

    // The two ramps it goes up and down between.
    ramps: thing([-2.5, 8], ['T', 'TT', 'Tt', 'TTT', 'TtTT', 'TTtTTT', 'TtTTTTTTT'].map((left) => left.padEnd(17, '.') + [...left].reverse().join('').padStart(17, '.')), BEHIND),
    skateSpark: thing([0, 0], ['Y..Y', '.WY.', 'Y..O'], ON_IT),

    // Its lantern with the light gone out, and who brings it back.
    lanternOut: thing([10.5, 4.5], ['..LLL..', '.L...L.', '.L...L.', '.SSSSS.', 'sSSSSSs', '.LsssL.', '.LsssL.', '.LsssL.', '.LsssL.', '.LsssL.', '.SSSSS.', 'sSSSSSs', 'sssssss']),
    firefly: thing([0, 0], ['.Y.', 'YWY', '.Y.'], ON_IT),

    // Down the slope: the ground, a bump, the snow it throws up.
    slope: thing([-2.5, 11], ['W'.repeat(34), 'I'.repeat(34)], BEHIND),
    bump: thing([0, 0], ['....WWWW....', '..WWWWWWWW..', 'WWWWWWWWWWWW'], BEHIND),
    snowPine: thing([0, 0], ['...WW...', '..WWWW..', '..GGGG..', '.WWWWWW.', '..GGGG..', '.WGGGGW.', 'WWWWGGWW', '.gGGGGg.', 'gGGGGGGg', '...NN...', '...NN...', '...NN...'], BEHIND),
    spray: thing([-2.5, 8.5], ['W....W..', '..W.....', 'W..WW.W.', '..WWW.WW', 'WWWWWWWW'], ON_IT),

    actBalloon: own('balloon'),
    cloud: thing([0, 0], [
      '....WWWW......',
      '..WWWWWWWW.WW.',
      'WWWWWWWWWWWWWW',
      '.wwwwwwwwwwww.',
    ]),
    cloudFar: thing([0, 0], [
      '..WWWW...',
      'WWWWWWWWW',
      '.wwwwwww.',
    ], { back: true, opacity: 0.6, line: false }),
    popY: button('Y'), popG: button('G'), popR: button('R'), popB: button('B'),
    trophy: held([10, -1.5], [
      '.YYYYYYY.',
      'YYWYYYYyY',
      'Y.WYYYy.Y',
      'YYWYYYyYY',
      '..YYYYy..',
      '...YYy...',
      '....y....',
      '...YYy...',
      '..NNNNN..',
      '..nnnnn..',
    ]),
  });

  return { PARTS, CLIPS: Object.freeze([]) };
});
