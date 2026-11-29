'use strict';
// A board another program paints (board-apps.js) when the PC shuts down. That program may still
// run when Xenon hears of the shutdown, and on its way out it lights the board again: its last
// frame, or the board's own effect, then stays lit on standby power with the PC off (reported
// 29 Nov 2026, iCUE started at boot). So the black is painted again every HOLD_DARK_MS, from
// scratch each time, until this process ends (platform/shutdown-last.js keeps it among the last
// to go) or the PC stays on after all.

const HOLD_DARK_MS = 400;

/** @param {{ every?: number }} [o] */
function createHoldDark({ every = HOLD_DARK_MS } = {}) {
  let timer = null;
  let busy = false;

  // One paint at a time: a controller two programs write to answers slowly.
  async function tick(paint) {
    if (busy) return;
    busy = true;
    try { await paint(); } catch { /* the other program has the link right now: the next one tries again */ }
    busy = false;
  }

  return {
    /** @param {() => Promise<unknown>} paint */
    start(paint) {
      if (timer) return;
      timer = setInterval(() => tick(paint), every);
      if (timer.unref) timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    on: () => !!timer,
  };
}

module.exports = { createHoldDark, HOLD_DARK_MS };
