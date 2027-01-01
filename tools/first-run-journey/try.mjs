#!/usr/bin/env node
// A fresh install to try by hand: this checkout's engine on a side copy with no data, its hub
// the stand-in of hub.mjs (Bit hatches, counts are taken, nothing else answers: no chat with
// Bit, no purchases, no account). Open the address it prints in a browser, or point a test
// shell at it (.claude/scripts/side-shell.mjs, XENON_PORT=<port>) to see the desktop too.
//
//   node tools/first-run-journey/try.mjs <new folder> [minutes] [--gear live|steps]
//
// The port is a new one every time: a browser keeps what a page saved by its address, so at an address
// tried before it handed the old settings to the new install and the first run never showed.
//
// --gear: a PC with an invented pump screen, lights and fans, for who has none (fake-pc.cjs). Nothing real is driven.
// It stays up for the minutes given (default 90, at most 120) or until <folder>/stop appears,
// then stops what it started. Never the installed app: side-copy.mjs cuts what acts on the PC
// and refuses port 3030. Run it again on the same folder to start over from nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, mustBeSideCopy, run } from '../restructure/side-copy.mjs';
import { GEARS, fakePc } from './gear.mjs';
import { makeCert, startHub } from './hub.mjs';
import { HUB_FILE, pointAtHub } from './rules.mjs';

const DEFAULT_MINUTES = 90;

/** @returns {Promise<string>} a port free now, picked by the system */
export const freshPort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
    probe.close(() => resolve(String(port)));
  });
});

/** @param {string[]} argv @returns {{ folder: string, minutes: number, gear?: string }} */
export function readTryArgs(argv) {
  const at = argv.indexOf('--gear');
  const gear = at < 0 ? '' : String(argv[at + 1]);
  if (at >= 0 && !GEARS.includes(gear)) throw new Error(`--gear is one of ${GEARS.join(', ')}`);
  const [folder, minutes = String(DEFAULT_MINUTES)] = at < 0 ? argv : argv.toSpliced(at, 2);
  if (!folder) throw new Error('usage: try.mjs <new folder> [minutes] [--gear live|steps]');
  const asked = Number(minutes);
  if (!Number.isInteger(asked) || asked < 1 || asked > 120) throw new Error(`"${minutes}" minutes: give a whole number between 1 and 120`);
  return { folder, minutes: asked, ...(gear ? { gear } : {}) };
}

async function main() {
  const asked = { ...readTryArgs(process.argv.slice(2)), port: await freshPort() };
  const folder = path.resolve(asked.folder);
  console.log(await build(folder, asked.port));   // a new build: the copy's data start empty
  const hubFile = path.join(folder, HUB_FILE);
  const cert = makeCert(folder);
  const hub = await startHub(cert);
  writeFileSync(hubFile, pointAtHub(readFileSync(hubFile, 'utf8'), hub.port));
  process.env.NODE_EXTRA_CA_CERTS = cert.cert;   // the copy trusts the stand-in, nothing else changes
  if (asked.gear) fakePc(asked.gear);
  const copy = run(folder, asked.port, asked.minutes);
  try {
    await mustBeSideCopy(Number(asked.port));
    console.log(`ready: http://127.0.0.1:${asked.port}/  (stop: create ${path.join(folder, 'stop')})`);
    await copy;
  } finally {
    await hub.stop();
    console.log(`the hub was asked: ${[...new Set(hub.calls)].join(', ') || 'nothing'}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
