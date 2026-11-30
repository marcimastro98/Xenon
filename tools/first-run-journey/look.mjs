#!/usr/bin/env node
// A look at the dashboard a side copy shows now: one picture per screen, and every tile's
// problems (tiles.mjs: blank, cut, spilling, mostly empty). For fixing tiles after a first run,
// without running the whole first run again: keep a journey's copy up with side-copy.mjs run, copy
// the changed files into it, then look again. A tile is right only when it is right on every
// screen Xenon promises (screens.mjs), so `--size all` is the check before calling it done.
//
//   node tools/first-run-journey/look.mjs <port> <out.png> [--size monitor|all|edge,phone|1920x1080] [--click <selector>]...
//
// With more than one screen the pictures are <out>-<screen>.png; on a page that scrolls (a phone)
// each tile under the fold also gets <out>-<screen>-<tile>.png. Never the installed app: the
// copy must answer side-copy.mjs's marker (mustBeSideCopy). The page only reads; --click presses
// something first (a tab), in the order given.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { mustBeSideCopy } from '../restructure/side-copy.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { screensFor } from './screens.mjs';
import { readTiles, tileProblems } from './tiles.mjs';

const SETTLE_MS = 4000;
const ISLAND_MS = 15000;
const CUT_OPEN_MS = 900; // a cut opens softly over ~600 ms (topbar-minimal notch-motion.js)
const USAGE = 'usage: look.mjs <port> <out.png> [--size monitor|all|edge,phone|WIDTHxHEIGHT] [--click selector]...';

/** @param {string[]} argv */
export function readArgs(argv) {
  const [port, out] = argv.filter((a, i) => !a.startsWith('--') && !['--size', '--click'].includes(argv[i - 1]));
  if (!/^\d{4,5}$/.test(String(port)) || !out) throw new Error(USAGE);
  const at = argv.indexOf('--size');
  const screens = screensFor(at < 0 ? 'monitor' : String(argv[at + 1] || ''));
  const clicks = argv.flatMap((a, i) => (a === '--click' && argv[i + 1] ? [argv[i + 1]] : []));
  return { port: Number(port), out, screens, clicks };
}

/** Where a screen's picture goes: the name given for one screen, <out>-<screen> for several. */
export function pictureFor(out, screen, count) {
  if (count === 1) return out;
  const ext = path.extname(out);
  return out.slice(0, out.length - ext.length) + '-' + screen + (ext || '.png');
}

/** A tile's own picture, for one under the fold of a page that scrolls: <out>-<screen>-<tile>.png. */
export function tilePicture(out, screen, id) {
  return pictureFor(out, screen + '-' + String(id).replace(/[^\w-]/g, '_'), 2);
}

/** Minimal top bar: the island arrives after Bit's boot splash and only then opens the tiles
 * under it, so a picture taken before showed tiles as they never stay (island over a widget). */
async function islandSettled(/** @type {any} */ page) {
  const settled = () => {
    const mini = document.querySelector('body.topbar-minimal .topbar-mini');
    return !mini?.matches('.island-waiting, .island-arriving');
  };
  await page.waitForFunction(settled, null, { timeout: ISLAND_MS }).catch(() => console.log('  the island had not settled after ' + ISLAND_MS + ' ms'));
  await page.waitForTimeout(CUT_OPEN_MS);
}

/**
 * @param {any} browser
 * @param {ReturnType<typeof readArgs>} asked
 * @param {ReturnType<typeof screensFor>[number]} screen
 */
async function lookAt(browser, asked, screen) {
  const { name, width, height, scrolls } = screen;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: !!screen.isMobile, hasTouch: !!screen.hasTouch });
  try {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${asked.port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.grid-stack-item[gs-id]', { timeout: 60000 });
    await page.waitForTimeout(SETTLE_MS);
    await islandSettled(page);
    for (const selector of asked.clicks) { await page.click(selector); await page.waitForTimeout(800); }
    // A page reached by a click opens its island cut only once it is in place.
    if (asked.clicks.length) await page.waitForTimeout(CUT_OPEN_MS);
    await page.screenshot({ path: path.resolve(pictureFor(asked.out, name, asked.screens.length)) });
    const tiles = await page.evaluate(readTiles);
    // The dashboard scrolls inside itself, so a page picture stops at the fold: a tile under it
    // gets a picture of its own, so it is seen as well as measured.
    for (const t of tiles.filter((x) => scrolls && !x.onScreen)) {
      await page.locator(`.grid-stack-item[gs-id="${t.id}"]`).screenshot({ path: path.resolve(tilePicture(asked.out, name, t.id)) });
    }
    console.log(`\n${name} ${width}x${height}`);
    for (const t of tiles) console.log(`  ${t.id} ${t.w}x${t.h} empty ${t.empty}px`);
    const wrong = tileProblems(tiles, [], [], { scrolls });
    for (const line of wrong) console.error(`WRONG ${name}: ${line}`);
    return wrong.length;
  } finally {
    await context.close();
  }
}

async function main() {
  const asked = readArgs(process.argv.slice(2));
  await mustBeSideCopy(asked.port);
  const browser = await launchBrowser();
  try {
    let wrong = 0;
    for (const screen of asked.screens) wrong += await lookAt(browser, asked, screen);
    console.log(`\n${wrong ? wrong + ' problems' : 'nothing wrong'} on ${asked.screens.length} screens`);
    return wrong ? 1 : 0;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
