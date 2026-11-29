#!/usr/bin/env node
// A person's tour of Xenon after the first run, for real: a side copy of this checkout's engine with
// empty data and the stand-in hub (as tools/first-run-journey/run.mjs), the first run answered
// (journey.mjs), then at each size the dashboard, every page of Xenon's one place, the Store and
// Bit's pocket, each pictured and measured (measure.mjs): page errors, the page wider than the
// window, things past its edge, words cut with "...", targets too small to hit.
//
//   node tools/user-tour/tour.mjs <new folder> <port> [--preset gaming] [--mode dashboard]
//        [--sizes edge,monitor,laptop,mac,phone] [--areas home,xenon,store,bit] [--lang en]
//        [--screens edge|one] [--out <dir>]
//
// --screens is what the stand-in shell says is plugged in: a Xeneon Edge beside a monitor (default),
// or one screen alone, a laptop, where nothing may offer a second screen.
//
// Never the installed app: side-copy.mjs builds and checks the copy; only the first run's own
// writes go through (rules.mjs mayPass), every other one is refused and listed. Pictures and
// report.json land in --out (default <folder>/tour).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, mustBeSideCopy, run } from '../restructure/side-copy.mjs';
import { makeCert, startHub } from '../first-run-journey/hub.mjs';
import { SCREEN_SETS, journey, standInForShell } from '../first-run-journey/journey.mjs';
import { HUB_FILE, mayPass, pointAtHub } from '../first-run-journey/rules.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { lines, measure } from './measure.mjs';
import { BIT_STOPS, MIN_TARGET, SIZES, STORE_STOPS, pick, placeStops, readPages } from './stops.mjs';

const COPY_MINUTES = 30;
const BOOT_MS = 9000;      // the dashboard, its tiles and Bit settle
const VALUED = ['--preset', '--mode', '--sizes', '--areas', '--lang', '--screens', '--out'];
const AREAS = ['home', 'xenon', 'store', 'bit'];

/** @param {string[]} argv */
export function readTourArgs(argv) {
  const flag = (name, fallback) => { const at = argv.indexOf(name); return at < 0 ? fallback : argv[at + 1]; };
  const [folder, port] = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes(argv[i - 1]));
  if (!folder || !port) throw new Error('usage: tour.mjs <new folder> <port> [--preset id] [--mode dashboard|both] [--sizes edge,monitor,laptop,mac,phone] [--areas home,xenon,store,bit] [--lang en] [--screens edge|one] [--out dir]');
  const sizes = flag('--sizes', 'edge,monitor,phone').split(',');
  const areas = flag('--areas', '').split(',').filter(Boolean);
  for (const s of sizes) if (!SIZES[s]) throw new Error(`"${s}" is not one of ${Object.keys(SIZES).join(', ')}`);
  for (const a of areas) if (!AREAS.includes(a)) throw new Error(`"${a}" is not one of ${AREAS.join(', ')}`);
  const mode = flag('--mode', 'dashboard');
  if (!['dashboard', 'both'].includes(mode)) throw new Error('--mode is dashboard or both: the tour needs a dashboard');
  const lang = flag('--lang', 'en');
  if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) throw new Error(`"${lang}" is not a language code`);
  const screens = flag('--screens', 'edge');
  if (!SCREEN_SETS[screens]) throw new Error(`--screens is one of ${Object.keys(SCREEN_SETS).join(', ')}`);
  return { folder, port, preset: flag('--preset', 'gaming'), mode, sizes, areas, lang, screens, out: flag('--out', path.join(folder, 'tour')) };
}

async function visit({ browser, base, size, lang, areas, screens, out, refused }) {
  const view = SIZES[size];
  const phone = !!view.isMobile;
  const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, isMobile: phone, hasTouch: phone, locale: lang });
  await context.route('**/*', (route) => {
    const req = route.request();
    const ask = { method: req.method(), url: req.url(), body: req.postData() || '' };
    if (mayPass(ask, base)) return route.continue();
    refused.add(ask.method + ' ' + new URL(ask.url).pathname);
    return route.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false}' });
  });
  if (!phone) await context.addInitScript(standInForShell, SCREEN_SETS[screens].displays);
  const page = await context.newPage();
  let errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  // A write the tour refused answers 403: that one is the tour's, not the app's.
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 403/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  const report = [];
  const look = async (id) => {
    const file = `${size}-${id}.png`;
    await page.screenshot({ path: path.join(out, file) });
    const found = await page.evaluate(measure, { minTarget: phone ? MIN_TARGET.touch : MIN_TARGET.pointer });
    report.push({ id, size, file, problems: lines(found), errors });
    errors = [];
  };
  try {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(BOOT_MS);
    if (!areas.length || areas.includes('home')) await look('home');
    const stops = pick([...placeStops(await page.evaluate(readPages)), ...STORE_STOPS, ...BIT_STOPS], areas);
    for (const stop of stops) {
      try {
        await page.evaluate(stop.open, stop.arg);
        await look(stop.id);
        if (stop.close === 'escape') { await page.keyboard.press('Escape'); await page.waitForTimeout(500); } else await page.evaluate(stop.close);
      } catch (e) {
        report.push({ id: stop.id, size, file: '', problems: ['the stop failed: ' + String(e.message).slice(0, 200)], errors });
        errors = [];
      }
    }
  } finally {
    await context.close();
  }
  return report;
}

async function main() {
  const asked = readTourArgs(process.argv.slice(2));
  console.log(await build(asked.folder, asked.port));
  const folder = path.resolve(asked.folder);
  const cert = makeCert(folder);
  const hub = await startHub(cert);
  const hubFile = path.join(folder, HUB_FILE);
  writeFileSync(hubFile, pointAtHub(readFileSync(hubFile, 'utf8'), hub.port));
  process.env.NODE_EXTRA_CA_CERTS = cert.cert;
  mkdirSync(asked.out, { recursive: true });
  const base = `http://127.0.0.1:${asked.port}`;
  const copy = run(asked.folder, asked.port, COPY_MINUTES);
  const refused = new Set();
  const report = [];
  try {
    await mustBeSideCopy(Number(asked.port));
    const first = await journey({ base, preset: asked.preset, mode: asked.mode, screens: asked.screens, outDir: asked.out });
    if (first.failed) throw new Error('the first run stopped: ' + first.failed);
    const browser = await launchBrowser();
    try {
      for (const size of asked.sizes) report.push(...await visit({ browser, base, size, lang: asked.lang, areas: asked.areas, screens: asked.screens, out: asked.out, refused }));
    } finally {
      await browser.close();
    }
  } finally {
    writeFileSync(path.join(folder, 'stop'), '');
    await copy;
    await hub.stop();
  }
  writeFileSync(path.join(asked.out, 'report.json'), JSON.stringify({ report, refused: [...refused] }, null, 1));
  const bad = report.filter((r) => r.problems.length || r.errors.length);
  for (const r of bad) console.log(`${r.size} ${r.id}:\n  ${[...r.problems, ...r.errors].join('\n  ')}`);
  console.log(`${report.length} screens seen, ${bad.length} with something to look at; refused writes: ${[...refused].join(', ') || 'none'}; pictures in ${asked.out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
