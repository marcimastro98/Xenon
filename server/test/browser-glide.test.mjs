// A turn of the wheel over the Discord chat (js/browser-tile/glide.js) slides instead of jumping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/browser-tile/glide.js', import.meta.url), 'utf8');

function wheel({ still = false } = {}) {
  const frames = [];
  let now = 1000;
  const window = { matchMedia: () => ({ matches: still }) };
  vm.runInNewContext(CODE, { window, Math, performance: { now: () => now }, requestAnimationFrame: (fn) => frames.push(fn) });
  const glide = window.BrowserTileGlide();
  const sent = [];
  return {
    sent,
    turn: (deltaY, deltaMode = 0) => glide({ deltaX: 0, deltaY, deltaMode }, (x, y) => sent.push(y)),
    run(most = 200) { let n = 0; while (frames.length && n < most) { now += 1000 / 60; frames.shift()(now); n += 1; } return n; },
    sum: () => sent.reduce((a, b) => a + b, 0),
  };
}

test('one click of the wheel becomes many small steps that add up to it', () => {
  const w = wheel();
  w.turn(120);
  const frames = w.run();
  assert.ok(Math.abs(w.sum() - 120) < 1e-6);
  assert.ok(Math.max(...w.sent) < 40, `largest step ${Math.max(...w.sent)}`);
  assert.ok(frames > 8 && frames < 30, `${frames} frames`);
});

test('a trackpad, already smooth, goes straight through', () => {
  const w = wheel();
  w.turn(6);
  assert.deepEqual(w.sent, [6]);
  assert.equal(w.run(), 0);
});

test('clicks one after the other add up, and the other way starts at once', () => {
  const w = wheel();
  w.turn(120); w.run(3); w.turn(120); w.run();
  assert.ok(Math.abs(w.sum() - 240) < 1e-6);
  const back = wheel();
  back.turn(120); back.run(2); back.turn(-120); back.sent.length = 0; back.run();
  assert.ok(back.sent.every((y) => y < 0));
});

test('less motion asked for: the whole turn at once', () => {
  const w = wheel({ still: true });
  w.turn(120);
  assert.deepEqual(w.sent, [120]);
});

test('a browser that counts in lines moves as far as the others', () => {
  const w = wheel();
  w.turn(3, 1); w.run();
  assert.ok(Math.abs(w.sum() - 120) < 1e-6);
});
