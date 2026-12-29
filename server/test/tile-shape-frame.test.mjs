// A frame on a tile that is not a rectangle is drawn along its outline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { RECIPES, stretch, drawable, alongCount } = require('../js/look/tile-shape-frame.js');
const { TILE_DECOR_FRAMES } = require('../js/look/tile-decor-presets.js');
const { TILE_SHAPES } = require('../js/look/tile-shape-presets.js');

test('every frame of ours has a way to be drawn on a shape', () => {
  assert.deepEqual(Object.keys(RECIPES).sort(), TILE_DECOR_FRAMES.map((f) => f.id).sort());
});

test('an outline is stretched over its box, whatever its commands', () => {
  const box = { x: 10, y: 20, w: 200, h: 100 };
  assert.equal(stretch('M0 0L1 1Z', box), 'M10 20L210 120Z');
  assert.equal(stretch('M0.5,0 C1,0 1,1 .5 1', box), 'M110 20C210 20 210 120 110 120');
  assert.equal(stretch('M0 0H1V1', box), 'M10 20H210V120');
  assert.equal(stretch('M0 0l.5.5', box), 'M10 20l100 50', 'relative steps grow but do not move');
  assert.equal(stretch('M0 .5A.5 .5 0 0 1 1 .5', box), 'M10 70A100 50 0 0 1 210 70', 'an arc keeps its flags');
});

test('no shape has a command the stretch would get wrong', () => {
  const box = { x: 0, y: 0, w: 300, h: 200 };
  for (const shape of TILE_SHAPES) {
    const d = shape.path || shape.d;
    assert.ok(d, shape.id);
    const out = stretch(d, box);
    assert.doesNotMatch(out, /NaN|undefined/, shape.id);
    assert.equal((out.match(/[a-z]/gi) || []).length, (d.replace(/e[-+]?\d/gi, '').match(/[a-z]/gi) || []).length, shape.id);
    const ends = out.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.ok(Math.max(...ends) <= 301 && Math.min(...ends) >= -1, shape.id);
  }
});

test('an outline of a shared page that is miles long gets no frame, so it cannot hang the dashboard', () => {
  const box = { w: 600, h: 300 };
  assert.equal(drawable(1800, box), 1800);
  for (const total of [1e9, Infinity, NaN]) assert.equal(drawable(total, box), 0);
  assert.equal(alongCount(1800, 20), 90);
  assert.ok(alongCount(20000, 0.5) <= 400);
});
