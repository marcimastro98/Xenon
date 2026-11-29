'use strict';
// Windows ends the programs of a session from the highest shutdown level to the lowest, and
// every process starts at 0x280. While Xenon drives a motherboard's lights it asks to go among
// the last apps: a program that paints the same board (iCUE, GIGABYTE Control Center...) is then
// gone before Xenon's black, which would otherwise be painted over and the lights left on with
// the PC off. 0x100 is the bottom of the range Windows keeps for apps; session-watch.ps1 takes
// 0x101 for itself, so its word still finds this process alive. One native call, nothing is
// started, and Windows never waits for a process that asks this (SHUTDOWN_NORETRY).

const DEFAULT_LEVEL = 0x280;
const LAST_LEVEL = 0x100;
const SHUTDOWN_NORETRY = 0x1;

let native = null;
function setLevel(level) {
  if (!native) {
    const koffi = require('koffi');
    native = koffi.load('kernel32.dll').func('bool __stdcall SetProcessShutdownParameters(uint32_t level, uint32_t flags)');
  }
  return native(level, SHUTDOWN_NORETRY);
}

/**
 * @param {boolean} last true: among the last apps to be ended; false: back with everyone else.
 * @returns {boolean} whether Windows took it (false off Windows: nothing to ask there).
 */
function leaveLast(last, { platform = process.platform, set = setLevel } = {}) {
  if (platform !== 'win32') return false;
  try { return !!set(last ? LAST_LEVEL : DEFAULT_LEVEL); } catch { return false; }
}

module.exports = { leaveLast, LAST_LEVEL, DEFAULT_LEVEL };
