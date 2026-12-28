// Updates and the gallery when "widgets only" has no dashboard: the
// countdown card the automatic update never showed anywhere (since 4.11.11),
// the screen a loaded dashboard opens from `?open=`, the driver's way there,
// and the app catching up with its dashboard from the hidden driver page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs'; // browser files too: it reads them through ./browser-source.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DashboardOpen = require('../js/grid/dashboard-open.js');
const ShellDriver = require('../js/widget-sdk/shell-driver.js');
const AlertToasts = require('../js/alerts/alert-toasts.js');

const ID = '0123456789abcdef';

test('the supporter pass: What\'s New in the alerts window asks for it by name', () => {
  assert.deepEqual(DashboardOpen.parse('?open=supporters&id=' + ID), { open: 'supporters' });
  const opened = [];
  globalThis.window = { CommunityGallery: { openSupporters: () => opened.push('supporters'), openSparks: () => opened.push('sparks') } };
  try {
    assert.equal(DashboardOpen.run({ open: 'supporters' }), true);
    assert.equal(DashboardOpen.run({ open: 'sparks' }), true);
    assert.deepEqual(opened, ['supporters', 'sparks']);
    globalThis.window = {};
    assert.equal(DashboardOpen.run({ open: 'supporters' }), false);
  } finally { delete globalThis.window; }
});

test("the desktop Bit tapped: its pocket or its room, alone in the menu's window, and nothing else rides along", () => {
  assert.deepEqual(DashboardOpen.parse('?open=pocket&id=' + ID), { open: 'pocket' });
  assert.deepEqual(DashboardOpen.parse('?open=bitroom&kind=x'), { open: 'bitroom' });
  assert.equal(DashboardOpen.sheetAddress({ open: 'pocket' }), '/?panel=sheet&open=pocket');
  assert.equal(DashboardOpen.sheetAddress({ open: 'bitroom' }), '/?panel=sheet&open=bitroom');
  const asked = [];
  globalThis.window = { BitCompanion: { pocket: (o) => asked.push(['pocket', o.sheet]), room: () => asked.push(['room']) } };
  try {
    assert.equal(DashboardOpen.run({ open: 'pocket' }), true);
    assert.equal(DashboardOpen.run({ open: 'bitroom' }), true);
    assert.deepEqual(asked, [['pocket', true], ['room']]);
    globalThis.window = {};
    assert.equal(DashboardOpen.run({ open: 'pocket' }), false, 'no Bit on this page: said, not pretended');
  } finally { delete globalThis.window; }
});

test('the disk screen: asked for by name it opens in a window, whose file is fetched the first time', () => {
  assert.deepEqual(DashboardOpen.parse('?open=disk&id=' + ID), { open: 'disk' });
  assert.equal(DashboardOpen.sheetAddress({ open: 'disk' }), '/?panel=sheet&open=disk');
  let opened = 0;
  const tags = [];
  globalThis.window = {};
  globalThis.document = {
    createElement: () => ({ addEventListener(_type, fn) { this.loaded = fn; } }),
    head: { append: (tag) => tags.push(tag) },
  };
  try {
    assert.equal(DashboardOpen.run({ open: 'disk' }), true);
    assert.deepEqual(tags.map((tag) => tag.src), ['js/disk-widget/disk-window.js']);
    globalThis.window.DiskWindow = { open: () => { opened += 1; } };
    tags[0].loaded();
    assert.equal(DashboardOpen.run({ open: 'disk' }), true);
    assert.deepEqual([opened, tags.length], [2, 1]);
  } finally { delete globalThis.window; delete globalThis.document; }
});

test("What's New: asked for by name, it opens where the stage can, and a page without it says so", () => {
  assert.deepEqual(DashboardOpen.parse('?open=whatsnew&id=' + ID), { open: 'whatsnew' });
  assert.equal(DashboardOpen.sheetAddress({ open: 'whatsnew' }), '/?panel=sheet&open=whatsnew');
  const read = [];
  globalThis.window = { XenonWhatsNew: { reopen: () => read.push('stage') } };
  try {
    assert.equal(DashboardOpen.run({ open: 'whatsnew' }), true);
    assert.deepEqual(read, ['stage']);
    globalThis.window = {};
    assert.equal(DashboardOpen.run({ open: 'whatsnew' }), false);
  } finally { delete globalThis.window; }
});

