// How a widget is made, right after the first run (js/first-run/first-make.js): with Bit, with Xenon Maker, with
// code: Bit and code build a real widget, which can be kept on the dashboard or on the desktop; Maker is a recording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import { appStrings } from './i18n-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const src = (name) => readFileSync(new URL(`../js/first-run/${name}.js`, import.meta.url), 'utf8');
const [KIT, FIELDS, STAGE, WAYS, KEEP, VIEW, MAKE] = ['first-make-kit', 'first-make-fields', 'first-make-stage', 'first-make-ways', 'first-make-keep', 'first-make-view', 'first-make'].map(src);
const starter = require('../../packages/core/src/starter-presets.js');
const { EXAMPLE_WIDGETS } = require('../widget-sdk/example-widgets.js');
const manifestOf = (id) => require(`../sdk-example/${id}/manifest.json`);
const plain = (v) => JSON.parse(JSON.stringify(v));   // out of the page's own realm

function page({ layers = true, remote = false, safeMode = false, usageMode = 'dashboard', bitOff = false, refuse = '', allow = true, placed = 'inst-1', broken = false, full = false } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  const make = document.createElement;
  document.createElement = (tag) => {
    const node = make(tag);
    node.focus = () => { document.activeElement = node; };
    if (tag === 'iframe') node.contentWindow = { said: [], postMessage(msg) { this.said.push(plain(msg)); } };
    if (tag === 'video') Object.assign(node, { playing: false, play() { this.playing = true; return Promise.resolve(); }, pause() { this.playing = false; } });
    return node;
  };
  const listeners = {};
  const timers = new Map();
  const seen = { actions: [], installed: [], marks: [], modes: [], events: [], asked: [], saved: 0, holds: [] };
  let id = 0;
  const packages = Object.keys(EXAMPLE_WIDGETS).map((pkg) => ({ id: pkg, entry: 'index.html', streams: manifestOf(pkg).streams || [] }));
  const ctx = {
    document, console: { ...console, warn() {} }, SERVER: 'http://x', t: (k) => (k === 'fm_bit_ask' ? 'a sign: {words}' : k), structuredClone, Intl,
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
      installExample: async (pkg) => { if (seen.broken ?? broken) throw new Error('no room'); seen.installed.push(pkg); },
      getPackages: async () => ({ packages }),
      assetBase: (pkg) => `http://x/sdk/widget/${pkg}/`,
      cachedPackages: () => packages,
      packageGranted: (pkg) => !!ctx.hubSettings.sdkWidgets.grants[pkg.id] && (!pkg.streams.length || seen.allowed === true),
      requestGrants: async ([pkg]) => { seen.actions.push('asked ' + pkg.id); if (allow) { ctx.hubSettings.sdkWidgets.grants[pkg.id] = {}; seen.allowed = true; } },
      placeCreated: async (pkg) => { seen.actions.push('dashboard ' + pkg); return placed; },
    },
  };
  let at = 'dashboard';
  ctx.getDashboardLayout = () => ({ pages: [{ id: 'dashboard' }, { id: 'own' }] });
  ctx.DashboardPager = { getCurrentPage: () => at, goToPage: (to) => { at = to; } };
  const place = ctx.CustomWidget.placeCreated;
  ctx.CustomWidget.placeCreated = (pkg) => { if (full) at = 'own'; return place(pkg); };
  ctx.window = ctx;
  vm.createContext(ctx);
  [KIT, FIELDS, STAGE, WAYS, KEEP, VIEW, MAKE].forEach((code) => vm.runInContext(code, ctx));
  const root = () => document.querySelector('.fm-overlay');
  const one = (sel) => root()?.querySelector(sel);
  return {
    ctx, seen, document, root, one, timers,
    M: ctx.XenonFirstMake,
    all: (sel) => [...root().querySelectorAll(sel)],
    way: () => root()?.dataset.way,
    // the demonstration to its end, as a tap on it does
    skip: () => one('.fm-tool')._handlers.click.forEach((fn) => fn({ target: { closest: () => null } })),
    press: async (node) => { node.click(); await settle(30); },
    fire: (ms) => [...timers].filter(([, x]) => x.ms === ms).forEach(([n, x]) => { timers.delete(n); x.fn(); }),
    hello: () => (listeners.message || []).forEach((fn) => fn({ source: one('.fm-frame').contentWindow, data: { xenonSdk: 1, type: 'hello' } })),
    said: () => one('.fm-frame').contentWindow.said,
  };
}
const opened = async (more, how) => { const p = page(more); assert.equal(await p.M.open(how), true); await settle(30); return p; };
const go = async (p, way) => {
  const input = p.all('.fm-tab input').find((n) => n.value === way);
  input._handlers.change.forEach((fn) => fn());
  await settle(30);
  return p;
};
const keep = (p) => p.press(p.one('.ua-go'));
const type = (input, value) => { input.value = value; for (const e of ['input', 'change', 'blur']) (input._handlers[e] || []).forEach((fn) => fn()); };

