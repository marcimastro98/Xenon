'use strict';
// A widget draws at the pace of an ordinary screen: on a 144 or 240 Hz panel a requestAnimationFrame
// loop ran two to four times as often as its author ever saw it run, on every widget with one.
// Up to 95 Hz nothing changes; above, a frame is given at every second, third... refresh of the screen.
// And once a refresh: Chromium runs the callbacks of a page again for each widget on it, all with the same
// time, so with five widgets on the dashboard every loop of each drew five times for one picture.

// Runs in the widget's page, ahead of its own code (frame-scripts.js puts it there as text).
function paceFrames(window) {
  const LEAST_GAP_MS = 10.5;
  const askScreen = window.requestAnimationFrame;
  const cancelScreen = window.cancelAnimationFrame;
  if (typeof askScreen !== 'function' || typeof cancelScreen !== 'function') return;
  const waiting = new Map();   // the widget's id -> the browser's, for the refresh it waits for now
  let nextId = 1;
  let seen = -Infinity;        // the last refresh, given or not
  let drawn = -Infinity;       // the last one given
  const isGiven = (now) => {
    if (now !== seen) {
      seen = now;
      if (now < drawn || now - drawn >= LEAST_GAP_MS) drawn = now;
    }
    return drawn === now;
  };
  // Each callback keeps a request of its own, so the browser orders them, reports their errors and
  // settles their promises as it always does.
  const request = (callback) => {
    if (typeof callback !== 'function') return askScreen.call(window, callback);   // the browser's own error
    const id = nextId++;
    const askedAt = drawn;
    const step = (now) => {
      if (now === askedAt || !isGiven(now)) { waiting.set(id, askScreen.call(window, step)); return; }
      waiting.delete(id);
      callback(now);
    };
    waiting.set(id, askScreen.call(window, step));
    return id;
  };
  const cancel = (id) => {
    const key = Number(id);
    if (!waiting.has(key)) return;
    cancelScreen.call(window, waiting.get(key));
    waiting.delete(key);
  };
  const ours = {
    requestAnimationFrame: request, webkitRequestAnimationFrame: request,
    cancelAnimationFrame: cancel, webkitCancelAnimationFrame: cancel,
  };
  for (const [name, own] of Object.entries(ours)) if (name in window) window[name] = own;
}

module.exports = { paceFrames, FRAME_PACE_SOURCE: `(${paceFrames})(window);` };
