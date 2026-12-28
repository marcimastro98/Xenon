'use strict';
// What Bit could tell today about this PC: every fact worth a sentence, with how surprising it is (score) and the
// numbers its sentence needs. Pure: the days it kept (log.js) and what the engine reads now (readings.js) come in,
// choose.js picks one. A fact that would be banal is not here at all: below each threshold there is no sentence.

const { weekOf, total, dayFrom } = require('./log.js');

const GB = 1024 ** 3;
const HOUR = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
// From how much on each is worth telling.
const PLAYED_MIN = 3 * HOUR;
const CODED_MIN = 5 * HOUR;
const AT_PC_MIN = 10 * HOUR;
const WEEK_DIFF_MIN = 2 * HOUR;
const FIRST_DAYS = 3;          // days of its own before the first count of hours
const LATE_MINUTES = 5;        // in the small hours, for a night to count
const LATE_NIGHTS = 2;
const HOTTER_BY = 8;           // °C over the usual peak
const HOT_FROM = 70;
const USUAL_DAYS = 4;          // days with a reading that make "the usual"
const USUAL_WITHIN = 15;       // days back they may be
const FREE_FROM = 5 * GB;
const FULL_WITHIN = 120;       // days
const MEMORY_FROM = Object.freeze({ mb: 3 * 1024, pct: 25 });
const FPS_CHANGE = 12;         // percent
const MET_FROM = 30;           // days of this account before their number is one

/**
 * @typedef {{ kind: string, score: number, vars: Record<string, string | number | boolean>, can?: string, ref?: string }} Fact
 *   can: what its button does (does.js); ref: what that acts on, never sent to a page
 * @typedef {{ days: import('./log.js').Day[], now: Date, read: Record<string, any>, told?: { kind: string, vars: any }[] }} Known
 *   told: what it told before, so a game is not named twice
 */

const upTo = (max, v) => Math.min(max, Math.max(0, v));
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// The minutes of `key` in the last week, or since Bit is here; null when it is too early or too little.
function spent({ days, now }, key, least) {
  const week = weekOf(days, now);
  const minutes = total(week.list, key);
  if (minutes < least || (!week.whole && week.list.length < FIRST_DAYS)) return null;
  const before = weekOf(days, now, 1);
  const diff = week.whole && before.whole ? minutes - total(before.list, key) : 0;
  return { week, minutes, since: !week.whole, diff: Math.abs(diff) >= WEEK_DIFF_MIN ? diff : 0 };
}

function games(known) {
  const s = spent(known, 'game', PLAYED_MIN);
  if (!s) return null;
  const nights = s.week.list.filter((d) => d.late >= LATE_MINUTES).length;
  const late = nights >= LATE_NIGHTS ? nights : 0;
  return {
    kind: 'games', score: 58 + upTo(16, late * 4) + upTo(10, Math.abs(s.diff) / HOUR),
    vars: { minutes: s.minutes, since: s.since, nights: late, diff: s.diff },
  };
}

function code(known) {
  const s = spent(known, 'code', CODED_MIN);
  return s && { kind: 'code', score: 54 + upTo(12, Math.abs(s.diff) / HOUR), vars: { minutes: s.minutes, since: s.since, diff: s.diff } };
}

function pc(known) {
  const s = spent(known, 'on', AT_PC_MIN);
  if (!s) return null;
  return { kind: 'pc', score: 60, vars: { minutes: s.minutes, since: s.since } };
}

// Yesterday's highest temperature against the usual one, for the part that moved most.
function hot({ days, now }) {
  const yesterday = days.find((x) => x.d === dayFrom(now, -1));
  if (!yesterday) return null;
  const from = dayFrom(now, -USUAL_WITHIN);
  const rises = ['cpu', 'gpu'].map((part) => {
    const usual = days.filter((x) => x.d >= from && x.d < yesterday.d && x[part] > 0).map((x) => x[part]);
    const diff = usual.length >= USUAL_DAYS && yesterday[part] >= HOT_FROM ? yesterday[part] - middle(usual) : 0;
    return { part, temp: yesterday[part], diff };
  });
  const top = rises.reduce((a, b) => (b.diff > a.diff ? b : a));
  return top.diff >= HOTTER_BY ? { kind: 'hot', score: 62 + upTo(24, top.diff), vars: top } : null;
}

