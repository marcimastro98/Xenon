// A new install's first run in a headless page, on a side copy of the engine: where, what for, the key to
// learn or the phone to bring in (phone.mjs), then Bit's birth on its stage (birth.mjs: the question melts
// into it, a tap on its computer, its name, the other screens; on the phone when one came in), a widget of
// one's own (make.mjs), the dashboard,
// Bit's guide to the first widget (first-widget.mjs) and a reload. The shell is stood in for (two invented
// screens); every write but the first run's own is refused (rules.mjs).
import path from 'node:path';

import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { handoff, meet, watchHandoff } from './birth.mjs';
import { followGuide } from './first-widget.mjs';
import { finishGear, gearInChat, turnOn } from './gear.mjs';
import { later } from './later.mjs';
import { followMake } from './make.mjs';
import { bringPhone } from './phone.mjs';
import { mayPass } from './rules.mjs';
import { readTiles } from './tiles.mjs';

export const DISPLAYS = [
  { id: 'M1', name: 'DELL U2723QE', primary: true, width: 2560, height: 1440, x: 0, y: 0 },
  { id: 'M2', name: 'XENEON EDGE', edge: true, width: 2560, height: 720, x: 0, y: 1440 },
];
// The screens the stand-in shell names, and the window the page gets: `edge` a monitor with an Edge
// under it, `one` a laptop alone (a 14" MacBook's 1512x982 points), where no question may offer a
// second screen.
export const SCREEN_SETS = {
  edge: { displays: DISPLAYS, viewport: { width: 1920, height: 1080 } },
  one: { displays: [{ id: 'M1', name: 'Built-in Retina Display', primary: true, width: 1512, height: 982, x: 0, y: 0 }], viewport: { width: 1512, height: 982 } },
};
const ROOM_WAIT_MS = 9000;   // long enough for a room to open by itself, if one would
const NEXT_STEP_MS = 1200;
const TILES_WAIT_MS = 4000;  // the layout's Deck gets its keys
const BIRTH_WAIT_MS = 6000;  // the stage comes in the same change that closes the question

// What a person does with Bit's room when it opens by itself: closes it with its cross.
export async function closeRoom(page) {
  const cross = page.locator('.bitc-overlay .broom-icon[aria-label]').last();
  if (!(await cross.count())) return false;
  await cross.click();
  await page.waitForTimeout(800);
  return true;
}

// The app's own bridge (js/native-bridge.js) reads the screens from the caps the shell injects, and
// signals the shell by going to a xenon-*: address: here each signal is kept in a list and goes nowhere.
export function standInForShell(displays) {
  window.__XENON_NATIVE__ = true;
  window.__XENON_NATIVE_CAPS__ = { layers: true, menu: true, bitDesk: true, displayPicker: true, displays, display: { mode: 'auto' } };
  window.__journeySignals = [];
  window.__xenonSignal = (url) => {
    window.__journeySignals.push(String(url).slice(0, 120));
    return 'javascript:void 0';
  };
}

/** @typedef {{ stages: any[], after: any, reload: any, tiles?: any[], later?: any, handoff?: any, talk?: any, make?: any, guide?: any, door?: any, rows?: string[], posts: string[], refused: string[], errors: string[], failed?: string, stoppedOn?: string[] }} Seen */

// Where it stopped: a picture, and the words of what covered the page then.
async function stoppedOn(page, outDir) {
  if (!page) return [];
  await page.screenshot({ path: path.join(outDir, 'x-stopped.png') }).catch(() => {});
  const cover = '.sp-overlay, .ua-overlay, .bbirth, .bitc-overlay, .xtoast';
  return page.evaluate((sel) => [...document.querySelectorAll(sel)].map((n) => n.className.split(' ')[0] + ': ' + (n.textContent || '').trim().slice(0, 240)), cover).catch(() => []);
}

