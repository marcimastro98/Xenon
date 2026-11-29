'use strict';
// Windows' answer for the widgets' glass (windows-worker.js), read on a thread started for the read
// and ended after it: a read is rare (a widget page asks when it opens and every few minutes), so no
// thread stays behind. Pages that ask at once share one read, and a read stays good for FRESH_MS.
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const WORKER = path.join(__dirname, 'windows-worker.js');
const READ_TIMEOUT_MS = 4000;
const FRESH_MS = 20000;

/** @param {() => Worker} make @param {number} timeoutMs @returns {Promise<any>} */
function readOnce(make, timeoutMs) {
  return new Promise((resolve) => {
    const w = make();
    w.unref();
    const done = (/** @type {any} */ answer) => {
      clearTimeout(timer);
      w.removeAllListeners();
      void w.terminate();
      resolve(answer);
    };
    const timer = setTimeout(() => done({ ok: false, error: 'timeout' }), timeoutMs);
    w.once('message', done);
    w.once('error', () => done({ ok: false, error: 'read_failed' }));
    w.once('exit', () => done({ ok: false, error: 'read_failed' }));
  });
}

/** @param {{ make?: () => Worker, now?: () => number, timeoutMs?: number }} [opts] */
function createWindowsReader({ make = () => new Worker(WORKER), now = Date.now, timeoutMs = READ_TIMEOUT_MS } = {}) {
  /** @type {{ at: number, answer: any } | null} */
  let last = null;
  /** @type {Promise<any> | null} */
  let running = null;
  return {
    async read() {
      if (last && now() - last.at < FRESH_MS) return last.answer;
      if (!running) {
        running = readOnce(make, timeoutMs).then((answer) => {
          last = { at: now(), answer };
          running = null;
          return answer;
        });
      }
      return running;
    },
    // The Windows copy of the wallpaper it shows, kept when the original file has gone.
    shownCopy() {
      const roaming = process.env.APPDATA;
      return roaming ? path.join(roaming, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper') : '';
    },
    stop() { last = null; },
  };
}

module.exports = { createWindowsReader, FRESH_MS, READ_TIMEOUT_MS };
