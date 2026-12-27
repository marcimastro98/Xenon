// The pictures of the Discord chat page (windows-tiles/browser-measured-frames.js): each with its own measures,
// in order, never too many on their way, and never a stream that stops.
import { test, mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { makeMeasuredFrames } = require('../windows-tiles/browser-measured-frames.js');

// The module's timers are unref'ed: in Xenon the tile's socket keeps the process up, here this does.
// Without it Node 22 ends the run while a picture is still on its way.
const alive = setInterval(() => {}, 1000);
after(() => clearInterval(alive));

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

function stream({ pageArea = async () => ({ w: 900 }), ...more } = {}) {
  const got = [];
  const tile = { onFrame: (data, meta) => got.push([data, meta.area]), touchedAt: Date.now(), ...more };
  const tiles = new Map([['t', tile]]);
  const deliver = makeMeasuredFrames({ tiles, pageArea });
  const s = { got, tile, tiles, acks: 0, push: (data) => deliver('t', tile, { data, metadata: { x: 1 } }, () => { s.acks += 1; }) };
  return s;
}

test('each picture leaves with its measures, in the order they came', async () => {
  let n = 0;
  const s = stream({ pageArea: async () => { n += 1; const mine = n; await wait(mine === 1 ? 20 : 1); return { n: mine }; } });
  s.push('a'); s.push('b');
  await s.tile.sending;
  assert.deepEqual(s.got, [['a', { n: 1 }], ['b', { n: 2 }]]);
  assert.equal(s.acks, 2);
});

test('a page that does not answer sends its picture all the same', async () => {
  const s = stream({ pageArea: () => new Promise(() => {}) });
  s.push('a');
  await s.tile.sending;
  assert.deepEqual(s.got, [['a', null]]);
  assert.equal(s.acks, 1);
});

test('a failure while sending does not stop the pictures after it', async () => {
  const warn = mock.method(console, 'warn', () => {});
  let first = true;
  const s = stream();
  const kept = s.tile.onFrame;
  s.tile.onFrame = (...a) => { if (first) { first = false; throw new Error('gone'); } kept(...a); };
  s.push('a'); s.push('b');
  await s.tile.sending;
  assert.deepEqual(s.got.map(([data]) => data), ['b']);
  assert.equal(s.acks, 2);
  assert.equal(warn.mock.callCount(), 1);
  warn.mock.restore();
});

test('on a slow network the next picture is asked for only when the last has left', async () => {
  let left = 2_000_000;                 // bytes
  const s = stream({ waiting: () => left });
  s.push('a');
  await wait(60);
  assert.equal(s.got.length, 1);
  assert.equal(s.acks, 0);
  left = 0;
  await s.tile.sending;
  assert.equal(s.acks, 1);
});

test('a page left alone is held to the pace of the other pages, one in hand is not', async () => {
  const took = async (touchedAt) => { const s = stream({ touchedAt }); const from = performance.now(); for (let i = 0; i < 4; i++) { s.push(i); await s.tile.sending; } return performance.now() - from; };
  assert.ok(await took(0) > 130, 'four pictures at 24 a second');
  assert.ok(await took(Date.now()) < 100);
});

test('in hand, the next picture is asked for while one is being measured, and no more than one', async () => {
  const s = stream({ pageArea: async () => { await wait(20); return {}; } });
  s.push('a');
  assert.equal(s.acks, 1, 'at once');
  s.push('b');
  assert.equal(s.acks, 1, 'the second waits');
  await s.tile.sending;
  assert.equal(s.acks, 2, 'each one once');
});

test('a closed tile gets nothing more', async () => {
  const s = stream();
  s.tiles.clear();
  s.push('a');
  await s.tile.sending;
  assert.equal(s.got.length, 0);
});
