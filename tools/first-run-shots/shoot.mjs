// The pictures of the first question (server/js/first-run/usage-ask-picture.js): what a new install
// looks like at each shape of screen, an ordinary desktop, the first widgets, and each starter
// layout of the second question (server/js/usage-ask/preset-step.js).
// Shot on the site's own demo, so everything in them is invented, nothing from this PC.
// server/test/first-run-pictures.test.mjs fails when one is missing or too heavy.
// Run: node tools/first-run-shots/shoot.mjs [--out dir] [--presets | --desks]   (default server/assets/first-run;
//      --presets shoots the starter layouts alone, --desks the three desktops alone, and each
//      leaves the other pictures as they are; --presets --only <id> one starter layout's pictures)
// Needs docs/demo: node tools/build-demo.mjs

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WALL, backdropHtml, macBackdropHtml } from '../site-shots/desktop-scene.mjs';
import { VIEWPORT, shot } from '../site-shots/desktop.mjs';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { withScene } from '../site-shots/shoot.mjs';
import { deckOf } from '../deck-shots/decks.mjs';
import { moreDataFor } from '../site-shots/widgets.mjs';
import { dataUri, landscape } from '../tile-previews/art.mjs';
import { fixtureFor, fixtureScript } from '../tile-previews/fixtures.mjs';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const starter = require('../../packages/core/src/starter-presets.js');
const readyDecks = require('../../packages/core/src/ready-decks.js');
const { lay } = require('../../server/js/deck/key-size.js');
const { DEFAULT_DASHBOARD_LAYOUT } = require('../../server/grid/layout-defaults.js');
const { normalizeDashboardLayout } = require('../../server/grid/layout-normalize.js');
const SHOT_CSS = '#demo-badge,#demo-convert,.demo-na,.xtoast-stack{display:none!important}';
const FIXTURES = ['weather', 'calendar'];
const QUALITY = 0.82;

// [file, the screen it is shot on, the width it is kept at]. The default layout, as on a
// new install: the app arranges it for each shape by itself.
export const DASHBOARDS = [
  ['dash-wide', { width: 1920, height: 1080, scale: 1 }, 1280],
  ['dash-edge', { width: 2560, height: 720, scale: 1 }, 1600],
  ['dash-tall', { width: 1080, height: 1920, scale: 1 }, 540],
  ['dash-phone', { width: 390, height: 844, scale: 2, mobile: true }, 300],
];
// The starter layouts as a PC that has everything gets them, on a wide screen, an Edge and a screen stood upright.
// Essentials is the default layout: the pictures above are its own. Kept smaller than those:
// there are dozens, and they only have to tell one layout from another. The last is PC
// monitoring on a PC with no fans to read.
export const PRESET_PICTURES = [...starter.IDS.filter((id) => id !== 'essentials'), 'monitoring-weather', 'gaming-media'];
// The last field is how many large keys the Deck's tile holds at that shape (measured in the app,
// js/starter-presets/starter-page.js deckRoom): the picture's Deck fills it as a new one would.
export const PRESET_SHAPES = [
  ['wide', { width: 1920, height: 1080, scale: 1 }, 960, { cols: 4, rows: 3 }],
  ['edge', { width: 2560, height: 720, scale: 1 }, 1280, { cols: 6, rows: 2 }],
  ['tall', { width: 1080, height: 1920, scale: 1 }, 320, { cols: 8, rows: 2 }],   // drawn small: an upright screen is the narrow one of the picture
];
// The desktop widgets only a starter layout places, shot like the three of the default, three to a page.
const SIDE_BY_SIDE = [0, 0.335, 0.67].map((x) => ({ x, y: 0.1, w: 0.33, h: 0.5 }));
export const PRESET_WIDGETS = ['tasks', 'calendar', 'timer', 'discord', 'fans', 'lyrics', 'news', 'stocks', 'football']
  .map((name, i) => [name, SIDE_BY_SIDE[i % SIDE_BY_SIDE.length]]);
const EVERYTHING = { can: { fanControl: true, frameStats: true }, found: ['discord', 'watts', 'code'] };
const FACTS = { 'monitoring-weather': { can: {}, found: [] }, 'gaming-media': { can: { frameStats: true }, found: [] } };
export const DESK = ['desk', 1280];
// The same desktop as a Mac shows it (menu bar, Dock): the first question shows it on macOS.
export const DESK_MAC = ['desk-mac', 1280];
// A screen too narrow or too flat for a window keeps the wallpaper alone, without its sun: it
// crops well at any shape and leaves the eye on the screens that hold something.
export const DESK_PLAIN = ['desk-plain', 1280];

// The first widgets (js/first-run/usage-ask-plan.js STARTERS), side by side on one layer page, at
// about the shape they take on a desktop.
export const WIDGET_WIDTH = 360;
export const WIDGETS = [
  ['weather', { x: 0, y: 0.1, w: 0.33, h: 0.5 }],
  ['media', { x: 0.335, y: 0.1, w: 0.33, h: 0.5 }],
  ['system', { x: 0.67, y: 0.1, w: 0.33, h: 0.5 }],
];

// A PNG turned into a WebP by the browser, cut to `rect` (fractions of the picture) if
// there is one: no image library needed, and a transparent page stays transparent.
export async function toWebp(browser, png, width, rect = { x: 0, y: 0, w: 1, h: 1 }) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    const url = await page.evaluate(async ({ b64, width: w, rect: r, quality }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const sx = img.naturalWidth * r.x;
      const sy = img.naturalHeight * r.y;
      const sw = img.naturalWidth * r.w;
      const sh = img.naturalHeight * r.h;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = Math.round(sh * w / sw);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', quality);
    }, { b64: png.toString('base64'), width, rect, quality: QUALITY });
    return Buffer.from(url.split(',')[1], 'base64');
  } finally {
    await ctx.close();
  }
}

