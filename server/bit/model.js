'use strict';
// The person's own Bit as kept in DATA_DIR/bit.json, and every change to it as a
// pure step (store.js applies them one at a time). Nothing here reads the disk,
// the clock or the hub: they come in.
//
//   { v, eggAt, founder, bit: { seed, number, born, sig, local } | null,
//     name, worn: [item ids], owned: [item ids], days: { count, last }, traits,
//     prefs: { place, reactions, sounds, classic, pose, card }, shown, months, perks }   shown: the person chose to show it on xenon-app.com (publish.js);
//     perks: the supporters' extras it opened (perks.js)
//     months: what each month held, for the recap cards (months.js)
//
// What is given for free (the seasons' items): seasons.js. An older file's daily gift is
// dropped on read: items are earned, a season's, a supporter's or bought.
//
// The prefs (prefs.js) live here, not in the settings: one place says everything about the
// Bit, every surface learns a change from the 'bit' event, and a phone's copy of
// the settings never carries the seed's signature.
//
// `bit` is null while the egg waits (hatch.js). The seed and its signature come
// from the hub (or, after days offline, from this PC: local: true, no number).
/**
 * @typedef {{ v: number, eggAt: string, founder: boolean, name: string, worn: string[], owned: string[],
 *   bit: { seed: string, number: number|null, born: string, sig: string, local: boolean } | null,
 *   days: { count: number, last: string }, traits: object,
 *   prefs: { place: string, reactions: string, sounds: boolean, classic: boolean, pose: string, card: string }, shown: boolean,
 *   months: object, perks: string[], proofs: { of: string, items: Record<string, string> } }} BitModel
 */

const Traits = require('./traits.js');
const Seasons = require('./seasons.js');
const Months = require('./months.js');
const genome = require('../shared/src/bit-genome.js');
const wardrobe = require('../shared/src/bit-wardrobe.js');
const Prefs = require('./prefs.js');
const Perks = require('./perks.js');

const VERSION = 1;
const SEED = /^[0-9a-f]{16}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const MAX_OWNED = 500;
const NAME_MAX = 24;
const MARK_PILE = /(\p{M}{2})\p{M}+/gu;
// A link, address, domain or long number in any spelling: tested on the NFKC form, so fullwidth,
// styled and small-form letters, dots and digits count as the plain ones.
// A dot then two letters, whatever follows them: a word boundary let "example.com1" through.
const LINKISH = /@|:\/\/|www\.|https?|[.。][a-z]{2}|\p{Nd}{5,}/iu;
const SIG_MAX = 200;
// Its page on the site, when shown (the hub's src/bit-public.js answers it).
const SITE_PAGE = 'https://xenon-app.com/bit.html#';

// Days of use (not in a row) to each stage; the body never changes, the tip does.
const STAGES = Object.freeze([
  { id: 'baby', from: 1 },
  { id: 'young', from: 7 },
  { id: 'adult', from: 30 },
  { id: 'veteran', from: 100 },
  { id: 'legend', from: 365 },
]);

const iso = (v) => (typeof v === 'string' && ISO.test(v) && Number.isFinite(Date.parse(v)) ? v : '');
// An id the wardrobe does not know yet is kept when it is well formed: it can be a hub item
// (items.js) whose list is not loaded, or not reachable offline. Dropping it would undress the Bit for good.
const ITEM_ID = /^[a-z][a-zA-Z0-9]{1,31}$/;
const keptIds = (v, max) => [...new Set((Array.isArray(v) ? v : []).filter((id) => typeof id === 'string' && ITEM_ID.test(id)))].slice(0, max);
/** One item per place of those it knows, then the ids it does not know yet. */
function wornOf(v) {
  const ids = keptIds(v, wardrobe.PLACES.length);
  return [...wardrobe.outfit(ids).map((it) => it.id), ...ids.filter((id) => !wardrobe.item(id))].slice(0, wardrobe.PLACES.length);
}
// Every Bit has a home (bit-wardrobe.js 'hut'), put in its place once: taken off, it stays off.
const HOME = 'hut';
const homedOf = (src, bit) => !bit || src.homed === true;
const withHome = (worn) => (wardrobe.outfit(worn).some((it) => it.slot === 'home') ? worn : wornOf([...worn, HOME]));

function normalizeBirth(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.seed !== 'string' || !SEED.test(raw.seed)) return null;
  const number = Number.isSafeInteger(raw.number) && raw.number > 0 ? raw.number : null;
  return {
    seed: raw.seed,
    number,
    born: iso(raw.born) || new Date(0).toISOString(),
    sig: typeof raw.sig === 'string' && raw.sig.length <= SIG_MAX ? raw.sig : '',
    local: raw.local === true || number == null,
  };
}

/**
 * A name as shown: printable, single spaced, no address, link, domain or long number, at most
 * 24 characters, at most two combining marks in a row. The hub's publicName (src/bit-public.js)
 * has the same rule, so a name kept here is the name its page shows.
 */
