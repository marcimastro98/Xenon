import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bit = require('../src/bit.js');
const props = require('../src/bit-props.js');
const looks = require('../src/bit-look.js');
const genome = require('../src/bit-genome.js');
const wardrobe = require('../src/bit-wardrobe.js');

const named = (e) => (Array.isArray(e) ? e : [e]);
const onFrames = (fn) => bit.clips.forEach((c) => c.frames.forEach((f, i) => fn(c, f, i)));
const wearing = (...ids) => looks.lookOf(genome.decode('0123456789abcdef'), { worn: wardrobe.outfit(ids) });
const painted = (id, i, look) => bit.renderFrame(id, i, look ? { look } : {}).layers.flatMap((l) => l.rects);
// Its silhouette, the first of its layers, laid in one colour.
const has = (rects, id) => {
  const [drawing] = wardrobe.item(id).layers;
  const [x, y] = drawing.cells[0];
  return rects.some((r) => r.fill === drawing.fill && r.x === x && r.y === y);
};

test('every thing is drawn in half cells and some clip uses it', () => {
  const used = new Set();
  onFrames((_, f) => (f.ex || []).forEach((e) => used.add(named(e)[0])));
  for (const [name, part] of Object.entries(props.PARTS)) {
    assert.ok(used.has(name), `${name}: no clip draws it`);
    for (const l of part.layers || [part]) {
      assert.match(l.fill, /^(#[0-9a-f]{6}|body|accent)$/, name);
      for (const cell of l.cells) for (const n of cell) assert.equal(n * 2, Math.round(n * 2), `${name}: ${cell} is off the half cells`);
    }
  }
});

test('nothing around Bit is left in the coarse cells of its body, but what is its body or a light on a screen', () => {
  const PLAIN = /^(arm|wave|hand|dot[123]$|pcEyes|pcTrack|pcBar|pcBit|shadesGlint|tongue|tear|beam|chalk)/;
  onFrames((c, f, i) => {
    for (const e of f.ex || []) {
      const part = bit.parts[named(e)[0]];
      if (!part || part.layers || part.fill === 'body' || PLAIN.test(named(e)[0])) continue;
      const fine = part.cells.some((cell) => cell.some((n) => n % 1));
      assert.ok(fine, `${c.id}[${i}]: ${named(e)[0]} is drawn as coarse as the body`);
    }
  });
});

test('a thing in a clip is never cut by the sides of the stage, its outline included', () => {
  const { x, w } = bit.STAGE;
  onFrames((c, f, i) => {
    for (const e of f.ex || []) {
      const [name, dx = 0] = named(e);
      const part = props.PARTS[name];
      for (const l of part?.layers || []) {
        const move = dx + (part.attach ? f.dx || 0 : 0);
        for (const [cx, , cw = 1] of l.cells) assert.ok(cx + move - 0.5 >= x && cx + cw + move + 0.5 <= x + w, `${c.id}[${i}] ${name}`);
      }
    }
  });
});

test('one thing in a hand: a clip that gives Bit something to hold has it set down its own', () => {
  onFrames((c, f, i) => {
    for (const e of f.ex || []) {
      const [name, dx = 0] = named(e);
      const part = props.PARTS[name];
      const right = part?.attach && (part.layers || [part]).some((l) => l.cells.some(([x]) => x + dx >= 10));
      if (right) assert.ok(c.takes?.includes('hand'), `${c.id}[${i}]: ${name} and what Bit holds`);
    }
  });
});

test('what a clip puts on Bit and has it set down are things of the wardrobe', () => {
  const places = new Set([...wardrobe.SLOTS, ...wardrobe.PLACES]);
  for (const c of bit.clips) {
    if (c.wears) assert.ok(wardrobe.item(c.wears), `${c.id} wears ${c.wears}`);
    for (const t of c.takes || []) assert.ok(places.has(t) || wardrobe.item(t), `${c.id} takes ${t}`);
  }
});

test('a clip puts its thing in the place of the one Bit wears there, on the classic Bit too', () => {
  const look = wearing('topHat', 'sneakers');
  assert.ok(has(painted('idle', 0, look), 'topHat'));
  const santa = painted('santa', 0, look);
  assert.ok(has(santa, 'santaHat') && !has(santa, 'topHat'));
  assert.ok(has(santa, 'sneakers'), 'the rest stays on');
  assert.ok(has(painted('santa', 0, wearing()), 'santaHat'), 'on a Bit that wears nothing');
  assert.ok(has(painted('santa', 0), 'santaHat'), 'on the classic Bit');
});

test('on a light ground an arm and a thing have the outline Bit has there, a detail on a thing does not', () => {
  const light = looks.lookOf(genome.decode('0123456789abcdef'), { background: '#ffffff' });
  const outlined = (id, i, look) => painted(id, i, look).filter((r) => r.w === 0.5 && r.h === 0.5 && r.fill === look.outline);
  const besideBody = (r) => r.x >= 10.5 || r.x < 1.5;
  assert.ok(outlined('coffee', 0, light).some(besideBody), 'its mug');
  assert.ok(outlined('cheer', 0, light).some(besideBody), 'its arms');
  assert.ok(outlined('welcomeBack', 0, light).some(besideBody), 'its exclamation mark');
  const lights = (i) => outlined('ufo', i, light).length;
  assert.equal(lights(0), lights(1), 'the lights of the UFO go on and off, its outline stays the same');
  assert.deepEqual(outlined('coffee', 0, { ...wearing(), outline: null }), [], 'none on a dark ground');
});

test('a busy hand holds one thing, and has its own back after the clip', () => {
  const look = wearing('mug', 'guitar');
  assert.ok(has(painted('idle', 0, look), 'mug'));
  const reading = painted('reading', 0, look);
  assert.ok(!has(reading, 'mug') && has(reading, 'guitar'), 'the guitar stays on its back');
  assert.ok(!has(painted('airGuitar', 0, look), 'guitar'), 'the guitar it plays is the one it had on its back');
});

test('a raised arm goes under what the hand holds, over what a clip gives it', () => {
  const look = wearing('mug');
  const order = (id, i, find) => painted(id, i, look).findIndex(find);
  const arm = (r) => r.x === 10 && r.y === 4 && r.w === 1 && r.fill === look.body;
  const mug = wardrobe.item('mug').layers[0];
  const wave = bit.clip('pose').frames.findIndex((f) => f.ex?.includes('armR'));
  assert.ok(order('pose', wave, arm) < order('pose', wave, (r) => r.fill === mug.fill && r.x === mug.cells[0][0]));
  const post = props.PARTS.sign.layers[0];
  assert.ok(order('sign', 1, arm) > order('sign', 1, (r) => r.fill === post.fill));
});
