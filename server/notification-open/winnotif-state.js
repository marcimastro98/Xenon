'use strict';
// What the notification reader remembers while it runs: its child process, what it has read so
// far, and how its last starts went.

const notifWatch = {
  proc: null,
  wanted: false,             // desired state from the last sync()
  stopped: false,            // process shutdown — never restart after
  buffer: '',
  restartTimer: null,
  linuxFlushTimer: null,     // idle flush for the last dbus-monitor block
  expiryTimer: null,         // the next one too old to stay (feed-removal.js)
  consecutiveFastFails: 0,
  helperDisabled: false,
  lastSpawnWasHelper: false,
  // POLL_MS of winnotif-control.js, written again: that module requires this one, so this one
  // cannot require it. winnotif-pace-alone.test.mjs keeps the two the same.
  pollMs: 2000,
  state: 'off',              // 'off'|'starting'|'allowed'|'denied'|'unavailable'
  seq: 0,
  items: [],                 // newest first, capped at FEED_MAX
  pending: null,             // how many are in the PC's notification center now (Windows' `present`), null until read
};

module.exports = { notifWatch };
