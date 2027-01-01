'use strict';

// What Bit has to tell the person: an announcement from the hub, the month's
// drops, the Sparks running low, an update for something from the Store, the
// one-time asks. This is the inbox behind the
// card in the corner (js/ai/bit-messages.js), kept here and not in a page because
// "widgets only" has no dashboard and a phone has its own storage: a message read
// on one screen must be gone from all of them, and the one-a-day limit has to be
// one limit.
//
// A message waits here until it is its turn. `next` is the one message a screen
// may show now: one shown in the last two days and not read yet keeps showing,
// otherwise the day's one new message, if the day still has one, otherwise an older
// unread one (an ignored card used to hold every later message back for good). Whatever has been shown stays
// for the chat with Bit, for 90 days.
//
// Everything arrives from a page, so it is rebuilt field by field here: pictures
// only from the hosts the hub feed may use, links only to its hosts, and an action
// is one of a short list. Nothing here decides who sees what. Targeting stays on
// the machine (js/store-supporters/hub-messages.js, community-messages.js).

const fs = require('fs');
const { writeFileAtomic } = require('../files/atomic-write');
require('../store-catalog/community-messages'); // nothing is taken from it here, but it loads net-guard.js, which runs code when it loads

const { ID_RE, cleanTime, cleanMessage, restoreMessage } = require('./bit-message-clean.js');
// Highest first, when several wait for the same day. A vote never takes the day
// from anything else; the egg waiting to hatch goes before any ask.
// The day-3 question first: it is due for a few days only, once in an install's life.
// What the PC's own hardware can do (js/first-run/gear-offer.js) goes before Bit's own notes: in a first run
// it is the step left for what the person has just turned on. Desktop widgets offered to a dashboard-only
// install (js/first-run/desk-offer.js) and the tips of the first weeks (js/first-run/tips.js) go before the asks.
const PRIORITY = { checkin: 11, hub: 10, drop: 9, sparks: 8, updates: 7, gear: 6, year: 5, bit: 5, desk: 4, tip: 3, support: 2, share: 1, rate: 0 };
// Bit's own notes and its Sparks, held while Bit and the AI are switched off (settings.bitAi);
// the notices about Xenon itself (news, drops, updates, the day-3 question) still come.
const BIT_OWN = Object.freeze(['bit', 'sparks']);

const DAY = 24 * 3600 * 1000;
const HOLD_MS = 2 * DAY;   // how long a card shown and not read keeps the next one waiting
const MAX_MESSAGES = 40;
const KEEP_DAYS = 90;
const GONE_CAP = 200;
const MAX_PER_POST = 60;

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

