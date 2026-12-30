// "Make a widget of your own", right after the first run (js/first-run/first-make.js): three to pick from,
// the real one on a stage, kept on the dashboard or on the desktop, then the ways to make any other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import { appStrings } from './i18n-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const src = (name) => readFileSync(new URL(`../js/first-run/${name}.js`, import.meta.url), 'utf8');
const [KIT, FIELDS, STAGE, KEEP, MAKE] = ['first-make-kit', 'first-make-fields', 'first-make-stage', 'first-make-keep', 'first-make'].map(src);
const starter = require('../../packages/core/src/starter-presets.js');
const { EXAMPLE_WIDGETS } = require('../widget-sdk/example-widgets.js');
const manifestOf = (id) => require(`../sdk-example/${id}/manifest.json`);
const plain = (v) => JSON.parse(JSON.stringify(v));   // out of the page's own realm

function page({ layers = true, remote = false, safeMode = false, usageMode = 'dashboard', bitOff = false, refuse = '', allow = true, placed = 'inst-1', broken = false } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  const make = document.createElement;
  document.createElement = (tag) => {
    const node = make(tag);
    node.focus = () => { document.activeElement = node; };
    if (tag === 'iframe') node.contentWindow = { said: [], postMessage(msg) { this.said.push(plain(msg)); } };
    return node;
  };
  const listeners = {};
  const timers = new Map();
  const seen = { actions: [], installed: [], marks: [], modes: [], events: [], asked: [], saved: 0, holds: [] };
  let id = 0;
  const packages = Object.keys(EXAMPLE_WIDGETS).map((pkg) => ({ id: pkg, entry: 'index.html', streams: manifestOf(pkg).streams || [] }));
  const ctx = {
    document, console: { ...console, warn() {} }, SERVER: 'http://x', t: (k) => k, structuredClone,
    makeEl: (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '' }, text === undefined ? {} : { textContent: text }),
    setTimeout: (fn, ms) => { timers.set(++id, { fn, ms }); return id; }, clearTimeout: (n) => timers.delete(n),
    setInterval: (fn, ms) => { timers.set(++id, { fn, ms }); return id; }, clearInterval: (n) => timers.delete(n),
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    CustomEvent: class { constructor(type) { this.type = type; } },
    dispatchEvent: (e) => seen.events.push(e.type),
    hubSettings: { usageMode, safeMode, sdkWidgets: { grants: {} } },
    updateSdkWidgets: (patch) => { seen.actions.push('nothing to ask'); Object.assign(ctx.hubSettings.sdkWidgets, patch); },
    normalizeSettings: (s) => s,
    saveHubSettings: () => { seen.saved += 1; },
    flushHubSettingsToServer: async () => { seen.actions.push('settings saved'); },
    updateUsageMode: async (mode) => { seen.modes.push(mode); },
    aiAsk: (text) => seen.asked.push(text),
    fetch: async (_url, init) => { const a = JSON.parse(init.body); seen.actions.push(a); return { ok: true, json: async () => ({ ok: a.type !== refuse }) }; },
    BitAiSwitch: { isOn: () => !bitOff },
    BitApp: { mount: (host) => { host.mounted = true; }, playerFor: () => ({ play() {} }), personal: () => null, sweep() {} },
    DialogFocus: { hold: (_root, how) => { seen.esc = how.onEsc; return () => { seen.released = true; }; } },
    XenonUsageMarks: { mark: (m) => seen.marks.push(m) },
    __XENON_NATIVE_CAPS__: { layers }, __xenonRemote: remote,
    CustomWidget: {
      installExample: async (pkg) => { if (broken) throw new Error('no room'); seen.installed.push(pkg); },
      getPackages: async () => ({ packages }),
      assetBase: (pkg) => `http://x/sdk/widget/${pkg}/`,
      cachedPackages: () => packages,
      packageGranted: (pkg) => !!ctx.hubSettings.sdkWidgets.grants[pkg.id] && (!pkg.streams.length || seen.allowed === true),
      requestGrants: async ([pkg]) => { seen.actions.push('asked ' + pkg.id); if (allow) { ctx.hubSettings.sdkWidgets.grants[pkg.id] = {}; seen.allowed = true; } },
      placeCreated: async (pkg) => { seen.actions.push('dashboard ' + pkg); return placed; },
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  [KIT, FIELDS, STAGE, KEEP, MAKE].forEach((code) => vm.runInContext(code, ctx));
  const root = () => document.querySelector('.fm-overlay');
  const one = (sel) => root()?.querySelector(sel);
  return {
    ctx, seen, document, root, one, timers,
    M: ctx.XenonFirstMake,
    all: (sel) => [...root().querySelectorAll(sel)],
    step: () => root()?.dataset.step,
    press: async (node) => { node.click(); await settle(30); },
    fire: (ms) => [...timers].filter(([, x]) => x.ms === ms).forEach(([n, x]) => { timers.delete(n); x.fn(); }),
    hello: () => (listeners.message || []).forEach((fn) => fn({ source: one('.fm-frame').contentWindow, data: { xenonSdk: 1, type: 'hello' } })),
    said: () => one('.fm-frame').contentWindow.said,
  };
}
const opened = async (more, how) => { const p = page(more); assert.equal(await p.M.open(how), true); return p; };
const pick = async (p, i = 0) => { await p.press(p.all('.fm-pick')[i]); return p; };
const go = (p) => p.press(p.one('.ua-go'));

test('three to pick from, the one that suits the layout first, and it is counted', async () => {
  const p = await opened({}, { preset: 'work' });
  assert.deepEqual(p.all('.fm-pick b').map((n) => n.textContent), ['fm_count', 'fm_neon', 'fm_drink']);
  assert.deepEqual(p.seen.marks, ['start.make']);
  assert.ok(p.one('.sp-bit').mounted);
  assert.equal((await opened({ bitOff: true })).one('.sp-bit'), null, 'Bit off: nobody there');
  for (const id of starter.IDS) assert.equal(new Set(p.ctx.FirstMakeKit.order(id)).size, 3, id);
});

test('it does not open on a phone, in safe mode, nor with widgets only where none can be drawn', async () => {
  for (const [more, how] of [[{ remote: true }, {}], [{ safeMode: true }, {}], [{ layers: false }, { dash: false }]]) {
    const p = page(more);
    assert.equal(await p.M.open(how), false);
    assert.equal(p.root(), null);
  }
  assert.equal((await opened({ layers: false })).M.isUp(), true, 'a dashboard in a browser can keep it');
});

test('the real widget starts once its pieces have landed, with the words that suit the layout', async () => {
  const p = await pick(await opened({}, { preset: 'gaming' }));
  assert.deepEqual(p.seen.installed, ['my-neon']);
  assert.equal(p.one('.fm-frame').getAttribute('sandbox'), 'allow-scripts');
  assert.equal(p.one('.fm-frame').src, 'http://x/sdk/widget/my-neon/index.html');
  p.hello();
  assert.deepEqual(p.said(), [], 'the blocks are still landing');
  p.fire(950);
  assert.deepEqual([p.said()[0].type, p.said()[0].options.words, p.said()[0].actions], ['init', 'GG', []]);
});

test('the page waits as long as the window or Bit is there, and no longer', async () => {
  const p = page();
  let meeting = true;
  p.ctx.BitCompanion = { meeting: () => meeting };
  p.M.hold();
  p.fire(300000);
  assert.equal(p.M.holds(), true, 'Bit is still being born');
  meeting = false;
  await p.M.open({ dash: false });
  p.fire(300000);
  assert.equal(p.M.holds(), true, 'they are making it');
  p.M.close();
  assert.equal(p.M.holds(), false);
});

test('one already on the dashboard takes the new words where it is', async () => {
  const p = await pick(await opened({ placed: null }));
  p.ctx.hubSettings.sdkWidgets.assign = { 'custom-1': 'my-neon' };
  await go(p);
  assert.equal(p.step(), 'done');
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
});

test('left while it was being kept: nothing is placed', async () => {
  const p = await pick(await opened());
  p.one('.ua-go').click();
  p.seen.esc();
  await settle(30);
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
  assert.ok(!p.seen.actions.includes('nothing to ask'), 'nor allowed');
  const drink = await pick(await opened({}, { preset: 'cooling' }));
  drink.one('.ua-go').click();
  drink.seen.esc();
  await settle(30);
  assert.ok(!drink.seen.actions.includes('asked my-drink'), 'nobody is there to answer');
});

test('no words, or a day already gone, go back to the last good ones', async () => {
  const p = await pick(await opened({}, { preset: 'work' }));
  const [words, day] = p.all('.fm-input');
  const [first, good] = [words.value, day.value];
  const type = (input, value) => { input.value = value; for (const e of ['input', 'change', 'blur']) (input._handlers[e] || []).forEach((fn) => fn()); };
  type(words, '  ');
  type(day, '2020-01-01');
  assert.deepEqual([words.value, day.value], [first, good]);
  type(words, 'The sea');
  type(words, '');
  assert.equal(words.value, 'The sea', 'their own, not the ones it started with');
});

test('going back to the three puts the keyboard on the one it came from', async () => {
  const p = await pick(await opened());
  await p.press(p.one('.ua-back'));
  assert.deepEqual([p.step(), p.ctx.document.activeElement.dataset.kind], ['pick', 'neon']);
});

test('one that cannot be installed says so over the cards, where it is seen', async () => {
  const p = await opened({ broken: true });
  await p.press(p.one('.fm-pick'));
  assert.deepEqual([p.step(), p.one('.fm-body').children[0].textContent], ['pick', 'fm_fail']);
});

test('"Tell Bit" opens the chat: here with a dashboard, over the main screen without one', async () => {
  const here = await pick(await opened());
  await go(here);
  await here.press(here.one('.fm-door'));
  assert.deepEqual([here.seen.asked, here.root()], [[''], null]);
  const none = await pick(await opened({}, { dash: false }));
  await go(none);
  await none.press(none.one('.fm-door'));
  assert.deepEqual([plain(none.seen.actions.at(-1)), none.root()], [{ type: 'xenonScreen', screen: 'chat' }, null]);
});

test('a letter with an accent is a tube like the others, and every accent of our languages has one', () => {
  const ctx = {};
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(new URL('../sdk-example/my-neon/glyphs.js', import.meta.url), 'utf8'), ctx);
  for (const letter of 'ÀÈÉÌÒÙÁÍÓÚÜÑÂÊÎÔÛËÏÇÄÖÃÕ') {
    const [base, ...marks] = letter.normalize('NFD');
    assert.ok(ctx.NEON_GLYPHS[base] && marks.every((mark) => ctx.NEON_MARKS[mark]), letter);
  }
  for (const sign of 'ŒÆ¡¿€%"') assert.ok(ctx.NEON_GLYPHS[sign], sign);
});

