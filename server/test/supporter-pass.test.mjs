// The supporter pass (js/store-supporters/supporter-pass.js): the gold ticket that is the key of every
// invitation to support Xenon, and the three short lines that say what it holds. What these tests hold:
//  - every place that asks draws this ticket and never a key of its own;
//  - the free week never promises what it does not open: no Sparks, and no Developer cleanup;
//  - the person's own Bit stands on the ticket, nobody with Bit switched off.
// What the pass shows on its screen is in pass-show.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { textsOf } from './i18n-source.mjs';
import { makeDom } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const { daysIn, longestWord, FACTS } = require('../js/store-supporters/supporter-pass.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SRC = read('js/store-supporters/supporter-pass.js');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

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

const WORDS = { support_sheet_either: '{year} a year or {month} a month', pass_get_sparks: '{n} Sparks a month' };

function load({ bitOn = true, bit = null, item = null, app = true, lang = 'en', core = CORE, store = { MONTHLY: 300 } } = {}) {
  const { document } = makeDom();
  const svg = () => { const n = document.createElement('svg'); n.setAttribute('viewBox', '-3 -5 18 16'); return n; };
  const dressed = [];
  const window = {
    t: (key) => WORDS[key] || key,
    Xenon: { ...core, bitWardrobe: { addItems() {}, ITEMS: [] } },
    SparksStore: store,
    BitAiSwitch: { isOn: () => bitOn },
    ...(app ? {
      BitApp: { state: () => bit, dressed: (worn) => { dressed.push([...worn]); return { worn }; }, showIcon: (host) => host.append(svg()) },
      BitWardrobe: { figure: svg }, BitStoreBand: { current: () => item }, BitKeep: {},
    } : {}),
  };
  vm.runInNewContext(SRC, { window, document, lang, Intl });
  return { P: window.SupporterPass, document, dressed };
}
const keyWith = (document, text = 'Become a supporter') => Object.assign(document.createElement('button'), { textContent: text });
const textsIn = (root, sel) => root.querySelectorAll(sel).map((n) => n.textContent);

test('a ticket says what it does, with its price or its terms small under it', () => {
  const { P, document } = load();
  const node = keyWith(document);
  const join = P.ticket(node, { terms: P.price() });
  assert.equal(join, node, 'the button or the link itself: what it does stays on it');
  assert.equal(join.className, 'spass-ticket is-offer has-bit');
  assert.deepEqual(textsIn(join, '.spass-main > b'), ['Become a supporter']);
  assert.deepEqual(textsIn(join, '.spass-main > small'), ['50\u00a0USD a year or 5\u00a0USD a month']);
  assert.ok(P.ticket(keyWith(document), { small: true }).classList.contains('is-small'));
  assert.equal(join.querySelector('b').style.getPropertyValue('--longest'), String('supporter'.length), 'sized so that no word breaks');
});

test('its stub says which pass it is: the heart, seven days, and torn off once they run', () => {
  const { P, document } = load({ lang: 'it' });
  const stub = (kind) => P.ticket(keyWith(document), { kind }).querySelector('.spass-stub');
  assert.equal(stub('offer').querySelectorAll('.spass-heart').length, 1);
  assert.equal(stub('offer').textContent, '');
  assert.equal(stub('week').textContent, '7giorni');
  for (const kind of ['offer', 'week', 'on']) assert.equal(stub(kind).getAttribute('aria-hidden'), 'true', kind + ': the key already says it');
  const css = read('components/SupporterPass/SupporterPass.css');
  assert.match(css, /\.spass-ticket\.is-on > \.spass-stub \{ visibility: hidden; \}/);
});

test('the person\'s own Bit stands on it, in this month\'s item', () => {
  const mine = { hatched: true, worn: ['scarf'], items: [] };
  const on = (o, ticket) => {
    const page = load(o);
    return { ...page, node: page.P.ticket(keyWith(page.document), ticket) };
  };
  assert.deepEqual(on({ bit: mine, item: { id: 'crown' } }).dressed, [['crown']]);
  assert.deepEqual(on({ bit: mine }).dressed, [['scarf']], 'no item known: as it is dressed now');
  const unborn = on({ bit: { hatched: false } });
  assert.deepEqual(unborn.dressed, []);
  assert.equal(unborn.node.querySelectorAll('.spass-bit svg').length, 1, 'not born yet: the classic Bit');
  for (const [o, ticket, why] of [[{ bitOn: false, bit: mine }, {}, 'Bit is switched off'], [{ app: false }, {}, 'a page that does not draw it'], [{ bit: mine }, { bit: false }, 'the place wants nobody']]) {
    const { node } = on(o, ticket);
    assert.equal(node.querySelector('.spass-bit'), null, why);
    assert.equal(node.classList.contains('has-bit'), false, why + ': no room kept for it');
  }
});

test('what a pass holds is the same three lines wherever it is offered', () => {
  const { P } = load();
  const join = P.facts('offer');
  assert.deepEqual(textsIn(join, 'li'), ['pass_get_packs', '300 Sparks a month', 'pass_get_keep']);
  assert.deepEqual(textsIn(load({ store: { MONTHLY: 450 } }).P.facts('offer'), 'li')[1], '450 Sparks a month', 'the number is the Store\'s own');
  assert.deepEqual(textsIn(P.facts('week'), 'li'), ['pass_week_packs', 'pass_week_sparks', 'pass_week_ends']);
  for (const list of [join, P.facts('week')]) {
    const icons = list.querySelectorAll('.spass-fact-icon');
    assert.equal(icons.length, 3);
    assert.ok(icons.every((i) => i.getAttribute('aria-hidden') === 'true' && i.querySelector('svg')), 'the words beside them say it');
  }
  // Nobody writes those lines again on their own. A locked tile says one of them, what joining leaves, under its title.
  const dir = fileURLToPath(new URL('../js', import.meta.url));
  const again = fs.readdirSync(dir, { recursive: true }).map((f) => f.replace(/\\/g, '/'))
    .filter((f) => f.endsWith('.js') && !f.startsWith('i18n/') && /pass_(get|week)_\w+/.test(fs.readFileSync(`${dir}/${f}`, 'utf8')));
  const PITCHES = ['store-supporters/devclean-pitch.js', 'store-supporters/lyrics-pitch.js'];
  assert.deepEqual(again.sort(), [...PITCHES, 'store-supporters/supporter-pass.js']);
  for (const f of PITCHES) assert.deepEqual(fs.readFileSync(`${dir}/${f}`, 'utf8').match(/pass_(get|week)_\w+/g), ['pass_get_keep'], f);
});

test('the free week promises neither Sparks nor the cleanup, and says how it ends, in every language', () => {
  const week = FACTS.week.map(([, key]) => key);
  assert.ok(!week.some((key) => FACTS.offer.some(([, other]) => other === key)), 'no line of who joins');
  assert.equal(FACTS.week.find(([, key]) => key === 'pass_week_sparks')[0], 'none', 'Sparks stand beside a dash, never beside the spark');
  const byLang = (key) => Object.fromEntries(textsOf(key));
  const said = Object.fromEntries(['pass_week_packs', 'pass_week_sparks', 'pass_week_ends', 'pass_get_packs', 'pass_get_sparks'].map((key) => [key, byLang(key)]));
  const NOT = { en: /not |no /i, it: /esclus/i, es: /no |sin |exclu/i, fr: /non |sans |exclu/i, de: /nicht|ohne|keine/i, pt: /não|sem |exclu/i, nl: /niet|geen|zonder/i, ru: /не /i, ja: /(含まれ|含み)ません|なし|対象外|含まない/, ko: /(제외|미포함|없음|포함되지)/, zh: /(不含|不包|不包含|没有)/ };
  for (const code of LANGS) {
    assert.match(said.pass_week_sparks[code], NOT[code], code + ': ' + said.pass_week_sparks[code]);
    assert.doesNotMatch(said.pass_week_sparks[code], /\d/, code + ': no amount to hope for');
    assert.match(said.pass_week_ends[code], /7/, code);
    assert.notEqual(said.pass_week_packs[code], said.pass_get_packs[code], code);
    assert.ok(said.pass_get_sparks[code].includes('{n}'), code);
  }
});

// Every pack and widget for supporters is in the first line: naming two of them made the rest look left out.
test('no line of a pass names one widget alone', () => {
  const byLang = (key) => Object.fromEntries(textsOf(key));
  const names = ['layout_widget_lyrics', 'layout_widget_devclean'].map(byLang);
  for (const [, key] of [...FACTS.offer, ...FACTS.week]) {
    for (const [code, text] of textsOf(key)) for (const name of names) assert.ok(!text.toLowerCase().includes(name[code].toLowerCase()), `${key} ${code}: ${text}`);
  }
});

// One look for every invitation: whatever asks to join or offers the free week is this ticket. The list is
// what asks today; a file that starts to ask is found by the words of its key and has to be added here.
const ASKS = {
  'js/store-supporters/support-sheet.js': /SupporterPass\.ticket\(outside\(el\('a', 'support-sheet-go'/,
  'js/store-supporters/trial-first-views.js': /SupporterPass\.ticket\([\s\S]*?\{ kind: 'week', terms: ui\.t\('trial_sheet_tap_terms'\) \}\)/,
  'js/store-supporters/support-card.js': /P\.ticket\(el\('button', '', label\), \{ kind, terms, small: true \}\)/,
  'js/store-supporters/support-appeal.js': /P\.ticket\(el\('button', '', t\('trial_support'/,
  'js/store-supporters/trial-pass-ui.js': /ticket: window\.SupporterPass\.ticket\(go, \{ terms: window\.SupporterPass\.price\(\) \}\)/,
  'js/store-supporters/bit-trial-end.js': /P\.ticket\(el\('button', '', t\('trial_support'\)\), \{ terms: P\.price\(\), small: true \}\)/,
  'js/store-supporters/sparks-store.js': /P\.ticket\(go, \{ terms: P\.price\(\), small: true \}\)/,
  'js/store-supporters/lyrics-pitch.js': /P\.ticket\(join, \{ terms: P\.price\(\), small: true \}\)/,
  'js/store-supporters/devclean-pitch.js': /P\.ticket\(join, \{ terms: P\.price\(\), small: true \}\)/,
  'js/store-catalog/buy-sheet-parts.js': /P\.ticket\(el\('a', '', joinWord\(\)\), \{ terms: P\.price\(\), small: true, bit: false \}\)/,
  'js/community-gallery/offers.js': /P\.ticket\(a, \{ terms: P\.price\(\), small: true \}\)/,
  'js/ai/ai-xenon-settings.js': /SupporterPass\.ticket\(link, \{ terms: window\.SupporterPass\.price\(\)/,
  'js/presets/preset-share.js': /SupporterPass\.ticket\(key, \{ kind, terms, small: true \}\)/,
  'js/year-story/year-end.js': /SupporterPass\.ticket\(el\('button', '', say\('trial_support'\)\)/,
  'js/bit-companion/wardrobe-keep.js': /SupporterPass\.ticket\(makeEl\('a', '', ctx\.say\('trial_support'\)\)/,
  'js/bit-companion/pocket-ask.js': /SupporterPass\.ticket\(key\('', pass\.join, pass\.open\)/,
  // These hand their keys over: the day-3 card to support-card.js, a notice to toast.js, a custom tile to tile-body.js.
  'js/usage-marks/usage-marks.js': /XenonSupportAsk\.waysOn\(\[[\s\S]*?\], 'week'\)/,
  'js/media/media-lyrics.js': /pass: trial \? 'week' : 'offer'/,
  'js/custom-widget/custom-widget.js': /terms: window\.SupporterPass\.price\(\), pass: 'offer'/,
  'js/custom-widget/tile-body.js': /if \(b\.pass\) window\.SupporterPass\.ticket\(btn, \{ kind: b\.pass/,
  'js/alerts/toast.js': /if \(a\.pass\) window\.SupporterPass\.ticket\(b, \{ kind: a\.pass/,
};
// It writes the same words in no key: a line of text over the tile, whose widget is already open.
const NO_KEY = ['js/media/lyrics-widget.js'];

test('every place that asks draws this ticket', () => {
  for (const [file, draws] of Object.entries(ASKS)) assert.match(read(file), draws, file);
  const dir = fileURLToPath(new URL('../js', import.meta.url));
  const asking = fs.readdirSync(dir, { recursive: true }).map((f) => 'js/' + f.replace(/\\/g, '/'))
    .filter((f) => f.endsWith('.js') && !f.startsWith('js/i18n/') && /'(trial_support|devclean_join|gallery_supporters_join|trial_try_btn)'/.test(fs.readFileSync(`${dir}/${f.slice(3)}`, 'utf8')));
  assert.deepEqual(asking.filter((f) => !ASKS[f] && !NO_KEY.includes(f)), [], 'a new place that asks: draw the ticket, and add it to the list');
  for (const file of [...asking, 'js/store-supporters/supporter-pass.js']) assert.doesNotMatch(read(file), /\.(pass|gets)\('(offer|week|over)'/, file + ': the old picture of the pass is gone');
});

// A tile of a widget the free week took off once called a function of the pass that was gone: it broke instead of inviting.
test('everything the app asks of the pass and its windows is there', () => {
  const has = { SupporterPass: 'supporter-pass', PassShow: 'pass-show', PassWindow: 'pass-window', SupportSheet: 'support-sheet', TrialSheet: 'trial-sheet' };
  const given = Object.fromEntries(Object.entries(has).map(([name, file]) => {
    const list = new RegExp(`window\\.${name} = Object\\.freeze\\(\\{([^;]*)\\}\\);`).exec(read(`js/store-supporters/${file}.js`))[1];
    return [name, new Set(list.split(',').map((one) => one.trim().split(':')[0]))];
  }));
  const dir = fileURLToPath(new URL('../js', import.meta.url));
  const missing = [];
  for (const file of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('i18n'))) {
    const text = fs.readFileSync(`${dir}/${file}`, 'utf8');
    for (const [, name, member] of text.matchAll(/\b(SupporterPass|PassShow|PassWindow|SupportSheet|TrialSheet)\??\.(\w+)/g)) {
      if (member !== 'css' && !given[name].has(member)) missing.push(`${file.replace(/\\/g, '/')}: ${name}.${member}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the pass is on the page before anything that draws it', () => {
  const html = read('index.html');
  const at = (file) => html.indexOf(`src="${file}"`);
  assert.ok(at('js/store-supporters/supporter-pass.js') > 0);
  // An answer can land while the page is still loading its scripts.
  const users = [...Object.keys(ASKS), ...NO_KEY];
  // These two are fetched by the page when they are needed, long after (js/year-story/year.js, js/bit-companion/companion.js).
  assert.deepEqual(users.filter((file) => at(file) < 0), ['js/year-story/year-end.js', 'js/bit-companion/pocket-ask.js']);
  for (const file of users.filter((f) => at(f) > 0)) assert.ok(at('js/store-supporters/supporter-pass.js') < at(file), `before ${file}`);
  for (const file of ['pass-show', 'pass-window']) assert.ok(at(`js/store-supporters/${file}.js`) > 0 && at(`js/store-supporters/${file}.js`) < at('js/store-supporters/support-sheet.js'), file);
  for (const css of ['PassShow/PassShow', 'SupportSheet/SupportSheet']) assert.ok(html.includes(`href="components/${css}.css"`), css);
  assert.match(read('js/bit-companion/companion.js'), /for \(const href of \[[^\]]*'components\/SupporterPass\/SupporterPass\.css'[^\]]*\]\) \{[\s\S]*?\n {2}loadSigns\(\);/, 'its own styles with the Bit\'s, at the start');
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
  const facts = [...FACTS.offer, ...FACTS.week].map(([, key]) => key);
  for (const key of ['pass_name', 'pass_pay', 'pass_on', 'pass_on_until', 'pass_yours', 'trial_sheet_tap_start', 'trial_sheet_tap_terms', 'trial_try_terms', 'support_sheet_either', ...facts]) {
    const texts = textsOf(key);
    assert.equal(texts.length, LANGS.length, key);
    for (const [code, text] of texts) {
      assert.doesNotMatch(text, /[—–]/, `${key} ${code}`);
      assert.ok(text.length <= 60, `${key} ${code} is a few words, not a sentence: ${text.length}`);
    }
  }
});

test('every key of an invitation is at least as tall as a finger', () => {
  const css = read('components/SupporterPass/SupporterPass.css');
  for (const rule of ['.spass-ticket', '.spass-ticket.is-small', '.spass-key', '.spass-field']) {
    const body = css.slice(css.indexOf(`:is(#settings-overlay, body) ${rule} {`)).split('}')[0];
    assert.ok(Number(/min-height: (\d+)px/.exec(body)?.[1]) >= 44, rule);
  }
});

test('the pass is still for who asked for less motion, and with a window frozen or a game on', () => {
  const css = read('components/SupporterPass/SupporterPass.css');
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /animation[^;]*\binfinite\b/, 'it plays a few times, then rests');
  assert.doesNotMatch(SRC, /innerHTML|insertAdjacentHTML/);
});
