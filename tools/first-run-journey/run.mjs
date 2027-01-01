#!/usr/bin/env node
// A new install's first run, for real: a side copy of this checkout's engine with empty data, a
// stand-in hub, and a headless page that answers every step. It says what went wrong, or nothing.
//
//   node tools/first-run-journey/run.mjs <new folder> <port> [--preset gaming] [--mode dashboard]
//        [--phone keep|hide|later] [--hub-down] [--desk yes|no] [--later work] [--screens edge|one] [--gear live|steps] [--browser] [--out <dir>]
//
// Never the installed app: the copy is built and started by tools/restructure/side-copy.mjs (its
// cuts, its port check), its hub address is rewritten to this PC, and the page may only make the
// first run's own writes (rules.mjs). A first run happens once per data folder: every run builds
// the copy again. Pictures of each step land in --out (default <folder>/shots).
// --desk is the answer on Bit's stage (birth.mjs): whether it goes onto the other screens.
// --mode phone brings a phone in for real, over the local network; --phone is how that step ends (phone.mjs).
// With a dashboard it then follows Bit's guide to the first widget, on the real buttons (first-widget.mjs).
// --screens: the stand-in shell's screens, a monitor with an Edge (default) or `one`, a laptop alone (journey.mjs).
// --make neon|drink is the widget of their own made right after (make.mjs).
// --gear live|steps invents a PC with a pump screen, lights and fans (fake-pc.cjs), turns all of them on and follows
// Bit's card to the page of each: `live` has the fans left to set up, `steps` all three (gear.mjs).
// --browser goes through the question a browser asks, with no shell: a dashboard only (js/paired/surface-picker.js).
// --later <id> goes on past the first run: that starter layout from Settings, then "Put it back" (later.mjs).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, mustBeSideCopy, run } from '../restructure/side-copy.mjs';
import { makeCert, startHub } from './hub.mjs';
import { guideProblems } from './first-widget.mjs';
import { SCREEN_SETS, journey } from './journey.mjs';
import { GEARS, fakePc, gearProblems } from './gear.mjs';
import { laterProblems } from './later.mjs';
import { KINDS, makeProblems } from './make.mjs';
import { PHONE_ENDS, phoneProblems } from './phone.mjs';
import { HUB_FILE, pointAtHub, problems } from './rules.mjs';
import { tileProblems } from './tiles.mjs';

const COPY_MINUTES = 6;
const MODES = ['dashboard', 'widgets', 'both', 'phone'];
const VALUED = ['--preset', '--mode', '--out', '--later', '--desk', '--screens', '--phone', '--make', '--gear'];
const WITH_DASHBOARD = ['dashboard', 'both'];

/** @param {string[]} argv @returns {{ folder: string, port: string, preset: string, mode: string, hubDown: boolean, later: string, desk: string, screens: string, phone: string, make: string, gear: string, browser: boolean, out: string }} */
export function readArgs(argv) {
  const flag = (name, fallback) => { const at = argv.indexOf(name); return at < 0 ? fallback : argv[at + 1]; };
  const [folder, port] = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes(argv[i - 1]));
  const asked = { folder, port, preset: flag('--preset', 'gaming'), mode: flag('--mode', 'dashboard'), hubDown: argv.includes('--hub-down'), later: flag('--later', ''), desk: flag('--desk', 'yes'), screens: flag('--screens', 'edge'), phone: flag('--phone', 'keep'), make: flag('--make', 'neon'), gear: flag('--gear', ''), browser: argv.includes('--browser') };
  if (!folder || !port) throw new Error('usage: run.mjs <new folder> <port> [--preset id] [--mode dashboard|widgets|both|phone] [--phone keep|hide|later] [--hub-down] [--desk yes|no] [--later id] [--screens edge|one] [--gear live|steps] [--browser] [--out dir]');
  for (const id of [asked.preset, asked.later || asked.preset]) if (!/^[a-z]{3,20}$/.test(String(id))) throw new Error(`"${id}" is not a preset id`);
  if (!MODES.includes(asked.mode)) throw new Error(`"${asked.mode}" is not one of ${MODES.join(', ')}`);
  if (!['yes', 'no'].includes(asked.desk)) throw new Error('--desk is yes or no');
  if (!SCREEN_SETS[asked.screens]) throw new Error(`--screens is one of ${Object.keys(SCREEN_SETS).join(', ')}`);
  if (!PHONE_ENDS.includes(asked.phone)) throw new Error(`--phone is one of ${PHONE_ENDS.join(', ')}`);
  if (!KINDS[asked.make]) throw new Error(`--make is one of ${Object.keys(KINDS).join(', ')}`);
  if (asked.gear && !GEARS.includes(asked.gear)) throw new Error(`--gear is one of ${GEARS.join(', ')}`);
  if (asked.browser && asked.mode !== 'dashboard') throw new Error('--browser has a dashboard only: --mode dashboard');
  if (asked.later && !WITH_DASHBOARD.includes(asked.mode)) throw new Error('--later needs a dashboard: --mode dashboard or both');
  return { ...asked, out: flag('--out', path.join(folder, 'shots')) };
}