test('three ways, Bit first, and it is counted', async () => {
  const p = await opened();
  assert.deepEqual(p.all('.fm-tab input').map((n) => n.value), ['bit', 'maker', 'code']);
  assert.deepEqual([p.way(), p.seen.marks], ['bit', ['start.make']]);
  assert.ok(p.one('.sp-bit').mounted);
  const off = await opened({ bitOff: true });
  assert.deepEqual([off.all('.fm-tab input').map((n) => n.value), off.way(), off.one('.sp-bit')], [['maker', 'code'], 'maker', null], 'Bit off: nobody there');
});

test('each way is shown at work, says it is a demonstration, and leads to the real one', async () => {
  const p = await opened({}, { preset: 'gaming' });
  assert.equal(p.one('.fm-form').hidden, true, 'the fields come when it is built');
  p.skip();
  assert.deepEqual([p.one('.is-mine').textContent, p.one('.fm-form').hidden], ['a sign: GG', false]);
  assert.equal(p.one('.fm-note').children[0].textContent, 'fm_bit_note');
  await go(p, 'code');
  p.skip();
  assert.equal(p.one('.fm-link').href, 'https://xenon-app.com/create/#mcp');
  p.all('.fm-color input')[0]._handlers.change.forEach((fn) => fn());
  assert.equal(p.one('.fm-file mark').textContent, '#ff4fa3', 'the file has the color they picked');
});

test('Xenon Maker is the real one, recorded: nothing to install or keep, and "Done" goes on as finished', async () => {
  let finished;
  const p = await opened({}, { onClose: (how) => { finished = how; } });
  await go(p, 'maker');
  const film = p.one('.fm-film');
  assert.deepEqual([film.playing, film.muted, film.loop, film.controls, p.one('.fm-stage'), p.one('.fm-form')], [true, true, true, true, null, null]);
  assert.deepEqual([p.one('.fm-link').textContent, p.one('.fm-note').children[0].textContent], ['xenon-app.com/maker', 'fm_maker_note']);
  assert.deepEqual([p.one('.ua-go').textContent, p.one('.fm-leave').hidden, p.seen.installed], ['gear_card_done', true, ['my-neon']]);
  await go(p, 'bit');
  assert.deepEqual([film.playing, p.one('.fm-leave').hidden], [false, false], 'stopped where they left it');
  await go(p, 'maker');
  await p.press(p.one('.ua-go'));
  assert.deepEqual([p.root(), finished], [null, true]);
});

test('the files of the recording are where the page asks for them', () => {
  const ctx = { window: {}, t: (k) => k };
  vm.runInNewContext(KIT, ctx);
  let weight = 0;
  for (const file of Object.values(ctx.window.FirstMakeKit.WAYS.maker.film)) weight += statSync(new URL(`../${file}`, import.meta.url)).size;
  assert.ok(weight > 0 && weight <= 200 * 1024, `it ships in every update: ${weight} bytes`);
});

test('the tools it shows are those of the MCP server, and the keys of the file are the widget\'s own', async () => {
  const p = await go(await opened(), 'code');
  const tools = readFileSync(new URL('../../packages/mcp/src/tools.js', import.meta.url), 'utf8');
  for (const { textContent } of p.all('.fm-calls li')) assert.ok(tools.includes(`name: '${textContent}'`), textContent);
  const { streams, options } = manifestOf('my-drink');
  assert.deepEqual([streams, options[0].id], [['system'], 'color']);
});

test('nothing is left running by the way they go away from, and what they wrote there is kept', async () => {
  const p = await opened();
  p.skip();
  type(p.one('.fm-input'), 'Movie night');
  await go(p, 'code');
  await go(p, 'bit');
  assert.equal(p.one('.fm-input').value, 'Movie night');
  assert.deepEqual(p.seen.installed, ['my-neon', 'my-drink'], 'each one once');
  p.seen.esc();
  assert.equal(p.timers.size, 0);
});

