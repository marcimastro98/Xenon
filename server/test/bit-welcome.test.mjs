// Bit's empty chat (js/ai/bit-welcome.js): a hello for the time of day and four
// things to ask that fit this PC and are not the same every day, sent with one tap from any chat copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { appStringsSource } from './i18n-source.mjs';

const require = createRequire(import.meta.url);
const W = require('../js/ai/bit-welcome.js');
const { noteOf } = require('../ai/offered-questions.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

test('the hello follows the hour, with the night on both sides of midnight', () => {
  const at = (h) => W.helloKey(h).replace('bit_hello_', '');
  assert.deepEqual([0, 4, 5, 12, 13, 17, 18, 22, 23].map(at),
    ['night', 'night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night']);
  assert.equal(W.helloKey(undefined), 'bit_hello_morning', 'no clock reads as midday');
});

const keysOf = (ctx) => W.starters(ctx).map((s) => s.key.replace('bit_start_', ''));

test('four things to ask, two of them other ones the day after', () => {
  assert.deepEqual(keysOf({ day: 10 }), ['roast', 'surprise', 'hungry', 'ship']);
  assert.deepEqual(keysOf({ day: 11.6 }), ['roast', 'surprise', 'hungry', 'game']);
  assert.deepEqual(keysOf({ day: 10, playing: true }), ['roast', 'surprise', 'song', 'ship']);
  assert.deepEqual([keysOf({ day: 10, lights: true })[1], keysOf({ day: 11, lights: true })[1]], ['surprise', 'lights'], 'lights to play with, every other day');
  assert.deepEqual(keysOf({}), keysOf({ day: 10 }), 'no clock is a day like any other');
});

test('a PC with games is asked about its games, by name', () => {
  const pc = { played: 'Paper Lantern', unopened: 4, playing: true };
  assert.deepEqual(keysOf({ ...pc, day: 10 }), ['roast', 'surprise', 'tonight', 'dress']);
  assert.deepEqual(keysOf({ ...pc, day: 11 }), ['roast', 'surprise', 'unplayed', 'game']);
  assert.deepEqual([keysOf({ day: 10, unopened: 2 })[2], keysOf({ day: 11, played: 'Paper Lantern' })[2]], ['unplayed', 'tonight']);
  const dress = W.starters({ ...pc, day: 10 })[3];
  assert.equal(W.fillVars('Vesti tutto come {game}', dress.vars), 'Vesti tutto come Paper Lantern');
});

test('what a new creation costs: Sparks, nothing the first time in the free week, then the pass', () => {
  const last = (ctx) => W.starters({ day: 10, ...ctx })[3];
  assert.equal(last({}).cost, null, 'no price off the Sparks');
  assert.equal(last({ widgetCost: 80 }).cost, 80);
  assert.deepEqual([last({ widgetCost: 80, week: 'free' }).free, last({ widgetCost: 80, week: 'free' }).cost], [true, undefined]);
  assert.equal(last({ widgetCost: 80, week: 'made' }).pass, true);
});

test('the AI is told what each of them wants', () => {
  for (const day of [10, 11]) for (const pc of [{}, { playing: true }, { lights: true }, { played: 'Paper Lantern' }, { unopened: 3 }]) {
    for (const s of W.starters({ day, ...pc })) assert.match(noteOf(s.note), /^The user tapped a question Xenon offered\. /, `${s.key}: ${s.note}`);
  }
});

test('until the dashboard was edited once, the first starter opens the editor: no message, no AI', () => {
  const guided = W.starters({ editGuide: true });
  assert.deepEqual(guided.map((s) => s.key), ['layout_customize', 'bit_start_roast', 'bit_start_hungry', 'bit_start_ship']);
  assert.equal(guided[0].edit, true);
  assert.equal(guided[0].cost ?? null, null, 'it has no price');
  const listeners = {};
  const did = [];
  const ctx = {
    console, document: { addEventListener: (type, fn) => { listeners[type] = fn; } },
    aiSendMessage: () => did.push('sent'), EditDashboard: { open: () => did.push('edit') },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  const key = { dataset: { editDashboard: '' } };
  listeners.click({ target: { closest: (sel) => (sel === '.bit-starter' ? key : null) } });
  assert.deepEqual(did, ['edit']);
});

test('voice ending on an empty chat brings the welcome back', () => {
  const classes = new Set();
  let wake = null;
  let shown = 0;
  const sandbox = {
    document: {
      addEventListener() {},
      body: { classList: { contains: (c) => classes.has(c) } },
    },
    MutationObserver: class {
      constructor(fn) { wake = fn; }
      observe(node, opts) { assert.deepEqual([...opts.attributeFilter], ['class']); }
    },
    _aiRenderWelcomeIfEmpty: () => { shown += 1; },
  };
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), sandbox);
  wake();
  assert.equal(shown, 0, 'another class changing means nothing');
  classes.add('ai-voice-mode');
  wake();
  assert.equal(shown, 0, 'not while voice is on');
  classes.delete('ai-voice-mode');
  wake();
  assert.equal(shown, 1);
  wake();
  assert.equal(shown, 1, 'once per session');
});

