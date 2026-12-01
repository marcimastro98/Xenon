// tools/widget-look/media-keys.mjs: reads its flags, measures how far the play key strays from
// where it sits with nothing playing, and covers the sizes where it moved before (GitHub #154).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { LOOKS, QUICK, RUNS, keyMoves, line, parseArgs } from '../../tools/widget-look/media-keys.mjs';

test('every look by default, a few of them, the quick sizes and an output folder', () => {
  assert.deepEqual(parseArgs([]).looks, LOOKS);
  const o = parseArgs(['--looks', 'glass,liquid', '--quick', '--out', 'x']);
  assert.deepEqual(o.looks, ['glass', 'liquid']);
  assert.equal(o.quick, true);
  assert.equal(o.out, path.resolve('x'));
  assert.throws(() => parseArgs(['--looks', 'neon']), /--looks/);
  assert.throws(() => parseArgs(['--looks', '']), /--looks/);
  assert.throws(() => parseArgs(['--fast']), /usage/);
});

test('a key that stays put reads 0 on both axes', () => {
  const moved = keyMoves({ look: 'glass', tile: '300x200', empty: '100,50 i', one: '100,50 i', two: '100,50 v' });
  assert.deepEqual({ dx: moved.dx, dy: moved.dy }, { dx: 0, dy: 0 });
  assert.equal(moved.moves, 'empty:0/0 one:0/0 two:0/0');
});

test('a key that drops or slides is measured from where it sits with nothing playing', () => {
  const moved = keyMoves({ look: 'glass', tile: '300x200', empty: '100,50 h', one: '49,50 h', two: '49,58 v' });
  assert.equal(moved.dx, 51);
  assert.equal(moved.dy, 8);
  assert.equal(moved.moves, 'empty:0/0 one:-51/0 two:-51/8');
  assert.match(line('glass', { cells: [8, 2], viewport: { width: 2560 } }, { tile: '828x285' }, moved), /^glass +8x2@2560 +828x285 +dy=8 +dx=51 /);
});

test('no reading is not a pass', () => {
  assert.equal(keyMoves(undefined), null);
  assert.equal(keyMoves({ look: 'glass', tile: '1x1' }), null);
  assert.equal(keyMoves({ empty: 'NaN,4 h' }), null);
  assert.match(line('liquid', { cells: [5, 3], viewport: { width: 1920 } }, undefined, null), /NO READING/);
});

test('the sizes include a monitor, the Edge strip and a phone; the quick ones are among them', () => {
  const widths = new Set(RUNS.map((r) => r.viewport.width));
  for (const w of [1920, 2560, 390]) assert.ok(widths.has(w), String(w));
  const key = (r) => `${r.cells.join('x')}@${r.viewport.width}`;
  const all = new Set(RUNS.map(key));
  for (const r of QUICK) assert.ok(all.has(key(r)), key(r));
  assert.ok(all.has('8x2@2560'), 'the strip where the lyrics key moved the keys sideways');
});

test('the probe walks every state through the tile\'s own code', () => {
  const probe = readFileSync(new URL('../../tools/widget-look/media-keys-probe.js', import.meta.url), 'utf8');
  for (const state of ['empty', 'one', 'one+vol', 'two', 'two+vol', 'live+vol']) assert.ok(probe.includes(`['${state}'`), state);
  assert.match(probe, /window\.applyMedia = \(\) => \{\}; window\.refreshMediaEmpty = \(\) => \{\};/, 'the demo feed is stopped');
});
