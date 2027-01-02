// The Buy Me a Coffee page's pictures: cover, profile, Supporter level and the three Sparks packs.
//   XENON_PLAYWRIGHT=<folder of playwright> node tools/brand/bmc.mjs <out folder> <packs folder>
// The packs folder holds the sources of the Store's packs, one folder each; they are not in this repository.
//
// How the page crops them (measured 2 Jan 2027, object-fit: cover):
// - cover: 6:1 from 1920 px up, 4:1 below, so only the middle two thirds always show. The page's
//   columns hide everything under y=512 from 17% to 83% of the width: Bit stands on that line.
//   On a phone the round profile picture sits over the middle, from 42% down.
// - level: 2.1:1 on a computer, 1.5:1 on a phone. Packs: square.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bit, curtain, ease, fontUrl, GOLD, heap, picture, pixels, rect, spark, SPARK_SIZE, word } from './bmc-kit.mjs';
import { CROWN } from '../app-shots/store-bit-scenes.mjs';

const [out, packs] = process.argv.slice(2);
if (!out || !packs) { console.error('Usage: node tools/brand/bmc.mjs <out folder> <packs folder>'); process.exit(1); }

const root = (file) => fileURLToPath(new URL(`../../${file}`, import.meta.url));
const SKY = path.join(packs, 'xenon-notte-stellata/assets/sky.webp');
const DARK = '#0e1119';

// A screen that is off, and Bit pulling it open like a curtain.
function cover() {
  const [w, h, c, floor, u] = [3840, 640, 16, 512, 32];
  const hand = { x: 2624, y: floor - 7.5 * u };
  const pulled = (y) => (y < hand.y ? 2240 + (hand.x - 2240) * ease(y / hand.y) : hand.x - 90 * ease((y - hand.y) / (floor - hand.y)));
  const light = [];
  for (let y = floor, k = 0; y < h; y += c, k++) light.push(rect(1540 - k * 48, y, 1000 + k * 96, c, k < 1 ? GOLD : k < 3 ? '#2f4f8f' : '#22396b'));
  const body = picture(SKY, 1500, -60, 1290, 600) + pixels(
    curtain({ w, h: floor, c, edge: (y) => 1600 - 60 * ease(y / floor), side: -1, rest: 1600, wide: 104 })
    + curtain({ w, h: floor, c, edge: pulled, side: 1, rest: 2240, wide: 104 })
    + rect(0, floor, w, h - floor, '#0a0d14') + light.join('')
    + bit(hand.x - u / 2, floor - 11 * u, u, { eyes: 'left', mouth: 'grin', ex: ['armL'] }),
  ) + word(712, 172, 150, '#f6f7f2');
  return { name: 'cover', w, h, body };
}

function avatar() {
  const [w, c, u] = [1008, 24, 70];
  const body = picture(SKY, -900, 0, 3584, w) + pixels(
    curtain({ w, h: w, c, edge: (y) => 130 - 80 * ease(y / w), side: -1, rest: 130 })
    + curtain({ w, h: w, c, edge: (y) => 878 + 80 * ease(y / w), side: 1, rest: 878 })
    + bit(w / 2 - 6 * u, w - 10.2 * u, u, {}),
  );
  return { name: 'avatar', w, h: w, body };
}

// Five packs the pass opens, each with the box its picture fills so its best part shows in its slice.
const SLICES = [
  { file: path.join(packs, 'xenon-lakeside/assets/season_autumn.webp'), box: [-500, -120, 1632, 1312], to: 360 },
  { file: root('server/assets/pass/nitrato.webp'), box: [-40, -60, 2020, 1192], to: 640 },
  { file: SKY, box: [-250, 0, 2652, 1072], to: 960 },
  { file: path.join(packs, 'xenon-haunted-house/marketing/haunted-house-2.webp'), box: [560, -110, 1734, 1292], to: 1240 },
  { file: path.join(packs, 'xenon-car-stereo/marketing/car-stereo-scene-2.webp'), box: [1040, -165, 2081, 1135], to: 1600 },
];