test('a tap on a starter sends its words through the shared session, from any copy', () => {
  const listeners = {};
  const sent = [];
  const ctx = {
    console, Number, String, Object,
    document: { addEventListener: (type, fn) => { listeners[type] = fn; } },
    aiSendMessage: (text, voice, _audio, note) => sent.push([text, voice, note]),
    SupportSheet: { open: (source) => sent.push(['pass', source]) },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  const tap = (dataset) => listeners.click({ target: { closest: (sel) => (sel === '.bit-starter' ? { dataset } : null) } });
  tap({ bitAsk: 'Prendi in giro il mio PC', bitNote: 'roast_pc' });
  listeners.click({ target: { closest: () => null } });
  assert.deepEqual(sent, [['Prendi in giro il mio PC', false, 'roast_pc']]);
  tap({ bitPass: '' });
  assert.deepEqual(sent[1], ['pass', 'bit-create'], 'the pass is shown, no message and no Sparks');
});

test('the games and the lights of this PC change the starters where they stand, not the hello', async () => {
  const make = (tag) => ({
    tag, dataset: {}, children: [], attrs: {}, className: '', textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; }, append(...n) { this.children.push(...n); },
    appendChild(n) { this.children.push(n); }, insertAdjacentHTML() {},
  });
  let list = { replaceWith(n) { list = n; } };
  const first = list;
  const asked = [];
  const hellos = [];
  const ctx = {
    SERVER: '', Date, console, t: (k) => (k === 'bit_start_dress' ? 'like {game}' : k), requestAnimationFrame() {}, mirrorChatCopies() {},
    fetch: async (url) => { asked.push(url); return { json: async () => ({ ok: true, played: 'Paper Lantern', unopened: 0, lights: false }) }; },
    document: { createElement: make, addEventListener() {}, querySelector: (sel) => (sel.endsWith('.bit-starters') ? list : null) },
    BitFloor: { hold: (text) => hellos.push(text) },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  ctx.BitWelcome.build();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.notEqual(list, first);
  assert.equal(list.children[2].children[0].children[0].textContent, 'bit_start_tonight');
  assert.equal(hellos.length, 1);
  ctx.BitWelcome.build();
  assert.deepEqual(asked, ['/api/ai/starters'], 'asked again only when it is old');
});

test('what a creation costs waits for the balance, and follows it', () => {
  const make = (tag) => ({
    tag, dataset: {}, children: [], textContent: '', setAttribute() {}, append(...n) { this.children.push(...n); },
    appendChild(n) { this.children.push(n); }, insertAdjacentHTML() {}, replaceWith(n) { list = n; },
  });
  let list = make('div');
  let changed = () => {};
  const credits = { state: { status: 'loading' }, active: () => true, widgetCost: () => 3, format: String, onChange: (fn) => { changed = fn; } };
  const ctx = {
    SERVER: '', Date, console, t: (k) => k, requestAnimationFrame() {}, fetch: async () => { throw new Error('off'); }, XenonCredits: credits,
    BitTrialEnd: { week: () => (credits.state.welcome ? 'free' : '') },
    document: { createElement: make, addEventListener() {}, querySelector: (sel) => (sel.endsWith('.bit-starters') ? list : null) },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  const last = (from) => JSON.stringify(from.children[3]);
  assert.doesNotMatch(last(ctx.BitWelcome.build().children[1]), /bit_start_(?:cost|free|pass)/, 'no price before it is known');
  credits.state = { status: 'no_code', welcome: true };
  changed();
  assert.match(last(list), /bit_start_free/);
  const drawn = list;
  changed();
  assert.equal(list, drawn, 'drawn again only when it changes');
});

test('the welcome shows only in an empty, ready chat and leaves on the first message', () => {
  const ai = read('../js/ai/ai.js');
  const render = ai.slice(ai.indexOf('function _aiRenderWelcomeIfEmpty'), ai.indexOf('function _aiDropWelcome'));
  assert.match(render, /_aiProviderReady\(\)/);
  assert.match(render, /BitWelcome\.build\(\)/);
  const send = ai.slice(ai.indexOf('async function aiSendMessage'));
  assert.match(send.slice(0, 2000), /_aiDropWelcome\(\)/);
  const html = read('../index.html');
  assert.ok(html.indexOf('<script src="js/ai/bit-welcome.js">') < html.indexOf('<script src="js/ai/ai.js">'), 'loaded before ai.js');
});

test('every word of the welcome is in all 11 languages', () => {
  const i18n = vm.runInNewContext(`${appStringsSource()}\ni18n;`, { window: {}, navigator: { language: 'en' }, localStorage: { getItem: () => null }, document: { documentElement: {} }, console });
  const asks = ['roast', 'surprise', 'lights', 'tonight', 'unplayed', 'song', 'hungry', 'dress', 'ship', 'game'];
  const keys = ['bit_welcome_line', 'bit_start_label', 'bit_start_cost', 'bit_start_free', 'bit_start_pass', ...asks.map((a) => `bit_start_${a}`),
    ...['morning', 'afternoon', 'evening', 'night'].map((h) => 'bit_hello_' + h)];
  for (const l of LANGS) {
    for (const k of keys) {
      const v = i18n[l][k];
      assert.equal(typeof v, 'string', `${l}.${k} is missing`);
      assert.ok(!/[—⚠]/.test(v), `${l}.${k} has a dash or a warning sign`);
    }
    assert.match(i18n[l].bit_start_dress, /\{game\}/);
    assert.match(i18n[l].bit_start_cost, /\{n\}/);
    if (l !== 'en') assert.notEqual(i18n[l].bit_welcome_line, i18n.en.bit_welcome_line, `${l}.bit_welcome_line is still English`);
  }
});

test('a language change rebuilds a shown welcome in the new words and leaves a talk alone', () => {
  const make = (tag) => ({
    tag, dataset: {}, children: [], attrs: {}, className: '', textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; }, append(...n) { this.children.push(...n); },
    appendChild(n) { this.children.push(n); }, insertAdjacentHTML() {},
  });
  const words = { bit_welcome_line: 'one', bit_start_label: 'l' };
  let shown = null;
  let mirrored = 0;
  let held = '';
  const ctx = {
    document: { createElement: make, addEventListener() {}, querySelector: () => shown },
    t: (k) => words[k] || k, mirrorChatCopies: () => { mirrored++; }, console,
    requestAnimationFrame() {},
    BitFloor: { hold: (text) => { held = text; } },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  assert.equal(ctx.BitWelcome.refresh(), false, 'no welcome shown: nothing to do');
  assert.equal(mirrored, 0);
  let fresh = null;
  shown = { replaceWith(n) { fresh = n; } };
  words.bit_welcome_line = 'two';
  assert.equal(ctx.BitWelcome.refresh(), true);
  assert.ok(fresh.children.some((c) => c.className === 'bit-starters'), 'the starters are drawn again');
  assert.match(held, / two$/, "Bit's bubble says the hello in the new words");
  assert.equal(mirrored, 1, 'the chat copies follow');
  assert.match(appStringsSource(), /if \(window\.BitWelcome\) window\.BitWelcome\.refresh\(\);/);
});

// The empty chat must never scroll (he saw it scroll on a short tile, 7 Nov 2026).
// A stand-in log: each starter takes this much room, in the order the fit drops
// them; 'welcome' is what is left (one starter and the padding).
const PARTS = { starter4: 54, starter3: 54, starter2: 54, welcome: 74 };
function fakeLog(clientHeight, { welcome = true, connected = true } = {}) {
  return {
    isConnected: connected, clientHeight, dataset: {},
    querySelector: () => (welcome ? {} : null),
    get scrollHeight() {
      const dropped = (this.dataset.welcomeFit || '').split(' ');
      const shown = Object.entries(PARTS).filter(([k]) => !dropped.includes(k)).reduce((s, [, v]) => s + v, 0);
      return Math.max(this.clientHeight, shown);
    },
  };
}
function fitSandbox(logs) {
  const frames = [];
  const ctx = {
    console, Number, String, Object,
    FitRow: require('../js/grid/fit-row.js'),
    document: { addEventListener() {}, querySelectorAll: (sel) => (sel === '.ai-chat' ? logs : []) },
    requestAnimationFrame: (fn) => frames.push(fn),
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/ai/bit-welcome.js'), ctx);
  return { fit: ctx.BitWelcome.fit, frames };
}

test('a short log drops the starters from the last and keeps what fits', () => {
  const heights = [400, 220, 170, 120, 40];
  const logs = heights.map((h) => fakeLog(h));
  const { fit, frames } = fitSandbox(logs);
  fit();
  frames.shift()();
  assert.deepEqual(logs.map((l) => l.dataset.welcomeFit), [
    '',
    'starter4',
    'starter4 starter3',
    'starter4 starter3 starter2',
    'starter4 starter3 starter2 welcome',
  ]);
  for (const log of logs) assert.ok(log.scrollHeight <= log.clientHeight, `${log.clientHeight}px scrolls`);
});

test('the fit leaves a talk, a hidden log and a removed copy alone, and runs once a frame', () => {
  const talk = fakeLog(100, { welcome: false });
  talk.dataset.welcomeFit = 'starter4 starter3';
  const hidden = fakeLog(0);
  const gone = fakeLog(100, { connected: false });
  const { fit, frames } = fitSandbox([talk, hidden, gone]);
  fit();
  fit();
  assert.equal(frames.length, 1, 'callers in the same turn share one pass');
  frames.shift()();
  assert.equal(talk.dataset.welcomeFit, undefined, 'a chat with messages has nothing to drop');
  assert.equal(hidden.dataset.welcomeFit, undefined, 'measured when it shows');
  assert.equal(gone.dataset.welcomeFit, undefined);
  fit();
  assert.equal(frames.length, 1, 'a later turn asks again');
});

// 28 Nov 2026: four lines at the foot of a tall chat tile left it an empty column.
test('a big log holds the welcome in its middle as cards; a small one and a talk do not', () => {
  const big = Object.assign(fakeLog(560), { clientWidth: 540 });
  const narrow = Object.assign(fakeLog(560), { clientWidth: 300 });
  const column = Object.assign(fakeLog(640), { clientWidth: 360 });
  const monitor = Object.assign(fakeLog(1100), { clientWidth: 760 });
  const short = Object.assign(fakeLog(300), { clientWidth: 540 });
  const talk = Object.assign(fakeLog(560, { welcome: false }), { clientWidth: 540 });
  talk.dataset.welcomeTall = '';
  const { fit, frames } = fitSandbox([big, narrow, short, talk, column, monitor]);
  fit();
  frames.shift()();
  assert.equal(big.dataset.welcomeTall, '');
  assert.equal(narrow.dataset.welcomeTall, undefined, 'two cards a row need the width');
  assert.equal(short.dataset.welcomeTall, undefined, 'the cards need the height');
  assert.equal(talk.dataset.welcomeTall, undefined, 'a chat with messages is never a welcome');
  assert.equal(column.dataset.welcomeTall, 'm', "an upright tablet's column: bigger cards");
  assert.equal(monitor.dataset.welcomeTall, 'l', "a monitor's full-height chat: the biggest");
  for (const step of ['m', 'l']) assert.ok(read('../components/AIPanel/AIPanelReplies.css').includes(`[data-welcome-tall="${step}"] .bit-starter { min-height: `), step);
  const css = read('../components/AIPanel/AIPanelReplies.css');
  assert.match(css, /^\.bit-welcome-head \{ display: none; \}$/m, "the hello stays in Bit's bubble elsewhere");
  assert.match(css, /\[data-welcome-tall\] \.bit-starters \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(read('../js/ai/bit-welcome.js'), /head\.append\(el\('strong', '', tr\(helloKey\(ctx\.hour\)\)\), el\('span', '', tr\('bit_welcome_line'\)\)\);/);
});

test('every part the fit names is hidden by its own rule, and the old two-height query is gone', () => {
  // The chat's own sheet, so every window with the chat has it (the search window loads no MediaPanel.css).
  const css = read('../components/AIPanel/AIPanelReplies.css');
  const media = read('../components/MediaPanel/MediaPanel.css');
  assert.doesNotMatch(css + media, /container: bitlog/);
  assert.doesNotMatch(media, /\.bit-starter|\.bit-welcome/, 'the welcome is not the media tile\'s');
  const hides = {
    starter4: '.bit-starter:nth-child(n+4)', starter3: '.bit-starter:nth-child(n+3)',
    starter2: '.bit-starter:nth-child(n+2)', welcome: '.bit-welcome',
  };
  assert.deepEqual(Object.keys(hides), Object.keys(PARTS), 'the stand-in drops in the same order');
  for (const [name, part] of Object.entries(hides)) assert.ok(css.includes(`[data-welcome-fit~="${name}"] ${part}`), name);
  // The hello is Bit's to say, in its bubble by the composer (bit-floor.js).
  assert.doesNotMatch(css, /bit-welcome-(face|title|line)/);
  assert.doesNotMatch(read('../js/ai/bit-welcome.js'), /bit-welcome-(face|title|line)/);
});

test('the welcome is fitted wherever it is drawn or copied', () => {
  const ai = read('../js/ai/ai.js');
  const render = ai.slice(ai.indexOf('function _aiRenderWelcomeIfEmpty'), ai.indexOf('function _aiDropWelcome'));
  assert.match(render, /BitWelcome\.fit\(\);/);
  const media = read('../js/media/media.js');
  const mirror = media.slice(media.indexOf('function mirrorChatCopies'), media.indexOf('function syncChatCopyPane'));
  assert.match(mirror, /if \(window\.BitWelcome\) BitWelcome\.fit\(\);/);
  const html = read('../index.html');
  assert.ok(html.indexOf('<script src="js/grid/fit-row.js">') < html.indexOf('<script src="js/ai/bit-welcome.js">'), 'FitRow is there first');
});

test('a provider that becomes ready shows the welcome, not an empty log', () => {
  const media = read('../js/media/media.js');
  const fn = media.slice(media.indexOf('function updateMediaChatKeyState'), media.indexOf('// ── Chat duplication'));
  assert.match(fn, /if \(hasKey && typeof _aiRenderWelcomeIfEmpty === 'function'\) _aiRenderWelcomeIfEmpty\(\);/);
  assert.ok(fn.indexOf('_aiRenderWelcomeIfEmpty()') < fn.indexOf('mirrorChatCopies()'), 'the copies get the welcome too');
});
