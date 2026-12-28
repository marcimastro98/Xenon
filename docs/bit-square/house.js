// docs/bit-square/house.js: Xenon's own Bits, classic green and nobody's. Each wears one of the things that
// make the best scenes, so what a thing does is always seen on the square. One is out only while no
// person's Bit here wears its thing, and its card says whose it is. Needs crowd.js and words.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bitGenome, bitWardrobe } = globalThis.Xenon;
  const SEED = '777ded56ff48c3ba'; // invented: the classic look, plain
  const THINGS = ['guitar', 'topHat', 'sled', 'balloon', 'beret', 'snowflakes', 'gamepad'];

  /** What can be tried on here: those things and the supporters' one of this month. */
  function things() {
    const month = bitWardrobe.supporterOut(new Date()).at(-1)?.id;
    return [...THINGS, month].filter((id) => id && bitWardrobe.item(id));
  }
  function bits() {
    const seen = new Set(S.crowd.bits.flatMap((b) => b.worn));
    const genes = bitGenome.decode(SEED);
    return things()
      .filter((id) => !seen.has(id))
      .map((id, i) => ({
        number: -1 - i,
        name: S.words.say('house'),
        stage: 'adult',
        worn: [id],
        founder: false,
        born: '',
        genes,
        traits: null,
        house: true,
      }));
  }
  S.house = Object.freeze({ things, bits });
})();
