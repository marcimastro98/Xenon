// Does every widget stay readable and usable at every size? Each one is opened full of invented data on the
// site's demo, then drawn at the sizes people give it, at the three interface scales and on a phone, and
// probe.mjs lists what is cut, covered or out of reach, lists.mjs the menus that do not open whole. It came from Discord, December 2026: text cut at 130%
// and in short tiles, found by people and not by us. Run it for a new widget and for any change to one.
//
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/fit-check/widgets.mjs [tile ...] [--langs en,de] [--looks liquid,glass] [--shots | --every-shot] [--out dir]
//                                   [--part 1/3]
//
// Exits 1 on anything that is not in known.json, the list of what is left on purpose, each with its reason.
// --part splits the widgets, to run the parts side by side. --shots keeps a picture of every finding,
// --every-shot of everything it looked at.
// The windows, sheets and pages of the app have their own: screens.mjs.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { initScript } from '../site-shots/scenes.mjs';
import { answerRequest, moreDataFor, soloLayout } from '../site-shots/widgets.mjs';
import { fixtureFor, fixtureScript } from '../tile-previews/fixtures.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { readLists } from './lists.mjs';
import { placeTile, readBox } from './probe.mjs';
import { LOOKS, PHONE, SCALES, edgeAt, inTurns, tell } from './report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Cells of the 24 x 16 grid. `least` is the smallest a gesture makes on the Edge at 150% (LEAST in arrange-apply.js).
const ROWS = 16;
export const SIZES = { least: [3, 4], full: [8, 16], half: [8, 8], narrow: [5, 16], small: [5, 8], strip: [10, 5], wide: [16, 8] };
// Widgets the demo already fills by itself. A new one is either here or has invented data in
// tools/tile-previews/fixtures*.mjs: an empty tile always fits, so checking it proves nothing.
export const FILLED_BY_THE_DEMO = ['media', 'agenda', 'mic', 'audio', 'system', 'notes', 'tasks', 'timer', 'secondscreen', 'vitals', 'fans', 'lyrics', 'screen', 'custom'];
const JOBS = 4;
const SETTLE_MS = 3200;
const DRAW_MS = 400;
const HIDE = '.demo-na,.xtoast-stack,#demo-badge,#demo-convert,.topbar-mini{display:none!important}*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation-duration:.01s!important;transition-duration:.01s!important}[popover]{transition:none!important}';

export function widgetIds() {
  const source = readFileSync(path.join(HERE, '../../server/js/settings/allowed-values.js'), 'utf8');
  const list = /const DASHBOARD_WIDGET_IDS = Object\.freeze\(\[([^\]]*)\]\)/.exec(source);
  if (!list) throw new Error('DASHBOARD_WIDGET_IDS not found in server/js/settings/allowed-values.js');
  return [...list[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
}

export function parseArgs(argv, ids = widgetIds()) {
  const o = { tiles: [], langs: ['en'], looks: ['liquid'], shots: false, part: [1, 1], out: path.join(os.tmpdir(), 'xenon-fit-check') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--shots') o.shots = true;
    else if (a === '--every-shot') o.shots = 'all';
    else if (a === '--langs' || a === '--looks') o[a.slice(2)] = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--out') o.out = path.resolve(String(argv[++i] || ''));
    else if (a === '--part') o.part = String(argv[++i] || '').split('/').map(Number);
    else if (ids.includes(a)) o.tiles.push(a);
    else throw new Error(`not a widget or an option: ${a}`);
  }
  const [n, of] = o.part;
  if (!(n >= 1 && of >= n)) throw new Error('--part wants n/of, like 1/3');
  if (!o.langs.length || o.looks.some((l) => !LOOKS.includes(l)) || !o.looks.length) throw new Error(`--looks takes some of ${LOOKS.join(',')}`);
  o.tiles = (o.tiles.length ? o.tiles : ids).filter((_, i) => i % of === n - 1);
  return o;
}

export async function openTile(browser, base, id, { lang, look, phone }) {
  const ctx = await browser.newContext({ viewport: phone ? PHONE : edgeAt(1), deviceScaleFactor: 2, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'Europe/Rome' });
  const fixture = fixtureFor(id);
  const origin = new URL(base).origin;
  const more = moreDataFor(id, Date.now(), origin);
  await ctx.route('**/*', (r) => answerRequest(r, origin, { ...fixture, ...more }));
  await ctx.addInitScript({ content: initScript({ layout: soloLayout(id, fixture, [8, 8]) }) });
  if (fixture) await ctx.addInitScript({ content: fixtureScript(fixture) });
  if (more) await ctx.addInitScript({ content: fixtureScript(more) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(`${base}demo/`, { waitUntil: 'load' });
  await page.addStyleTag({ content: HIDE });
  await page.waitForTimeout(SETTLE_MS);
  await page.evaluate(([l, s]) => { if (l !== 'en') window.setLang(l); if (hubSettings.styleMode !== s) setStyleMode(s); }, [lang, look]);
  if (fixture?.stage) await page.evaluate(fixture.stage);
  return { ctx, page, errors };
}

// One page per widget, language and look: it is resized for each scale, never loaded again.
async function checkTile(browser, base, id, setup, o) {
  const { ctx, page, errors } = await openTile(browser, base, id, setup);
  const out = [];
  const look = async (size, cells, rows, scale) => {
    await page.evaluate(placeTile, { id, cells, rows, wait: DRAW_MS });
    await page.mouse.move(1, 1);
    const read = await page.evaluate(readBox, { tile: id });
    read.found.push(...await page.evaluate(readLists, { tile: id }));
    const where = [size, scale && `${scale * 100}%`, setup.lang !== 'en' && setup.lang, setup.look !== 'liquid' && setup.look].filter(Boolean).join(' ');
    out.push({ id, where, ...read });
    if (!o.shots || (o.shots !== 'all' && !read.found.length)) return;
    await page.locator(`.grid-stack-item[gs-id="${id}"]`).first().screenshot({ path: path.join(o.out, `${id}-${where.replace(/%/g, '').replace(/ +/g, '-')}.png`) }).catch(() => {});
  };
  try {
    if (setup.phone) await look('phone', [24, 8], 8, 0);
    else for (const scale of SCALES) {
      await page.setViewportSize(edgeAt(scale));
      for (const [size, cells] of Object.entries(SIZES)) await look(size, cells, ROWS, scale);
    }
    if (errors.length) out.push({ id, where: 'page', found: [`error "${errors[0]}"`] });
  } finally {
    await ctx.close();
  }
  return out;
}

async function run(o) {
  const browser = await launchBrowser(); // first: when it is missing, no open server keeps this process alive
  const site = await startSite(0);
  const jobs = o.tiles.flatMap((id) => o.langs.flatMap((lang) => o.looks.flatMap((look) => [false, true].map((phone) => ({ id, setup: { lang, look, phone } })))));
  try {
    return await inTurns(jobs, JOBS, ({ id, setup }) => checkTile(browser, `http://127.0.0.1:${site.port}/`, id, setup, o));
  } finally {
    await browser.close();
    await site.stop();
  }
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  mkdirSync(o.out, { recursive: true });
  tell(await run(o), { out: o.out, name: [o.part.join('of'), ...o.langs, ...o.looks].join('-'), what: `${o.tiles.length} widgets` });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
