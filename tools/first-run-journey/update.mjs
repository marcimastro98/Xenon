#!/usr/bin/env node
// An update, for real: a side copy runs an older version's engine (default v5.2.0) and a headless
// page answers that version's first run; then the copy's files become this checkout's and it
// starts again on the same data, with the same page storage, as an installed app that updated.
// It writes down everything that shows by itself (update-rules.mjs WATCHED), checks that nothing
// the person chose moved, and that Settings has the Starter layouts row.
//
//   node tools/first-run-journey/update.mjs <new folder> <port> [--from v5.2.0] [--mode dashboard|widgets] [--out <dir>]
//
// Never the installed app: built and run by tools/restructure/side-copy.mjs, the hub is the
// stand-in of hub.mjs, and writes that act on the PC are refused. The old install is moved 20 days
// back (a first day holds the Store news for the next one). The Store news comes from the
// real public catalog (xenon-app.com/community/catalog.json): what it shows is what a person
// who updates today would see. Pictures land in --out (default <folder>/shots).
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, mustBeSideCopy, run } from '../restructure/side-copy.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { makeCert, startHub } from './hub.mjs';
import { DISPLAYS, closeRoom, standInForShell } from './journey.mjs';
import { HUB_FILE, pointAtHub } from './rules.mjs';
import { WATCHED, mayWrite, stateOf, updateProblems } from './update-rules.mjs';

const COPY_MINUTES = 8;
const MOVE_TRIES = 20;
const WATCH_MS = 45000;          // the Store news is first looked for 20 s after the page opens
const RELOAD_WATCH_MS = 25000;
const INSTALLED_DAYS_AGO = 20;   // someone who updates installed before today: the first day holds the news back
const CLOSED_WATCH_MS = 30000;   // after the room is closed, what was waiting behind it
const MODES = ['dashboard', 'widgets'];   // what 5.2's first question offers on these screens
const VALUED = ['--from', '--mode', '--out'];

/** @param {string[]} argv @returns {{ folder: string, port: string, from: string, mode: string, out: string }} */
export function readUpdateArgs(argv) {
  const flag = (name, fallback) => { const at = argv.indexOf(name); return at < 0 ? fallback : argv[at + 1]; };
  const [folder, port] = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes(argv[i - 1]));
  if (!folder || !port) throw new Error('usage: update.mjs <new folder> <port> [--from v5.2.0] [--mode dashboard|widgets] [--out dir]');
  const asked = { folder, port, from: flag('--from', 'v5.2.0'), mode: flag('--mode', 'dashboard') };
  if (!MODES.includes(asked.mode)) throw new Error(`"${asked.mode}" is not one of ${MODES.join(', ')}`);
  if (!/^[\w.\-/]{1,60}$/.test(asked.from)) throw new Error(`"${asked.from}" is not a version`);
  return { ...asked, out: flag('--out', path.join(folder, 'shots')) };
}

async function withCopy(asked, hub, body) {
  const hubFile = path.join(path.resolve(asked.folder), HUB_FILE);
  writeFileSync(hubFile, pointAtHub(readFileSync(hubFile, 'utf8'), hub.port));
  const copy = run(asked.folder, asked.port, COPY_MINUTES);
  try {
    await mustBeSideCopy(Number(asked.port));
    return await body();
  } finally {
    writeFileSync(path.join(path.resolve(asked.folder), 'stop'), '');
    await copy;
  }
}

// The older version's own first run: where, what for (asked since 5.3), then the key "later".
async function oldFirstRun(page, mode) {
  await page.waitForSelector('.ua-card[data-mode]', { timeout: 60000 });
  await page.click(`.ua-card[data-mode="${mode}"]`);
  await page.click('.ua-go');
  await page.waitForSelector('.ua-card[data-preset], .uak-later', { timeout: 15000 });
  if (await page.$('.ua-card[data-preset]')) await page.click('.ua-go');
  await page.waitForSelector('.uak-later', { timeout: 15000 });
  await page.click('.uak-later');
  await page.waitForFunction(() => !document.querySelector('.sp-overlay'), null, { timeout: 30000 });
  await page.waitForTimeout(5000);
}

function onScreen(watched) {
  const visible = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const out = Object.keys(watched).filter((k) => [...document.querySelectorAll(watched[k])].some(visible));
  const named = Object.values(watched).join(',');
  for (const d of document.querySelectorAll('[role="dialog"], [aria-modal="true"]')) {
    if (visible(d) && !d.closest(named)) out.push('a dialog .' + String(d.className).trim().split(/\s+/).join('.'));
  }
  return out;
}

// Each thing that shows by itself is counted when it comes, and pictured the first time.
async function watch(page, ms, seen, shot) {
  const up = new Set();
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const now = await page.evaluate(onScreen, WATCHED);
    for (const name of now) {
      if (up.has(name)) continue;
      seen.shown[name] = (seen.shown[name] || 0) + 1;
      if (seen.shown[name] === 1) await shot('seen ' + name);
    }
    up.clear();
    for (const name of now) up.add(name);
    await page.waitForTimeout(1000);
  }
}