test('what they write and the color they pick show at once', async () => {
  const p = await pick(await opened());
  p.hello();
  p.fire(950);
  const input = p.one('.fm-input');
  input.value = 'Movie night';
  input._handlers.input.forEach((fn) => fn());
  p.all('.fm-color input')[5]._handlers.change.forEach((fn) => fn());
  assert.deepEqual(p.said().at(-1), { xenonSdk: 1, type: 'options', values: { words: 'Movie night', color: '#34d8ff' } });
});

test('kept on the dashboard: the options first, the permission, the settings saved, then its place', async () => {
  const p = await pick(await opened({}, { preset: 'gaming' }));
  await go(p);
  assert.deepEqual(plain(p.seen.actions), [
    { type: 'widgetOption', widget: 'my-neon', option: 'words', value: 'GG' },
    { type: 'widgetOption', widget: 'my-neon', option: 'color', value: '#ff4fa3' },
    'nothing to ask', 'settings saved', 'dashboard my-neon',
  ]);
  assert.equal(p.step(), 'done');
  assert.deepEqual(p.seen.marks, ['start.make', 'start.make.keep']);
  assert.deepEqual(p.all('.fm-door').map((n) => n.dataset.door), ['bit', 'maker', 'code']);
  assert.deepEqual(p.all('.fm-link').map((n) => n.textContent), ['xenon-app.com/maker', 'xenon-app.com/create'], 'the address of each page is there to read');
});

