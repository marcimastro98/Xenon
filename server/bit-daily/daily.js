'use strict';
// The one thing Bit tells a day: fed by the minute of server/bit/index.js, it counts the
// day (log.js) and, once somebody is at the PC with a screen of Xenon open, tells the fact worth telling. The engine
// holds it, so a screen that shows it first counts for the others. No AI anywhere here: it costs nothing.

const { dateKey } = require('../bit/traits.js');
const { KINDS, factsOf } = require('./facts.js');
const { rested, choose } = require('./choose.js');
const Log = require('./log.js');

const SETTLED_MIN = 10;      // minutes at the PC today before it speaks
const BORN_TODAY_MIN = 15;   // and on the day it was born, which has more to look at
const RETRY_MIN = 30;        // minutes between two tries on a day with nothing to say yet
const FLUSH_EVERY = 10;      // minutes between writes of the counts
const AT_THE_PC = Object.freeze(['play']);   // a paired phone starts no program (paired/remote-actions.js)

/**
 * @param {{
 *   store: ReturnType<typeof import('./store.js').createDaysStore>, read: (kinds: readonly string[], now: Date) => Promise<object>,
 *   does: Record<string, { run: (told: any) => Promise<any>, undo?: (told: any) => Promise<any> }>,
 *   tell: (view: object | null) => void, count: (id: string) => void, clock?: () => Date,
 * }} deps
 *   does: what each button does (does.js); tell: the day's fact to every screen; count: an anonymous count
 */
function createDaily({ store, read, does, tell, count, clock = () => new Date() }) {
  let settled = 0;         // minutes somebody was here today
  let wait = 0;            // minutes before the next try
  let minutes = 0;
  let before = { cpu: null, gpu: null };   // the last minute's temperatures
  let onAir = '';          // the day the screens were last told about
  let choosing = false;
  let allowed = true;      // prefs.daily, as the last minute saw it
  let gone = false;        // switched off, and its file deleted
  let acting = null;       // its button at work: two screens pressing it together are one press

  const today = (now = clock()) => store.peek()?.told.find((x) => x.d === dateKey(now)) || null;

  /** What a screen gets: never what the button acts on (ref, undo). */
  function view(now = clock()) {
    const x = today(now);
    if (!x) return null;
    const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    return { day: x.d, kind: x.kind, vars: x.vars, can: x.can, open: x.open, did: x.did, undo: x.did && !!does[x.can]?.undo, until };
  }

  // A peak counts when two minutes in a row saw it: one odd reading of a sensor is not a hot day.
  function steady(temps) {
    const both = (k) => (temps?.[k] != null && before[k] != null ? Math.min(temps[k], before[k]) : null);
    const out = { cpu: both('cpu'), gpu: both('gpu') };
    before = { cpu: temps?.cpu ?? null, gpu: temps?.gpu ?? null };
    return out;
  }

  async function choosePick(now) {
    const day = dateKey(now);
    const { days, told } = store.peek();
    const kinds = rested(KINDS, told, day);
    const fact = choose(factsOf({ days, now, told, read: await read(kinds, now) }, kinds));
    if (!fact || !allowed || today(now)) return;
    await store.tell({ ...fact, d: day });
    count(`bit.day.${fact.kind}.told`);
    onAir = day;
    tell(view(now));
  }

  // Whether this minute is one to speak in: somebody here for a while, a screen to show it, no game.
  function due(facts, born, now) {
    const here = facts.active || (!facts.idleKnown && facts.open);
    if (here) settled += 1;
    wait = Math.max(0, wait - 1);
    const enough = dateKey(new Date(born)) === dateKey(now) ? BORN_TODAY_MIN : SETTLED_MIN;
    return here && settled >= enough && wait === 0 && facts.open && !facts.gaming && !today(now);
  }

  /**
   * One minute of the engine.
   * @param {any} facts server/bit/facts.js
   * @param {{ on: boolean, born: string }} bit whether it may tell (prefs.daily), and its birth
   */
  async function minute(facts, { on, born }, now = clock()) {
    const late = !store.peek();   // its file was held until now, and a page may have asked in vain
    await store.ready();
    allowed = on;
    if (!on) { await off(); return; }
    if (late && today(now)) tell(view(now));
    gone = false;
    const day = dateKey(now);
    if (store.peek().days.at(-1)?.d !== day) { settled = 0; wait = 0; }
    store.setDays(Log.addMinute(store.peek().days, { ...facts, temps: steady(facts.temps) }, now));
    if (onAir && onAir !== day) { onAir = ''; tell(null); }   // yesterday's comes down
    if (++minutes % FLUSH_EVERY === 0) await store.flush();
    if (choosing || !due(facts, born, now)) return;
    choosing = true;
    wait = RETRY_MIN;
    try { await choosePick(now); } finally { choosing = false; }
  }

  // Switched off: what it counted goes too, and any screen still showing it is told.
  async function off() {
    const kept = store.peek();
    const some = kept.days.length > 0 || kept.told.length > 0;
    if (gone && !some) return;
    await store.clear();   // also a file nothing could be read from
    gone = true;
    if (!some) return;
    onAir = '';
    count('bit.day.off');
    tell(null);
  }

  async function first(flag, x) {
    if (x[flag]) return false;
    await store.mark(x.d, { [flag]: true });
    return true;
  }

  async function act(x, remote) {
    const action = does[x.can];
    if (!action || x.did) return { ok: false, error: 'bad_request' };
    if (remote && AT_THE_PC.includes(x.can)) return { ok: false, error: 'pc_only' };
    const out = await action.run(x);
    if (!out?.ok) return { ok: false, error: out?.error || 'failed' };
    if (await first('go', x)) count(`bit.day.${x.kind}.go`);
    // What it only shows stays there to be shown again.
    await store.mark(x.d, { undo: out.undo || '', did: !out.open && !out.pics });
    return { ok: true, ...(out.open && { open: out.open }), ...(out.pics && { pics: out.pics }) };
  }

  async function takeBack(x) {
    const undo = x.did && does[x.can]?.undo;
    if (!undo) return { ok: false, error: 'bad_request' };
    const out = await undo(x);
    if (!out?.ok) return { ok: false, error: out?.error || 'failed' };
    await store.mark(x.d, { undo: '', did: false });
    return { ok: true };
  }

  /**
   * What the person did with it on a screen: 'show' the line beside Bit (true for the first screen only), 'open'
   * read in the pocket, 'why' asked, 'go' its button, 'undo' that button taken back. `remote`: from a paired phone.
   */
  async function did(what, remote = false) {
    await store.ready();
    const x = today();
    if (!x) return { ok: false, error: 'nothing_today' };
    if (what === 'show') return { ok: true, first: await first('shown', x) };
    if (what === 'go' || what === 'undo') {
      if (acting) return { ...await acting, today: view() };
      acting = (what === 'go' ? act(x, remote) : takeBack(x)).finally(() => { acting = null; });
      const out = await acting;
      if (out.ok) tell(view());
      return { ...out, today: view() };
    }
    if (await first(what, x)) {
      count(`bit.day.${x.kind}.${what}`);
      if (what === 'open') tell(view());   // read here: the others take its sign down
    }
    return { ok: true };
  }

  return { minute, view, did };
}

const WHAT = Object.freeze(['show', 'open', 'why', 'go', 'undo']);
/** The usage ids it may count (engine/usage-stats.js, the hub's list). */
const IDS = Object.freeze(['bit.day.off', ...KINDS.flatMap((kind) => ['told', 'open', 'why', 'go'].map((w) => `bit.day.${kind}.${w}`))]);

module.exports = { createDaily, WHAT, IDS };