// The scene of a starter layout: its page on the default layout, and the invented data of its
// tiles. A tile whose own picture is shot out of the grid (`crop`) keeps the demo's data: its
// fixture would lift it off the page.
function presetScene(name, room) {
  const resolved = starter.resolve(name.split('-')[0], FACTS[name] || EVERYTHING);
  if (resolved.picture !== name) throw new Error(`${name}: these facts give the picture ${resolved.picture}`);
  const layout = normalizeDashboardLayout(structuredClone(DEFAULT_DASHBOARD_LAYOUT));
  starter.firstPage(layout, resolved.page);
  // A layout with a Deck shows the keys it starts with (English titles), not the demo's own.
  const spec = resolved.deck ? readyDecks.fill(resolved.deck, { room, lay }) : null;
  const deck = spec && deckOf(spec.profile, spec.cols, spec.rows, lay(spec.keys, spec.cols, spec.rows)[0], spec.look);
  // (The Deck's own extra data would lay the demo's keys over them.)
  const fed = resolved.tiles.filter((tile) => !fixtureFor(tile)?.crop && !(deck && tile === 'deck'));
  return { layout, deck, fixtures: [...FIXTURES, ...fed] };
}

async function shootDashboard(browser, base, viewport, scene = { fixtures: FIXTURES }) {
  return withScene(browser, base, { viewport, ...scene }, async (page, errors) => {
    if (errors.length) throw new Error(`the demo broke: ${errors[0]}`);
    await page.addStyleTag({ content: SHOT_CSS });
    await page.waitForTimeout(300);
    return page.screenshot();
  });
}

const plainWall = () => `<!doctype html><style>html,body{margin:0;height:100%}img{display:block;width:100%;height:100%}</style><img alt="" src="${dataUri(landscape({ ...WALL, sun: 'none' }))}">`;

async function shootDesk(browser, html) {
  const ctx = await browser.newContext({ viewport: { width: VIEWPORT.width, height: VIEWPORT.height }, deviceScaleFactor: 2 });
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    return await page.screenshot();
  } finally {
    await ctx.close();
  }
}

async function shootWidgets(browser, base, dir, plan = WIDGETS) {
  const file = path.join(dir, 'layer.png');
  const data = plan.map(([name]) => moreDataFor(name)).filter(Boolean).map(fixtureScript).join(';');
  const errors = await shot(browser, base, 'layer', file, plan, data);
  if (errors.length) throw new Error(`the layer page broke: ${errors[0]}`);
  return readFileSync(file);
}

async function shootDesks(browser, save) {
  await save(DESK[0], await toWebp(browser, await shootDesk(browser, backdropHtml()), DESK[1]));
  await save(DESK_MAC[0], await toWebp(browser, await shootDesk(browser, macBackdropHtml()), DESK_MAC[1]));
  await save(DESK_PLAIN[0], await toWebp(browser, await shootDesk(browser, plainWall()), DESK_PLAIN[1]));
}

async function shootBasics(browser, base, tmp, save) {
  for (const [name, viewport, width] of DASHBOARDS) await save(name, await toWebp(browser, await shootDashboard(browser, base, viewport), width));
  await shootDesks(browser, save);
  const layer = await shootWidgets(browser, base, tmp);
  for (const [name, rect] of WIDGETS) await save(`widget-${name}`, await toWebp(browser, layer, WIDGET_WIDTH, rect));
}

async function shootPresets(browser, base, tmp, save, only) {
  for (let at = 0; !only && at < PRESET_WIDGETS.length; at += SIDE_BY_SIDE.length) {
    const plan = PRESET_WIDGETS.slice(at, at + SIDE_BY_SIDE.length);
    const layer = await shootWidgets(browser, base, tmp, plan);
    for (const [name, rect] of plan) await save(`widget-${name}`, await toWebp(browser, layer, WIDGET_WIDTH, rect));
  }
  for (const id of PRESET_PICTURES.filter((p) => !only || p === only)) {
    for (const [shape, viewport, width, room] of PRESET_SHAPES) {
      await save(`preset-${id}-${shape}`, await toWebp(browser, await shootDashboard(browser, base, viewport, presetScene(id, room)), width));
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--out');
  const out = path.resolve(at >= 0 ? args[at + 1] : path.join(ROOT, 'server', 'assets', 'first-run'));
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
  if (only && !PRESET_PICTURES.includes(only)) throw new Error(`--only takes one of ${PRESET_PICTURES.join(', ')}`);
  const save = async (name, data) => { await writeFile(path.join(out, `${name}.webp`), data); console.log(name, data.length); };
  if (args.includes('--desks')) {   // drawn here, no demo needed
    await mkdir(out, { recursive: true });
    const browser = await loadPlaywright().chromium.launch();
    try { await shootDesks(browser, save); } finally { await browser.close(); }
    return;
  }
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  await mkdir(out, { recursive: true });
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'xenon-first-run-'));
  const site = await startSite(0);
  const browser = await loadPlaywright().chromium.launch();
  try {
    const base = `http://127.0.0.1:${site.port}/`;
    if (!args.includes('--presets') && !only) await shootBasics(browser, base, tmp, save);
    await shootPresets(browser, base, tmp, save, only);
  } finally {
    await browser.close();
    await site.stop();
    await rm(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
