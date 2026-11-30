'use strict';
// Whether CORSAIR iCUE is installed on this PC, so the Lighting page speaks of it only where it
// is: a folder under Program Files\Corsair holding iCUE.exe (its folder name changed with each
// major version, so every one is looked in). iCUE and its SDK are Windows only. Read in the
// background and kept a while, so the page's status stays synchronous and never waits on the disk.

const fs = require('node:fs');
const path = require('node:path');

const KEEP_MS = 60_000;
const EXE = 'icue.exe';

/** @param {NodeJS.ProcessEnv} [env] */
function corsairRoots(env = process.env) {
  return [env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean).map((p) => path.join(String(p), 'Corsair'));
}

/**
 * A folder that cannot be read says no: the page then stays quiet about iCUE, as on a PC without it.
 * @param {{ fsp?: typeof fs.promises, roots?: string[] }} [o]
 * @returns {Promise<boolean>}
 */
async function findIcue({ fsp = fs.promises, roots = corsairRoots() } = {}) {
  for (const root of roots) {
    const dirs = await fsp.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const d of dirs.filter((x) => x.isDirectory())) {
      const files = await fsp.readdir(path.join(root, d.name)).catch(() => []);
      if (files.some((f) => String(f).toLowerCase() === EXE)) return true;
    }
  }
  return false;
}

/**
 * @param {{ platform?: string, find?: () => Promise<boolean>, now?: () => number }} [o]
 * @returns {() => boolean} the last answer read; a stale one starts a new read in the background
 */
function createIcueHere({ platform = process.platform, find = findIcue, now = Date.now } = {}) {
  let known = false;
  let at = -Infinity;
  /** @type {Promise<void> | null} */
  let reading = null;
  return function icueHere() {
    if (platform !== 'win32') return false;
    if (!reading && now() - at >= KEEP_MS) {
      reading = find()
        .then((yes) => { known = yes === true; }, () => {})
        .finally(() => { at = now(); reading = null; });
    }
    return known;
  };
}

const icueHere = createIcueHere();
icueHere(); // the first read starts with the server, so the page's first look already knows

module.exports = { icueHere, createIcueHere, findIcue, corsairRoots, KEEP_MS };
