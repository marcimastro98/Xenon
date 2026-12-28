'use strict';
// Which fact Bit tells today (facts.js): the most surprising one whose kind has rested, never the kind of the last
// time. A kind nobody opened twice in a row rests three times longer, so Bit goes to what this person cares about.

const { daysBetween } = require('./log.js');

// Days between two tellings of a kind. What never changes is told once a year.
const REST_DAYS = Object.freeze({
  games: 7, code: 7, pc: 7, hot: 4, fps: 3, space: 14, full: 7, memory: 5, quiet: 21, unplayed: 14, forgotten: 9, back: 3,
  oldest: 365, met: 365,
});
const UNOPENED = 2;
const LONGER = 3;
/** How far back tellings matter: the longest rest there can be. */
const REMEMBER_DAYS = Math.max(...Object.values(REST_DAYS));

/** @typedef {{ d: string, kind: string, open: boolean }} Told one telling, oldest first in a list */

function restOf(kind, told) {
  const last = told.filter((x) => x.kind === kind).slice(-UNOPENED);
  const ignored = last.length === UNOPENED && last.every((x) => !x.open);
  return REST_DAYS[kind] * (ignored ? LONGER : 1);
}

/** The kinds that may be told on `day`, before anything is read for them. */
function rested(kinds, told, day) {
  const before = told.at(-1)?.kind;
  return kinds.filter((kind) => {
    const last = told.filter((x) => x.kind === kind).at(-1);
    return kind !== before && (!last || daysBetween(last.d, day) >= restOf(kind, told));
  });
}

/** The fact to tell among those of rested kinds, or null when none is worth it. */
const choose = (facts) => facts.reduce((best, f) => (!best || f.score > best.score ? f : best), null);

module.exports = { REST_DAYS, REMEMBER_DAYS, rested, choose };
