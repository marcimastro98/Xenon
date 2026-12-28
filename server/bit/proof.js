'use strict';
// A supporter's or a shop item on the Bit's public page (publish.js): the hub shows one only when this
// Xenon proves it has it, and never learns whose it is. This PC unlocked the item (keep.js), so the hub's
// POST /bit/proof signs a serial of this PC for it, and the page is sent the signed serial; the hub's side
// is its src/bit-proof.js. The hub signs one serial per PC and item and the first Bit to show it keeps it,
// so neither the item's key nor a proof is worth anything handed on. The serial is a hash of the install
// id, as every id this PC sends (install-data.js), so a lost bit.json asks for the same one again. The
// signatures stay in bit.json and are asked once.

const wardrobe = require('../shared/src/bit-wardrobe.js');
const Model = require('./model.js');

const KEPT = new Set(['supporter', 'shop']);
const PASSING = new Set(['network', 'unavailable']); // asked again at the next change
const ASK_AGAIN_MS = 60 * 60 * 1000;
const SIGNATURE = /^[0-9a-f]{64}$/;

/**
 * @param {{ store: import('./store.js').BitStore, serialOf: (entryId: string) => Promise<string>,
 *   ask: (o: { entryId: string, serial: string }) => Promise<any>, now?: () => number }} deps
 */
function createProofs({ store, serialOf, ask, now = Date.now }) {
  // What the hub refused and when (not unlocked on this PC): not asked at every change of clothes,
  // but again later.
  const refused = new Map();
  const waiting = (id) => now() - (refused.get(id) ?? -Infinity) < ASK_AGAIN_MS;

  // The hub's signature, or '' when it gives none.
  async function signatureOf(id, entryId, serial) {
    let out;
    try { out = await ask({ entryId, serial }); } catch { return ''; }
    if (out?.ok === true && SIGNATURE.test(out.proof)) return out.proof;
    if (out?.error && !PASSING.has(out.error)) refused.set(id, now());
    return '';
  }

  /**
   * The signatures of what the Bit wears that needs one: those kept, and those the hub gives now.
   * @param {import('./model.js').BitModel} model
   * @param {string} scopedId the Bit's own id, which the kept ones are for
   * @returns {Promise<Record<string, string>>}
   */
  async function of(model, scopedId) {
    const kept = Model.proofsOf(model, scopedId);
    const gift = Model.birthGift(model.bit.seed); // the hub reads it from the seed
    const wanted = model.worn.map((id) => wardrobe.item(id)).filter((it) => it && KEPT.has(it.source) && it.id !== gift && model.owned.includes(it.id));
    const serials = new Map(await Promise.all(wanted.map(async (it) => /** @type {const} */ ([it.id, await serialOf(wardrobe.entryOf(it))]))));
    const fresh = {};
    await Promise.all(wanted.filter((it) => !kept[it.id] && !waiting(it.id)).map(async (it) => {
      const signature = await signatureOf(it.id, wardrobe.entryOf(it), serials.get(it.id));
      if (signature) fresh[it.id] = signature;
    }));
    if (Object.keys(fresh).length) {
      try { await store.update((m) => Model.addProofs(m, scopedId, fresh)); }
      catch (err) { console.warn('[bit] proofs not kept, asked again next time:', err?.message); }
    }
    const all = { ...kept, ...fresh };
    return Object.fromEntries(wanted.filter((it) => all[it.id]).map((it) => [it.id, `${serials.get(it.id)}.${all[it.id]}`]));
  }

  return { of };
}

module.exports = { createProofs };
