'use strict';
// Which iCUE is installed on this PC, read from iCUE.exe itself (the fixed version block every
// Windows program carries), so nothing is started. null when there is none or it cannot be read.

const path = require('node:path');
const fsp = require('node:fs').promises;
const { corsairRoots } = require('../lights/icue-here.js');

const EXE = 'iCUE.exe';
// iCUE.exe is a small launcher (under 1 MB in 5.54): a far bigger file is not read.
const MAX_BYTES = 32 * 1024 * 1024;
const SIGNATURE = Buffer.from([0xbd, 0x04, 0xef, 0xfe]);   // VS_FIXEDFILEINFO, little-endian
const FILE_VERSION_AT = 8;

/** The file version in a program's bytes: [major, minor, build, revision], or null. */
function versionIn(bytes) {
  const at = bytes.indexOf(SIGNATURE);
  if (at < 0 || at + FILE_VERSION_AT + 8 > bytes.length) return null;
  const high = bytes.readUInt32LE(at + FILE_VERSION_AT);
  const low = bytes.readUInt32LE(at + FILE_VERSION_AT + 4);
  return [high >>> 16, high & 0xffff, low >>> 16, low & 0xffff];
}

/** Whether `version` is `major.minor` or newer; no version is not. */
const atLeast = (version, major, minor) => !!version && (version[0] > major || (version[0] === major && version[1] >= minor));

async function versionAt(file) {
  try {
    if ((await fsp.stat(file)).size > MAX_BYTES) return null;
    return versionIn(await fsp.readFile(file));
  } catch { return null; }   // not in this folder, or not ours to read
}

/** The newest iCUE found. @param {{ roots?: string[] }} [o] @returns {Promise<number[] | null>} */
async function icueVersion({ roots = corsairRoots() } = {}) {
  let newest = null;
  for (const root of roots) {
    for (const name of await fsp.readdir(root).catch(() => [])) {
      const v = await versionAt(path.join(root, name, EXE));
      if (v && (!newest || atLeast(v, newest[0], newest[1]))) newest = v;
    }
  }
  return newest;
}

module.exports = { icueVersion, versionIn, atLeast };
