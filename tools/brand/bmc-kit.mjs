// What the Buy Me a Coffee pictures (bmc.mjs) are drawn with: Bit from the app's own engine, the
// wordmark, a curtain and a heap of Sparks, all as SVG text.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bitEngine = require('../../packages/core/src/bit.js');
const { lookOf } = require('../../packages/core/src/bit-look.js');
const WORDMARK = JSON.parse(fs.readFileSync(new URL('./wordmark.json', import.meta.url), 'utf8'));
const SPARK_SVG = fs.readFileSync(new URL('../../docs/images/brand/spark.svg', import.meta.url), 'utf8');

const CLASSIC = { palette: 'classic', pattern: 'plain', patternColor: 'shadow', tip: 'bulb', eyes: 'ink', cheeks: 'pink', shiny: false };
const TINT = bitEngine.clip('pose').tint;
const CLOTH = ['#232b3e', '#171d2b', '#0f131d', '#171d2b'];
export const GOLD = '#ffe08a';

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
export const fontUrl = (file) => dataUrl(file, 'font/woff2');

export const rect = (x, y, w, h, fill, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
export const pixels = (body) => `<g shape-rendering="crispEdges">${body}</g>`;
export const ease = (t) => t * t * (3 - 2 * t);

/** A webp that fills its box, cut where it does not fit. */
export const picture = (file, x, y, w, h) =>
  `<image href="${dataUrl(file, 'image/webp')}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`;

/** The classic Bit, each cell `u` wide, his 12-wide box starting at (x, y). */
export function bit(x, y, u, frame, worn = []) {
  const clip = { id: 'bmc', tint: TINT, frames: [{ ms: 1, eyes: 'open', mouth: 'smile', cheeks: true, noShadow: true, ...frame }] };
  const layers = bitEngine.renderFrame(clip, 0, { look: lookOf(CLASSIC, { worn }) }).layers.map((layer) => {
    const move = bitEngine.transformAttr(layer.transform);
    const cells = layer.rects.map((q) => rect(q.x, q.y, q.w, q.h, q.fill, q.o)).join('');
    return `<g${move ? ` transform="${move}"` : ''}>${cells}</g>`;
  });
  return `<g transform="translate(${x} ${y}) scale(${u})">${layers.join('')}</g>`;
}

/** The word, its x-height `h` tall, its left edge at x and the top of the letters at y. */
export function word(x, y, h, fill) {
  const k = h / -WORDMARK.ink.top;
  const paths = WORDMARK.glyphs.map((g) => `<path d="${g.d}"/>`).join('');
  return `<g fill="${fill}" transform="translate(${x - WORDMARK.ink.left * k} ${y + h}) scale(${k})">${paths}</g>`;
}

const FOLDS = 60;
const TIGHT = 32;   // how close the pushed folds bunch up

// Where each fold of one row starts, from the open edge outwards: it hangs where it always did
// (`rest`), unless the edge has pushed it further.
function foldsAt(edge, { side, rest, wide, snap }) {
  const out = [edge];
  for (let k = 1; k < FOLDS; k++) {
    const hanging = rest + side * (k - 1 + (k % 2 ? 0.62 : 1)) * wide;
    const pushed = edge + side * k * TIGHT;
    out.push(snap(side > 0 ? Math.max(hanging, pushed) : Math.min(hanging, pushed)));
  }
  return out;
}

/**
 * A curtain in cells of `c`, lit along its open side. `edge(y)` is where it opens; `side` is 1 when
 * it hangs to the right of the opening and -1 to the left; `rest` is the edge when nobody pulls it.
 */
export function curtain({ w, h, c, edge, side, rest, wide = 96 }) {
  const snap = (v) => Math.round(v / c) * c;
  const inside = (v) => Math.min(w, Math.max(0, v));
  const out = [];
  for (let y = 0; y < h; y += c) {
    const at = snap(edge(y));
    const folds = foldsAt(at, { side, rest, wide, snap });
    for (let k = 0; k < FOLDS - 1; k++) {
      const [a, b] = [inside(folds[k]), inside(folds[k + 1])].sort((p, q) => p - q);
      if (b > a) out.push(rect(a, y, b - a, c, CLOTH[k % CLOTH.length]));
    }
    out.push(rect(side > 0 ? at : at - c, y, c, c, GOLD));
  }
  return out.join('');
}

const SPARK = SPARK_SVG.match(/<g class="xspark-f0">.*?<\/g>/s)[0];
const SPARK_PX = 10;
export const SPARK_SIZE = 15 * SPARK_PX;
export const spark = ([x, y]) => `<g transform="translate(${x} ${Math.round(y / SPARK_PX) * SPARK_PX}) scale(${SPARK_PX})">${SPARK}</g>`;

// The same numbers every time, so a picture drawn again is the same picture.
function sequence(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/** Where `n` Sparks come to rest when dropped one by one around `cx`, the far ones first. */
export function heap(n, { seed, from, to, cx, slope, floor }) {
  const next = sequence(seed);
  const margin = 200;
  const tops = new Float32Array(1600);
  const highest = (a, b) => { let top = 0; for (let k = a; k <= b; k++) top = Math.max(top, tops[k] || 0); return top; };
  const out = [];
  for (let i = 0; i < n; i++) {
    let best = null;
    for (let t = 0; t < 40; t++) {
      const x = Math.round((from + next() * (to - from)) / SPARK_PX) * SPARK_PX;
      const top = highest(x + margin + 50, x + margin + 100);
      const cost = top + Math.abs(x + SPARK_SIZE / 2 - cx) * slope;
      if (!best || cost < best.cost) best = { x, top, cost };
    }
    for (let k = 0; k < SPARK_SIZE; k++) {
      const q = best.x + k + margin;
      const fromMiddle = Math.abs(k - SPARK_SIZE / 2) / (SPARK_SIZE / 2);
      if (q >= 0 && q < tops.length) tops[q] = Math.max(tops[q], best.top + 88 * (1 - fromMiddle * 0.75));
    }
    out.push([best.x, floor - SPARK_SIZE - best.top + 10]);
  }
  return out.sort((p, q) => p[1] - q[1]);
}
