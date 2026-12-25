// A Browser tile saved to My presets (GitHub #187): the preset keeps the address
// and whether the controls are hidden, adds a tile of its own on a page or as a
// tab, and the address never travels in a page's share code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const { capture, normalizePresets, insertPreset } = require('../js/presets/dashboard-presets.js');
const { seedBrowser, browserHost } = require('../js/presets/preset-tile-data.js');
const instances = require('../js/dashboard-instances.js');
const tabGroups = require('../js/dashboard-tabgroups/dashboard-tabgroups.js');

const SETUP = { tabs: [{ url: 'http://127.0.0.1:8080/' }, { url: 'http://deck.local/two' }], active: 1, chromeHidden: true };
const saved = (browser = SETUP, widget = 'browser') => ({
  id: 'ps_1', name: 'Stream Deck', kind: 'widget', gridCols: 24, data: { widget, w: 8, h: 6, browser },
});
const tile = (visible) => ({ x: 0, y: 0, w: 8, h: 6, page: 'dashboard', visible });
const layoutWith = (browserVisible) => ({
  widgets: { browser: tile(browserVisible), notes: tile(true) },
  groups: {}, copies: [], pages: [{ id: 'dashboard' }],
});

function withWindow(fn) {
  globalThis.window = { DashboardInstances: instances };
  try { return fn(); } finally { delete globalThis.window; }
}

test('a saved Browser keeps its address and hidden controls through a restart', () => {
  const [first] = normalizePresets([saved()], ['browser']);
  const [again] = normalizePresets(JSON.parse(JSON.stringify([first])), ['browser']);
  assert.deepEqual(again.data.browser, SETUP);
  assert.equal(again.name, 'Stream Deck');
});

test('only a Browser preset carries an address, and an empty one carries nothing', () => {
  const [notes] = normalizePresets([saved(SETUP, 'notes')], ['notes']);
  assert.equal(notes.data.browser, undefined);
  const [blank] = normalizePresets([saved({ tabs: [{ url: '' }], active: 0, chromeHidden: false })], ['browser']);
  assert.equal(blank.data.browser, undefined);
  const [junk] = normalizePresets([saved({ tabs: 'no', chromeHidden: true })], ['browser']);
  assert.equal(junk.data.browser, undefined);
});

test('inserting a saved Browser always makes a new tile, even with the first one removed', () => {
  withWindow(() => {
    const layout = layoutWith(false);
    const [preset] = normalizePresets([saved()], ['browser']);
    const one = insertPreset(layout, preset, 'dashboard');
    const two = insertPreset(layout, preset, 'dashboard');
    assert.match(one.id, /^browser~/);
    assert.notEqual(one.id, two.id);
    assert.equal(layout.widgets.browser.visible, false, 'the removed tile keeps what it held');
    assert.deepEqual(layout.copies.map((c) => c.id), [one.id, two.id]);
  });
});

test('a preset with no Browser setup still reuses the removed tile', () => {
  withWindow(() => {
    const layout = layoutWith(false);
    const res = insertPreset(layout, { kind: 'widget', data: { widget: 'browser', w: 8, h: 6 } }, 'dashboard');
    assert.equal(res.id, 'browser');
    assert.equal(layout.copies.length, 0);
  });
});

test('capture never reads an address, so a page share code cannot carry one', () => {
  const layout = layoutWith(true);
  for (const data of [capture(layout, 'widget', 'browser'), capture(layout, 'page', null, 'dashboard', ['browser', 'notes'])]) {
    assert.doesNotMatch(JSON.stringify(data), /url|http/);
  }
});

test('each tile gets its own copy of the address', () => {
  const setup = structuredClone(SETUP);
  const tiles = seedBrowser({}, { copies: [{ id: 'browser~aa' }] }, 'browser~aa', setup);
  tiles['browser~aa'].tabs[0].url = 'http://changed/';
  assert.equal(setup.tabs[0].url, 'http://127.0.0.1:8080/');
});

