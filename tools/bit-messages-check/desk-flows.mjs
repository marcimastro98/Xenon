// Bit's offer of desktop widgets, for check.mjs: the card a dashboard-only install gets a few days in
// (js/first-run/desk-offer.js), with its picture of two widgets the dashboard does not show and the key
// that places them on the desktop. The words are the app's Italian ones, a language with a picture taken.
const SETTLE_MS = 350;   // SETTLE_MS in check.mjs
const BODY = 'Xenon può tenere anche piccoli widget sullo schermo principale, dietro le finestre. Quelli nell’immagine non sono nella tua dashboard. Trascinali dove vuoi, o toglili quando vuoi.';

export function deskFlows({ newWorld, bootPage, look, card, check, judge }) {
  return {
    async 'Bit offers desktop widgets once, with a picture, and adds them'(browser, base, size) {
      const world = newWorld({ language: 'it' });
      await world.inbox.post({ messages: [{ id: 'desk:offer', kind: 'desk', surface: 'dashboard', title: 'Anche widget sul desktop?', line: BODY.split('. ')[0] + '.', body: BODY }] });
      const { ctx, page } = await bootPage(browser, base, size, world);
      await page.addScriptTag({ url: 'js/first-run/desk-offer.js' });
      await look(page);
      await card(page).waitFor({ timeout: 6000 });
      await page.locator('.bm-card .bm-go').click();
      await page.waitForTimeout(SETTLE_MS);
      check('the picture is there', (await page.locator('.bm-card .bm-desk-shot .bm-desk-w').count()) === 2);
      await judge(page, size, 'it', 'desk-offer', '.bm-card');
      await page.locator('.bm-card.is-open .bm-foot .bm-go').click();
      await page.waitForTimeout(800);
      check('two widgets placed', world.urls.filter((u) => u.type === 'layerPlace' && u.surface === 'desktop').length === 2);
      await ctx.close();
    },
  };
}