test('macro: the key editor, with a key id only if it is one', () => {
  assert.deepEqual(DashboardOpen.normalize({ open: 'macro' }), { open: 'macro' });
  assert.deepEqual(DashboardOpen.normalize({ open: 'macro', id: 'k_12-a' }), { open: 'macro', id: 'k_12-a' });
  assert.deepEqual(DashboardOpen.normalize({ open: 'macro', id: '../x' }), { open: 'macro' });
  assert.ok(DashboardOpen.sheet({ open: 'macro', id: 'k1' }), 'it opens in the menu window');
});

test('only the update, the gallery, the mixer and the chat can be asked for, with safe values only', () => {
  const { normalize, parse } = DashboardOpen;
  assert.deepEqual(parse('?shell=main&full=1&open=update'), { open: 'update' });
  assert.deepEqual(parse('?open=update&filter=video&id=' + ID), { open: 'update' }, 'the update takes nothing else');
  assert.deepEqual(parse('?open=mixer&id=' + ID), { open: 'mixer' });
  assert.deepEqual(parse('?open=chat&prompt=hi'), { open: 'chat' }, 'a question never comes from the address');
  assert.deepEqual(parse('?open=gallery&filter=video&id=' + ID), { open: 'gallery', filter: 'video', id: ID });
  assert.deepEqual(parse('?open=gallery&filter=all&id=../../x'), { open: 'gallery' });
  assert.deepEqual(parse('?open=gallery&id=' + ID.toUpperCase()), { open: 'gallery' });
  // A message's Store button: the entry's page, nothing else rides along.
  assert.deepEqual(parse('?open=store&entry=nitrato-october&kind=theme&id=' + ID), { open: 'store', entry: 'nitrato-october' });
  assert.deepEqual(parse('?open=store&entry=../../x'), { open: 'store' });
  for (const bad of ['', '?open=Update', '?open=javascript:alert(1)', '?full=1']) {
    assert.equal(parse(bad), null, bad);
  }
  assert.equal(normalize(null), null);
  assert.equal(normalize({ open: 'gallery', filter: ['video'] }).filter, undefined);
});

test('the Xenon menu opens the dashboard or one Settings category, never a made-up one', () => {
  const { parse, query } = DashboardOpen;
  assert.deepEqual(parse('?open=dashboard&cat=capture'), { open: 'dashboard' });
  assert.deepEqual(parse('?open=settings&cat=capture'), { open: 'settings', cat: 'capture' });
  assert.deepEqual(parse('?open=settings&cat=../x'), { open: 'settings' }, 'an unknown category opens Settings as it was');
  assert.deepEqual(parse('?open=settings'), { open: 'settings' });
  assert.equal(query({ open: 'settings', cat: 'appearance' }), '&open=settings&cat=appearance');
  // Every category the menu opens is one the dashboard and the shell accept.
  const menu = read('../menu/xenon-menu.js') + read('../menu/menu-look.js');
  const spec = read('../../apps/native/src-tauri/src/layers/spec.rs');
  const cats = [...menu.matchAll(/open\('settings:([a-z]+)'\)/g)].map((m) => m[1]);
  assert.ok(cats.length >= 2);
  for (const cat of cats) {
    assert.ok(DashboardOpen.SETTINGS_CATS.includes(cat), cat);
    assert.match(spec, new RegExp('"' + cat + '"'), 'spec.rs SETTINGS_CATS lacks ' + cat);
  }
});

test('every category the menu can ask for is a real pane of Settings, Ambient included', () => {
  const html = read('../index.html');
  for (const cat of DashboardOpen.SETTINGS_CATS) {
    const pane = DashboardOpen.SETTINGS_PANES[cat] || cat;
    assert.ok(html.includes('data-settings-cat="' + pane + '"'), cat + ' would open an empty Settings');
  }
  const asked = [];
  const had = globalThis.window;
  globalThis.window = { openSettings: (cat) => asked.push(cat) };
  try {
    DashboardOpen.run({ open: 'settings', cat: 'ambient' });
    DashboardOpen.run({ open: 'settings', cat: 'capture' });
    DashboardOpen.run({ open: 'settings' });
  } finally { globalThis.window = had; }
  assert.deepEqual(asked, ['lock', 'capture', undefined]);
});

