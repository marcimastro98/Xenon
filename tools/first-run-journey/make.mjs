// "How a widget is made" (server/js/first-run/first-make.js), followed as a person follows it: the three ways looked at
// one after the other (the Maker's is a recording), then the one they stop on: their words, a color, "Put it on...", the
// desktop too where there is a dashboard, Done. The drink, made with code, asks for its permission.
const STEP_MS = 20000;
const PLAYED_MS = 7000;   // a way plays to its end, and every letter lights
export const WORDS = 'GOOD GAME';
const CHANGED = { words: 'WELL PLAYED', color: '#ff3b3b' };   // once it is kept, right before Done
export const KINDS = { neon: 'my-neon', drink: 'my-drink' };
const WAYS = { neon: 'bit', drink: 'code' };

// What the step shows: nothing of it may leave its window, and nothing in it may be cut.
const read = (page) => page.evaluate(() => {
  const root = document.querySelector('.fm-overlay');
  const box = root.querySelector('.fm-box').getBoundingClientRect();
  const cut = [...root.querySelectorAll('b, span, p, h2, button, label, li, pre')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent.trim().slice(0, 40));
  const film = root.querySelector('.fm-film');
  const built = root.dataset.way === 'maker' ? !!film && !film.paused && film.videoWidth > 0 : !!root.querySelector('.fm-stage.is-up');
  return { way: root.dataset.way, built, inside: box.left >= 0 && box.right <= innerWidth, cut, bad: root.querySelector('.fm-said.is-bad')?.textContent || '' };
});

// It reads the PC: Xenon asks, over the step. First a no, which leaves everything as it was, then a yes.
async function answerPermission(page, shot) {
  const sheet = '.cw-perm-backdrop';
  await page.waitForSelector(sheet, { timeout: STEP_MS });
  await page.waitForTimeout(500);
  await shot('4-make-permission');
  await page.locator(`${sheet} button`, { hasText: /not now|cancel|deny|don.t/i }).first().click({ timeout: STEP_MS });
  await page.waitForSelector(sheet, { state: 'detached', timeout: STEP_MS });
  await page.click('.fm-foot .ua-go');
  await page.locator(`${sheet} button`, { hasText: /allow/i }).last().click({ timeout: STEP_MS });
}

/**
 * @param {import('playwright').Page} page
 * @param {(name: string) => Promise<unknown>} shot
 * @param {boolean} dash whether this PC has a dashboard
 * @param {keyof typeof KINDS} [kind]
 * @param {boolean} [desk] whether widgets can go on the desktop: not from a browser
 */
export async function followMake(page, shot, dash, kind = 'neon', desk = true) {
  const steps = {};
  const way = WAYS[kind];
  const step = async (name, on) => { steps[name] = { ...await read(page), on }; await shot('4-make-' + name); };
  await page.waitForSelector('.fm-overlay', { timeout: STEP_MS });
  for (const one of ['maker', ...Object.values(WAYS).filter((other) => other !== way), way]) {
    await page.locator(`.fm-tab input[value="${one}"]`).check();
    await page.waitForTimeout(PLAYED_MS);
    await step(one, one);
  }
  if (kind !== 'drink') await page.fill('.fm-input', WORDS);
  await page.locator('.fm-color input').nth(5).check();
  await page.waitForTimeout(1500);
  await page.click('.fm-foot .ua-go');
  if (kind === 'drink') await answerPermission(page, shot);
  await page.waitForFunction(() => !!document.querySelector('.fm-said')?.textContent && !document.querySelector('.fm-foot [aria-busy]'), null, { timeout: STEP_MS });
  if (dash && desk) {
    await page.click('.fm-also');
    await page.waitForSelector('.fm-also', { state: 'detached', timeout: STEP_MS });
  }
  await step('done', way);
  if (kind !== 'drink') await page.fill('.fm-input', CHANGED.words);
  await page.locator('.fm-color input').nth(1).check();
  await page.click('.fm-foot .ua-go');
  await page.waitForSelector('.fm-overlay', { state: 'detached', timeout: STEP_MS });
  await page.waitForTimeout(1500);   // the last change is on its way
  const kept = await page.evaluate(async (id) => {
    const get = (p) => fetch(p, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    const settings = (await get('/settings'))?.settings || {};
    const sdk = settings.sdkWidgets || {};
    const { words, color } = (await get('/sdk/widgets'))?.packages?.find((p) => p.id === id)?.optionValues || {};
    return {
      on: sdk.enabled === true, granted: !!sdk.grants?.[id],
      tiles: Object.values(sdk.assign || {}).filter((pkg) => pkg === id).length,
      layers: JSON.stringify(settings.layers || {}).includes(id),
      words, color, page: window.DashboardPager?.getCurrentPage(), first: settings.dashboardLayout?.pages?.[0]?.id,
      deskOfferSeen: settings.deskOfferSeen === true,
    };
  }, KINDS[kind]);
  return { steps, kept, wanted: kind === 'drink' ? { color: CHANGED.color } : CHANGED };
}

/** What is wrong with it as it was followed; empty when nothing is. */
export function makeProblems(made, mode, desk = true) {
  if (!made) return ['making a widget of one\'s own was not offered'];
  const out = [];
  for (const [name, s] of Object.entries(made.steps)) {
    if (s.way !== s.on) out.push(`make, ${name}: it shows "${s.way}"`);
    if (!s.built) out.push(`make, ${name}: the widget is not there`);
    if (!s.inside) out.push(`make, ${name}: it is wider than the screen`);
    if (s.cut.length) out.push(`make, ${name}: words cut: ${s.cut.join(' | ')}`);
    if (s.bad) out.push(`make, ${name}: it says "${s.bad}"`);
  }
  const { kept, wanted } = made;
  for (const [option, value] of Object.entries(wanted)) if (kept[option] !== value) out.push(`make: its ${option} are ${kept[option]}, not ${value} as changed once it was kept`);
  if (mode !== 'widgets' && kept.page !== kept.first) out.push(`make: it ends on page "${kept.page}", not on the first one`);
  if (!kept.on || !kept.granted) out.push('make: the widget kept is not allowed to run');
  if (kept.tiles !== (mode === 'widgets' ? 0 : 1)) out.push(`make: ${kept.tiles} tiles of it on the dashboard`);
  if (kept.layers !== desk) out.push(desk ? 'make: it is not on the desktop' : 'make: it is on the desktop, from a browser');
  return out;
}