function dayOf(t) {
  const d = new Date(t);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function createBitMessages({ file, settings = () => ({}), onChange = () => {}, now = Date.now, log = console }) {
  let state = null;
  let loading = null;

  async function load() {
    if (state) return state;
    if (!loading) {
      loading = (async () => {
        let raw = null;
        try {
          raw = JSON.parse(await fs.promises.readFile(file, 'utf8'));
        } catch (e) {
          if (e.code !== 'ENOENT') log.warn('[bit-messages] unreadable store, starting empty:', e.message);
        }
        const t = now();
        const list = raw && Array.isArray(raw.messages) ? raw.messages : [];
        state = {
          messages: list.map((m) => restoreMessage(m, t)).filter(Boolean),
          gone: raw && Array.isArray(raw.gone) ? raw.gone.filter((id) => typeof id === 'string' && ID_RE.test(id)).slice(-GONE_CAP) : [],
          lastShownAt: raw ? cleanTime(raw.lastShownAt) : 0,
        };
        return state;
      })().finally(() => { loading = null; });
    }
    return loading;
  }

  async function save() {
    await writeFileAtomic(file, JSON.stringify({ v: 1, ...state }));
    onChange();
  }

  function prune() {
    const oldest = now() - KEEP_DAYS * DAY;
    const sorted = state.messages.slice().sort((a, b) => b.at - a.at);
    const keep = [];
    for (const msg of sorted) {
      if (msg.at >= oldest && keep.length < MAX_MESSAGES) keep.push(msg);
      else if (!state.gone.includes(msg.id)) state.gone.push(msg.id);
    }
    state.messages = keep;
    state.gone = state.gone.slice(-GONE_CAP);
  }

  function muted(msg) {
    const s = settings() || {};
    if (s.bitAi === false && BIT_OWN.includes(msg.kind)) return true;
    if (msg.kind === 'hub') return s.hubMessages === false;
    if (msg.kind === 'drop') return s.monthlyDrops === false;
    if (msg.kind === 'rate') return s.ratingAsks === false;
    return false;
  }

  function waiting(msg, surface, t) {
    if (msg.readAt || muted(msg)) return false;
    if (msg.expires && msg.expires <= t) return false;
    if (surface === 'phone') return msg.kind !== 'tip' && msg.kind !== 'gear';   // about the PC, done on the PC (js/first-run/tips.js, gear-offer.js)
    return surface !== 'screen' || msg.surface === 'any';
  }

  // A new install's first day is for its own setup. News, drops and the story of the
  // year wait for the next day; a low Sparks note follows what the person did, so it does not.
  function heldForTomorrow(msg, t) {
    if (!['hub', 'drop', 'year'].includes(msg.kind)) return false;
    const s = settings() || {};
    return s.firstRunDay === dayOf(t);
  }

  // The one message a screen may show now.
  function pick(surface) {
    const t = now();
    const open = state.messages.filter((m) => waiting(m, surface, t));
    const shown = open.filter((m) => m.shownAt).sort((a, b) => b.shownAt - a.shownAt);
    const held = shown.filter((m) => t - m.shownAt < HOLD_MS).pop();
    if (held) return held;
    const stale = shown[0] || null;   // the latest of the ignored ones waits behind anything new
    if (state.lastShownAt && sameDay(state.lastShownAt, t)) return stale;
    const fresh = open.filter((m) => !m.shownAt && !heldForTomorrow(m, t));
    return fresh.sort((a, b) => (PRIORITY[b.kind] - PRIORITY[a.kind]) || (a.at - b.at))[0] || stale;
  }

  async function view(surface) {
    await load();
    // A vote asked for is not something Bit told: it stays out of the chat.
    const told = state.messages.filter((m) => m.kind !== 'rate' && (m.shownAt || m.readAt)).sort((a, b) => b.at - a.at);
    return { messages: told, next: pick(surface === 'screen' || surface === 'phone' ? surface : 'dashboard') };
  }

  // A drop and an announcement about the same creation are one message, and the
  // words someone wrote for it win over the ones made from the catalog.
  // An update is news once: a list with nothing the person has not read about
  // already is not told again.
  function place(msg) {
    if (state.gone.includes(msg.id) || state.messages.some((m) => m.id === msg.id)) return false;
    if (msg.kind === 'updates') {
      const read = new Set(state.messages.filter((m) => m.kind === 'updates' && m.readAt).flatMap((m) => m.stamps));
      if (msg.stamps.every((s) => read.has(s))) return false;
    }
    if (!msg.entryId || msg.kind === 'rate') { state.messages.push(msg); return true; }
    if (state.gone.includes(`drop:${msg.entryId}`)) return false;
    const twin = state.messages.find((m) => m.entryId === msg.entryId && m.kind !== 'rate');
    if (!twin) { state.messages.push(msg); return true; }
    if (twin.kind !== 'drop' || msg.kind !== 'hub' || twin.shownAt || twin.readAt) return false;
    state.messages[state.messages.indexOf(twin)] = msg;
    return true;
  }

  // What the feed or the catalog no longer offers is taken back, unless it was read;
  // an unread list of updates gives way to the fresher one, the egg's card
  // goes once the Bit has hatched, and a tip when another one is due.
  function withdraw(live) {
    let changed = false;
    for (const kind of ['hub', 'drop', 'updates', 'bit', 'tip']) {
      const ids = live && live[kind];
      if (!Array.isArray(ids)) continue;
      const still = new Set(ids.slice(0, GONE_CAP));
      const before = state.messages.length;
      state.messages = state.messages.filter((m) => m.kind !== kind || m.readAt || still.has(m.id));
      changed = changed || state.messages.length !== before;
    }
    return changed;
  }

  /** @param {{ messages?: unknown, live?: Record<string, unknown> }} [batch] request body, checked here */
  async function post({ messages, live } = {}) {
    await load();
    const t = now();
    let changed = withdraw(live);
    for (const raw of (Array.isArray(messages) ? messages : []).slice(0, MAX_PER_POST)) {
      const msg = cleanMessage(raw, t);
      if (msg && place(msg)) changed = true;
    }
    if (changed) { prune(); await save(); }
    return changed;
  }

  // The letters of the old mail, read or not: they stay readable in the chat and
  // nothing asks for attention again. `seen` are ids announced before the mail
  // kept them, which must not come back as new.
  /** @param {{ letters?: unknown, gone?: unknown, seen?: unknown }} [batch] request body, checked here */
  async function importLetters({ letters, gone, seen } = {}) {
    await load();
    const t = now();
    let changed = false;
    for (const raw of (Array.isArray(letters) ? letters : []).slice(0, MAX_PER_POST)) {
      const msg = cleanMessage(raw, t);
      if (!msg || state.messages.some((m) => m.id === msg.id)) continue;
      msg.shownAt = msg.at;
      msg.readAt = msg.at;
      state.messages.push(msg);
      changed = true;
    }
    const ids = (Array.isArray(gone) ? gone : []).concat((Array.isArray(seen) ? seen : []).flatMap((id) => [`hub:${id}`, `drop:${id}`]));
    for (const id of ids.slice(-GONE_CAP)) {
      if (typeof id === 'string' && ID_RE.test(id) && !state.gone.includes(id)) { state.gone.push(id); changed = true; }
    }
    if (changed) { prune(); await save(); }
    return changed;
  }

  // A screen is showing it: that spends the day.
  async function shown(id) {
    await load();
    const msg = state.messages.find((m) => m.id === id);
    if (!msg) return false;
    if (msg.shownAt) return true;
    msg.shownAt = now();
    state.lastShownAt = msg.shownAt;
    await save();
    return true;
  }

  async function read(id, answer) {
    await load();
    const msg = state.messages.find((m) => m.id === id);
    if (!msg) return false;
    if (msg.readAt) return true;
    msg.readAt = now();
    if (!msg.shownAt) msg.shownAt = msg.readAt;
    if (msg.poll && msg.poll.options.some((o) => o.id === answer)) msg.answer = answer;
    await save();
    return true;
  }

  return { view, post, importLetters, shown, read };
}

module.exports = { createBitMessages, cleanMessage, ID_RE, MAX_MESSAGES, KEEP_DAYS, GONE_CAP, HOLD_MS };