function fps({ read }) {
  const r = read.fps;
  if (!r || Math.abs(r.pct) < FPS_CHANGE) return null;
  return { kind: 'fps', score: 55 + upTo(33, Math.abs(r.pct)), vars: { game: r.game, fps: Math.round(r.fps), pct: Math.round(r.pct) } };
}

function space({ read }) {
  const bytes = read.disk?.safe || 0;
  return bytes >= FREE_FROM ? { kind: 'space', score: 52 + upTo(28, (bytes / GB) * 0.7), vars: { bytes }, can: 'disk' } : null;
}

function full({ read }) {
  const days = read.disk?.daysToFull;
  if (!Number.isFinite(days) || days > FULL_WITHIN) return null;
  const left = Math.max(1, Math.round(days));
  return { kind: 'full', score: left <= 14 ? 90 : left <= 45 ? 74 : 56, vars: { days: left, drive: read.disk.drive }, can: 'disk' };
}

function memory({ read }) {
  const m = read.memory;
  if (!m || m.mb < MEMORY_FROM.mb || m.pct < MEMORY_FROM.pct) return null;
  return { kind: 'memory', score: 50 + upTo(25, m.pct - MEMORY_FROM.pct), vars: { app: m.app, mb: m.mb, pct: m.pct } };
}

// A game to name: the first of `list` it has not named before in a fact of this kind; the first of all once each was.
function unnamed(list, kind, told = []) {
  const named = new Set(told.filter((x) => x.kind === kind).map((x) => x.vars.game));
  return list.find((g) => !named.has(g.name)) || list[0];
}

// Installed for days and never opened, the largest first (readings.js).
function unplayed({ read, told }) {
  const list = read.games?.never || [];
  if (!list.length) return null;
  const game = unnamed(list, 'unplayed', told);
  return { kind: 'unplayed', score: 76 + upTo(10, list.length), vars: { count: list.length, game: game.name }, can: 'play', ref: game.id };
}

// Left for months and still on the drive, the longest first.
function forgotten({ read, told, now }) {
  const list = read.games?.left || [];
  if (!list.length) return null;
  const game = unnamed(list, 'forgotten', told);
  const days = Math.floor((now.getTime() - game.playedAt) / DAY_MS);
  return { kind: 'forgotten', score: 74 + upTo(8, days / 180), vars: { game: game.name, days, bytes: game.bytes }, can: 'play', ref: game.id };
}

// This day in another year: a game and its screenshots, or a picture saved then. Only today can it be told.
function back({ read }) {
  const b = read.back;
  return b ? { kind: 'back', score: 92, vars: { years: b.years, game: b.game, shots: b.shots }, can: 'look' } : null;
}

function oldest({ read }) {
  return read.oldest ? { kind: 'oldest', score: 84, vars: { year: new Date(read.oldest).getFullYear() }, can: 'reveal' } : null;
}

// How long the person's account has been on this PC.
function met({ read, now }) {
  const days = read.met ? Math.floor((now.getTime() - read.met) / DAY_MS) : 0;
  return days >= MET_FROM ? { kind: 'met', score: 66, vars: { days } } : null;
}

function quiet({ read }) {
  return read.fans === true ? { kind: 'quiet', score: 50, vars: {}, can: 'quiet' } : null;
}

const MAKERS = Object.freeze({ games, code, pc, hot, fps, space, full, memory, quiet, unplayed, forgotten, back, oldest, met });
const KINDS = Object.freeze(Object.keys(MAKERS));

/**
 * @param {Known} known
 * @param {readonly string[]} [kinds] only these
 * @returns {Fact[]}
 */
const factsOf = (known, kinds = KINDS) => kinds.map((kind) => MAKERS[kind](known)).filter(Boolean);

module.exports = { KINDS, factsOf };