test('it does not open on a phone, in safe mode, nor with widgets only where none can be drawn', async () => {
  for (const [more, how] of [[{ remote: true }, {}], [{ safeMode: true }, {}], [{ layers: false }, { dash: false }]]) {
    const p = page(more);
    assert.equal(await p.M.open(how), false);
    assert.equal(p.root(), null);
  }
  assert.equal((await opened({ layers: false })).M.isUp(), true, 'a dashboard in a browser can keep it');
});

test('the real widget starts once Bit has built it, with the words that suit the layout', async () => {
  const p = await opened({}, { preset: 'gaming' });
  assert.deepEqual(p.seen.installed, ['my-neon']);
  assert.equal(p.one('.fm-frame').getAttribute('sandbox'), 'allow-scripts');
  assert.equal(p.one('.fm-frame').src, 'http://x/sdk/widget/my-neon/index.html');
  p.hello();
  for (let i = 0; i < 40 && !p.one('.is-building'); i++) [...p.timers].filter(([, x]) => x.ms < 900).forEach(([n, x]) => { p.timers.delete(n); x.fn(); });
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
  const p = await opened({ placed: null });
  p.ctx.hubSettings.sdkWidgets.assign = { 'custom-1': 'my-neon' };
  await keep(p);
  assert.equal(p.one('.fm-said').textContent, 'fm_done_dash');
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
});

test('left while it was being kept: nothing is placed', async () => {
  const p = await opened();
  p.one('.ua-go').click();
  p.seen.esc();
  await settle(30);
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
  assert.ok(!p.seen.actions.includes('nothing to ask'), 'nor allowed');
  const drink = await go(await opened(), 'code');
  drink.one('.ua-go').click();
  drink.seen.esc();
  await settle(30);
  assert.ok(!drink.seen.actions.includes('asked my-drink'), 'nobody is there to answer');
});

test('gone to another way while one is being kept: it is kept, and the keys are those of the one on show', async () => {
  const p = await opened();
  p.one('.ua-go').click();
  await go(p, 'code');
  assert.ok(p.seen.actions.includes('dashboard my-neon'));
  assert.deepEqual([p.one('.ua-go').textContent, p.one('.fm-said').textContent], ['fm_keep_dash', '']);
  await go(p, 'bit');
  assert.deepEqual([p.one('.ua-go').textContent, p.one('.fm-said').textContent], ['gear_card_done', 'fm_done_dash']);
});

test('changed after it was kept: it is saved where it is, and before it goes on the desktop too', async () => {
  const words = (p) => p.seen.actions.filter((a) => a.option === 'words').map((a) => a.value);
  const p = await opened({}, { preset: 'gaming' });
  await keep(p);
  type(p.one('.fm-input'), 'Later');
  assert.deepEqual(words(p), ['GG'], 'once they pause');
  p.fire(400);
  await settle(30);
  assert.deepEqual(words(p), ['GG', 'Later']);
  type(p.one('.fm-input'), 'Last');
  await p.press(p.one('.fm-also'));
  assert.deepEqual([words(p), p.seen.actions.at(-1).type], [['GG', 'Later', 'Last'], 'layerPlace']);
  type(p.one('.fm-input'), 'At the end');
  await keep(p);
  assert.deepEqual([words(p).at(-1), p.root(), p.timers.size], ['At the end', null, 0]);
});

test('the page does not leave before the last change is saved', async () => {
  const p = page({ usageMode: 'widgets' });
  p.M.hold();
  await p.M.open({ dash: false });
  await settle(30);
  await keep(p);
  assert.equal(p.one('.ua-go').textContent, 'gear_card_done');
  type(p.one('.fm-input'), 'At the end');
  p.one('.ua-go').click();
  assert.deepEqual([p.root(), p.M.holds()], [null, true]);
  await settle(60);
  assert.deepEqual([p.seen.actions.some((a) => a.value === 'At the end'), p.M.holds()], [true, false]);
});

test('one press is one widget, however slow the PC and whatever they look at meanwhile', async () => {
  const p = await opened({ usageMode: 'widgets' }, { dash: false });
  p.one('.ua-go').click();
  p.all('.fm-tab input')[1]._handlers.change.forEach((fn) => fn());
  p.all('.fm-tab input')[0]._handlers.change.forEach((fn) => fn());
  assert.equal(p.one('.ua-go').getAttribute('aria-busy'), 'true', 'still being kept');
  p.one('.ua-go').click();
  await settle(60);
  assert.equal(p.seen.actions.filter((a) => a.type === 'layerPlace').length, 1);
  assert.equal(p.one('.fm-said').textContent, 'fm_done_desk');
});

