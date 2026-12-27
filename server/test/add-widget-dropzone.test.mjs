// The "+" drop-zone getting out of the way while you move or resize a tile.
//
// refreshPageAddAffordances sizes the "+" to cover the page's whole free area,
// and it is a real button on top of the grid — measured in the running dashboard
// at 614x794 with pointer-events:auto, the topmost element over every empty
// cell. Which is right when you want to add a widget, and wrong for the entire
// length of a drag or a resize: the gesture ends over the "+", and the click
// that follows a release lands on it and opens the palette. Reported as "the +
// panel gets in the way" of resizing and rearranging.
//
// It stands down for the length of the gesture and nothing else changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CSS = readFileSync(new URL('../components/DashboardGrid/DashboardGrid.css', import.meta.url), 'utf8');

// ── The rule ─────────────────────────────────────────────────────────────────

test('the drop-zone stops taking the pointer while a tile is being handled', () => {
  const rule = CSS.slice(CSS.indexOf('body.gs-manipulating .page-add-widget'));
  const body = rule.slice(0, rule.indexOf('}'));
  assert.match(body, /pointer-events:\s*none/, 'the whole point: give the pointer back');
  // Dimmed, not hidden. A target that vanishes under the cursor reads as a
  // glitch, and it is still where you are dragging toward.
  assert.match(body, /opacity:\s*0?\.\d+/);
  assert.ok(!/display:\s*none/.test(body), 'hiding it outright would be a flicker, not a fix');
});

// ── The gesture ──────────────────────────────────────────────────────────────

// js/tile-arrange/arrange-gesture.js over a page of one tile, resized by its corner.
function gesture() {
  const on = { window: {}, document: {} };
  const classes = new Set(['layout-editing']);
  const placed = [];
  const grid = { gridstack: {}, classList: { contains: () => false }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 160 }) };
  const item = { parentElement: grid, getAttribute: () => 'a', classList: { add() {}, remove() {} } };
  const target = { closest: (sel) => (sel.includes('grid-stack-item') ? item : sel.includes('ui-resizable') ? { dataset: { corner: 'se' } } : null) };
  const window = {
    addEventListener: (type, fn) => { on.window[type] = fn; },
    removeEventListener: (type) => { delete on.window[type]; },
    ArrangeApply: {
      read: () => ({ id: 'p', cols: 24, rows: 16, width: 240, height: 160, drawnHeight: 160, minW: 3, minH: 4, tiles: [{ id: 'a', x: 0, y: 0, w: 8, h: 8 }] }),
      commit: (page, rects) => Object.keys(rects).length > 0,
    },
    ArrangeModel: { pullCorner: () => ({ a: { x: 0, y: 0, w: 9, h: 8 } }) },
    DashboardGrid: { placeTiles: (...args) => placed.push(args), drawPage: (id) => placed.push([id]) },
    TileArrange: { refresh() {} },
  };
  const document = {
    addEventListener: (type, fn) => { on.document[type] = fn; },
    body: { classList: { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
  };
  vm.runInNewContext(readFileSync(new URL('../js/tile-arrange/arrange-gesture.js', import.meta.url), 'utf8'),
    { window, document, requestAnimationFrame: (fn) => { fn(); return 0; }, cancelAnimationFrame() {} });
  const at = (clientX) => ({ pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX, clientY: 80, target });
  return { on, placed, window, handled: () => classes.has('gs-manipulating'), down: () => on.document.pointerdown(at(80)), move: (x) => on.window.pointermove(at(x)), at };
}

test('a press that does not move is no gesture', () => {
  const g = gesture();
  g.down();
  g.move(82);
  assert.equal(g.handled(), false);
  g.on.window.pointerup(g.at(82));
  assert.deepEqual(g.on.window, {});
});

for (const [how, end] of Object.entries({
  'letting go': (g) => g.on.window.pointerup(g.at(95)),
  'the system taking the pointer': (g) => g.on.window.pointercancel({ type: 'pointercancel', pointerId: 1 }),
  'a release the page never heard': (g) => g.on.window.pointermove({ ...g.at(110), buttons: 0 }),
  'the window losing focus': (g) => g.on.window.blur({ target: g.window }),
  'another page coming up': (g) => g.on.window['xenon:page-change']({}),
  Escape: (g) => g.on.window.keydown({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {} }),
})) {
  // The "+" left inert for good would be worse than the "+" in the way.
  test(`the class is on while a tile is handled, and ${how} always drops it`, () => {
    const g = gesture();
    g.down();
    g.move(95);
    assert.equal(g.handled(), true);
    assert.equal(g.placed.length, 1, 'the tile follows the pull');
    end(g);
    assert.equal(g.handled(), false);
    assert.deepEqual(g.on.window, {}, 'no listener is left behind');
    assert.equal(g.placed.length, how === 'letting go' ? 1 : 2, 'given up, the page is put back');
  });
}
