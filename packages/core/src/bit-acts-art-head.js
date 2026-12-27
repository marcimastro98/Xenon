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

  /* The things in the acts of what Bit has on its head (bit-acts-head.js). Drawings only. */

  const EASEL = { attach: false };
  const eq = (n) => thing([0, 11 - n * 1.5], Array.from({ length: n }, (_, k) => {
    const ink = n - k > 5 ? 'R' : n - k > 3 ? 'Y' : 'G';
    return [ink.repeat(2), ink.repeat(2), '..'];
  }).flat(), { back: true });
  const box = (ink, dark) => thing([0, 0], [
    '.YY.YY.', '..YYY..', `${ink}${ink}${ink}Y${ink}${ink}${ink}`, `${ink}${ink}${ink}Y${ink}${ink}${ink}`, 'YYYYYYY', `${dark}${dark}${dark}Y${dark}${dark}${dark}`,
  ]);

  const PARTS = Object.freeze({
    twinkle: thing([0, 0], ['..Y..', '..Y..', 'YYWYY', '..Y..', '..Y..']),
    actHat: own('topHat'),
    // Out of the top of the hat, which covers what has not come up yet: a rabbit, then a bunch of flowers.
    rabbit: held([3.5, -5], [
      '.WW....WW.',
      '.WP....PW.',
      '.WP....PW.',
      '.WWWWWWWW.',
      'WWKWWWWKWW',
      'WWKWPPWKWW',
      'PWWWWWWWWP',
      '.WWWWWWWW.',
    ]),
    rabbitBlink: held([3.5, -5], [
      '.WW....WW.',
      '.WP....PW.',
      '.WP....PW.',
      '.WWWWWWWW.',
      'WWWWWWWWWW',
      'WKKWPPWKKW',
      'PWWWWWWWWP',
      '.WWWWWWWW.',
    ]),
    flowers: held([3.5, -5], [
      '.RR....YY.',
      'RRYR.PYYOY',
      'RYRRPPPYY.',
      '.RRPPYPPY.',
      '.G..PPP.G.',
      '.GG..P.GG.',
      '..GGGGGG..',
      '...GgGg...',
    ]),
    wandUp: held([10, -0.5], [
      '......WW',
      '.....WW.',
      '....KK..',
      '...KK...',
      '...KK...',
      '..KK....',
      '..KK....',
      '.@K.....',
      '@@@.....',
      '@@......',
    ]),
    wandTap: held([9.5, 0], [
      'WW.......',
      '.WKK.....',
      '...KKK...',
      '.....KKK.',
      '......@@@',
      '.....@@@.',
      '...@@@...',
      '.@@@.....',
      '.@@......',
    ]),

    hatBeanie: own('beanie'),
    breath: thing([0, 0], ['.WW.', 'WWWW', '.WW.'], { opacity: 0.6, line: false }),

    // The cap turned round, and its board: the wheels in two places, they roll.
    capBack: held([-1, -0.5], [
      '..........rRRRRr......',
      '.......rRRRRRRRRRRr...',
      '......rRRRRRRRRRRRRr..',
      '......RRRRRRRRRRRRRR..',
      '.....rRRRRRRRRRRRRRRr.',
      '.RRRRRRRRRRRKKKKRRRRR.',
      'RRRRRRRRrrrrrrrrrrrrr.',
    ]),
    boardA: held([0.5, 11], ['BBBBBBBBBBBBBBBBBBBBBB', '..WKW............WKW..']),
    boardB: held([0.5, 11], ['BBBBBBBBBBBBBBBBBBBBBB', '..KWK............KWK..']),

    // Asleep: the bubble at its nose, and the moon.
    snoozeS: held([7.5, 6], ['.I.', 'IWI', '.I.'], { opacity: 0.85 }),
    snoozeM: held([7.5, 5], ['..III..', '.IWWII.', '.IWIII.', '.IIIII.', '..III..'], { opacity: 0.85 }),
    snoozeL: held([7.5, 3.5], ['..IIIII..', '.IWWIIII.', 'IIWIIIIII', 'IIIIIIIII', 'IIIIIIIII', 'IIIIIIIcI', '.IIIIIcI.', '..IIIII..'], { opacity: 0.85 }),
    moon: thing([-2.5, -4.5], ['..YYYY.', '.YYY...', 'YYY....', 'YYY....', 'YYYY..Y', '.YYYYYY', '..YYYY.'], { back: true }),

    // A bar with its weights, and arms that reach over its head.
    barbell: thing([-2.5, 0], [
      '..KK..........................KK..',
      'SSKK..........................KKSS',
      'SSKK..........................KKSS',
      'SSKKLLLLLLLLLLLLLLLLLLLLLLLLLLKKSS',
      'SSKK..........................KKSS',
      'SSKK..........................KKSS',
      '..KK..........................KK..',
    ]),
    armsHigh: plain('body', [[1, 4], [0, 2, 1, 2], [10, 4], [11, 2, 1, 2]], { attach: true }),

    beeA: thing([0, 0], ['..II.II..', '...III...', '.KYKYKYY.', 'KYYKYKYKY', '.KYKYKYY.']),
    beeB: thing([0, 0.5], ['.IIIIII..', '.KYKYKYY.', 'KYYKYKYKY', '.KYKYKYY.']),

    eq1: eq(1), eq2: eq(2), eq3: eq(3), eq4: eq(4), eq5: eq(5), eq6: eq(6), eq7: eq(7),

    // The ball of a dance floor, turning, and its lights on the floor.
    discoA: thing([-2.5, -5], ['....S....', '....S....', '..LWLwL..', '.WLCLWLw.', 'LWLwLPLWL', 'WLPLWLwLC', 'LwLWLCLWL', '.LCLwLWL.', '..WLPLw..'], { back: true }),
    discoB: thing([-2.5, -5], ['....S....', '....S....', '..WLwLC..', '.LCLWLwL.', 'WLwLWLPLw', 'LPLWLwLWL', 'wLWLCLWLP', '.CLwLWLw.', '..LPLwL..'], { back: true }),
    lightC: plain('#5fd6e0', [[0, 10.5, 3.5, 1]], { back: true, opacity: 0.6 }),
    lightP: plain('#ff9cc0', [[0, 10.5, 3.5, 1]], { back: true, opacity: 0.6 }),
    lightV: plain('#9268e0', [[0, 10.5, 3.5, 1]], { back: true, opacity: 0.6 }),

    chestShut: thing([9.5, 7], [
      '.NNNNNNNN.', 'NNnNNNNnNN', 'NNnNNNNnNN', 'YYYYYYYYYY', 'NNnNYYNnNN', 'NNnNYYNnNN', 'NNnNNNNnNN', 'nnnnnnnnnn',
    ]),
    chestOpen: thing([9.5, 4.5], [
      '.NNNNNNNN.', 'NnnnnnnnnN', 'NnnnnnnnnN', 'YnnnnnnnnY', '..YYWYYY..', '.YYYYYYWY.', 'YYWYYRYYYY', 'YYYYYYYYYY', 'YYYYYYYYYY', 'NNnNYYNnNN', 'NNnNYYNnNN', 'NNnNNNNnNN', 'nnnnnnnnnn',
    ]),
    coin: thing([0, 0], ['.YY.', 'YWYy', 'YYYy', '.yy.']),

    pond: thing([9, 10.5], ['.CCCCCCCCCC.', 'CCWWCCCCCCCC', '.cccccccccc.'], { back: true }),
    rod: held([10, 0.5], ['.......Nn', '......N.L', '.....NN.L', '.....N..L', '....NN..L', '....N...L', '...NN...L', '...N....L', '..NN....L', '..N.....L', '@NN.....L', '@@......L', '@.......L', '........L', '........L', '........L', '........L']),
    rodBent: held([10, 1.5], ['....NNNn.', '...NN..Nn', '...N....n', '..NN....L', '..N.....L', '..N.....L', '.NN.....L', '.N......L', '@N......L', '@@......L', '@.......L', '........L', '........L', '........L', '........L']),
    rodCatch: held([10, -1], ['.......Nn', '......NNL', '.....NN.L', '....NN..L', '....N...L', '...NN...L', '...N....L', '..NN.....', '..N......', '.NN......', '.N.......', '@N.......', '@@.......', '@@.......', '@........']),
    bobber: thing([13.5, 9], ['RR', 'RR', 'WW']),
    fish: thing([12, 2.5], ['..OOO', '.OOOO', '.OKOO', 'OOOOO', 'OOOOo', '.OOoo', '..oo.', '..OO.', '.O.OO']),
    fishFlip: thing([12, 2.5], ['OOO..', 'OOOO.', 'OOKO.', 'OOOOO', 'oOOOO', 'ooOO.', '.oo..', '.OO..', 'OO.O.']),

    bowFly: own('bow'),
    bowShut: held([0.5, -0.5], ['..PP...PP..', '..PPP.PPP..', '...HPpPH...', '...PPpPP...', '...PPpPP...', '..PPP.PPP..', '..pp...pp..']),

    easel: thing([9.5, 1], [
      '....NN....', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'WWWWWWWWWW', 'NNNNNNNNNN', '..N....N..', '..N....N..', '..N....N..', '.N......N.', '.N......N.', '.N......N.', 'N........N', 'N........N', 'N........N',
    ], EASEL),
    paintSky: thing([10, 2], ['IIIIIIII', 'IIIIIIII', 'IIIIIIII'], { line: false }),
    paintLand: thing([10, 3.5], ['IIIIIIII', 'IGGIIIGG', 'GGGGGGGG', 'GgGGGgGG'], { line: false }),
    paintBit: thing([11, 2], ['..Y.', '..@.', '@@@@', '@K@K', '@@@@', '.@@.'], { line: false }),
    brush: thing([0, 0], ['RR...', 'RRL..', '..NN.', '...NN', '....N'], { line: false }),

    rainCloud: thing([0, 0], ['...LLLL...', '.LLWWLLLL.', 'LLLLLLLLLL', '.SSSSSSSS.']),
    plantMid: held([1, -3], ['..gGg.....', '.gGGGg.gg.', '..gGGggGGg', '....gGGGg.', '.gGg.Gg...', 'gGGGgG....', '.gGGgGgGg.', '....gGGGGg', '....G.gGg.', '....G.....', '...nGNn...', '...NNNNn..']),
    plantBig: held([0.5, -5], ['..YY.YY.YY.', '.YYYYYYYYYY', '..YYNNNNYY.', '.YYNNnNNNYY', '.YYNnNNnNYY', '..YYNNNNYY.', '.YYYYYYYYYY', '..YY.YY.YY.', '.....G.....', '.gGg.G..gGg', 'gGGGgGgGGGg', '.gGGGGGGGg.', '.....G.....', '....nGNn...', '....NNNNn..']),

    // Its goggles down on its eyes, and the little plane it flies: the propeller in two places.
    gogglesOn: own('goggles'),
    planeA: held([-2.5, 7.5], [
      'RRR............................W.',
      'RRRR...........................W.',
      '.RRRR..........................W.',
      '.RRRRRRRRRRRRRRRRRRRRRRRRRRR...W.',
      '.WWWWWWWWWWWWWWWWWWWWWWWWWWWRYYKY',
      '..rRRRRRRLLLLLLLLLLLRRRRRRRRRYYKY',
      '....rrrrLLLLLLLLLLLLLrrrrrrr...W.',
      '........SSSSSSSSSSSSS..........W.',
      '...............................W.',
    ]),
    planeB: held([-2.5, 7.5], [
      'RRR..............................',
      'RRRR.............................',
      '.RRRR............................',
      '.RRRRRRRRRRRRRRRRRRRRRRRRRRR...w.',
      '.WWWWWWWWWWWWWWWWWWWWWWWWWWWRYYKY',
      '..rRRRRRRLLLLLLLLLLLRRRRRRRRRYYKY',
      '....rrrrLLLLLLLLLLLLLrrrrrrr...w.',
      '........SSSSSSSSSSSSS............',
    ]),

    sack: thing([-2.5, 6], ['...NN....', '..TNNT...', '...NN....', '..NNNNN..', '.NNNNNNN.', 'NNNNNNNNN', 'NNNNNNNNN', 'NnNNNNNNN', 'NnnNNNNNn', '.nnnnnnn.']),
    boxR: box('R', 'r'), boxG: box('G', 'g'), boxB: box('B', 'b'),

    // Coloured lights along the antlers, on in turn, and the nose that shines.
    lightsA: held([-0.5, -1.5], ['R.....Y..........R.....Y..', '..........................', '...C..................C...', '......P..........P........', '.......Y........Y.........']),
    lightsB: held([-0.5, -1.5], ['......C..........Y......R.', '.P........................', '....................P.....', '.....R............C.......', '........G......G..........']),
    redNose: held([5, 6], ['RRRR', 'RPRR'], { line: false }),
    noseGlow: plain('#ff5a4d', [[4, 5.5, 4, 2], [4.5, 5, 3, 3]], { attach: true, opacity: 0.35 }),

    cauldron: thing([9.5, 6.5], ['.GGWGGGGG.', 'SSSSSSSSSS', '.LSsssssS.', 'SLSsssssss', 'SLSsssssss', 'SSssssssss', '.Ssssssss.', '.SS....ss.', '.S......s.']),
    ladle: held([10, 2.5], ['....NN', '...NN.', '...N..', '..NN..', '..N...', '@@N...', '@@....', '@.....']),
    brew: thing([0, 0], ['.GG.', 'GWGG', 'GGGG', '.GG.'], { opacity: 0.9, line: false }),
    smoke: thing([0, 0], ['..VVV...', '.VVVVVV.', 'VVVVVVVV', 'VvVVVVvV', '.VVVvVV.', '..VV....'], { opacity: 0.8, line: false }),
    batA: thing([0, 0], ['V........V', 'VV.V..V.VV', 'VVVVVVVVVV', '.VVYVVYVV.', '....VV....']),
    batB: thing([0, 0], ['...V..V...', '..VVVVVV..', '.VVYVVYVV.', 'VVVVVVVVVV', 'VV..VV..VV', 'V........V']),

    cake: thing([9.5, 7], ['....WW....', '....RR....', '....WW....', '.PPPPPPPP.', 'PPPWPPPWPP', 'EPEEPEEEPE', 'EEEEEEEEEE', 'LLLLLLLLLL']),
    flameA: thing([11.5, 5.5], ['.O', 'OY', 'YY'], { line: false }),
    flameB: thing([11.5, 5.5], ['O.', 'YO', 'YY'], { line: false }),
    wick: thing([11.5, 4.5], ['.L', 'L.', '.L'], { opacity: 0.7, line: false }),
    blow: thing([0, 0], ['LL..LL.', '.......', 'LLLL..L'], { opacity: 0.8, line: false }),

    carpetS: thing([-2.5, 10.5], ['YYYYYYYYYYYYr..', 'RRRRRRRRRRRRRr.', 'YYYYYYYYYYYYr..'], { back: true }),
    carpetM: thing([-2.5, 10.5], ['YYYYYYYYYYYYYYYYYYYYYYYr..', 'RRRRRRRRRRRRRRRRRRRRRRRRr.', 'YYYYYYYYYYYYYYYYYYYYYYYr..'], { back: true }),
    carpetL: thing([-2.5, 10.5], ['Y'.repeat(34), 'R'.repeat(34), 'Y'.repeat(34)], { back: true }),
    sceptre: held([10, -1.5], ['..YYYY.', '.YRRRRY', '.YRPRRY', '.YRRRRY', '..YYYY.', '...YY..', '...YY..', '...YY..', '...YY..', '...YY..', '@@@YY..', '@@@YY..', '...YY..', '...yy..']),
  });

  return { PARTS, CLIPS: Object.freeze([]) };
});
