// Past the first run, on the same copy: a starter layout from Settings → General → Starter
// layouts (server/js/starter-presets/). The page it adds, the card that comes with it, and
// "Put it back". `--later <id>` of run.mjs; laterProblems says what went wrong, or nothing.
import { createRequire } from 'node:module';

const { NAMES } = createRequire(import.meta.url)('../../packages/core/src/starter-presets.js');
const SAVE_WAIT_MS = 2500;   // the page saves its settings a moment after a change

// The dashboard as the page holds it: page names, the first page's tiles, the last page's tiles.
function readLayout() {
  /* global getDashboardLayout */
  const layout = getDashboardLayout();
  const on = (pageId) => [
    ...Object.keys(layout.widgets).filter((id) => layout.widgets[id].visible && layout.widgets[id].page === pageId),
    ...(layout.copies || []).filter((c) => c.page === pageId).map((c) => c.widget),
  ].sort();
  return {
    pages: layout.pages.map((p) => p.name),
    first: on(layout.pages[0].id),
    last: on(layout.pages.at(-1).id),
    settingsOpen: !document.getElementById('settings-overlay').hidden,
    card: document.querySelector('.wn-look-line')?.textContent || '',
  };
}

/** @returns {Promise<{ before: any, shown: any, saved: string[], back: any, backSaved: string[] }>} */
export async function later({ page, api, stage }, preset) {
  const saved = async () => {
    await page.waitForTimeout(SAVE_WAIT_MS);
    return ((await api('/settings'))?.settings?.dashboardLayout?.pages || []).map((p) => p.name);
  };
  const before = await page.evaluate(readLayout);
  await page.evaluate(() => window.openSettings('general'));
  await page.click(`#settings-overlay [data-starter="${preset}"]`, { timeout: 15000 });
  await page.waitForSelector('.wn-look', { timeout: 15000 });
  const shown = await page.evaluate(readLayout);
  const savedShown = await saved();
  await stage('8-starter-page');
  await page.click('.wn-look-back');
  await page.waitForFunction(() => !document.querySelector('.wn-look'), null, { timeout: 15000 });
  const back = await page.evaluate(readLayout);
  const backSaved = await saved();
  await stage('9-put-back');
  return { before, shown, saved: savedShown, back, backSaved };
}

/**
 * What is wrong with the starter page of a finished journey; empty when it went as it should.
 * @param {{ before: any, shown: any, saved: string[], back: any, backSaved: string[] } | null} seen
 * @param {string} preset
 */
export function laterProblems(seen, preset) {
  if (!seen) return ['later: nothing was read'];
  const name = NAMES[preset];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = [];
  if (!same(seen.shown.pages, [...seen.before.pages, name])) out.push(`later: the pages are ${JSON.stringify(seen.shown.pages)}, not the old ones and "${name}"`);
  if (!seen.shown.last.length) out.push('later: the new page has no tiles');
  if (!same(seen.shown.first, seen.before.first)) out.push('later: the first page changed');
  if (seen.shown.settingsOpen) out.push('later: Settings stayed over the new page');
  if (!seen.shown.card.includes(name)) out.push(`later: the card says ${JSON.stringify(seen.shown.card)}`);
  if (!same(seen.saved, seen.shown.pages)) out.push('later: the new page was not saved');
  if (!same(seen.back.pages, seen.before.pages) || !same(seen.back.first, seen.before.first)) out.push('later: "Put it back" did not put the dashboard back');
  if (!same(seen.backSaved, seen.before.pages)) out.push('later: the page taken back is still saved');
  return out;
}
