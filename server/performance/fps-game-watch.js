'use strict';
// When the second PresentMon (fps-game-session.js) reads the game Xenon found.
//
// Measured on the PC, 18 Dec 2026: while a game draws, the main session (display
// tracking on) can stay almost blind, 10 rows in 25 s for every process, against
// 950 in 4 s without display tracking. The second session used to start on one of
// the main session's composed rows and stop 15 s after the last one, so with the
// main session blind the counter stayed empty 15-60 s at a time.
//
// Now the game has its reader from the first second and for as long as it runs.
// It steps aside only while the main session reads the game whole: flip rows at a
// real frame rate, which also carry the display side (fps-reading.js reads that
// one first, the number that stays honest under frame generation).

const { MIN_FRAMES } = require('./fps-reading.js');

const WATCH_MS = 1000;        // how often the game is looked at, while the reader runs
const WHOLE_WINDOW_MS = 1000; // MIN_FRAMES flip rows within this are the main session reading it
const WHOLE_TRUST_MS = 3000;  // and count for this long after the last such second

// gameFrames: the second session ({ want(pid), tick() }); trackedGame(): { pid, name } or null.
function createGameWatch({ gameFrames, trackedGame, now = () => Date.now() }) {
  const main = { pid: '', since: 0, rows: 0, wholeAt: -Infinity };
  let timer = null;

  // A row of the tracked game from the main session, in a mode it reads in full.
  function flipRow(pid) {
    const id = String(pid);
    const t = now();
    if (main.pid !== id) Object.assign(main, { pid: id, since: t, rows: 0, wholeAt: -Infinity });
    else if (t - main.since > WHOLE_WINDOW_MS) Object.assign(main, { since: t, rows: 0 });
    main.rows++;
    if (main.rows >= MIN_FRAMES) main.wholeAt = t;
  }

  function readsWhole(pid) {
    return main.pid === pid && now() - main.wholeAt < WHOLE_TRUST_MS;
  }

  function look() {
    let game = null;
    try { game = trackedGame(); } catch { game = null; }
    const pid = game?.pid ? String(game.pid) : '';
    if (pid && !readsWhole(pid)) gameFrames.want(pid);
    gameFrames.tick();
  }

  // While the main reader runs; stop() with it.
  function start() {
    if (timer) return;
    timer = setInterval(look, WATCH_MS);
    if (typeof timer.unref === 'function') timer.unref();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { flipRow, look, start, stop };
}

module.exports = { createGameWatch, WATCH_MS, WHOLE_WINDOW_MS, WHOLE_TRUST_MS };
