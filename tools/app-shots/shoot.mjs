// Screenshots of dashboard scenes at a computer and a phone size, headless, on a
// copy served from the working tree (serve.mjs, its own free port, stopped at
// the end): never the user's Xenon server, never a visible window. Prints one
// JSON report per shot: page errors, page width, and the elements in the
// measured box that overflow it. Playwright is borrowed like toast-gallery's.
// Run: node tools/app-shots/shoot.mjs [scene ...] [--out dir] [--gpu] [--lang it,ja,...]   (default: every scene, <temp>/xenon-app-shots)
// --lang shoots every scene again in each language (the app's setLang before the scene opens), as <scene>-<size>-<lang>.png.
// --gpu draws with the graphics card. Without it Chromium draws in software, and there the
// glass (backdrop-filter) leaves pictures and icons under it sharp: check glass with --gpu.

import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp } from './serve.mjs';
import { SCENES } from './scenes.mjs';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';
import { createPumpFaceHandler } from '../pump-face-shots/server.mjs';
/* global setLang */

export const VIEWPORTS = [
  { name: 'desk', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  // Shot only for scenes that name them in `sizes`: phones held sideways, a big one and a
  // small one, and a small phone upright.
  { name: 'phone-side', width: 844, height: 390, isMobile: true, hasTouch: true, extra: true },
  { name: 'small-side', width: 667, height: 375, isMobile: true, hasTouch: true, extra: true },
  { name: 'small-phone', width: 360, height: 640, isMobile: true, hasTouch: true, extra: true },
  // The CORSAIR Xeneon Edge: very wide and short, where Settings lays its pages out in two columns.
  { name: 'edge', width: 2560, height: 720, extra: true },
  // A common desk monitor, wider than `desk`.
  { name: 'monitor', width: 1920, height: 1080, extra: true },
  // A tablet upright and a small laptop screen: the sizes between a phone and a desk.
  { name: 'tablet', width: 820, height: 1180, isMobile: true, hasTouch: true, extra: true },
  { name: 'laptop', width: 1280, height: 720, extra: true },
  { name: 'laptop-hd', width: 1366, height: 768, extra: true },
];

// The sizes a scene is shot at: the ones it names, or every size that is not an extra.
export function viewportsFor(scene) {
  const want = SCENES[scene] && SCENES[scene].sizes;
  return VIEWPORTS.filter((v) => (want ? want.includes(v.name) : !v.extra));
}

// Chromium's switches: the graphics card when asked, software drawing otherwise.
export function launchArgs(args) {
  return args.includes('--gpu') ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : [];
}

const VALUE_FLAGS = ['--out', '--lang'];

// The languages asked with --lang, or one pass in the scene's own language ('').
export function langsFrom(args) {
  const at = args.indexOf('--lang');
  const list = at >= 0 ? String(args[at + 1] || '').split(',').map((l) => l.trim()).filter(Boolean) : [];
  return list.length ? list : [''];
}

// Scene names from the command line; unknown names are an error, none means all.
export function pickScenes(args) {
  const names = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
  const bad = names.filter((n) => !SCENES[n]);
  if (bad.length) throw new Error(`unknown scene: ${bad.join(', ')} (known: ${Object.keys(SCENES).join(', ')})`);
  return names.length ? names : Object.keys(SCENES);
}

// A scene with `crop` is shot as its measured box alone; otherwise, or when
// the scene names no box, the whole page.
export function cropTarget(scene, sel) {
  return SCENES[scene] && SCENES[scene].crop && sel ? sel : null;
}

// Runs in the page: the box, the page width, and children wider than their own box.
function measure(sel) {
  const box = sel ? document.querySelector(sel) : document.body;
  if (!box) return { missing: sel };
  const r = box.getBoundingClientRect();
  const over = [...box.querySelectorAll('*')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX === 'visible')
    .slice(0, 10).map((n) => n.className || n.tagName);
  return { w: Math.round(r.width), h: Math.round(r.height), pageW: document.documentElement.scrollWidth, over };
}

async function shoot(browser, base, scene, v, outDir, lang) {
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch });
  try {
    // A route answers with JSON, or with a picture when its value is a function: (address) => SVG.
    for (const [p, answer] of Object.entries(SCENES[scene].routes || {})) {
      await ctx.route(`**${p}`, (r) => r.fulfill(typeof answer === 'function' ? { contentType: 'image/svg+xml', body: answer(r.request().url()) } : { json: answer }));
    }
    // A scene may load another page or address (`path`) and run a script before the page's own (`init`).
    if (SCENES[scene].init) await ctx.addInitScript(SCENES[scene].init);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    await page.goto(base + (SCENES[scene].path || ''), { waitUntil: 'load' });
    await page.waitForTimeout(2000);
    if (lang) { await page.evaluate((l) => setLang(l), lang); await page.waitForTimeout(500); }
    const sel = await page.evaluate(SCENES[scene].open, SCENES[scene].arg);
    await page.waitForTimeout(400);
    const file = path.join(outDir, `${scene}-${v.name}${lang ? '-' + lang : ''}.png`);
    const crop = cropTarget(scene, sel);
    if (crop) await page.locator(crop).first().screenshot({ path: file });
    else await page.screenshot({ path: file });
    return { scene, size: v.name, ...(lang ? { lang } : {}), file, errors, ...(await page.evaluate(measure, sel)) };
  } finally {
    await ctx.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--out');
  const outDir = path.resolve(at >= 0 ? args[at + 1] : path.join(os.tmpdir(), 'xenon-app-shots'));
  const scenes = pickScenes(args);
  const langs = langsFrom(args);
  await mkdir(outDir, { recursive: true });
  // The browser first: when there is none the run ends here, instead of waiting for ever on the app it started.
  const browser = await loadPlaywright().chromium.launch({ args: launchArgs(args) });
  // The pump's own page inside the dashboard (the first run's picture of a pump): what it asks for is
  // answered as pump-face-shots does, with invented readings; the dashboard's own streams stay silent.
  const pump = createPumpFaceHandler({ lang: langs[0] || 'en' });
  const ofPump = (req) => String(req.url).startsWith('/pump') || String(req.headers.referer || '').includes('/pump-face');
  const app = await startApp(0, {}, (req, res) => (ofPump(req) ? pump.handle(req, res) : false));
  const report = [];
  try {
    for (const scene of scenes) for (const v of viewportsFor(scene)) for (const lang of langs) report.push(await shoot(browser, `http://127.0.0.1:${app.port}/`, scene, v, outDir, lang));
  } finally {
    await browser.close();
    pump.close();
    await app.stop();
  }
  console.log(JSON.stringify(report, null, 1));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
