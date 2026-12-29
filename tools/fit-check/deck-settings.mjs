// Does every setting of the Deck change something? Square keys did nothing on the style a new Deck wears, and
// nobody had noticed. One board is drawn as it is, then once with each setting of the Deck window and of the key
// editor (OF_THE_DECK, OF_A_KEY), in every style. A setting that leaves the picture as it was is printed.
//
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/fit-check/deck-settings.mjs [--styles studio,vivid] [--shots] [--out dir]
//
// Exits 1 when a setting changes nothing and IDLE does not say why.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { boardOf, picture } from './deck-boards.mjs';
import { drawDeck, openDeck, parseArgs } from './deck-keys.mjs';
import { inTurns } from './report.mjs';

const JOBS = 3;
const STEP = 14;      // of 255, in one colour
const POINTS = 250;   // of about 880,000
const SAME = 'nothing at all';   // drawn first: a board that moves by itself would hide a setting that does nothing
// Bit, the recording's time and the wallpaper move by themselves.
const STILL = '.deck-np-bit,.deck-now-chip{visibility:hidden!important}body>:not(:has(.deck-root)){display:none!important}';
const GRAD = { c1: '#ff7a18', c2: '#2b0b5e' };
const wellPicture = (more) => ({ wellImage: { src: picture, fit: 'cover', dim: 30, blur: 0, ...more } });
const backdrop = (more) => ({ bgImage: { value: picture, dim: 35, blur: 0, ...more } });
const TWO = { bg: '#2b6cff', bg2: '#ffb020' };
const LIT = { state: { source: 'replayOn' } };
const lit = (stateStyle) => ({ ...LIT, stateStyle });
const UNLIT = { state: { source: 'obsInputMuted', input: 'Nothing' } };

// name: [the look it is compared with, the look with the setting].
export const OF_THE_DECK = {
  'shape square': [{}, { keyShape: 'square' }],
  'shape circle': [{}, { keyShape: 'circle' }],
  ...Object.fromEntries(['graphite', 'theme', 'carbon', 'steel', 'midnight', 'glass', 'none'].map((plate) => [`base ${plate}`, [{}, { plate }]])),
  transparency: [{ plate: 'graphite' }, { plate: 'graphite', transparency: 70 }],
  'theme colours': [{}, { themeColors: true }],
  'ring when on': [{}, { litRing: true }],
  'dim when off': [{}, { dimOff: true }],
  'picture behind': [{}, wellPicture()],
  'picture fit contain': [wellPicture(), wellPicture({ fit: 'contain' })],
  'picture fit tile': [wellPicture(), wellPicture({ fit: 'tile' })],
  'picture dim': [wellPicture(), wellPicture({ dim: 80 })],
  'picture blur': [wellPicture(), wellPicture({ blur: 14 })],
  'colours behind': [{}, { wellImage: { grad: GRAD } }],
  'colours angle': [{ wellImage: { grad: { ...GRAD, angle: 0 } } }, { wellImage: { grad: { ...GRAD, angle: 90 } } }],
  'strip picture': [{}, { mediaStyle: { src: picture, dim: 40 } }],
  'strip dim': [{ mediaStyle: { src: picture, dim: 0 } }, { mediaStyle: { src: picture, dim: 80 } }],
  'strip colours': [{}, { mediaStyle: { grad: GRAD } }],
  'strip accent': [{}, { mediaStyle: { accent: '#ff2bd6' } }],
};

// name: [the key it is compared with, the key with the setting].
export const OF_A_KEY = {
  colour: [{}, { bg: '#22c55e' }],
  'second colour': [{ bg: TWO.bg }, TWO],
  'colours downwards': [TWO, { ...TWO, bgDir: 'v' }],
  'colours round': [TWO, { ...TWO, bgDir: 'r' }],
  backdrop: [{}, backdrop()],
  'backdrop dim': [backdrop(), backdrop({ dim: 80 })],
  'backdrop blur': [backdrop(), backdrop({ blur: 14 })],
  'icon colour': [{}, { iconColor: '#ffe600' }],
  'icon small': [{}, { iconSize: 'sm' }],
  'icon large': [{}, { iconSize: 'lg' }],
  'name colour': [{}, { labelColor: '#ffe600' }],
  'name on top': [{}, { labelPos: 'top' }],
  'name hidden': [{}, { labelPos: 'hidden' }],
  'name small': [{}, { labelSize: 'sm' }],
  'name large': [{}, { labelSize: 'lg' }],
  'name bold': [{}, { labelBold: true }],
  'animation breathe': [{}, { anim: 'breathe' }],
  'animation shift': [TWO, { ...TWO, anim: 'shift' }],
  'picture contain': [{ icon: { type: 'image', value: picture, fit: 'cover' } }, { icon: { type: 'image', value: picture, fit: 'contain' } }],
  'picture small': [{ icon: { type: 'image', value: picture, fit: 'cover' } }, { icon: { type: 'image', value: picture, fit: 'small' } }],
  'colour when on': [LIT, lit({ color: '#ff2bd6' })],
  'second colour when on': [LIT, lit({ color2: '#ffe600' })],
  'icon colour when on': [LIT, lit({ iconColor: '#ffe600' })],
  'name colour when on': [LIT, lit({ labelColor: '#ffe600' })],
  'name when on': [LIT, lit({ label: 'It is on' })],
  'ring when on': [LIT, lit({ ring: true })],
  ...Object.fromEntries(['pulse', 'breathe', 'blink'].map((anim) => [`motion ${anim} when on`, [LIT, lit({ anim })]])),
  'dim this key when off': [UNLIT, { ...UNLIT, dimOff: true }],
};

