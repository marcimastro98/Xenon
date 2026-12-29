// A honeycomb page: the hexagons interlock, fit, and are as large as they can be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { layout } = require('../js/comb/comb-model.js');

const SCREENS = { edge: [2520, 640], desktop: [1880, 980], tablet: [740, 1000], square: [900, 900] };
const near = (a, b, by = 0.5) => Math.abs(a - b) <= by;

for (const [name, [width, height]] of Object.entries(SCREENS)) {
  test(`${name}: any number of tiles fits, and no two hexagons overlap`, () => {
    for (let n = 1; n <= 24; n += 1) {
      const { cell, cells } = layout(n, { width, height });
      assert.equal(cells.length, n);
      for (const c of cells) {
        assert.ok(c.x >= -0.5 && c.x + cell.w <= width + 0.5, `${n}: inside across`);
        assert.ok(c.y >= -0.5 && c.y + cell.h <= height + 0.5, `${n}: inside down`);
      }
      cells.forEach((a, i) => cells.slice(i + 1).forEach((b) => {
        const apart = Math.hypot(a.x - b.x, a.y - b.y);
        assert.ok(apart >= cell.w - 0.5, `${n}: neighbours are a hexagon apart`);
      }));
    }
  });
}

test('every row sits half a hexagon off the one above', () => {
  const { cell, cells } = layout(13, { width: 2520, height: 640 });
  const first = (row) => cells.find((c) => c.row === row);
  for (let row = 1; first(row); row += 1) {
    const off = Math.abs(first(row).x - first(row - 1).x) / cell.w % 1;
    assert.ok(near(off, 0.5, 0.01), `row ${row} is off by ${off}`);
  }
});

test('a wide low screen gets two rows, and hexagons that fill its height', () => {
  const { cell, cells } = layout(11, { width: 2520, height: 640 });
  assert.equal(new Set(cells.map((c) => c.row)).size, 2);
  assert.ok(cell.h > 340, `${cell.h}`);
});

test('a phone scrolls: two and one across, none too small to touch', () => {
  const { cell, cells, height } = layout(6, { width: 370, height: 600, scroll: true });
  assert.deepEqual([0, 1, 2, 3].map((row) => cells.filter((c) => c.row === row).length), [2, 1, 2, 1]);
  assert.ok(cell.w >= 150);
  assert.ok(near(height, Math.max(...cells.map((c) => c.y)) + cell.h));
});

test('a page that may scroll does not when everything fits in view, large enough', () => {
  const small = { width: 1004, height: 520, scroll: true };
  const { cell, cells, height } = layout(10, small);
  assert.equal(height, small.height);
  assert.ok(cell.w >= 150);
  const [xs, ys] = [cells.map((c) => c.x), cells.map((c) => c.y)];
  const [across, down] = [Math.max(...xs) - Math.min(...xs) + cell.w, Math.max(...ys) - Math.min(...ys) + cell.h];
  assert.ok(across > small.width * 0.99 || down > small.height * 0.99, 'as large as the page allows');
  assert.ok(near(Math.min(...ys), (small.height - down) / 2), 'in the middle of it');
  assert.equal(layout(1, { width: 370, height: 600, scroll: true }).cell.w, 370);
});

test('an extra one joins the rows as they stand, whatever the number', () => {
  const rowsOf = (cells) => cells.map((c) => c.row).join('');
  for (const [width, full] of Object.values(SCREENS)) {
    for (let n = 1; n <= 23; n += 1) {
      const before = layout(n, { width, height: full });
      const height = full - 80;
      const after = layout(n + 1, { width, height, full, last: true });
      assert.equal(rowsOf(after.cells.slice(0, n)), rowsOf(before.cells), `${n}: nobody changes row`);
      for (const c of after.cells) assert.ok(c.x >= -0.5 && c.x + after.cell.w <= width + 0.5 && c.y >= -0.5 && c.y + after.cell.h <= height + 0.5, `${n}: inside`);
    }
  }
});

test('no tiles or no room: nothing, and no error', () => {
  assert.deepEqual(layout(0, { width: 900, height: 900 }).cells, []);
  assert.deepEqual(layout(5, { width: 0, height: 900 }).cells, []);
});

test('on a tall screen an extra one goes under the column, which stays in the middle', () => {
  const room = { width: 696, height: 2440, full: 2536, last: true };
  const before = layout(7, { width: 696, height: 2536 });
  const after = layout(8, room);
  const middle = ({ cell, cells }) => (Math.min(...cells.map((c) => c.x)) + Math.max(...cells.map((c) => c.x)) + cell.w) / 2;
  assert.ok(near(middle(before), middle(after)));
  assert.equal(new Set(after.cells.map((c) => c.row)).size, new Set(before.cells.map((c) => c.row)).size + 1);
});

test('circles sit on the same lattice, touch and never overlap, and one alone fills its box', () => {
  assert.equal(layout(1, { width: 300, height: 300, pieces: 'circles' }).cell.w, 300);
  const { cell, cells } = layout(7, { width: 900, height: 600, pieces: 'circles' });
  assert.equal(cell.w, cell.h);
  for (const a of cells) for (const b of cells) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > cell.w - 0.01);
  assert.ok(Math.max(...cells.map((c) => c.y)) + cell.h <= 600.01);
});

test('diamonds slide between two others without covering them', () => {
  const { cell, cells } = layout(5, { width: 800, height: 700, pieces: 'diamonds' });
  for (const a of cells) for (const b of cells) if (a !== b) assert.ok(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= cell.w - 0.01);
  assert.ok(Math.max(...cells.map((c) => c.x)) + cell.w <= 800.01 && Math.max(...cells.map((c) => c.y)) + cell.h <= 700.01);
});

test('triangles stand down and up in turn, fit, and the next row starts the other way round', () => {
  const pair = layout(2, { width: 600, height: 300, pieces: 'triangles' });
  assert.deepEqual(pair.cells.map((c) => c.down), [true, false]);
  assert.ok(near(pair.cells[1].x - pair.cells[0].x, pair.cell.w / 2));
  for (const [width, height] of Object.values(SCREENS)) for (let n = 1; n <= 12; n += 1) {
    const { cell, cells } = layout(n, { width, height, pieces: 'triangles' });
    assert.equal(cells.length, n);
    assert.ok(cells.every((c) => c.x >= -0.01 && c.y >= -0.01 && c.x + cell.w <= width + 0.01 && c.y + cell.h <= height + 0.01), `${n} in ${width}x${height}`);
    for (const a of cells) for (const b of cells) if (a.x === b.x && b.row === a.row + 1) assert.notEqual(a.down, b.down);
  }
});