test('pressed before the widget is installed: it is kept as soon as it is', async () => {
  const p = page();
  let there;
  const install = p.ctx.CustomWidget.installExample;
  p.ctx.CustomWidget.installExample = (id) => new Promise((resolve) => { there = () => resolve(install(id)); });
  await p.M.open();
  await keep(p);
  assert.equal(p.one('.fm-said').textContent, '');
  there();
  await settle(60);
  assert.deepEqual([p.one('.fm-said').textContent, p.seen.installed], ['fm_done_dash', ['my-neon']]);
});

test('coming back to one already kept leaves the keyboard on the ways', async () => {
  const p = await opened();
  await keep(p);
  assert.equal(p.document.activeElement.textContent, 'gear_card_done');
  await go(p, 'code');
  const input = p.all('.fm-tab input')[0];
  input.focus();
  await go(p, 'bit');
  assert.equal(p.document.activeElement, input);
  assert.equal(p.one('.fm-leave').hidden, true, '"Done" is there');
});

test('no words go back to the last good ones', async () => {
  const p = await opened();
  p.skip();
  const words = p.one('.fm-input');
  const first = words.value;
  type(words, '  ');
  assert.equal(words.value, first);
  type(words, 'The sea');
  type(words, '');
  assert.equal(words.value, 'The sea', 'their own, not the ones it started with');
});

test('one that cannot be installed says so, and the next way is still there', async () => {
  const p = await opened({ broken: true });
  assert.deepEqual([p.one('.fm-said').textContent, p.one('.fm-said').className], ['fm_fail', 'fm-said is-bad']);
  await go(p, 'code');
  assert.equal(p.one('.fm-said').textContent, 'fm_fail');
  p.seen.broken = false;
  await keep(p);
  await settle(60);
  assert.deepEqual([p.one('.fm-said').textContent, p.seen.installed], ['fm_done_dash', ['my-drink']], 'the key tries again, and keeps it');
  p.seen.esc();
  assert.equal(p.timers.size, 0);
});

test('"Open the chat" opens it: here with a dashboard, over the main screen without one', async () => {
  const here = await opened();
  await here.press(here.one('.fm-link'));
  assert.deepEqual([here.seen.asked, here.root()], [[''], null]);
  const none = await opened({}, { dash: false });
  await none.press(none.one('.fm-link'));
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
  const p = await opened();
  p.hello();
  p.skip();
  const input = p.one('.fm-input');
  input.value = 'Movie night';
  input._handlers.input.forEach((fn) => fn());
  p.all('.fm-color input')[5]._handlers.change.forEach((fn) => fn());
  assert.deepEqual(p.said().at(-1), { xenonSdk: 1, type: 'options', values: { words: 'Movie night', color: '#34d8ff' } });
});

test('kept on the dashboard: the options first, the permission, the settings saved, then its place', async () => {
  const p = await opened({}, { preset: 'gaming' });
  await keep(p);
  assert.deepEqual(plain(p.seen.actions), [
    { type: 'widgetOption', widget: 'my-neon', option: 'words', value: 'GG' },
    { type: 'widgetOption', widget: 'my-neon', option: 'color', value: '#ff4fa3' },
    'nothing to ask', 'settings saved', 'dashboard my-neon',
  ]);
  assert.equal(p.one('.fm-said').textContent, 'fm_done_dash');
  assert.deepEqual(p.seen.marks, ['start.make', 'start.make.keep']);
});

test('a full page gives it one of its own: it says which, and the end is back on the first page', async () => {
  const p = await opened({ full: true });
  await keep(p);
  assert.equal(p.ctx.DashboardPager.getCurrentPage(), 'own');
  assert.equal(p.one('.fm-said').textContent, 'fm_done_page');
  p.all('.ua-go').at(-1).click();
  assert.equal(p.root(), null);
  assert.equal(p.ctx.DashboardPager.getCurrentPage(), 'dashboard');
});

test('then on the desktop too: the PC shows both, and the later card about it is not needed', async () => {
  const p = await opened();
  await keep(p);
  await p.press(p.one('.fm-also'));
  assert.deepEqual(plain(p.seen.actions.at(-1)), { type: 'layerPlace', surface: 'desktop', position: 'bottom-right', size: 'medium', widget: 'my-neon' });
  assert.deepEqual([p.seen.modes, p.ctx.hubSettings.deskOfferSeen, p.one('.fm-said').textContent, p.one('.fm-also')], [['both'], true, 'fm_done_desk', null]);
  const browser = await opened({ layers: false });
  await keep(browser);
  assert.equal(browser.one('.fm-also'), null, 'nothing draws on this desktop');
});

