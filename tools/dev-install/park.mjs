// Puts the Xenon installed on this PC aside, so a new install can be tried as a new user would
// meet it, then brings it back exactly as it was. Nothing is copied or deleted from the parked
// Xenon: its folders are renamed (<folder>.parked), its scheduled tasks, startup value, uninstall
// entry and shortcuts are saved in %LOCALAPPDATA%\Xenon-parked and removed, and restore puts every
// one back.
//
//   node tools/dev-install/park.mjs status
//   node tools/dev-install/park.mjs park      stop Xenon and put it aside
//   node tools/dev-install/park.mjs clear     remove the trial install, the parked Xenon stays aside
//   node tools/dev-install/park.mjs restore   remove the trial install and bring the parked Xenon back
//
// clear and restore refuse unless a Xenon is parked, so they never delete the real one.
// Rules in park-lib.mjs, tested in server/test/dev-install-park.test.mjs. On a Mac the same four
// commands run park-mac.mjs (the app, its Library folders and the login agent).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TASKS, RUN_KEY, RUN_VALUE, UNINSTALL_KEY, PARKED, places, shortcuts, parkDir, installerKey, ownProcesses, refuse,
  readManifest, regValue,
} from './park-lib.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = process.env;
const owned = places(env);
const dir = parkDir(env);
const manifestFile = path.join(dir, 'manifest.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quote = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
}
const ps = (script) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]);

function state() {
  const manifest = fs.existsSync(manifestFile) ? readManifest(fs.readFileSync(manifestFile, 'utf8')) : null;
  return { manifest, live: owned.map((p) => fs.existsSync(p)), parked: owned.map((p) => fs.existsSync(p + PARKED)) };
}

function processes() {
  const r = ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress');
  const list = JSON.parse(r.out || '[]');
  return ownProcesses(list.map((p) => ({ pid: p.ProcessId, path: p.ExecutablePath, cmd: p.CommandLine })), owned, process.pid);
}

async function stopXenon() {
  for (const t of TASKS) run('schtasks', ['/End', '/TN', t]);
  for (let round = 0; round < 3; round += 1) {
    const left = processes();
    if (!left.length) return;
    for (const p of left) { try { process.kill(p.pid); } catch { /* gone already */ } }
    await sleep(1500);
  }
  const still = processes();
  if (still.length) throw new Error('these Xenon processes would not stop (an admin terminal may be needed): ' + still.map((p) => p.pid).join(', '));
}

async function rename(from, to) {
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(from, to); return; } catch (err) {
      if (i >= 9) throw new Error(`could not rename ${from}: ${err.code || err.message}`);
      await sleep(1000);
    }
  }
}

// A task made from an admin prompt can only be removed from one: say so, never fail silently.
function removeTraces(manifest) {
  for (const t of TASKS) {
    const r = run('schtasks', ['/Delete', '/TN', t, '/F']);
    if (!r.ok && !/cannot find|impossibile trovare/i.test(r.out)) console.warn(`task "${t}" not removed (${r.out.trim()}): from an admin PowerShell run  schtasks /Delete /TN "${t}" /F`);
  }
  run('reg', ['delete', RUN_KEY, '/v', RUN_VALUE, '/f']);
  for (const key of [UNINSTALL_KEY, manifest.installerKey]) if (key) run('reg', ['delete', key, '/f']);
  for (const lnk of shortcuts(env)) fs.rmSync(lnk, { force: true });
}

