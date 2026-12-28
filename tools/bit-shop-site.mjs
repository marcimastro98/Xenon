// The shop on the Bit page (docs/bit.html#shop): one button per item the shop sells, with its
// name and price, on the shelf of its place, drawn by docs/bit-square/goods.js; and the items' names in the site's
// languages, taken from the app's own words (server/js/i18n/<lang>.js, mybit_item_<id>), so the
// site and the app call each thing the same. The Bit square of the same page needs the name of
// everything a Bit can wear, in the language of the page: docs/bit-square/item-names.js.
// Run after the shop changes (packages/core/src/bit-wardrobe.js), then build-page-langs.mjs:
//   node tools/bit-shop-site.mjs            writes docs/bit.html, tools/i18n/bit.json and the square's names
//   node tools/bit-shop-site.mjs --check    lists what is out of date (server/test/bit-shop-site.test.mjs)

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const wardrobe = require('../packages/core/src/bit-wardrobe.js');
const tables = require('../server/app-strings/tables.js');
const PAGE = path.join(ROOT, 'docs', 'bit.html');
const DICT = path.join(ROOT, 'tools', 'i18n', 'bit.json');
const NAMES = path.join(ROOT, 'docs', 'bit-square', 'item-names.js');
const OPEN = '<!-- xenon:bit-shop -->';
const CLOSE = '<!-- /xenon:bit-shop -->';
const KEY = 'bit.item.';

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** What the shop sells, cheapest first, then by place on the body. A move is left out: a still cannot show a teleport. */
export function shopItems(W = wardrobe) {
  return W.ITEMS.filter((it) => it.source === 'shop' && it.offered !== false && it.slot !== 'move')
    .sort((a, b) => a.price - b.price || W.SLOTS.indexOf(a.slot) - W.SLOTS.indexOf(b.slot));
}

/** The item's name in one language, as the app says it; null when the app has none. */
function nameIn(words, id) {
  const name = words[`mybit_item_${id}`];
  return typeof name === 'string' && name.trim() ? name : null;
}

// The shelves of the shop, by where a thing goes on a Bit, each with its name's key and its English.
const SHELVES = [
  { id: 'head', name: 'On its head', slots: ['head'] },
  { id: 'body', name: 'On its body', slots: ['face', 'neck', 'back'] },
  { id: 'hands', name: 'In hand and on foot', slots: ['hand', 'feet', 'ride'] },
];

function itemHtml(it, english) {
  const id = escapeHtml(it.id);
  return `            <li><button type="button" class="rm-item" data-item="${id}" aria-pressed="false">`
    + `<span class="rm-item-pic"></span><b data-i18n="${KEY}${id}">${escapeHtml(nameIn(english, it.id) || it.id)}</b>`
    + `<span class="rm-price"><img src="/images/brand/spark.svg" width="14" height="14" alt="Sparks" data-i18n-alt="bit.sparks">${it.price}</span></button></li>`;
}

export function listHtml(items, english) {
  const shelves = SHELVES.flatMap(({ id, name, slots }) => [
    '        <section class="rm-shelf">',
    `          <h3 data-i18n="rm.${id}">${name}</h3>`,
    `          <ul data-shelf="${id}">`,
    ...items.filter((it) => slots.includes(it.slot)).map((it) => itemHtml(it, english)),
    '          </ul>',
    '        </section>',
  ]);
  return [OPEN, ...shelves, `      ${CLOSE}`].join('\n');
}

/** The page with the list written between its markers; throws when the markers are missing. */
export function pageWith(page, list) {
  const at = page.indexOf(OPEN);
  const end = page.indexOf(CLOSE);
  if (at < 0 || end < at) throw new Error(`docs/bit.html has no ${OPEN} ... ${CLOSE}`);
  return page.slice(0, at) + list + page.slice(end + CLOSE.length);
}

/** The dictionary with every item's name in every language the app has it in; old item keys go. */
export function dictWith(dict, items, wordsOf) {
  const out = {};
  for (const [lang, entries] of Object.entries(dict)) {
    const kept = Object.fromEntries(Object.entries(entries).filter(([k]) => !k.startsWith(KEY)));
    const words = wordsOf(lang);
    for (const it of items) {
      const name = nameIn(words, it.id);
      if (name) kept[KEY + it.id] = name;
    }
    out[lang] = kept;
  }
  return out;
}

/** The square's script with the name of every item, language by language. */
export function namesScript(langs, items, wordsOf) {
  const table = langs.map((lang) => {
    const words = wordsOf(lang);
    const names = Object.fromEntries(items.map((it) => [it.id, nameIn(words, it.id)]).filter(([, name]) => name));
    return `  ${lang}: ${JSON.stringify(names)},`;
  });
  return `// docs/bit-square/item-names.js: what a Bit can wear, named as in the app (server/js/i18n, mybit_item_*).
// Written by node tools/bit-shop-site.mjs: not by hand.
(window.BitSquare ||= {}).itemNames = Object.freeze({
${table.join('\n')}
});
`;
}

function build() {
  const items = shopItems();
  const english = tables.parse(readFileSync(tables.fileOf('en'), 'utf8'), 'en');
  const wordsOf = (lang) => (lang === 'en' ? english : tables.parse(readFileSync(tables.fileOf(lang), 'utf8'), lang));
  const page = readFileSync(PAGE, 'utf8');
  const dict = JSON.parse(readFileSync(DICT, 'utf8'));
  return {
    page: [page, pageWith(page, listHtml(items, english))],
    dict: [JSON.stringify(dict, null, 2) + '\n', JSON.stringify(dictWith(dict, items, wordsOf), null, 2) + '\n'],
    names: [existsSync(NAMES) ? readFileSync(NAMES, 'utf8') : '', namesScript(Object.keys(dict), wardrobe.ITEMS, wordsOf)],
  };
}

/** @returns {string[]} the files that are out of date */
export function check() {
  const built = build();
  return [['docs/bit.html', built.page], ['tools/i18n/bit.json', built.dict], ['docs/bit-square/item-names.js', built.names]].filter(([, [now, want]]) => now !== want).map(([file]) => file);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const stale = check();
    console.log(stale.length ? `out of date: ${stale.join(', ')} (node tools/bit-shop-site.mjs)` : 'the shop on the Bit page is up to date');
    process.exitCode = stale.length ? 1 : 0;
  } else {
    const built = build();
    writeFileSync(PAGE, built.page[1]);
    writeFileSync(DICT, built.dict[1]);
    writeFileSync(NAMES, built.names[1]);
    console.log(`${shopItems().length} items on docs/bit.html#shop`);
  }
}
