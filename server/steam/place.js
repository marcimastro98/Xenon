'use strict';
// Where Steam is on this PC: the folder it wrote in the registry on Windows, its usual places elsewhere. '' without it.

const fsp = require('node:fs').promises;
const os = require('node:os');
const path = require('node:path');

const KEY = 'HKCU\\Software\\Valve\\Steam';
const REG_WAIT_MS = 5000;

const fromRegistry = (execFile) => new Promise((resolve) => {
  try {
    execFile('reg', ['query', KEY, '/v', 'SteamPath'], { windowsHide: true, timeout: REG_WAIT_MS }, (err, out) => {
      resolve(err ? '' : (/SteamPath\s+REG_\w+\s+(.+)/.exec(String(out || ''))?.[1].trim() || ''));
    });
  } catch { resolve(''); }
});

/** The places to look in, best first. */
async function places({ platform, homedir, env, execFile }) {
  if (platform === 'win32') return [await fromRegistry(execFile), path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam')];
  if (platform === 'darwin') return [path.join(homedir, 'Library', 'Application Support', 'Steam')];
  const share = ['.local', 'share', 'Steam'];
  return [
    path.join(homedir, ...share), path.join(homedir, '.steam', 'steam'),
    path.join(homedir, '.var', 'app', 'com.valvesoftware.Steam', ...share), path.join(homedir, 'snap', 'steam', 'common', ...share),
  ];
}

/**
 * @param {{ platform?: NodeJS.Platform, homedir?: string, env?: NodeJS.ProcessEnv,
 *   execFile?: typeof import('node:child_process').execFile }} [opts]
 */
async function steamPlace({ platform = process.platform, homedir = os.homedir(), env = process.env, execFile = require('node:child_process').execFile } = {}) {
  for (const dir of await places({ platform, homedir, env, execFile })) {
    if (!dir || !path.isAbsolute(dir)) continue;
    try {
      if ((await fsp.stat(path.join(dir, 'steamapps'))).isDirectory()) return path.normalize(dir);
    } catch { /* not here */ }
  }
  return '';
}

module.exports = { steamPlace };
