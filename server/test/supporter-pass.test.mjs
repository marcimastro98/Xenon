// The supporter pass (js/store-supporters/supporter-pass.js): the picture every invitation to
// support Xenon shares, and what a supporter gets beside it. What these tests hold:
//  - every place that asks draws this pass and never one of its own;
//  - the free week never promises what it does not open: no Sparks, and Lyrics as its one widget;
//  - the pass wears what is true here: the person's own Bit, or the heart with Bit switched off;
//  - the drops are the Store's own pictures, only those the pass opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { textsOf } from './i18n-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const { rowsFor, newest, daysIn, longestWord } = require('../js/store-supporters/supporter-pass.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SRC = read('js/store-supporters/supporter-pass.js');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

test('what they were looking at comes first, and the free week has no Sparks', () => {
  assert.deepEqual(rowsFor('settings'), ['widgets', 'drops', 'sparks']);
  assert.deepEqual(rowsFor('store-locked'), ['drops', 'widgets', 'sparks']);
  assert.deepEqual(rowsFor('import'), ['drops', 'widgets', 'sparks']);
  for (const from of ['ai', 'sparks-shop', 'welcome-end']) assert.deepEqual(rowsFor(from), ['sparks', 'widgets', 'drops'], from);
  assert.deepEqual(rowsFor(undefined), ['widgets', 'drops', 'sparks']);
  for (const from of ['settings', 'store-locked', 'ai', '']) assert.ok(!rowsFor(from, true).includes('sparks'), from + ': not in the free week');
});

test('only drops with a picture that the pass opens are shown, the newest first', () => {
  const entries = [
    { id: 'old', shots: 1, locked: true, addedAt: '2026-01-01' },
    { id: 'new', shots: 2, supportersOnly: true, addedAt: '2026-12-01' },
    { id: 'free', shots: 1, addedAt: '2026-12-20' },
    { id: 'no-picture', shots: 0, locked: true, addedAt: '2026-12-21' },
    { id: 'limited', shots: 1, locked: true, limited: true, addedAt: '2026-12-22' },
    { id: 'for-sparks', shots: 1, locked: true, sparks: 300, addedAt: '2026-12-23' },
    { id: 'both', shots: 1, supportersOnly: true, sparks: 300, addedAt: '2026-06-01' },
    null,
  ];
  assert.deepEqual(newest(entries).map((e) => e.id), ['new', 'both', 'old']);
  assert.deepEqual(newest('not a list'), []);
});

test('a name is sized on the longest piece a line cannot break', () => {
  assert.equal(longestWord('Pixel'), 5);
  assert.equal(longestWord('Pass sostenitore'), 'sostenitore'.length);
  assert.equal(longestWord('Unterst\u00fctzer-Pass'), 'Unterst\u00fctzer-'.length, 'the hyphen stays on the line it ends');
  assert.equal(longestWord(''), 1);
});

test('the seven days are written in every language, the number apart', () => {
  assert.deepEqual(daysIn(7, 'it'), { number: '7', word: 'giorni' });
  for (const code of LANGS) {
    const { number, word } = daysIn(7, code);
    assert.equal(number, '7', code);
    assert.ok(word && !/\d/.test(word), code + ': ' + word);
  }
});

const CORE = { constants: require('../../packages/core/src/constants.js'), format: require('../../packages/core/src/format.js') };

function load({ bitOn = true, bit = null, catalog = null, lang = 'en', core = CORE } = {}) {
  const { document } = makeDom();
  const window = {
    t: (key) => ({ pass_name: 'Supporter pass', mybit_number: 'No. {n}', support_sheet_either: '{year} a year or {month} a month' }[key] || key),
    Xenon: core,
    BitAiSwitch: { isOn: () => bitOn },
    BitApp: {
      state: () => bit, dressed: (worn) => ({ worn }),
      showIcon: (host) => host.append(document.createElement('svg')),
    },
    BitWardrobe: { figure: () => document.createElement('svg') },
    CommunityGallery: { shotUrl: (id, n, type) => `/shots/${id}-${n}.${type}` },
  };
  const fetch = async () => { if (!catalog) throw new Error('offline'); return { json: async () => ({ entries: catalog }) }; };
  vm.runInNewContext(SRC, { window, document, fetch, lang, Intl, SERVER: '' });
  return { P: window.SupporterPass, document };
}
const textsIn = (root, sel) => root.querySelectorAll(sel).map((n) => n.textContent);