function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const name = raw.normalize('NFC').replace(/[\p{C}]/gu, '').replace(MARK_PILE, '$1').replace(/\s+/g, ' ').trim();
  const cut = [...name].slice(0, NAME_MAX).join('').trim();
  // The whole name and what is kept: a cut must not leave a link the whole name hid.
  return [name, cut].some((s) => LINKISH.test(s.normalize('NFKC'))) ? '' : cut;
}

/** bit.json as this engine keeps it, whatever came from disk. */
function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const days = src.days && typeof src.days === 'object' ? src.days : {};
  const bit = normalizeBirth(src.bit);
  const homed = homedOf(src, bit);
  return {
    v: VERSION,
    eggAt: iso(src.eggAt) || new Date().toISOString(),
    founder: src.founder === true,
    bit,
    name: cleanName(src.name),
    worn: homed ? wornOf(src.worn) : withHome(wornOf(src.worn)),
    homed: !!bit,
    owned: keptIds(src.owned, MAX_OWNED),
    days: {
      count: Number.isSafeInteger(days.count) && days.count > 0 ? days.count : 0,
      last: typeof days.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(days.last) ? days.last : '',
    },
    traits: Traits.normalizeCounts(src.traits),
    prefs: Prefs.normalizePrefs(src.prefs),
    shown: src.shown === true,
    months: Months.normalize(src.months),
    perks: Perks.openedOf(src.perks),
    proofs: normalizeProofs(src.proofs),
  };
}

// The signatures of its items for its public page (proof.js), good for one scoped id only. An item the
// engine does not know yet keeps its own, as in owned.
const HEX64 = /^[0-9a-f]{64}$/;
function normalizeProofs(raw) {
  const of = typeof raw?.of === 'string' && HEX64.test(raw.of) ? raw.of : '';
  const items = of && raw.items && typeof raw.items === 'object' ? Object.entries(raw.items) : [];
  return { of, items: Object.fromEntries(items.filter(([id, sig]) => ITEM_ID.test(id) && typeof sig === 'string' && HEX64.test(sig)).slice(0, MAX_OWNED)) };
}
const proofsOf = (model, scopedId) => (model.proofs.of === scopedId ? model.proofs.items : {});
const addProofs = (model, scopedId, items) => ({ model: { ...model, proofs: { of: scopedId, items: { ...proofsOf(model, scopedId), ...items } } } });

function stageOf(days) {
  let stage = 'egg';
  for (const s of STAGES) if (days >= s.from) stage = s.id;
  return stage;
}

/** The hub's items (they carry names) offered now or owned: what the surfaces need to draw and list them. */
function hubItems(model) {
  const mine = new Set(model.owned);
  return wardrobe.ITEMS.filter((it) => it.names && (it.offered || mine.has(it.id)));
}

/** Everything the Bit may wear: bought or given, earned by a trait, and the founder's medal. */
function ownedItems(model) {
  const ids = new Set([...model.owned, ...Traits.earnedItems(model.traits)]);
  if (model.founder) ids.add('medal');
  if (model.bit) ids.add(HOME);
  return [...ids].filter((id) => wardrobe.item(id));
}

// ── steps: (model, ...) => { model } | { error } | null (no change) ─────────

/**
 * The egg hatches into `birth` (hatch.js). The first day counts, one item comes
 * with it, and so do the items of a season running that day.
 */
function hatched(model, birth, now) {
  if (model.bit) return null;
  const b = normalizeBirth(birth);
  if (!b) return { error: 'bad_birth' };
  const gift = birthGift(b.seed);
  const born = { ...model, bit: b, owned: [...new Set([...model.owned, gift])], worn: [gift, HOME], homed: true, days: { count: 1, last: Traits.dateKey(now) } };
  return { model: Seasons.seasonal(born, now) };
}

// An item at birth, the same for the same seed: one of the shop's cheapest (bit-wardrobe.js
// birthItem), which the hub reads from the seed too, so a public page shows it.
const birthGift = (seed) => wardrobe.birthItem(genome.stream(seed, 'birth-gift')());

function wear(model, ids) {
  if (!model.bit) return { error: 'egg' };
  if (!Array.isArray(ids)) return { error: 'bad_request' };
  const mine = new Set(ownedItems(model));
  if (ids.some((id) => typeof id !== 'string' || !mine.has(id))) return { error: 'not_owned' };
  const worn = wardrobe.outfit(ids).map((it) => it.id);
  if (worn.join() === model.worn.join()) return null;
  return { model: { ...model, worn } };
}

function rename(model, raw) {
  if (!model.bit) return { error: 'egg' };
  const name = cleanName(raw);
  if (typeof raw === 'string' && raw.trim() && !name) return { error: 'bad_name' };
  return name === model.name ? null : { model: { ...model, name } };
}

/** Shown on the site or not: only a Bit with the hub's number has a page. Either way it was answered. */
function setShown(model, on) {
  if (!model.bit?.number || model.bit.local) return { error: 'no_number' };
  const asked = model.prefs.siteAsked ? model.prefs : { ...model.prefs, siteAsked: true };
  return model.shown === (on === true) && asked === model.prefs ? null : { model: { ...model, shown: on === true, prefs: asked } };
}

