import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../js/deck/key-size.js');

const k = (id, w = 1, h = 1) => { const key = { id }; S.setSpan(key, w, h); return key; };
// A page drawn as text: one word per row, '.' for an empty cell.
function page(rows) {
  const cols = rows[0].length;
  const keys = new Array(cols * rows.length).fill(null);
  const seen = new Set();
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.' || seen.has(c)) return;
    seen.add(c);
    let w = 1; while (row[x + w] === c) w += 1;
    let h = 1; while (rows[y + h]?.[x] === c) h += 1;
    keys[y * cols + x] = k(c, w, h);
  }));
  return { keys, cols, rows: rows.length };
}
function text(keys, cols, rows) {
  const out = Array.from({ length: rows }, () => new Array(cols).fill('.'));
  for (const r of S.rectsOf(keys, cols)) {
    for (let y = r.y; y < r.y + r.h; y += 1) for (let x = r.x; x < r.x + r.w; x += 1) {
      assert.equal(out[y][x], '.', `two keys on ${x},${y}`);
      out[y][x] = r.key.id;
    }
  }
  return out.map((r) => r.join(''));
}
const ids = (keys) => keys.filter(Boolean).map((key) => key.id).sort().join('');

test('growing a key moves the ones under it to the first free place', () => {
  const p = page(['abc.', 'def.']);
  const r = S.resize(p.keys, 4, 2, 0, 2, 1);
  assert.deepEqual(text(r.keys, 4, r.rows), ['aacb', 'def.']);
});

test('with no free place the grid gets a row, and never loses a key', () => {
  const p = page(['abc', 'def']);
  const r = S.resize(p.keys, 3, 2, 0, 2, 2);
  assert.equal(r.rows, 3);
  assert.deepEqual(text(r.keys, 3, 3), ['aac', 'aaf', 'bde']);
  assert.equal(r.spill.length, 0);
});

test('a full 8x8 page hands over the keys that do not fit', () => {
  const keys = Array.from({ length: 64 }, (_, i) => k('k' + i));
  const r = S.resize(keys, 8, 8, 0, 2, 2);
  assert.equal(r.rows, 8);
  assert.equal(r.spill.length, 3);
  assert.equal(r.keys.filter(Boolean).length + r.spill.length, 64);
});

test('a key made larger at the edge moves inside the grid', () => {
  const p = page(['...a', '....']);
  const r = S.resize(p.keys, 4, 2, 3, 2, 2);
  assert.equal(r.slot, 2);
  assert.deepEqual(text(r.keys, 4, 2), ['..aa', '..aa']);
});

test('carrying a key swaps it with what it lands on', () => {
  const small = page(['ab', 'cd']);
  assert.deepEqual(text(S.move(small.keys, 2, 2, 0, 3).keys, 2, 2), ['db', 'ca']);
  const big = page(['aabc', 'aade']);
  const r = S.move(big.keys, 4, 2, 0, 2);
  assert.deepEqual(text(r.keys, 4, 2), ['bcaa', 'deaa']);
});

test('carrying a key half over itself keeps every key', () => {
  const p = page(['aab', 'aac', 'def']);
  const r = S.move(p.keys, 3, 3, 0, 1);
  assert.equal(ids(r.keys), 'abcdef');
  text(r.keys, 3, r.rows);
  assert.equal(r.slot, 1);
});

test('a page that lies about its grid is made true without dropping a key', () => {
  const keys = [k('a', 4, 4), k('b'), null, k('c', 2, 2), null, null];
  S.settle(keys, 3, 2);
  assert.equal(ids(keys), 'abc');
  text(keys, 3, 2);
});

test('settle leaves a true page alone', () => {
  const p = page(['aab', 'aac']);
  assert.deepEqual(text(S.settle(p.keys, 3, 2), 3, 2), ['aab', 'aac']);
});

test('slotsNeeded counts the cells under a large key', () => {
  assert.equal(S.slotsNeeded(page(['aa.', 'aa.']).keys, 3), 5);
  assert.equal(S.slotsNeeded([null, null], 2), 0);
});

test('another grid keeps places that still exist', () => {
  const p = page(['aab.', 'aac.']);
  assert.deepEqual(text(S.regrid(p.keys, 4, 5, 2).keys, 5, 2), ['aab..', 'aac..']);
  const narrow = S.regrid(p.keys, 4, 2, 2);
  assert.equal(ids(narrow.keys), 'abc');
  text(narrow.keys, 2, narrow.rows);
});

test('a tile of another shape is re-flowed only for drawing, when keys get clearly bigger', () => {
  const p = page(['aab', 'aac', 'def']);
  const square = S.drawn(p.keys, 3, 3, { w: 600, h: 600, gap: 10 });
  assert.equal(square.saved, true);
  const wide = S.drawn(p.keys, 3, 3, { w: 1600, h: 400, gap: 10 });
  assert.equal(wide.saved, false);
  assert.ok(wide.cols > 3 && wide.rows < 3);
  assert.equal(wide.rects.length, 6);
  assert.deepEqual([p.keys[0].w, p.keys[0].h], [2, 2]);   // the saved page did not change
});

test('on a phone the page takes the columns a finger needs and grows down', () => {
  const p = page(['aaaabbcc', 'aaaabbcc']);
  const d = S.drawn(p.keys, 8, 2, { w: 350, gap: 10, tall: true });
  assert.equal(d.cols, 4);
  assert.equal(d.rows, 4);
});

test('dropped on a key of another size, the page never gets longer and no key leaves it', () => {
  // mic (h) onto the 2x2 b: the others close up around it, or the two trade places
  for (const rows of [['aabbc', 'aabbd', 'eefgh'], ['aabb', 'aabb', 'cdef'], ['abb', 'cbb', 'def']]) {
    const base = page(rows);
    const all = ids(base.keys);
    base.keys.forEach((one, from) => base.keys.forEach((other, to) => {
      if (!one || !other || from === to) return;
      const r = S.move(page(rows).keys, base.cols, base.rows, from, to);
      assert.equal(r.rows, base.rows, `${one.id} onto ${other.id}`);
      assert.equal(r.spill.length, 0);
      assert.equal(ids(r.keys), all);
      assert.equal(r.keys[r.slot].id, one.id);
      const [mine] = S.rectsOf(r.keys, base.cols).filter((q) => q.key.id === one.id);
      const x = to % base.cols, y = Math.floor(to / base.cols);
      assert.ok(mine.x <= x && x < mine.x + mine.w && mine.y <= y && y < mine.y + mine.h, `${one.id} is where it was dropped, on ${other.id}`);
      text(r.keys, base.cols, r.rows);
    }));
  }
});
