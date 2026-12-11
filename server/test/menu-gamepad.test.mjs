import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../js/menu/menu-gamepad.js');

const pad = (pressedIdx = [], axes = [0, 0]) => ({
  connected: true,
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressedIdx.includes(i), value: pressedIdx.includes(i) ? 1 : 0 })),
});

test('readPad maps the standard layout, and the stick counts past the dead zone', () => {
  const s = P.readPad(pad([0, 13]));
  assert.equal(s.a, true);
  assert.equal(s.down, true);
  assert.equal(s.b, false);
  assert.equal(P.readPad(pad([], [0.3, -0.2])).left, false);
  assert.equal(P.readPad(pad([], [-0.8, 0])).left, true);
  assert.equal(P.readPad(pad([], [0, -0.9])).up, true);
  assert.deepEqual(P.readPad(null), {});
});

test('each pad is read on its own: a button one pad always holds does not hide it on another', () => {
  const memos = new Map();
  const panel = { ...pad([1]), index: 0 };            // a flight-sim box with B always on
  const xbox = (held) => ({ ...pad(held), index: 1 });
  assert.deepEqual(P.stepPads(memos, [panel, xbox([])], 0), [], 'first frame: both seeded');
  assert.deepEqual(P.stepPads(memos, [panel, xbox([])], 16), []);
  assert.deepEqual(P.stepPads(memos, [panel, xbox([1])], 32), ['b'], 'B on the other pad closes');
  assert.deepEqual(P.stepPads(memos, [{ ...pad([13]), index: 0 }, xbox([13])], 48), ['down'], 'the same press on two pads counts once');
  assert.deepEqual(P.stepPads(memos, [xbox([])], 64), []);
  assert.equal(memos.has(0), false, 'a pad that left is forgotten');
});

test('a press fires once; a held direction fires, waits, then repeats', () => {
  const memo = { prev: {}, next: {} };
  assert.deepEqual(P.step(memo, { a: true }, 0), ['a']);
  assert.deepEqual(P.step(memo, { a: true }, 16), []);
  assert.deepEqual(P.step(memo, { a: false, down: true }, 32), ['down']);
  assert.deepEqual(P.step(memo, { down: true }, 32 + P.REPEAT_FIRST_MS - 1), []);
  assert.deepEqual(P.step(memo, { down: true }, 32 + P.REPEAT_FIRST_MS), ['down']);
  assert.deepEqual(P.step(memo, { down: true }, 32 + P.REPEAT_FIRST_MS + P.REPEAT_EVERY_MS), ['down']);
  assert.deepEqual(P.step(memo, { down: false }, 2000), []);
  assert.deepEqual(P.step(memo, { down: true }, 2001), ['down']);
});

const R = (left, top, width = 100, height = 44) => ({ left, top, width, height });

test('nearest picks the control that way, preferring the one in line', () => {
  const from = R(0, 0);
  const rects = [R(0, 60), R(200, 50), R(0, 120), R(0, -60), R(150, 0)];
  assert.equal(P.nearest(from, rects, 'down'), 0);
  assert.equal(P.nearest(from, rects, 'up'), 3);
  assert.equal(P.nearest(from, rects, 'right'), 4);
  assert.equal(P.nearest(from, rects, 'left'), -1);
});

test('nextSection wraps over the nav buttons', () => {
  const btn = (id, cur) => ({ dataset: { section: id }, getAttribute: (n) => (n === 'aria-current' && cur ? 'true' : null) });
  const list = [btn('now'), btn('widgets', true), btn('mode')];
  const root = { querySelectorAll: () => list };
  assert.equal(P.nextSection(root, 1), 'mode');
  assert.equal(P.nextSection(root, -1), 'now');
  list[1] = btn('widgets');
  list[2] = btn('mode', true);
  assert.equal(P.nextSection(root, 1), 'now');
  assert.equal(P.nextSection({ querySelectorAll: () => [] }, 1), '');
});

test('B stops a key row waiting for keys, and only then closes the menu', () => {
  let waiting = true; let closed = 0;
  const view = { recording: () => waiting, cancelRecording: () => { waiting = false; } };
  P.back(view, () => { closed += 1; });
  assert.equal(waiting, false);
  assert.equal(closed, 0);
  P.back(view, () => { closed += 1; });
  assert.equal(closed, 1);
});

test('attach does nothing where the webview has no Gamepad API', () => {
  const detach = P.attach({ navigator: {} }, { root: {} });
  assert.equal(typeof detach, 'function');
  detach();
});

