// The site's Bit page (docs/bit.html): the Bit square with the card of who is touched (docs/bit-square/; its
// life is in site-bit-square.test.mjs), then the rooms under it (the shop is in site-bit-rooms.test.mjs). Every name as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { LANG_PAGES } from '../../tools/lang-pages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const PAGE = read('docs', 'bit.html');
const LANGS = ['en', 'es', 'fr', 'it', 'ja', 'ko', 'zh'];
const pageOf = (l) => (l === 'en' ? PAGE : read('docs', l, 'bit.html'));
const FILES = readdirSync(join(root, 'docs', 'bit-square')).filter((f) => f.endsWith('.js'));

test('the page is in every list of pages, and loads the engine and then every file of the square, once', () => {
  assert.ok(LANG_PAGES.some((p) => p.page === 'bit.html' && p.dict === 'bit'));
  assert.match(read('tools', 'build-seo.mjs'), /loc: '\/bit\.html'/);
  assert.match(read('docs', 'sitemap.xml'), /<loc>https:\/\/xenon-app\.com\/bit\.html<\/loc>/);
  for (const l of LANGS) {
    const html = pageOf(l);
    assert.match(html, new RegExp(`<html lang="${l}"`), l);
    assert.match(html, /<link rel="stylesheet" href="\/bit-square\/square\.css">/);
    const kit = html.indexOf('<script src="/create/bit-kit.js" defer>');
    const loaded = [...html.matchAll(/<script src="\/bit-square\/([\w-]+\.js)" defer><\/script>/g)];
    assert.ok(kit > 0 && loaded.every((m) => m.index > kit), l);
    assert.deepEqual(loaded.map((m) => m[1]).sort(), [...FILES].sort(), l);
    assert.equal(loaded.at(-1)[1], 'page.js', 'it starts when all the rest is there');
  }
});

test('names go in as text and every Bit is drawn as nodes or pictures, never as markup', () => {
  for (const file of FILES) {
    const js = read('docs', 'bit-square', file);
    for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) assert.ok(!js.includes(bad), `${file}: ${bad}`);
    if (file !== 'hub.js') assert.doesNotMatch(js, /\bfetch\(|https:\/\//, `${file}: the hub is read in hub.js only`);
  }
});

test('what the scripts look for is on the page, in every language', () => {
  const asked = new Set(FILES.flatMap((f) => [...read('docs', 'bit-square', f).matchAll(/(?:\$|getElementById|fill)\('(sq-[\w-]+)'/g)].map((m) => m[1])));
  assert.ok(asked.size > 15);
  for (const l of LANGS) for (const id of asked) assert.ok(pageOf(l).includes(`id="${id}"`), `${l}: ${id}`);
});

test('an address with a number opens that Bit; the anchors of the page keep their place', () => {
  const js = read('docs', 'bit-square', 'page.js');
  const hash = vm.runInNewContext(/const HASH = (\/.+\/);/.exec(js)[1]);
  assert.equal(hash.exec('#1284')[1], '1284', 'the app\'s link and its QR code');
  for (const other of ['', '#shop', '#wardrobe', '#0', '#12a', '#1234567890']) assert.equal(hash.exec(other), null, other);
  for (const id of ['every', 'share', 'wardrobe', 'shop']) assert.ok(PAGE.includes(`id="${id}"`), id);
});

test('the page says what it shows and how a Bit gets on it, in every language', () => {
  const dict = JSON.parse(read('tools', 'i18n', 'bit.json'));
  const keys = Object.keys(dict.en).sort();
  for (const l of LANGS) assert.deepEqual(Object.keys(dict[l]).sort(), keys, l);
  // The switch is named as the app names it (mybit_site), so a person finds it.
  const app = { en: 'en', es: 'es', fr: 'fr', it: 'it', ja: 'ja', ko: 'ko', zh: 'zh' };
  for (const [l, code] of Object.entries(app)) {
    const label = /\n {2}mybit_site: '([^']+)'/.exec(read('server', 'js', 'i18n', `${code}.js`))[1];
    const room = /\n {2}mybit_pocket_room: '([^']+)'/.exec(read('server', 'js', 'i18n', `${code}.js`))[1];
    assert.ok(dict[l]['rm.out.2'].includes(`<strong>${room}</strong>`), `${l}: ${room}`);
    assert.ok(dict[l]['rm.out.3'].includes(`<strong>${label}</strong>`), `${l}: ${label}`);
  }
});

test('the rooms under the square: the app\'s words on the shelves, and the way to support', () => {
  const dict = JSON.parse(read('tools', 'i18n', 'bit.json'));
  const word = (l, key) => new RegExp(`\\n {2}${key}: '([^']+)'`).exec(read('server', 'js', 'i18n', `${l}.js`))[1];
  for (const l of LANGS) {
    assert.equal(dict[l]['bit.wear.sup.h'], word(l, 'mybit_group_supporter'), l);
    assert.equal(dict[l]['bit.wear.free.h'], word(l, 'mybit_tab_free'), l);
    assert.equal(dict[l]['rm.lab.go'], word(l, 'mybit_hatch'), `${l}: a Bit is born as in the app, out of its computer`);
    const page = pageOf(l);
    const to = l === 'en' ? '/#support' : `/${l}/#support`;
    assert.ok(page.includes(`<a class="sq-key" href="${to}" data-track="support_section" data-track-location="bit_wardrobe"`), l);
    assert.match(page, /<link rel="stylesheet" href="\/bit-square\/rooms\.css">/, l);
    for (const id of ['shop', 'lab', 'share']) assert.equal(page.split(`id="${id}"`).length, 2, `${l}: ${id}`);
    for (const shelf of ['head', 'body', 'hands', 'supporters', 'free']) assert.ok(page.includes(`data-shelf="${shelf}"`), `${l}: ${shelf}`);
  }
  // The home's supporters section points here, in each language's own copy of the page.
  const home = read('docs', 'index.html');
  const lines = [...home.matchAll(/\n {4}"sup\.bit": "(.+)",?\n/g)].map((m) => m[1]);
  assert.equal(lines.length, LANGS.length);
  for (const l of LANGS) assert.ok(lines.some((t) => t.includes(`href=\\"${l === 'en' ? '' : `/${l}`}/bit.html#wardrobe\\"`)), l);
});
