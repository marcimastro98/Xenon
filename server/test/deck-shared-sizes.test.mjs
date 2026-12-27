// Large keys, live cards and conditions on the way out and back: a share code, a saved profile added to
// another Deck, and a Deck Bit writes as a plain list of keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../js/deck/deck-model.js');
const A = require('../js/deck/deck-actions.js');
const Share = require('../js/presets/preset-share.js');
const { createReport } = require('../ai/ai-preset-diff.js');
const { checkDeck } = require('../ai/ai-preset-deck.js');
const { critiqueDeck } = require('../ai/ai-preset-critique-deck.js');
const { deckCreatorAiFunctions } = require('../ai/core-tools-deck-creator.js');

const DEPS = { model: M, actions: A };
const mic = (title) => ({ kind: 'action', title, icon: { type: 'builtin', value: 'mic' }, triggers: { tap: { type: 'micMute', mode: 'toggle' } } });
const song = { kind: 'action', title: 'Song', show: 'music', w: 2, h: 2 };
const live = { kind: 'action', title: 'Live', icon: { type: 'builtin', value: 'broadcast' }, triggers: { tap: { steps: [
  { action: { type: 'obsStream', mode: 'start' }, when: { source: 'obsStreaming', not: true } },
  { action: { type: 'obsStream', mode: 'stop' }, when: { source: 'obsStreaming' } },
] } } };
const placed = (p) => p.root.pages.map((page) => page.keys.flatMap((k, i) => (k ? [[k.title, i % p.cols, Math.floor(i / p.cols), k.w || 1, k.h || 1]] : [])));

test('a shared Deck keeps its sizes, cards and conditions, and lands the same on another Deck', () => {
  const keys = [song, null, mic('A'), null, null, live];
  const out = Share.sanitizeDeckProfile({ name: 'Mine', cols: 3, rows: 2, root: { pages: [{ keys }] } }, DEPS);
  assert.deepEqual([out.cols, out.rows], [3, 2]);
  const wanted = [[['Song', 0, 0, 2, 2], ['A', 2, 0, 1, 1], ['Live', 2, 1, 1, 1]]];
  assert.deepEqual(placed(out), wanted);
  assert.equal(out.root.pages[0].keys[0].show, 'music');
  assert.deepEqual(out.root.pages[0].keys[5].triggers.tap.steps.map((s) => s.when), [{ source: 'obsStreaming', not: true }, { source: 'obsStreaming' }]);
  const there = M.addProfileFromTemplate(M.normalizeDeckConfig({ cols: 6, rows: 4, profiles: [{ id: 'a', name: 'A' }] }), out);
  assert.deepEqual(placed(there.profiles[1]), wanted);
});

test('a code with large keys and no grid of its own says which one it was read on', () => {
  const out = Share.sanitizeDeckProfile({ name: 'x', root: { pages: [{ keys: [song] }] } }, DEPS);
  assert.deepEqual([out.cols, out.rows], [8, 8]);
  assert.equal(Share.sanitizeDeckProfile({ name: 'x', root: { pages: [{ keys: [mic('A')] }] } }, DEPS).cols, undefined, 'one-cell keys take the grid of the Deck they land on');
});

const check = (data) => {
  const ctx = { report: createReport(), path: '' };
  return { out: checkDeck(data, ctx), report: ctx.report.entries };
};

test('Bit lists the keys in order and they are placed, with nothing lost or shrunk', () => {
  const { out, report } = check({ name: 'Desk', cols: 4, rows: 2, root: { pages: [{ keys: [song, mic('A'), mic('B'), { ...mic('C'), w: 2 }] }] } });
  assert.deepEqual(report, []);
  assert.deepEqual(placed(out), [[['Song', 0, 0, 2, 2], ['A', 2, 0, 1, 1], ['B', 3, 0, 1, 1], ['C', 2, 1, 2, 1]]]);
  assert.deepEqual(critiqueDeck(out), [], 'a key that only shows is not a key that does nothing');
});

test('a page already placed is left as it is, more keys than room open another page, and no grid means the usual one', () => {
  const spaced = check({ cols: 4, rows: 2, root: { pages: [{ keys: [null, song, null, mic('A')] }] } });
  assert.deepEqual(placed(spaced.out), [[['Song', 1, 0, 2, 2], ['A', 3, 0, 1, 1]]]);
  const many = check({ cols: 2, rows: 2, root: { pages: [{ keys: [song, mic('A'), mic('B')] }] } });
  assert.deepEqual(placed(many.out), [[['Song', 0, 0, 2, 2]], [['A', 0, 0, 1, 1], ['B', 1, 0, 1, 1]]]);
  const bare = check({ root: { pages: [{ keys: [song, mic('A')] }] } });
  assert.deepEqual([bare.out.cols, bare.out.rows], [6, 3]);
});

test('a wrong card or condition is named to Bit', () => {
  const { report } = check({ root: { pages: [{ keys: [{ ...mic('A'), show: 'movie' }, { ...mic('B'), triggers: { tap: { steps: [{ action: { type: 'micMute' }, when: { source: 'raining' } }] } } }] }] } });
  assert.deepEqual(report.map((r) => [r.path, r.issue]), [['root.pages[0].keys[0].show', 'dropped'], ['root.pages[0].keys[1].triggers.tap.steps[0].when', 'dropped']]);
  assert.match(report[1].why, /obsStreaming/);
});

test('the tool tells Bit the sizes, the cards and the conditions there are', () => {
  const key = deckCreatorAiFunctions().find((f) => f.name === 'configure_deck').parameters.properties.keys.items.properties;
  assert.ok(key.w && key.h);
  for (const id of require('../js/deck/live-cards-model.js').IDS) assert.match(key.show.description, new RegExp('\\b' + id + '\\b'));
  for (const source of require('../js/deck/trigger-steps.js').WHEN_SOURCES) assert.ok(key.actions.description.includes(source));
});
