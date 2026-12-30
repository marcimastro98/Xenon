'use strict';
// A reading too slow to make a dashboard wait for: answered with the last one taken and
// refreshed behind it, only while somebody asks.

/**
 * @param {{ everyMs: number, staleMs: number, wanted?: () => boolean, read: () => Promise<any>, now?: () => number }} deps
 */
function createLazyReading({ everyMs, staleMs, wanted = () => true, read, now = Date.now }) {
  let value = null;
  let readAt = 0;
  let askedAt = 0;
  let pending = false;
  let turn = 0;   // a read still in flight when it is turned off answers for nobody

  return function reading() {
    if (!wanted()) { value = null; askedAt = 0; turn += 1; return null; }
    if (!pending && now() - askedAt >= everyMs) {
      askedAt = now();
      pending = true;
      const asked = turn;
      read()
        .then((answer) => { if (asked === turn) { value = answer; readAt = now(); } }, () => { value = null; })
        .finally(() => { pending = false; });
    }
    // Nobody asked for a while (dashboard closed): the last number is not today's.
    return now() - readAt < staleMs ? value : null;
  };
}

module.exports = { createLazyReading };
