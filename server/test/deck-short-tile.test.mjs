// 26 Dec 2026, Discord: ten keys on half the height of the Edge, Windows at 150%. Auto-fit grew the
// grid by rows and drew 3 columns of 18px keys in a wide, short tile. When the keys do not fit at the
// chosen size, the grid is the one that keeps them biggest. Render-only: the saved Deck never changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import vm from 'node:vm';

const DM = createRequire(import.meta.url)('../js/deck/deck-model.js');
const SRC = readFileSync(new URL('../js/deck/grid-fit.js', import.meta.url), 'utf8');
const win = { DeckModel: DM };
vm.runInNewContext(SRC, { window: win, document: undefined, getComputedStyle: () => ({}) });
const { computeAutoGrid } = win.DeckGridFit;

const deck = (n, keySize = 'md', at = (i) => i) => {
  const keys = [];
  for (let i = 0; i < n; i += 1) keys[at(i)] = { id: 'k' + i, kind: 'action', title: 'Key ' + i, triggers: { tap: { type: 'micMute' } } };
  return DM.normalizeDeckConfig({ autoFit: true, keySize, activeProfile: 'p', profiles: [{ id: 'p', name: 'Gaming', cols: 5, rows: 2, root: { pages: [{ keys: Array.from(keys, (k) => k || null) }] } }] });
};
const shape = (cfg) => [cfg.profiles[0].cols, cfg.profiles[0].rows];
const keyPx = (cfg, w, h, gap) => { const [c, r] = shape(cfg); return Math.min((w - (c - 1) * gap) / c, (h - (r - 1) * gap) / r); };
const titles = (cfg) => cfg.profiles[0].root.pages[0].keys.filter(Boolean).map((k) => k.title);

test('ten keys in a wide, short tile go into two rows, all of them, in order', () => {
  const cfg = deck(10);
  const fitted = computeAutoGrid(cfg, 428, 130);
  assert.deepEqual(shape(fitted), [5, 2]);
  assert.deepEqual(titles(fitted), titles(cfg));
  assert.deepEqual(shape(cfg), [5, 2], 'the saved Deck is untouched');
});

test('a tall, narrow tile gets the same care the other way round', () => {
  assert.deepEqual(shape(computeAutoGrid(deck(10), 130, 428)), [2, 5]);
});

test('no other grid that holds the keys would draw them bigger', () => {
  for (const [n, w, h] of [[10, 428, 130], [24, 428, 130], [17, 300, 300], [64, 500, 200], [9, 90, 400]]) {
    const side = keyPx(computeAutoGrid(deck(n), w, h), w, h, 10);
    for (let c = 1; c <= 8; c += 1) {
      const r = Math.ceil(n / c);
      if (r > 8) continue;
      assert.ok(side >= Math.min((w - (c - 1) * 10) / c, (h - (r - 1) * 10) / r) - 0.01, `${n} keys in ${w}x${h}: ${c}x${r} is bigger`);
    }
  }
});

test('a bigger key size never draws smaller keys in a short tile', () => {
  // The well measures the same narrow gap for every size there (DeckPanelFit.css).
  const px = ['sm', 'md', 'lg'].map((size) => keyPx(computeAutoGrid(deck(10, size), 431, 139, 7), 431, 139, 7));
  assert.ok(px[0] <= px[1] + 0.01 && px[1] <= px[2] + 0.01, px.join(' '));
});

test('a key after a hole is never dropped', () => {
  const fitted = computeAutoGrid(deck(4, 'md', (i) => i * 3), 428, 130);
  assert.equal(titles(fitted).length, 4);
});

test('where the keys already fit at the chosen size, the grid still fills the tile', () => {
  assert.deepEqual(shape(computeAutoGrid(deck(4), 428, 180)), [5, 2]);
});

test('in a wide, short Deck the music strip sits beside the keys, never under them', () => {
  // Under them it left two rows of 18px keys at 150% (measured on Lithz's page, 26 Dec 2026).
  const css = readFileSync(new URL('../components/DeckPanel/DeckPanelFit.css', import.meta.url), 'utf8');
  const deckJs = readFileSync(new URL('../js/deck/deck.js', import.meta.url), 'utf8');
  assert.match(deckJs, /buildNowPlaying\(look\.mediaStyle, look\.themeColors\)\); device\.classList\.toggle\('has-np', !state\.editing\)/);
  assert.match(css, /\.has-np > \.deck-well \{ grid-area: 2 \/ 1; \}/);
  assert.match(css, /\.has-np > \.deck-np \{ grid-area: 2 \/ 2;/);
});