/**
 * `desk` is what the person answers on Bit's stage (birth.mjs); with `hubDown` its computer cannot boot.
 * `phone` is how the phone's step ends (phone.mjs PHONE_ENDS). `gear`: the hardware is invented (gear.mjs).
 * `browser`: no shell, as at the address in a browser, whose first question is its own (js/paired/surface-picker.js).
 * @returns {Promise<Seen>}
 */
export async function journey({ base, preset, mode, outDir, laterPreset = '', hubDown = false, desk = 'yes', screens = 'edge', phone = 'keep', make = 'neon', gear = '', browser: alone = false }) {
  const set = SCREEN_SETS[screens];
  if (!set) throw new Error(`screens is one of ${Object.keys(SCREEN_SETS).join(', ')}`);
  /** @type {Seen} */
  const seen = { stages: [], after: null, reload: null, posts: [], refused: [], errors: [] };
  const browser = await launchBrowser();
  /** @type {import('playwright').Page | null} */
  let page = null;
  // A page of its own that may only write to `at`, and only what a first run writes.
  const open = async (options, at, ...scripts) => {
    const context = await browser.newContext(options);
    await context.route('**/*', (route) => {
      const req = route.request();
      const ask = { method: req.method(), url: req.url(), body: req.postData() || '' };
      if (mayPass(ask, at, !!gear)) {
        if (ask.method !== 'GET') seen.posts.push(new URL(ask.url).pathname + ' ' + ask.body.slice(0, 160));
        return route.continue();
      }
      seen.refused.push(ask.method + ' ' + new URL(ask.url).pathname);
      return route.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false}' });
    });
    for (const [script, arg] of scripts) await context.addInitScript(script, arg);
    const made = await context.newPage();
    made.on('pageerror', (e) => seen.errors.push(String(e.message).slice(0, 200)));
    return made;
  };
  try {
    // With one screen the phone is a row of the question; with more it is a link under it.
    page = await open({ viewport: set.viewport, locale: 'en-US' }, base, ...(alone ? [] : [[standInForShell, mode === 'phone' ? set.displays.slice(0, 1) : set.displays]]), [watchHandoff]);
    const api = (p) => page.evaluate((u) => fetch(u, { cache: 'no-store' }).then((r) => r.json()).catch(() => null), p);
    const shot = (name, on = page) => on.screenshot({ path: path.join(outDir, name + '.png') });
    // `want`: what should cover the dashboard at this point: 'birth' (its stage), 'room', or nothing.
    const stage = async (name, want = '', on = page) => {
      const cover = await on.evaluate(() => (document.querySelector('.bbirth') ? 'birth' : document.querySelector('.bitc-overlay') ? 'room' : ''));
      seen.stages.push({ name, want, open: cover });
      await shot(name, on);
    };
    const read = async () => {
      const settings = (await api('/settings'))?.settings;
      const bit = (await api('/api/bit'))?.bit;
      const widgets = settings?.dashboardLayout?.widgets || {};
      return {
        usageMode: settings?.usageMode,
        page: Object.keys(widgets).filter((id) => widgets[id].visible && widgets[id].page === 'dashboard'),
        grouped: Object.values(settings?.dashboardLayout?.groups || {}).filter((g) => g.page === 'dashboard').flatMap((g) => g.members || []),
        bit: bit && { hatched: bit.hatched === true, setup: bit.prefs?.setup === true, met: bit.prefs?.met === true, name: bit.name || '', place: bit.prefs?.place, desk: bit.prefs?.desk },
        firstRun: await page.evaluate(() => !!document.querySelector('.ua-card')),
      };
    };

    // "Widgets only" asks where it is: the app's own window leaves for the driver page, a browser stays.
    await page.goto(base + (mode === 'widgets' ? '/?shell=main' : '/'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ua-card[data-mode]', { timeout: 60000 });
    await page.waitForSelector('#boot-splash', { state: 'detached', timeout: 15000 }); // Bit waves over the question while the page loads
    await stage('1-where');
    await page.click(`.ua-card[data-mode="${alone ? 'pc' : mode}"]`);
    await page.click('.ua-go');
    await page.waitForSelector('.ua-card[data-preset]', { timeout: 15000 });
    seen.rows = await page.$$eval('.ua-card[data-preset]', (rows) => rows.map((c) => c.dataset.preset + (c.getAttribute('aria-checked') === 'true' ? '*' : '')));
    // Not among the first four on this PC: behind "See all".
    if (!(await page.locator(`[data-preset="${preset}"]`).count())) await page.click('.uap-more');
    await page.click(`[data-preset="${preset}"]`);
    await page.waitForTimeout(500);
    await stage('2-what-for');
    await page.click('.ua-go');
    await page.waitForTimeout(NEXT_STEP_MS);
    if (await page.locator('.fg-row').count()) { // a PC with a pump screen, lights or fans: switched on only when they are invented
      await stage('2b-hardware');
      if (gear) seen.gear = await turnOn(page, shot);
      await page.click('.ua-go');
    }
    if (mode === 'widgets' || mode === 'both') { // with a dashboard on screen there is no key to learn yet
      await page.waitForSelector('.uak-later', { timeout: 15000 });
      await stage('3-key');
      await page.click('.uak-later');
    }
    const device = mode === 'phone' ? await bringPhone({ page, shot, open, end: phone }) : null;
    await page.waitForFunction(() => !document.querySelector('.sp-overlay'), null, { timeout: 30000 });
    const stageOn = device || page; // Bit is born where the dashboard shows first
    await stageOn.waitForSelector('.bbirth', { timeout: BIRTH_WAIT_MS }).catch(() => {});
    await stage('4-birth', 'birth', stageOn);
    seen.handoff = device ? null : await handoff(page);
    if (seen.stages.at(-1).open === 'birth') seen.talk = await meet(stageOn, (name) => shot(name, stageOn), { hubDown, desk });
    if (seen.handoff && mode !== 'phone') seen.handoff.bare = await page.evaluate(() => window.__journeyHandoff?.bare === true);
    if (mode === 'dashboard' || mode === 'both') { await page.waitForTimeout(TILES_WAIT_MS); seen.tiles = await page.evaluate(readTiles); } // before the widget made next takes a page of its own
    if (mode !== 'phone') seen.make = await followMake(page, shot, mode !== 'widgets', make, !alone);
    await page.waitForTimeout(ROOM_WAIT_MS); // nothing else opens by itself
    await stage('5-dashboard');
    if (device) await stage('5b-on-the-phone', '', device);
    if (mode === 'phone') {
      const door = await api('/api/remote-access/status');
      seen.door = door && { enabled: door.enabled === true, devices: (door.devices || []).length, pairing: !!door.pairing };
    }
    if (mode === 'phone') seen.tiles = await page.evaluate(readTiles); // what the first page shows, tile by tile
    seen.after = await read();
    if (mode === 'dashboard' || mode === 'both') seen.guide = await followGuide(page, shot);
    if (seen.gear && mode === 'widgets') {
      const over = await open({ viewport: set.viewport, locale: 'en-US' }, base, [standInForShell, set.displays]);
      await over.goto(base + '/screen-alerts', { waitUntil: 'domcontentloaded' });
      Object.assign(seen.gear, await finishGear(over, (name) => shot(name, over)));
      await over.close();
    } else if (seen.gear && mode !== 'phone') Object.assign(seen.gear, await finishGear(page, shot));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(ROOM_WAIT_MS + 3000);
    await stage('6-reload');
    seen.reload = await read();
    if (seen.gear && mode !== 'phone' && mode !== 'widgets') Object.assign(seen.gear, await gearInChat(page, shot));
    if (laterPreset) seen.later = await later({ page, api, stage }, laterPreset);
  } catch (e) {
    seen.failed = String(e.message).slice(0, 400);
    seen.stoppedOn = await stoppedOn(page, outDir);
  } finally {
    await browser.close();
  }
  return seen;
}
