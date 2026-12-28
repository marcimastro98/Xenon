// The site's Bit page (docs/bit.html): the Bit square with the card of who is touched (docs/bit-square/; its
// life is in site-bit-square.test.mjs), then how a Bit gets on it, the wardrobe and the shop. Every name as text.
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
    assert.ok(dict[l]['bit.how.p1'].includes(`<strong>${label}</strong>`), `${l}: ${label}`);
  }
});

test('the wardrobe: a made-up Bit for each way, the app\'s words, and the way to support', () => {
  const WEAR = read('docs', 'bit-wear.js');
  assert.ok(PAGE.indexOf('<script src="/create/bit-kit.js" defer>') < PAGE.indexOf('<script src="/bit-wear.js" defer>'));
  assert.deepEqual([...PAGE.matchAll(/class="bitp-way-pic" data-way="(\w+)"/g)].map((m) => m[1]), ['supporter', 'shop', 'free']);
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) assert.ok(!WEAR.includes(bad), bad);
  assert.match(WEAR, /fetch\(HUB \+ '\/bit\/items', \{ credentials: 'omit', signal: ctl\.signal \}\)/);
  const seeds = Object.values(vm.runInNewContext(`(${/const SEEDS = (\{[^}]+\});/.exec(WEAR)[1]})`));
  assert.equal(new Set(seeds).size, 3);
  for (const s of seeds) assert.match(s, /^[0-9a-f]{16}$/);
  // Each way is named as the app's wardrobe tab names it, so the page and the app agree.
  const dict = JSON.parse(read('tools', 'i18n', 'bit.json'));
  const word = (l, key) => new RegExp(`\n {2}${key}: '([^']+)'`).exec(read('server', 'js', 'i18n', `${l}.js`))[1];
  for (const l of LANGS) {
    assert.equal(dict[l]['bit.wear.sup.h'], word(l, 'mybit_group_supporter'), l);
    assert.equal(dict[l]['bit.wear.shop.h'], word(l, 'mybit_group_shop'), l);
    assert.equal(dict[l]['bit.wear.free.h'], word(l, 'mybit_tab_free'), l);
    const page = l === 'en' ? PAGE : read('docs', l, 'bit.html');
    const to = l === 'en' ? '/#support' : `/${l}/#support`;
    assert.ok(page.includes(`<a class="bitp-way-key" href="${to}" data-track="support_section" data-track-location="bit_wardrobe"`), l);
  }
  // The home's supporters section points here, in each language's own copy of the page.
  const home = read('docs', 'index.html');
  const lines = [...home.matchAll(/\n {4}"sup\.bit": "(.+)",?\n/g)].map((m) => m[1]);
  assert.equal(lines.length, LANGS.length);
  for (const l of LANGS) assert.ok(lines.some((t) => t.includes(`href=\\"${l === 'en' ? '' : `/${l}`}/bit.html#wardrobe\\"`)), l);
});

test('the wardrobe\'s Bits try on their way\'s items, the hub\'s too, and only while on screen', async () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('docs', 'create', 'bit-kit.js'), ctx);
  const ways = ['supporter', 'shop', 'free'];
  const section = {};
  const pics = ways.map((way) => ({ dataset: { way }, kids: [], replaceChildren(...k) { this.kids = k; }, closest: () => section }));
  let tick = null;
  let seen = null;
  const beanie = ctx.Xenon.bitWardrobe.item('beanie');
  const feed = [{ id: 'testCrown', slot: beanie.slot, source: 'supporter', month: '2026-12', layers: beanie.layers }, { id: 'bad id', source: 'supporter' }];
  let answer;
  const fed = new Promise((r) => { answer = r; });
  Object.assign(ctx, {
    window: ctx,
    document: { visibilityState: 'visible', querySelectorAll: () => pics, addEventListener() {} },
    matchMedia: () => ({ matches: false }),
    Image: class { constructor(w, h) { this.width = w; this.height = h; this.src = ''; } },
    IntersectionObserver: class { constructor(cb) { seen = cb; } observe() {} },
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval: () => { tick = null; },
    setTimeout: () => 0,
    clearTimeout() {},
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    fetch: async () => { setImmediate(answer); return { json: async () => ({ ok: true, items: feed }) }; },
  });
  vm.runInContext(read('docs', 'bit-wear.js'), ctx);
  const src = () => pics.map((p) => p.kids[0].src);
  const first = src();
  for (const s of first) assert.match(s, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  assert.equal(new Set(first).size, 3, 'three Bits that look nothing alike');
  assert.equal(tick, null, 'nothing turns before the section is on screen');
  seen([{ isIntersecting: true }]);
  assert.equal(typeof tick, 'function');
  tick();
  const next = src();
  assert.equal(next[0], first[0], 'no supporters\' item yet: that Bit holds still');
  assert.notEqual(next[1], first[1], 'the shop\'s Bit tries the next item on');
  await fed;
  await new Promise((r) => setImmediate(r));
  assert.ok(ctx.Xenon.bitWardrobe.item('testCrown'), 'the hub\'s item, checked by the wardrobe');
  assert.equal(ctx.Xenon.bitWardrobe.item('bad id'), null, 'what fails the check is left out');
  assert.notEqual(src()[0], first[0], 'the supporters\' Bit wears it');
  seen([{ isIntersecting: false }]);
  assert.equal(tick, null, 'off screen it stops');
});
