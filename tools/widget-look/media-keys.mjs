// Does the music tile's play key stay where it is when a song starts, when its title wraps,
// when the app's volume row arrives and on a live stream? GitHub #154 came back three times,
// each time at a size or in a look nobody had looked at, so this measures them all: many tile
// sizes on a monitor, on the Xeneon Edge and on a phone, in the four looks, with the tile's own
// code on the site's demo (media-keys-probe.js). It prints how far the key moves, in pixels,
// and exits 1 when it moves anywhere.
//
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/widget-look/media-keys.mjs [--looks glass,liquid] [--quick] [--out dir]
//   XENON_BROWSER=webkit node tools/widget-look/media-keys.mjs     (the Mac and Linux engine)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shoot } from './shoot.mjs';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LOOKS = ['glass', 'liquid', 'retro', 'comic'];
const MONITOR = { width: 1920, height: 1080 };
const EDGE = { width: 2560, height: 720 };
const PHONE = { width: 390, height: 844 };
const sizes = (list, viewport) => list.map((c) => ({ cells: c.split('x').map(Number), viewport }));
export const RUNS = [
  ...sizes(['3x2', '4x2', '4x3', '5x3', '5x4', '6x2', '8x2', '8x3', '4x5', '6x5', '11x3', '3x4'], MONITOR),
  ...sizes(['3x2', '4x2', '6x2', '8x2', '5x3', '4x3', '6x1'], EDGE),
  ...sizes(['11x8', '11x12'], PHONE),
];
// The sizes where the key moved before: a tall tile, the Edge's wide strip, a phone.
export const QUICK = [
  ...sizes(['5x3', '6x2'], MONITOR),
  ...sizes(['8x2'], EDGE),
  ...sizes(['11x12'], PHONE),
];

export function parseArgs(argv) {
  const o = { looks: LOOKS, quick: false, out: path.join(os.tmpdir(), 'xenon-media-keys') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--quick') o.quick = true;
    else if (a === '--looks') o.looks = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--out') o.out = path.resolve(String(argv[++i] || ''));
    else throw new Error(`usage: media-keys.mjs [--looks ${LOOKS.join(',')}] [--quick] [--out dir] (not ${a})`);
  }
  const unknown = o.looks.filter((l) => !LOOKS.includes(l));
  if (!o.looks.length || unknown.length) throw new Error(`--looks takes some of ${LOOKS.join(',')}`);
  return o;
}

// said: what the probe returned. How far the key strays from where it sits with nothing playing.
export function keyMoves(said) {
  const points = Object.entries(said || {})
    .filter(([k]) => k !== 'look' && k !== 'tile')
    .map(([k, v]) => { const [x, y] = String(v).split(' ')[0].split(',').map(Number); return { k, x, y }; });
  if (!points.length || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const spread = (axis) => Math.max(...points.map((p) => p[axis])) - Math.min(...points.map((p) => p[axis]));
  const [base] = points;
  return { dx: spread('x'), dy: spread('y'), moves: points.map((p) => `${p.k}:${p.x - base.x}/${p.y - base.y}`).join(' ') };
}

export function line(look, run, said, moved) {
  const size = `${run.cells.join('x')}@${run.viewport.width}`;
  if (!moved) return `${look.padEnd(6)} ${size.padEnd(11)} NO READING`;
  return `${look.padEnd(6)} ${size.padEnd(11)} ${String(said.tile).padEnd(9)} dy=${String(moved.dy).padEnd(3)} dx=${String(moved.dx).padEnd(3)} ${moved.moves}`;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  mkdirSync(o.out, { recursive: true });
  const probe = readFileSync(path.join(HERE, 'media-keys-probe.js'), 'utf8');
  const site = await startSite(0);
  const browser = await launchBrowser();
  let still = 0, total = 0;
  try {
    for (const look of o.looks) {
      const pre = path.join(o.out, `probe-${look}.js`);
      writeFileSync(pre, `window.__probeLook = ${JSON.stringify(look)};\n${probe}`);
      for (const run of o.quick ? QUICK : RUNS) {
        const r = await shoot(browser, `http://127.0.0.1:${site.port}/`, {
          tile: 'media', cells: run.cells, viewport: run.viewport, light: false, lang: '', css: '', pre, out: o.out,
          scale: 1, name: `${look}-${run.cells.join('x')}-${run.viewport.width}`,
        });
        const moved = keyMoves(r.said);
        total++;
        if (moved && moved.dx === 0 && moved.dy === 0) still++;
        const err = r.errors?.length ? `  ERR ${r.errors[0].slice(0, 80)}` : '';
        console.log(line(look, run, r.said, moved) + err);
      }
    }
  } finally {
    await browser.close();
    await site.stop();
  }
  console.log(`${still} of ${total} stay put. Shots in ${o.out}`);
  if (still !== total) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
