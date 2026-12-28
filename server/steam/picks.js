'use strict';
// The games of a library worth naming: the ones nobody opened, the ones left for months and the last one played.

const DAY_MS = 24 * 60 * 60 * 1000;
const SETTLED_DAYS = 3;                   // a game installed yesterday is not one nobody opened
const LEFT_DAYS = 180;
const LEFT_BYTES = 1024 ** 3;

/** @typedef {import('./library.js').Game} Game */

/**
 * @param {{ games: Game[], dated: boolean } | null} library
 * @param {Date} now
 * @returns {{ never: Game[], left: Game[], last: Game | null } | null} never: the largest first; left: the longest
 *   away first; null without Steam, or when Steam does not say when games were opened
 */
function picks(library, now) {
  if (!library?.dated) return null;
  const days = (ms) => (now.getTime() - ms) / DAY_MS;
  const played = library.games.filter((g) => g.playedAt).sort((a, b) => a.playedAt - b.playedAt);
  return {
    never: library.games.filter((g) => !g.playedAt && g.installedAt && days(g.installedAt) >= SETTLED_DAYS).sort((a, b) => b.bytes - a.bytes),
    left: played.filter((g) => days(g.playedAt) >= LEFT_DAYS && g.bytes >= LEFT_BYTES),
    last: played.at(-1) || null,
  };
}

module.exports = { picks };