test('the pass carries the person\'s own Bit, its name and its number', () => {
  const named = load({ bit: { hatched: true, name: 'Pixel', number: 1204 } }).P.pass();
  assert.equal(named.className, 'spass is-offer');
  assert.deepEqual(textsIn(named, '.spass-kind'), ['Supporter pass']);
  assert.deepEqual(textsIn(named, '.spass-name'), ['Pixel']);
  assert.deepEqual(textsIn(load({ bit: { hatched: true, number: 1204 } }).P.pass(), '.spass-name'), ['No. 1,204']);
  const unborn = load({ bit: { hatched: false, name: 'x' } }).P.pass();
  assert.deepEqual(textsIn(unborn, '.spass-name'), ['Supporter pass'], 'no Bit yet: the pass has its own name');
  assert.deepEqual(textsIn(unborn, '.spass-kind'), [], 'said once');
});

test('with Bit switched off the pass keeps its heart and names nobody', () => {
  const pass = load({ bitOn: false, bit: { hatched: true, name: 'Pixel' } }).P.pass();
  assert.deepEqual(textsIn(pass, '.spass-name'), ['Supporter pass']);
  assert.equal(pass.querySelector('.spass-who').classList.contains('spass-heart'), true);
});

test('its stub says which pass it is: the heart, seven days, or torn off', () => {
  const { P } = load({ lang: 'it' });
  assert.equal(P.pass('offer').querySelectorAll('.spass-stub .spass-heart').length, 1);
  assert.equal(P.pass('week').querySelector('.spass-stub').textContent, '7giorni');
  assert.equal(P.pass('over').querySelector('.spass-stub'), null);
});

test('each thing a supporter gets stands beside its picture', async () => {
  const drops = [{ id: 'a', shots: 1, locked: true, addedAt: '2026-12-01' }, { id: 'b', shots: 1, locked: true, addedAt: '2026-11-01' }];
  const { P } = load({ catalog: drops });
  const list = P.gets('settings');
  await settle();
  assert.deepEqual(textsIn(list, 'li'), ['support_sheet_perk_widgets', 'support_sheet_perk_store', 'support_perk_sparks']);
  assert.equal(list.querySelector('.is-widgets img').src, 'assets/tile-previews/lyrics.webp');
  assert.deepEqual(list.querySelectorAll('.is-drops img').map((i) => i.src), ['/shots/a-1.webp', '/shots/b-1.webp']);
  assert.ok(list.querySelectorAll('img').every((i) => i.alt === ''), 'the words beside them say it');
  assert.equal(P.gets('devclean').querySelector('.is-widgets img').src, 'assets/tile-previews/devclean.webp', 'the widget they were looking at');
  const offline = load().P.gets('settings');
  await settle();
  assert.equal(offline.querySelectorAll('.is-drops .spass-heart').length, 1, 'no Store: the heart stays');
});

test('the free week shows Lyrics and the drops, never the cleanup it does not open', async () => {
  const { P } = load();
  for (const source of ['settings', 'devclean', 'ai']) {
    const list = P.gets(source, { week: true });
    await settle();
    assert.deepEqual(textsIn(list, 'li').sort(), ['lyrics_pitch_lead', 'support_sheet_perk_store'], source);
    assert.equal(list.querySelector('.is-widgets img').src, 'assets/tile-previews/lyrics.webp', source);
  }
});

