// A widget's requestAnimationFrame keeps the pace of an ordinary screen (server/widget-sdk/frame-pace.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { paceFrames } = require('../widget-sdk/frame-pace.js');
const { FRAME_GUARD_SOURCE } = require('../widget-sdk/frame-scripts.js');

// `passes`: how many times a refresh runs the page's callbacks, each with the same time. Chromium does it
// once for every widget on the page.
function screen(hz, passes = 1) {
  const asked = new Map();
  let nextId = 1;
  let refreshes = 0;
  const window = {
    errors: [],
    requestAnimationFrame(callback) {
      if (typeof callback !== 'function') throw new TypeError('not a function');
      asked.set(nextId, callback);
      return nextId++;
    },
    cancelAnimationFrame: (id) => asked.delete(id),
  };
  window.webkitRequestAnimationFrame = window.requestAnimationFrame;
  window.webkitCancelAnimationFrame = window.cancelAnimationFrame;
  paceFrames(window);
  return {
    window,
    asked,
    run(ms) {
      for (const end = refreshes + Math.round((ms * hz) / 1000); refreshes < end;) {
        const now = (++refreshes * 1000) / hz;
        for (let pass = 0; pass < passes; pass++) {
          for (const id of [...asked.keys()]) {
            const callback = asked.get(id);
            if (!callback) continue; // cancelled by one that ran before it
            asked.delete(id);
            try { callback(now); } catch (error) { window.errors.push(error.message); }
          }
        }
      }
    },
  };
}
function loop(window) {
  const times = [];
  const draw = (now) => { times.push(now); window.requestAnimationFrame(draw); };
  window.requestAnimationFrame(draw);
  return times;
}

test('an ordinary screen keeps every one of its frames; a fast one gives between 48 and 95', () => {
  for (const hz of [30, 50, 60, 75, 90]) {
    const { window, run } = screen(hz);
    const times = loop(window);
    run(1000);
    assert.equal(times.length, hz, `${hz} Hz`);
  }
  for (const hz of [100, 120, 144, 165, 180, 240, 360, 500]) {
    const { window, run } = screen(hz);
    const times = loop(window);
    run(1000);
    assert.ok(times.length >= 48 && times.length <= 95, `${times.length} frames at ${hz} Hz`);
    const gaps = new Set(times.slice(1).map((time, i) => (time - times[i]).toFixed(3)));
    assert.equal(gaps.size, 1, `an even pace at ${hz} Hz`);
  }
});

test('a loop runs once a refresh, however many widgets are on the page', () => {
  for (const [hz, frames] of [[60, 60], [144, 72], [240, 80]]) {
    const { window, run } = screen(hz, 5);
    const times = loop(window);
    run(1000);
    assert.equal(times.length, frames, `${hz} Hz`);
    assert.equal(new Set(times).size, frames);
  }
});

test('every loop of the page gets the same frame, and a cancelled one gets none', () => {
  const { window, run } = screen(240);
  const first = loop(window);
  const second = loop(window);
  const id = window.requestAnimationFrame(() => assert.fail('cancelled'));
  window.cancelAnimationFrame(id);
  run(200);
  assert.deepEqual(first, second);
  const calm = screen(60);
  calm.window.cancelAnimationFrame(calm.window.requestAnimationFrame(() => {}));
  assert.equal(calm.asked.size, 0, 'nothing left to wake the page for');
  calm.window.cancelAnimationFrame(String(calm.window.requestAnimationFrame(() => {})));
  assert.equal(calm.asked.size, 0, 'an id kept as text, as in a data attribute, cancels too');
  calm.window.webkitCancelAnimationFrame(calm.window.webkitRequestAnimationFrame(() => {}));
  assert.equal(calm.asked.size, 0, 'the old names are the same two functions');
  const late = screen(240);
  late.window.requestAnimationFrame(() => {});
  late.run(5);
  const held = late.window.requestAnimationFrame(() => assert.fail('cancelled'));
  late.run(5);
  late.window.cancelAnimationFrame(held);
  late.run(100);
});

test('a callback cancelled by the one before it does not run, and one that throws does not stop the rest', () => {
  const { window, run } = screen(60);
  const ran = [];
  let late = 0;
  window.requestAnimationFrame(() => { ran.push('a'); window.cancelAnimationFrame(late); });
  late = window.requestAnimationFrame(() => ran.push('late'));
  window.requestAnimationFrame(() => { throw new Error('boom'); });
  window.requestAnimationFrame(() => ran.push('b'));
  run(20);
  assert.deepEqual(ran, ['a', 'b']);
  assert.deepEqual(window.errors, ['boom'], 'the widget\'s error is still reported');
  assert.throws(() => window.requestAnimationFrame(null), TypeError);
});

test('a promise settled in one callback is served before the next callback, as the browser does', async () => {
  const order = [];
  const asked = [];
  const window = { requestAnimationFrame: (callback) => asked.push(callback), cancelAnimationFrame() {} };
  paceFrames(window);
  window.requestAnimationFrame(() => { order.push('a'); Promise.resolve().then(() => order.push('promise of a')); });
  window.requestAnimationFrame(() => order.push('b'));
  for (const callback of asked.splice(0)) { callback(16); await null; }
  assert.deepEqual(order, ['a', 'promise of a', 'b']);
});

test('it is in the first script of every widget page, and stays out of a page without frames', () => {
  assert.ok(FRAME_GUARD_SOURCE.includes(String(paceFrames)));
  assert.ok(!FRAME_GUARD_SOURCE.includes('</script'));
  assert.doesNotThrow(() => new Function(FRAME_GUARD_SOURCE));
  assert.doesNotThrow(() => paceFrames({}));
});
