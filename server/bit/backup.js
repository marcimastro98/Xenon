'use strict';
// The person's own Bit in a settings backup: the whole of bit.json, so the same
// Bit (seed, number, name, wardrobe, days, what it learnt) comes back on a new
// PC. An egg travels as nothing: the new PC hatches its own. A restore goes
// through model.js's normalizer like any read of the file.
// Never the proofs of its items (proof.js): they carry the id this install changes the Bit's public page
// with, and are good for this install only. The new PC asks for its own.

const Model = require('./model.js');

/** @param {{ store: any }} opts */
function createBitBackup({ store }) {
  async function save() {
    const model = await store.ready();
    if (!model.bit) return null;
    const { proofs: _here, ...travels } = model;
    return travels;
  }

  async function restore(section) {
    const model = Model.normalize({ ...section, proofs: null });
    if (!model.bit) throw new Error('bit_shape');
    await store.replace(model);
  }

  return { save, restore };
}

module.exports = { createBitBackup };
