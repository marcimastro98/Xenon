'use strict';
// The names this computer goes by on a network: its hostname and, on a Mac, the friendly name
// from its settings, which apps such as Spotify show instead. For the server only: a widget is
// told which device is this computer, never the name.

const os = require('node:os');
const { execFile } = require('node:child_process');

const SCUTIL_TIMEOUT_MS = 3000;

/** @returns {Promise<string>} '' when macOS does not say */
function macName(run = execFile) {
  return new Promise((resolve) => {
    run('/usr/sbin/scutil', ['--get', 'ComputerName'], { timeout: SCUTIL_TIMEOUT_MS }, (error, stdout) => {
      resolve(error ? '' : String(stdout).trim());
    });
  });
}

let friendly = null;   // asked once: it changes only when the person renames the Mac

/** @returns {Promise<string[]>} */
async function computerNames() {
  if (process.platform === 'darwin') friendly ||= macName();
  return [os.hostname(), await friendly].filter(Boolean);
}

module.exports = { computerNames, macName };
