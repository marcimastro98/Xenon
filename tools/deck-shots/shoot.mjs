#!/usr/bin/env node
// Pictures of the Deck with invented data, at the sizes and in the states we want to look at.
//
//   node tools/build-demo.mjs          (after every change to the app)
//   node tools/deck-shots/shoot.mjs [deck ...] [--at wide,tile,phone,edge,tall] [--edit] [--open new|key|style|grid|profiles|ready|ready:0] [--lang it] [--webp] [--look capStyle=neon,plate=none] [--out dir]
//
// --webp also writes the picture the site shows: `game --at wide --webp` is docs/images/home/w-deck-wide.webp.
// XENON_PLAYWRIGHT names a playwright package when this folder has none (tools/toast-gallery/shoot.mjs).

import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initScript } from '../site-shots/scenes.mjs';
import { startSite } from '../site-shots/serve.mjs';
import { answerRequest, soloLayout, toWebp } from '../site-shots/widgets.mjs';
import { fixtureScript } from '../tile-previews/fixtures.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { DECKS, deckData } from './decks.mjs';

const SETTLE_MS = 3500;
const CLICK_MS = 5000;
// view: the window; cells: the Deck in the 24 x 8 grid
const WEBP_WIDTH = 1400;
const PLACES = {
  wide: { view: [1600, 900], cells: [20, 7] },
  tile: { view: [1600, 900], cells: [9, 7] },
  small: { view: [1600, 900], cells: [6, 4] },
  tall: { view: [1600, 900], cells: [5, 8] },
  edge: { view: [2560, 720], cells: [12, 8] },
  phone: { view: [390, 844], cells: [24, 8], mobile: true },
};

export function parseArgs(argv) {
  const o = { decks: [], at: ['wide'], edit: false, open: '', lang: 'en', look: {}, out: path.join(os.tmpdir(), 'xenon-deck-shots') };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--edit') o.edit = true;
    else if (a === '--webp') o.webp = true;
    else if (a === '--open') { o.open = argv[++i]; o.edit = !/^(ready|profiles)/.test(o.open); }
    else if (a === '--at') o.at = argv[++i].split(',');
    else if (a === '--lang') o.lang = argv[++i];
    else if (a === '--out') o.out = path.resolve(argv[++i]);
    else if (a === '--look') o.look = Object.fromEntries(argv[++i].split(',').map((pair) => pair.split('=')));
    else if (DECKS[a]) o.decks.push(a);
    else throw new Error(`not a deck or an option: ${a} (decks: ${Object.keys(DECKS).join(', ')})`);
  }
  const wrong = o.at.find((place) => !PLACES[place]);
  if (wrong) throw new Error(`--at takes ${Object.keys(PLACES).join(',')}, not ${wrong}`);
  if (!o.decks.length) o.decks = Object.keys(DECKS);
  return o;
}

async function shoot(browser, base, name, place, o) {
  const { view: [width, height], cells, mobile } = PLACES[place];
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile || o.webp ? 2 : 1, isMobile: !!mobile, hasTouch: !!mobile, locale: 'en-US', timezoneId: 'Europe/Rome' });
  try {
    const data = deckData(name);
    Object.assign(data.answers['/deck-config'].configs.deck, o.look);
    const origin = new URL(base).origin;
    await ctx.route('**/*', (r) => answerRequest(r, origin, data));
    await ctx.addInitScript({ content: initScript({ layout: soloLayout('deck', null, cells), settings: { language: o.lang } }) });
    await ctx.addInitScript({ content: fixtureScript(data) });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push((e.stack || e.message).slice(0, 400)));
    page.on('console', (m) => { if (/\[deck\]/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(base + 'demo/', { waitUntil: 'load' });
    await page.addStyleTag({ content: '.demo-na,.xtoast-stack,#demo-badge,#demo-convert{display:none!important}' });
    await page.waitForTimeout(SETTLE_MS);
    const tile = page.locator('[data-dashboard-widget="deck"].dashboard-widget').first();
    if (o.edit) { await tile.locator('.deck-edit').click({ timeout: CLICK_MS }); await page.waitForTimeout(700); }
    const file = path.join(o.out, `${name}-${place}${o.open ? '-' + o.open.replace(':', '') : o.edit ? '-edit' : ''}.png`);
    if (o.open) {
      // A window opened from the Deck being edited: a new key, the first key, or the look.
      await tile.locator({ ready: '.deck-ready-invite', profiles: '.deck-crumb-btn', new: '.deck-key.is-empty', key: '.deck-key:not(.is-empty)', style: '.deck-customize', grid: '.deck-tool.is-grid' }[o.open.split(':')[0]]).first().click({ force: true, timeout: CLICK_MS });   // a key being edited sways, so it is never still
      await page.waitForTimeout(900);
      // ready:2 = the third ready-made Deck, taken; the picture is then the Deck itself.
      const pick = o.open.split(':')[1];
      if (pick) { await page.locator('.deck-ready-card').nth(Number(pick)).click({ timeout: CLICK_MS }); await page.waitForTimeout(1500); }
      await (pick ? tile : page).screenshot({ path: file });
      return { file, errors };
    }
    const png = await tile.screenshot({ path: file });
    if (o.webp) writeFileSync(file.replace(/png$/, 'webp'), await toWebp(page, png, WEBP_WIDTH));
    return { file, errors };
  } finally {
    await ctx.close();
  }
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  mkdirSync(o.out, { recursive: true });
  const site = await startSite(0);
  const base = `http://127.0.0.1:${site.port}/`;
  const browser = await launchBrowser();
  let failed = false;
  try {
    const jobs = o.decks.flatMap((name) => o.at.map((place) => shoot(browser, base, name, place, o).catch((e) => ({ file: `${name} ${place}`, errors: [e.message] }))));
    for (const { file, errors } of await Promise.all(jobs)) {
      failed ||= errors.length > 0;
      console.log(file, errors.length ? '\n  ' + [...new Set(errors)].slice(0, 4).join('\n  ') : 'ok');
    }
  } finally {
    await browser.close();
    await site.stop();
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
