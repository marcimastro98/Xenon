// What is cut out of a side copy of the engine (side-copy.mjs) and where each cut goes:
// the list, the engine files it is looked for in, and the one place it must be found.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Not copied: the data, what an install downloads, the tests, and the link to packages/core (made again).
export const NOT_COPIED = new Set(['data', 'whisper', 'test', 'shared', 'node_modules']);
// Not engine code: the browser's own files.
const NOT_ENGINE = new Set([...NOT_COPIED, 'js', 'components', 'styles', 'vendor', 'public', 'assets']);

/**
 * What is cut out of the copy, as [the engine's text, what stands there instead]. Each first text must be
 * in exactly one engine file (server/test/restructure-side-copy.test.mjs holds the real engine to that).
 */
export const CUTS = [
  ['function ensureHelperUpToDate(attempt = 1) {', 'function ensureHelperUpToDate(attempt = 1) { return;'],
  ['function ensureCaptureEngine(attempt = 1) {', 'function ensureCaptureEngine(attempt = 1) { return;'],
  ['async function reconcileBrowserAutoOpenTask() {', 'async function reconcileBrowserAutoOpenTask() { return;'],
  ['async function _syncRemoteHttps() {', 'async function _syncRemoteHttps() { return;'],
  ['autoUpdater.start().catch(', 'Promise.resolve().catch('],
  ['widgetAutoUpdater.start().catch(', 'Promise.resolve().catch('],
  ['    trialVault.init()\n      .then(() => trialPass.start())\n      .then(() => trialVault.sync())\n', '    Promise.resolve()\n'],
  ['const st = await claudeLink.repairLink(DATA_DIR, PORT);', 'const st = await claudeLink.status(DATA_DIR, PORT);'],
  ['return codexLink.repairLink(DATA_DIR, PORT); })', 'return null; })'],
  ["reqPath === '/startup/auto-open' && req.method === 'POST'", "false && reqPath === '/startup/auto-open' && req.method === 'POST'"],
  // No sensor-service migration: a copy started elevated (an ssh session as an administrator is) finds the installed
  // app's logon task, runs enable-sensors.ps1, which rewrites the service and restarts the installed app (4 Dec 2026).
  ['.migrateElevatedEngine({ dataDir: DATA_DIR,', ' && Promise.resolve({ dataDir: DATA_DIR,'],
  // No sensor service from the setup button either: its one prompt would point the installed app's task at the copy.
  ['runPowerShellScript(ENABLE_SENSORS_SCRIPT, [], 600000)', "Promise.reject(new Error('off in a side copy'))"],
  // No disk index (file search, disk map): its helper would read the whole disk, for a copy that only tries a page.
  ['try { livingIndex.setRoots(usableIndexRoots(cfg.indexRoots)); }', 'try { livingIndex.setRoots([]); }'],
  // No command to the sensor service's fan hands: they take the newest name in one folder, the installed app's and
  // the copy's alike. A copy that drove no board fan still sent "every fan back to the firmware" each second, and its
  // start deleted the installed app's names: under load the board turned a case fan up, the installed app saw it
  // disobey and dropped its fan check (4 Dec 2026). The copy only says hello, a minute older than any name the
  // installed app writes, so the service keeps reading for the copy and never takes its hello over a command. A
  // copy ends killed, its last hello left behind: at start it deletes only hellos over a minute old by their seq (a
  // copy's, never a command or a name the installed app keeps writing), or past the 200 names the service lists the
  // installed app's command would go unseen.
  ['    try { names = await files.list(fanDir); } catch { return; }', '    try { names = (await files.list(fanDir)).filter((n) => /^fan-0-\\d+$/.test(n) && Number(n.slice(6)) < now() - 60000); } catch { return; }'],
  ['    if (!status) return hello();', '    return hello();'],
  ['  /** Every fan back to the firmware at once (no need to wait for the lease). */\n  async function release() {', '  async function release() {\n    return hello();'],
  ['  const nextSeq = () => (seq = Math.max(now(), seq + 1));', '  const nextSeq = () => (seq = Math.max(now() - 60000, seq + 1));'],
];

/** @param {number} port @returns {string[][]} the cuts of a copy on that port: the frame counter gets a session name of its own */
export function cutsFor(port) {
  return [...CUTS, ["const ETW_SESSION_NAME = 'XenonFps';", `const ETW_SESSION_NAME = 'XenonFps${port}';`]];
}

/** @param {string} serverDir @returns {string[]} every engine script under it (not the browser's files, not what is never copied) */
export function engineFiles(serverDir) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) { if (dir !== serverDir || !NOT_ENGINE.has(entry.name)) walk(path.join(dir, entry.name)); }
      else if (entry.name.endsWith('.js')) found.push(path.join(dir, entry.name));
    }
  };
  walk(serverDir);
  return found.sort();
}

/**
 * Where each cut goes, changing nothing: throws unless every cut is in exactly one engine file.
 * @param {string} serverDir @param {string[][]} cuts @returns {{ file: string, from: string, to: string }[]}
 */
export function placeCuts(serverDir, cuts) {
  const texts = engineFiles(serverDir).map((file) => ({ file, text: readFileSync(file, 'utf8') }));
  return cuts.map(([from, to]) => {
    const holders = texts.filter((entry) => entry.text.includes(from));
    const times = holders.length === 1 ? holders[0].text.split(from).length - 1 : 0;
    if (holders.length !== 1 || times !== 1) {
      throw new Error(`the cut "${from.trim().split('\n')[0].slice(0, 70)}" is in ${holders.length} engine files${holders.length === 1 ? ` (${times} times)` : ''}, it must be in one, once`);
    }
    return { file: holders[0].file, from, to };
  });
}

/** Makes every cut, or none when one does not fit. @param {string} serverDir @param {string[][]} cuts @returns {{ file: string, to: string }[]} */
export function makeCuts(serverDir, cuts) {
  const placed = placeCuts(serverDir, cuts);
  for (const cut of placed) writeFileSync(cut.file, readFileSync(cut.file, 'utf8').replace(cut.from, () => cut.to));
  return placed.map((cut) => ({ file: path.relative(serverDir, cut.file), to: cut.to }));
}
