// Everything Bit can ask of a tile (style_tile) has to land in the style the way the
// window would write it, and survive what is kept of it when it is saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';
const require = createRequire(import.meta.url);

const DI = require('../js/dashboard-instances.js');
globalThis.window = { ...globalThis.window, DashboardInstances: DI };
const TileAsk = require('../js/look/tile-ask.js');
const { workingCopy, buildStyle } = require('../js/look/tile-style-work.js');
const { TILE_DECOR_LOOKS } = require('../js/look/tile-decor-presets.js');

// The saved style after a request over `before`.
const saved = (ask, before = { mode: 'inherit' }, options) => {
  assert.equal(TileAsk.requestMiss(ask), null, `refused: ${JSON.stringify(TileAsk.requestMiss(ask))}`);
  return DI.normalizeTileStyle(buildStyle(TileAsk.apply(workingCopy(before), ask, options))) || {};
};

test('colours, gradient and numbers', () => {
  const s = saved({ tint: '#101828', text: '#f8fafc', accent: '#22d3ee', gradient_from: '#101828', gradient_to: '#020617', gradient_angle: 90, corners: 0, border: 2, shadow: 9 });
  assert.equal(s.panel, '#101828');
  assert.equal(s.text, '#f8fafc');
  assert.equal(s.accent, '#22d3ee');
  assert.deepEqual([s.radius, s.borderStrength, s.shadowStrength], [0, 2, 2], 'a number past the end stops at the end');
  assert.match(JSON.stringify(s.decor.bg), /#020617/);
});

test('every frame, pattern, edge bar, shape and button style it names is kept', () => {
  for (const frame of TileAsk.CHOICES.frame) assert.equal(saved({ frame }).decor.frame.preset, frame);
  for (const pattern of TileAsk.CHOICES.pattern) assert.equal(saved({ pattern }).decor.pattern.kind, pattern);
  for (const side of TileAsk.CHOICES.edge_bar) assert.equal(saved({ edge_bar: side }).decor.bar.side, side);
  for (const shape of TileAsk.CHOICES.shape) assert.equal(saved({ shape }).shape.preset, shape);
  for (const buttons of TileAsk.CHOICES.buttons) assert.equal(saved({ buttons }).controls.variant, buttons);
});

test('every ready look puts something on the tile', () => {
  assert.equal(TileAsk.CHOICES.look.length, TILE_DECOR_LOOKS.length);
  for (const look of TileAsk.CHOICES.look) assert.ok(saved({ look }).decor, look);
});

test('a frame takes both its colours and its width', () => {
  const { frame } = saved({ frame: 'double', frame_color: '#22d3ee', frame_color2: '#f472b6', frame_width: 24 }).decor;
  assert.deepEqual([frame.tint, frame.tint2, frame.width], ['#22d3ee', '#f472b6', 24]);
});

test('every sticker lands in every place, whole inside the sides', () => {
  for (const sticker of TileAsk.STICKERS) assert.equal(saved({ stickers: [{ sticker }] }).decor.overlays[0].preset, sticker);
  for (const place of Object.keys(TileAsk.PLACES)) {
    const [s] = saved({ stickers: [{ sticker: 'star', place, size: 30 }] }).decor.overlays;
    assert.ok(s.x - 15 >= 5 && s.x + 15 <= 95, `${place}: ${s.x}`);
  }
});

test('a sticker away from the bottom goes behind the buttons a widget keeps there', () => {
  const [top, low] = saved({ stickers: [{ sticker: 'star', place: 'top-right' }, { sticker: 'star', place: 'bottom-left' }] }).decor.overlays;
  assert.equal(top.layer, 'behind');
  assert.notEqual(low.layer, 'behind');
});

test('a sticker comes in from the corner on a shape, which has none', () => {
  const at = (ask) => saved({ ...ask, stickers: [{ sticker: 'star', place: 'bottom-right' }] }).decor.overlays[0];
  assert.ok(at({ shape: 'hexagon' }).x < at({}).x);
  assert.ok(at({ shape: 'diamond' }).y < at({}).y);
});

test('a glow colour alone is enough to make it glow', () => {
  const { glow } = saved({ glow_color: '#ff33aa' }).decor;
  assert.equal(glow.color, '#ff33aa');
  assert.ok(glow.inner > 0 && glow.outer > 0);
});

test('what it does not name stays as it was', () => {
  const before = saved({ tint: '#101828', frame: 'gold', stickers: [{ sticker: 'crown' }] });
  const after = saved({ glow_color: '#ff33aa' }, before);
  assert.equal(after.panel, '#101828');
  assert.equal(after.decor.frame.preset, 'gold');
  assert.equal(after.decor.overlays.length, 1);
});

test('remove takes one part off, and all gives the tile back to the theme', () => {
  const before = saved({ material: 'solid', tint: '#101828', text: '#ffffff', frame: 'gold', stickers: [{ sticker: 'crown' }], pattern: 'dots', glow_color: '#ff33aa', edge_bar: 'left', shape: 'hexagon', buttons: 'outline', corners: 0, border: 2, shadow: 2 });
  const noFrame = saved({ remove: ['frame'] }, before);
  assert.ok(!noFrame.decor.frame);
  assert.equal(noFrame.decor.overlays.length, 1);
  const none = saved({ remove: ['all'] }, before);
  assert.deepEqual(Object.keys(none).filter((key) => key !== 'mode'), []);
  assert.equal(saved({ remove: ['all'], frame: 'neon' }, before).decor.frame.preset, 'neon', 'and then the new part');
});

test('on a tile whose content hides what is behind it, nothing is left there', () => {
  const { decor } = saved({ stickers: [{ sticker: 'star', place: 'top-right' }], pattern: 'dots', glow_color: '#ff33aa' }, undefined, { covered: true });
  assert.notEqual(decor.overlays[0].layer, 'behind');
});

test('a wrong name is answered with the real ones, never with "done"', () => {
  const miss = (ask) => TileAsk.requestMiss({ tile: 'tasks', ...ask });
  assert.deepEqual(miss({ frame: 'samurai' }).choices, TileAsk.CHOICES.frame);
  assert.equal(miss({ pattern: 'waves' }).error, 'unknown_pattern');
  assert.equal(miss({ stickers: [{ sticker: 'dragonfly' }] }).error, 'unknown_sticker');
  assert.equal(miss({ stickers: 'star' }).error, 'bad_stickers');
  assert.equal(miss({ stickers: [null] }).error, 'unknown_sticker');
  assert.equal(miss({ text: 'red' }).error, 'bad_color');
  assert.equal(miss({ glow_color: 'url(x)' }).error, 'bad_color');
  assert.equal(miss({ gradient_from: '#101828' }).error, 'gradient_needs_two_colors');
  assert.equal(miss({ frame_width: 'thick' }).error, 'bad_number');
  assert.equal(miss({ remove: ['wheels'] }).error, 'unknown_part');
  assert.ok(miss({}), 'a request that asks for nothing');
});

test('the tool tells the model every name there is', () => {
  const server = engineSource();
  const at = server.indexOf("{ name: 'style_tile',");
  const declared = server.slice(at, server.indexOf("required: ['tile']", at));
  for (const key of [...Object.keys(TileAsk.CHOICES), 'stickers', 'remove', 'glow_color', 'gradient_from', 'frame_color2', 'buttons_color']) assert.match(declared, new RegExp(`\\b${key}: \\{`), key);
  const { appearanceAiFunctions } = require('../ai/core-tools-appearance.js');
  const text = JSON.stringify((typeof appearanceAiFunctions === 'function' ? appearanceAiFunctions() : require('../ai/core-tools-appearance.js')).find((fn) => fn.name === 'style_tile'));
  for (const name of [...Object.values(TileAsk.CHOICES).flat(), ...TileAsk.STICKERS, ...Object.keys(TileAsk.PLACES)]) assert.ok(text.includes(name), name);
});
