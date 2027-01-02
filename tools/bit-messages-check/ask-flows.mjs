// The two cards where Bit asks for support, for check.mjs: the one that follows "Yes, I use it" on
// the third day (js/usage-marks/usage-marks.js) and the letter of an install a month old
// (js/store-supporters/support-card.js), both with the supporter pass. In the languages with a picture taken.
import { storeBitScenes } from '../app-shots/store-bit-scenes.mjs';

const SETTLE_MS = 350;   // SETTLE_MS in check.mjs
const REASONS = ['useful', 'purpose', 'setup', 'heavy', 'broken'];
// Somebody who pays nothing yet, their Bit born, and three drops in the Store.
const DROPS = ['one', 'two', 'three'].map((id, i) => ({ id, name: id, kind: 'theme', locked: true, supportersOnly: true, shots: 1, addedAt: `2026-12-0${i + 1}` }));
const FREE = {
  '/api/community/supporter': { ok: true, saved: false }, '/api/community/trial': { ok: true, used: false },
  '/api/community/catalog': { ok: true, entries: DROPS }, '/api/bit': storeBitScenes['store-bit'].routes['/api/bit'],
};
const LANGS = ['it', 'de', 'ja'];

export function askFlows({ newWorld, bootPage, look, card, check, judge }) {
  const flows = {};
  for (const lang of LANGS) {
    flows[`Bit's day-3 question: "Yes, I use it" says what supporting brings (${lang})`] = async (browser, base, size) => {
      const world = newWorld({ language: lang, answers: { ...FREE, '/api/checkin': { ok: true, due: true, reasons: REASONS } } });
      const { ctx, page } = await bootPage(browser, base, size, world);
      await look(page);
      await card(page).waitFor({ timeout: 8000 });
      await page.locator('.bm-answer').first().click();
      await page.locator('.bm-card .spass-ticket').waitFor({ timeout: 4000 });
      await page.waitForTimeout(SETTLE_MS);
      check(`${lang}: three short facts, each with its icon`, (await page.locator('.bm-card .spass-facts > li svg').count()) === 3);
      await judge(page, size, lang, 'ask-day3', '.bm-card');
      await page.locator('.bm-card .spass-ticket').click();
      await page.locator('.trial-sheet .spass-ticket.is-week').waitFor({ timeout: 4000 });
      check(`${lang}: the free week opens, the card is gone`, (await page.locator('.bm-card .spass-ticket').count()) === 0);
      await judge(page, size, lang, 'ask-week', '.trial-sheet');
      await ctx.close();
    };
    flows[`Bit's letter after a month asks once (${lang})`] = async (browser, base, size) => {
      const world = newWorld({ language: lang, answers: FREE });
      const { ctx, page } = await bootPage(browser, base, size, world);
      await page.evaluate(() => window.BitMessages.preview({ kind: 'support', title: t('support_ask_title'), line: t('support_letter_text'), body: t('support_letter_text') }));
      await card(page).waitFor({ timeout: 6000 });
      await page.locator('.bm-card .bm-go').click();
      await page.locator('.bm-card .spass-ticket').waitFor({ timeout: 4000 });
      await page.waitForTimeout(SETTLE_MS);
      await judge(page, size, lang, 'ask-month', '.bm-card');
      await page.locator('.bm-card .spass-ticket').click();
      await page.locator('.support-sheet .spass-ticket').waitFor({ timeout: 4000 });
      await judge(page, size, lang, 'ask-sheet', '.support-sheet');
      await ctx.close();
    };
  }
  return flows;
}