// Settings that change nothing for a good reason: 'style: setting' → why.
export const IDLE = Object.fromEntries(['graphite', 'theme', 'carbon', 'steel', 'midnight', 'glass', 'none']
  .map((plate) => [`vivid: base ${plate}`, 'the comic draws its own board, and the window says so (deck_plate_comic)']));

/** The board of one test: keys of three sizes, one of them on and one off, with the music strip. */
export function testBoard(style, { look = {}, key = {} } = {}) {
  const deck = boardOf('plain', 'b', { capStyle: style, showMedia: true });
  const [profile] = deck.profiles;
  profile.look = { capStyle: style, keyShape: 'rounded', plate: 'studio', ...look };
  let n = 0;
  for (const page of profile.root.pages) for (const k of page.keys) {
    if (!k) continue;
    n += 1;
    Object.assign(k, key, Object.keys(look).length ? [LIT, UNLIT, { bg: '' }][n % 3] : null);
    if (k.bg === '') delete k.bg;
  }
  return deck;
}

// What moves is held still for the picture, so its name is read beside it.
const motions = () => [...document.querySelectorAll('.deck-key')].map((node) => [node, ...node.querySelectorAll('*')]
  .flatMap((el) => ['', '::before', '::after'].map((p) => getComputedStyle(el, p || null).animationName)).filter((name) => name !== 'none').join()).join('|');

// A game being played and a slow graphics card stop what moves, and a computer that only takes pictures looks like one.
const RESTS = ['game-mode', 'low-power-gpu', 'ambient-idle', 'overlay-frozen', 'perf-mode'];

async function faceOf(page, deck, rev) {
  await page.evaluate((names) => document.body.classList.remove(...names), RESTS);
  await drawDeck(page, deck, rev);
  const png = await page.locator('.deck-root').first().screenshot({ animations: 'disabled' });
  return { png, moves: await page.evaluate(motions) };
}

// How many points of two pictures differ enough for an eye to see it.
const apart = async ([a, b, step]) => {
  const [one, two] = await Promise.all([a, b].map(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
    pen.drawImage(image, 0, 0);
    return pen.getImageData(0, 0, image.width, image.height).data;
  }));
  if (one.length !== two.length) return Infinity;
  let count = 0;
  for (let i = 0; i < one.length; i += 4) if (Math.abs(one[i] - two[i]) > step || Math.abs(one[i + 1] - two[i + 1]) > step || Math.abs(one[i + 2] - two[i + 2]) > step) count += 1;
  return count;
};

async function checkStyle(browser, base, { style }, o) {
  const { ctx, page } = await openDeck(browser, base, { cells: 'medium', lang: o.lang, theme: o.theme, light: o.light });
  await page.clock.setFixedTime(new Date());   // the song on the strip moves on with the time
  await page.addStyleTag({ content: STILL });
  const eye = await (await browser.newContext()).newPage();   // beside it: a page behind another one stops its animations
  const idle = [];
  let rev = 100;
  const all = [[SAME, {}, {}], ...Object.entries(OF_THE_DECK).map(([name, [a, b]]) => [name, { look: { plate: 'studio', ...a } }, { look: { plate: 'studio', ...b } }]),
    ...Object.entries(OF_A_KEY).map(([name, [a, b]]) => [name, { key: a }, { key: b }])];
  try {
    for (const [name, before, after] of all) {
      rev += 2;
      const from = await faceOf(page, testBoard(style, before), rev);
      const to = await faceOf(page, testBoard(style, after), rev + 1);
      const points = await eye.evaluate(apart, [from.png.toString('base64'), to.png.toString('base64'), STEP]);
      const idles = points < POINTS && from.moves === to.moves;
      if (name === SAME && !idles) throw new Error('the same Deck drawn twice gives two pictures: nothing here can be judged');
      if (name !== SAME && idles) idle.push({ style, name });
      if (o.shots) writeFileSync(path.join(o.out, `${style}-${name.replaceAll(' ', '-')}.png`), to.png);
    }
  } finally {
    await eye.context().close();
    await ctx.close();
  }
  return idle;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  mkdirSync(o.out, { recursive: true });
  const browser = await launchBrowser();
  const site = await startSite(0);
  let found;
  try {
    found = await inTurns(o.styles.map((style) => ({ id: style, style })), JOBS, (job) => checkStyle(browser, `http://127.0.0.1:${site.port}/`, job, o));
  } finally {
    await browser.close();
    await site.stop();
  }
  const broken = found.filter((f) => f.where === 'page');
  for (const b of broken) console.log(`NOT DRAWN: ${b.id} ${b.found.join(' ')}`);
  const idle = found.filter((f) => f.where !== 'page' && !IDLE[`${f.style}: ${f.name}`]);
  for (const f of idle) console.log(`changes nothing: ${f.name} (${f.style})`);
  console.log(`${Object.keys(OF_THE_DECK).length + Object.keys(OF_A_KEY).length} settings in ${o.styles.length} styles: ${idle.length} change nothing. ${o.out}`);
  if (idle.length || broken.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
