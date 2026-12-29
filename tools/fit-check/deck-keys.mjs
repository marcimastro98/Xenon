// Is every key of the Deck readable and well filled at every size? Each kind of key (deck-boards.mjs) is
// drawn at all sixteen sizes, from one cell to four by four, on small, medium and large cells, in each
// style and shape, and deck-probe.mjs lists what is cut, covered, too small or lost in its key.
//
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/fit-check/deck-keys.mjs [kind ...] [--styles studio,vivid] [--shapes rounded,circle] [--cells small,medium,large]
//                                      [--lang de] [--theme name] [--light] [--quiet-data] [--shots] [--out dir]
//
// --theme wears one of the dashboard's themes (its id in Settings: retro, comic, …), --light its light version.
// --quiet-data shows the cards with nothing to say (no song, no call, no event). --shots keeps every board.
// Exits 1 when something is found.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { initScript } from '../site-shots/scenes.mjs';
import { answerRequest, soloLayout } from '../site-shots/widgets.mjs';
import { fixtureScript } from '../tile-previews/fixtures.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { BOARDS, KEYS, boardData, boardOf } from './deck-boards.mjs';
import { readKeys } from './deck-probe.mjs';
import { inTurns } from './report.mjs';

export const STYLES = ['studio', 'lcd', 'flat', 'neon', 'glass', 'vivid'];
export const SHAPES = ['rounded', 'square', 'circle'];
// The window, and the columns of its 24 the Deck takes, for cells of about 65, 110 and 175 px on the eight by eight board.
export const CELLS = { small: { view: [1600, 660], columns: 9 }, medium: { view: [1600, 1030], columns: 14 }, large: { view: [1600, 1560], columns: 22 } };
const LEAST_PX = 8.2;   // the least a name takes on the smallest key; smaller is not read
const FILL = 0.17;      // of a key's shorter side: under it its drawing looks lost
const JOBS = 4;
const SETTLE_MS = 3000;
const DRAW_MS = 260;
const HIDE = '.demo-na,.xtoast-stack,#demo-badge,#demo-convert,.topbar-mini{display:none!important}*{animation-duration:.01s!important;transition-duration:.01s!important}';

export function parseArgs(argv) {
  const o = { kinds: [], styles: STYLES, shapes: ['rounded'], cells: Object.keys(CELLS), lang: 'en', theme: '', light: false, quiet: false, shots: false, out: path.join(os.tmpdir(), 'xenon-deck-keys') };
  const lists = { '--styles': ['styles', STYLES], '--shapes': ['shapes', SHAPES], '--cells': ['cells', Object.keys(CELLS)] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (lists[a]) {
      const [name, all] = lists[a];
      o[name] = String(argv[++i] || '').split(',');
      if (!o[name].every((v) => all.includes(v))) throw new Error(`${a} takes some of ${all.join(',')}`);
    } else if (a === '--lang') o.lang = String(argv[++i] || '');
    else if (a === '--theme') o.theme = String(argv[++i] || '');
    else if (a === '--light') o.light = true;
    else if (a === '--out') o.out = path.resolve(String(argv[++i] || ''));
    else if (a === '--quiet-data') o.quiet = true;
    else if (a === '--shots') o.shots = true;
    else if (Object.hasOwn(KEYS, a)) o.kinds.push(a);
    else throw new Error(`not a kind of key or an option: ${a} (kinds: ${Object.keys(KEYS).join(', ')})`);
  }
  if (!o.kinds.length) o.kinds = Object.keys(KEYS);
  return o;
}

