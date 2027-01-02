// What a person does in the buying window, one path each: the page it starts from is opened by check.mjs.
// `kit` is what check.mjs lends them: the drop on sale, the answers of the pretend server, the window's own keys.

const WORD = {
  buy: 'Buy now', more: 'Buy Sparks500 for 5\u00a0USD', only: 'Buy just this one', back: 'Go back', other: 'Use another code',
  have: 'I have a code', install: 'Install now', unlock: 'Unlock', mail: 'The order confirmation is on its way by email.',
};

const quiet = (page, text) => page.locator('.buy-quiet:visible', { hasText: text });
const box = (page) => page.locator('.buy-tick input');

export function flowsOf({ PRICE, ART_HOST, CONSENT, DROP, newWorld, check, open, closeSheet, main, tick }) {
  return {
    async 'a purchase, from the empty box to the review'(page, world) {
      await open(page);
      check('box starts empty', !(await box(page).isChecked()));
      check('the real box sits on the one you see', await page.evaluate(() => {
        const hit = document.querySelector('.buy-tick input').getBoundingClientRect();
        const face = document.querySelector('.buy-tick-face').getBoundingClientRect();
        return hit.left <= face.left && hit.right >= face.right && getComputedStyle(document.querySelector('.buy-tick input')).position === 'absolute';
      }));
      check('says what is left', (await page.locator('.buy-left').textContent()) === 'You have 650: 350 left after this.', await page.locator('.buy-left').textContent());
      check('names the seller', /Xenon/.test(await page.locator('.buy-foot').textContent()));
      check('price in USD too', /3\sUSD/.test(await page.locator('.buy-price').textContent()));
      await main(page).click();
      await page.waitForTimeout(120);
      check('Buy without the box spends nothing', world.buys.length === 0);
      check('Buy without the box says why', await page.locator('.buy-need').isVisible());
      check('focus lands on the box', await page.evaluate(() => document.activeElement?.type === 'checkbox'));
      await tick(page).click({ position: { x: 12, y: 12 } });
      check('a tap ticks the box', await box(page).isChecked());
      check('the reminder goes away', !(await page.locator('.buy-need').isVisible()));
      await main(page).click();
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('one buy, with the version of the box', world.buys.length === 1 && world.buys[0].consent === CONSENT, JSON.stringify(world.buys));
      check('nothing typed, nothing sent as a code', world.buys[0]?.code === '');
      check('the tick is spent', !(await box(page).isChecked()));
      const line = await page.locator('.buy-done-line').textContent();
      check('receipt: what is left and the email', line.includes('350 Sparks left.') && line.includes(WORD.mail), line);
      check('no flight left behind', (await page.locator('.buy-flight').count()) === 0);
      await main(page).click();
      await page.waitForSelector('.buy-sheet', { state: 'detached', timeout: 8000 });
      await page.waitForTimeout(300);
      check('Install opens the review', /Check Theme/.test(await page.locator('.preset-modal').last().textContent()));
    },
    async 'no email promised when none went out'(page, world) {
      world.answer = () => ({ ok: true, cek: DROP.cek, bought: true, emailed: false, balance: 350 });
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('no email line', !(await page.locator('.buy-done-line').textContent()).includes(WORD.mail));
    },
    async 'already owned: nothing spent, nothing animated'(page, world) {
      world.answer = () => ({ ok: true, cek: DROP.cek, bought: false, balance: 650 });
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('says it is already yours', /already own/.test(await page.locator('.buy-done-line').textContent()));
    },
    async 'a copy already bought goes straight to Install'(page, world) {
      world.owned = true;
      world.answer = () => ({ ok: true, cek: DROP.cek, bought: false, balance: 650 });
      await open(page);
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('says it is already yours', /already own/.test(await page.locator('.buy-done-line').textContent()));
      check('no box to tick', await tick(page).count() === 0 || !(await tick(page).isVisible()));
      check('no consent sent', world.buys.length === 1 && !('consent' in world.buys[0]), JSON.stringify(world.buys));
    },
    async 'owned was wrong: the hub refuses and the sale stays'(page, world) {
      world.owned = true;
      world.answer = () => ({ ok: false, error: 'consent_required' });
      await open(page);
      await page.waitForTimeout(400);
      check('not done', await page.locator('.buy-sheet.is-done').count() === 0);
      check('the box is there', await tick(page).isVisible());
    },
    async 'short of Sparks'(page, world) {
      world.balance = 40;
      await page.evaluate(() => { window.__shop = 0; window.XenonCredits.openShop = () => { window.__shop += 1; }; });
      await open(page);
      check('says what is missing', (await page.locator('.buy-left').textContent()) === 'You have 40: you need 260 more.', await page.locator('.buy-left').textContent());
      check('no box', !(await tick(page).isVisible()));
      check('one button: Buy Sparks', (await main(page).textContent()).startsWith(WORD.more));
      await main(page).click();
      await page.waitForSelector('.buy-sheet', { state: 'detached', timeout: 5000 });
      check('goes to the Sparks shop', (await page.evaluate(() => window.__shop)) === 1);
    },
    async 'the hub says the Sparks are short after all'(page, world) {
      world.answer = () => ({ ok: false, error: 'no_sparks', balance: 40, price: PRICE });
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForFunction(() => /need 260 more/.test(document.querySelector('.buy-left')?.textContent || ''), null, { timeout: 5000 });
      check('the box is gone', !(await tick(page).isVisible()));
      check('Buy again reads Buy Sparks', (await main(page).textContent()).startsWith(WORD.more));
    },
    async 'a press does not buy twice'(page, world) {
      world.delayMs = 400;
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await page.evaluate(() => { const b = document.querySelector('.buy-main:not([hidden])'); b.click(); b.click(); b.click(); });
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('one purchase', world.buys.length === 1, String(world.buys.length));
    },
    async 'a copy code is redeemed, a Sparks code is sold against'(page, world) {
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await quiet(page, WORD.other).click();
      const field = page.locator('.buy-code-field input');
      await field.fill('XC-ABCD-EFGH-JKLM');
      check('typing takes the tick back', !(await box(page).isChecked()));
      check('a Sparks code still shows the box', await tick(page).isVisible());
      await field.fill('XL-ABCD-EFGH-JKLM');
      check('a copy code hides the box', !(await tick(page).isVisible()));
      check('no seller line on a redeem', !(await page.locator('.buy-foot > span').isVisible()));
      await page.locator('.buy-code-go').click();
      await page.waitForSelector('.buy-sheet', { state: 'detached', timeout: 8000 });
      check('it went through redeem, with no purchase', world.redeems.length === 1 && world.buys.length === 0, JSON.stringify(world.redeems));
    },
    async 'a typed Sparks code pays'(page, world) {
      await open(page);
      await quiet(page, WORD.other).click();
      await page.locator('.buy-code-field input').fill('XC-ABCD-EFGH-JKLM');
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('the typed code is what pays', /^XC/.test(world.buys[0]?.code || ''), JSON.stringify(world.buys));
    },
    async 'included in the pass: the pass leads'(page, world) {
      world.trial = true;
      await open(page, { sparksOnly: false, supporterDrop: true, trialEligible: true });
      const ticket = page.locator('.buy-sheet .spass-ticket:visible');
      check('the trial leads, alone', await ticket.count() === 1 && /7 days/.test(await ticket.textContent()), await ticket.allTextContents());
      check('beside what the week gives: no Sparks promised', /not included/.test(await page.locator('.buy-sheet .spass-facts:visible').innerText()));
      check('no box yet', !(await tick(page).isVisible()));
      await page.locator('.buy-alt:visible').first().click();
      check('the single purchase opens', await tick(page).isVisible());
      await quiet(page, WORD.back).click();
      check('Back returns to the pass', await page.locator('.buy-pass-head').isVisible());
      await quiet(page, WORD.have).click();
      check('a code field on request', await page.locator('.buy-code-field input').isVisible());
      check('typing a code hides the sale', !(await page.locator('.buy-price').isVisible()));
      await page.locator('.buy-code-field input').fill('XC-ABCD-EFGH-JKLM');
      check('a code that pays brings it back, with its box', await tick(page).isVisible());
      await quiet(page, WORD.back).click();
      check('Back again returns to the pass', await page.locator('.buy-pass-head').isVisible());
      check('no purchase on the way', world.buys.length === 0);
    },
    // The Store's keys are choices already made: the sheet opens on what the key said, not on the pass again.
    async 'opened by the key that buys this one'(page, world) {
      world.trial = true;
      await open(page, { sparksOnly: false, supporterDrop: true, trialEligible: true, start: 'only' });
      check('the purchase is open', await tick(page).isVisible());
      check('the pass is not asked again', !(await page.locator('.buy-pass-head').isVisible()));
      await quiet(page, WORD.back).click();
      check('Back shows the pass', await page.locator('.buy-pass-head').isVisible());
      check('nothing bought on the way', world.buys.length === 0);
    },
    async 'opened by the key for a code'(page) {
      await open(page, { sparksOnly: false, supporterDrop: true, start: 'code' });
      const field = page.locator('.buy-code-field input');
      check('the field is open and ready to type in', await field.isVisible() && await field.evaluate((n) => n === document.activeElement));
      check('no box beside it', !(await tick(page).isVisible()));
      await quiet(page, WORD.back).click();
      check('Back shows the pass', await page.locator('.buy-pass-head').isVisible());
    },
    async 'a saved pass that opens it'(page, world) {
      world.saved = true;
      await open(page, { sparksOnly: false, supporterDrop: true });
      check('one button: Install', (await main(page).textContent()) === WORD.install);
      check('no price', !(await page.locator('.buy-price').isVisible()));
      await main(page).click();
      await page.waitForSelector('.buy-sheet', { state: 'detached', timeout: 8000 });
      check('it went through redeem', world.redeems.length === 1 && world.buys.length === 0);
    },
    async 'closed while the purchase goes through'(page, world) {
      world.delayMs = 700;
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.locator('.buy-close').click();
      await page.waitForTimeout(1600);
      check('it still says what happened', await page.getByText('Bought for 300 Sparks').first().isVisible());
      check('nothing left over', (await page.locator('.buy-flight, .buy-sheet').count()) === 0);
    },
    async 'closed while the sparks fly'(page) {
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForSelector('.buy-flight', { state: 'attached', timeout: 8000 });
      await page.locator('.buy-close').click();
      await page.waitForTimeout(1600);
      check('it still says what happened', await page.getByText('Bought for 300 Sparks').first().isVisible());
      check('nothing left over', (await page.locator('.buy-flight, .buy-sheet').count()) === 0);
    },
    async 'the sparks fly only when something can move'(page, world) {
      await page.evaluate(() => {
        window.__flew = false;
        new MutationObserver(() => { if (document.querySelector('.buy-flight')) window.__flew = true; }).observe(document.body, { childList: true, subtree: true });
      });
      await open(page);
      await tick(page).click({ position: { x: 12, y: 12 } });
      await main(page).click();
      await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
      check('they fly', await page.evaluate(() => window.__flew));
      await closeSheet(page);
      for (const [name, on, off] of [
        ['reduced motion', () => page.emulateMedia({ reducedMotion: 'reduce' }), () => page.emulateMedia({ reducedMotion: 'no-preference' })],
        ['low-power GPU', () => page.evaluate(() => document.body.classList.add('low-power-gpu')), () => page.evaluate(() => document.body.classList.remove('low-power-gpu'))],
      ]) {
        await on();
        await page.evaluate(() => { window.__flew = false; });
        Object.assign(world, newWorld());
        await open(page);
        await tick(page).click({ position: { x: 12, y: 12 } });
        await main(page).click();
        await page.waitForSelector('.buy-sheet.is-done', { timeout: 8000 });
        check(`${name}: they stay put`, !(await page.evaluate(() => window.__flew)));
        await closeSheet(page);
        await off();
      }
    },
    async 'catalog text stays text, pictures fall back'(page) {
      const evil = '<img src=x onerror="window.__owned=1">';
      await open(page, {
        name: evil,
        sale: { kind: evil, line: evil, preview: { bg: 'url(javascript:alert(1))', accent: 'red', text: '#fff' }, art: [`https://${ART_HOST}/broken.webp`, 'http://art.test/plain.webp', 'javascript:alert(1)'] },
      });
      await page.waitForTimeout(250);
      check('nothing ran', !(await page.evaluate(() => window.__owned)));
      check('no image from the text', (await page.locator('.buy-sheet img[src="x"]').count()) === 0);
      check('the name reads as written', (await page.locator('.buy-name').textContent()) === evil);
      check('a picture that fails leaves the empty look', (await page.locator('.buy-art.is-empty').count()) === 1);
      check('colours are hex only', /^#[0-9a-f]{6}$/.test(await page.evaluate(() => document.querySelector('.buy-sheet').style.getPropertyValue('--buy-paper'))));
    },
    async 'Bit lives on the sheet and leaves with it'(page) {
      await open(page);
      check('Bit is drawn', await page.evaluate(() => { const c = document.querySelector('.buy-bit canvas, .buy-bit svg'); return !!c && c.getBoundingClientRect().width > 0; }));
      await closeSheet(page);
      check('the freeze is released', await page.evaluate(() => !document.body.classList.contains('overlay-frozen')));
    },
  };
}
