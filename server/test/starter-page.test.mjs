// A starter layout for somebody who already has their dashboard: a NEW page with a card to keep
// it or take it back (js/starter-presets/starter-page.js), its row in Settings
// (js/starter-presets/settings-row.js) and Bit's add_starter_page. The promise under test: the
// pages a person arranged never change, and one tap puts everything back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const TABLE = src('shared/src/starter-presets.js') + src('shared/src/ready-decks.js');
const INSTANCES = src('js/dashboard-instances.js');
const TILE_DATA = src('js/presets/preset-tile-data.js');
const PRESETS = src('js/presets/dashboard-presets.js');
const TRIAL = src('js/look/look-trial.js');
const PAGE = src('js/starter-presets/starter-page.js');
const ROW = src('js/starter-presets/settings-row.js');
const ACTIONS = src('js/ai/client-actions.js');
const presets = require('../shared/src/starter-presets.js');

const IDS = ['media', 'agenda', 'chat', 'system', 'perf', 'discord', 'fans', 'power', 'calendar', 'tasks', 'notes', 'timer',
  'obs', 'twitch', 'youtubelive', 'audio', 'mic', 'disk', 'weather'];

// A dashboard with one page; `placed` are the tiles the person has on it.
function layoutWith(placed = [], pages = 1) {
  const widgets = {};
  for (const id of IDS) widgets[id] = { visible: placed.includes(id), page: 'home', x: 0, y: 0, w: 8, h: 8 };
  return {
    pages: Array.from({ length: pages }, (_, i) => ({ id: i ? 'page-' + i : 'home', name: i ? 'Page ' + i : 'Home' })),
    widgets, copies: [], groups: {},
  };
}

function load({ placed = [], pages = 1, can = {}, found = [], table = true, copies = true } = {}) {
  const { document, MutationObserver } = makeDom();
  const log = [];
  const state = { layout: layoutWith(placed, pages) };
  const ctx = { document, console, MutationObserver, SERVER: '', URL, structuredClone };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.t = (key) => key;
  ctx.DeckKeySize = require('../js/deck/key-size.js');
  ctx.fetch = async (url) => {
    log.push('ask:' + url);
    return { ok: true, json: async () => (url === '/actions/catalog' ? { capabilities: can } : { ok: true, found }) };
  };
  ctx.getDashboardLayout = () => structuredClone(state.layout);
  ctx.saveDashboardLayout = (layout) => { state.layout = structuredClone(layout); log.push('save'); };
  ctx.removeDashboardPage = (id, opts) => {
    log.push('remove:' + id + ':' + (opts.skipConfirm ? 'quiet' : 'asks'));
    state.layout.pages = state.layout.pages.filter((p) => p.id !== id);
  };
  ctx.DashboardPages = { rebuild: () => log.push('rebuild') };
  ctx.DashboardPager = { goToPage: (id) => log.push('go:' + id) };
  ctx.DashboardGrid = { packPageItems: (_layout, id) => log.push('pack:' + id) };
  ctx.XenonMelt = (change) => { change(); return Promise.resolve(); };
  ctx.showHubToast = (kicker, title) => log.push('toast:' + kicker + ':' + title);
  vm.createContext(ctx);
  if (table) vm.runInContext(TABLE, ctx);
  vm.runInContext(INSTANCES, ctx);
  if (!copies) ctx.DashboardInstances = { ...ctx.DashboardInstances, isDuplicable: () => false };
  vm.runInContext(TILE_DATA, ctx);
  vm.runInContext(PRESETS, ctx);
  vm.runInContext(TRIAL, ctx);
  vm.runInContext(PAGE, ctx);
  const added = () => state.layout.pages.at(-1);
  const on = (pageId) => [
    ...IDS.filter((id) => state.layout.widgets[id].visible && state.layout.widgets[id].page === pageId),
    ...state.layout.copies.filter((c) => c.page === pageId).map((c) => c.widget),
  ].sort();
  return { ctx, document, log, state, added, on, page: ctx.StarterPage };
}

const card = (d) => d.document.body.querySelector('.wn-look');
const tap = async (d, key) => { d.document.body.querySelector('.wn-look-' + key).click(); await settle(); };

