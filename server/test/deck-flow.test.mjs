// 28 Nov 2026: the Gaming Deck a starter layout makes is a 4x3 block, measured on the screen of the
// first run. On the Edge's wide, short tile it sat in the middle with empty sides. A starter Deck is
// a run of keys, not an arrangement: on each screen it keeps the order and takes the grid with the
// biggest keys. Render-only: the saved Deck never changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const DM = require('../js/deck/deck-model.js');
const SRC = readFileSync(new URL('../js/deck/grid-fit.js', import.meta.url), 'utf8');

function gridFit() {
  const win = { DeckModel: DM };
  vm.runInNewContext(SRC, { window: win, document: undefined, getComputedStyle: () => ({}) });
  return win.DeckGridFit;
}

// The tile's well as the browser measures it (no padding in this window).
const onWell = (F, cfg, w, h) => F.flowFor(cfg, { clientWidth: w, clientHeight: h });
const key = (i) => ({ id: 'k' + i, kind: 'action', title: 'Key ' + i, triggers: { tap: { type: 'micMute' } } });
function deck(n, cols, rows, extra = {}) {
  return DM.normalizeDeckConfig({ autoFit: false, keySize: 'md', activeProfile: 'p', profiles: [{ id: 'p', name: 'Gaming', cols, rows, flow: true, root: { pages: [{ keys: Array.from({ length: n }, (_, i) => key(i)) }] }, ...extra }] });
}
const shape = (cfg) => { const p = cfg.profiles[0]; return [p.cols, p.rows]; };
const titles = (cfg) => cfg.profiles[0].root.pages[0].keys.map((k) => k && k.title);

test('the flow marker is kept by the model', () => {
  assert.equal(deck(12, 4, 3).profiles[0].flow, true);
  assert.equal(DM.normalizeDeckConfig({ profiles: [{ id: 'p', flow: 'yes' }] }).profiles[0].flow, undefined);
});

test('on a wide, short tile the keys go into fewer, longer rows, in the same order', () => {
  const F = gridFit();
  const cfg = deck(12, 4, 3);
  const flowed = onWell(F, cfg, 780, 230);
  assert.deepEqual(shape(flowed), [6, 2]);
  assert.deepEqual(titles(flowed), titles(cfg), 'every key, same order');
  assert.deepEqual(shape(cfg), [4, 3], 'the saved Deck is untouched');
});

test('where its own grid is about the best, nothing moves', () => {
  const F = gridFit();
  const cfg = deck(12, 4, 3);
  assert.equal(onWell(F, cfg, 345, 260), cfg, 'a phone keeps the 4x3');
});

test('a Deck somebody arranged, with gaps or pages, keeps its grid', () => {
  const F = gridFit();
  const gaps = deck(12, 4, 3);
  gaps.profiles[0].root.pages[0].keys[5] = null;
  assert.equal(onWell(F, gaps, 780, 230), gaps);
  const own = DM.normalizeDeckConfig({ ...deck(12, 4, 3), profiles: [{ ...deck(12, 4, 3).profiles[0], flow: undefined }] });
  assert.equal(onWell(F, own, 780, 230), own, 'no marker: never reshaped');
});

test('a starter Deck carries the marker, and a grid chosen by hand drops it', () => {
  const deckSrc = readFileSync(new URL('../js/deck/deck.js', import.meta.url), 'utf8');
  assert.match(readFileSync(new URL('../js/deck/made-decks.js', import.meta.url), 'utf8'), /if \(spec\.fit === false\) prof\.flow = true;/);
  assert.match(deckSrc, /cur\.autoFit \? applyAutoGrid\(tile, instanceId, cur\) : flowFor\(cur, tile\.querySelector\('\.deck-well'\)\)/);
  const tools = readFileSync(new URL('../js/deck/edit-tools.js', import.meta.url), 'utf8');
  assert.match(tools, /delete own\.flow;/);
});
