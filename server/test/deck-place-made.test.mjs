// A Deck key Bit makes and is asked to put on the screen in the same reply
// (js/deck/deck-editor-place.js placeMade), and the key editor's card for a key that
// does nothing on a tap.
//
// What matters: configure_deck runs in the page after Bit's reply, and the page saves
// a new key to the server a moment later, while the server only places keys it has.
// Placing right away answered no_key; the placement waits for the save instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const LayerKey = require('../capabilities/layer-key.js');
const LayersModel = require('../js/layers/layers-model.js');
const DeckActions = require('../js/deck/deck-actions.js');
const DeckShortcuts = require('../js/deck/deck-shortcuts.js');

const SRC = readFileSync(new URL('../js/deck/deck-editor-place.js', import.meta.url), 'utf8');
const MIC = { type: 'micMute', mode: 'toggle' };

function el() {
  const node = { children: [], textContent: '', className: '', attrs: {}, listeners: {}, disabled: false };
  node.setAttribute = (k, v) => { node.attrs[k] = v; };
  node.append = (...kids) => node.children.push(...kids);
  node.addEventListener = (type, fn) => { node.listeners[type] = fn; };
  node.classList = { toggle: () => {} };
  return node;
}

function page({ remote = false } = {}) {
  const posts = [];
  const toasts = [];
  const timers = [];
  const win = new EventTarget();
  Object.assign(win, { DeckActions, DeckShortcuts, __xenonRemote: remote, t: (k) => k });
  const ctx = {
    window: win,
    SERVER: 'http://127.0.0.1:3030',
    document: { createElement: () => el() },
    showHubToast: (...a) => toasts.push(a),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: (id) => { timers[id - 1] = null; },
    fetch: async (url, opts) => {
      posts.push({ path: url.replace('http://127.0.0.1:3030', ''), body: JSON.parse(opts.body) });
      return { json: async () => ({ ok: true, id: 'w1', fp: 'f'.repeat(32) }) };
    },
  };
  vm.runInNewContext(SRC, ctx);
  const tick = () => new Promise((r) => setImmediate(r));
  return { api: win.DeckEditorPlace, win, posts, toasts, timers, tick };
}

const spec = (keys) => ({ profileName: 'Stream', addTo: 'current', keys });

test('placing a key Bit has made but the page has not saved yet answers no_key', async () => {
  // The server's Deck, before and after the page's outbox reaches it.
  let store = { deck: { profiles: [{ root: { pages: [{ keys: [] }] } }] } };
  const layers = { state: LayersModel.normalize({}) };
  const deps = {
    deck: { configs: async () => store },
    layers: { update: async (edit) => { const r = edit(layers.state); if (r && r.layers) layers.state = r.layers; return r; } },
    host: {},
  };
  const ask = { key: 'Mic', surface: 'desktop', position: 'top-right' };
  assert.equal((await LayerKey.place(deps, ask)).error, 'no_key', 'the bug: asked in the same reply');
  store = { deck: { profiles: [{ root: { pages: [{ keys: [{ kind: 'action', id: 'k_mic1', title: 'Mic', triggers: { tap: MIC } }] }] } }] } };
  assert.equal((await LayerKey.place(deps, ask)).ok, true, 'once saved it goes on the screen');
});

test('a key asked on the screen goes there only once the Deck is saved', async () => {
  const p = page();
  const done = p.api.placeMade(spec([
    { title: 'Mic', actions: [MIC], onScreen: 'desktop' },
    { title: 'Scene', actions: [MIC] },
    { title: 'Glow', actions: [MIC], onScreen: 'overlay' },
    { title: 'Odd', actions: [MIC], onScreen: 'taskbar' },
  ]));
  await p.tick();
  assert.deepEqual(p.posts, [], 'nothing before the save');
  p.win.dispatchEvent(new Event('xenon-deck-saved'));
  await done;
  assert.deepEqual(p.posts.map((x) => x.body), [
    { type: 'layerKey', key: 'Mic', surface: 'desktop', position: 'top-right' },
    { type: 'layerKey', key: 'Glow', surface: 'overlay', position: 'top-right' },
  ]);
  assert.equal(p.posts.some((x) => x.path === '/deck/press'), false, 'Bit placed it: the first tap asks the person');
});

test('a save that never comes says so, and a phone places nothing', async () => {
  const p = page();
  const done = p.api.placeMade(spec([{ title: 'Mic', actions: [MIC], onScreen: 'desktop' }]));
  await p.tick();
  p.timers.filter(Boolean).forEach((fn) => fn());
  await done;
  assert.deepEqual(p.posts, []);
  assert.equal(p.toasts.length, 1);
  const phone = page({ remote: true });
  await phone.api.placeMade(spec([{ title: 'Mic', actions: [MIC], onScreen: 'desktop' }]));
  assert.deepEqual([phone.posts, phone.timers], [[], []]);
});

test('the editor says a key that does nothing on a tap cannot go on the screen', () => {
  const p = page();
  const ui = { t: (k) => k, section: () => el() };
  const holdOnly = p.api.buildCard(ui, { id: 'k1', kind: 'action', triggers: { hold: MIC } }, {});
  assert.equal(holdOnly.children.length, 1, 'no button');
  assert.equal(holdOnly.children[0].textContent, 'deck_place_no_action');
  const tap = p.api.buildCard(ui, { id: 'k2', kind: 'action', triggers: { tap: MIC } }, {});
  assert.equal(tap.children[0].textContent, 'deck_place_button');
});

test('the page wires it: the Deck says when it is saved, configure_deck places after it', () => {
  const deck = readFileSync(new URL('../js/deck/deck.js', import.meta.url), 'utf8');
  assert.match(deck, /queueDeckFlush\(\); else window\.dispatchEvent\(new Event\('xenon-deck-saved'\)\)/);
  const actions = readFileSync(new URL('../js/ai/client-actions.js', import.meta.url), 'utf8');
  assert.match(actions, /made\?\.ok && window\.DeckEditorPlace\) window\.DeckEditorPlace\.placeMade/);
  const { deckCreatorAiFunctions } = require('../ai/core-tools-deck-creator.js');
  const configure = deckCreatorAiFunctions().find((f) => f.name === 'configure_deck');
  const onScreen = configure.parameters.properties.keys.items.properties.onScreen;
  assert.deepEqual(onScreen.enum, ['desktop', 'overlay']);
});
