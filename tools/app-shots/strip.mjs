// Frames of a scene's motion, on one sheet: the page runs on a frozen clock (Playwright's), so its
// timers, animation frames and performance.now move only when told, and each picture is exactly `step`
// ms after the one before however slow the drawing (software Chromium is). For judging an animation
// frame by frame, never for timing it. Same copy, scenes and sizes as shoot.mjs: never the user's
// server, never a window on screen.
// Run: node tools/app-shots/strip.mjs <scene> [--size desk] [--from 0] [--to 6000] [--step 100]
//      [--clip x,y,w,h] [--cols 8] [--out dir]
// The scene's `open` runs as in shoot.mjs, with the clock moving until it returns; frame 0 is then.

import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp } from './serve.mjs';
import { SCENES } from './scenes.mjs';
import { VIEWPORTS, launchArgs } from './shoot.mjs';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';

const LOAD_MS = 2000; // the page's own start, as shoot.mjs waits
const OPEN_STEP_MS = 50;
const OPEN_MAX_MS = 20000;
const MAX_FRAMES = 240;

/** The options from the command line; a bad one is an error. */
export function parseArgs(argv) {
  const opt = { scene: '', size: 'desk', from: 0, to: 6000, step: 100, clip: null, cols: 8, out: path.join(os.tmpdir(), 'xenon-strip') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { opt.scene = a; continue; }
    const v = argv[++i];
    if (v === undefined) throw new Error(`${a} needs a value`);
    if (a === '--size' || a === '--out') opt[a.slice(2)] = v;
    else if (['--from', '--to', '--step', '--cols'].includes(a)) opt[a.slice(2)] = Number(v);
    else if (a === '--clip') {
      const [x, y, width, height] = v.split(',').map(Number);
      opt.clip = { x, y, width, height };
    } else throw new Error(`unknown option ${a}`);
  }
  if (!SCENES[opt.scene]) throw new Error(`unknown scene: ${opt.scene || '(none)'} (known: ${Object.keys(SCENES).join(', ')})`);
  if (!VIEWPORTS.some((v) => v.name === opt.size)) throw new Error(`unknown size: ${opt.size}`);
  if (!(opt.step > 0) || !(opt.to >= opt.from) || !(opt.cols >= 1)) throw new Error('--step, --from/--to or --cols out of range');
  if (opt.clip && !['x', 'y', 'width', 'height'].every((k) => Number.isFinite(opt.clip[k]))) throw new Error('--clip is x,y,w,h');
  if (frameTimes(opt).length > MAX_FRAMES) throw new Error(`more than ${MAX_FRAMES} frames: raise --step`);
  return opt;
}

/** The ms after the start each frame is taken at. */
export function frameTimes({ from, to, step }) {
  const out = [];
  for (let t = from; t <= to; t += step) out.push(t);
  return out;
}

/** The sheet: every frame with its time under it, `cols` to a row. */
export function sheetHtml(frames, cols) {
  const cells = frames.map((f) => `<figure><img src="${f.src}" alt=""><figcaption>${f.ms} ms</figcaption></figure>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#000;font:12px ui-monospace,Consolas,monospace;color:#ccc}
main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;padding:4px}
figure{margin:0}img{display:block;width:100%;image-rendering:pixelated}figcaption{padding:2px 0}
</style><main>${cells}</main>`;
}

// Moves the page's clock until `pending` settles (the scene opening, which waits on its own timers).
async function runUntil(page, pending) {
  let done = false;
  const out = pending.finally(() => { done = true; });
  for (let ms = 0; !done && ms < OPEN_MAX_MS; ms += OPEN_STEP_MS) await page.clock.runFor(OPEN_STEP_MS);
  if (!done) throw new Error('the scene did not open');
  return out;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  const v = VIEWPORTS.find((x) => x.name === opt.size);
  const scene = SCENES[opt.scene];
  await mkdir(opt.out, { recursive: true });
  const app = await startApp(0);
  const browser = await loadPlaywright().chromium.launch({ args: launchArgs(process.argv) });
  try {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch });
    for (const [p, json] of Object.entries(scene.routes || {})) await ctx.route(`**${p}`, (r) => r.fulfill({ json }));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    await page.clock.install();
    await page.goto(`http://127.0.0.1:${app.port}/`, { waitUntil: 'load' });
    await page.clock.runFor(LOAD_MS);
    await runUntil(page, page.evaluate(scene.open, scene.arg));
    const frames = [];
    let now = 0;
    for (const ms of frameTimes(opt)) {
      if (ms > now) await page.clock.runFor(ms - now);
      now = ms;
      const png = await page.screenshot(opt.clip ? { clip: opt.clip } : {});
      frames.push({ ms, src: `data:image/png;base64,${png.toString('base64')}` });
    }
    const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await sheet.setContent(sheetHtml(frames, opt.cols));
    const file = path.join(opt.out, `${opt.scene}-${opt.size}-strip.png`);
    await sheet.screenshot({ path: file, fullPage: true });
    await writeFile(path.join(opt.out, `${opt.scene}-${opt.size}-strip.html`), sheetHtml(frames, opt.cols));
    console.log(JSON.stringify({ file, frames: frames.length, errors }));
  } finally {
    await browser.close();
    await app.stop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
