// The shop on the site's Bit page (docs/bit.html#shop, docs/bit-shop.js, tools/bit-shop-site.mjs):
// every item the shop sells, at the app's price and under the app's name in each site language,
// drawn on a made-up Bit as a picture, never as markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, dictWith, listHtml, pageWith, shopItems } from '../../tools/bit-shop-site.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const wardrobe = createRequire(import.meta.url)('../../packages/core/src/bit-wardrobe.js');
const PAGE = read('docs', 'bit.html');
const JS = read('docs', 'bit-shop.js');

test('the page and its words are what the shop sells now', () => {
  assert.deepEqual(check(), []);
});

test('every shop item is listed once, cheapest first, at its price; no move, nothing from another shelf', () => {
  const items = shopItems();
  const want = wardrobe.ITEMS.filter((it) => it.source === 'shop' && it.slot !== 'move').map((it) => it.id).sort();
  assert.deepEqual(items.map((it) => it.id).sort(), want);
  for (let i = 1; i < items.length; i++) assert.ok(items[i - 1].price <= items[i].price, items[i].id);
  for (const it of items) {
    const row = PAGE.match(new RegExp(`data-item="${it.id}"[^\n]*`));
    assert.ok(row, it.id);
    assert.match(row[0], new RegExp(`data-i18n="bit\.item\.${it.id}"`));
    assert.match(row[0], new RegExp(`>${it.price}</span></button>`));
  }
});

test('each site language names every item as the app does', () => {
  const dict = JSON.parse(read('tools', 'i18n', 'bit.json'));
  const words = (l) => read('server', 'js', 'i18n', `${l}.js`);
  for (const [lang, entries] of Object.entries(dict)) {
    for (const it of shopItems()) {
      const name = entries[`bit.item.${it.id}`];
      assert.ok(name, `${lang} ${it.id}`);
      assert.ok(words(lang).includes(`mybit_item_${it.id}: '${name.replace(/'/g, "\'")}'`), `${lang} ${it.id}`);
    }
    for (const key of ['bit.h.shop', 'bit.shop.p', 'bit.shop.other', 'bit.sparks']) assert.ok(entries[key], `${lang} ${key}`);
  }
  for (const l of ['it', 'es', 'fr', 'ja', 'ko', 'zh']) {
    const name = dict[l]['bit.item.guitar'];
    assert.ok(read('docs', l, 'bit.html').includes(`data-i18n="bit.item.guitar">${name}<`), l);
  }
});

test('the builder escapes, keeps its markers and drops names of items gone from the shop', () => {
  const html = listHtml([{ id: 'x"<y', price: 5 }], { 'mybit_item_x"<y': 'A & B' });
  assert.ok(html.includes('data-item="x&quot;&lt;y"') && html.includes('>A &amp; B<'));
  assert.throws(() => pageWith('<p>no markers</p>', html), /no <!-- xenon:bit-shop -->/);
  const out = dictWith({ en: { 'bit.h.shop': 'Shop', 'bit.item.gone': 'Old' } }, [{ id: 'cap' }], () => ({ mybit_item_cap: 'Cap' }));
  assert.deepEqual(out, { en: { 'bit.h.shop': 'Shop', 'bit.item.cap': 'Cap' } });
});

test('the script loads after the kit and draws pictures, never markup', () => {
  const kit = PAGE.indexOf('<script src="/create/bit-kit.js" defer>');
  assert.ok(kit > 0 && kit < PAGE.indexOf('<script src="/bit-shop.js" defer>'));
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'fetch(']) {
    assert.ok(!JS.includes(bad), bad);
  }
  assert.match(JS, /'data:image\/svg\+xml;charset=utf-8,' \+ encodeURIComponent\(svg\)/);
  assert.match(JS, /nameEl\.textContent = /);
  assert.match(JS, /b\.setAttribute\('aria-pressed', String\(b === btn\)\)/);
  assert.match(JS, /crypto\.getRandomValues/);
});
