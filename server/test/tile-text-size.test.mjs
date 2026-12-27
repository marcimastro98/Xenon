// A widget's own text and key size: what is kept, the steps, and what the clock's cut-out needs from it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { normalizeTileStyle } = require('../js/dashboard-instances.js');

const window = {};
vm.runInNewContext(read('js/tile-arrange/text-size.js'), { window });
const { stepFrom, paint, scaleAt } = window.TileTextSize;

test('a size is kept on its own, and the normal one leaves no trace', () => {
  assert.deepEqual(normalizeTileStyle({ mode: 'inherit', scale: 1.5 }), { mode: 'inherit', scale: 1.5 });
  assert.equal(normalizeTileStyle({ mode: 'inherit', scale: 1 }), null);
  assert.deepEqual(normalizeTileStyle({ mode: 'inherit', radius: 1, scale: 1 }), { mode: 'inherit', radius: 1 });
});

test('a size out of range, or no number at all, is dropped', () => {
  for (const scale of [0.5, 0, -1, 4, 'big', null, Infinity]) assert.equal(normalizeTileStyle({ mode: 'inherit', scale }), null, String(scale));
});

test('the steps go up and down and stop at both ends, from any size', () => {
  assert.equal(stepFrom(1, 1), 1.1);
  assert.equal(stepFrom(1, -1), 0.9);
  assert.equal(stepFrom(1.3, 1), 1.5);
  assert.equal(stepFrom(1.3, -1), 1.25);
  assert.equal(stepFrom(2, 1), 2);
  assert.equal(stepFrom(0.8, -1), 0.8);
  let size = 0.8;
  for (let i = 0; i < 10; i += 1) {
    size = stepFrom(size, 1);
    assert.deepEqual(normalizeTileStyle({ mode: 'inherit', scale: size })?.scale ?? 1, size, 'every step can be saved');
  }
});

test('the tile carries the size, and a node inside can read it', () => {
  const vars = new Map();
  const el = {
    on: false,
    toggleAttribute(_name, on) { this.on = on; },
    style: { setProperty: (k, v) => vars.set(k, v), removeProperty: (k) => vars.delete(k), getPropertyValue: (k) => vars.get(k) || '' },
  };
  let full = null;
  el.querySelector = () => full;
  const inside = { closest: () => (el.on ? el : null) };
  assert.equal(paint(el, { scale: 1.5 }), true);
  assert.equal(scaleAt(inside), 1.5);
  full = {};
  assert.equal(scaleAt(inside), 1, 'a widget that fills the screen is out of its tile');
  full = null;
  assert.equal(paint(el, null), false);
  assert.equal(scaleAt(inside), 1);
  assert.equal(scaleAt(null), 1);
});

test('the cut-out around the clock is given to an enlarged panel in its own px', () => {
  const notch = require('../js/alerts/island-notch.js');
  const at = { width: 600, height: 700, margin: 8, radius: 16, pill: { left: 200, right: 400, bottom: 50, height: 40 } };
  const plain = notch.geometry(at);
  assert.equal(notch.panelClipPath(plain), notch.surfaceClipPath(plain));
  const large = notch.geometry({ ...at, scale: 2 });
  assert.equal(notch.clipPath(large), notch.clipPath(plain), 'the tile itself is cut as before');
  const depth = (path) => Number(/ V ([\d.-]+) A/.exec(path.split(' A ')[1] + ' A')?.[1]);
  assert.ok(Math.abs(depth(notch.panelClipPath(large)) * 2 - depth(notch.surfaceClipPath(plain))) <= 1);
});

test('the browser and second screen tiles keep their own zoom, and a full-screen widget leaves the size', () => {
  assert.match(read('js/tile-arrange/text-size.js'), /OWN_ZOOM = new Set\(\['browser', 'secondscreen'\]\)/);
  assert.match(read('components/DashboardGrid/DashboardGridTextSize.css'), /:has\(\.tww-tile-expanded, \.yt-tile-expanded, \.cw-expanded, \.lyw-staged\)[^{]*\{\s*scale: none;/);
});
