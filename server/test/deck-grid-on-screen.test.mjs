// While a Deck is edited, the grid it is saved on is the one on screen: the counter says what is drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../js/deck/deck-model.js');
const KeySize = require('../js/deck/key-size.js');

const SHORT = { w: 1140, h: 190, gap: 10 };
const NAV = { profileId: 'p', path: [], pageIndex: 0 };
const key = (id, w, h) => ({ kind: 'action', id, label: id, actions: { tap: { type: 'none' } }, ...(w && { w }), ...(h && { h }) });
function deck(pages) {
  const first = new Array(24).fill(null);
  first[0] = key('a', 2, 2); first[2] = key('b', 2); first[4] = key('c'); first[5] = key('d');
  first[8] = key('e'); first[9] = key('f'); first[10] = key('g', 2); first[12] = key('h', 3); first[15] = key('i');
  const all = [first, ...(pages || [])].map((keys) => ({ keys }));
  return M.normalizeDeckConfig({ autoFit: true, activeProfile: 'p', profiles: [{ id: 'p', name: 'P', cols: 6, rows: 4, root: { pages: all } }] });
}
const ids = (cfg) => cfg.profiles[0].root.pages.map((page) => page.keys.filter(Boolean).map((k) => `${k.id} ${k.w || 1}x${k.h || 1}`).sort());
const drawn = (cfg, box) => {
  const { cols, rows, madeFor, root } = cfg.profiles[0];
  return KeySize.drawn(root.pages[0].keys, cols, rows, box, 0, madeFor);
};

test('a page drawn in another shape is saved in that shape, every key at its size', () => {
  const before = deck();
  assert.equal(drawn(before, SHORT).saved, false, 'this tile draws it in its own shape');
  const after = M.ownDrawing(before, NAV, SHORT);
  const { cols, rows } = after.profiles[0];
  assert.notDeepEqual([cols, rows], [6, 4]);
  assert.deepEqual(ids(after), ids(before));
  const now = drawn(after, SHORT);
  assert.deepEqual([now.saved, now.cols, now.rows], [true, cols, rows], 'what is saved is what is drawn');
  assert.equal(M.ownDrawing(after, NAV, SHORT), after, 'and it is taken only once');
});

test('a grid chosen by hand on this tile stays as chosen here, and still fits a tile of another shape', () => {
  const taken = M.ownDrawing(deck(), NAV, SHORT);
  const { cols, rows } = taken.profiles[0];
  const wider = M.reshapeDeckConfig(taken, cols, rows + 1, { compact: false, profileId: 'p' });
  assert.deepEqual([wider.profiles[0].cols, wider.profiles[0].rows], [cols, rows + 1]);
  assert.equal(drawn(wider, SHORT).saved, true);
  assert.equal(drawn(wider, { w: 280, h: 700, gap: 10 }).saved, false);
});

test('the other pages and the folders keep every key on the new columns', () => {
  const second = new Array(24).fill(null);
  second[3] = key('m', 2); second[7] = key('n'); second[20] = key('o', 1, 1);
  const before = deck([second]);
  const after = M.ownDrawing(before, NAV, SHORT);
  assert.deepEqual(ids(after), ids(before));
  for (const page of after.profiles[0].root.pages) {
    assert.equal(page.keys.length, after.profiles[0].cols * after.profiles[0].rows);
  }
});

test('the shape survives saving, and a wrong one is left out', () => {
  const after = M.ownDrawing(deck(), NAV, SHORT);
  assert.equal(M.normalizeDeckConfig(JSON.parse(JSON.stringify(after))).profiles[0].madeFor, 6);
  for (const madeFor of [0, -1, 400, 'x', null, Number.NaN]) {
    assert.equal(M.normalizeDeckConfig({ profiles: [{ id: 'p', madeFor }] }).profiles[0].madeFor, undefined);
  }
});

test('a chosen grid is not folded back onto the one before the fit', () => {
  const plain = M.normalizeDeckConfig({ activeProfile: 'p', profiles: [{ id: 'p', cols: 3, rows: 2, root: { pages: [{ keys: [key('a')] }] } }] });
  const chosen = M.reshapeDeckConfig(plain, 5, 2, { compact: false, profileId: 'p' });
  assert.equal(M.foldDeckGrids(chosen, plain).profiles[0].cols, 3);
  assert.equal(M.foldDeckGrids(chosen, plain, 'p').profiles[0].cols, 5);
});
