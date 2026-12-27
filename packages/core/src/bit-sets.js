;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitSets = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* Looks of the shop that go together (bit-wardrobe.js items, all of source 'shop'): one item a place on
   * the body, every one well in sight beside the others (bit-sets.test.mjs measures it), each in one look only,
   * so a look is tried on whole and kept in one step for its fixed prices. No timers, no surprises: a look is
   * just its items. Ids are permanent like the items'; a look's name is the app string mybit_set_<id>. The
   * room shows them (js/bit-companion/wardrobe-looks.js). */
  const SETS = Object.freeze([
    { id: 'dapper', items: ['topHat', 'monocle', 'bowtie'] },
    { id: 'gamer', items: ['cap', 'gamepad', 'sneakers'] },
    { id: 'rocker', items: ['bandana', 'guitar', 'boots'] },
    { id: 'cosy', items: ['beanie', 'book', 'slippers'] },
    { id: 'gardener', items: ['seedling', 'kerchief', 'rainBoots'] },
    { id: 'party', items: ['bow', 'collar', 'lollipop'] },
  ].map((set) => Object.freeze({ id: set.id, items: Object.freeze(set.items) })));

  /**
   * Pure: a look as one Bit has it: what it owns of it and what it still lacks, in the look's order.
   * @param {{ items: readonly string[] }} set
   * @param {string[]|undefined} owned the ids the Bit owns
   * @returns {{ owned: string[], missing: string[] }}
   */
  function progress(set, owned) {
    const have = new Set(Array.isArray(owned) ? owned : []);
    return { owned: set.items.filter((id) => have.has(id)), missing: set.items.filter((id) => !have.has(id)) };
  }

  return { SETS, progress };
});