async function park() {
  const conf = JSON.parse(fs.readFileSync(path.join(repoRoot, 'apps', 'native', 'src-tauri', 'tauri.conf.json'), 'utf8'));
  fs.mkdirSync(dir, { recursive: true });
  const manifest = { v: 1, at: new Date().toISOString(), places: owned, moved: [], tasks: [], shortcuts: [], run: '', installerKey: installerKey(conf) };
  for (const t of TASKS) {
    const r = ps(`Export-ScheduledTask -TaskName ${quote(t)}`);
    if (r.ok && r.out.includes('<Task')) { fs.writeFileSync(path.join(dir, t + '.xml'), r.out); manifest.tasks.push(t); }
  }
  manifest.run = regValue(run('reg', ['query', RUN_KEY, '/v', RUN_VALUE]).out, RUN_VALUE);
  for (const [key, file] of [[UNINSTALL_KEY, 'uninstall.reg'], [manifest.installerKey, 'installer.reg']]) {
    if (key) run('reg', ['export', key, path.join(dir, file), '/y']);
  }
  shortcuts(env).forEach((lnk, i) => { if (fs.existsSync(lnk)) { fs.copyFileSync(lnk, path.join(dir, `shortcut-${i}.lnk`)); manifest.shortcuts.push(lnk); } });
  await stopXenon();
  try {
    for (const p of owned) if (fs.existsSync(p)) { await rename(p, p + PARKED); manifest.moved.push(p); }
  } catch (err) {
    for (const p of manifest.moved) fs.renameSync(p + PARKED, p);
    for (const t of manifest.tasks) run('schtasks', ['/Run', '/TN', t]);
    throw new Error(err.message + ': nothing was parked, Xenon is starting again');
  }
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  removeTraces(manifest);
  console.log('Parked: ' + manifest.moved.length + ' folders, ' + manifest.tasks.length + ' tasks. Notes in ' + dir);
}

async function clear(manifest) {
  await stopXenon();
  removeTraces(manifest);
  for (const p of owned) fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  const left = owned.filter((p) => fs.existsSync(p));
  if (left.length) throw new Error('could not remove the trial install: ' + left.join(', '));
  console.log('Trial install removed; the parked Xenon is still aside.');
}

async function restore(manifest) {
  await clear(manifest);
  for (const p of manifest.moved) await rename(p + PARKED, p);
  const failed = [];
  for (const t of manifest.tasks) {
    const cmd = `Register-ScheduledTask -TaskName ${quote(t)} -Xml (Get-Content -Raw -LiteralPath ${quote(path.join(dir, t + '.xml'))}) -Force | Out-Null`;
    if (!ps(cmd).ok) failed.push(cmd);
  }
  if (manifest.run) run('reg', ['add', RUN_KEY, '/v', RUN_VALUE, '/t', 'REG_SZ', '/d', manifest.run, '/f']);
  for (const file of ['uninstall.reg', 'installer.reg']) if (fs.existsSync(path.join(dir, file))) run('reg', ['import', path.join(dir, file)]);
  shortcuts(env).forEach((lnk, i) => { const saved = path.join(dir, `shortcut-${i}.lnk`); if (manifest.shortcuts.includes(lnk) && fs.existsSync(saved)) fs.copyFileSync(saved, lnk); });
  for (const t of manifest.tasks) run('schtasks', ['/Run', '/TN', t]);
  fs.rmSync(manifestFile, { force: true });
  if (failed.length) {
    console.warn(`Restored, except these tasks; from an admin PowerShell run:\n  ${failed.join('\n  ')}\nthen delete ${dir}`);
    return;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Restored: your Xenon is back and starting.');
}

async function main() {
  const action = process.argv[2] || 'status';
  if (process.platform === 'darwin') return (await import('./park-mac.mjs')).main(action);
  if (process.platform !== 'win32') throw new Error('Windows and macOS only');
  const now = state();
  if (action === 'status') {
    console.log(now.manifest ? `parked since ${now.manifest.at}` : 'nothing parked');
    for (const [i, p] of owned.entries()) console.log(`  ${now.live[i] ? 'here  ' : '      '}${now.parked[i] ? 'parked ' : '       '}${p}`);
    return;
  }
  const why = refuse(action, now);
  if (why) throw new Error(why);
  if (action === 'park') await park();
  else if (action === 'clear') await clear(now.manifest);
  else await restore(now.manifest);
}

main().catch((err) => { console.error('park: ' + err.message); process.exit(1); });
