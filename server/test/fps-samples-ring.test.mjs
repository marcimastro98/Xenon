// The live FPS reading is the median of the last MAX_SAMPLES frame times of a process. Once that
// many are kept, each new frame overwrites the oldest in place instead of shifting the whole
// array. When the game session starts, the samples are emptied (handleGameRow) and filled again:
// the overwriting must then start over from the oldest slot, or the first frames after the refill
// would land on recent ones and leave stale frames from before the reset in the median.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { push, MAX_SAMPLES } = require('../performance/fps-entries.js');

const fill = (arr, from, n) => { for (let i = 0; i < n; i++) push(arr, from + i); };

test('the samples grow to MAX_SAMPLES and stop there', () => {
  const arr = [];
  fill(arr, 0, MAX_SAMPLES + 50);
  assert.equal(arr.length, MAX_SAMPLES);
});

test('once full, each new sample replaces the oldest one', () => {
  const arr = [];
  fill(arr, 0, MAX_SAMPLES);
  fill(arr, 1000, 3);
  assert.deepEqual(arr.slice(0, 4), [1000, 1001, 1002, 3]);
  assert.equal(Math.min(...arr), 3, 'samples 0 to 2 are the ones gone');
});

test('after a reset and a refill, the oldest of the NEW samples goes first', () => {
  const arr = [];
  fill(arr, 0, MAX_SAMPLES + 7);   // the next write was at slot 7
  arr.length = 0;                  // what handleGameRow does
  fill(arr, 5000, MAX_SAMPLES);
  push(arr, 9999);
  assert.equal(arr[0], 9999, 'slot 0 held the oldest refilled sample');
  assert.equal(arr[7], 5007, 'slot 7 is a recent sample and stays');
});

test('every array keeps its own place', () => {
  const a = [];
  const b = [];
  fill(a, 0, MAX_SAMPLES + 2);
  fill(b, 0, MAX_SAMPLES);
  push(b, -1);
  assert.equal(b[0], -1);
  assert.equal(a[2], 2, 'a is untouched by b');
});