test('then on the desktop too: the PC shows both, and the later card about it is not needed', async () => {
  const p = await pick(await opened());
  await go(p);
  await p.press(p.one('.fm-also'));
  assert.deepEqual(plain(p.seen.actions.at(-1)), { type: 'layerPlace', surface: 'desktop', position: 'bottom-right', size: 'medium', widget: 'my-neon' });
  assert.deepEqual([p.seen.modes, p.ctx.hubSettings.deskOfferSeen, p.one('.fm-also').textContent], [['both'], true, 'fm_done_desk']);
  const browser = await pick(await opened({ layers: false }));
  await go(browser);
  assert.equal(browser.one('.fm-also'), null, 'nothing draws on this desktop');
});

test('widgets only: it goes on the desktop, never on a dashboard', async () => {
  const p = await pick(await opened({ usageMode: 'widgets' }, { dash: false }));
  assert.equal(p.one('.ua-go').textContent, 'fm_keep_desk');
  await go(p);
  assert.equal(p.seen.actions.at(-1).type, 'layerPlace');
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
  assert.deepEqual(p.seen.marks, ['start.make', 'start.make.keep', 'start.make.desk']);
});

test('the drink moves on made-up readings, says so, and a no to its permission leaves it there', async () => {
  const p = await pick(await opened({ allow: false }, { preset: 'cooling' }));
  assert.ok(p.one('.fm-note'));
  p.hello();
  p.fire(950);
  p.fire(1100);
  assert.deepEqual([p.said().at(-1).stream, typeof p.said().at(-1).data.cpu], ['system', 'number']);
  await go(p);
  assert.deepEqual([p.step(), p.one('.fm-bad'), p.one('.ua-go').getAttribute('aria-busy')], ['make', null, null]);
  assert.equal(p.seen.actions.at(-1), 'asked my-drink', 'and nothing is placed');
  const yes = await pick(await opened({}, { preset: 'cooling' }));
  await go(yes);
  assert.deepEqual([yes.step(), yes.seen.actions.includes('nothing to ask'), yes.seen.actions.slice(-3)], ['done', false, ['asked my-drink', 'settings saved', 'dashboard my-drink']]);
});

