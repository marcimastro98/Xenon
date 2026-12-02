'use strict';
// Windows: whether the Xenon app is installed, wherever its setup put it. The setup (Tauri
// NSIS, per user) proposes %LOCALAPPDATA%\Xenon and keeps any folder the person chose
// instead, and its "Installed apps" entry names that folder, quoted. Looking only in the
// default folder, the dashboard kept offering to install an app that was already there
// (Discord, Dec 2026: a tester put the app in the folder the engine lives in). The same
// search for the scripts: native-app-dirs.ps1.
// Known limit: reg prints in the console's code page, so a chosen folder whose name is not
// plain ASCII may not be read back; the app is then reported missing, as before this check.

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { regValue } = require('./sign-in-parse.js');

const APP_UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Xenon';
// The cargo name the setup installs, then the product name an older bundle used.
const APP_EXES = ['xenon-native.exe', 'Xenon.exe'];
const REG_TIMEOUT_MS = 4000;

/**
 * The folder the app's entry names, from what `reg query <key> /v InstallLocation` prints.
 * Only a full path with a drive letter: anything else is not a folder the setup wrote. Pure.
 * @param {string} output
 * @returns {string} '' when there is none
 */
function listedFolder(output) {
  const value = regValue(output, 'InstallLocation', 'REG_(?:EXPAND_)?SZ').replace(/^"|"$/g, '').replace(/\\+$/, '');
  return /^[A-Za-z]:\\/.test(value) ? value : '';
}

/** @returns {Promise<string>} what reg prints for the entry's InstallLocation, '' when it cannot say */
function queryEntry() {
  return new Promise((resolve) => {
    execFile('reg', ['query', APP_UNINSTALL_KEY, '/v', 'InstallLocation'], { windowsHide: true, timeout: REG_TIMEOUT_MS },
      (err, stdout) => resolve(err ? '' : String(stdout)));
  });
}

/** @param {string} file @returns {Promise<boolean>} */
async function isFile(file) {
  try {
    return (await fs.promises.stat(file)).isFile();
  } catch {
    return false;
  }
}

/**
 * Whether the app is installed. The registry is asked only when the default folder does not
 * hold it, which is where nearly every app is.
 * @param {{ localAppData?: string, query?: () => Promise<string>, exists?: (file: string) => Promise<boolean> }} [deps] for tests
 * @returns {Promise<boolean>}
 */
async function appInstalled({ localAppData = process.env.LOCALAPPDATA, query = queryEntry, exists = isFile } = {}) {
  const win = path.win32;
  const holdsApp = async (/** @type {string} */ dir) => {
    for (const name of APP_EXES) {
      if (await exists(win.join(dir, name))) return true;
    }
    return false;
  };
  if (localAppData && win.isAbsolute(localAppData) && (await holdsApp(win.join(localAppData, 'Xenon')))) return true;
  const listed = listedFolder(await query());
  return !!listed && holdsApp(listed);
}

module.exports = { appInstalled, listedFolder };