test('the row offers the layouts this PC can have, by their names, the ones that suit it first', async () => {
  const d = load();
  assert.deepEqual(Array.from(await d.page.names(), (n) => n.name).slice(0, 5), ['Essentials', 'Gaming', 'PC monitoring', 'Work', 'Streaming']);
  assert.ok(!(await d.page.names()).some((n) => n.id === 'friends'), 'made around Discord, which is not here');
});

test('a layout comes as a new page with its tiles, shown, with the card', async () => {
  const d = load({ placed: ['weather', 'disk'] });
  const home = JSON.stringify(d.state.layout.widgets.weather);
  const res = await d.page.add('work');
  await settle();
  assert.equal(res.ok, true);
  assert.equal(d.state.layout.pages.length, 2);
  assert.equal(d.added().name, 'Work');
  assert.equal(res.pageId, d.added().id);
  assert.deepEqual(d.on(d.added().id), ['calendar', 'chat', 'notes', 'tasks']);
  assert.deepEqual(Object.values(d.state.layout.groups).map((g) => g.members.length), [2]);
  assert.deepEqual(d.log.filter((l) => !l.startsWith('ask:')), ['save', 'rebuild', 'go:' + d.added().id]);
  assert.equal(JSON.stringify(d.state.layout.widgets.weather), home, 'what stood on the person\'s page did not move');
  assert.match(card(d).textContent, /This is the Work page./);
});

test('the card names the page in words of its own when there are some', async () => {
  const d = load();
  d.ctx.t = (key) => (key === 'starter_page_line' ? 'Here is {name}.' : key);
  await d.page.add('monitoring');
  await settle();
  assert.match(card(d).textContent, /Here is PC monitoring\./);
});

test('"Keep it" keeps the page; "Put it back" removes it without a question', async () => {
  const kept = load();
  await kept.page.add('work');
  await settle();
  await tap(kept, 'keep');
  assert.equal(card(kept), null);
  assert.equal(kept.state.layout.pages.length, 2);
  assert.equal(kept.log.some((l) => l.startsWith('remove:')), false);

  const back = load();
  const { pageId } = await back.page.add('work');
  await settle();
  await tap(back, 'back');
  assert.equal(card(back), null);
  assert.deepEqual(back.log.filter((l) => l.startsWith('remove:')), ['remove:' + pageId + ':quiet']);
  assert.equal(back.state.layout.pages.length, 1);
});

test('with something of the person\'s on the page by then, taking it back asks first', async () => {
  const d = load();
  const { pageId } = await d.page.add('work');
  await settle();
  d.state.layout.widgets.weather = { ...d.state.layout.widgets.weather, visible: true, page: pageId };
  await tap(d, 'back');
  assert.deepEqual(d.log.filter((l) => l.startsWith('remove:')), ['remove:' + pageId + ':asks']);
});

test('a tile the person already has, and that cannot be shown twice, stays where it is', async () => {
  const d = load({ placed: ['disk'] });
  const before = JSON.stringify(d.state.layout.widgets.disk);
  const res = await d.page.add('monitoring');
  await settle();
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(d.state.layout.widgets.disk), before);
  assert.equal(d.on(res.pageId).includes('disk'), false);
  assert.ok(d.log.includes('pack:' + res.pageId), 'the page is packed so the missing tile leaves no hole');
});

test('a tile that can be shown twice comes as a copy, and the first one stays', async () => {
  const d = load({ placed: ['system'] });
  const res = await d.page.add('monitoring');
  await settle();
  assert.equal(d.state.layout.widgets.system.page, 'home');
  assert.deepEqual(d.state.layout.copies.map((c) => [c.widget, c.page]), [['system', res.pageId]]);
  assert.equal(d.log.some((l) => l.startsWith('pack:')), false, 'nothing is missing: the layout keeps its places');
});

