;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitActsKit = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (wardrobe) => {
  'use strict';

  /* What Bit does with a thing it owns: its act. Every item has one of its own, which only a Bit that wears
   * it plays (`when.worn`), so a thing is bought for what it does and not only for its looks. The act plays
   * when the item is tried on or put on (bitDirector.actOf) and comes back among the fidgets; one more clip
   * of the same item may answer a moment of the PC (bit-director.js EVENTS `worn`, or its own `when`).
   * The acts are in bit-acts-head.js, -body.js and -hand.js, by where the item goes, each with its drawings
   * in bit-acts-art-*.js; this file is what they share. Same data shape as bit-clips.js, things drawn as in
   * bit-props.js. An act has at most 24 frames (the desktop's limit, desk-frames.js), jumps stay within two
   * cells so what else it wears stays on, and the item is set down only in the frames that draw it another
   * way (a frame's `takes`). */

  const ACT_WEIGHT = 12; // about one fidget in six is the act of an item it wears

  // ── drawings ──
  const thing = (at, rows, more) => Object.freeze({ layers: Object.freeze(wardrobe.drawn({ at, rows, inks: more?.inks })), attach: false, back: false, ...more });
  const held = (at, rows, more) => thing(at, rows, { attach: true, ...more });
  const plain = (fill, cells, more) => Object.freeze({ fill, cells, attach: false, back: false, ...more });
  /** The item's own drawing, for a frame that moves it. */
  const own = (id) => Object.freeze({ layers: wardrobe.item(id).layers, attach: true, back: false });

  // ── frames ──
  const F = (ms, props) => Object.freeze({ ms, ...props });
  const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const act = (item, frames, more = {}) => {
    const { when, id, ...rest } = more;
    return Object.freeze({
      id: id || `act${item[0].toUpperCase()}${item.slice(1)}`, kind: 'fidget', weight: ACT_WEIGHT, when: { worn: item, ...when }, ...rest, frames: Object.freeze(frames.flat()),
    });
  };

  // What falls from the sky, frame by frame, each from its own place.
  const falling = (name, from, step) => (i) => from.map(([x, y]) => [name, x, -5 + ((y + i * step) % 15), 1]);
  const raining = falling('rain', [[-2, 0], [0.5, 5], [12.5, 3], [4, 9], [14, 7], [-1, 11], [10.5, 12]], 3);
  const snowing = falling('snow', [[-2.5, 0], [0, 7], [11.5, 3], [13, 10], [-1, 12], [10.5, 13]], 1);

  // Lines of wind, running past from right to left and never past the sides of the stage.
  const LINES = /** @type {[string, number, number][]} */ ([['windLong', 11, -2], ['windShort', 4, 0.5], ['windShort', 13, 6], ['windLong', 8, 9.5]]);
  const wind = (i) => LINES.map(([n, x, y]) => {
    const reach = n === 'windLong' ? 13.5 : 15.5;
    return [n, -2.5 + ((((x + 2.5 - i * 3) % reach) + reach) % reach), y, 1];
  });

  return { thing, held, plain, own, F, times, act, raining, snowing, wind };
});
