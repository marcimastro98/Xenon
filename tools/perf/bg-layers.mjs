// What a code background's front layer costs. A bare page with 12 tiles and the
// real engine (server/js/custom-bg.js + look/bg-guard.js + look/bg-front.js) runs
// one background three ways, and for each prints the frames the browser
// composited per second (viz Display::DrawAndSwap: on the iGPU kiosk this number
// is the cost), paints per second of each layer, and CPU per process:
//   back   only draw(), as before the front layer existed
//   front  draw() behind + drawFront() over the tiles, the shipped engine
//   naive  the same two layers as two frames that each keep their own clock
//          (HEAD's engine, or the one in --base <git ref>): what alignment saves
//   node tools/perf/bg-layers.mjs [--code file.js | --preset look.json] [--fps 30] [--seconds 6] [--base HEAD] [--gpu]
// No server needed. Numbers are Chromium's, not the real WebView2. --gpu asks
// Chromium for the real graphics card instead of the software one.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VIEWPORT = { width: 2560, height: 720 };
// The front frame starts a little after the back one, as it does for real (it is
// mounted by its own call, its assets decode on their own): 25 ms, over one vsync.
const LATE_MS = 25;

export function parseArgs(argv) {
  const out = { code: null, preset: null, fps: null, seconds: 6, base: 'HEAD', gpu: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--gpu') out.gpu = true;
    else if (a === '--code') out.code = argv[++i];
    else if (a === '--preset') out.preset = argv[++i];
    else if (a === '--base') out.base = argv[++i];
    else if (a === '--fps') out.fps = Number(argv[++i]);
    else if (a === '--seconds') out.seconds = Number(argv[++i]);
    else throw new Error('unknown argument ' + a);
  }
  if ((out.fps !== null && !Number.isFinite(out.fps)) || !Number.isFinite(out.seconds) || out.seconds <= 0) throw new Error('bad --fps or --seconds');
  if (out.code && out.preset) throw new Error('--code or --preset, not both');
  return out;
}

// The default background: the Rain template that ships in Settings.
export function rainTemplate() {
  const src = readFileSync(path.join(ROOT, 'server/js/settings/background-templates-assets.js'), 'utf8');
  const sandbox = {};
  vm.runInNewContext(src + '\nthis.templates = BG_CUSTOM_TEMPLATES;', sandbox);
  return sandbox.templates.rain;
}

// A code with no front layer has only the background to measure (the same word test as CustomBg.hasFront).
export function modesFor(code) {
  return /\bdrawFront\b/.test(code) ? ['back', 'front', 'naive'] : ['back'];
}

// A background exported from Settings (or shared by a creator): its code, its images and its fps.
export function readPreset(text) {
  const p = JSON.parse(text);
  const d = p && p.kind === 'bg' && p.data;
  if (!d || typeof d.code !== 'string') throw new Error('not an animated background export (kind "bg" with data.code)');
  const assets = d.assets && typeof d.assets === 'object' && !Array.isArray(d.assets) ? d.assets : {};
  return { code: d.code, assets, fps: Number.isFinite(d.fps) ? d.fps : null };
}

// Trace events per second: frames composited, and paints per frame document.
export function readTrace(traceEvents, seconds) {
  const per = (n) => Math.round((n / seconds) * 10) / 10;
  const swaps = traceEvents.filter((e) => e.name === 'Display::DrawAndSwap' && e.ph !== 'E').length;
  const draws = traceEvents.filter((e) => e.name === 'DrawFrame' && e.ph !== 'E').length;
  return { composited: per(swaps), rendererFrames: per(draws) };
}

