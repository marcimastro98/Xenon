// 28 Nov 2026: a new device painted the default page, then the starter layout. Chat joined the
// grid at the spot the default page had drawn it, which was now Playback's, and GridStack (float)
// pushed Playback below the screen for good. A tile now joins the grid where it is going.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../js/grid/dashboard-grid.js', import.meta.url), 'utf8');

function loadGrid() {
  const win = { addEventListener() {}, DashboardPortrait: null };
  const ctx = {
    window: win,
    document: { body: { classList: { contains: () => false, toggle() {} } }, querySelectorAll: () => [], getElementById: () => null },
    GridStack: { init: () => ({}) },
    ResizeObserver: class { observe() {} unobserve() {} },
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, console,
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return win.DashboardGrid;
}

function item(attrs) {
  const a = { ...attrs };
  return { attrs: a, setAttribute: (k, v) => { a[k] = v; }, getAttribute: (k) => a[k] ?? null };
}

test('a tile joins the grid at its new spot, not where the page last drew it', () => {
  const api = loadGrid();
  const joined = [];
  const updates = [];
  const grid = {
    makeWidget(el) { joined.push({ x: el.attrs['gs-x'], y: el.attrs['gs-y'], w: el.attrs['gs-w'], h: el.attrs['gs-h'] }); el.gridstackNode = { grid }; },
    update(el, opts) { updates.push(opts); },
  };
  const chat = item({ 'gs-id': 'chat', 'gs-x': '8', 'gs-y': '0', 'gs-w': '8', 'gs-h': '8' });
  api.applyWidgetGeometry(grid, chat, { x: 16, y: 0, w: 8, h: 8 });
  assert.deepEqual(joined, [{ x: '16', y: '0', w: '8', h: '8' }], 'registered at the target');
  assert.equal(updates.length, 1);
});

test('a tile already in the grid is only moved', () => {
  const api = loadGrid();
  let made = 0;
  const grid = { makeWidget() { made += 1; }, update() {} };
  const media = item({ 'gs-id': 'media', 'gs-x': '0', 'gs-y': '0' });
  media.gridstackNode = { grid };
  api.applyWidgetGeometry(grid, media, { x: 8, y: 0, w: 8, h: 8 });
  assert.equal(made, 0);
  assert.equal(media.attrs['gs-x'], '0', 'GridStack moves it, the layout pass does not');
});

// A stand-in for GridStack's float: a tile sent onto another pushes that one below it.
function floatingGrid(tiles) {
  const hits = (a, b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const grid = { updates: 0, engine: { nodes: [] } };
  const settle = (node) => grid.engine.nodes.filter((n) => hits(node, n)).forEach((n) => { n.y = node.y + node.h; settle(n); });
  grid.update = (el, { x, y, w, h }) => { grid.updates += 1; Object.assign(el.gridstackNode, { x, y, w, h }); settle(el.gridstackNode); };
  for (const [id, rect] of Object.entries(tiles)) {
    const el = item({ 'gs-id': id });
    el.gridstackNode = { grid, el, ...rect };
    grid.engine.nodes.push(el.gridstackNode);
  }
  return grid;
}
const spots = (grid) => Object.fromEntries(grid.engine.nodes.map((n) => [n.el.getAttribute('gs-id'), [n.x, n.y, n.w, n.h]]));

function mounted(tiles) {
  const grid = floatingGrid(tiles);
  const win = { addEventListener() {}, DashboardPortrait: null };
  const ctx = {
    window: win, console, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, grid,
    document: { body: { classList: { contains: () => false, toggle() {} } }, querySelectorAll: () => [], getElementById: () => null },
    GridStack: { init: () => grid }, ResizeObserver: class { observe() {} unobserve() {} },
  };
  vm.createContext(ctx);
  vm.runInContext(`${SRC}\n_grids.set('p1', grid);`, ctx);
  return { grid, api: win.DashboardGrid };
}

test('two tiles that swap places both land where the layout says', () => {
  const { grid, api } = mounted({ audio: { x: 0, y: 8, w: 8, h: 8 }, media: { x: 0, y: 0, w: 8, h: 8 } });
  const to = { audio: { x: 0, y: 0, w: 8, h: 8 }, media: { x: 0, y: 8, w: 8, h: 8 } };
  api.parkForPlacement(to, true);
  grid.engine.nodes.forEach((n) => api.applyWidgetGeometry(grid, n.el, to[n.el.getAttribute('gs-id')]));
  assert.deepEqual(spots(grid), { audio: [0, 0, 8, 8], media: [0, 8, 8, 8] });
});

test('a tile on its way out does not push the one taking its place', () => {
  const { grid, api } = mounted({ audio: { x: 8, y: 0, w: 8, h: 8 }, chat: { x: 0, y: 8, w: 8, h: 8 } });
  const to = { audio: { x: 0, y: 8, w: 8, h: 8 } };
  api.parkForPlacement(to, true);
  api.applyWidgetGeometry(grid, grid.engine.nodes[0].el, to.audio);
  assert.deepEqual(spots(grid).audio, [0, 8, 8, 8]);
});

test('a page already as the layout says is left alone', () => {
  const at = { audio: { x: 0, y: 0, w: 8, h: 8 }, media: { x: 8, y: 0, w: 8, h: 8 } };
  const { grid, api } = mounted(at);
  api.parkForPlacement(at, true);
  assert.equal(grid.updates, 0);
});