test('when the settings are full, the entries of removed tiles make room', () => {
  const full = Object.fromEntries(Array.from({ length: 32 }, (_, i) => ['browser~t' + i, { tabs: [{ url: 'http://a/' }] }]));
  const layout = { copies: [{ id: 'browser~t0' }, { id: 'browser~new' }] };
  assert.deepEqual(Object.keys(seedBrowser(full, layout, 'browser~new', SETUP)).sort(), ['browser~new', 'browser~t0']);
  const roomy = { 'browser~gone': { tabs: [{ url: 'http://a/' }] } };
  assert.ok(seedBrowser(roomy, layout, 'browser~new', SETUP)['browser~gone'], 'nothing is dropped while there is room');
});

test('the line under a preset shows the host only, never a password or a token', () => {
  const host = (url) => browserHost({ tabs: [{ url }], active: 0 });
  assert.equal(host('https://me:secret@nas.local:5001/x?token=abc'), 'nas.local:5001');
  assert.equal(host('localhost:3000'), 'localhost:3000');
  assert.equal(host(''), '');
});

test('as a tab, a saved Browser is a second tile even next to the first one', () => {
  const layout = layoutWith(true);
  const order = [];
  globalThis.getDashboardLayout = () => layout;
  globalThis.saveDashboardLayout = () => order.push('save');
  globalThis.window = { DashboardInstances: instances };
  try {
    const added = tabGroups.addAsTab('browser', 'browser', { seed: (l, id) => order.push('seed ' + id) });
    assert.match(added, /^browser~/);
    assert.deepEqual(order, ['seed ' + added, 'save'], 'the address is there before the tile is drawn');
    const group = Object.values(layout.groups)[0];
    assert.deepEqual(group.members, ['browser', added]);
  } finally {
    delete globalThis.getDashboardLayout; delete globalThis.saveDashboardLayout; delete globalThis.window;
  }
});

function pickerWith(presets) {
  const calls = [];
  const sandbox = {
    window: { PresetTileData: require('../js/presets/preset-tile-data.js') },
    getDashboardPresets: () => presets,
    insertDashboardPreset: (id, page) => calls.push(['page', id, page]),
    t: (key) => key,
  };
  sandbox.window.DashboardTabGroups = { addAsTab: (widget, target, opts) => calls.push(['tab', widget, target, typeof opts.seed]) };
  vm.runInNewContext(readFileSync(new URL('../js/presets/my-presets.js', import.meta.url), 'utf8'), sandbox);
  return { calls, items: (ctx) => sandbox.window.MyPresets.pickerItems({ close() {}, builtins: [], ...ctx }) };
}

test('Add tile lists every preset that can be added; Add as tab only single tiles', () => {
  const group = { id: 'g', name: 'Pair', kind: 'group', data: { members: ['notes', 'browser'] } };
  const placed = { id: 'n', name: 'Notes', kind: 'widget', data: { widget: 'notes' } };
  const { items } = pickerWith([saved(), group, placed]);
  assert.deepEqual([...items({ pageId: 'dashboard' }).map((i) => i.label)], ['Stream Deck', 'Pair']);
  assert.deepEqual([...items({ tabTarget: 'media' }).map((i) => i.label)], ['Stream Deck']);
  const offered = items({ pageId: 'dashboard', builtins: [{ id: 'notes' }] });
  assert.ok(offered.some((i) => i.label === 'Notes'), 'a plain tile preset shows while its widget is offered');
});

test('picking a preset adds it where the panel was opened from', () => {
  const { items, calls } = pickerWith([saved()]);
  items({ pageFor: () => 'page-2' })[0].pick();
  items({ tabTarget: 'media' })[0].pick();
  assert.deepEqual(calls, [['page', 'ps_1', 'page-2'], ['tab', 'browser', 'media', 'function']]);
});

test('a saved page brings its own page: none is made for it', () => {
  const { items, calls } = pickerWith([{ id: 'ps_2', kind: 'page', name: 'Mine', data: { items: [{ widget: 'media' }] } }]);
  items({ pageFor: () => { throw new Error('a page was made'); } })[0].pick();
  assert.deepEqual(calls, [['page', 'ps_2', null]]);
});
