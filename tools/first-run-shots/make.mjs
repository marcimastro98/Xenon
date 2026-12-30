// The three pictures of "make your own widget" (server/js/first-run/first-make.js): the real widgets
// (server/sdk-example/my-*), each opened alone with the options a person could give it.
// Run: node tools/first-run-shots/make.mjs [--out dir]   (default server/assets/first-run)

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';
import { toWebp } from './shoot.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VIEW = { width: 480, height: 300 };
const KEPT_WIDTH = 480;
const BACKGROUND = '#14121a';
const HIDE = '#when,.label{display:none!important}';
const SETTLED_MS = 3500;   // every letter lit, every number rolled in

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

/** [file, the widget, its options, what it reads if anything] */
export const MAKE_PICTURES = [
  ['make-neon', 'my-neon', { words: 'HELLO', color: '#ff4fa3' }],
  // One word that reads the same in every language, and no names of units (HIDE), so the picture needs no translation.
  ['make-count', 'my-countdown', { words: 'Party', day: inDays(12), color: '#ffc52e' }],
  ['make-drink', 'my-drink', { color: '#ff7a2f', number: false }, { cpu: 30, gpu: 24 }],
];

async function shootOne(browser, [name, widget, options, system]) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, colorScheme: 'dark' });
  try {
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(path.join(ROOT, 'server', 'sdk-example', widget, 'index.html')).href);
    await page.addStyleTag({ content: `html{background:${BACKGROUND}}${HIDE}` });
    await page.evaluate(({ options: values, system: data }) => {
      const say = (msg) => window.postMessage({ xenonSdk: 1, ...msg }, '*');
      say({ type: 'init', api: 1, options: values, lang: 'en', theme: { text: '#f3f1f6', appearance: 'dark' } });
      if (data) for (let i = 0; i < 20; i++) say({ type: 'data', stream: 'system', data });
    }, { options, system });
    await page.waitForTimeout(SETTLED_MS);
    return [name, await toWebp(browser, await page.screenshot(), KEPT_WIDTH)];
  } finally {
    await ctx.close();
  }
}

async function main() {
  const at = process.argv.indexOf('--out');
  const out = path.resolve(at >= 0 ? process.argv[at + 1] : path.join(ROOT, 'server', 'assets', 'first-run'));
  await mkdir(out, { recursive: true });
  const browser = await loadPlaywright().chromium.launch();
  try {
    for (const [name, data] of await Promise.all(MAKE_PICTURES.map((one) => shootOne(browser, one)))) {
      await writeFile(path.join(out, `${name}.webp`), data);
      console.log(name, data.length);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
