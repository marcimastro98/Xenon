'use strict';

// Once a trial is paid for, nothing asks the hub about it any more: what the purchase still
// has to open (Lyrics, the widgets in use) repeats a try the hub could not answer by itself.

const NO_ANSWER = new Set(['network', 'rate_limited']);
const ASK_AGAIN_MS = 60 * 1000;
const inAMinute = (fn) => { setTimeout(fn, ASK_AGAIN_MS).unref(); };

// Returns askAgain(error): runs `run` once more in a minute when the hub gave no answer.
// A final refusal is left alone, and only one repeat waits at a time.
function createAskAgain(run, later = inAMinute) {
  let waiting = false;
  return (error) => {
    if (waiting || !NO_ANSWER.has(error)) return;
    waiting = true;
    later(() => { waiting = false; run().catch(() => {}); });
  };
}

module.exports = { createAskAgain };
