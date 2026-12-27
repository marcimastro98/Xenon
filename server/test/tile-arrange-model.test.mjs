// Arranging tiles: a drop shares, swaps or takes free room, and nothing is ever pushed off the page.
// Lithz (Discord, 26 Dec 2026) put the Deck over the top half of the player and the page fell apart:
// GridStack shoved the player and the second column below the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../js/tile-arrange/arrange-model.js');
const T = require('../js/tile-arrange/arrange-templates.js');

const page = (tiles, over = {}) => ({ cols: 24, rows: 16, minW: 3, minH: 4, ...over, tiles: Object.entries(tiles).map(([id, [x, y, w, h]]) => ({ id, x, y, w, h })) });
const box = (x, y, w, h) => ({ x, y, w, h });
const after = (p, rects) => ({ ...p, tiles: p.tiles.map((t) => ({ ...t, ...rects[t.id] })) });

/** Every tile whole, on the page, over no other. */
function sound(p, why) {
  for (const t of p.tiles) {
    assert.ok([t.x, t.y, t.w, t.h].every(Number.isInteger), `${why}: whole cells ${JSON.stringify(t)}`);
    assert.ok(t.x >= 0 && t.y >= 0 && t.w > 0 && t.h > 0 && t.x + t.w <= p.cols && t.y + t.h <= p.rows, `${why}: on the page ${JSON.stringify(t)}`);
    for (const o of p.tiles) if (o !== t) assert.ok(t.x >= o.x + o.w || o.x >= t.x + t.w || t.y >= o.y + o.h || o.y >= t.y + t.h, `${why}: ${t.id} over ${o.id}`);
  }
}

const LITHZ = page({ media: [0, 0, 8, 16], system: [8, 0, 8, 8], weather: [8, 8, 8, 8], deck: [16, 0, 8, 6] });

test('the Deck dropped on the top of the player shares its column, and nothing else moves', () => {
  const d = M.drop(LITHZ, 'deck', 4, 1.5);
  assert.equal(d.kind, 'share');
  assert.deepEqual(d.rects, { deck: box(0, 0, 8, 8), media: box(0, 8, 8, 8) });
});

test('each side of a tile takes that side, the middle trades places or makes a tab', () => {
  assert.deepEqual(M.drop(LITHZ, 'deck', 4, 15).rects, { media: box(0, 0, 8, 8), deck: box(0, 8, 8, 8) });
  assert.deepEqual(M.drop(LITHZ, 'deck', 0.4, 8).rects, { deck: box(0, 0, 4, 16), media: box(4, 0, 4, 16) });
  assert.deepEqual(M.drop(LITHZ, 'deck', 3.2, 8), { kind: 'swap', side: 'swap', target: 'media', rects: { deck: box(0, 0, 8, 16), media: box(16, 0, 8, 6) } });
  assert.deepEqual(M.drop(LITHZ, 'deck', 4.8, 8), { kind: 'tab', side: 'tab', target: 'media', rects: {} });
});

test('two tiles side by side change order and keep their sizes', () => {
  const p = page({ a: [0, 0, 16, 16], b: [16, 0, 8, 16] });
  assert.deepEqual(M.drop(p, 'a', 23.5, 8).rects, { b: box(0, 0, 8, 16), a: box(8, 0, 16, 16) });
  assert.equal(M.drop(p, 'a', 16.5, 8).kind, 'stay', 'it is there already');
});

test('a tile too small to share trades places instead', () => {
  const p = page({ a: [0, 0, 8, 8], thin: [8, 0, 8, 6], c: [16, 0, 8, 16] });
  assert.equal(M.drop(p, 'c', 12, 0.2).kind, 'swap');
});

test('in free room a tile keeps its size, lines up, and leaves no strip too thin to use', () => {
  const p = page({ a: [0, 0, 8, 16], b: [8, 0, 8, 8] });
  assert.deepEqual(M.drop(p, 'b', 20.6, 4.3).rects, { b: box(16, 0, 8, 8) }, 'lined up with the third and the top');
  assert.deepEqual(M.drop(page({ a: [0, 0, 8, 16], b: [8, 0, 6, 6] }), 'b', 21, 3).rects.b.w, 6);
  assert.deepEqual(M.drop(page({ a: [0, 0, 16, 16], b: [0, 0, 1, 1], c: [16, 0, 8, 9] }), 'c', 17, 12).kind, 'free');
});

test('a tile wider than the room is made to fit it', () => {
  const p = page({ a: [0, 0, 16, 8], b: [0, 8, 24, 8] });
  assert.deepEqual(M.drop(p, 'b', 20, 4).rects, { b: box(16, 0, 8, 8) });
});