test('this PC\'s facts decide the tiles: fans only where Xenon can read them', async () => {
  const without = load();
  const a = await without.page.add('monitoring');
  await settle();
  assert.deepEqual(without.on(a.pageId), ['chat', 'disk', 'system', 'weather']);
  const withFans = load({ can: { fanControl: true } });
  const b = await withFans.page.add('monitoring');
  await settle();
  assert.equal(withFans.on(b.pageId).includes('fans'), true);
  assert.deepEqual(withFans.log.filter((l) => l.startsWith('ask:')), ['ask:/actions/catalog', 'ask:/api/starter/facts']);
});

test('nothing left to add: no page, nothing saved, and the words say why', async () => {
  const d = load({ placed: ['system', 'disk', 'weather', 'chat'], copies: false });
  const res = await d.page.add('monitoring');
  await settle();
  assert.deepEqual([res.ok, res.error, res.key], [false, 'nothing', 'starter_page_nothing']);
  assert.equal(d.state.layout.pages.length, 1);
  assert.equal(d.log.includes('save'), false);
  assert.equal(card(d), null);
});

test('no room for a page: nothing changes, and the words are the ones a full dashboard already has', async () => {
  const d = load({ pages: 8 });
  const res = await d.page.add('work');
  assert.deepEqual([res.ok, res.error, res.key], [false, 'full', 'preset_page_limit']);
  assert.equal(d.log.includes('save'), false);
});

test('an unknown layout adds nothing; a second one waits for the first card\'s answer', async () => {
  const d = load();
  assert.equal((await d.page.add('nope')).error, 'unknown');
  assert.equal((await d.page.add('work')).ok, true);
  await settle();
  const second = await d.page.add('gaming');
  assert.deepEqual([second.ok, second.error], [false, 'busy']);
  assert.equal(d.state.layout.pages.length, 2);
  await tap(d, 'keep');
  assert.equal((await d.page.add('gaming')).ok, true);
});

test('without the table the page is not added, and the next try asks again', async () => {
  const d = load({ table: false });
  const head = d.document.head || d.document.body;
  const append = head.append.bind(head);
  head.append = (tag) => { append(tag); tag.dispatchEvent({ type: 'error' }); };
  if (!d.document.head) d.document.head = head;
  const res = await d.page.add('work');
  assert.deepEqual([res.ok, res.error], [false, 'failed']);
  assert.equal((await d.page.names()).length, 0);
  assert.equal(d.log.filter((l) => l === 'ask:/actions/catalog').length, 2);
});

test('for Bit a page that did not come is said in a toast', async () => {
  const d = load({ pages: 8 });
  await d.page.addForBit('work');
  assert.deepEqual(d.log.filter((l) => l.startsWith('toast:')), ['toast:Bit:Maximum number of pages reached']);
  const fine = load();
  assert.equal((await fine.page.addForBit('work')).ok, true);
  assert.equal(fine.log.some((l) => l.startsWith('toast:')), false);
});

// ── The row in Settings ──────────────────────────────────────────────────────

function settings({ sheet = false, remote = false, result = { ok: true } } = {}) {
  const { document, MutationObserver } = makeDom();
  const overlay = document.createElement('div');
  overlay.id = 'settings-overlay';
  overlay.hidden = true;
  const group = document.createElement('div');
  group.setAttribute('data-dash-card', '');
  overlay.append(group);
  document.body.append(overlay);
  const log = [];
  const ctx = { document, console, MutationObserver, __xenonRemote: remote };
  ctx.window = ctx;
  ctx.t = (key) => key;
  ctx.isSheetPage = () => sheet;
  ctx.closeSettings = () => log.push('close');
  ctx.setSettingsStatus = (key, mode) => log.push('status:' + key + ':' + mode);
  ctx.Option = function Option(text, value) { return Object.assign(document.createElement('option'), { textContent: text, value }); };
  ctx.StarterPage = {
    names: async () => { log.push('names'); return presets.IDS.map((id) => ({ id, name: presets.NAMES[id] })); },
    add: async (id, aside) => { log.push('add:' + id); if (result.ok) aside(); return result; },
  };
  vm.createContext(ctx);
  vm.runInContext(ROW, ctx);
  const open = async () => { overlay.hidden = false; await settle(); };
  const keys = () => group.querySelectorAll('[data-starter]');
  return { ctx, document, overlay, group, log, open, keys };
}

