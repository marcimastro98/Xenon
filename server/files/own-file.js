'use strict';
// A file of Xenon's own that is read once and then held in memory (server/bit/store.js, server/bit-daily/store.js). Three
// things that look alike are told apart: a file that is not there, one another program holds just now, and one that makes no
// sense. Only the last is put aside, and never written over: somebody may want it back.

const fsp = require('node:fs').promises;

// An antivirus or a backup has it open for a moment (as in atomic-write.js).
const LOCKED = new Set(['EPERM', 'EACCES', 'EBUSY']);
const TRIES = 6;
const WAIT_MS = 40; // more each time: 0.6 s in all

/**
 * What it says, or null when there is none. Rejects when it is there and cannot be read: not broken, to be asked again.
 * @param {string} file
 * @returns {Promise<string | null>}
 */
async function readOwn(file) {
  for (let tries = 1; ; tries++) {
    try { return await fsp.readFile(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') return null;
      if (tries === TRIES || !LOCKED.has(e.code)) throw e;
      await new Promise((again) => setTimeout(again, WAIT_MS * tries));
    }
  }
}

/** Puts it aside as <file>.aside-<when>, beside the ones put aside before. One that is gone already is no error. */
async function setAside(file) {
  try { await fsp.rename(file, `${file}.aside-${Date.now()}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

module.exports = { readOwn, setAside };
