// The macOS half of park.mjs: puts the Xenon installed on this Mac aside so a new install can
// be tried as a new user would meet it, then brings it back as it was. Nothing is copied or
// deleted from the parked Xenon: each place is renamed (<place>.parked); the login agent is
// unloaded and, on restore, loaded again only if it was; the app is reopened only if it was
// open. Run through park.mjs (status | park | clear | restore). Rules in park-mac-lib.mjs and
// park-lib.mjs (refuse, readManifest).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PARKED, refuse, readManifest } from './park-lib.mjs';
import { AGENT_LABEL, BUNDLE_ID, macOwnProcesses, macParkDir, macPlaces, parsePs } from './park-mac-lib.mjs';

const home = os.homedir();
const owned = macPlaces(home);
const dir = macParkDir(home);
const manifestFile = path.join(dir, 'manifest.json');
const agentPlist = owned.find((p) => p.endsWith(`${AGENT_LABEL}.plist`));
const domain = `gui/${process.getuid()}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 30000 });
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
}

const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const processes = () => macOwnProcesses(parsePs(run('/bin/ps', ['-axo', 'pid=,command=']).out), owned, process.pid);
const appRunning = () => processes().some((p) => p.cmd.includes(owned[0] + '/'));
const agentLoaded = () => run('/bin/launchctl', ['print', `${domain}/${AGENT_LABEL}`]).ok;

function state() {
  const manifest = exists(manifestFile) ? readManifest(fs.readFileSync(manifestFile, 'utf8')) : null;
  return { manifest, live: owned.map(exists), parked: owned.map((p) => exists(p + PARKED)) };
}

async function stopXenon() {
  // Asked only while it runs: telling a closed app to quit would open it first.
  if (appRunning()) run('/usr/bin/osascript', ['-e', `tell application id "${BUNDLE_ID}" to quit`]);
  run('/bin/launchctl', ['bootout', `${domain}/${AGENT_LABEL}`]);
  for (let round = 0; round < 4; round += 1) {
    const left = processes();
    if (!left.length) return;
    if (round) for (const p of left) { try { process.kill(p.pid); } catch { /* gone already */ } }
    await sleep(1500);
  }
  const still = processes();
  if (still.length) throw new Error('these Xenon processes would not stop: ' + still.map((p) => p.pid).join(', '));
}

async function park() {
  fs.mkdirSync(dir, { recursive: true });
  const manifest = { v: 1, at: new Date().toISOString(), places: owned, moved: [], tasks: [], shortcuts: [], run: '',
    appRunning: appRunning(), agentLoaded: agentLoaded() };
  await stopXenon();
  try {
    for (const p of owned) if (exists(p)) { fs.renameSync(p, p + PARKED); manifest.moved.push(p); }
  } catch (err) {
    for (const p of manifest.moved) fs.renameSync(p + PARKED, p);
    throw new Error(`${err.message}: nothing was parked`);
  }
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  console.log(`Parked: ${manifest.moved.length} places. Notes in ${dir}`);
}

async function clear() {
  await stopXenon();
  for (const p of owned) fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  const left = owned.filter(exists);
  if (left.length) throw new Error('could not remove the trial install: ' + left.join(', '));
  console.log('Trial install removed; the parked Xenon is still aside.');
}

async function restore(manifest) {
  await clear();
  for (const p of manifest.moved) fs.renameSync(p + PARKED, p);
  if (manifest.agentLoaded && exists(agentPlist)) run('/bin/launchctl', ['bootstrap', domain, agentPlist]);
  if (manifest.appRunning) run('/usr/bin/open', [owned[0]]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(manifest.appRunning ? 'Restored: your Xenon is back and starting.' : 'Restored: your Xenon is back, closed as it was.');
}

export async function main(action) {
  const now = state();
  if (action === 'status') {
    console.log(now.manifest ? `parked since ${now.manifest.at}` : 'nothing parked');
    for (const [i, p] of owned.entries()) console.log(`  ${now.live[i] ? 'here  ' : '      '}${now.parked[i] ? 'parked ' : '       '}${p}`);
    return;
  }
  const why = refuse(action, now);
  if (why) throw new Error(why);
  if (action === 'park') await park();
  else if (action === 'clear') await clear();
  else await restore(now.manifest);
}