async function settingsRow(page, shot) {
  await page.evaluate(() => window.openSettings?.('general'));
  // The row reads the layouts' names before it is drawn (js/starter-presets/settings-row.js).
  const there = await page.waitForFunction(() => {
    const row = document.getElementById('settings-starter-layouts-row');
    row?.scrollIntoView({ block: 'center' });
    return !!row && row.querySelectorAll('[data-starter]').length === 5;
  }, null, { timeout: 10000 }).then(() => true, () => false);
  await shot('settings');
  await page.evaluate(() => window.closeSettings?.());
  return there;
}

// A folder the stopped engine (or the indexer) still holds for a moment is moved when it lets go.
async function move(from, to) {
  for (let tries = 1; ; tries++) {
    try { renameSync(from, to); return; } catch (e) {
      if (e.code !== 'EPERM' && e.code !== 'EBUSY') throw e;
      if (tries >= MOVE_TRIES) throw new Error(`${from} is still held after ${MOVE_TRIES} s: ${e.message}`);
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

// The copy's own settings, while it is stopped: the day of its first run moved back.
export function installedEarlier(file, days, now = Date.now()) {
  const settings = JSON.parse(readFileSync(file, 'utf8'));
  settings.firstRunDay = new Date(now - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
  writeFileSync(file, JSON.stringify(settings, null, 2));
  return settings.firstRunDay;
}

async function journeyUpdate(asked, hub) {
  const folder = path.resolve(asked.folder);
  const base = `http://127.0.0.1:${asked.port}`;
  const seen = { shown: {}, errors: [], oldErrors: [], posts: [], refused: [] };
  const browser = await launchBrowser();
  // One context for both versions: an app that updates keeps its page storage.
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'en-US' });
  let n = 0;
  try {
    await context.route('**/*', (route) => {
      const req = route.request();
      const ask = { method: req.method(), url: req.url(), body: req.postData() || '' };
      if (mayWrite(ask, base)) {
        if (ask.method !== 'GET') seen.posts.push(new URL(ask.url).pathname + ' ' + ask.body.slice(0, 120));
        return route.continue();
      }
      seen.refused.push(ask.method + ' ' + new URL(ask.url).pathname);
      return route.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false}' });
    });
    await context.addInitScript(standInForShell, DISPLAYS);
    const page = await context.newPage();
    let errors = seen.oldErrors;
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    const shot = (name) => page.screenshot({ path: path.join(asked.out, `${String(++n).padStart(2, '0')}-${name.replace(/[^\w]+/g, '-')}.png`) });
    const api = (p) => page.evaluate((u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null), p);
    const read = async () => stateOf((await api('/settings'))?.settings, (await api('/api/bit'))?.bit);

    await withCopy(asked, hub, async () => {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await oldFirstRun(page, asked.mode);
      await shot('on ' + asked.from);
      seen.before = await read();
    });
    // The update: the engine's files change, its data stay.
    const kept = path.join(folder, 'data-kept');
    rmSync(kept, { recursive: true, force: true });
    await move(path.join(folder, 'server', 'data'), kept);
    console.log(await build(asked.folder, asked.port));
    rmSync(path.join(folder, 'server', 'data'), { recursive: true, force: true });
    await move(kept, path.join(folder, 'server', 'data'));
    installedEarlier(path.join(folder, 'server', 'data', 'settings.json'), INSTALLED_DAYS_AGO);
    seen.postsAtUpdate = seen.posts.length;
    errors = seen.errors;
    await withCopy(asked, hub, async () => {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await watch(page, WATCH_MS, seen, shot);
      await shot('after the update');
      seen.after = await read();
      seen.roomClosed = await closeRoom(page);
      if (seen.roomClosed) await watch(page, CLOSED_WATCH_MS, seen, shot);
      // The row adds a dashboard page: "widgets only" has none to add it to.
      seen.starterRow = asked.mode === 'dashboard' ? await settingsRow(page, shot) : null;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await watch(page, RELOAD_WATCH_MS, seen, shot);
      await shot('after a reload');
      seen.reload = await read();
    });
  } catch (e) {
    seen.failed = String(e.message).slice(0, 400);
    await context.pages()[0]?.screenshot({ path: path.join(asked.out, 'stopped.png') }).catch(() => {});   // where it stopped
  } finally {
    await context.close();
    await browser.close();
  }
  return seen;
}

async function main() {
  const asked = readUpdateArgs(process.argv.slice(2));
  console.log(await build(asked.folder, asked.port, asked.from));
  const cert = makeCert(path.resolve(asked.folder));
  const hub = await startHub(cert);
  process.env.NODE_EXTRA_CA_CERTS = cert.cert;   // the copy's engine trusts the stand-in, nothing else changes
  mkdirSync(asked.out, { recursive: true });
  let seen;
  try { seen = await journeyUpdate(asked, hub); } finally { await hub.stop(); }
  const wrong = updateProblems(seen);
  console.log(JSON.stringify({
    before: seen.before, after: seen.after, shown: seen.shown, roomClosed: seen.roomClosed, starterRow: seen.starterRow,
    writesAfterUpdate: seen.posts.slice(seen.postsAtUpdate), refused: [...new Set(seen.refused)], hub: hub.calls,
    oldVersionErrors: seen.oldErrors,
  }, null, 1));
  for (const line of wrong) console.error('WRONG: ' + line);
  console.log(wrong.length ? `${wrong.length} problems, pictures in ${asked.out}` : `the update went as it should, pictures in ${asked.out}`);
  return wrong.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