test('what could not be saved or placed says so, and can be tried again', async () => {
  for (const more of [{ refuse: 'widgetOption' }, { placed: null }]) {
    const p = await pick(await opened(more));
    await go(p);
    assert.deepEqual([p.step(), p.one('.fm-bad').textContent], ['make', 'fm_fail']);
    await go(p);
    assert.equal(p.all('.fm-bad').length, 1);
  }
});

test('every way out leaves nothing behind, and only the end counts as finished', async () => {
  const ends = [];
  const run = async (leave) => {
    const p = await pick(await opened({}, { onClose: (finished) => ends.push(finished) }));
    await leave(p);
    assert.deepEqual([p.root(), p.timers.size, p.seen.released], [null, 0, true]);
  };
  await run(async (p) => p.seen.esc());
  await run(async (p) => { p.hello(); p.fire(950); p.fire(180000); });
  await run(async (p) => { await p.press(p.one('.ua-back')); await p.press(p.one('.fm-quiet')); });
  await run(async (p) => { await go(p); await go(p); });
  await run(async (p) => { await go(p); await p.press(p.all('.fm-door')[0]); assert.deepEqual(p.seen.asked, ['']); });
  assert.deepEqual(ends, [false, false, false, true, false]);
});

test('the page waits for it, never for ever, and hears when it is over', async () => {
  const p = page();
  p.M.hold();
  assert.equal(p.M.holds(), true);
  p.fire(300000);
  assert.deepEqual([p.M.holds(), p.seen.events], [false, ['xenon-first-make']]);
  p.M.hold();
  await p.M.open();
  p.seen.esc();
  assert.deepEqual([p.M.holds(), p.seen.events.length], [false, 2]);
});

test('what it changes are options the widgets have, on widgets that ship with Xenon', () => {
  const { FirstMakeKit: K } = page().ctx;
  for (const [kind, { pkg, fields, start }] of Object.entries(K.KINDS)) {
    assert.ok(EXAMPLE_WIDGETS[pkg], pkg);
    const ids = manifestOf(pkg).options.map((o) => o.id);
    for (const id of [...fields, ...Object.keys(start(''))]) assert.ok(ids.includes(id), `${pkg}: ${id}`);
    assert.ok(existsSync(new URL(`../assets/first-run/make-${kind}.webp`, import.meta.url)), kind);
    assert.ok(K.COLORS.some((c) => c.color === start('').color), kind + ': its color is one of those shown');
  }
  assert.ok(K.dayOf(K.nextSaturday(new Date(2027, 0, 2))) === '2027-01-09', 'a Saturday counts to the next one');
  assert.equal(K.dayOf(K.nextSaturday(new Date(2026, 11, 30))), '2027-01-02');
});

test('the "+" panel lists the examples the server installs, with their own words', () => {
  const ctx = { CustomWidgetInstances: {} };
  ctx.window = ctx;
  vm.runInNewContext(readFileSync(new URL('../js/custom-widget/places.js', import.meta.url), 'utf8'), ctx);
  const list = plain(ctx.CustomWidgetPlaces.examples());
  assert.deepEqual(list.map((x) => x.id).sort(), Object.keys(EXAMPLE_WIDGETS).sort());
  for (const { id, name, desc } of list) assert.deepEqual([name, desc], [manifestOf(id).name, manifestOf(id).description], id);
});

test('its words are there in every language', () => {
  const used = new Set([...(KIT + FIELDS + MAKE).matchAll(/'(fm_[a-z_]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('_')));
  for (const kind of ['neon', 'count', 'drink']) { used.add('fm_' + kind); used.add(`fm_${kind}_sub`); }
  assert.ok(used.size > 20);
  for (const [code, own] of Object.entries(appStrings())) for (const key of used) assert.ok(own[key], `${code} ${key}`);
});
