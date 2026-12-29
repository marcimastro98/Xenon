// A round tile as a knob: how a finger turns it, and what the style keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { angleOf, turned, pressed, dialOf, across } = require('../js/comb/dial-model.js');
const { read } = require('../js/comb/comb-read.js');
const { normalizeTileShape } = require('../js/dashboard-instances.js');
const Ask = require('../js/look/tile-ask.js');
const Work = require('../js/look/tile-style-work.js');

test('the angle starts at the top and goes clockwise', () => {
  assert.deepEqual([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => Math.round(angleOf(x, y))), [0, 90, 180, 270]);
});

test('a quarter turn is a quarter of the way, both ways, also across the top', () => {
  assert.equal(turned(40, 0, 90), 65);
  assert.equal(turned(40, 90, 0), 15);
  assert.equal(Math.round(turned(50, 350, 10)), 56);
  assert.equal(Math.round(turned(50, 10, 350)), 44);
});

test('it stops at the ends instead of going round to the other one', () => {
  assert.equal(turned(98, 350, 40), 100);
  assert.equal(turned(3, 20, 320), 0);
});

test('keys move it, others are left alone', () => {
  assert.deepEqual(['ArrowUp', 'ArrowLeft', 'PageUp', 'Home', 'End'].map((key) => pressed(50, key)), [52, 48, 60, 0, 100]);
  assert.equal(pressed(50, 'Tab'), null);
  assert.equal(pressed(50, 'toString'), null);
});

test('only a circle is a dial, and a circle saved before stays the widget it was', () => {
  assert.equal(normalizeTileShape({ preset: 'circle', face: true }).face, true);
  assert.equal('face' in normalizeTileShape({ preset: 'circle' }), false);
  assert.equal('face' in normalizeTileShape({ preset: 'hexagon', face: true }), false);
});

test('the style window and Bit keep it', () => {
  const work = Work.workingCopy({ shape: { preset: 'circle', face: true } });
  assert.equal(work.shape.face, true);
  assert.equal(Ask.apply(Work.workingCopy({}), { shape: 'circle' }).shape.face, true);
  assert.equal(Ask.apply(Work.workingCopy({ shape: { preset: 'circle', face: true } }), { shape: 'ticket' }).shape.face, false);
});

test('lights: how bright, off when they are off, nothing made up before they are read', () => {
  const say = { word: (key) => key };
  const at = (lights) => read('lights', { last: { lights }, now: 0, position: 0 }, say);
  assert.deepEqual(at({ enabled: true, brightness: 0.6 }), { big: '60%', small: '', level: 0.6 });
  assert.equal(at({ enabled: false, brightness: 0.6 }).small, 'comb_lights_off');
  assert.equal(at(undefined).small, '');
  assert.equal(at({ available: false }).small, 'comb_no_reading', 'asked, and there are none');
});

test('each shape makes something of the widgets it suits, and leaves the others as they are', () => {
  assert.deepEqual(dialOf('triangles', 'system').faces.slice(0, 2), ['download', 'upload'], 'down first: that is how the first one points');
  assert.equal(dialOf('diamond', 'media').pieces, 'diamonds');
  for (const [preset, widget] of [['circle', 'tasks'], ['triangles', 'media'], ['hexagon', 'media'], ['', 'media'], ['circle', 'toString']]) assert.equal(dialOf(preset, widget), null);
});

test('as many triangles as fit, two at least', () => {
  assert.equal(across(5, 300, 300), 2);
  assert.equal(across(5, 900, 300), 4);
  assert.equal(across(5, 2500, 300), 5);
});

test('triangles are saved as they are drawn, with no outline of their own', () => {
  assert.deepEqual(normalizeTileShape({ preset: 'triangles', inset: 9, fit: 'fit' }), { preset: 'triangles', face: true });
  assert.deepEqual(normalizeTileShape({ preset: 'diamond', face: true }), { preset: 'diamond', face: true });
  assert.deepEqual(normalizeTileShape({ preset: 'hexagon', face: true }), { preset: 'hexagon' });
});

test('the network: a wait until two readings give a speed, then the number and its unit', () => {
  const speed = (bytes) => ({ value: String(bytes), unit: 'Mbps' });
  const at = (network) => read('download', { last: { network } }, { speed });
  assert.equal(at(null).big, '--');
  assert.deepEqual([at({ downloadBps: null }).big, at({ downloadBps: null }).level], ['--', null]);
  const now = at({ downloadBps: 1e5 });
  assert.deepEqual([now.big, now.small], ['100000', 'Mbps']);
  const lit = (bytes) => Number(at({ downloadBps: bytes }).level.toFixed(2));
  assert.deepEqual([0, 5e3, 1e5, 1e7, 1.25e8].map(lit), [0, 0, 0.25, 0.75, 1], 'dark at rest, all the way round at a gigabit');
});
