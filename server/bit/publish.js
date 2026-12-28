'use strict';
// The person's own Bit on xenon-app.com (the hub's src/bit-public.js). A Bit the hub hatches
// goes there by default (showNew, 30 Nov 2026), and its birth says so with a one-tap Hide
// (js/bit-companion/birth-talk.js); one born before is asked once in its room. The switch on
// its sheet shows it or takes it down at any time. What goes: the scoped id that finds the
// Bit the hub gave this install, and what the page shows (the name, what it wears, its stage
// and the ids of the traits it earned), with the proof that a bought item is its own (proof.js). Never the days, the counts behind the traits or
// anything else the Bit learnt (traits.js). While it is shown, a new name, outfit, stage or
// trait goes too (refresh).
//
// The hub checks it all again. It may also answer that the Bit was taken down (the console's
// call) or is not one it knows (a backup restored on another install): then it is no longer
// shown here either.

const Model = require('./model.js');
const Traits = require('./traits.js');

const PUBLISH_PATH = '/bit/publish';
const TIMEOUT_MS = 12000;
const MAX_ANSWER_BYTES = 1024;
// not_shown: the hub has it hidden (its owner hid it, or the console let it back), and a
// refresh never shows it again; only the person's own tap does.
const GONE = new Set(['taken_down', 'not_born', 'not_shown']);

/**
 * @param {{ store: import('./store.js').BitStore, scopedId: () => Promise<string>,
 *   post: (path: string, body: object, max: number, timeout: number) => Promise<any>,
 *   proofs?: { of: (model: any, scopedId: string) => Promise<Record<string, string>> } }} deps
 */
function createPublish({ store, scopedId, post, proofs }) {
  // One call to the hub at a time, in the order they were asked: the last choice is the one
  // the hub keeps. A burst of changes while one call is out becomes a single refresh after it.
  /** @type {Promise<void>} */
  let queue = Promise.resolve();
  /** @type {Promise<boolean> | null} */
  let waiting = null;
  /**
   * @template T
   * @param {() => Promise<T>} step
   * @returns {Promise<T>}
   */
  const inTurn = (step) => {
    const run = queue.then(step, step);
    queue = run.then(() => {}, () => {});
    return run;
  };

  // The earned trait ids this run last sent, or tried to (null: none yet). A Bit shown by a Xenon
  // from before traits went never sent any: the first tick after start sends them (refreshTraits).
  /** @type {string | null} */
  let heardTraits = null;

  async function send(model, on, refreshing = false) {
    const id = await scopedId();
    const body = { scopedId: id, public: on };
    if (on) {
      const traits = Traits.earnedIds(model.traits);
      heardTraits = traits.join();
      Object.assign(body, { name: model.name, worn: model.worn, stage: Model.stageOf(model.days.count), traits });
      const signed = proofs ? await proofs.of(model, id) : {};
      if (Object.keys(signed).length) body.proofs = signed;
    }
    if (refreshing) body.refresh = true;
    return post(PUBLISH_PATH, body, MAX_ANSWER_BYTES, TIMEOUT_MS);
  }

  /** The hub refused the Bit for good: it stops being shown here too. */
  async function gone(out) {
    if (!GONE.has(out?.error)) return false;
    await store.update((m) => Model.setShown(m, false));
    return true;
  }

  /** @typedef {{ ok: true } | { ok: false, error: string }} SetResult */

  /**
   * Show the Bit on the site or take it down, in turn with the other calls.
   * @param {boolean} on
   * @returns {Promise<SetResult>}
   */
  const set = (on) => inTurn(() => setNow(on));

  /**
   * The hub first, then the choice is kept.
   * @param {boolean} on
   * @returns {Promise<SetResult>}
   */
  async function setNow(on) {
    const model = await store.ready();
    if (!model.bit?.number || model.bit.local) return { ok: false, error: 'no_number' };
    let out;
    try { out = await send(model, on === true); } catch { return { ok: false, error: 'network' }; }
    if (out?.ok !== true) {
      await gone(out);
      return { ok: false, error: typeof out?.error === 'string' ? out.error : 'network' };
    }
    const done = await store.update((m) => Model.setShown(m, on === true));
    return done?.error ? { ok: false, error: done.error } : { ok: true };
  }

  /**
   * While shown, the hub hears the Bit as it is now. A failure waits for the next change.
   * @returns {Promise<boolean>} true when the hub took it off the site
   */
  function refresh() {
    if (!waiting) {
      waiting = inTurn(() => {
        waiting = null;
        return refreshNow();
      });
    }
    return waiting;
  }

  /**
   * While shown, a refresh when its earned traits are not the ones this run last sent: once after
   * start, then when one is earned. A failure waits for the next change, as refresh() does.
   * @returns {Promise<boolean>} true when the hub took it off the site
   */
  function refreshTraits() {
    const model = store.peek();
    if (!model?.shown || Traits.earnedIds(model.traits).join() === heardTraits) return Promise.resolve(false);
    heardTraits = Traits.earnedIds(model.traits).join();
    return refresh();
  }

  // The Bit as it is when its turn comes, so the newest name and outfit go.
  async function refreshNow() {
    const model = store.peek();
    if (!model?.shown || !model.bit?.number || model.bit.local) return false;
    try { return await gone(await send(model, true, true)); }
    catch { return false; }
  }

  /**
   * A Bit the hub just hatched goes on the site, unless the person already answered (prefs.siteAsked).
   * @returns {Promise<boolean>} true when it is shown now
   */
  const showNew = () => inTurn(async () => {
    const model = await store.ready();
    if (!model.bit?.number || model.bit.local || model.shown || model.prefs.siteAsked) return false;
    return (await setNow(true)).ok;
  });

  // turn: another call to the hub about this Bit waits its turn too (number-sync.js), so an answer
  // read before a choice never lands after it.
  return { set, refresh, refreshTraits, showNew, turn: inTurn };
}

module.exports = { createPublish, PUBLISH_PATH };
