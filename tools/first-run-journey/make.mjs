// "Make a widget of your own" (server/js/first-run/first-make.js), followed as a person follows it: the
// neon sign (or the countdown, or the drink, which asks for its permission), their words, a color, "Put it
// on...", the desktop too where there is a dashboard, Done.
const STEP_MS = 20000;
const BUILT_MS = 4000;   // the blocks land and every letter lights
export const WORDS = 'GOOD GAME';
export const KINDS = { neon: 'my-neon', count: 'my-countdown', drink: 'my-drink' };

// What the step shows: nothing of it may leave its window, and nothing in it may be cut.
const read = (page) => page.evaluate(() => {
  const root = document.querySelector('.fm-overlay');
  const box = root.querySelector('.fm-box').getBoundingClientRect();
  const cut = [...root.querySelectorAll('b, span, p, h2, button, label')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent.trim().slice(0, 40));
  return { step: root.dataset.step, title: root.querySelector('h2').textContent, inside: box.left >= 0 && box.right <= innerWidth, cut, bad: root.querySelector('.fm-bad')?.textContent || '' };
});

// It reads the PC: Xenon asks, over the step. First a no, which leaves everything as it was, then a yes.
async function answerPermission(page, shot) {
  const sheet = '.cw-perm-backdrop';
  await page.waitForSelector(sheet, { timeout: STEP_MS });
  await page.waitForTimeout(500);
  await shot('4-make-permission');
  await page.locator(`${sheet} button`, { hasText: /not now|cancel|deny|don.t/i }).first().click({ timeout: STEP_MS });
  await page.waitForSelector(sheet, { state: 'detached', timeout: STEP_MS });
  await page.click('.fm-side .ua-go');
  await page.locator(`${sheet} button`, { hasText: /allow/i }).last().click({ timeout: STEP_MS });
}

/**
 * @param {import('playwright').Page} page
 * @param {(name: string) => Promise<unknown>} shot
 * @param {boolean} dash whether this PC has a dashboard
 * @param {keyof typeof KINDS} [kind]
 */
export async function followMake(page, shot, dash, kind = 'neon') {
  const steps = {};
  const step = async (name) => { steps[name] = await read(page); await shot('4-make-' + name); };
  await page.waitForSelector('.fm-overlay', { timeout: STEP_MS });
  await page.waitForTimeout(800);
  await step('pick');
  await page.click('.fm-pick:has(img[src*="make-' + kind + '"])');
  await page.waitForSelector('.fm-stage', { timeout: STEP_MS });
  if (kind !== 'drink') await page.fill('.fm-input', WORDS);
  await page.locator('.fm-color input').nth(5).check();
  await page.waitForTimeout(BUILT_MS);
  await step('make');
  await page.click('.fm-side .ua-go');
  if (kind === 'drink') await answerPermission(page, shot);
  await page.waitForSelector('.fm-overlay[data-step="done"]', { timeout: STEP_MS });
  await page.waitForTimeout(500);
  if (dash) {
    await page.click('.fm-also');
    await page.waitForSelector('.fm-also.is-done', { timeout: STEP_MS });
  }
  await step('done');
  await page.locator('.fm-overlay .ua-go').click();
  await page.waitForSelector('.fm-overlay', { state: 'detached', timeout: STEP_MS });
  const kept = await page.evaluate(async (id) => {
    const get = (p) => fetch(p, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    const settings = (await get('/settings'))?.settings || {};
    const sdk = settings.sdkWidgets || {};
    return {
      on: sdk.enabled === true, granted: !!sdk.grants?.[id],
      tiles: Object.values(sdk.assign || {}).filter((pkg) => pkg === id).length,
      layers: JSON.stringify(settings.layers || {}).includes(id),
      deskOfferSeen: settings.deskOfferSeen === true,
    };
  }, KINDS[kind]);
  return { steps, kept };
}

/** What is wrong with it as it was followed; empty when nothing is. */
export function makeProblems(made, mode) {
  if (!made) return ['making a widget of one\'s own was not offered'];
  const out = [];
  for (const [name, s] of Object.entries(made.steps)) {
    if (s.step !== name) out.push(`make, ${name}: it shows "${s.step}"`);
    if (!s.inside) out.push(`make, ${name}: it is wider than the screen`);
    if (s.cut.length) out.push(`make, ${name}: words cut: ${s.cut.join(' | ')}`);
    if (s.bad) out.push(`make, ${name}: it says "${s.bad}"`);
  }
  const { kept } = made;
  if (!kept.on || !kept.granted) out.push('make: the widget kept is not allowed to run');
  if (kept.tiles !== (mode === 'widgets' ? 0 : 1)) out.push(`make: ${kept.tiles} tiles of it on the dashboard`);
  if (!kept.layers) out.push('make: it is not on the desktop');
  return out;
}
