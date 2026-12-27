;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./bit-wardrobe.js') : root.Xenon.bitWardrobe);
  if (node) module.exports = mod;
  else if (root.Xenon.bit?.addPack) root.Xenon.bit.addPack(mod);
  else {
    root.Xenon.bitPacks = root.Xenon.bitPacks || [];
    root.Xenon.bitPacks.push(mod);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (wardrobe) => {
  'use strict';

  /* The things in Bit's clips (bit-clips*.js name them): what it holds, plays with or finds beside it,
   * drawn like what it wears, twice as fine as Bit and in their own colours, so each is known at a
   * glance (bit-art-head.js says how a drawing reads). The eyes and the mouth are painted over a
   * held thing, so one in front of Bit stays under its mouth, by y 8.5; each leaves half a cell free
   * at the sides of the stage for the outline it has on a light ground. A thing of the wardrobe is the
   * very same drawing; one a clip puts on Bit for its whole length is the clip's `wears` (bit.js). */

  const thing = (layers, attach, more) => Object.freeze({ layers: Object.freeze(layers), attach, back: false, ...more });
  const held = (at, rows) => thing(wardrobe.drawn({ at, rows }), true); // moves with Bit
  const placed = (at, rows, more) => thing(wardrobe.drawn({ at, rows }), false, more); // stays where it is
  const ON_IT = { line: false }; // a detail on another thing, which has the outline
  const own = (id, attach = true) => thing(wardrobe.item(id).layers, attach);

  const PARTS = Object.freeze({
    mug: own('mug'),
    iceCream: own('iceCream'),
    guitar: own('guitar'),
    pumpkin: own('pumpkin', false),
    // Its pad, held low with both hands.
    gamepad: held([2.5, 9], [
      '.SSWSSSSSSYSS.',
      'SSWWWSLLSRSGSS',
      'SSSWSSSSSSBSSS',
      'SSSs......sSSS',
    ]),
    openBook: held([1.5, 8], [
      '.WWWWWWWWWWWWWWWW.',
      'BWLLLLLWwwWLLLLLWB',
      'BWWWWWWWwwWWWWWWWB',
      'BWLLLLWWwwWLLLWWWB',
      'BWWWWWWWwwWWWWWWWB',
      'BBBBBBBBbbBBBBBBBB',
    ]),
    // Seen from behind, as somebody across the table sees it; its mark lights up as Bit types.
    laptop: held([2, 8], [
      '.LLLLLLLLLLLLLL.',
      '.LLLLLLLLLLLLLL.',
      '.LLLLLLSSLLLLLL.',
      '.LLLLLLSSLLLLLL.',
      '.LLLLLLLLLLLLLL.',
      'SSSSSSSSSSSSSSSS',
    ]),
    laptopMark: Object.freeze({ fill: 'accent', cells: [[5.5, 9]], attach: true, back: false }),
    umbrella: held([6.5, -4.5], [
      '.......LL.......',
      '....RRRWWRRR....',
      '..RRRRWWWWRRRR..',
      '.RRRRWWWWWWRRRR.',
      'RRRRRWWWWWWRRRRR',
      'RRRRRWWWWWWRRRRR',
      'r.rr.ww..ww.rr.r',
      ...Array(14).fill('.......LS.......'),
      '......@@@.......',
      '......@@@.......',
      '.......LS.......',
      '.......LS.LS....',
      '........LLL.....',
    ]),
    glass: held([10, 3.5], [
      '......RR',
      '.....R..',
      '.W..R..W',
      '.WCCRCCW',
      '.WCCRCCW',
      '@WCCCCCW',
      '@WCCCCCW',
      '.WcccccW',
      '..WWWWW.',
    ]),
    wrench: held([10, 1], [
      '..LL..LL',
      '..LL..LL',
      '..LLLLLL',
      '...LLLL.',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '....LS..',
      '@@@@@S..',
      '@@@@@S..',
      '....LS..',
      '...LLLL.',
      '...L..L.',
      '...LLLL.',
    ]),
    // A little fan with a handle, its blades in two places: they turn.
    fanA: held([9.5, 1], [
      '..LLLLLL..',
      '.LCC..CCL.',
      'LCCCC.CCCL',
      'LCCCccCC.L',
      'L..cWWc..L',
      'L.CCccCCCL',
      'LCCC.CCCCL',
      '.LCC..CCL.',
      '..LLLLLL..',
      '....SS....',
      '@@@@SS....',
      '@@@@SS....',
      '....SS....',
      '...SSSS...',
    ]),
    fanB: held([9.5, 1], [
      '..LLLLLL..',
      '.L.CCCC.L.',
      'L..CCCC..L',
      'LCC.cc.CCL',
      'LCCcWWcCCL',
      'LCC.cc.CCL',
      'L..CCCC..L',
      '.L.CCCC.L.',
      '..LLLLLL..',
      '....SS....',
      '@@@@SS....',
      '@@@@SS....',
      '....SS....',
      '...SSSS...',
    ]),
    clock: held([-2.5, 3.5], [
      '...yy.....',
      '..YYYY....',
      '.YWWKWY...',
      'YWWWKWWY..',
      'YWWWKWWY..',
      'YWWWKKKY@@',
      'YWWWWWWY@@',
      '.YWWWWY...',
      '..YYYY....',
    ]),
    sign: held([9, -3], [
      'NNNNNNNNNN',
      'NWWWWWWWWN',
      'NWSSSSSSWN',
      'NWWWWWWWWN',
      'NWSSSSWWWN',
      'NWWWWWWWWN',
      'NNNNNNNNNN',
      ...Array(9).fill('....Nn....'),
    ]),
    bulb: placed([10.5, -4.5], [
      '..YYYY..',
      '.YWYYYY.',
      'YWYYYYYY',
      'YWYYYYYY',
      'YYYoYoYY',
      '.YYooYY.',
      '..YYYY..',
      '..LLLL..',
      '..SSSS..',
      '...LL...',
    ]),
    parcel: placed([0, 0], [
      'TTTWWTTT',
      'NNNWWNNN',
      'NNNWWNNN',
      'NNNNNNNN',
      'NWWWNNNN',
      'nnnnnnnn',
    ]),
    gift: placed([3, 8.5], [
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'RRRRRYYRRRRR',
      'rrrrryyrrrrr',
    ]),
    giftLid: placed([2.5, 6.5], [
      '..YYY....YYY..',
      '..YyYYYYYYyY..',
      'RRRRRRYYRRRRRR',
      'rrrrrryyrrrrrr',
    ]),
    ufo: placed([2, -5], [
      '.....CCCCCC.....',
      '....CWWCCCCC....',
      '...CWCCCCCCCC...',
      '..SSSSSSSSSSSS..',
      'LLLLLLLLLLLLLLLL',
      '.SSLLSSLLSSLLSS.',
      '....ssssssss....',
    ]),
    ufoLights: placed([2, -2.5], ['...YY..YY..YY...'], ON_IT),
    // A flake: ice blue, so it is snow on a white page too, with no outline.
    snow: placed([0, 0], ['.I.', 'III', '.I.'], ON_IT),
    // A snowman, built one piece at a time.
    snowBase: placed([10.5, 7.5], [
      '..WWWW..',
      '.WWWWWW.',
      'WWWWKWWW',
      'WWWWWWWw',
      'WWWWKWWw',
      '.WWWWWw.',
      '..wwww..',
    ]),
    snowHead: placed([11, 4.5], [
      '..WWW..',
      '.WWWWW.',
      'WWWWWWW',
      'WWWWWWw',
      '.WWWWw.',
      '..www..',
    ]),
    snowFace: placed([11.5, 5.5], [
      'K..K.',
      '..OOO',
    ], ON_IT),
    snowHat: placed([11, 2.5], [
      '.SSSSS.',
      '.SSSSS.',
      '.RRRRR.',
      'SSSSSSS',
    ]),
  });

  return { PARTS, CLIPS: Object.freeze([]) };
});
