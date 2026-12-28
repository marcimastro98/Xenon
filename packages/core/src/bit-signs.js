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
  // rang, a floppy disk for a full disk, a light bulb for the one thing it tells a day). Bit sits at that computer while it has something to tell
  // (moments.js rest() 'tell'); away from it only the antenna says it. Drawn by the engine with the body
  // (bit.js renderFrame `signal`): the same on the dashboard (js/bit-companion/signs.js), the desktop Bit
  // (desk-frames.js) and a widget's Bit (the Bit kit, from the SDK `bit` stream's `signal`).

  // The computer's screen on the stage (bit-stage-art.js deskScreen): four cells wide, three and a half tall.
  // Its pictures are twice as fine as Bit, like what it wears: two letters to a cell.
  const SCREEN = Object.freeze({ x: 10.5, y: 2, w: 4, h: 3.5 });
  const DOT = 0.5;
  const INK = Object.freeze({ G: '3fd16b', Y: 'ffd23f', W: 'f2f4f7', B: '4a90e2', O: 'f5b83d', R: 'ff5a4d' });
  const SIGNS = Object.freeze({
    done: { tip: INK.G, screen: ['........', '......G.', '.....GG.', '.G..GG..', '.GGGG...', '..GG....', '........'] },
    ask: { tip: INK.Y, screen: ['...YY...', '...YY...', '...YY...', '...YY...', '........', '...YY...', '...YY...'] },
    soon: { tip: INK.B, screen: ['..WWWW..', '.WWBWWW.', '.WWBWWW.', '.WWBBBW.', '.WWWWWW.', '..WWWW..', '........'] },
    bell: { tip: INK.O, screen: ['...OO...', '..OOOO..', '..OOOO..', '..OOOO..', '.OOOOOO.', '........', '...OO...'] },
    disk: { tip: INK.R, screen: ['.RRWWR..', '.RRWWRR.', '.RRRRRR.', '.RWWWWR.', '.RWRRWR.', '.RWWWWR.', '........'] },
    day: { tip: INK.Y, screen: ['..YYYY..', '.YYWWYY.', '.YWWYYY.', '.YYYYYY.', '..YYYY..', '...OO...', '...OO...'] },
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
