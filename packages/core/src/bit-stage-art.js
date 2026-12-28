;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe);
  if (node) { module.exports = mod; return; }
  root.Xenon.bitStageArt = mod; // the clips at its desk read where the glass and the words are
  if (root.Xenon.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (wardrobe) => {
  'use strict';

  /* Bit's two computers and the small marks around it, drawn as the things of its clips are (bit-props.js):
   * twice as fine as Bit, two letters to a cell, a capital the colour and its small letter the shade. The
   * desk stands beside it while it works, plays or has something to tell (bit-clips-move.js); the old
   * computer is where an unborn Bit lives and is drawn in front of it, so it covers it whole
   * (bit-clips-life.js, birth-fx.js). A mark is no wider than three and a half cells: clips put them near the
   * sides of the stage. */

  const ART = { attach: false, back: false, line: false };
  /** @typedef {{ inks?: Record<string, string>, attach?: boolean, back?: boolean, line?: boolean, opacity?: number }} More */
  /** @type {(at: number[], rows: string[], more?: More) => object} */
  const art = (at, rows, more) => Object.freeze({ ...ART, ...more, layers: Object.freeze(wardrobe.drawn({ at, rows, inks: more?.inks })) });
  /** @type {(fill: string, cells: number[][], more?: More) => object} */
  const flat = (fill, cells, more) => Object.freeze({ ...ART, ...more, fill, cells });
  /** @type {(ink: string, rows: string[], more?: More & { at?: number[] }) => object} */
  const mark = (ink, rows, { at = [0, 0], ...more } = {}) => art(at, rows, { inks: { X: ink, W: '#ffffff' }, ...more });

  // ── the desk: a wide screen on its foot, a keyboard, and the PC itself under the top ──
  const GLASS = '#14202c';
  // The glass on the stage, where code, the game and a sign show (bit-signs.js SCREEN is the same place).
  const SCREEN = Object.freeze({ x: 10.5, y: 2, w: 4, h: 3.5 });
  const CODE_INKS = { V: '#b4a0ff', G: '#6ee787', C: '#7dd3fc', Y: '#ffd44f', W: '#f0f3f1', R: '#ff5a6e' };
  // What it types, a word at a time: ink, column, row, length, in half cells from the glass's corner.
  /** @type {[string, number, number, number][]} */
  const WORDS = [['V', 1, 1, 1], ['C', 3, 1, 2], ['W', 6, 1, 1], ['G', 2, 3, 2], ['W', 5, 3, 2], ['V', 2, 5, 1], ['Y', 4, 5, 2], ['C', 7, 5, 1]];
  const word = ([ink, x, y, w]) => ({ fill: CODE_INKS[ink], cells: [[x / 2, y / 2, w / 2, 0.5]] });
  // code1 .. code8: the first words of it.
  const TYPED = Object.fromEntries(WORDS.map((_, i) => [`code${i + 1}`, Object.freeze({ ...ART, layers: Object.freeze(WORDS.slice(0, i + 1).map(word)) })]));
  const onGlass = (rows) => art([0, 0], rows, { inks: CODE_INKS });

  // ── the old computer ──
  const BEIGE = { H: '#fbf6e9', E: '#e6dfcd', e: '#c4b99f', d: '#998d74', k: '#151a23', g: '#2a3444', G: '#7be38f', A: '#e8a33d', F: '#f4fbff' };
  const beige = (at, rows) => art(at, rows, { inks: BEIGE });
  const glassOf = (ink, glint) => ['.' + ink.repeat(14) + '.', ...Array.from({ length: 12 }, (_, i) => {
    const shine = { 6: 12, 7: 11, 8: 10 }[i];
    return shine && glint ? ink.repeat(shine) + glint.repeat(2) + ink.repeat(14 - shine) : ink.repeat(16);
  }), '.' + ink.repeat(14) + '.'];

  const PARTS = Object.freeze({
    deskMonitor: art([10, 1.5], [
      '.SSSSSSSS.',
      ...Array(7).fill('SSSSSSSSSS'),
      'SSSSSSSGsS',
      'ssssssssss',
      '....ss....',
      '...LLLL...',
    ]),
    deskScreen: flat(GLASS, [[SCREEN.x, SCREEN.y, SCREEN.w, SCREEN.h]]),
    deskStand: art([10, 7.5], ['.sLsLsLsL.']),
    desk: art([10, 8], [
      'TTTTTTTTTT',
      'NNNNNNNNNN',
      'N...SSSS.N',
      'N...SGsS.N',
      'N...SssS.N',
      'N...SSSS.N',
    ]),
    ...TYPED,
    cursor: flat(CODE_INKS.W, [[0, 0, 0.5, 0.5]]),
    // Bits of code that pop out of the top of the screen and float away: { } 1 0.
    bitOpen: onGlass(['..VV', '.VV.', '.VV.', 'VV..', '.VV.', '.VV.', '..VV']),
    bitClose: onGlass(['VV..', '.VV.', '.VV.', '..VV', '.VV.', '.VV.', 'VV..']),
    bitOne: onGlass(['.GG.', 'GGG.', '.GG.', '.GG.', '.GG.', 'GGGG']),
    bitZero: onGlass(['.CC.', 'C..C', 'C..C', 'C..C', 'C..C', '.CC.']),
    // The little game on its screen while the person plays: its ship, the one it shoots at, the shot.
    gameShip: onGlass(['.G.', 'GGG']),
    gameFoe: onGlass(['RRR', 'R.R']),
    gameShot: onGlass(['Y']),

    pcCase: beige([1, -4], [
      '..HHHHHHHHHHHHHHHH..',
      '.HEEEEEEEEEEEEEEEEe.',
      'HEEEEEEEEEEEEEEEEEEe',
      'HEeeeeeeeeeeeeeeeeEe',
      ...Array(14).fill('HedddddddddddddddeEe'),
      'HEHHHHHHHHHHHHHHHHEe',
      ...Array(4).fill('HEEEEEEEEEEEEEEEEEEe'),
      'eeeeeeeeeeeeeeeeeeee',
    ]),
    // Its foot, and the keyboard in front of it.
    pcBase: beige([0.5, 8], [
      '.dddddddddddddddddddd.',
      '..dddddddddddddddddd..',
      'HHHHHHHHHHHHHHHHHHHHHH',
      'EeHeHeHeHeHeHeHeHeHeHE',
      'EHeHeHeHeHeHeHeHeHeHeE',
      'eeeeeEEEEEEEEEEEEeeeee',
    ]),
    pcScreen: beige([2, -2], glassOf('k', 'g')),
    pcFlash: beige([2, -2], glassOf('F')),
    // Where a floppy goes.
    pcSlot: beige([2.5, 6], ['dddddddd', 'eekkkkee']),
    pcLed: beige([8.5, 6], ['GG', 'GG']),
    pcStandby: beige([8.5, 6], ['AA', 'AA']),
    pcPrompt: flat('accent', [[3, -1, 1, 0.5], [3.5, -0.5, 1, 0.5], [4, 0, 1, 1], [3.5, 1, 1, 0.5], [3, 1.5, 1, 0.5]]),
    pcCursor: flat('accent', [[5.5, 1.5, 2, 0.5]]),
    pcText1: flat('accent', [[3, -1, 1.5, 0.5], [5, -1, 3, 0.5], [3, 0, 2.5, 0.5], [6, 0, 1, 0.5]], { opacity: 0.7 }),
    pcText2: flat('accent', [[3, 1, 1, 0.5], [4.5, 1, 3.5, 0.5]], { opacity: 0.7 }),
    // A piece of its case, flying off.
    pcChip: beige([0, 0], ['HHHE', 'HEEe', 'HEEe', 'Eeee']),

    // ── marks ──
    // At the tip of its antenna: a glint, and the bigger one of a sneeze or a full charge.
    spark: mark('#ffe58a', ['..XX..', '.XXXX.', 'XXWWXX', '.XXXX.', '..XX..'], { at: [5, -3], attach: true, line: true }),
    sparkBig: mark('#ffe58a', ['...XX...', '..XXXX..', 'XXXWWXXX', 'XXXWWXXX', '..XXXX..', '...XX...'], { at: [4.5, -3], attach: true, line: true }),
    spk: mark('#ffe58a', ['...X...', '...X...', '..XXX..', 'XXXWXXX', '..XXX..', '...X...', '...X...'], { at: [-0.5, -0.5], line: true }),
    star: mark('#ffffff', ['...X...', '...X...', '..XXX..', 'XXXXXXX', '..XXX..', '...X...', '...X...'], { at: [-0.5, -0.5], line: true }),
    dot: mark('#ffffff', ['.X.', 'XXX', '.X.'], { line: true }),
    z: mark('#8ab4f8', ['XXXXXX', '...XX.', '..XX..', '.XX...', 'XXXXXX']),
    zSmall: mark('#8ab4f8', ['XXXX', '..X.', '.X..', 'XXXX']),
    note: mark('#b4a0ff', ['...XX.', '...XXX', '...X.X', '...X.X', '...X..', '...X..', '.XXX..', 'XXXX..', 'XXXX..', '.XX...'], { at: [0, -1] }),
    heart: mark('#ff5a6e', ['.X..X.', 'XXXXXX', 'XWXXXX', 'XXXXXX', '.XXXX.', '..XX..']),
    exclaim: mark('#ffd75e', ['.XX.', 'XXXX', 'XXXX', 'XXXX', '.XX.', '.XX.', '....', '.XX.', '.XX.'], { at: [-0.5, 0], line: true }),
    question: mark('#ffd75e', ['.XXXX.', 'XXXXXX', 'XX..XX', '....XX', '...XX.', '..XX..', '..XX..', '......', '..XX..', '..XX..'], { line: true }),
    steam: mark('#a6b1ad', ['..X.', '..XX', '...X', '..XX', '.XX.', '.X..'], { at: [0, -1.5], opacity: 0.8 }),
    hotSteam: mark('#f0f3f1', ['..X.', '..XX', '...X', '..XX', '.XX.', '.X..'], { at: [0, -2], opacity: 0.6 }),
    drop: mark('#7dd3fc', ['.X..', '.XX.', 'XXXX', 'WXXX', '.XX.'], { opacity: 0.85 }),
    sweat: mark('#4fc3f7', ['.X..', '.XX.', 'XXXX', 'WXXX', '.XX.'], { at: [10, 3.5], attach: true }),
    check: mark('#7be38f', ['........XX', '.......XXX', '......XXX.', 'XX...XXX..', 'XXX.XXX...', '.XXXXX....', '..XXX.....', '...X......'], { at: [9.5, -2.5] }),
    ball: mark('#ff5a6e', ['.XX.', 'XWXX', 'XXXX', '.XX.'], { at: [-0.5, -0.5] }),
    puff: mark('#f0f3f1', ['..XX..', '.XXXX.', 'XXXXXX', '.XX.XX'], { opacity: 0.7 }),
    dust: mark('#a6b1ad', ['...X..', '.X...X', 'XXX.XX'], { at: [0, -0.5], opacity: 0.55, back: true }),
    // Paper, each piece turned its own way.
    confetti: mark('#ff5a6e', ['XX.', '.XX']),
    confettiB: mark('#5eead4', ['.X', '.X', 'X.']),
    confettiC: mark('#ffd75e', ['XX', 'XX']),
    confettiD: mark('#b4a0ff', ['.XX', 'XX.']),
  });

  return { PARTS, CLIPS: Object.freeze([]), SCREEN, WORDS: Object.freeze(WORDS.map(([, x, y]) => Object.freeze([x / 2, y / 2]))) };
});
