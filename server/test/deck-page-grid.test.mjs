// The grid a page is drawn on: as saved, in the shape of its tile, and while it is edited.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (file) => readFileSync(new URL('../js/deck/' + file, import.meta.url), 'utf8');
const WELL = { closest: () => null };

function load(box) {
  const window = {};
  const ctx = vm.createContext({ window });
  vm.runInContext(read('key-size.js'), ctx);
  vm.runInContext(read('page-grid.js'), ctx);
  const grid = window.DeckPageGrid;
  return (page, shape, mode) => {
    grid.plan('d', page, shape, true, mode);
    grid.measure('d', WELL, () => box);
    return grid.plan('d', page, shape, true, mode);
  };
}
// 8 x 2, two large keys and three small ones; slots 10 and 13 to 15 are free
const page = () => {
  const keys = new Array(16).fill(null);
  keys[0] = { id: 'a', w: 2, h: 2 };
  keys[2] = { id: 'b', w: 2 };
  keys[4] = { id: 'c' }; keys[5] = { id: 'd' }; keys[6] = { id: 'e' }; keys[7] = { id: 'f' };
  keys[11] = { id: 'g' }; keys[12] = { id: 'h' };
  return { keys };
};
const SHAPE = { cols: 8, rows: 2 };
const TALL = { w: 260, h: 700, gap: 10 };
const cover = (plan) => {
  const seen = new Set();
  for (const c of plan.cells) for (let y = c.y; y < c.y + c.h; y += 1) for (let x = c.x; x < c.x + c.w; x += 1) {
    const at = `${x},${y}`;
    assert.ok(!seen.has(at) && x < plan.cols && y < plan.rows, `cell ${at} once, inside the grid`);
    seen.add(at);
  }
};

test('a page being edited keeps the shape of its tile, every key on its own slot', () => {
  const plan = load(TALL)(page(), SHAPE, 'edit');
  assert.equal(plan.saved, false);
  assert.ok(plan.cols < 8, 'keys a finger can take, not the wide page in small');
  cover(plan);
  const { keys } = page();
  const drawn = plan.cells.filter((c) => c.key);
  assert.equal(drawn.length, 8);
  for (const c of drawn) assert.equal(keys[c.slot].id, c.key.id);
});

test('there is a place to add a key while the saved page has a free one, and it is a free slot', () => {
  const plan = load(TALL)(page(), SHAPE, 'edit');
  const free = plan.cells.filter((c) => !c.key).map((c) => c.slot);
  assert.ok(free.length >= 1);
  assert.ok(free.every((slot) => [10, 13, 14, 15].includes(slot)));
  assert.equal(new Set(free).size, free.length);
  const full = page();
  for (const slot of [10, 13, 14, 15]) full.keys[slot] = { id: 'x' + slot };
  assert.ok(load(TALL)(full, SHAPE, 'edit').cells.every((c) => c.key), 'a full page has none');
});

test('looking at it draws no empty place, and the saved page stays as arranged where that is asked', () => {
  const view = load(TALL)(page(), SHAPE, 'view');
  assert.ok(!view.saved && view.cells.every((c) => c.key));
  const saved = load(TALL)(page(), SHAPE, 'saved');
  assert.deepEqual([saved.cols, saved.rows, saved.saved], [8, 2, true]);
  cover(saved);
  for (const c of saved.cells) assert.equal(c.slot, c.y * 8 + c.x);
});

test('while it is edited no cell is left that is neither a key nor a place to add one', () => {
  for (const taken of [[], [10], [10, 13], [10, 13, 14], [10, 13, 14, 15]]) {
    const full = page();
    for (const slot of taken) full.keys[slot] = { id: 'x' + slot };
    for (const box of [TALL, { w: 420, h: 560, gap: 10 }, { w: 340, h: 700, gap: 8 }]) {
      const plan = load(box)(full, SHAPE, 'edit');
      cover(plan);
      const cells = plan.cells.reduce((n, c) => n + c.w * c.h, 0);
      assert.equal(cells, plan.cols * plan.rows, `${taken.length} more keys in ${box.w} x ${box.h}`);
    }
  }
});

test('a page of one-cell keys is measured too, for the moment it gets its first large one', () => {
  const window = {};
  const ctx = vm.createContext({ window });
  vm.runInContext(read('key-size.js'), ctx);
  vm.runInContext(read('page-grid.js'), ctx);
  const grid = window.DeckPageGrid;
  const plain = { keys: page().keys.map((key) => key && { id: key.id }) };
  grid.plan('d', plain, SHAPE, false, 'edit');
  assert.equal(grid.measure('d', WELL, () => TALL), false, 'and it is not drawn again for that');
  assert.ok(grid.plan('d', page(), SHAPE, true, 'edit').cols < 8);
});