test('widgets only: it goes on the desktop, never on a dashboard', async () => {
  const p = await opened({ usageMode: 'widgets' }, { dash: false });
  assert.equal(p.one('.ua-go').textContent, 'fm_keep_desk');
  await keep(p);
  assert.equal(p.seen.actions.at(-1).type, 'layerPlace');
  assert.ok(!p.seen.actions.includes('dashboard my-neon'));
  assert.deepEqual(p.seen.marks, ['start.make', 'start.make.keep', 'start.make.desk']);
});

test('the drink moves on made-up readings, and a no to its permission leaves it there', async () => {
  const p = await go(await opened({ allow: false }), 'code');
  p.hello();
  p.skip();
  p.fire(1100);
  assert.deepEqual([p.said().at(-1).stream, typeof p.said().at(-1).data.cpu], ['system', 'number']);
  await keep(p);
  assert.deepEqual([p.one('.ua-go').textContent, p.one('.fm-said').textContent, p.one('.ua-go').getAttribute('aria-busy')], ['fm_keep_dash', '', null]);
  assert.equal(p.seen.actions.at(-1), 'asked my-drink', 'and nothing is placed');
  const yes = await go(await opened(), 'code');
  await keep(yes);
  assert.deepEqual([yes.seen.actions.includes('nothing to ask'), yes.seen.actions.slice(-3)], [false, ['asked my-drink', 'settings saved', 'dashboard my-drink']]);
});

test('what could not be saved or placed says so, and can be tried again', async () => {
  for (const more of [{ refuse: 'widgetOption' }, { placed: null }]) {
    const p = await opened(more);
    await keep(p);
    assert.deepEqual([p.one('.fm-said').textContent, p.one('.ua-go').textContent, p.one('.ua-go').getAttribute('aria-busy')], ['fm_fail', 'fm_keep_dash', null]);
  }
});

test('every way out leaves nothing behind, and only what was kept counts as finished', async () => {
  const ends = [];
  const run = async (leave) => {
    const p = await opened({}, { onClose: (finished) => ends.push(finished) });
    await leave(p);
    assert.deepEqual([p.root(), p.timers.size, p.seen.released], [null, 0, true]);
  };
  await run(async (p) => p.seen.esc());
  await run(async (p) => { p.hello(); p.skip(); p.fire(180000); });
  await run(async (p) => { await p.press(p.one('.fm-leave')); });
  await run(async (p) => { await keep(p); await keep(p); });
  await run(async (p) => { await keep(p); await go(p, 'code'); await p.press(p.one('.fm-leave')); });
  await run(async (p) => { await keep(p); p.seen.esc(); });
  await run(async (p) => { await keep(p); await p.press(p.one('.fm-link')); });
  assert.deepEqual(ends, [false, false, false, true, true, true, false], 'the chat is open: nothing over it');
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
  for (const [way, { pkg, fields, start, film }] of Object.entries(K.WAYS)) {
    if (film) continue;
    assert.ok(EXAMPLE_WIDGETS[pkg], pkg);
    const ids = manifestOf(pkg).options.map((o) => o.id);
    for (const id of [...fields, ...Object.keys(start(''))]) assert.ok(ids.includes(id), `${pkg}: ${id}`);
    assert.ok(K.COLORS.some((c) => c.color === start('').color), way + ': its color is one of those shown');
  }
  for (const id of starter.IDS) assert.ok(K.WAYS.bit.start(id).words, id);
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
  const used = new Set([...(KIT + FIELDS + WAYS + MAKE).matchAll(/'(fm_[a-z_]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('_')));
  for (const way of ['bit', 'maker', 'code']) used.add(`fm_${way}_note`);
  assert.ok(used.size > 20);
  for (const [code, own] of Object.entries(appStrings())) for (const key of used) assert.ok(own[key], `${code} ${key}`);
});

test('the window says when it covers the page: after its fade, never when it will not come', async () => {
  const p = page();
  assert.equal(p.M.covering(), null, 'nothing is coming');
  p.M.expect(Promise.resolve(true));
  let covered;
  const said = p.M.covering().then((v) => { covered = v; });
  await settle();
  assert.equal(covered, undefined, 'there, but still fading in');
  p.fire(280);
  await said;
  assert.equal(covered, true);
  p.M.expect(Promise.resolve(false));
  assert.equal(await p.M.covering(), false);
});
