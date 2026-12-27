// What the support sheet does once its key has opened the payment page: the field for the
// code (js/store-supporters/support-paid.js). Run by check.mjs, with its page and its fake API.

import path from 'node:path';

// The one code the fake API takes.
export const GOOD_CODE = 'XS-TEST-TEST-TEST';

export function paidFlows({ check, openFromLink, go, OUT, HUB }) {
  return {
    // The native shell's link catcher (EXTERNAL_LINK_SHIM in webview_setup.rs), copied
    // in its shape: on the document, in the capture phase, it takes outside _blank links.
    async 'in the native shell the sheet still comes first, and goes once the page opens'(page) {
      await page.evaluate(() => {
        window.__shim = [];
        document.addEventListener('click', (e) => {
          const a = e.target?.closest?.('a[href]');
          if (a?.target !== '_blank' || new URL(a.href).host === location.host) return;
          e.preventDefault(); e.stopPropagation(); window.__shim.push(a.href);
        }, true);
      });
      await openFromLink(page, 'devclean');
      check('the shell did not take the tagged link', (await page.evaluate(() => window.__shim.length)) === 0);
      await go(page).click();
      await page.waitForTimeout(200);
      check('the shell took the main key to the hub', (await page.evaluate(() => window.__shim.join(' '))) === HUB + '?s=devclean&p=yearly');
      check('the sheet asks for the code', await page.locator('#support-sheet-code').isVisible());
      await page.locator('.support-sheet-once').click();
      check('the page can be opened again, the field stays', (await page.evaluate(() => window.__shim.length)) === 2 && await page.locator('#support-sheet-code').isVisible());
    },
    async 'after paying: the code is pasted right there'(page, world) {
      await openFromLink(page, 'store-locked');
      await page.waitForTimeout(200);
      await go(page).click();
      const field = page.locator('#support-sheet-code');
      await field.waitFor({ timeout: 3000 });
      check('the field has the focus', await page.evaluate(() => document.activeElement?.id === 'support-sheet-code'));
      check('it says to look in spam', /spam/.test(await page.locator('.support-sheet-pay .support-sheet-lead').textContent()));
      const error = () => page.locator('.trial-sheet-error').textContent();
      await field.fill('hello');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('.trial-sheet-error').textContent);
      check('not a code: said so', /does not look like/.test(await error()), await error());
      await field.fill('XS-NOPE-NOPE-NOPE');
      await go(page).click();
      await page.waitForFunction(() => /does not work/.test(document.querySelector('.trial-sheet-error').textContent), null, { timeout: 3000 });
      check('the code typed is kept to correct it', (await field.inputValue()) === 'XS-NOPE-NOPE-NOPE');
      await field.fill(GOOD_CODE);
      await go(page).click();
      await field.waitFor({ state: 'detached', timeout: 3000 });
      check('saved, and it says so', (await page.locator('.support-sheet-title').textContent()) === 'Code saved' && world.posted.at(-1) === GOOD_CODE);
      check('the way on has the focus', await page.evaluate(() => document.activeElement?.classList.contains('support-sheet-go')));
      await page.screenshot({ path: path.join(OUT, `saved-${page.viewportSize().width}.png`) });
      await go(page).click();
      await page.waitForSelector('.cst-overlay', { timeout: 3000 });
      check('it leads to the Store', await page.locator('.support-sheet').count() === 0);
    },
    async 'from the unlock dialog, the code lands in its field'(page) {
      await page.evaluate(() => {
        const box = document.createElement('div');
        box.className = 'preset-modal-overlay';
        box.innerHTML = '<div class="preset-modal"><input class="preset-unlock-field"><button id="check-from">x</button></div>';
        document.body.appendChild(box);
        window.SupportSheet.open('store-unlock', { from: document.getElementById('check-from') });
      });
      await page.waitForTimeout(200);
      await go(page).click();
      await page.locator('#support-sheet-code').fill(GOOD_CODE);
      await go(page).click();
      await page.locator('#support-sheet-code').waitFor({ state: 'detached', timeout: 3000 });
      check('the dialog has the code', (await page.locator('.preset-unlock-field').inputValue()) === GOOD_CODE);
      await go(page).click();
      check('back on the dialog, not in the Store', await page.locator('.support-sheet').count() === 0 && await page.locator('.cst-overlay').count() === 0);
    },
    async 'a PC that keeps a code, and a paired phone, get no field'(page, world) {
      world.saved = true;
      await openFromLink(page, 'settings');
      await page.waitForTimeout(300);
      await go(page).click();
      await page.waitForTimeout(200);
      check('with a code kept the sheet closes', await page.locator('.support-sheet').count() === 0);
      world.saved = false;
      await page.evaluate(() => { window.__xenonRemote = true; });
      await openFromLink(page, 'settings');
      await page.waitForTimeout(300);
      await go(page).click();
      await page.waitForTimeout(200);
      check('the phone is told to use the PC', await page.locator('#support-sheet-code').count() === 0 && /only be saved on the PC/.test(await page.locator('.support-sheet').textContent()));
    },
  };
}
