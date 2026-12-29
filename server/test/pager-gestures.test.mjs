// Touch swipes on the dashboard pager where the engine also reports them as wheel events
// (WebKitGTK, the Linux app), replayed from the events recorded in GitHub #163, and the
// engines where a touch makes no wheel events, which must keep their native swipe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SRC = readFileSync(new URL('../js/grid/pager-gestures.js', import.meta.url), 'utf8');

class Element {
  constructor(opts = {}) { Object.assign(this, { parentElement: null, scrollWidth: 0, clientWidth: 0, own: false, overflowX: 'visible' }, opts); }
  closest(sel) { return (this.own && sel.includes('input')) || (this.inWidget && sel.includes('.dashboard-widget')) || (this.notification && sel.includes('.wn-item')) ? this : null; }
}

function rig({ enabled = true } = {}) {
  let now = 1000;
  const listeners = {};
  const viewport = new Element({ scrollLeft: 0 });
  viewport.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
  const captured = [];
  viewport.setPointerCapture = (id) => captured.push(id);
  const classes = new Set();
  viewport.classList = { add: (c) => classes.add(c), remove: (c) => classes.delete(c) };
  const ctx = {
    Element, window: {}, performance: { now: () => now },
    getComputedStyle: (el) => ({ overflowX: el.overflowX }),
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  const moves = [];
  const pager = {
    enabled: () => enabled, interactive: '.dashboard-widget', startIndex: () => 0,
    goFrom: (index, step) => moves.push(['from', index, step]),
    goNearest: () => moves.push(['nearest']),
  };
  const api = ctx.window.PagerGestures.bind(viewport, pager);
  const fire = (type, ev) => { ev.type = type; for (const fn of listeners[type] || []) fn(ev); return ev; };
  const tile = new Element({ parentElement: viewport, inWidget: true });
  const at = (x, y = 300) => ({ clientX: x, clientY: y });
  return {
    api, moves, viewport, tile, captured, classes,
    wait: (ms) => { now += ms; },
    down: (x, target = tile) => fire('touchstart', { touches: [at(x)], target }),
    second: (x) => fire('touchstart', { touches: [at(1600), at(x)], target: tile }),
    up: (x, y = 300, type = 'touchend') => fire(type, { changedTouches: [at(x, y)] }),
    wheel: (dx, dy = 0) => {
      const ev = { deltaX: dx, deltaY: dy, prevented: false, preventDefault() { this.prevented = true; } };
      return { owned: api.ownsWheel(ev), prevented: ev.prevented };
    },
    pointer: (type, opts) => fire(type, { pointerId: 1, buttons: 1, clientX: 0, target: tile, ...opts }),
  };
}

test('the recorded left-to-right swipe on page 1 stays on page 1 instead of going to page 2', () => {
  const r = rig();
  r.down(1779);
  for (const dx of [-22, -28, -33]) assert.deepEqual(r.wheel(dx, 4), { owned: true, prevented: false }, 'drag steps scroll natively');
  assert.deepEqual(r.wheel(2604.9, -222.2), { owned: true, prevented: true }, 'the lift-off step is dropped');
  r.up(2012);
  assert.deepEqual(r.moves, [['from', 0, -1]], 'one page back from page 1 is page 1 itself (clamped by the pager)');
});

test('a right-to-left swipe goes one page on, and a short one goes back', () => {
  const r = rig();
  r.down(1605); r.wheel(20); r.wheel(31); r.wheel(-5494); r.up(1122);
  r.wait(500);
  r.down(1600); r.wheel(25); r.wheel(-2300); r.up(1560);
  assert.deepEqual(r.moves, [['from', 0, 1], ['from', 0, 0]]);
});

test('a mostly vertical drag goes back to the page it started on', () => {
  const r = rig();
  r.down(1000); r.wheel(-3, 40); r.up(1080, 600);
  assert.deepEqual(r.moves, [['from', 0, 0]]);
});

test('a touch that makes no wheel events (WebView2, WKWebView) is left to native scrolling', () => {
  const r = rig();
  r.down(1605); r.up(1122);
  r.pointer('pointerdown', { pointerType: 'touch', target: r.viewport }); r.pointer('pointerup', {});
  assert.deepEqual(r.moves, []);
});

test('a mouse wheel is the pager\'s, except just after a finger lifted', () => {
  const r = rig();
  assert.equal(r.wheel(120).owned, false);
  r.down(500); r.up(500);
  assert.equal(r.wheel(120).owned, true, 'late events of the touch');
  r.wait(301);
  assert.equal(r.wheel(120).owned, false);
});

test('a slider, a sideways list, a second finger, a cancel and editing never turn the page', () => {
  const r = rig();
  r.down(1600, new Element({ parentElement: r.viewport, own: true })); r.wheel(40); r.up(1100);
  const strip = new Element({ parentElement: r.viewport, scrollWidth: 900, clientWidth: 300, overflowX: 'auto' });
  r.down(1600, new Element({ parentElement: strip })); r.wheel(40); r.up(1100);
  r.down(1600); r.wheel(40); r.up(1100, 300, 'touchcancel');
  assert.deepEqual(r.moves, [['from', 0, 0], ['from', 0, 0], ['from', 0, 0]], 'each only puts the page back');
  r.down(1600); r.second(1500); r.wheel(40); r.up(1100);
  assert.equal(r.moves.length, 3, 'two fingers: nothing');
  const editing = rig({ enabled: false });
  editing.down(1600); assert.equal(editing.wheel(40).owned, true); editing.up(1100);
  assert.deepEqual(editing.moves, []);
});

test('a mouse drag on the background pans and settles; on a tile or while editing it does not', () => {
  const r = rig();
  r.pointer('pointerdown', { pointerType: 'mouse', target: r.viewport, clientX: 500 });
  r.pointer('pointermove', { clientX: 300 });
  assert.equal(r.viewport.scrollLeft, 200);
  r.pointer('pointerup', {});
  r.pointer('pointerdown', { pointerType: 'mouse', target: r.tile }); r.pointer('pointerup', {});
  assert.deepEqual(r.moves, [['nearest']]);
  const editing = rig({ enabled: false });
  editing.pointer('pointerdown', { pointerType: 'mouse', target: editing.viewport }); editing.pointer('pointerup', {});
  assert.deepEqual(editing.moves, []);
});

test('a drag let go where the pager cannot hear it ends at the next move, and the mouse no longer pans', () => {
  const r = rig();
  r.pointer('pointerdown', { pointerType: 'mouse', target: r.viewport, clientX: 500 });
  r.pointer('pointermove', { clientX: 300 });
  r.pointer('pointermove', { clientX: 900, buttons: 0 });
  r.pointer('pointermove', { clientX: 100, buttons: 0 });
  assert.equal(r.viewport.scrollLeft, 200, 'the page stays where the drag left it');
  assert.deepEqual(r.moves, [['nearest']], 'and settles once');
});

test('a drag holds the mouse from its first move, never on a plain click, and hears no other pointer', () => {
  const r = rig();
  r.pointer('pointerdown', { pointerType: 'mouse', target: r.viewport, clientX: 500 });
  assert.deepEqual(r.captured, []);
  r.pointer('pointermove', { clientX: 100, pointerId: 2 });
  assert.equal(r.viewport.scrollLeft, 0);
  r.pointer('pointermove', { clientX: 400 }); r.pointer('pointermove', { clientX: 300 });
  assert.deepEqual(r.captured, [1]);
  assert.equal(r.viewport.scrollLeft, 200);
});

test('while the mouse drags, the page follows it with no smooth scrolling and no snapping', () => {
  const r = rig();
  r.pointer('pointerdown', { pointerType: 'mouse', target: r.viewport, clientX: 500 });
  assert.equal(r.classes.has('is-panning'), false, 'not on a plain click');
  assert.equal(r.api.panning(), false);
  r.pointer('pointermove', { clientX: 300 });
  assert.equal(r.classes.has('is-panning'), true);
  assert.equal(r.api.panning(), true, 'also while it is held still');
  r.pointer('pointerup', {});
  assert.equal(r.classes.has('is-panning'), false);
  assert.equal(r.api.panning(), false);
  const css = readFileSync(new URL('../components/DashboardPager/DashboardPager.css', import.meta.url), 'utf8');
  const rule = css.match(/\.pager\.is-panning \{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /scroll-snap-type: none/);
  assert.match(rule, /scroll-behavior: auto/);
});

test('the pager asks the gestures first and loads them before itself', () => {
  const pager = readFileSync(new URL('../js/grid/dashboard-pager.js', import.meta.url), 'utf8');
  assert.match(pager, /if \(!swipeEnabled \|\| gestures\?\.ownsWheel\(ev\)\) return;/);
  assert.match(pager, /if \(gestures\?\.panning\(\) \|\| \(waits < SETTLE_MAX_WAITS/, 'no page is parked while one is dragged');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('js/grid/pager-gestures.js') < html.indexOf('js/grid/dashboard-pager.js'));
});

test('a swipe on a notification takes it off its list and turns no page', () => {
  const r = rig();
  r.down(1600, new Element({ parentElement: r.viewport, notification: true }));
  assert.deepEqual(r.wheel(-30, 2), { owned: true, prevented: true }, 'the page does not follow');
  assert.deepEqual(r.wheel(0, 30), { owned: true, prevented: false }, 'up and down still scrolls the list');
  r.up(1300);
  assert.deepEqual(r.moves, [['from', 0, 0]]);
});
