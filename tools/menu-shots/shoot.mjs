// Pictures of the Xenon menu's Screens page (server/js/menu/xenon-menu-screens.js) at every size
// and in several languages, with invented data (fixture.mjs): the real menu.html and its
// scripts, served from this checkout next to a few fake answers. No engine runs, nothing is
// read from or written to this PC. Each picture is checked for a page wider than the window.
// Playwright is borrowed as in tools/toast-gallery (../xenon-maker or XENON_PLAYWRIGHT).
// Run: node tools/menu-shots/shoot.mjs [outDir]   (default <temp>/xenon-menu-shots)
//   MENU_LANGS=it,de  MENU_SIZES=phone,edge  narrow the sweep (MENU_LANGS takes any of the app's languages).
//   MENU_FIND=posizione  adds a picture of the search for that text (menu rows and Settings rows).
// The pump card's picture is the real pump page, served by tools/pump-face-shots next to the menu.
//   MENU_AIRFLOW=new  shows the Fans section before the fan check instead of a PC Xenon drives;
//   MENU_AIRFLOW=hub  the same with an iCUE LINK hub Xenon may not use yet;
//   MENU_AIRFLOW=spin the driven PC while its front fan is pointed out (the fans-find picture).

import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';
import { AIRFLOW, DESKS, LOOK, PUMP_COLORS, PUMP_LEDS, PUMP_SCREEN, PUMP_STYLE, menuState } from './fixture.mjs';
import { createPumpFaceHandler } from '../pump-face-shots/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER_DIR = path.join(ROOT, 'server');
const CORE_DIR = path.join(ROOT, 'packages', 'core');
const require = createRequire(import.meta.url);

export const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'window', width: 1080, height: 720 },
  { name: 'browser', width: 1920, height: 1080 },
  { name: 'edge', width: 2560, height: 720 },
];
export const LANGS = ['it', 'en', 'de', 'ru', 'ja'];
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };

// A file under `base`, or null for anything that climbs out of it or reaches the user's
// data folder (server/data: settings, notes, uploads) or a dot folder, never served.
export function inside(base, rel) {
  let clean;
  try { clean = decodeURIComponent(rel); } catch { return null; }
  const file = path.resolve(base, '.' + path.posix.normalize('/' + clean));
  if (!file.startsWith(base + path.sep)) return null;
  const first = path.relative(base, file).split(path.sep)[0].toLowerCase();
  return first === 'data' || first.startsWith('.') ? null : file;
}

/** The menu page and its fake answers; `lang()` is the language the next page asks for. */
export function startMenuServer(lang, desk = DESKS[process.env.MENU_DESK] || DESKS.two, pump = null) {
  const Menu = require(path.join(SERVER_DIR, 'menu', 'xenon-menu.js'));
  const LayerI18n = require(path.join(SERVER_DIR, 'layers', 'layer-strings.js'));
  const json = (res, body) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    try {
      if (pump && (p === '/pump-face' || p.startsWith('/pump') || p === '/sse' || p === '/weather' || p.startsWith('/uploads/')) && await pump.handle(req, res)) return;
      if (p === '/') p2(res, await readFile(path.join(SERVER_DIR, 'index.html')), '.html');
      else if (p === '/menu') p2(res, await readFile(path.join(SERVER_DIR, 'menu.html')), '.html');
      else if (p === '/layer-i18n.js') p2(res, await LayerI18n.scriptFor(LayerI18n.wantedLanguages(lang(), ''), lang()), '.js');
      else if (p === '/settings') json(res, { settings: { ...LOOK, language: lang() } });
      else if (p === '/screen-menu') json(res, { open: true, section: 'screens' });
      else if (p === '/xenon-menu') json(res, { ...Menu.compose(menuState({ monitors: desk.monitors })), altGrKeys: [] });
      else if (p === '/api/remote-access/status') json(res, { devices: desk.phones });
      else if (p === '/airflow') json(res, { ok: true, ...AIRFLOW });
      else {
        const file = p.startsWith('/shared/') ? inside(CORE_DIR, p.slice('/shared'.length)) : inside(SERVER_DIR, p);
        if (!file) { res.writeHead(404); res.end(); return; }
        p2(res, await readFile(file), path.extname(file));
      }
    } catch {
      res.writeHead(404); res.end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function p2(res, body, ext) {
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
}

// What a picture must not show: a page wider than its window, or a control cut by its box.
async function problems(page) {
  return page.evaluate(() => {
    const out = [];
    const doc = document.scrollingElement;
    if (doc.scrollWidth > doc.clientWidth + 1) out.push(`page scrolls sideways (${doc.scrollWidth} > ${doc.clientWidth})`);
    for (const el of document.querySelectorAll('.xm-scrname, .xm-wtab-name, .xm-wtab-value, .xm-sceneopt-name, .xm-scrchip, .xm-scrphone, .xm-air-title, .xm-air-fan')) {
      const r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).textOverflow === 'ellipsis') continue;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push(`cut: ${el.className || el.tagName} "${el.textContent.trim().slice(0, 30)}"`);
    }
    return [...new Set(out)];
  });
}

