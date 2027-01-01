// The hardware step followed as a person follows it (run.mjs --gear), on a PC invented by fake-pc.cjs: every
// switch on, Continue, and at the end Bit's card with a key for each part that still needs its page. The key
// must open that page, under its own name. Nothing may open by itself before.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GEARS = ['live', 'steps'];
const LEFT = { live: ['fans'], steps: ['pump', 'lights', 'fans'] };
const CARD_MS = 60000;   // Bit waits for a quiet moment, looked for every 15 s
const OPENS_MS = 3000;
// The first key's page: its name in the rail, and something only that page has.
const PAGE = { pump: 'screens', lights: 'lighting', fans: 'airflow' };

/** The engine started next finds this hardware. @param {string} kind one of GEARS */
export function fakePc(kind) {
  process.env.XENON_FAKE_PC = kind;
  const file = fileURLToPath(new URL('./fake-pc.cjs', import.meta.url)).split(path.sep).join('/');
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --require "${file}"`.trim();
}

/** @param {import('playwright').Page} page @param {(name: string) => Promise<unknown>} shot */
export async function turnOn(page, shot) {
  for (const row of await page.locator('.fg-row').all()) await row.click();
  await page.waitForFunction(() => !document.querySelector('.fg-row.is-busy'), null, { timeout: 40000 });
  await page.waitForTimeout(600);
  await shot('2c-hardware-on');
  return { on: await page.$$eval('.fg-row', (rows) => rows.filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.dataset.gear)) };
}

const settingsOpen = (page) => page.evaluate(() => document.getElementById('settings-overlay')?.hidden === false);

export async function finishGear(page, shot) {
  const byItself = await settingsOpen(page);
  await page.waitForSelector('.bm-card .bm-go', { timeout: CARD_MS });
  await shot('8-gear-card');
  await page.click('.bm-card .bm-go');
  await page.waitForSelector('.bm-answer', { timeout: 15000 });
  await shot('8-gear-card-open');
  const keys = await page.$$eval('.bm-answer', (all) => all.map((k) => k.textContent));
  await page.locator('.bm-answer').last().click();
  await page.waitForTimeout(OPENS_MS);
  await shot('8-gear-page');
  const opened = await page.evaluate(() => {
    const row = document.querySelector('.settings-nav-btn.active');
    return { open: document.getElementById('settings-overlay')?.hidden === false, page: row?.dataset.settingsCat || '', title: document.getElementById('settings-page-title')?.textContent || '', words: document.getElementById('settings-content')?.textContent.slice(0, 400) || '' };
  });
  return { byItself, keys, opened };
}

/** @param {any} seen what turnOn and finishGear saw @param {{ gear: string, mode: string }} asked @param {string[]} [refused] the writes the copy refused */
export function gearProblems(seen, { gear, mode }, refused = []) {
  if (!seen) return ['the hardware step did not come'];
  const out = [];
  if (seen.on.length !== 3) out.push(`switched on: ${seen.on.join(', ') || 'nothing'}, not all three`);
  if (mode === 'phone') return out;
  if (seen.byItself) out.push('Settings opened by itself after the first run');
  const left = LEFT[gear];
  if (seen.keys?.length !== left.length) out.push(`Bit's card has ${seen.keys?.length ?? 0} keys, ${left.length} parts are left`);
  const want = PAGE[left.at(-1)];
  if (mode === 'widgets') {
    // No Settings in that window: the menu is asked to open over the screen, and the copy refuses to.
    if (!refused.includes('POST /screen-menu')) out.push('the last key did not ask for its page over the screen');
    return out;
  }
  if (!seen.opened?.open || seen.opened.page !== want) out.push(`the last key opened "${seen.opened?.page || 'nothing'}", not ${want}`);
  return out;
}
