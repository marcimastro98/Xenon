'use strict';
// This Bit's number as the hub has it now (the hub's POST /bit/mine). A number can move: on 29 Nov 2026
// the registry was renumbered (test Bits taken out, the others closed up), and an install that hatched
// before shows the old number on its sheet, its card and the card's QR until it asks. Asked once soon
// after start and then once a day (index.js tick); an answer for the same seed brings its number, the
// signature that covers it and whether the site shows it (model.js followHub). Any other answer changes
// nothing: not_born can be a backup restored on another install, whose number is still this Bit's own,
// and an unreachable hub is asked again within the hour. Sends only the scoped id; the hub writes nothing.

const Model = require('./model.js');

const MINE_PATH = '/bit/mine';
const TIMEOUT_MS = 12000;
const MAX_ANSWER_BYTES = 1024;
const EVERY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;

/**
 * @param {{ store: import('./store.js').BitStore, scopedId: () => Promise<string>,
 *   post: (path: string, body: object, max: number, timeout: number) => Promise<any>,
 *   turn?: <T>(step: () => Promise<T>) => Promise<T>, now?: () => number }} deps
 *   turn: publish.js's queue, so a choice made on the sheet and this answer never cross
 */
function createNumberSync({ store, scopedId, post, turn = (step) => step(), now = () => Date.now() }) {
  let next = 0;
  /** @type {Promise<boolean> | null} */
  let inflight = null;

  async function ask() {
    const model = await store.ready();
    if (!model.bit?.number || model.bit.local) return false;
    let out;
    try { out = await post(MINE_PATH, { scopedId: await scopedId() }, MAX_ANSWER_BYTES, TIMEOUT_MS); } catch { out = null; }
    if (out?.ok !== true && out?.error !== 'not_born') { next = now() + RETRY_MS; return false; }
    if (out.ok !== true) return false;
    const done = await store.update((m) => Model.followHub(m, out));
    return !!done?.model && !done.unchanged;
  }

  /**
   * Asks the hub when its time has come, one call at a time.
   * @returns {Promise<boolean>} true when the Bit changed (every surface should hear it)
   */
  function sync() {
    if (inflight) return inflight;
    if (now() < next) return Promise.resolve(false);
    next = now() + EVERY_MS;
    inflight = turn(ask).catch(() => false).finally(() => { inflight = null; });
    return inflight;
  }

  return { sync };
}

module.exports = { createNumberSync, MINE_PATH };