test('let go off the page, or where it was, a tile stays', () => {
  assert.equal(M.drop(LITHZ, 'deck', -2, 4).kind, 'stay');
  assert.equal(M.drop(LITHZ, 'deck', 20, 3).kind, 'stay');
  assert.equal(M.drop(LITHZ, 'nobody', 4, 4).kind, 'stay');
});

test('a page of few rows gets finer ones before a tile is shared, with nothing moving', () => {
  const p = M.finer(page({ a: [0, 0, 12, 8], b: [12, 0, 12, 8] }, { rows: 8 }));
  assert.equal(p.rows, 16);
  assert.deepEqual(M.drop(p, 'b', 6, 1).rects, { b: box(0, 0, 12, 8), a: box(0, 8, 12, 8) });
  assert.equal(M.finer(LITHZ), LITHZ);
});

test('a corner takes free room first, then the neighbour down to its least size', () => {
  const p = page({ a: [0, 0, 8, 16], b: [8, 0, 8, 8], c: [8, 8, 8, 8] });
  assert.deepEqual(M.pullCorner(p, 'b', 'se', 24, 8), { b: box(8, 0, 16, 8) });
  assert.deepEqual(M.pullCorner(p, 'a', 'se', 12, 16), { a: box(0, 0, 12, 16), b: box(12, 0, 4, 8), c: box(12, 8, 4, 8) });
  assert.deepEqual(M.pullCorner(p, 'a', 'se', 24, 16), { a: box(0, 0, 13, 16), b: box(13, 0, 3, 8), c: box(13, 8, 3, 8) });
  assert.deepEqual(M.pullCorner(p, 'c', 'nw', 8, 5), { b: box(8, 0, 8, 5), c: box(8, 5, 8, 11) });
  assert.deepEqual(M.pullCorner(p, 'a', 'se', 5, 16), { a: box(0, 0, 5, 16) }, 'made smaller, it leaves the room free');
});

test('the line between tiles moves both sides', () => {
  const p = page({ a: [0, 0, 8, 16], b: [8, 0, 16, 8], c: [8, 8, 16, 8] });
  const [v] = M.seams(p).filter((s) => s.axis === 'x');
  assert.deepEqual([v.before, v.after.sort(), v.from, v.to], [['a'], ['b', 'c'], 0, 16]);
  assert.deepEqual(M.moveSeam(p, v, 12), { a: box(0, 0, 12, 16), b: box(12, 0, 12, 8), c: box(12, 8, 12, 8) });
  assert.deepEqual(M.moveSeam(p, v, 40).b, box(21, 0, 3, 8), 'as far as the least size');
  const four = page({ a: [0, 0, 12, 8], b: [12, 0, 12, 8], c: [0, 8, 12, 8], d: [12, 8, 12, 8] });
  assert.equal(M.seams(four).filter((s) => s.axis === 'x').length, 2, 'the top pair and the bottom pair move on their own');
});

test('the size button only offers sizes the page has room for', () => {
  let p = LITHZ;
  for (let i = 0; i < 12; i++) { p = after(p, M.nextSize(p, 'deck')); sound(p, 'size ' + i); }
  assert.notDeepEqual(M.nextSize(LITHZ, 'deck'), {});
});

test('a new tile fills the room it lands in when what is left is too thin to use', () => {
  assert.deepEqual(M.fillRoom(box(16, 6, 8, 10), { w: 6, h: 4 }, LITHZ), box(16, 6, 8, 10), 'the calendar that came in cut');
  assert.deepEqual(M.fillRoom(box(8, 0, 16, 16), { w: 8, h: 6 }, LITHZ), box(8, 0, 8, 8), 'room is left for another');
});

test('whatever is done, no tile leaves the page or covers another', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return (seed / 2147483647) * n; };
  for (let run = 0; run < 60; run++) {
    const n = 2 + Math.floor(rnd(7));
    const choices = T.arrangements(n, { width: 2532, height: 696 });
    const from = choices[Math.floor(rnd(choices.length))];
    let p = { cols: 24, rows: from.rows, minW: 3, minH: 4, tiles: from.slots.map((s, i) => ({ id: 't' + i, ...s })) };
    for (let step = 0; step < 40; step++) {
      const id = 't' + Math.floor(rnd(n));
      const kind = Math.floor(rnd(4));
      const lines = M.seams(p);
      const rects = kind === 0 ? M.pullCorner(p, id, rnd(1) < 0.5 ? 'se' : 'nw', rnd(28) - 2, rnd(28) - 2)
        : kind === 1 && lines.length ? M.moveSeam(p, lines[Math.floor(rnd(lines.length))], rnd(24))
          : kind === 2 ? M.nextSize(p, id) : M.drop(p, id, rnd(26) - 1, rnd(26) - 1, { fx: rnd(1), fy: rnd(1) }).rects;
      p = after(p, rects);
      sound(p, `run ${run} step ${step} kind ${kind}`);
    }
  }
});

