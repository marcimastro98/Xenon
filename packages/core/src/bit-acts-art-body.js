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

  const { thing, held, plain } = kit;

  /* The things in the acts of what Bit wears on its face, neck, back and feet (bit-acts-body.js). Drawings only. */

  const ON_IT = { line: false }; // a detail on another thing, which has the outline
  const BEHIND = { back: true };
  const CAPE = { inks: Object.freeze({ A: '#ee4b52' }), back: true };
  /** A pair of wings from the left one: the same on the other side of the body. */
  const wings = (y, rows) => thing([-2.5, y], rows.map((r) => `${r}..........${[...r].reverse().join('')}`), BEHIND);
  const WATER = { line: false }; // on a light ground an outline around each drop would be all one sees

  const PARTS = Object.freeze({
    // Its sum on the board, line after line, and the light on its lenses when it comes out.
    board: thing([9.5, -1], [
      'NNNNNNNNNN', ...Array(12).fill('NggggggggN'), 'NNNNNNNNNN', '.N......N.', '.N......N.', '.N......N.', '.N......N.', '.N......N.', '.N......N.', '.N......N.', 'N........N', 'N........N', 'N........N',
    ], BEHIND),
    sum1: thing([10, 0], ['W.W..W..', '.W..WWW.', 'W.W..W..'], { ...ON_IT, back: true }),
    sum2: thing([10, 2], ['WW.WW.W.', '.WWW..WW', 'WW.WW.W.'], { ...ON_IT, back: true }),
    sum3: thing([10, 3.5], ['.PP..PP.', 'PPPPPPPP', '.PPPPPP.', '...PP...'], { ...ON_IT, back: true }),
    chalk: thing([0, 0], ['WW', 'WW'], ON_IT),
    lensShine: thing([3, 3.5], ['IIIWI..IIIWI', 'IIWII..IIWII', 'IWIII..IWIII', 'WIIIW..WIIIW', 'IIIWI..IIIWI', 'IIWII..IIWII'], ON_IT),

    bigLens: held([4.5, 1.5], [
      '....YYYYYY....', '..YYYWWWWYYY..', '.YYWWWWWWWWYY.', '.YWWWWWWWWWWY.', 'YYWWWWWWWWWWYY', 'YWWWWWWWWWWWWY', 'YWWWWWWWWWWWWY', 'YWWWWWWWWWWWWY', 'YYWWWWWWWWWWYY', '.YWWWWWWWWWWY.', '.YYWWWWWWWWYY.', '..YYYWWWWYYY..', '....yyyyyy....',
    ]),
    footprint: plain('#a4673a', [[0, 0, 1, 0.5], [1.5, 0.5, 1, 0.5]]),
    ladybug: thing([0, 0], ['..KKK..', '.RRKRR.', 'RKRKRKR', 'RRRKRRR', '.K.K.K.']),
    ladybugFly: thing([0, 0], ['WW...WW', '.WWKWW.', '.RRKRR.', 'RKRKRKR', '.RRKRR.']),

    // The scarf caught by the wind, its long tail in two places.
    scarfWindA: held([-2.5, 7], [
      '........RRW............WRR', '........RRWW..........WWRR', 'RRWWR...RRWWR........RWWRR', 'RRWWRRRRWRRWWRRRRWWRRRRWWR', '.rwwrrWWRrwwrrrrwwrrrrwwr.', '.....rwwrr................',
    ]),
    scarfWindB: held([-2.5, 7], [
      '........RRW............WRR', '........RRWW..........WWRR', '...RRWWRRRWWR........RWWRR', '.RRRRWWRWRRWWRRRRWWRRRRWWR', 'WWRRrwwrRrwwrrrrwwrrrrwwr.', 'WWrr......................',
    ]),
    scarfUp: held([1.5, 6], [
      '.RRWWRRRRWWRRRRWWR.', 'RRRWWRRRRWWRRRRWWRR', 'RRRWWRRRRWWRRRRWWRR', 'rrrwwrrrrwwrrrrwwrr', 'RRRWWRRRRWWRRRRWWRR', 'rrrwwrrrrwwrrrrwwrr', '............RRWW...', '............RRWW...', '............WWRR...',
    ]),
    leaf: thing([0, 0], ['.OO', 'OoO', 'oO.'], ON_IT),
    windLong: plain('#c3ccd8', [[0, 0, 4, 0.5]], { back: true, opacity: 0.75 }),
    windShort: plain('#c3ccd8', [[0, 0, 2, 0.5]], { back: true, opacity: 0.55 }),

    // The bow tie turning like a propeller, faster than one can see.
    bowUp: held([4.5, 7], ['.RRRR.', 'RPRRRR', '.RRRR.', '..HH..', '..HH..', '.RRRR.', 'RRRRPR', '.RRRR.']),
    bowDiagA: held([3.5, 7.5], ['RRR.......', 'RPRRR.....', 'RRRRHH....', '...RHHRRRR', '.....RRRPR', '.......RRR']),
    bowDiagB: held([3.5, 7.5], ['.......RRR', '.....RRRPR', '...RHHRRRR', 'RRRRHHR...', 'RPRRR.....', 'RRR.......']),
    bowBlur: held([2.5, 7], ['.....RRRR.....', '..RRRPPPPRRR..', '.RPPRRRRRRPPR.', 'RPRRRRHHRRRRPR', 'RPRRRRHHRRRRPR', '.RPPRRRRRRPPR.', '..RRRPPPPRRR..', '.....RRRR.....'], { opacity: 0.85 }),

    podium: thing([-2.5, 9], [
      '......YYYYYYYYYYYYYYYYYYYYYY......', '......WWWWWWWWWWYYWWWWWWWWWW......', 'LLLLLLWWWWWWWWWYYYWWWWWWWWWWTTTTTT', 'LLLLLLWWWWWWWWWWYYWWWWWWWWWWTTTTTT',
    ], BEHIND),
    beamL: plain('#ffd44f', [[-2, -4, 1, 1], [-1.5, -3, 2, 1], [-1, -2, 2.5, 1], [-0.5, -1, 3, 1]], { back: true, opacity: 0.35 }),
    beamR: plain('#ffd44f', [[13, -4, 1, 1], [11.5, -3, 2, 1], [10.5, -2, 2.5, 1], [9.5, -1, 3, 1]], { back: true, opacity: 0.35 }),
    paperR: plain('#ee4b52', [[0, 0, 1, 0.5]]), paperY: plain('#ffd44f', [[0, 0, 0.5, 1]]), paperB: plain('#4f8ff0', [[0, 0, 1, 0.5]]), paperG: plain('#62c96b', [[0, 0, 0.5, 1]]),

    // On its way: trees going by, and the flag of the top.
    pine: thing([0, 0], ['...GG...', '..GGGG..', '..gGGG..', '.GGGGGG.', '..GGGG..', '.gGGGGG.', 'GGGGGGGG', '.gGGGGG.', 'gGGGGGGG', 'GGGGGgGG', '...NN...', '...NN...', '...NN...', '...NN...', '...NN...'], BEHIND),
    bush: thing([0, 0], ['..GGG.GG..', '.GGgGGGGG.', 'GGGGGGgGGG', 'GgGGGGGGGG']),
    peak: thing([-2.5, 9], [
      '..........LLLLLLLLLLLLLL..........', '.......LLLLLWWLLLLLWWLLLLLL.......', '....LLLLSLLLLLLLLSLLLLLLLSLLLL....', 'LLLLLSLLLLLLSLLLLLLLLLSLLLLLLLLLLL',
    ], BEHIND),
    flagA: thing([11, 0], ['N.......', 'NRRRR...', 'NRRRRRR.', 'NRRWWRR.', 'NRRRRRR.', 'NRRRRR..', ...Array(12).fill('N.......')], BEHIND),
    flagB: thing([11, 0], ['N.......', 'NRRR....', 'NRRRRR..', 'NRWWRRR.', 'NRRRRRR.', 'N.RRRRR.', ...Array(12).fill('N.......')], BEHIND),

    finish: thing([11.5, -1], ['KKWWKK', 'WWKKWW', 'KKWWKK', 'WWKKWW', ...Array(20).fill('LL....')], BEHIND),
    tapeA: held([1.5, 6.5], ['WW..............WW', 'WWWWWWWWWWWWWWWWWW', 'RRRRRRRRRRRRRRRRRR'], ON_IT),
    tapeB: thing([9.5, 6.5], ['WWWW', 'WWWW', 'RRRR'], ON_IT),
    speed: plain('#c3ccd8', [[0, 0, 2.5, 0.5], [0.5, 1.5, 1.5, 0.5]], { opacity: 0.8 }),

    crackS: thing([3.5, 11], ['..S..S.S..', '...SS.S...']),
    crackL: thing([-2, 11], ['S..S.SS...SS..S..S.SS..SS...SS.S', '.SS.S..SSS..SS.SS.S..SS..SSS..S.']),
    stone: thing([0, 0], ['.LL.', 'LLLS', 'SSSS']),
    hill: thing([10, 9.5], ['...nnnn..', '.nnnNnnn.', 'nnNnnnNnn']),
    mole: thing([10.5, 6], ['..SSSS.', '.SSSSSS', '.SKSSKS', '.SSPPSS', 'WSSSSSS', '.SSWWSS', '.SSSSSS']),
    moleUp: thing([10.5, 7.5], ['..SSSS.', '.SSSSSS', '.SKSSKS', '.SSPPSS']),

    // The rope over its head in two places, thrown, and what it catches.
    lassoA: thing([0.5, -5], ['....TTTTTTTTTTTT......', '..TT............TT....', '.TT..............TT...', '...TTTTTTTTTTTTTT.....', '.................TT...', '..................TT..', '...................T..', '...................TT.'], ON_IT),
    lassoB: thing([0.5, -5], ['......TTTTTTTTTTTT....', '....TT............TT..', '...TT..............TT.', '.....TTTTTTTTTTTTTT...', '..................TT..', '...................T..', '...................T..', '...................TT.'], ON_IT),
    lassoTight: thing([10, 4], ['......TTTT', 'TTTTTTTTTT', '......TTTT'], ON_IT),
    cactus: thing([10.5, 1.5], ['...PP...', '..GGGG..', '..GgGG..', 'G.GGGG..', 'G.GGgG.G', 'G.GGGG.G', 'GGGgGG.G', '..GGGGGG', '..GGGG..', '..GgGG..', '..GGGG..', '..GGgG..', '..GGGG..', '..GGGG..', '..GgGG..', '..GGGG..', '..GGGG..', 'TTTTTTTT', 'tttttttt']),
    cactusEyes: thing([11.5, 3], ['K..K', '....', '.KK.'], ON_IT),

    yarnA: thing([0, 0], ['..VVVV..', '.VvVVVV.', 'VVVvVVvV', 'VVVVvVVV', 'VvVVVvVV', 'VVvVVVVV', '.VVvVVV.', '..VVVV..']),
    yarnB: thing([0, 0], ['..VVVV..', '.VVVvVV.', 'VvVVVVvV', 'VVvVVVVV', 'VVVvVVVv', 'VVVVvVVV', '.VvVVVV.', '..VVVV..']),
    thread: plain('#9268e0', [[-2.5, 10.5, 4, 0.5], [1, 11, 5, 0.5], [6, 10.5, 4, 0.5]]),
    tangle: held([1.5, 4.5], ['V.................', '.VVV..........VVVV', '....VVVVV..VVVV...', '.........VV.......', '......VVV..VVVVVVV', 'VVVVVV............', '..................', '.VVVVVVVVVVVVVVVV.', 'V................V'], ON_IT),
    ringL: plain('#ffd44f', [[3.5, 10, 0.5, 1], [3, 9.5, 0.5, 0.5]], { attach: true }),
    ringR: plain('#ffd44f', [[8, 10, 0.5, 1], [8.5, 9.5, 0.5, 0.5]], { attach: true }),

    papers: thing([9.5, 8.5], ['WWWWWWWWWW', 'wwwwwwwwww', 'WWWWWWWWWW', 'wwwwwwwwww', 'WWWWWWWWWW']),
    page: thing([9.5, 7.5], ['WWWWWWWWWW', 'WSSSSSSWWW'], ON_IT),
    pageOk: thing([9.5, 5], ['WWWWWWWWWW', 'WSSSSSWWWW', 'WWWWWWWWWW', 'WSSSWWRRWW', 'WWWWWRWWRW', 'WSSSWRWWRW', 'WWWWWWRRWW', 'WWWWWWWWWW']),
    stamp: thing([0, 0], ['..NN..', '..NN..', '..NN..', '.NNNN.', 'RRRRRR', 'RRRRRR']),

    // The slippers on their own: two rabbits that hop.
    bunny: thing([0, 0], ['.PP..PP.', '.PH..HP.', '.PH..HP.', 'PHHHHHHP', 'HHKHHKHH', 'HHHPPHHH', 'PPPPPPPP']),

    palm: thing([9, -4], [
      '..GGG..GGG.', '.GGGGGGGGGG', 'GGgGGGGgGGG', 'G..GGNNGG.G', 'G.GG.NN.GG.', '..G..NN..G.', '....NNn....', '....NN.....', '....NNn....', '....NN.....', '...NNn.....', '...NN......', ...Array(9).fill(['...NNn.....', '...NN......']).flat(),
    ], BEHIND),
    sun: thing([-2.5, -4.5], ['..YYYY..', '.YYYYYY.', 'YYYYYYYY', 'YYYYYYYY', 'YYYYYYYY', '.YYYYYY.', '..YYYY..'], BEHIND),
    seaA: thing([-2.5, 9.5], ['..WW......WW......WW......WW......', 'CCCCCC..CCCCCC..CCCCCC..CCCCCC..CC', 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC', 'cccccccccccccccccccccccccccccccccc'], BEHIND),
    seaB: thing([-2.5, 9.5], ['......WW......WW......WW......WW..', 'CC..CCCCCC..CCCCCC..CCCCCC..CCCCCC', 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC', 'cccccccccccccccccccccccccccccccccc'], BEHIND),

    wingsUp: wings(-1, [
      '.WWW........', 'WWWWW.......', 'WWwWWW......', 'WWWwWWW.....', '.WWWwWWW....', '.WwWWWwWW...', '..WWwWWWWW..', '..wWWWwWWWW.', '...wWWWWWWWW', '....wwWWWWWW', '......wwWWWW', '.........www',
    ]),
    wingsDown: wings(3, [
      '.......WWWWW', '.....WWWWWWW', '...WWWWWWWWW', '..WWWwWWWWWW', '.WWWwWWWwWWW', '.WWwWWWwWWW.', 'WWWWWwWWWW..', 'WWwWWWwWW...', 'WWWWwWWW....', '.WwWWWw.....', '.WWWWw......', '..www.......',
    ]),
    feather: thing([0, 0], ['..W', '.WW', 'WWw', 'w..']),
    birdA: thing([0, 0], ['.b...b..', '.bb.bb..', '..BBBBB.', '...BBKBO', '....BBB.']),
    birdB: thing([0, 0], ['...BBBB.', 'B.BBBKBO', '.BBBBBB.', '..bbb...', '..b.....']),

    // The cape in the wind, blown behind Bit, and tied at its neck.
    capeA: thing([-2.5, 3], [
      '.........AAAAA',
      '......AAAAAAAA',
      '..AAAAAAAAAAAA',
      'AAAAAAAAAAAAAA',
      'AAAAAAAAAAAAAA',
      '.AAAAAAAAAAAAA',
      '...AAAAAAAAAAA',
      '.AAAAAAAAAAAAA',
      'AAAAAAAAAAAAAA',
      'AA.AAAAAAAAAAA',
      '.....AAAAAAAAA',
    ], CAPE),
    capeB: thing([-2.5, 3], [
      '.........AAAAA',
      '.......AAAAAAA',
      '....AAAAAAAAAA',
      '..AAAAAAAAAAAA',
      '.AAAAAAAAAAAAA',
      'AAAAAAAAAAAAAA',
      'AAAAAAAAAAAAAA',
      '.AAAAAAAAAAAAA',
      '...AAAAAAAAAAA',
      '..AAAAAAAAAAAA',
      '.AAA..AAAAAAAA',
      '........AAAAAA',
    ], CAPE),
    capeFoldA: Object.freeze({ fill: '#0d1117', cells: [[-1.5, 5.5, 4, 0.5], [0, 6, 2.5, 0.5], [-1, 7.5, 3.5, 0.5]], attach: false, back: true, opacity: 0.3 }),
    capeFoldB: Object.freeze({ fill: '#0d1117', cells: [[-0.5, 4.5, 3, 0.5], [-1.5, 6.5, 4, 0.5], [0.5, 7, 2, 0.5]], attach: false, back: true, opacity: 0.3 }),
    capeTie: held([2, 8], [
      'AAAAAAAAAAAAAAAA',
      '.AAAAAAYYAAAAAA.',
      '.......YY.......',
    ], { inks: Object.freeze({ A: '#ee4b52', Y: '#ffd44f' }) }),
    puddle: thing([-1, 10.5], [
      '....cCCCCCCCCCCCCCCCCCCc....',
      '..cCCWWWCCCCCCCCCCCCWWCCCc..',
      '....cccccccccccccccccccc....',
    ], { back: true }),
    splashLow: thing([-2.5, 8], [
      '....C........................C....',
      '..C...C....................C...C..',
      '.....CWC..................CWC.....',
      '...C..CCC................CCC..C...',
      '......CCCC..............CCCC......',
      '.......CCCC............CCCC.......',
    ], WATER),
    splashHigh: thing([-2.5, 5], [
      '...C..........................C...',
      '.......C..................C.......',
      '.C...........................C....',
      '.....C.CC................CC.C.....',
      '..C...CWC................CWC...C..',
      '......CWC................CWC......',
      'C....CCWCC..............CCWCC....C',
      '...C..CCCC..............CCCC..C...',
      '.......CCCC............CCCC.......',
      '......CCCCC............CCCCC......',
      '........CCCC..........CCCC........',
    ], WATER),
    splashEnd: thing([-2.5, 9], [
      'C...C........................C...C',
      '..C...C....................C...C..',
      '....C...C................C...C....',
    ], WATER),
    rain: Object.freeze({ fill: '#7dd3fc', cells: [[0, 0, 0.5, 1.5]], attach: false, back: true, opacity: 0.85 }),
  });

  return { PARTS, CLIPS: Object.freeze([]) };
});