test('the row is built the first time Settings open, never before', async () => {
  const s = settings();
  assert.equal(s.keys().length, 0);
  assert.deepEqual(s.log, [], 'a page that never opens Settings never asks for the table');
  await s.open();
  assert.deepEqual(s.keys().map((k) => k.textContent), presets.IDS.map((id) => presets.NAMES[id]));
  s.overlay.hidden = true;
  await s.open();
  assert.equal(s.keys().length, presets.IDS.length, 'opening again builds nothing twice');
  assert.deepEqual(s.log, ['names']);
});

test('a tap adds that layout, and Settings step aside with the change', async () => {
  const s = settings();
  await s.open();
  s.keys()[1].click();
  await settle();
  assert.deepEqual(s.log.slice(1), ['add:gaming', 'close']);
  assert.equal(s.keys().some((k) => k.disabled), false);
});

test('a page that could not be added says why in Settings, which stay open', async () => {
  const s = settings({ result: { ok: false, error: 'full', key: 'preset_page_limit' } });
  await s.open();
  s.keys()[0].click();
  await settle();
  assert.deepEqual(s.log.slice(1), ['add:essentials', 'status:preset_page_limit:error']);
});

test('no row in the Xenon menu\'s window or on a paired device', async () => {
  for (const where of [{ sheet: true }, { remote: true }]) {
    const s = settings(where);
    await s.open();
    assert.equal(s.keys().length, 0, JSON.stringify(where));
    assert.deepEqual(s.log, []);
  }
});

// ── Bit ──────────────────────────────────────────────────────────────────────

test('Bit has the tool, with the table\'s layouts and no others', () => {
  const { dashboardAiFunctions } = require('../ai/core-tools-dashboard.js');
  const tool = dashboardAiFunctions().find((f) => f.name === 'add_starter_page');
  assert.deepEqual(tool.parameters.properties.layout.enum, [...presets.IDS]);
  assert.deepEqual(tool.parameters.required, ['layout']);
});

test('a layout the table does not have is answered with the ones it has', () => {
  const { requestMiss } = require('../starter-presets/tool.js');
  assert.equal(requestMiss({ layout: 'gaming' }), null);
  assert.deepEqual(requestMiss({ layout: 'cinema' }), { ok: false, error: 'unknown_layout', layouts: [...presets.IDS] });
  assert.equal(requestMiss().error, 'unknown_layout');
});

