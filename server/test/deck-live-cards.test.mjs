// Large keys through the Deck model: what they show, how they are saved, edited and shared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const M = require('../js/deck/deck-model.js');
const Cards = require('../js/deck/live-cards-model.js');

const key = (id, extra = {}) => ({ id, kind: 'action', title: id, icon: { type: 'emoji', value: 'x' }, triggers: { tap: { type: 'media', cmd: 'playpause' } }, ...extra });
const deck = (cols, rows, keys, extra = {}) => M.normalizeDeckConfig({ version: 1, cols, rows, activeProfile: 'p', profiles: [{ id: 'p', name: 'P', cols, rows, root: { pages: [{ keys }] } }], ...extra });
const nav = { profileId: 'p', path: [], pageIndex: 0 };
const pageOf = (cfg, i = 0) => cfg.profiles[0].root.pages[i].keys;
const ids = (keys) => keys.map((k) => (k ? k.id : '.')).join('');
const allIds = (cfg) => cfg.profiles[0].root.pages.flatMap((p) => p.keys).filter(Boolean).map((k) => k.id).sort().join('');

test('a key shows the card that suits what it does only once it is large', () => {
  assert.equal(Cards.cardOf(key('a')), '');
  assert.equal(Cards.cardOf(key('a', { w: 2, h: 2 })), 'music');
  assert.equal(Cards.cardOf(key('a', { w: 2, triggers: { tap: { steps: [{ action: { type: 'obsScene', scene: 'x' } }] } } })), 'obs');
  assert.equal(Cards.cardOf(key('a', { w: 2, triggers: {}, live: { source: 'sensor', name: 'cpuTemp' } })), 'pc');
  assert.equal(Cards.cardOf(key('a', { w: 2, triggers: { tap: { type: 'openUrl', url: 'https://example.com' } } })), '');
});

test('a card asked for shows at any size, and none means none', () => {
  assert.equal(Cards.cardOf(key('a', { show: 'clock' })), 'clock');
  assert.equal(Cards.cardOf(key('a', { w: 2, show: 'none' })), '');
  assert.equal(Cards.isShow('__proto__'), false);
  assert.equal(Cards.isShow('constructor'), false);
});

test('size and card survive a save, and a wrong card does not', () => {
  const [a, b] = pageOf(deck(4, 2, [key('a', { w: 2, h: 2, show: 'weather' }), null, key('b', { show: 'nope' })])).filter(Boolean);
  assert.deepEqual([a.w, a.h, a.show], [2, 2, 'weather']);
  assert.equal('show' in b, false);
  assert.equal('w' in b, false);
});

test('a key grows over its neighbours and none of them is lost', () => {
  const cfg = deck(3, 2, ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => key(id)));
  const out = M.setKeySize(cfg, nav, 0, 2, 2);
  assert.equal(allIds(out.config), 'abcdef');
  assert.deepEqual([pageOf(out.config)[out.slot].w, pageOf(out.config)[out.slot].h], [2, 2]);
  assert.equal(allIds(cfg), 'abcdef', 'the config passed in is not changed');
});

test('an edited key saved at another size makes room as a dragged corner does', () => {
  const cfg = deck(3, 1, [key('a'), key('b'), key('c')]);
  const out = M.putKeyAt(cfg, nav, 0, key('a', { title: 'New', w: 2 }));
  assert.equal(allIds(out), 'abc');
  const a = out.profiles[0].root.pages[0].keys.find((k) => k?.id === 'a');
  assert.deepEqual([a.title, a.w], ['New', 2]);
  assert.equal(ids(pageOf(M.putKeyAt(cfg, nav, 1, null))), 'a.c');
  assert.equal(M.putKeyAt(cfg, nav, 1, key('z')).profiles[0].root.pages[0].keys[1].id, 'z');
});

test('a new large key goes where it fits, never under another', () => {
  const cfg = deck(4, 2, [key('a', { w: 2, h: 2 }), null, null, null, null, null, null, null]);
  assert.equal(M.firstFreeSlot(cfg).slot, 2);
  assert.equal(M.firstFreeSlot(cfg, 2, 2).slot, 2);
  const full = M.setKeyAt(cfg, nav, 2, key('b'));
  const spot = M.firstFreeSlot(full, 2, 2);
  assert.equal(spot.nav.pageIndex, 1, 'no room for two by two: another page');
});

