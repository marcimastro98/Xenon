'use strict';
// The live states a Deck step can wait on ("only if the stream is live"), read when a key runs on the
// server: from its keyboard shortcut or its button on the screen, with no dashboard needed.
//
// readers: { <source>: () => boolean | null | Promise<boolean | null> }, one for each source of
// js/deck/trigger-steps.js. null means it cannot be told now (OBS closed, Discord not linked): the
// key then says so instead of guessing, since a wrong guess could end a stream.
const READ_DEADLINE_MS = 3000;

function createStateNow(readers) {
  async function read(source) {
    const reader = Object.hasOwn(readers, source) ? readers[source] : null;
    if (!reader) return null;
    let late;
    const deadline = new Promise((resolve) => { late = setTimeout(resolve, READ_DEADLINE_MS, null); });
    try {
      const value = await Promise.race([reader(), deadline]);
      return typeof value === 'boolean' ? value : null;
    } catch {
      return null;
    } finally {
      clearTimeout(late);
    }
  }

  /** @param {string[]} sources @returns {Promise<Record<string, boolean | null>>} */
  return async function stateNow(sources) {
    const names = [...new Set(sources)];
    const values = await Promise.all(names.map(read));
    return Object.fromEntries(names.map((name, i) => [name, values[i]]));
  };
}

module.exports = { createStateNow };