test('attach ignores buttons already held when the menu opens and fires only on new presses', () => {
  let heldPad = pad([1]); // B already active (e.g. flight-sim toggle switch)
  let rafCb = null;
  let backs = 0;
  const noop = () => {};
  const win = {
    navigator: { getGamepads: () => [heldPad] },
    document: { hidden: false, addEventListener: noop, removeEventListener: noop },
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
    cancelAnimationFrame: noop,
    addEventListener: noop,
    removeEventListener: noop,
  };
  const root = {
    classList: { add: noop, remove: noop },
    addEventListener: noop,
    removeEventListener: noop,
    ownerDocument: win.document,
  };
  const detach = P.attach(win, { root, onBack: () => { backs += 1; } });
  // Frame 1: seeds initial state without firing B
  rafCb();
  assert.equal(backs, 0);
  // Frame 2: still held -> still does not fire
  rafCb();
  assert.equal(backs, 0);
  // Frame 3: released, then Frame 4: freshly pressed -> fires once
  heldPad = pad([]);
  rafCb();
  heldPad = pad([1]);
  rafCb();
  assert.equal(backs, 1);
  detach();
});

// A page wired to a pad the test changes between frames; fires counts what reached the menu.
function wired(first) {
  let current = first;
  let rafCb = null;
  const listeners = {};
  const fired = [];
  const noop = () => {};
  const focusable = { focus: () => fired.push('focus'), getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null };
  const win = {
    navigator: { getGamepads: () => (Array.isArray(current) ? current : current ? [current] : []) },
    document: { hidden: false, activeElement: null, addEventListener: noop, removeEventListener: noop },
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
    cancelAnimationFrame: noop,
    addEventListener: (k, fn) => { listeners[k] = fn; },
    removeEventListener: noop,
  };
  const root = {
    classList: { add: noop, remove: noop },
    addEventListener: noop,
    removeEventListener: noop,
    ownerDocument: win.document,
    contains: () => false,
    querySelectorAll: () => [focusable],
  };
  const detach = P.attach(win, { root, onBack: () => fired.push('back') });
  return {
    fired, detach,
    set: (p) => { current = p; },
    frame: () => { const cb = rafCb; rafCb = null; if (cb) cb(); },
    connect: () => listeners.gamepadconnected(),
  };
}

test('a direction already held when the menu opens neither moves nor repeats until let go', (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const pad1 = wired(pad([], [0, -1]));   // a throttle at the end of its travel reads as "up"
  for (let i = 0; i < 40; i++) { now += 100; pad1.frame(); }
  assert.deepEqual(pad1.fired, [], 'four seconds held: nothing');
  pad1.set(pad([], [0, 0])); now += 16; pad1.frame();
  pad1.set(pad([], [0, -1])); now += 16; pad1.frame();
  assert.deepEqual(pad1.fired, ['focus'], 'a new push moves once');
  pad1.detach();
});

test('seed: what is held counts as the old state, and a held direction waits for release', () => {
  const memo = { prev: {}, next: {} };
  P.seed(memo, { b: true, down: true });
  assert.deepEqual(P.step(memo, { b: true, down: true }, 10_000), []);
  assert.deepEqual(P.step(memo, { b: false, down: false }, 10_016), []);
  assert.deepEqual(P.step(memo, { b: true, down: true }, 10_032), ['b', 'down']);
});

test('a second controller plugged in while the menu is open: its held buttons are not presses', () => {
  const idle = { ...pad([]), index: 0 };
  const pad1 = wired([idle]);
  pad1.frame();
  pad1.set([idle, { ...pad([1]), index: 1 }]);    // a flight-sim panel arrives with B always on
  pad1.connect();
  pad1.frame(); pad1.frame();
  assert.deepEqual(pad1.fired, []);
  pad1.set([idle, { ...pad([]), index: 1 }]); pad1.frame();
  pad1.set([idle, { ...pad([1]), index: 1 }]); pad1.frame();
  assert.deepEqual(pad1.fired, ['back']);
  pad1.detach();
});

test('screen-menu-page gates MenuGamepad on settings.layers.menuPad', async () => {
  const fs = await import('node:fs/promises');
  const page = await fs.readFile(new URL('../js/menu/screen-menu-page.js', import.meta.url), 'utf8');
  assert.match(page, /settings\?\.layers\?\.menuPad !== false/);
  assert.match(page, /syncGamepad\(\)/);
});

test('the menu page and the dashboard panel load it', async () => {
  const fs = await import('node:fs/promises');
  const menu = await fs.readFile(new URL('../menu.html', import.meta.url), 'utf8');
  const index = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(menu, /js\/menu\/menu-gamepad\.js/);
  assert.match(index, /js\/menu\/menu-gamepad\.js[\s\S]*js\/menu\/xenon-menu-panel\.js/);
});