export async function openDeck(browser, base, { cells, lang, theme, light, quiet }) {
  const { view: [width, height], columns } = CELLS[cells];
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'Europe/Rome' });
  const data = boardData();
  const origin = new URL(base).origin;
  await ctx.route('**/*', (r) => answerRequest(r, origin, data));
  await ctx.addInitScript({ content: initScript({ layout: soloLayout('deck', null, [columns, 8]), settings: { language: lang, ...(light ? { appearance: 'light' } : {}) } }) });
  await ctx.addInitScript({ content: fixtureScript(data) });
  const page = await ctx.newPage();
  await page.goto(`${base}demo/`, { waitUntil: 'load' });
  await page.addStyleTag({ content: HIDE });
  await page.waitForTimeout(SETTLE_MS);
  if (theme) {
    await page.evaluate((id) => { window.applyThemeById(id); }, theme);
    await page.waitForTimeout(DRAW_MS * 3);
  }
  if (quiet) await page.evaluate(() => {
    const { last } = window.DeckLiveData;
    for (const name of Object.keys(last)) Object.defineProperty(last, name, { get: () => (name === 'sensors' ? {} : null), set() {}, configurable: true });
  });
  return { ctx, page };
}

/** Replaces the Deck saved on the invented server, never the page. */
export async function drawDeck(page, deck, rev) {
  await page.evaluate(([config, n]) => {
    Object.assign(window.__SHOT__.answers['/deck-config'], { configs: { deck: config }, rev: n });
    window.Deck.onServerDeckRev(n);
  }, [deck, rev]);
  await page.waitForFunction((name) => document.querySelector('.deck-crumb-btn, .deck-crumb')?.textContent.includes(name), deck.profiles[0].name, { timeout: 5000 });
  await page.waitForTimeout(DRAW_MS);
}

// One page per style, shape and cell.
async function checkLook(browser, base, job, o) {
  const { ctx, page } = await openDeck(browser, base, { ...job, lang: o.lang, theme: o.theme, light: o.light, quiet: o.quiet });
  const out = [];
  let rev = 100;
  try {
    for (const kind of o.kinds) for (const board of Object.keys(BOARDS)) {
      rev += 1;
      await drawDeck(page, boardOf(kind, board, { capStyle: job.style, keyShape: job.shape }), rev);
      const where = [kind, board, job.cells, job.style, job.shape].join('-');
      const found = await page.evaluate(readKeys, { least: LEAST_PX, fill: FILL });
      out.push(...found.map((f) => ({ kind, ...job, ...f })));
      if (o.shots) await page.locator('.deck-well').first().screenshot({ path: path.join(o.out, `${where}.png`) });
    }
  } finally {
    await ctx.close();
  }
  return out;
}

/** The findings as a person reads them: one line per kind of key and trouble, with where it shows. */
export function linesOf(found) {
  const groups = new Map();
  for (const f of found) {
    const id = `${f.kind}: ${f.what} ${f.piece}`;
    const g = groups.get(id) || { id, example: '', sizes: new Set(), looks: new Set(), count: 0 };
    g.example ||= f.words;
    g.sizes.add(`${f.span} at ${f.px.join('x')}`);
    g.looks.add(`${f.style} ${f.shape}`);
    g.count += 1;
    groups.set(id, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
    .map((g) => `${g.id} "${g.example}"\n    ${g.count} times, ${[...g.sizes].slice(0, 7).join(', ')}\n    ${[...g.looks].join(', ')}`);
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  mkdirSync(o.out, { recursive: true });
  const browser = await launchBrowser();
  const site = await startSite(0);
  const jobs = o.styles.flatMap((style) => o.shapes.flatMap((shape) => o.cells.map((cells) => ({ id: `${style} ${shape} ${cells}`, style, shape, cells }))));
  let found;
  try {
    found = await inTurns(jobs, JOBS, (job) => checkLook(browser, `http://127.0.0.1:${site.port}/`, job, o));
  } finally {
    await browser.close();
    await site.stop();
  }
  writeFileSync(path.join(o.out, 'report.json'), JSON.stringify(found, null, 1));
  const broken = found.filter((f) => f.where === 'page');
  for (const b of broken) console.log(`NOT DRAWN: ${b.id} ${b.found.join(' ')}`);
  const lines = linesOf(found.filter((f) => f.where !== 'page'));
  for (const line of lines) console.log(line);
  console.log(`${o.kinds.length} kinds of key, 16 sizes, ${jobs.length} looks: ${lines.length} kinds of trouble. ${o.out}`);
  if (found.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
