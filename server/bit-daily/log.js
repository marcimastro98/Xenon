'use strict';
// What Bit keeps of this PC's days for the one thing it tells (facts.js): minutes at the PC, playing, on code
// and in the small hours, and the day's highest temperatures. Fed by the minute server/bit/index.js already
// runs. It never holds what was played or opened, stays on this PC (store.js) and is dropped after KEEP_DAYS.

const { dateKey } = require('../bit/traits.js');

const KEEP_DAYS = 35;
const WEEK = 7;
const SMALL_HOURS = Object.freeze({ from: 1, to: 5 });
const MINUTES = Object.freeze(['on', 'game', 'code', 'late']);
const PEAKS = Object.freeze(['cpu', 'gpu']);
const DAY_MINUTES = 24 * 60;
// A reading outside this is a sensor's mistake, not a temperature.
const CELSIUS = Object.freeze({ min: 10, max: 125 });
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {{ d: string, on: number, game: number, code: number, late: number, cpu: number, gpu: number }} Day
 *   d: the local date; the minutes; cpu and gpu: the highest °C, 0 when never read
 */

const blank = (d) => ({ d, on: 0, game: 0, code: 0, late: 0, cpu: 0, gpu: 0 });
const whole = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0));
const temperature = (v) => (Number(v) >= CELSIUS.min && Number(v) <= CELSIUS.max ? Math.round(Number(v)) : 0);

/** The local date `n` days after `date` (before it when negative). */
const dayFrom = (date, n) => dateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + n));

/** Days from one local date to another ('YYYY-MM-DD'); a clock change never makes half of one. */
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/** The saved days, each one checked: a file edited by hand costs a day, never the feature. */
function normalizeDays(raw) {
  const byDate = new Map();
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || !DAY_RE.test(r.d)) continue;
    const day = blank(r.d);
    for (const k of MINUTES) day[k] = whole(r[k], DAY_MINUTES);
    for (const k of PEAKS) day[k] = temperature(r[k]);
    byDate.set(r.d, day);
  }
  return [...byDate.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-KEEP_DAYS);
}

/**
 * One minute more.
 * @param {Day[]} days
 * @param {{ active: boolean, gaming: boolean, coding: boolean, temps?: { cpu: number | null, gpu: number | null } }} facts
 * @param {Date} now
 * @returns {Day[]}
 */
function addMinute(days, facts, now) {
  const d = dateKey(now);
  const last = days.at(-1);
  const today = last?.d === d ? { ...last } : blank(d);
  const hour = now.getHours();
  if (facts.active) today.on = whole(today.on + 1, DAY_MINUTES);
  if (facts.gaming) today.game = whole(today.game + 1, DAY_MINUTES);
  if (facts.coding && facts.active) today.code = whole(today.code + 1, DAY_MINUTES);
  if (facts.active && hour >= SMALL_HOURS.from && hour < SMALL_HOURS.to) today.late = whole(today.late + 1, DAY_MINUTES);
  for (const k of PEAKS) today[k] = Math.max(today[k], temperature(facts.temps?.[k]));
  const oldest = dayFrom(now, 1 - KEEP_DAYS);
  return [...days.filter((x) => x.d < d && x.d >= oldest), today];
}

/**
 * The seven days before today (`back` 1: the seven before those), and whether Bit was here for all of them.
 * @param {Day[]} days
 * @param {Date} now
 */
function weekOf(days, now, back = 0) {
  const from = dayFrom(now, -WEEK * (back + 1));
  const to = dayFrom(now, -WEEK * back - 1);
  return { list: days.filter((x) => x.d >= from && x.d <= to), whole: days.length > 0 && days[0].d <= from };
}

const total = (list, key) => list.reduce((sum, x) => sum + x[key], 0);

module.exports = { KEEP_DAYS, WEEK, normalizeDays, addMinute, weekOf, total, dayFrom, daysBetween };