async function main() {
  const asked = readArgs(process.argv.slice(2));
  console.log(await build(asked.folder, asked.port));
  const folder = path.resolve(asked.folder);
  const cert = makeCert(folder);
  const hub = await startHub(cert);
  if (asked.hubDown) await hub.stop();   // its port now answers nobody
  const hubFile = path.join(folder, HUB_FILE);
  writeFileSync(hubFile, pointAtHub(readFileSync(hubFile, 'utf8'), hub.port));
  process.env.NODE_EXTRA_CA_CERTS = cert.cert;   // the copy's engine trusts the stand-in, nothing else changes
  mkdirSync(asked.out, { recursive: true });
  if (asked.gear) fakePc(asked.gear);
  const copy = run(asked.folder, asked.port, COPY_MINUTES);
  let seen;
  try {
    await mustBeSideCopy(Number(asked.port));
    seen = await journey({ base: `http://127.0.0.1:${asked.port}`, preset: asked.preset, mode: asked.mode, outDir: asked.out, laterPreset: asked.later, hubDown: asked.hubDown, desk: asked.desk, screens: asked.screens, phone: asked.phone, make: asked.make, gear: asked.gear, browser: asked.browser });
  } finally {
    writeFileSync(path.join(folder, 'stop'), '');
    await copy;
    if (!asked.hubDown) await hub.stop();
  }
  const wrong = [...(seen.failed ? ['the journey stopped: ' + seen.failed, ...(seen.stoppedOn || []).map((s) => '  on screen then: ' + s)] : []), ...problems({ ...seen, hubCalls: hub.calls }, asked), ...(asked.later ? laterProblems(seen.later, asked.later) : []),
    ...(asked.mode === 'phone' && !seen.failed ? phoneProblems(seen.door, asked.phone) : []),
    ...(asked.mode !== 'phone' && !seen.failed ? makeProblems(seen.make, asked.mode, !asked.browser) : []),
    ...(asked.gear && !seen.failed ? gearProblems(seen.gear, asked, seen.refused) : []),
    ...(WITH_DASHBOARD.includes(asked.mode) && !seen.failed ? guideProblems(seen.guide) : []),
    ...(seen.tiles ? tileProblems(seen.tiles, seen.after?.page || [], seen.after?.grouped || []) : [])];
  console.log(JSON.stringify({ rows: seen.rows, door: seen.door, page: seen.after?.page, tiles: seen.tiles, handoff: seen.handoff, talk: seen.talk, make: seen.make, gear: seen.gear, guide: seen.guide, later: seen.later?.shown, posts: seen.posts, refused: [...new Set(seen.refused)], hub: hub.calls }, null, 1));
  for (const line of wrong) console.error('WRONG: ' + line);
  console.log(wrong.length ? `${wrong.length} problems, pictures in ${asked.out}` : `the first run went as it should, pictures in ${asked.out}`);
  return wrong.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