/**
 * The hub's word on this Bit now (number-sync.js, the hub's POST /bit/mine): for the same seed, its number
 * and the signature that covers it (a renumbering moves both), and whether the site shows it. An answer
 * for another seed, or for a Bit born here, changes nothing: this Bit stays the person's.
 */
function followHub(model, hub) {
  const b = model.bit;
  if (!b || b.local || !hub || hub.seed !== b.seed) return null;
  const birth = normalizeBirth({ seed: b.seed, number: hub.number, born: iso(hub.born) || b.born, sig: hub.sig });
  if (!birth || birth.local) return null;
  const shown = hub.shown === true;
  if (birth.number === b.number && birth.sig === b.sig && birth.born === b.born && shown === model.shown) return null;
  const prefs = shown && !model.prefs.siteAsked ? { ...model.prefs, siteAsked: true } : model.prefs;
  return { model: { ...model, bit: birth, shown, prefs } };
}

/** A change of the prefs (prefs.js): only the keys sent, each one checked. Allowed on an egg. */
function setPrefs(model, patch) {
  const out = Prefs.merge(model.prefs, patch);
  if (out.error) return out;
  const perk = Perks.lockedBy(model.prefs, out.prefs, model.perks); // an extra kept for supporters
  if (perk) return { error: 'locked', perk };
  return JSON.stringify(out.prefs) === JSON.stringify(model.prefs) ? null : { model: { ...model, prefs: out.prefs } };
}

/** A supporters' extra the hub opened for this Bit (keep.js): its own for good. */
function openPerk(model, id) {
  if (!Perks.IDS.includes(id) || model.perks.includes(id)) return null;
  return { model: { ...model, perks: [...model.perks, id] } };
}

/** A day the PC ran Xenon with a Bit out of its egg: counted once per date, with the season's items. */
function countDay(model, now) {
  const day = Traits.dateKey(now);
  if (!model.bit || model.days.last === day) return null;
  return { model: Seasons.seasonal({ ...model, days: { count: model.days.count + 1, last: day } }, now) };
}

function learn(model, facts, now) {
  if (!model.bit) return null;
  const traits = Traits.add(model.traits, facts, now);
  return JSON.stringify(traits) === JSON.stringify(model.traits) ? null : { model: { ...model, traits } };
}

/**
 * What the app is told (GET /api/bit). No counts of habits leave this file
 * beyond the progress of each trait and the closed month's (or year's) recap,
 * and only to this person's own screens (a widget's reader drops both).
 * everywhere: the app's places draw this Bit, not the classic one.
 * @param {BitModel} model
 * @param {Date} now which seasons run, and which recap cards are out
 */
const GENE_KEYS = ['classic', 'shiny', 'palette', 'pattern', 'patternColor', 'tip', 'eyes', 'cheeks', 'temperament', 'quirk', 'voice'];

function view(model, now) {
  const b = model.bit;
  const base = {
    ok: true, hatched: !!b, eggAt: model.eggAt, founder: model.founder, prefs: model.prefs,
    everywhere: !model.prefs.classic, reactionsPerHour: Prefs.REACTIONS[model.prefs.reactions],
    perks: Perks.view(model.perks), // which extras the hub keeps for supporters, and which this Bit has
  };
  if (!b) return { ...base, stage: 'egg' };
  const genes = genome.decode(b.seed);
  return {
    ...base,
    seed: b.seed,
    number: b.number,
    local: b.local,
    born: b.born,
    name: model.name,
    worn: model.worn,
    owned: ownedItems(model),
    // The hub's items (items.js) it can draw: those offered now and those it owns.
    items: hubItems(model),
    days: model.days.count,
    stage: stageOf(model.days.count),
    rarity: genome.rarity(genes),
    lookOneIn: genome.lookOneIn(genes),
    rarerThan: genome.rarerThan(genes), // Bits in a hundred with a more common look
    // What it looks like, without the seed: what a widget draws it from (the SDK `bit` stream).
    genes: Object.fromEntries(GENE_KEYS.map((k) => [k, genes[k]])),
    traits: Traits.progress(model.traits),
    seasons: Seasons.running(model, now),
    shown: model.shown && !!b.number,
    page: model.shown && b.number ? SITE_PAGE + b.number : '',
    // Last month's card and, at the year's end, the year's: to this person's own screens only.
    recap: Months.recap(model.months, now),
  };
}

const { PLACES, REACTIONS, ROAMS, WARPS, DESKS, DEFAULT_PREFS, POSES, normalizePrefs } = Prefs;
module.exports = {
  VERSION, STAGES, PLACES, REACTIONS, ROAMS, WARPS, DESKS, DEFAULT_PREFS, POSES,
  normalize, normalizePrefs, cleanName, stageOf, ownedItems, hatched, wear, rename, setShown, followHub, setPrefs, openPerk, addProofs, proofsOf, countDay, learn, view, birthGift,
};
