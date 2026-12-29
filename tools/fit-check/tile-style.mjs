// Every setting of the "Widget style" window, used one at a time the way a person would,
// on real widgets: does the widget change on screen? A setting the window offers and that
// changes nothing is a broken promise. The fold of what is not visible now is skipped.
//   node tools/build-demo.mjs && node tools/fit-check/tile-style.mjs [tasks,deck] [--look=glass] [--light] [--phone]
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { startSite } from '../site-shots/serve.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { placeTile } from './probe.mjs';
import { openTile } from './widgets.mjs';

export const DEFAULT_TILES = ['tasks', 'media', 'weather', 'deck', 'calendar', 'cpu', 'notes'];
// What no still picture can show: a colour under the pointer, a movement, a switch that
// only acts on a colour hard to read.
export const NOT_IN_A_PICTURE = ['Under the finger or pointer', 'Motion', 'Pulse slowly', 'Keep text readable'];
const NOISE_FLOOR = 0.02;
const STILL = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}
.demo-na,.xtoast-stack,#demo-badge,#demo-convert{display:none!important}
body::before{content:"";position:fixed;inset:0;z-index:0;opacity:1!important;background:repeating-linear-gradient(45deg,#fff 0 6px,#114 6px 12px)!important}`;

export function parseArgs(argv) {
  const flag = (name) => argv.includes(`--${name}`);
  const look = argv.find((a) => a.startsWith('--look='));
  const ids = argv.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','));
  return { tiles: ids.length ? ids : DEFAULT_TILES, look: look ? look.slice(7) : 'liquid', light: flag('light'), phone: flag('phone') };
}

// A setting did nothing when the picture moved no more than a widget moves by itself.
export const didNothing = (share, noise) => share <= Math.max(NOISE_FLOOR, noise * 1.5);

// Runs in the page: the window as a list of settings, and one of them used.
function driver() {
  const q = (sel, root = document) => [...root.querySelectorAll(sel)];
  const seen = (n) => n.checkVisibility() && n.getBoundingClientRect().width > 0;
  const page = () => q('.tile-style-scroll > *').find((n) => !n.hidden);
  const skip = '.tsp-back, .tsp-row, .upload, .decor-code, .decor-btnrow *, .tsf-reset, .tsf-link, .decor-cats *, .active, [aria-pressed="true"], [disabled]';
  const label = (n) => {
    const row = n.closest('.tsf-row');
    const name = row?.querySelector('.tsf-label');
    const own = n.getAttribute('aria-label') || n.title || (n.tagName === 'BUTTON' ? n.textContent : '');
    return [name?.textContent, own].map((s) => (s || '').trim()).filter((s, i, all) => s && all.indexOf(s) === i).join(' ');
  };
  const settings = () => q('input:not([type=file]):not([type=text]), select, button', page())
    .filter((n) => !n.matches(skip) && !n.closest('button.cs-trigger, .cs-list, .tsc-preview') && seen(n.matches('select') ? n.closest('.cs-wrap') || n : n));
  window.styleCheck = {
    open(id, index) {
      // Closing writes what is still pending, so it comes before the clean start.
      window.closeTileStyleEditor();
      window.setTileStyle(id, null);
      window.openTileStyleEditor(id);
      if (index >= 0) q('.tsp-row')[index].click();
      q('details.tsm-fold', page()).forEach((fold) => { fold.open = !fold.closest('[hidden]'); });
      return settings().map((n, i) => ({ i, label: label(n), kind: n.type || n.tagName.toLowerCase() }));
    },
    pages: () => q('.tsm-home .tsp-row .tsp-label').map((n) => n.textContent),
    unseen: () => q('details.tsm-fold', page()).filter((fold) => /Not visible|Not in this/.test(fold.querySelector('summary').textContent)).flatMap((fold) => settings().map((n, i) => (fold.contains(n) ? i : -1))),
    list: () => settings().map((n, i) => ({ i, label: label(n), kind: n.type || n.tagName.toLowerCase() })),
    use(i) {
      const n = settings()[i];
      if (n.type === 'range') n.value = Number(n.value) < (Number(n.min) + Number(n.max)) / 2 ? n.max : n.min;
      else if (n.type === 'color') n.value = '#ff00aa';
      else if (n.tagName === 'SELECT') n.selectedIndex = n.selectedIndex === n.options.length - 1 ? 0 : n.options.length - 1;
      else { n.click(); return; }
      n.dispatchEvent(new Event('input', { bubbles: true }));
      n.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}

// The share of the picture that changed, in percent.
async function changed(lab, before, after) {
  return lab.evaluate(async ([a, z]) => {
    const pixels = async (s) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
      const pen = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
      pen.drawImage(picture, 0, 0);
      return pen.getImageData(0, 0, picture.width, picture.height).data;
    };
    const [p, r] = [await pixels(a), await pixels(z)];
    let n = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - r[i]) + Math.abs(p[i + 1] - r[i + 1]) + Math.abs(p[i + 2] - r[i + 2]) > 24) n += 1;
    return (n * 400) / p.length;
  }, [before, after]);
}