test('it runs on the dashboard only: not in the menu window, not on the screen, not from a phone', () => {
  const { clientActionRefusal } = require('../ai/ai-surface.js');
  assert.equal(clientActionRefusal('add_starter_page', ''), null);
  assert.equal(clientActionRefusal('add_starter_page', 'sheet').error, 'needs_dashboard');
  assert.equal(clientActionRefusal('add_starter_page', 'screen').error, 'needs_dashboard');
  assert.equal(require('../paired/remote-actions.js').PC_ONLY_TOOLS.has('add_starter_page'), true);
  const engine = engineSource();
  assert.match(engine, /const CLIENT_ACTIONS = new Set\(\[[^\]]*'add_starter_page'/);
  assert.match(engine, /fnName === 'add_starter_page' \? require\('\.\/starter-presets\/tool\.js'\)\.requestMiss\(fnArgs\)/);
});

test('the dashboard runs Bit\'s call through the same page', () => {
  const log = [];
  const ctx = { console, StarterPage: { addForBit: (id) => log.push(id) } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ACTIONS, ctx);
  ctx._aiExecuteClientAction('add_starter_page', { layout: 'streaming' });
  assert.deepEqual(log, ['streaming']);
});

// The Gaming page comes with its Deck already filled: the keys go through DeckActions and land on
// the Deck tile of the NEW page, never on a Deck the person already has elsewhere.
test('a Gaming page fills its own Deck tile with the game keys', async () => {
  const d = load({ placed: ['media'], can: { appAudio: false, captureReplay: false } });
  d.state.layout.widgets.deck = { visible: true, page: 'home', x: 8, y: 0, w: 8, h: 8 };
  const seeded = [];
  const needs = { appMixer: { requires: 'appAudio' }, replay: { capability: { requires: 'captureReplay' } } };
  d.ctx.DeckActions = {
    validateAction: (a) => (a.type === 'perfMode' ? null : { ...a, checked: true }),
    actionSpec: (type) => ({ type, ...needs[type] }),
  };
  d.ctx.Deck = { applyGenesisDeck: (spec) => { seeded.push(spec); return true; } };
  assert.equal((await d.page.add('gaming')).ok, true);
  await settle();
  const pageId = d.added().id;
  assert.equal(seeded.length, 1);
  const copy = d.state.layout.copies.find((c) => c.widget === 'deck' && c.page === pageId);
  assert.ok(copy, 'the new page has a Deck of its own');
  assert.equal(seeded[0].instanceId, copy.id, 'the person\'s Deck on Home is left alone');
  assert.equal(seeded[0].profile, 'Gaming');
  assert.equal(seeded[0].fit, false, 'big keys in the grid of the preset, not a tile of empty slots');
  assert.deepEqual(Array.from(seeded[0].keys, (k) => k.triggers.tap.type), ['micMute', 'record', 'screenshot', 'stutterWhy', 'media', 'media', 'volume', 'benchmark'],
    'a key DeckActions refuses, or one this PC cannot run, is left out, and the next ones take the room');
  assert.equal(seeded[0].cols * seeded[0].rows, seeded[0].keys.length, "not drawn yet: the table's grid, every slot taken");
  assert.ok(!seeded[0].keys.some((k) => k.triggers.tap.type === 'perfMode'), 'an action DeckActions refuses never reaches the Deck');
  assert.equal(seeded[0].keys[0].title, 'Mute mic', 'a language without the words says them in English');
  assert.deepEqual({ ...seeded[0].look }, { capStyle: 'studio', plate: 'studio', litRing: false }, 'the Deck comes with its look');
  assert.equal(seeded[0].keys[0].stateStyle.label, 'Mic off', 'the lit face is worded too');
});

// A tile somebody never filled: the keys the table has go in.
const deckActions = () => ({ validateAction: (a) => ({ ...a }), actionSpec: (type) => ({ type }) });

function deckWorld(d, { keysOnDeck = 0, well = null } = {}) {
  const seeded = [];
  d.ctx.DeckActions = deckActions();
  d.ctx.Deck = {
    applyGenesisDeck: (spec) => { seeded.push(spec); return true; },
    hasKeys: (id) => id === 'deck' && keysOnDeck > 0,
    wellSize: (el) => el.size,
  };
  if (well) {
    const asked = [];
    const findAll = d.document.querySelectorAll.bind(d.document);
    // The person's Deck elsewhere and the page's new one: only the new one is measured.
    const tile = (instance, size) => ({
      getAttribute: (name) => (name === 'data-dashboard-instance' ? instance : null),
      querySelector: (sel) => (sel === '.deck-well' ? (asked.push(instance), { size: Array.isArray(size) ? size[Math.min(asked.length, size.length) - 1] : size }) : null),
    });
    d.document.querySelectorAll = (sel) => (sel === '[data-dashboard-widget="deck"]'
      ? [tile(null, well), tile('deck~else', { w: 2000, h: 2000 })] : findAll(sel));
    d.ctx.DeckModel = { gridForSize: (w, h, size) => (asked.push(size), { cols: Math.floor(w / 117), rows: Math.floor(h / 117) }) };
    seeded.asked = asked;
  }
  return seeded;
}

// His screen: the Deck he set up on another page was hidden, and the Gaming page took it, so the
// tile showed his keys in a grid of empty slots. A Deck with keys is never the page's.
test('a Gaming page leaves a Deck the person set up alone, and brings its own', async () => {
  const d = load();
  d.state.layout.widgets.deck = { visible: false, page: 'home', x: 4, y: 2, w: 6, h: 3 };
  const seeded = deckWorld(d, { keysOnDeck: 9 });
  assert.equal((await d.page.add('gaming')).ok, true);
  await settle();
  const pageId = d.added().id;
  assert.deepEqual(d.state.layout.widgets.deck, { visible: false, page: 'home', x: 4, y: 2, w: 6, h: 3 }, 'theirs as it was, keys and place');
  const copy = d.state.layout.copies.find((c) => c.widget === 'deck' && c.page === pageId);
  assert.ok(copy && /^deck~[a-z0-9]{4}$/.test(copy.id), 'a new Deck on the page');
  assert.deepEqual([copy.x, copy.y, copy.w, copy.h], [0, 4, 8, 4], 'where the table puts the Deck');
  assert.equal(seeded.length, 1);
  assert.equal(seeded[0].instanceId, copy.id);
});

test('an empty hidden Deck is the one the page fills', async () => {
  const d = load();
  d.state.layout.widgets.deck = { visible: false, page: 'home', x: 4, y: 2, w: 6, h: 3 };
  const seeded = deckWorld(d);
  await d.page.add('gaming');
  await settle();
  assert.equal(d.state.layout.widgets.deck.visible, true);
  assert.equal(d.state.layout.widgets.deck.page, d.added().id);
  assert.equal(d.state.layout.copies.length, 0);
  assert.equal(seeded[0].instanceId, 'deck');
});

test('a Deck that already has keys gets none added', async () => {
  const d = load();
  const seeded = deckWorld(d, { keysOnDeck: 3 });
  d.state.layout.widgets.deck = { visible: true, page: 'home', x: 0, y: 0, w: 8, h: 4 };
  d.state.layout.pages[0].id = 'home';
  assert.equal(await d.page.seedDeck('gaming', 'home'), false);
  assert.equal(seeded.length, 0, "no Gaming profile slipped into the person's Deck");
});

// The grid is the tile's: as many large keys as it holds, every one a key.
test("the Deck's grid is measured from its tile, with no empty slot", async () => {
  const d = load();
  d.state.layout.widgets.deck = { visible: false, page: 'home', x: 0, y: 0, w: 8, h: 4 };
  const seeded = deckWorld(d, { well: { w: 600, h: 360 } });
  await d.page.add('gaming');
  await settle();
  assert.ok(seeded.asked.includes('lg'), 'fitted at the large key');
  assert.equal(seeded[0].instanceId, 'deck');
  assert.ok(seeded.asked.filter((a) => a !== 'lg').every((a) => a === null), 'its own tile, not another Deck on the screen');
  assert.deepEqual([seeded[0].cols, seeded[0].rows], [5, 3], "room for 15: the tile's shape");
  assert.deepEqual(Array.from(seeded[0].keys.filter((k) => k.show), (k) => [k.show, k.w, k.h]), [['music', 2, 2], ['pc', 2, undefined]], 'live keys in front');
  assert.equal(seeded[0].keys.reduce((n, k) => n + (k.w || 1) * (k.h || 1), 0), 15, 'every slot taken');
});


// On a phone the Deck's tile is as tall as its rows: an empty one measured two keys, and a Deck picked
// there reached the PC with two keys.
test('a Deck picked on a phone is a whole one', async () => {
  const d = load();
  const seeded = deckWorld(d);
  d.document.querySelectorAll = () => [{ getAttribute: () => null, querySelector: () => ({ closest: (sel) => (sel === '.is-stacked' ? {} : null) }) }];
  assert.equal(await d.page.fillDeck('gaming', 'deck'), true);
  assert.deepEqual([seeded[0].cols, seeded[0].rows, seeded[0].keys[0].show], [4, 4, 'music']);
});

// A new device: the page was still settling when the layout came, and the one early read of a
// tile still growing saved the whole Gaming Deck as one key (28 Nov 2026).
test('the Deck is measured once its tile stops growing', async () => {
  const d = load();
  d.state.layout.widgets.deck = { visible: false, page: 'home', x: 0, y: 0, w: 8, h: 4 };
  const seeded = deckWorld(d, { well: [{ w: 150, h: 120 }, { w: 420, h: 240 }, { w: 600, h: 360 }, { w: 600, h: 360 }] });
  await d.page.add('gaming');
  await settle();
  assert.deepEqual([seeded[0].cols, seeded[0].rows], [5, 3], 'the grid of the settled tile, not of the first frame');
});