test('an arranged profile is never fitted to the tile nor folded back', () => {
  const cfg = deck(4, 2, [key('a', { w: 2, h: 2 }), null, key('b')]);
  assert.equal(M.isArranged(cfg.profiles[0]), true);
  assert.equal(M.fitDeckGrids(cfg, 8, 5), cfg);
  const shown = M.fitDeckGrids(deck(2, 2, [key('a'), key('b')]), 6, 3);
  const grown = M.setKeySize(shown, nav, 0, 2, 2).config;
  const folded = M.foldDeckGrids(grown, deck(2, 2, [key('a'), key('b')]));
  assert.deepEqual([folded.profiles[0].cols, folded.profiles[0].rows], [6, 3], 'the grid it was arranged on is kept');
});

test('a swap with a large key keeps both', () => {
  const cfg = deck(4, 2, [key('a', { w: 2, h: 2 }), null, key('b'), key('c')]);
  assert.equal(allIds(M.swapKeysAt(cfg, nav, 0, 2)), 'abc');
});

test('a grid made much smaller keeps every large key', () => {
  const keys = new Array(42).fill(null);
  keys[0] = key('a', { w: 2, h: 4 }); keys[2] = key('b', { w: 4, h: 4 }); keys[24] = key('c', { w: 2, h: 3 });
  const small = M.reshapeDeckConfig(deck(6, 7, keys, { autoFit: false }), 1, 4, { profileId: 'p' });
  assert.equal(allIds(small), 'abc');
});

test('the weather is asked for only while a card shows it', async () => {
  const asked = [];
  let later = null;
  const window = { WidgetFeed: null };
  vm.runInNewContext(readFileSync(new URL('../js/deck/live-data.js', import.meta.url), 'utf8'), {
    window, console, URL, AbortSignal, Set, Map, Promise, document: { documentElement: { lang: 'en' } },
    setTimeout: (fn) => { later = fn; return 1; }, clearTimeout: () => { later = null; },
    fetch: async (url) => { asked.push(url); return { ok: true, json: async () => ({}) }; },
  });
  const Data = window.DeckLiveData;
  let shown = new Set(['weather']);
  Data.askScreen('deck', () => shown);
  const read = async () => { await later?.(); await new Promise(setImmediate); };
  Data.want();
  await new Promise(setImmediate);
  await read();
  assert.equal(asked.length, 2, 'read again while it is on screen');
  shown = new Set();
  later && await read();
  assert.equal(asked.length, 2, 'its card is gone: not asked for again');
  shown = new Set(['weather']);
  Data.want();
  await new Promise(setImmediate);
  assert.equal(asked.length, 3, 'and asked for at once when the card is back');
});

test('the PC card says the load large, or the temperature when the person wants it first', () => {
  const src = readFileSync(new URL('../js/deck/live-faces-pc.js', import.meta.url), 'utf8');
  const painted = (hubSettings, sensors) => {
    const window = {};
    vm.runInNewContext(src, { window, hubSettings, document: {} });
    const { faces } = window.DeckLiveFacesPc({ el: () => ({}), tr: (k) => k, stateSnapshot: () => ({}) });
    const nodes = { '.deck-card-big': { textContent: '' }, '.deck-card-sub': { textContent: '' }, '.deck-card-name': { textContent: '' }, svg: {} };
    const on = {};
    const box = { dataset: { metric: 'gpu' }, querySelector: (sel) => nodes[sel], classList: { toggle: (name, is) => { on[name] = is; } } };
    faces.pc.paint({ children: [box] }, {}, { last: { sensors }, history: {} });
    return [nodes['.deck-card-big'].textContent, nodes['.deck-card-sub'].textContent, on['is-hot']];
  };
  const read = { gpu: 88.2, gpuTemp: 71 };
  assert.deepEqual(painted({}, read), ['88%', '71°', false]);
  assert.deepEqual(painted({ hwTempFirst: true }, read), ['71°', '88%', false]);
  assert.deepEqual(painted({ hwTempFirst: true }, { gpu: 88 }), ['88%', '', false], 'no temperature read: the load stays');
  assert.deepEqual(painted({ hwTempFirst: true }, { gpuTemp: 90 }), ['90°', '', true]);
  assert.deepEqual(painted({}, {}), ['--', '', false]);
});
