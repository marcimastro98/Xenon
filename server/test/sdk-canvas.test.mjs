// A widget drawn at fixed sizes (`canvas`): the manifest keeps only whole, bounded sizes, and the host
// picks the size whose shape is nearest the tile's, then scales it to fit inside the tile, centered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeCanvas } = require('../widget-sdk/manifest-parts.js');
const { normalizeManifest } = require('../widget-sdk/manifest-normalize.js');

test('canvas: whole pixel sizes within bounds, duplicates dropped, anything else drops the key', () => {
  assert.deepEqual(normalizeCanvas([{ width: 840, height: 344 }, { width: 840, height: 344 }, { width: '480', height: 480 }]),
    [{ width: 840, height: 344 }, { width: 480, height: 480 }]);
  assert.equal(normalizeCanvas([{ width: 840.5, height: 344 }]), null);
  assert.equal(normalizeCanvas([{ width: 10, height: 344 }]), null);
  assert.equal(normalizeCanvas([{ width: 9000, height: 344 }]), null);
  assert.equal(normalizeCanvas([]), null);
  assert.equal(normalizeCanvas('840x344'), null);
  assert.equal(normalizeCanvas(Array.from({ length: 20 }, (_, i) => ({ width: 100 + i, height: 100 }))).length, 16, "an iCUE widget made for every Corsair screen has 14");
});

test('canvas reaches the normalized manifest of a tile widget, never of an ambient scene', () => {
  const base = { api: 1, id: 'fixed-one', name: 'Fixed', version: '1.0.0', entry: 'index.html' };
  const tile = normalizeManifest({ ...base, canvas: [{ width: 840, height: 344 }] }, 'fixed-one');
  assert.deepEqual(tile.ok && tile.manifest.canvas, [{ width: 840, height: 344 }]);
  const scene = normalizeManifest({ ...base, surface: 'ambient', canvas: [{ width: 840, height: 344 }] }, 'fixed-one');
  assert.equal(scene.ok && scene.manifest.canvas, null);
});

function loadFit() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(new URL('../js/custom-widget/canvas-fit.js', import.meta.url), 'utf8'), sandbox);
  return sandbox.window.CustomWidgetCanvasFit;
}

test('the host draws at the slot nearest the tile shape and scales it inside the tile, centered', () => {
  const fit = loadFit();
  const slots = [{ width: 840, height: 344 }, { width: 840, height: 696 }, { width: 1688, height: 696 }, { width: 696, height: 840 }];
  assert.deepEqual(fit.nearest(slots, 500, 320), { width: 840, height: 696 });
  assert.deepEqual(fit.nearest(slots, 820, 340), { width: 840, height: 344 });
  assert.deepEqual(fit.nearest(slots, 1700, 700), { width: 1688, height: 696 }, 'same shape: the size nearest the tile');
  assert.deepEqual(fit.nearest(slots, 300, 600), { width: 696, height: 840 });
  const style = {};
  const classes = new Set();
  const box = { clientWidth: 500, clientHeight: 320, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  const frame = { style, isConnected: true, classList: { add: (c) => classes.add(c) } };
  const observed = [];
  globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(el) { observed.push(el); } disconnect() {} };
  vm.runInNewContext(fs.readFileSync(new URL('../js/custom-widget/canvas-fit.js', import.meta.url), 'utf8'),
    { window: globalThis.__fitWin = {}, ResizeObserver: globalThis.ResizeObserver });
  globalThis.__fitWin.CustomWidgetCanvasFit.attach(box, frame, slots);
  assert.equal(style.width, '840px');
  assert.equal(style.height, '696px');
  const scale = 320 / 696;
  assert.equal(style.transform, `translate(${(500 - 840 * scale) / 2}px, 0px) scale(${scale})`);
  assert.ok(classes.has('cw-canvas') && classes.has('cw-frame--canvas'));
  assert.deepEqual(observed, [box]);
  const plain = { clientWidth: 1, clientHeight: 1, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  globalThis.__fitWin.CustomWidgetCanvasFit.attach(plain, frame, null);
  assert.equal(classes.has('cw-canvas'), false, 'a body that held a canvas widget gives the class back');
  delete globalThis.ResizeObserver;
  delete globalThis.__fitWin;
});

test('with the Fill switch on the page takes the whole tile, never less room than the slot, and a change applies at once', () => {
  const win = {};
  vm.runInNewContext(fs.readFileSync(new URL('../js/custom-widget/canvas-fit.js', import.meta.url), 'utf8'),
    { window: win, ResizeObserver: class { observe() {} disconnect() {} } });
  const fit = win.CustomWidgetCanvasFit;
  const slots = [{ width: 840, height: 344 }, { width: 840, height: 696 }];
  const classList = { toggle() {}, add() {} };
  const box = { clientWidth: 500, clientHeight: 320, classList };
  const frame = { style: {}, isConnected: true, classList };
  const scale = 320 / 696;
  fit.attach(box, frame, slots, { 'xenon-fill': true });
  assert.equal(parseFloat(frame.style.width) * scale, 500);
  assert.equal(parseFloat(frame.style.height), 696);
  assert.ok(parseFloat(frame.style.width) >= 840);
  assert.equal(frame.style.transform, `translate(0px, 0px) scale(${scale})`);
  fit.optionsChanged(frame, { 'xenon-fill': false });
  assert.equal(frame.style.width, '840px');
  fit.optionsChanged(frame, { 'xenon-fill': true });
  assert.equal(parseFloat(frame.style.width) * scale, 500);
  fit.optionsChanged({}, { 'xenon-fill': true });   // a frame that is not drawn at fixed sizes
});
