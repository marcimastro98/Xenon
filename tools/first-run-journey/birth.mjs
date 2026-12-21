// Bit's birth at the end of a first run (server/js/bit-companion/birth.js, birth-talk.js), as a person goes
// through it: the computer switched on, the hello read, a name, a bar and, where the shell draws Bit on the
// desktop, the other screens. And what the page shows around it: the first question has to melt into the
// stage itself, and nothing may come over it (a card of Bit's, a toast).

const HELLO_READ_MS = 1500; // a person reads before pressing Next; the hello also goes on by itself
const STEP_MS = 15000;
export const NAME = 'Nova';

/** Init script: when the first question went, when the stage came, and what came over the stage. */
export function watchHandoff() {
  const seen = { asked: false, askGoneAt: 0, birthAt: 0, over: [] };
  window.__journeyHandoff = seen;
  const look = () => {
    const ask = document.querySelector('.ua-overlay');
    const birth = document.querySelector('.bbirth');
    const t = performance.now();
    if (ask) seen.asked = true;
    if (seen.asked && !ask && !seen.askGoneAt) seen.askGoneAt = t;
    if (birth && !seen.birthAt) seen.birthAt = t;
    if (!birth) return;
    for (const n of document.querySelectorAll('.bm-card, .bm-stage, .xtoast')) {
      const what = n.className.split(' ')[0] + ': ' + (n.textContent || '').trim().slice(0, 60);
      if (n.getClientRects().length && !seen.over.includes(what)) seen.over.push(what);
    }
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true }); // before <html> exists
}

/** How long the dashboard showed between the question and the stage (ms), and what came over the stage. */
export async function handoff(page) {
  const h = await page.evaluate(() => window.__journeyHandoff || null);
  if (!h?.askGoneAt) return { gapMs: null, over: h?.over || [] };
  return { gapMs: h.birthAt ? Math.round(h.birthAt - h.askGoneAt) : null, over: h.over };
}

const said = (page) => page.$eval('.bbirth-say', (n) => n.textContent).catch(() => '');
const mainButton = (page) => page.locator('.bbirth-words .bitc-acts .is-main').last();

// Its page on the site (birth-talk.js site): the stand-in hub takes no publish, so the stage asks "Want me up
// there?" and a person answers Not now. Where the page is up already it keeps it (the main button).
async function answerSite(page) {
  const before = await said(page);
  const shown = await page.evaluate(() => window.BitApp?.state()?.shown === true);
  const buttons = page.locator('.bbirth-words .bitc-acts .bitc-seg-btn');
  await (shown ? page.locator('.bbirth-words .bitc-acts .is-main').last() : buttons.first()).click();
  await page.waitForFunction((was) => !document.querySelector('.bbirth') || document.querySelector('.bbirth-say')?.textContent !== was, before, { timeout: STEP_MS });
}

// What the stage does next: shows `sel` ('next'), or leaves ('gone'; "widgets only" asks nothing after the name).
// Between the two it may ask about its page on the site first, which it answers on the way.
async function nextOf(page, sel) {
  for (;;) {
    const seen = await page.waitForFunction((s) => {
      if (document.querySelector(s)) return 'next';
      if (!document.querySelector('.bbirth')) return 'gone';
      const line = document.querySelector('.bbirth-say')?.textContent || '';
      return /xenon-app\.com/.test(line) && document.querySelector('.bbirth-words .bitc-acts .bitc-seg-btn') ? 'site' : '';
    }, sel, { timeout: STEP_MS });
    const where = await seen.jsonValue();
    if (where !== 'site') return where;
    await answerSite(page);
  }
}

/**
 * Goes through the stage like a person: `bar` is the picture tapped (full, minimal or off), `desk` whether it
 * goes out onto the other screens when asked. With no hub it reads why it could not boot and closes the stage.
 * @param {import('playwright').Page} page
 * @param {(name: string) => Promise<void>} shot
 * @returns {Promise<{ hello: string, lines: string[], rows?: string[], failed?: string }>}
 */
export async function meet(page, shot, { bar = 'full', desk = 'yes', hubDown = false } = {}) {
  /** @type {{ hello: string, lines: string[], rows?: string[], failed?: string }} */
  const did = { hello: '', lines: [] };
  await page.click('.bbirth [data-hatch]');
  if (hubDown) {
    await page.waitForSelector('.bbirth-note:not(:empty)', { timeout: STEP_MS });
    did.failed = await page.$eval('.bbirth-note', (n) => n.textContent);
    await shot('4b-offline');
    await page.locator('.bbirth .bitc-acts .bitc-seg-btn').last().click();
    await page.waitForFunction(() => !document.querySelector('.bbirth'), null, { timeout: STEP_MS });
    return did;
  }
  await page.waitForSelector('.bbirth-say', { timeout: STEP_MS });
  did.hello = await said(page);
  await shot('4b-hello');
  await page.waitForTimeout(HELLO_READ_MS);
  // Its Next, as a person presses it; the hello may have gone on by itself already (no Next of its own then).
  await page.locator('.bbirth-where:not(.bbirth-talk) .is-main').click({ timeout: 1000 }).catch(() => {});
  await page.waitForSelector('.bbirth-name-input', { timeout: STEP_MS });
  did.lines.push(await said(page));
  await page.fill('.bbirth-name-input', NAME);
  await shot('4c-name');
  await page.click('.bbirth-name .is-main');
  if ((await nextOf(page, `.bbirth [data-value="${bar}"]`)) === 'gone') return did;
  did.lines.push(await said(page));
  await shot('4d-bar');
  await page.click(`.bbirth [data-value="${bar}"]`);
  // The two answers are drawings (birth-talk.js deskPicture): only in the dashboard, then also outside.
  if ((await nextOf(page, '.bbirth-desk .bbirth-desk-card')) === 'gone') return did;
  did.lines.push(await said(page));
  await shot('4e-desk');
  const [no, yes] = await page.locator('.bbirth-desk .bbirth-desk-card').all();
  await (desk === 'yes' ? yes : no).click();
  if (desk === 'yes') {
    await page.waitForSelector('.bbirth-rows', { timeout: STEP_MS });
    did.lines.push(await said(page));
    did.rows = await page.$$eval('.bbirth-rows .bitc-choice', (rows) => rows.map((r) => [...r.querySelectorAll('.bitc-choice-title, button')].map((n) => n.textContent).join(' | ')));
    await shot('4f-how');
    await mainButton(page).click();
  }
  await page.waitForFunction(() => !document.querySelector('.bbirth'), null, { timeout: STEP_MS });
  return did;
}