test('ready arrangements fill the page, are all different and give every tile room', () => {
  for (const [name, size] of Object.entries({ edge: { width: 2532, height: 696 }, desk: { width: 1892, height: 980 }, edge150: { width: 1690, height: 460 }, tall: { width: 700, height: 2400, tall: true } })) {
    for (let n = 1; n <= 8; n++) {
      const list = T.arrangements(n, size);
      assert.ok(list.length || (name === 'edge150' && n > 5), `${name}: something for ${n}`);
      assert.equal(new Set(list.map((a) => JSON.stringify(a))).size, list.length);
      for (const a of list) {
        assert.equal(a.slots.length, n);
        assert.equal(a.slots.reduce((s, r) => s + r.w * r.h, 0), 24 * a.rows, `${name} ${n}: full`);
        sound({ cols: 24, rows: a.rows, tiles: a.slots.map((s, i) => ({ id: i, ...s })) }, name);
      }
    }
  }
});

test('the largest place goes to the largest tile, the others stay as near as they can', () => {
  const tiles = page({ clock: [0, 0, 4, 8], deck: [4, 0, 14, 16], mail: [18, 0, 6, 16] }).tiles;
  const big = { rows: 24, slots: [box(0, 0, 12, 24), box(12, 0, 12, 12), box(12, 12, 12, 12)] };
  const rects = T.assign(tiles, big, 16);
  assert.deepEqual(rects.deck, box(0, 0, 12, 24));
  assert.equal(Object.keys(rects).length, 3);
});

test('a page remembers the rows it was arranged on, on the server and in a page preset', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { normalizeDashboardPages } = require('../grid/pages-normalize.js');
  const rowsOf = (rows) => normalizeDashboardPages([{ id: 'p', name: '', rows }])[0].rows;
  assert.equal(rowsOf(24), 24);
  for (const bad of [0, 3, 97, 12.5, '24', null, undefined]) assert.equal(rowsOf(bad), undefined);

  const presets = require('../js/presets/dashboard-presets.js');
  const layout = (rows) => ({ pages: [{ id: 'p', name: '', ...(rows && { rows }) }], widgets: { media: { visible: true, page: 'p', x: 0, y: 0, w: 8, h: 12 } }, groups: {}, copies: [] });
  const saved = (rows) => presets.normalizePresets([{ id: 'x', name: 'x', kind: 'page', gridCols: 24, data: presets.capture(layout(rows), 'page', null, 'p', ['media']) }], ['media'])[0];
  const into = layout();
  const { pageId } = presets.insertPreset(into, saved(24), 'p');
  assert.equal(into.pages.find((page) => page.id === pageId).rows, 24);
  assert.equal(saved(0).data.rows, undefined);
});

test('a page remembers the rows it had before it was arranged: a phone sizes its tiles by them', async () => {
  const { createRequire } = await import('node:module');
  const { normalizeDashboardPages } = createRequire(import.meta.url)('../grid/pages-normalize.js');
  const [page] = normalizeDashboardPages([{ id: 'p', name: '', rows: 24, baseRows: 8 }]);
  assert.deepEqual([page.rows, page.baseRows], [24, 8]);
});

test('the two keys in the middle of a tile keep room for their words, and leave an edge for the sides', () => {
  const page = { core: { least: { w: 6, h: 3 }, most: { w: 8, h: 5 } } };
  assert.deepEqual(M.coreOf(page, { w: 24, h: 16 }), { w: 8, h: 5 }, 'no larger than the keys on a large tile');
  assert.deepEqual(M.coreOf(page, { w: 10, h: 6 }), { w: 6, h: 3 }, 'no smaller than they need on a small one');
  const { w, h } = M.coreOf(page, { w: 6, h: 4 });
  assert.ok(w < 6 && h < 4, 'a side can always be reached');
});

test('a crowded page still has arrangements to offer', () => {
  for (const n of [8, 10, 12]) assert.ok(T.arrangements(n, { width: 1707, height: 453 }).length, `${n} tiles`);
});
