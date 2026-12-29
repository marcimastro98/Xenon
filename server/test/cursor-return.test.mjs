// The mouse goes back to its screen after a touch, on the dashboard and inside a widget's frame:
// server/widget-sdk/frame-touch.js (the frame) and server/js/native-bridge/cursor-return.js (the dashboard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { reportTouches } = require('../widget-sdk/frame-touch.js');
const { FRAME_GUARD_SOURCE } = require('../widget-sdk/frame-scripts.js');
const HOST = ['home-handle.js', 'cursor-return.js'].map((f) => readFileSync(new URL(`../js/native-bridge/${f}`, import.meta.url), 'utf8')).join('\n');

function listeners() {
  const on = {};
  return {
    add: (name, fn) => { (on[name] ??= []).push(fn); },
    fire: (name, e) => { for (const fn of on[name] || []) fn(e); },
    count: () => Object.keys(on).length,
  };
}

function widget() {
  const page = listeners();
  const said = [];
  reportTouches({ parent: { postMessage: (m) => said.push(m) }, addEventListener: page.add });
  const pointer = (name, pointerId = 1, more = {}) => page.fire(name, { isTrusted: true, pointerType: 'touch', pointerId, ...more });
  return { said, pointer };
}

function dashboard({ isNative = true } = {}) {
  const page = listeners();
  const win = listeners();
  const signals = [];
  const timers = new Map();
  let nextTimer = 1;
  const frame = (src, rects = 1) => ({ src, contentWindow: {}, getClientRects: () => ({ length: rects }) });
  const frames = {
    tile: frame('http://127.0.0.1:3030/sdk/wk/abc/clock/index.html'),
    hidden: frame('http://127.0.0.1:3030/sdk/widget/clock/index.html', 0),
    other: frame('https://example.com/embed'),
  };
  const window = {
    XenonNative: { isNative }, addEventListener: win.add,
    location: { get href() { return 'http://127.0.0.1:3030/'; }, set href(v) { signals.push(v); } },
  };
  vm.runInNewContext(HOST, {
    window, URL,
    document: { addEventListener: page.add, querySelectorAll: () => Object.values(frames) },
    setTimeout: (fn) => { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout: (id) => timers.delete(id),
  });
  return {
    signals, frames,
    listening: () => page.count() + win.count(),
    settle: () => { const due = [...timers.values()]; timers.clear(); for (const fn of due) fn(); },
    pointer: (name, pointerType = 'touch') => page.fire(name, { pointerType }),
    say: (source, down) => win.fire('message', { source, data: { xenonSdk: 1, type: 'touch', down } }),
  };
}

const BACK = ['xenon-cursor:restore'];

test('a widget says a touch began and ended, and nothing about it', () => {
  const w = widget();
  w.pointer('pointerdown', 1, { clientX: 40 });
  w.pointer('pointerup');
  assert.deepEqual(w.said, [{ xenonSdk: 1, type: 'touch', down: true }, { xenonSdk: 1, type: 'touch', down: false }]);
});

test('a widget with two fingers on it says the end once, when the last one lifts', () => {
  const w = widget();
  w.pointer('pointerdown', 1);
  w.pointer('pointerdown', 2);
  w.pointer('pointerup', 1);
  assert.ok(!w.said.some((m) => !m.down));
  w.pointer('pointercancel', 2);
  assert.equal(w.said.filter((m) => !m.down).length, 1, 'a scroll ends with a cancel');
});

test('the mouse and made-up events say nothing, a pen counts as a finger', () => {
  const w = widget();
  for (const more of [{ pointerType: 'mouse' }, { isTrusted: false }]) {
    w.pointer('pointerdown', 1, more);
    w.pointer('pointerup', 1, more);
  }
  assert.deepEqual(w.said, []);
  w.pointer('pointerdown', 1, { pointerType: 'pen' });
  assert.equal(w.said.length, 1);
});

test('it is in the first script of every widget page, and stays quiet in a page opened on its own', () => {
  assert.ok(FRAME_GUARD_SOURCE.includes(String(reportTouches)));
  const alone = { addEventListener() { assert.fail('nobody to tell'); } };
  alone.parent = alone;
  assert.doesNotThrow(() => reportTouches(alone));
});

test('a touch on the dashboard sends the mouse back, a mouse click does not', () => {
  const d = dashboard();
  d.pointer('pointerdown', 'mouse');
  d.pointer('pointerup', 'mouse');
  d.settle();
  assert.deepEqual(d.signals, []);
  d.pointer('pointerdown');
  d.pointer('pointerup');
  d.settle();
  assert.deepEqual(d.signals, BACK);
});

test('a touch inside a widget sends the mouse back, once it settles', () => {
  const d = dashboard();
  const tile = d.frames.tile.contentWindow;
  d.say(tile, true);
  d.say(tile, false);
  d.say(tile, true);
  d.settle();
  assert.deepEqual(d.signals, [], 'touched again at once: wait for that one');
  d.say(tile, false);
  d.settle();
  assert.deepEqual(d.signals, BACK);
});

test('a finger still on the dashboard keeps the mouse until it lifts', () => {
  const d = dashboard();
  const tile = d.frames.tile.contentWindow;
  d.pointer('pointerdown');
  d.say(tile, true);
  d.say(tile, false);
  d.settle();
  assert.deepEqual(d.signals, []);
  d.pointer('pointerup');
  d.settle();
  assert.deepEqual(d.signals, BACK);
});

test('a widget gone under the finger does not stop the next return', () => {
  const d = dashboard();
  d.say(d.frames.tile.contentWindow, true);
  d.pointer('pointerdown');
  d.pointer('pointerup');
  d.settle();
  assert.deepEqual(d.signals, BACK);
});

test('only a widget on screen is believed, and only after its touch began', () => {
  const d = dashboard();
  d.say(d.frames.tile.contentWindow, false);
  for (const source of [d.frames.hidden.contentWindow, d.frames.other.contentWindow, {}, null]) {
    d.say(source, true);
    d.say(source, false);
  }
  d.settle();
  assert.deepEqual(d.signals, []);
});

test('outside the app nothing listens', () => {
  assert.equal(dashboard({ isNative: false }).listening(), 0);
});