// One look for every invitation: a place that asks draws this pass, or its small form.
test('every place that asks draws this pass', () => {
  const asks = {
    'js/store-supporters/support-sheet.js': /P\.pass\('offer'\), P\.gets\(/,
    'js/store-supporters/support-card.js': /P\.pass\('offer'\), P\.gets\('app-ask'\)/,
    'js/usage-marks/usage-marks.js': /SupporterPass\.pass\('offer'\), window\.SupporterPass\.gets\(OFFER\)/,
    'js/store-supporters/support-appeal.js': /SupporterPass\.pass\('offer'\)/,
    'js/store-supporters/trial-sheet.js': /SupporterPass\.pass\('week'\), window\.SupporterPass\.gets\(source, \{ week: true \}\)/,
    'js/store-supporters/trial-pass-ui.js': /pass\('over'\)/,
    'js/store-supporters/bit-trial-end.js': /P\.pass\('offer'\)/,
    'js/store-supporters/sparks-store.js': /SupporterPass\.pass\('offer'\)/,
    'js/store-catalog/buy-sheet-parts.js': /P\.pass\('offer'\)/,
    'js/community-gallery/community-gallery.js': /offerBand\(window\.SupporterPass\.pass\('offer'\)/,
    'js/ai/ai-xenon-settings.js': /SupporterPass\.pass\('offer'\)/,
    'js/presets/preset-share.js': /SupporterPass\??\.icon\(\)/,
  };
  for (const [file, draws] of Object.entries(asks)) assert.match(read(file), draws, file);
  const html = read('index.html');
  assert.ok(html.indexOf('js/store-supporters/supporter-pass.js') > 0);
  // An answer can land while the page is still loading its scripts: the pass is there before anything that draws one.
  const users = ['js/alerts/toast.js', 'js/ai/ai-xenon-settings.js', 'js/media/media-lyrics.js', 'js/custom-widget/custom-widget.js', 'js/store-supporters/support-sheet.js'];
  for (const user of users) assert.ok(html.indexOf('js/store-supporters/supporter-pass.js') < html.indexOf(`src="${user}"`), `before ${user}`);
});

test('a key says what it does, with its price or its terms small under it', () => {
  const { P, document } = load();
  const button = (text) => Object.assign(document.createElement('button'), { textContent: text });
  const join = P.key(button('Become a supporter'), P.price());
  assert.equal(join.className, 'spass-key');
  assert.equal(join.querySelector('small').textContent, '50\u00a0USD a year or 5\u00a0USD a month', 'the year first, from the one constant, written like every other amount');
  assert.equal(P.key(button('I have a code')).querySelector('small'), null, 'nothing to say, nothing under it');
  assert.equal(load({ core: {} }).P.price(), '', 'a page without the prices names none');
});

test('the code form of a locked tile: a field with its label, the key that saves, the way back', () => {
  const { P } = load();
  const did = [];
  const make = (s = {}) => P.codeForm({ main: 'tile-main', quiet: 'tile-quiet' }, {
    draft: 'XS-', busy: false, onType: (text) => did.push(text), onSave: () => did.push('save'), onCancel: () => did.push('back'), ...s,
  });
  const form = make();
  const [label, save, cancel] = form.children;
  const input = label.querySelector('input');
  assert.equal(label.tag, 'label', 'a label on screen, not only a placeholder');
  assert.equal(input.className, 'spass-field');
  assert.equal(input.value, 'XS-', 'what was typed is kept when the tile is drawn again');
  assert.deepEqual([save.className, save.type, cancel.className, cancel.type], ['tile-main spass-key', 'submit', 'tile-quiet', 'button']);
  input.value = 'XS-1';
  input.dispatchEvent({ type: 'input' });
  form.dispatchEvent({ type: 'submit', preventDefault() { did.push('stays'); } });
  cancel.click();
  assert.deepEqual(did, ['XS-1', 'stays', 'save', 'back']);
  assert.ok(make({ busy: true }).querySelectorAll('input, button').every((n) => n.disabled), 'one attempt at a time');
});

// Joining is one thing: wherever it is offered its key reads the same, and so does the sheet it opens.
test('the keys that join read the same everywhere, in every language', () => {
  const byLang = (key) => Object.fromEntries(textsOf(key));
  const join = byLang('trial_support');
  for (const key of ['gallery_supporters_join', 'devclean_join', 'support_sheet_title']) assert.deepEqual(byLang(key), join, key);
  assert.equal(new Set(Object.values(join)).size, LANGS.length, 'each language has its own words');
});

test('its words are in all 11 languages, and short', () => {
  for (const key of ['pass_name', 'support_sheet_perk_widgets', 'support_sheet_perk_store', 'support_perk_sparks', 'support_sheet_also', 'lyrics_pitch_lead', 'mybit_band_title']) {
    const texts = textsOf(key);
    assert.equal(texts.length, LANGS.length, key);
    for (const [code, text] of texts) {
      assert.doesNotMatch(text, /[—–]/, `${key} ${code}`);
      assert.ok(text.length <= 110, `${key} ${code} is a line, not a paragraph: ${text.length}`);
    }
  }
});

test('the pass is still for who asked for less motion, and with a window frozen or a game on', () => {
  const css = read('components/SupporterPass/SupporterPass.css');
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /animation[^;]*\binfinite\b/, 'it plays a few times, then rests');
  assert.doesNotMatch(SRC, /innerHTML|insertAdjacentHTML/);
});