function level() {
  const [w, h, c, floor, u] = [1600, 1072, 16, 960, 44];
  // The cut after slice i, leaning like a page being turned; the outer two are off the picture.
  const cut = (i, y) => {
    if (i < 0) return -40;
    return i === SLICES.length - 1 ? w + 40 : SLICES[i].to + Math.round((0.5 - y / h) * 260 / c) * c;
  };
  const rows = Array.from({ length: h / c }, (_, j) => j * c);
  const slices = SLICES.map(({ file, box }, i) => {
    const shape = rows.map((y) => `M${cut(i - 1, y)} ${y}H${cut(i, y)}V${y + c}H${cut(i - 1, y)}Z`).join('');
    const edge = i ? rows.map((y) => rect(cut(i - 1, y) - c / 2, y, c, c, DARK)).join('') : '';
    return `<clipPath id="slice${i}"><path d="${shape}"/></clipPath><g clip-path="url(#slice${i})">${picture(file, ...box)}</g>${edge}`;
  });
  const body = pixels(slices.join('') + rect(0, floor, w, h - floor, DARK)
    + bit(w / 2 - 6 * u, floor - 11 * u, u, { eyes: 'open', mouth: 'grin', ex: ['armL', 'armR'] }, [CROWN]));
  return { name: 'level', w, h, body };
}

// One Spark drawn for every 50 in the pack, so the heaps compare as the packs do. `face` is how many
// of Bit's rows stay clear of them; without it he stands beside the heap.
const PACKS = [
  { sparks: 500, heap: { seed: 5, from: 560, to: 1050, cx: 830, slope: 0.75 }, at: [60, 596], pose: { eyes: 'right', mouth: 'open', ex: ['armR'] } },
  { sparks: 1050, bonus: 50, heap: { seed: 9, from: 120, to: 930, cx: 600, slope: 0.42 }, at: [336, 520], face: 8.6, pose: { eyes: 'open', mouth: 'grin', ex: ['armL', 'armR'] } },
  { sparks: 2200, bonus: 200, heap: { seed: 3, from: -60, to: 1110, cx: 600, slope: 0.3 }, at: [336, 430], face: 6.2, pose: { eyes: 'up', mouth: 'open', ex: ['armL', 'armR'] } },
];

function pack({ sparks, bonus, heap: shape, at: [x, y], face = 0, pose }) {
  const [w, u, floor] = [1200, 44, 1100];
  const all = heap(Math.floor(sparks / 50), { ...shape, floor });
  const behind = ([sx, sy]) => !face || (sx + SPARK_SIZE - 40 > x + 2 * u && sx + 40 < x + 10 * u && sy + 10 < y + face * u);
  const body = pixels(rect(0, 0, w, w, '#14204f') + rect(0, floor - 20, w, w - floor + 20, '#0e1739')
    + all.filter(behind).map(spark).join('') + bit(x, y, u, pose) + all.filter((s) => !behind(s)).map(spark).join(''))
    + `<text x="76" y="250" font-size="260" font-weight="900" fill="#fff" letter-spacing="-6">${sparks.toLocaleString('en-US')}</text>`
    + '<text x="84" y="362" font-size="68" font-weight="800" fill="#ffd75e">Sparks for Bit</text>'
    + (bonus ? `<text x="1116" y="362" text-anchor="end" font-size="52" font-weight="600" fill="#b9c4ee">${bonus} bonus included</text>` : '');
  return { name: `sparks-${sparks}`, w, h: w, body };
}

const STYLE = `@font-face { font-family: Sofia; src: url(${fontUrl(root('server/assets/fonts/sofia-sans-latin.woff2'))}); font-weight: 100 1000; }
body { margin: 0; } svg { display: block; font-family: Sofia; }`;

const { chromium } = await import(process.env.XENON_PLAYWRIGHT ? path.join(process.env.XENON_PLAYWRIGHT, 'index.mjs') : 'playwright');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const { name, w, h, body } of [cover(), avatar(), level(), ...PACKS.map(pack)]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>${STYLE}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
  await page.evaluate(() => Promise.all([document.fonts.load('900 20px Sofia'), ...[...document.images].map((i) => i.decode())]));
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  await page.close();
  console.log(`${name}.png ${w}x${h}`);
}
await browser.close();
