'use strict';
// Steam on this PC, for what Bit tells about it (bit-daily/) and for its AI (capabilities/installed-games.js).
// Read when asked and kept half an hour: a library changes a few times a week.

const { steamPlace } = require('./place.js');
const { readLibrary } = require('./library.js');
const { onThisDay } = require('./screenshots.js');

const KEEP_MS = 30 * 60 * 1000;

function createSteam({ place = steamPlace, clock = Date.now } = {}) {
  let kept = null;   // { at, library: Promise }

  async function read() {
    const root = await place();
    return root ? readLibrary(root) : null;
  }

  /** The installed games, or null on a PC without Steam. */
  function library() {
    if (!kept || clock() - kept.at > KEEP_MS) {
      const mine = { at: clock(), library: read() };
      mine.library.catch(() => { if (kept === mine) kept = null; });   // tried again the next time
      kept = mine;
    }
    return kept.library;
  }

  /** The screenshots of this day in other years, with the name of the game where it is still installed. */
  async function memories(now) {
    const root = await place();
    if (!root) return [];
    const games = (await library())?.games || [];
    return (await onThisDay(root, now)).map((s) => ({ ...s, game: games.find((g) => g.id === s.game)?.name || '' }));
  }

  return { library, memories };
}

module.exports = { createSteam, steam: createSteam() };