async function main() {
  const outDir = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'xenon-menu-shots'));
  await mkdir(outDir, { recursive: true });
  const pick = (env, all) => (process.env[env] ? all.filter((x) => process.env[env].split(',').includes(x.name || x)) : all);
  const sizes = pick('MENU_SIZES', SIZES);
  const langs = process.env.MENU_LANGS ? process.env.MENU_LANGS.split(',') : LANGS;
  let lang = 'en';
  const pump = createPumpFaceHandler();
  const server = await startMenuServer(() => lang, undefined, pump);
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(base + '/pump', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ screen: PUMP_SCREEN, setup: 'game' }) });
  await fetch(base + '/pump', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ screen: PUMP_SCREEN, patch: { style: PUMP_STYLE, base: { colors: PUMP_COLORS }, ...(PUMP_LEDS ? { leds: PUMP_LEDS } : {}) } }) });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const report = [];
  try {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      for (const code of langs) {
        lang = code;
        pump.state.lang = code;   // the pump page in the picture speaks the menu's language
        for (const s of sizes) {
          await page.setViewportSize({ width: s.width, height: s.height });
          await page.goto(base + '/menu', { waitUntil: 'load' });
          await page.waitForSelector('.xm-scrmap', { timeout: 8000 });
          await page.waitForTimeout(400);
          const shots = [['main', null], ['edge', () => page.locator('.xm-scrpick').nth(1).click()], ['widgets', () => page.locator('.xm-wtab').nth(1).click()],
            ['pump', async () => { await page.locator('.xm-scrpump').first().click(); await page.waitForSelector('.xm-pumpframe.is-ready', { timeout: 8000 }); await page.waitForTimeout(600); }],
            ['pump-line', () => page.locator('[data-keep="pump-base:head"]').click()],
            // The open line's look: its colours, the pickers of its own four, then the last of its rows.
            ...['colors', 'own', 'text'].map((part) => ['pump-line-' + part, () => page.locator(`[data-row="pump-base-${part}"]`).scrollIntoViewIfNeeded()]),
            ['pump-alerts', () => page.locator('.xm-wtab[data-keep$=":alerts"]').click()],
            // The ring's own tab: whose colours (with MENU_PUMP_LEDS=own its two pickers), how it moves, a line opened.
            ['pump-lights', () => page.locator('.xm-wtab[data-keep$=":leds"]').click()],
            ['pump-lights-move', () => page.locator('[data-row="pump-leds-move"]').scrollIntoViewIfNeeded()],
            // What the effects on show let one tune, and the palettes (MENU_PUMP_LEDS=palette); skipped where absent.
            ...['tune:pump-leds-speed', 'palette:pump-leds-palette'].map((pair) => {
              const [name, row] = pair.split(':');
              return ['pump-lights-' + name, async () => { const r = page.locator(`[data-row="${row}"]`); if (await r.count()) await r.scrollIntoViewIfNeeded(); }];
            }),
            ['pump-lights-line', async () => { await page.locator('[data-keep="pump-ring-base:head"]').click(); await page.locator('[data-row="pump-ring-base"]').scrollIntoViewIfNeeded(); }],
            ['pump-look', () => page.locator('.xm-wtab[data-keep$=":look"]').click()],
            ['fans', async () => { await page.locator('.xm-nav-btn[data-section="airflow"]').first().click(); await page.waitForSelector('.xm-air-tabs', { timeout: 8000 }); }],
            // The top of Fans: what it found, the first steps, how Airflow thinks.
            ['fans-top', () => page.locator('.xm-air-head').evaluate((n) => n.scrollIntoView({ block: 'start' }))],
            ['fans-list', () => page.locator('.xm-air-tabs .xm-wtab').nth(1).click()],
            // The board header that only shows the pump's speed (fixture.mjs), in the middle of the picture.
            ['fans-wire', async () => { const c = page.locator('.xm-air-fan[data-fan="lhm:chip0:4"]'); if (await c.count()) await c.evaluate((n) => n.scrollIntoView({ block: 'center' })); }],
            // A fan's card opened on "Find this fan" (the button, or Stop with MENU_AIRFLOW=spin), then the
            // card of a fan the PC has, where the reason stands in the button's place.
            ...[['fans-find', 'lhm:chip0:0'], ['fans-find-no', 'lhm:gpu0:0']].map(([name, id]) => [name, async () => {
              const top = page.locator(`.xm-air-fan[data-fan="${id}"] .xm-air-fantop`);
              if (!(await top.count())) return;
              await top.click();
              await page.locator(`[data-row="airflow-identify-${id}"]`).evaluate((n) => n.scrollIntoView({ block: 'center' }));
            }]),
            // The headers with nothing plugged in, opened (when the fixture has any).
            ['fans-empty', async () => { const s = page.locator('.xm-air-emptyfans summary'); if (await s.count()) { await s.click(); await s.evaluate((n) => n.scrollIntoView({ block: 'start' })); } }],
            ...['fans-health', 'fans-options'].map((name, i) => [name, () => page.locator('.xm-air-tabs .xm-wtab').nth(i + 2).click()])];
          if (process.env.MENU_FIND) shots.push(['find', async () => { await page.locator('.xm-find').fill(process.env.MENU_FIND); await page.waitForTimeout(600); }]);
          for (const [name, step] of shots) {
            if (step) { await step(); await page.waitForTimeout(250); }
            const file = `${code}-${s.name}-${name}.png`;
            await page.screenshot({ path: path.join(outDir, file) });
            const found = await problems(page);
            if (found.length) report.push(`${file}: ${found.join('; ')}`);
          }
        }
      }
      if (errors.length) report.push('page errors: ' + [...new Set(errors)].join(' | '));
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
    pump.close();
  }
  console.log(`pictures in ${outDir}`);
  console.log(report.length ? report.join('\n') : 'no sideways scroll, nothing cut, no page errors');
  if (report.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
