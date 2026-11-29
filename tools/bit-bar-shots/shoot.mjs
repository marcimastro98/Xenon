// The two top bars a new Bit's talk and its room offer (server/js/bit-companion/bar-pick.js): the full bar
// and the minimal one, the whole bar and the top of the tiles under it on a small desk screen, with Bit's
// place by the clock left empty so the person's own Bit is drawn there live. Where that place falls in each picture is
// bar-pick.js's SPOTS: this checks them against what it measures, and says the right ones when they moved.
// Shot on the site's own demo, so everything in them is invented, nothing from this PC, once per language
// of the app: the date, the tabs and the tiles' words in the picture are the ones the person reads.
// server/test/bit-bar-pick.test.mjs fails when one is missing, too heavy or of another shape.
// Run: node tools/bit-bar-shots/shoot.mjs [--out dir] [--lang it,en]   (default server/assets/bit, every language)
// Needs docs/demo: node tools/build-demo.mjs

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { withScene } from '../site-shots/shoot.mjs';
import { toWebp } from '../first-run-shots/shoot.mjs';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PICK = path.join(ROOT, 'server', 'js', 'bit-companion', 'bar-pick.js');
export const STYLES = ['full', 'minimal'];
// The app's languages (server/js/i18n/<code>.js): one picture of each bar in each.
export const LANGS = ['en', 'it', 'de', 'es', 'fr', 'nl', 'pt', 'ru', 'ja', 'ko', 'zh'];
export const pictureName = (style, lang) => `bar-${style}-${lang}.webp`;
export const VIEWPORT = { width: 1280, height: 720, scale: 2 };
// The cut, in CSS pixels of the page: the whole bar and the top of the tiles under it.
export const CUT = { x: 0, y: 0, w: 1280, h: 96 };
export const WIDTH = 1088; // kept at this width: twice the widest the talk shows it (34rem), sharp on a 2x screen
const SLACK = 0.004; // a spot this close to bar-pick.js's is the same
// One evening on every picture: the date's width moves Bit's place, so a reshoot on another day measures the same.
export const SHOT_TIME = '2026-11-27T22:12:00+01:00';
// The demo's own Bit and anything that floats over the bar stay out; Bit's place keeps its size.
const SHOT_CSS = '#demo-badge,#demo-convert,.demo-na,.xtoast-stack{display:none!important}'
  + '#clock-bit{display:inline-flex!important;width:34px;height:32px}#clock-bit>*{visibility:hidden!important}';

// Runs in the page: the page in `lang`, the bar switched to `style`, and the box of Bit's place.
async function place({ style, lang }) {
  setLang(lang); // eslint-disable-line no-undef
  updateTopbarStyle(style); // eslint-disable-line no-undef
  await new Promise((r) => setTimeout(r, 900));
  const r = document.getElementById('clock-bit').getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

const round = (n) => Math.round(n * 1000) / 1000;

/** Bit's place as fractions of the cut: its centre and its width. */
export function spotIn(box, cut = CUT) {
  return { x: round((box.left + box.width / 2 - cut.x) / cut.w), y: round((box.top + box.height / 2 - cut.y) / cut.h), w: round(box.width / cut.w) };
}

/** bar-pick.js's SPOTS, read off its source, by `<bar>-<language>`. */
export function spotsOf(source) {
  const out = {};
  for (const m of source.matchAll(/'([\w-]+)': \{ x: ([\d.]+), y: ([\d.]+), w: ([\d.]+) \}/g)) out[m[1]] = { x: +m[2], y: +m[3], w: +m[4] };
  return out;
}

/** A line of bar-pick.js's SPOTS, as the tool says it when a place moved. */
export const spotLine = (key, spot) => `    '${key}': { x: ${spot.x}, y: ${spot.y}, w: ${spot.w} },`;

export const sameSpot = (a, b) => !!a && !!b && ['x', 'y', 'w'].every((k) => Math.abs(a[k] - b[k]) <= SLACK);

async function shootBar(browser, base, style, lang) {
  return withScene(browser, base, { viewport: VIEWPORT, fixtures: ['weather'], time: SHOT_TIME }, async (page, errors) => {
    if (errors.length) throw new Error(`the demo broke: ${errors[0]}`);
    await page.addStyleTag({ content: SHOT_CSS });
    const box = await page.evaluate(place, { style, lang });
    return { png: await page.screenshot(), spot: spotIn(box) };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--out');
  const out = path.resolve(at >= 0 ? args[at + 1] : path.join(ROOT, 'server', 'assets', 'bit'));
  const asked = args.indexOf('--lang');
  const langs = asked >= 0 ? args[asked + 1].split(',') : LANGS;
  for (const lang of langs) if (!LANGS.includes(lang)) throw new Error(`"${lang}" is not one of ${LANGS.join(', ')}`);
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  await mkdir(out, { recursive: true });
  const known = existsSync(PICK) ? spotsOf(readFileSync(PICK, 'utf8')) : {};
  const site = await startSite(0);
  const browser = await loadPlaywright().chromium.launch();
  const rect = { x: CUT.x / VIEWPORT.width, y: CUT.y / VIEWPORT.height, w: CUT.w / VIEWPORT.width, h: CUT.h / VIEWPORT.height };
  try {
    const base = `http://127.0.0.1:${site.port}/`;
    for (const style of STYLES) for (const lang of langs) {
      const { png, spot } = await shootBar(browser, base, style, lang);
      const data = await toWebp(browser, png, WIDTH, rect);
      await writeFile(path.join(out, pictureName(style, lang)), data);
      const ok = sameSpot(spot, known[`${style}-${lang}`]);
      console.log(pictureName(style, lang), data.length, ok ? 'Bit\'s place as in bar-pick.js, measured' : 'Bit\'s place moved: in bar-pick.js SPOTS write');
      console.log(spotLine(`${style}-${lang}`, spot));
      if (!ok) process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await site.stop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
