// Records the real Xenon Maker building a widget, for the "Xenon Maker" tab of "How a widget is made"
// (server/js/first-run/first-make.js). The public Maker, in English, headless, with a drawn pointer:
// a template is opened, one layer gets a gradient, a bar is added. Nothing is saved anywhere.
// Run again after the Maker's editor changes: node tools/first-run-shots/maker.mjs
// Writes server/assets/first-make/maker.mp4 and maker.webp. Needs ffmpeg and cwebp.
// H.264, not WebM: WebKitGTK plays a .webm once and stops, so the loop never came back.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';
/* global document, localStorage */

const MAKER = 'https://xenon-app.com/maker/?lang=en';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server', 'assets', 'first-make');
const SIZE = { width: 1200, height: 540 };   // the shape of the room the film has in that window
const POINTER_AT = { x: 700, y: 600 };

// Before the page: no first-visit tour or tips, and a pointer of our own (a recording has none).
function stage(start) {
  localStorage.setItem('xenon.maker.guide', JSON.stringify({ offer: 'declined', tipsOff: true }));
  addEventListener('DOMContentLoaded', () => {
    const pointer = document.createElement('div');
    pointer.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l16 11h-7l4 8-3.5 1.5-4-8L4 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    pointer.style.cssText = `position:fixed;left:${start.x}px;top:${start.y}px;z-index:2147483647;pointer-events:none;transition:transform .12s`;
    document.documentElement.append(pointer);
    addEventListener('mousemove', (e) => { pointer.style.left = `${e.clientX - 4}px`; pointer.style.top = `${e.clientY - 2}px`; }, true);
    addEventListener('mousedown', () => { pointer.style.transform = 'scale(.82)'; }, true);
    addEventListener('mouseup', () => { pointer.style.transform = 'none'; }, true);
  });
}

async function openEditor(page) {
  await page.goto(MAKER, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /explore/i }).click().catch(() => { /* asked once only */ });
  await page.waitForTimeout(500);
  await page.locator('button, a').filter({ hasText: /^\s*Widget/ }).first().click();
  await page.waitForTimeout(1200);
  await page.getByText('Processor', { exact: true }).first().click();
  await page.waitForTimeout(2500);
}

// A press the eye can follow: the pointer eases to the target, goes down, comes up.
function presser(page) {
  let at = { ...POINTER_AT };
  return async (target, rest) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (let i = 1; i <= 22; i++) {
      const k = i / 22;
      const eased = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2;
      await page.mouse.move(at.x + (to.x - at.x) * eased, at.y + (to.y - at.y) * eased);
      await page.waitForTimeout(14);
    }
    at = to;
    await page.waitForTimeout(150);
    await page.mouse.down();
    await page.waitForTimeout(90);
    await page.mouse.up();
    await page.waitForTimeout(rest);
  };
}

// The recording of the whole visit, and the part of it worth showing, in seconds.
async function record(dir) {
  const browser = await loadPlaywright().chromium.launch();
  try {
    const context = await browser.newContext({ viewport: SIZE, colorScheme: 'dark', recordVideo: { dir, size: SIZE } });
    await context.addInitScript(stage, POINTER_AT);
    const page = await context.newPage();
    const born = Date.now();
    await openEditor(page);
    const press = presser(page);
    await page.mouse.move(POINTER_AT.x, POINTER_AT.y);
    const from = (Date.now() - born) / 1000;
    await page.waitForTimeout(700);
    await press(page.getByText('Processor', { exact: true }).nth(1), 400);
    const fill = page.getByRole('button', { name: 'Gradient' }).or(page.getByRole('radio', { name: 'Gradient' })).first();
    await fill.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    await page.waitForTimeout(700);
    await press(fill, 900);
    await press(page.getByRole('button', { name: 'Add layer' }), 700);
    await press(page.getByText('Bar', { exact: true }), 1800);
    const length = (Date.now() - born) / 1000 - from;
    const video = page.video();
    await context.close();
    return { raw: await video.path(), from, length };
  } finally {
    await browser.close();
  }
}

async function main() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'xenon-maker-film-'));
  try {
    await mkdir(OUT, { recursive: true });
    const { raw, from, length } = await record(dir);
    const film = path.join(OUT, 'maker.mp4');
    const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    run('ffmpeg', ['-v', 'error', '-y', '-ss', from.toFixed(2), '-t', length.toFixed(2), '-i', raw, '-vf', 'scale=960:432:flags=lanczos,fps=20',
      '-c:v', 'libx264', '-preset', 'veryslow', '-pix_fmt', 'yuv420p', '-crf', '23', '-movflags', '+faststart', '-an', film]);
    const last = path.join(dir, 'last.png');
    run('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.3', '-i', film, '-frames:v', '1', '-update', '1', last]);
    run('cwebp', ['-quiet', '-q', '72', last, '-o', path.join(OUT, 'maker.webp')]);
    console.log(`maker.mp4 ${length.toFixed(1)} s -> ${OUT}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
