// The surfaces of a Deck (server/assets/deck): moulded grain, brushed metal, carbon weave. Drawn from a
// fixed seed, so a second run gives the same pictures. Each tile repeats with no seam, and is twice
// the size it is shown at (DeckPanelPlates.css).
//
//   XENON_PLAYWRIGHT=<folder of playwright> node tools/deck-shots/textures.mjs
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../../server/assets/deck');
const { chromium } = await import(process.env.XENON_PLAYWRIGHT ? path.join(process.env.XENON_PLAYWRIGHT, 'index.mjs') : 'playwright');

function draw(name) {
  let seed = 20261228;
  const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const size = { grain: 128, brushed: 512, carbon: 96 }[name];
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = name === 'brushed' ? 256 : size;
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  // light > 0 is a white mark, < 0 a black one: the tile lies over any colour.
  const put = (x, y, light, alpha = Math.abs(light)) => {
    const at = (y * w + x) * 4;
    const v = light > 0 ? 255 : 0;
    image.data[at] = v; image.data[at + 1] = v; image.data[at + 2] = v; image.data[at + 3] = Math.round(Math.min(1, alpha) * 255);
  };
  const noise = Float32Array.from({ length: w * h }, () => random() - 0.5);
  const at = (x, y) => noise[((y + h) % h) * w + ((x + w) % w)];
  const paint = {
    // Small bumps lit from above: the slope of a slightly blurred noise.
    grain() {
      const soft = (x, y) => (at(x, y) * 6 + at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) / 10;
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) put(x, y, Math.round((soft(x, y + 1) - soft(x, y - 1)) * 2.6) / 24);
    },
    // Long scratches along x, of many lengths and depths, wrapped round the edge.
    brushed() {
      const light = new Float32Array(w * h);
      for (let i = 0; i < 5200; i += 1) {
        const y = Math.floor(random() * h); const from = Math.floor(random() * w);
        const long = 40 + Math.floor(random() ** 2 * 460); const deep = (random() - 0.48) * 0.12;
        for (let n = 0; n < long; n += 1) light[y * w + ((from + n) % w)] += deep * Math.sin((Math.PI * n) / long);
      }
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) put(x, y, Math.max(-0.3, Math.min(0.3, light[y * w + x])));
    },
    // Twill, two over and two under: each tow is a rounded band of fibres that dives under its neighbours.
    carbon() {
      const tow = w / 4;
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const col = Math.floor(x / tow); const row = Math.floor(y / tow);
        const up = (col + row) % 4 < 2;
        const across = ((up ? x : y) % tow) / tow - 0.5;
        const start = up ? (((row + col) % 4) * tow + (y % tow)) : ((((col + row) % 4) - 2) * tow + (x % tow));
        const along = start / (2 * tow) - 0.5;
        const round = Math.cos(across * Math.PI) ** 0.42 * Math.cos(along * Math.PI * 0.94) ** 0.3;
        const fibre = at(up ? x : 7, up ? 7 : y) * 0.2 + at(x, y) * 0.05;
        const level = Math.max(0, (up ? 0.2 : 0.13) * round * (1 - along * 0.5) + fibre * round * 0.3 + 0.01);
        const i = (y * w + x) * 4;
        const v = Math.min(255, 7 + level * 235);
        image.data[i] = v; image.data[i + 1] = v * 1.02; image.data[i + 2] = v * 1.08; image.data[i + 3] = 255;
      }
    },
  };
  paint[name]();
  ctx.putImageData(image, 0, 0);
  return name === 'grain' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/webp', { carbon: 0.92, brushed: 0.7 }[name]);   // webp would smear single dots
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of ['grain', 'brushed', 'carbon']) {
  const data = Buffer.from((await page.evaluate(`(${draw})(${JSON.stringify(name)})`)).split(',')[1], 'base64');
  const file = `${name}.${name === 'grain' ? 'png' : 'webp'}`;
  writeFileSync(path.join(OUT, file), data);
  console.log(file, `${Math.round(data.length / 1024)} KB`);
}
await browser.close();
