// Bit's guide to the first widget (server/js/first-run/first-widget.js), followed as a person follows it:
// Edit dashboard, Add widget, one from the list, Done. At each step the bubble must be up, whole, off the
// button it speaks of, and that button must be the one it lights.

const STEP_MS = 15000;
const AFTER_MS = 600; // a look of the guide (300 ms) and what the page moves under it

// The bubble and the button it lights, as they are on screen.
const readStep = (page) => page.evaluate(() => {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const root = document.querySelector('.fw-coach.is-up');
  const lit = document.querySelectorAll('.is-coached');
  if (!root) return { up: false, lit: lit.length };
  return {
    up: true, title: root.querySelector('.bm-title').textContent, line: root.querySelector('.bm-line').textContent,
    lit: lit.length, target: lit[0] ? lit[0].id || lit[0].className : '', bubble: box(root), button: lit[0] ? box(lit[0]) : null,
    width: innerWidth, height: innerHeight, side: root.dataset.side,
  };
});

/**
 * @param {import('playwright').Page} page
 * @param {(name: string) => Promise<unknown>} shot
 */
export async function followGuide(page, shot) {
  const steps = {};
  const step = async (name) => { await page.waitForTimeout(AFTER_MS); steps[name] = await readStep(page); await shot('7-guide-' + name); };
  const tiles = () => page.locator('.pager-page .grid-stack-item:not(.grid-stack-placeholder)').count();
  await step('start');
  await page.click('.is-coached', { timeout: STEP_MS });
  await step('add');
  const before = await tiles();
  await page.click('.is-coached', { timeout: STEP_MS });
  await page.waitForSelector('.widget-palette-overlay', { timeout: STEP_MS });
  await step('list');
  await page.locator('.widget-palette-overlay .widget-palette-item:not([disabled])').first().click({ timeout: STEP_MS });
  await step('done');
  const added = (await tiles()) - before;
  await page.click('.is-coached', { timeout: STEP_MS });
  await step('end');
  return { steps, added };
}

const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** What is wrong with the guide as it was followed; empty when nothing is. */
export function guideProblems(guide) {
  if (!guide) return ['the guide to the first widget was not followed'];
  const out = [];
  for (const name of ['start', 'add', 'done', 'end']) {
    const s = guide.steps[name];
    if (!s?.up) { out.push(`guide, ${name}: Bit's bubble is not on screen`); continue; }
    if (s.lit !== 1 || !s.button) { out.push(`guide, ${name}: ${s.lit} buttons are lit, not one`); continue; }
    if (s.bubble.left < 0 || s.bubble.top < 0 || s.bubble.right > s.width || s.bubble.bottom > s.height) out.push(`guide, ${name}: the bubble is cut by the edge of the screen`);
    if (overlap(s.bubble, s.button)) out.push(`guide, ${name}: the bubble covers the button it speaks of`);
  }
  if (guide.steps.list?.up) out.push('guide: the bubble stays over the list of widgets');
  if (guide.added !== 1) out.push(`guide: ${guide.added} tiles were added, not one`);
  return out;
}