test('the Xenon menu opens the Store and the Sparks on the dashboard, through the shell too', () => {
  const { parse, run } = DashboardOpen;
  assert.deepEqual(parse('?open=store&id=x'), { open: 'store' });
  assert.deepEqual(parse('?open=store&kind=ambient'), { open: 'store', kind: 'ambient' });
  assert.deepEqual(parse('?open=store&kind=__screen'), { open: 'store', kind: '__screen' });
  assert.deepEqual(parse('?open=store&kind=__pump'), { open: 'store', kind: '__pump' });
  assert.deepEqual(parse('?open=store&kind=__installed'), { open: 'store', kind: '__installed' });
  assert.deepEqual(parse('?open=store&kind=theme'), { open: 'store' }, 'only the kinds the menu opens on');
  assert.deepEqual(parse('?open=sparks'), { open: 'sparks' });
  const spec = read('../../apps/native/src-tauri/src/layers/spec.rs');
  assert.match(spec, /Some\("store"\) if menu/);
  assert.match(spec, /Some\("sparks"\) =>/);
  const opened = [];
  const had = globalThis.window;
  globalThis.window = { CommunityGallery: { open: () => opened.push('store'), openSparks: () => opened.push('sparks') } };
  try {
    assert.equal(run({ open: 'store' }), true);
    assert.equal(run({ open: 'sparks' }), true);
    assert.deepEqual(opened, ['store', 'sparks']);
    globalThis.window = {};
    assert.equal(run({ open: 'store' }), false, 'no Store on this page: said, not pretended');
  } finally {
    globalThis.window = had;
  }
});

test('the driver goes to the dashboard with the gallery open, never with anything else', () => {
  assert.equal(ShellDriver.galleryUrl({ filter: 'screenshot', id: ID }), '/?shell=main&full=1&open=gallery&filter=screenshot&id=' + ID);
  assert.equal(ShellDriver.galleryUrl({ open: 'update', filter: 'x', id: 'nope' }), '/?shell=main&full=1&open=gallery',
    'a payload cannot turn the gallery into another screen');
  assert.equal(ShellDriver.galleryUrl(null), '/?shell=main&full=1&open=gallery');
  const src = read('../js/widget-sdk/shell-driver.js');
  assert.match(src, /es\.addEventListener\('gallery_open', onGalleryOpen\);/);
  const html = read('../shell-driver.html');
  const at = (f) => html.indexOf('<script src="js/' + f + '"></script>');
  assert.ok(at('grid/dashboard-open.js') > 0 && at('grid/dashboard-open.js') < at('widget-sdk/shell-driver.js'));
  assert.ok(at('update/update.js') > 0 && at('update/update.js') < at('widget-sdk/shell-driver.js'));
});

function withWindow(win, fn) {
  const prev = globalThis.window;
  globalThis.window = win;
  try { return fn(); } finally { globalThis.window = prev; }
}

test('run(): the gallery opens where asked, the update starts the native flow only when there is one', async () => {
  const opened = [];
  const flows = [];
  let info = { updateAvailable: true, latest: '4.12.0' };
  const win = {
    CaptureGallery: { open: (o) => opened.push(o) },
    XenonUpdate: { check: async () => info, nativeOrchestrate: (i) => flows.push(i.latest), hasUpdate: (i) => !!i && (i.updateAvailable || i.appBehind === true) },
  };
  withWindow(win, () => {
    assert.equal(DashboardOpen.run({ open: 'gallery', filter: 'video', id: ID }), true);
    assert.equal(DashboardOpen.run({ open: 'update' }), true);
    assert.equal(DashboardOpen.run({ open: 'settings' }), false);
  });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(opened, [{ filter: 'video', id: ID }]);
  assert.deepEqual(flows, ['4.12.0']);
  info = { updateAvailable: false };
  withWindow(win, () => DashboardOpen.run({ open: 'update' }));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(flows, ['4.12.0'], 'already installed meanwhile: nothing starts');
  // On a Mac the dashboard updates itself and the app waits for a tap: from "widgets only" that tap opens this page.
  info = { updateAvailable: false, appBehind: true, latest: '4.13.0' };
  withWindow(win, () => DashboardOpen.run({ open: 'update' }));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(flows, ['4.12.0', '4.13.0'], 'only the app is behind: its update starts');
  withWindow({}, () => assert.equal(DashboardOpen.run({ open: 'gallery' }), false));
});

