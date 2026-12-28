'use strict';
// What the Sparks client remembers while the engine runs: its session with the hub and the last
// balance the hub told it.

const creditsState = {
  session: null, // { code, token, exp, welcome? } in memory only; welcome: the trial's Sparks, once the hub said
  lastBalance: null,
};

module.exports = { creditsState };