async function checkTile(browser, base, lab, id, { look, light, phone }) {
  const { ctx, page } = await openTile(browser, base, id, { lang: 'en', look, phone: false });
  try {
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1280, height: 720 });
    await page.evaluate(() => document.querySelectorAll('style').forEach((n) => { if (n.textContent.includes('backdrop-filter:none!important')) n.remove(); }));
    if (light) await page.evaluate(() => window.setAppearance('light'));
    await page.addStyleTag({ content: STILL });
    await page.evaluate(placeTile, { id, cells: [12, 13], rows: 16, wait: 400 });
    await page.evaluate(driver);
    const box = await page.locator(`.grid-stack-item[gs-id="${id}"]`).first().boundingBox();
    const clip = { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 10), width: box.width + 20, height: Math.min(box.height + 20, 700) };
    // The window itself is not in the picture: only the widget counts.
    await page.addStyleTag({ content: '.tile-style-overlay{opacity:0!important}' });
    const shot = async () => { await page.waitForTimeout(40); return (await page.screenshot({ clip, scale: 'css' })).toString('base64'); };
    const run = (name, ...args) => page.evaluate(([fn, list]) => window.styleCheck[fn](...list), [name, args]);
    await run('open', id, -1);
    const noise = await changed(lab, await shot(), await shot());
    const dead = [];
    let used = 0;
    const judge = async (where, setting, before, again) => {
      used += 1;
      if (NOT_IN_A_PICTURE.includes(setting.label)) return;
      let share = await changed(lab, before, await shot());
      // Near one end already? Then the other end tells.
      if (setting.kind === 'range' && didNothing(share, noise) && again) { await again(); share = await changed(lab, before, await shot()); }
      if (didNothing(share, noise)) dead.push(`${where}: ${setting.label} (${setting.kind})`);
    };
    const pages = ['Home', ...await run('pages')];
    for (const [at, title] of pages.entries()) {
      const first = await run('open', id, at - 1);
      const unseen = await run('unseen');
      const base0 = await shot();
      const deepened = new Set();
      for (const setting of first.filter((s) => !unseen.includes(s.i))) {
        await run('open', id, at - 1);
        await run('use', setting.i);
        await judge(title, setting, base0, () => run('use', setting.i));
        // What a choice brings with it: a frame's width, a sticker's size and place.
        const fresh = (await run('list')).filter((s) => ['range', 'color', 'checkbox'].includes(s.kind) && !first.some((f) => f.label === s.label && f.kind === s.kind));
        const key = fresh.map((s) => s.label).join();
        if (!fresh.length || deepened.has(key)) continue;
        deepened.add(key);
        for (const more of fresh) {
          await run('open', id, at - 1);
          await run('use', setting.i);
          const base1 = await shot();
          await run('use', more.i);
          await judge(`${title} / ${setting.label}`, more, base1, () => run('use', more.i));
        }
      }
    }
    return { id, used, noise, dead };
  } finally { await ctx.close(); }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const browser = await launchBrowser();
  const site = await startSite(0);
  let bad = 0;
  try {
    const lab = await (await browser.newContext()).newPage();
    const queue = opts.tiles.slice();
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const r = await checkTile(browser, `http://127.0.0.1:${site.port}/`, lab, queue.shift(), opts);
        bad += r.dead.length;
        console.log(`${r.id}: ${r.used} settings used, ${r.dead.length} changed nothing${r.noise > NOISE_FLOOR ? ` (moves by itself: ${r.noise.toFixed(2)}%)` : ''}`);
        r.dead.forEach((line) => { console.log(`  ${line}`); });
      }
    }));
  } finally { await browser.close(); await site.stop(); }
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