test('the dashboard reads ?open= once, after its scripts, and drops it from the address', () => {
  const src = read('../js/grid/dashboard-open.js');
  assert.match(src, /window\.addEventListener\('load', fromAddress, \{ once: true \}\)/);
  assert.match(src, /PARAMS\.forEach\(\(k\) => url\.searchParams\.delete\(k\)\)/);
  assert.match(src, /hasAttribute\('data-shell-driver'\)/, 'the driver never runs it on itself');
  const html = read('../index.html');
  const at = (f) => html.indexOf('<script src="js/' + f + '"></script>');
  assert.ok(at('update/update.js') < at('grid/dashboard-open.js') && at('capture-gallery/capture-gallery.js') < at('grid/dashboard-open.js'));
});

test('the countdown card: built once for both surfaces, on the dashboard too', () => {
  const t = (k) => k;
  const later = () => {};
  const card = AlertToasts.autoUpdate({ phase: 'countdown', version: 'V4.12.0', seconds: 45 }, { t }, later);
  assert.equal(card.message, 'Version 4.12.0. The app restarts on its own.');
  assert.equal(card.duration, 45000);
  assert.equal(card.actions[0].onClick, later);
  assert.equal(AlertToasts.autoUpdate({ phase: 'countdown', version: '4.12.0' }, { t }).duration, 60000);
  assert.equal(AlertToasts.autoUpdate({ phase: 'countdown' }, { t }).actions, undefined);
  for (const phase of ['cancelled', 'applying', 'failed']) assert.equal(AlertToasts.autoUpdate({ phase }, { t }), null);
  const main = read('../js/main.js');
  assert.match(main, /es\.addEventListener\('update_auto', e => \{ try \{ onAutoUpdate\(JSON\.parse\(e\.data\)\); \} catch \{\} \}\);/);
  const fn = main.slice(main.indexOf('function onAutoUpdate(d)'), main.indexOf('function postponeAutoUpdate'));
  assert.match(fn, /isLayerPage\(\)\) return;/);
  assert.match(fn, /window\.XenonToast\.dismiss\(autoUpdateToastId\)/);
  assert.match(main, /fetch\(SERVER \+ '\/update\/auto\/postpone', \{ method: 'POST'/);
});

test('the update card: worded like the native one, the version clipped, no card without an update', () => {
  const t = (k) => k;
  assert.equal(AlertToasts.updateAvailable({ updateAvailable: false, latest: '9.9.9' }, { t }), null);
  assert.equal(AlertToasts.updateAvailable(null, { t }), null);
  const open = () => {};
  const card = AlertToasts.updateAvailable({ updateAvailable: true, latest: 'v' + '9'.repeat(80) }, { t }, open);
  assert.equal(card.title, 'Update available');
  assert.ok(card.message.length < 80);
  assert.equal(card.onClick, open);
  assert.equal(card.actions, undefined);
});

test('the driver keeps the app catching up with its dashboard, with nothing drawn', () => {
  const src = read('../js/update/update.js');
  const boot = src.slice(src.indexOf('  async function boot() {'));
  assert.match(boot.slice(0, 900), /if \(isShellDriver\(\)\) \{ catchUpShell\(await check\(false\)\); return; \}/);
  const view = src.slice(src.indexOf('function shellPhaseView()'), src.indexOf('function catchUpShell('));
  assert.match(view, /if \(isShellDriver\(\)\) return \{ setTitle\(\) \{\}, setSub\(\) \{\}, fail\(\) \{\} \};/);
  const catchUp = src.slice(src.indexOf('function catchUpShell('), src.indexOf('// ── Indicators'));
  assert.doesNotMatch(catchUp, /showUpdatingOverlay\(\)/, 'every app-half start goes through the view');
});

test('the shell takes open-dashboard from the alerts window and the menu only, for the screens they offer', () => {
  const mod = read('../../apps/native/src-tauri/src/layers/mod.rs');
  assert.match(mod, /"xenon-app" if alerts \|\| kind == Kind::Menu => \{/);
  assert.match(mod, /spec::dashboard_page\(url\.path\(\), open\.as_deref\(\), cat\.as_deref\(\), menu\)/);
  assert.match(mod, /open_asked_dashboard\(app, url, kind == Kind::Menu\)/);
  const monitor = read('../../apps/native/src-tauri/src/monitor.rs');
  assert.match(monitor, /pub fn open_dashboard\(app: &AppHandle, page: &'static str, cat: Option<&'static str>\)/);
});

// A Deck shortcut's mixer or chat step in "widgets only" (shell-driver.js
// deckStepPlan): the driver becomes the dashboard with that screen open.
test('the driver takes the mixer and the written chat, never the voice or a sound', () => {
  const { deckStepPlan } = ShellDriver;
  assert.deepEqual(deckStepPlan({ type: 'appMixer' }), { open: 'mixer', ask: '' });
  assert.deepEqual(deckStepPlan({ type: 'ai', mode: 'open' }), { open: 'chat', ask: '' });
  assert.deepEqual(deckStepPlan({ type: 'ai', mode: 'prompt', prompt: '  how hot is the GPU?  ' }), { open: 'chat', ask: 'how hot is the GPU?' });
  assert.deepEqual(deckStepPlan({ type: 'ai', prompt: 'x' }), { open: 'chat', ask: 'x' }, 'no mode = prompt, as deck.js');
  for (const other of [{ type: 'ai', mode: 'voice' }, { type: 'playSound', file: 'a.mp3' }, { type: 'soundStopAll' }, null, 'appMixer']) {
    assert.equal(deckStepPlan(other), null, JSON.stringify(other));
  }
  assert.equal(ShellDriver.MAIN_URL + '&full=1' + DashboardOpen.query({ open: 'chat' }), '/?shell=main&full=1&open=chat');
});

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('the question waits in the tab, is asked once, and never when stale', () => {
  const { storeAsk, takeAsk } = DashboardOpen;
  const store = memStore();
  assert.equal(storeAsk('  ciao Bit  ', store), true);
  assert.equal(takeAsk(store), 'ciao Bit');
  assert.equal(takeAsk(store), '', 'taken once');
  assert.equal(storeAsk('   ', store), false, 'nothing to ask');
  storeAsk('old', store);
  assert.equal(takeAsk(store, Date.now() + 61 * 1000), '', 'a reload a minute later asks nothing');
  assert.equal(store.m.size, 0, 'and the stale one is gone');
  store.setItem('xenon.deckAsk', '{bad json');
  assert.equal(takeAsk(store), '');
  store.setItem('xenon.deckAsk', JSON.stringify({ text: 5, at: Date.now() }));
  assert.equal(takeAsk(store), '');
  assert.equal(storeAsk('x'.repeat(5000), store), true);
  assert.equal(takeAsk(store).length, 2000, 'bounded');
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
  assert.equal(storeAsk('x', broken), false);
  assert.equal(takeAsk(broken), '');
});

test('the dashboard opens the chat with the question, or the mixer', () => {
  const asked = [];
  const ran = [];
  const store = memStore();
  globalThis.window = {
    sessionStorage: store,
    aiAsk: (t) => asked.push(t),
    openMediaChat: () => asked.push('<chat>'),
    DeckClientRun: (a) => ran.push(a.type),
  };
  try {
    DashboardOpen.storeAsk('what time is it', store);
    assert.equal(DashboardOpen.run({ open: 'chat' }), true);
    assert.equal(DashboardOpen.run({ open: 'chat' }), true);
    assert.deepEqual(asked, ['what time is it', '<chat>'], 'asked once, then just the chat');
    assert.equal(DashboardOpen.run({ open: 'mixer' }), true);
    assert.deepEqual(ran, ['appMixer']);
    globalThis.window = { sessionStorage: store };
    assert.equal(DashboardOpen.run({ open: 'mixer' }), false, 'no Deck here: nothing pretends');
    assert.equal(DashboardOpen.run({ open: 'chat' }), false);
  } finally {
    delete globalThis.window;
  }
});

test('the driver claims before it leaves, and the question never rides in the address', () => {
  const src = read('../js/widget-sdk/shell-driver.js');
  const fn = src.slice(src.indexOf('function onDeckShortcut('), src.indexOf('function connect('));
  assert.ok(fn.indexOf('/deck/shortcut-claim') < fn.indexOf('go('), 'claim first');
  assert.match(fn, /D\.storeAsk\(plan\.ask, window\.sessionStorage\)/);
  assert.match(fn, /D\.query\(\{ open: plan\.open \}\)/, 'only the screen name goes in the URL');
  assert.match(src, /es\.addEventListener\('deck_shortcut', onDeckShortcut\)/);
});

// A tile's "Set up" button on a widget on the screen did nothing: Settings do not
// exist there. One helper: Settings on the dashboard, or the shell opens the
// dashboard on that category; every category it asks for is one both accept.
test('a tile Set up button opens Settings, from a widget on the screen in the menu window or through the shell', async () => {
  const vm = await import('node:vm');
  const run = async (search, answer) => {
    const calls = [];
    const posted = [];
    const fetch = async (url, o) => {
      posted.push(JSON.parse(o.body));
      if (!answer) throw new Error('server restarting');
      return { ok: true, json: async () => answer };
    };
    const ctx = { window: { location: { search, href: '' }, openSettings: (c) => calls.push(c) }, document: {}, console, fetch, SERVER: '' };
    vm.createContext(ctx);
    vm.runInContext(read('../js/utils.js'), ctx);
    vm.runInContext("openSettingsCategory('streaming')", ctx);
    await new Promise((r) => setTimeout(r, 0));
    return { calls, posted, href: ctx.window.location.href };
  };
  const toDashboard = 'xenon-app:open-dashboard?open=settings&cat=streaming';
  const asked = [{ sheet: { open: 'settings', cat: 'streaming' } }];
  assert.deepEqual(await run(''), { calls: ['streaming'], posted: [], href: '' });
  assert.deepEqual(await run('?panel=sheet'), { calls: ['streaming'], posted: [], href: '' }, 'a sheet has Settings itself');
  assert.deepEqual(await run('?layer=overlay:MON1', { where: 'screen' }), { calls: [], posted: asked, href: '' });
  assert.deepEqual(await run('?layer=overlay:MON1', { where: 'closed' }), { calls: [], posted: asked, href: toDashboard });
  assert.deepEqual(await run('?layer=overlay:MON1'), { calls: [], posted: asked, href: toDashboard });

  const spec = read('../../apps/native/src-tauri/src/layers/spec.rs');
  const files = ['discord-widget/discord-widget', 'smart-home/smart-home', 'media/spotify-widget', 'streaming/streamerbot-widget', 'streaming-page/streaming-page',
    'streaming/twitchwatch-widget', 'streaming/youtubelive-widget', 'streaming/youtube-widget', 'unifi-widget/unifi-widget', 'disk-widget/disk-widget', 'media/lyrics-view', 'windows-tiles/slideshow-widget',
    'system/sensor-access'];
  for (const f of files) {
    const src = read(`../js/${f}.js`);
    assert.doesNotMatch(src, /toggleSettings\(\)/, f + ' still opens Settings itself');
    const cats = [...src.matchAll(/openSettingsCategory\('([a-z]+)'\)/g)].map((m) => m[1]);
    assert.ok(cats.length, f);
    for (const cat of cats) {
      assert.ok(DashboardOpen.SETTINGS_CATS.includes(cat), f + ' ' + cat);
      assert.match(spec, new RegExp('"' + cat + '"'), 'spec.rs SETTINGS_CATS lacks ' + cat);
    }
  }
});

// The Xenon menu's Widgets section is the only one that asks for it: what is imported there
// goes on the screen at once (js/store-catalog/place-installed.js), as its Add list does.
test('the import dialog opens empty, set to place what it installs: nothing from the address reaches it', () => {
  const { parse, sheetAddress, run } = DashboardOpen;
  const opened = [];
  globalThis.window = { PresetShare: { openImport: (...args) => opened.push(args) } };
  try {
    assert.deepEqual(parse('?open=import&id=abc&kind=theme'), { open: 'import' });
    assert.equal(sheetAddress({ open: 'import' }), '/?panel=sheet&open=import');
    assert.equal(run({ open: 'import' }), true);
    assert.deepEqual(opened, [[undefined, { place: true }]]);
    window.PresetShare = undefined;
    assert.equal(run({ open: 'import' }), false, 'no dialog on this page: said, not pretended');
  } finally { delete globalThis.window; }
});
