// The supporter ticket as pictures, for the places that cannot draw it: the README on GitHub, and the
// hub's emails and trial page (a mail app shows no SVG and repaints colours in dark mode). Drawn from
// the site's own ticket (docs/pass.css) and its words, so every place shows the same one.
// Run: node tools/site-shots/pass-pictures.mjs [readme] [mail] [stage]   (no name: all three)

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_DIR, startSite } from './serve.mjs';
import { loadPlaywright } from '../toast-gallery/shoot.mjs';
import { readCatalogTable } from '../catalog-langs.mjs';

const { SUPPORT_PRICES } = createRequire(import.meta.url)('../../packages/core/src/constants.js');
const STAGE = '<img class="pass-stage" src="/images/brand/pass-stage.svg" alt="">';

// What the README's ticket says, from the catalog's own words.
export function readmeWords() {
  const { en } = readCatalogTable(readFileSync(path.join(DOCS_DIR, 'catalog', 'index.html'), 'utf8'));
  return {
    name: en['plan.name'], facts: [en['plan.packs'], en['plan.sparks'].replace('{n}', '300'), en['plan.keep']],
    price: `${SUPPORT_PRICES.yearly} ${SUPPORT_PRICES.currency}`, unit: en['plan.unit'], what: en['plan.or'].replace('{month}', SUPPORT_PRICES.monthly), go: en['sec.supporters_join'],
  };
}

function readmeTicket() {
  const w = readmeWords();
  return `<div class="pass-own">${STAGE}<div class="pass-words"><h3>${w.name}</h3><ul class="pass-facts">${w.facts.map((f) => `<li>${f}</li>`).join('')}</ul></div></div>`
    + `<div class="tiers"><div class="tier pick"><span class="tier-price">${w.price} <small>${w.unit}</small></span><span class="tier-what">${w.what}</span><span class="tier-go">${w.go}</span></div></div>`;
}

// No words on the one the emails wear: they speak seven languages, and the key under it has the price.
const mailTicket = () => `<div class="pass-own">${STAGE}</div><div class="tiers"><div class="tier"><i class="stub-name"></i></div></div>`;

// `width` in CSS pixels; every picture is taken at twice that.
export const PICTURES = {
  readme: { file: 'images/readme/supporter-pass.png', width: 858, html: readmeTicket, css: `
    .pass-shot { grid-template-columns: calc(52 * var(--px)) minmax(0, 1fr); }
    .pass-words h3 { font-size: 34px; }
    .pass-facts { gap: 7px; font-size: 17px; }
    .pass-facts li { display: block; }
    .tier-price { font-size: 44px; }` },
  mail: { file: 'images/brand/pass-mail.png', width: 495, html: mailTicket, css: `
    .pass-shot { grid-template-columns: calc(30 * var(--px)) minmax(0, 1fr); }
    .pass-own { justify-content: center; }
    .tier { align-items: center; justify-content: center; }
    .stub-name { flex: none; width: 162px; height: 47px; rotate: -90deg; background: currentColor; mask: url(/images/brand/xenon-logo-light.svg) center / contain no-repeat; }` },
  stage: { file: 'images/brand/pass-stage.png', width: 160, html: () => STAGE, css: `
    .pass-shot { --px: 8px; display: block; }
    .pass-stage { display: block; }` },
};

// The home's own faces are "optional" and can stay on the fallback: site.css has the same files as "swap".
const FRAME = `html, body { margin: 0; padding: 0; background: none !important; }
.pass-shot { position: fixed; inset: 0 auto auto 0; margin: 0; --pass-display: "Sofia Sans Semi Condensed"; --pass-text: "Sofia Sans"; }`;

export function pickPictures(names) {
  const bad = names.filter((n) => !PICTURES[n]);
  if (bad.length) throw new Error(`unknown picture: ${bad.join(', ')} (known: ${Object.keys(PICTURES).join(', ')})`);
  return names.length ? names : Object.keys(PICTURES);
}

export async function shootPass(browser, base, { width, html, css }) {
  const ctx = await browser.newContext({ viewport: { width, height: 600 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce' });
  try {
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'load' });
    const height = await page.evaluate(async ({ html, css, width }) => {
      await Promise.all([...document.fonts].map((face) => face.load()));
      const ticket = document.createElement('div');
      // The variables of .pass-bar without the box of .pass-box: here the picture's width decides.
      ticket.className = 'pass pass-bar pass-shot';
      ticket.style.width = `${width}px`;
      ticket.innerHTML = html;
      document.body.replaceChildren(ticket);
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
      await Promise.all([...ticket.querySelectorAll('img')].map((picture) => picture.decode()));
      return ticket.getBoundingClientRect().height;
    }, { html: html(), css: FRAME + css, width });
    return await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height: Math.round(height) } });
  } finally {
    await ctx.close();
  }
}

async function main(names) {
  const site = await startSite(0);
  try {
    const browser = await loadPlaywright().chromium.launch();
    try {
      for (const name of pickPictures(names)) {
        await writeFile(path.join(DOCS_DIR, PICTURES[name].file), await shootPass(browser, `http://127.0.0.1:${site.port}/`, PICTURES[name]));
        console.log(PICTURES[name].file);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
