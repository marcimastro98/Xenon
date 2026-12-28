'use strict';
// The person's own Bit's prefs, kept inside bit.json (model.js): where it lives and how, each one checked
// as it comes in, so a file edited by hand or an old version's never breaks a surface.

const GeneTables = require('../shared/src/bit-genes.js');
const Pocket = require('./pocket.js');

// A display id as the shell gives them (printable, as layers/bit_desk.rs takes them).
const SCREEN_ID = /^[\x20-\x7e]{1,64}$/;
// Prefs that may be sent as null: back to their usual value.
const CLEARABLE = new Set(['deskX', 'deskY']);

// Where the companion lives on the dashboard: in its top bar, by the clock, or off (only where the app
// already shows Bit); how often it reacts (bitDirector's hourly cap), and the classic Bit in the app.
// The corner of the dashboard is gone (27 Nov 2026): a corner or both, kept or sent by an older surface or
// a Deck key made before, is the bar.
const PLACES = Object.freeze(['topbar', 'off']);
const OLD_PLACES = Object.freeze({ corner: 'topbar', both: 'topbar' });
const REACTIONS = Object.freeze({ normal: 6, few: 2, off: 0 });
const DEFAULT_PREFS = Object.freeze({
  place: 'topbar', reactions: 'normal', sounds: false, classic: false, pose: '', card: 'plain', roam: 'mix', warp: 'any',
  desk: 'all', deskX: null, deskY: null, deskScreen: '', deskScreens: [], deskSize: 'small', deskNotch: true, tap: 'pocket', tapKey: '', keys: [], setup: false, met: false, siteAsked: false, deck: true, daily: true,
});
// deck: it stands on the strip under the Deck's keys (js/deck/strip-bit.js).
// daily: once a day it tells one thing about this PC (server/bit-daily/).
// On the desktop it strolls along the bar now and then, sometimes teleporting (mix), only on foot, or
// stays where it stands (desk.js); warp: how it teleports (js/bit-companion/warp.js, desk-frames.js), 'any' a
// different way each time. setup: the person went through the guided setup (js/bit-companion/room-setup.js).
// met: its room opened by itself once (js/bit-companion/companion.js meetRoom), so it never takes the whole
// screen again. siteAsked: the person answered whether it shows on xenon-app.com (model.js setShown, or Not now
// to the room's question), so a Bit born before sharing was on by default is asked once, never again.
const ROAMS = Object.freeze(['mix', 'walk', 'stay']);
const WARPS = Object.freeze(['any', 'crumble', 'beam', 'packet', 'glitch']);
// On the desktop (the shell's own window on the taskbar, layers/bit_desk.rs): on one screen, one Bit that
// travels across every screen now and then, or not at all. Where the person dropped it: deskX along the bar
// (0 left, 1 right; null its usual place), deskY how high when dropped away from the bar (0 top, 1 bottom of
// the desktop; null on the bar), deskScreen the screen (the shell's display id; '' the main one). deskScreens:
// the screens it travels across with 'all' ([] every one; ids no longer there are skipped).
const DESKS = Object.freeze(['main', 'all', 'off']);
// How big it stands there (js/bit-companion/desk-spot.js: 2, 3 or 4 logical px a cell); the mouse wheel over it
// changes it too.
const SCREENS_MAX = 8;
const DESK_SIZES = Object.freeze(['small', 'medium', 'large']);
// On a Mac with a notch it lives in the notch (layers/bit_desk/island.rs) unless deskNotch is false: then on
// the Dock, like any other screen. Elsewhere it changes nothing.
// A tap on it opens its pocket (js/bit-companion/pocket.js), the chat or its room, or runs one of the
// pocket's keys (key: tapKey, '' none yet, js/bit-companion/tap-key.js). keys: the pocket's quick keys
// (pocket.js here), [] for the usual ones.
const TAPS = Object.freeze(['pocket', 'chat', 'room', 'key']);
// The ground of its card: plain ink, its theatre (room-scenery.js), or its home (the worn 'home' item).
const CARDS = Object.freeze(['plain', 'stage', 'home']);
// The pose its card and video end on: '' is its own (its favourite fidget, from the DNA), or one of
// the fidgets or the classic photo pose, chosen in the sheet.
const POSES = Object.freeze([...GeneTables.QUIRKS.map((q) => q.id), 'pose']);

function normalizeFraction(raw) {
  const n = typeof raw === 'number' ? raw : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 1000) / 1000 : null;
}

function normalizeScreens(raw) {
  const ids = Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && SCREEN_ID.test(id)) : [];
  return [...new Set(ids)].slice(0, SCREENS_MAX);
}

function normalizePrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    place: PLACES.includes(p.place) ? p.place : OLD_PLACES[p.place] || DEFAULT_PREFS.place,
    reactions: Object.hasOwn(REACTIONS, p.reactions) ? p.reactions : DEFAULT_PREFS.reactions,
    sounds: p.sounds === true,
    classic: p.classic === true,
    pose: POSES.includes(p.pose) ? p.pose : '',
    card: CARDS.includes(p.card) ? p.card : DEFAULT_PREFS.card,
    roam: ROAMS.includes(p.roam) ? p.roam : DEFAULT_PREFS.roam,
    warp: WARPS.includes(p.warp) ? p.warp : DEFAULT_PREFS.warp,
    desk: DESKS.includes(p.desk) ? p.desk : DEFAULT_PREFS.desk,
    deskX: normalizeFraction(p.deskX),
    deskY: normalizeFraction(p.deskY),
    deskScreen: typeof p.deskScreen === 'string' && SCREEN_ID.test(p.deskScreen) ? p.deskScreen : '',
    deskScreens: normalizeScreens(p.deskScreens),
    deskSize: DESK_SIZES.includes(p.deskSize) ? p.deskSize : DEFAULT_PREFS.deskSize,
    deskNotch: p.deskNotch !== false,
    tap: TAPS.includes(p.tap) ? p.tap : DEFAULT_PREFS.tap,
    tapKey: Pocket.IDS.includes(p.tapKey) ? p.tapKey : '',
    keys: Pocket.normalizeKeys(p.keys),
    setup: p.setup === true,
    met: p.met === true,
    siteAsked: p.siteAsked === true,
    deck: p.deck !== false,
    daily: p.daily !== false,
  };
}

/** prev with the keys of `patch` (each one checked): { prefs } or { error }. */
function merge(prev, patch) {
  if (!patch || typeof patch !== 'object') return { error: 'bad_request' };
  const next = normalizePrefs({ ...prev, ...patch });
  for (const k of Object.keys(patch)) {
    const kept = k === 'place' && Object.hasOwn(OLD_PLACES, patch[k]) ? true
      : CLEARABLE.has(k) ? patch[k] === null || next[k] !== null
      : Array.isArray(next[k]) ? JSON.stringify(next[k]) === JSON.stringify(patch[k]) : next[k] === patch[k];
    if (Object.hasOwn(DEFAULT_PREFS, k) && !kept) return { error: 'bad_value' };
  }
  return { prefs: next };
}

module.exports = { PLACES, REACTIONS, ROAMS, WARPS, DESKS, DESK_SIZES, TAPS, CARDS, POSES, DEFAULT_PREFS, normalizePrefs, merge };