function pageHtml() {
  const tiles = Array.from({ length: 12 }, (_, i) => `<div class="tile">Tile ${i + 1}<b>${40 + i}%</b></div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#0b0f1a;color:#dfe6f5;font:16px system-ui;overflow:hidden}
    .shell{position:relative;z-index:1;display:grid;grid-template-columns:repeat(6,1fr);gap:14px;padding:18px}
    .tile{height:300px;border-radius:14px;background:rgba(20,28,46,.72);padding:16px}
    .tile b{display:block;font-size:40px;margin-top:12px}
    #custom-bg-layer{position:fixed;inset:0;z-index:0;pointer-events:none;contain:strict}
    #custom-bg-layer iframe,#custom-bg-front iframe,.naive iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
    </style><link rel="stylesheet" href="x-front.css"></head><body><div class="shell">${tiles}</div></body></html>`;
}

async function loadEngine(page, frontCss) {
  await page.addStyleTag({ content: frontCss });
  for (const rel of ['server/js/look/bg-guard.js', 'server/js/custom-bg.js', 'server/js/look/bg-front.js']) {
    await page.addScriptTag({ path: path.join(ROOT, rel) });
  }
}

// HEAD's buildSrcdoc, for the naive case: a frame per layer, each on its own clock.
function baseBuildSrcdoc(ref) {
  const src = execFileSync('git', ['show', `${ref}:server/js/custom-bg.js`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 << 20 });
  const guard = readFileSync(path.join(ROOT, 'server/js/look/bg-guard.js'), 'utf8');
  return { src, guard };
}

async function measure(browser, page, seconds) {
  const session = await browser.newBrowserCDPSession();
  const cpu = async () => {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const t = {};
    for (const { type, cpuTime } of processInfo) t[type] = (t[type] || 0) + cpuTime;
    return t;
  };
  const before = await cpu();
  await page.waitForTimeout(seconds * 1000);
  const after = await cpu();
  const share = Object.fromEntries(Object.keys(after).map((k) => [k, Math.round(((after[k] - (before[k] || 0)) / seconds) * 1000) / 10]));
  const tracePath = path.join(os.tmpdir(), `xenon-bg-layers-${process.pid}.json`);
  await browser.startTracing(page, { path: tracePath, categories: ['viz', 'cc', 'devtools.timeline', 'disabled-by-default-devtools.timeline.frame'] });
  await page.waitForTimeout(2000);
  await browser.stopTracing();
  const { traceEvents } = JSON.parse(readFileSync(tracePath, 'utf8'));
  rmSync(tracePath, { force: true });
  return { cpu: share, ...readTrace(traceEvents, 2) };
}

async function runCase(browser, mode, { code, assets }, fps, seconds, base) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  try {
    const page = await context.newPage();
    await page.setContent(pageHtml());
    await loadEngine(page, readFileSync(path.join(ROOT, 'server/styles/backgroundfx-front.css'), 'utf8'));
    if (mode === 'naive') {
      await page.evaluate(({ src, guard, code: c, assets: a, fps: f, LATE_MS }) => {
        const m = { exports: {} };
        new Function('module', 'window', 'document', 'require', guard + ';' + src)(m, undefined, undefined, () => null);
        const build = m.exports.buildSrcdoc;
        const front = c.replace(/function draw\(/, 'function __back(').replace(/function drawFront\(/, 'function draw(');
        for (const [body, z, late] of [[c, 0, 0], [front, 2, LATE_MS]]) {
          setTimeout(() => {
          const host = document.createElement('div');
          host.className = 'naive';
          host.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${z}`;
          const fr = document.createElement('iframe');
          fr.setAttribute('sandbox', 'allow-scripts');
          fr.srcdoc = build(body, a, f, true);
          host.append(fr);
          document.body.append(host);
          }, late);
        }
      }, { ...base, code, assets, fps, LATE_MS });
    } else {
      await page.evaluate(({ c, a, f, front, late }) => {
        window.CustomBg.apply(c, a, f, true);
        if (front) setTimeout(() => window.BgFront.apply(c, a, f, true, { on: true, opacity: 100 }), late);
      }, { c: code, a: assets, f: fps, front: mode === 'front', late: LATE_MS });
    }
    await page.waitForTimeout(4000);   // the frame's 3 s warm-up, then steady state
    const frames = await page.locator('iframe').count();
    const want = mode === 'back' ? 1 : 2;
    if (frames !== want) throw new Error(`${mode}: ${frames} frames on the page, expected ${want}`);
    return await measure(browser, page, seconds);
  } finally {
    await context.close();
  }
}

const fmtCpu = (cpu) => Object.entries(cpu).filter(([, v]) => v >= 0.1).map(([k, v]) => `${k.replace(/\.mojom.*/, '')} ${v}%`).join(', ');

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const preset = args.preset ? readPreset(readFileSync(args.preset, 'utf8')) : null;
  const look = preset || { code: args.code ? readFileSync(args.code, 'utf8') : rainTemplate(), assets: {}, fps: null };
  const fps = args.fps ?? look.fps ?? 30;
  const from = process.env.XENON_PLAYWRIGHT || path.resolve(ROOT, '..', 'xenon-maker', 'node_modules', 'playwright');
  const { chromium } = createRequire(import.meta.url)(from);
  const gpuArgs = args.gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : [];
  const browser = await chromium.launch({ headless: true, args: gpuArgs, executablePath: process.env.CHROME_EXE || undefined });
  try {
    const base = baseBuildSrcdoc(args.base);
    const modes = modesFor(look.code);
    if (modes.length === 1) console.log('no drawFront in this code: only the background is measured');
    for (const mode of modes) {
      const r = await runCase(browser, mode, look, fps, args.seconds, base);
      console.log(`${mode.padEnd(6)} composited ${String(r.composited).padStart(5)}/s  renderer frames ${String(r.rendererFrames).padStart(5)}/s  cpu: ${fmtCpu(r.cpu)}`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
