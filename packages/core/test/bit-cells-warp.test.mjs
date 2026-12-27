// packages/core/src/bit-cells-warp.js: Bit going and coming on the desktop, made of its own cells,
// so the shell plays it like any clip: each way the person can pick (prefs.warp) takes it away and
// brings it back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const W = require('../src/bit-cells-warp.js');
const C = require('../src/bit-cells.js');
const bit = require('../src/bit.js');
require('../src/bit-clips-life.js');
const genome = require('../src/bit-genome.js');
const bitLook = require('../src/bit-look.js');

const LOOK = bitLook.lookOf(genome.decode('0123456789abcdef'), { background: '#0d1117' });
const idle = C.cells(bit.renderFrame(bit.clip('idle'), 0, { look: LOOK }).layers);
const BOX = { x0: -4, x1: 15, y0: -8, y1: 12, max: 24 }; // desk.js
const same = (a, b) => assert.deepEqual([...a].sort(), [...b].sort());
const colours = (maps) => new Set(maps.flatMap((m) => [...m.values()]));

test('crumble: whole Bit first, nothing left by the last frame, only its own colours', () => {
  const f = W.crumble(idle);
  assert.equal(f.length, W.KINDS.crumble.n);
  same(f[0], idle);
  assert.equal(f.at(-1).size, 0);
  assert.ok(f[4].size > 0 && f[4].size < idle.size, 'some bits already gone halfway');
  assert.deepEqual([...colours(f)].filter((c) => ![...idle.values()].includes(c)), []);
  assert.deepEqual(W.crumble(idle), f, 'the same seed gives the same frames');
  assert.notDeepEqual(W.crumble(idle, 10, 7), f);
});

test('assemble comes back from nothing to the whole Bit; beam drops a line, then opens into it', () => {
  const a = W.assemble(idle);
  assert.equal(a[0].size, 0);
  same(a.at(-1), idle);
  const b = W.beam(idle);
  assert.equal(b.length, W.KINDS.beam.n);
  const xs = (m) => new Set([...m.keys()].map((k) => k.split(',')[0]));
  assert.equal(xs(b[0]).size, 1, 'one column of light');
  assert.ok(b[1].size >= b[0].size, 'the line grows down');
  same(b.at(-1), idle);
});

test('every frame fits the desktop grid with the idle loop, under 16 colours', () => {
  for (const kind of Object.keys(W.KINDS)) {
    const { maps, ms } = W.frames(kind, idle);
    assert.ok(ms >= 40 && maps.length <= 24, kind);
    const g = C.grid([idle, ...maps], BOX);
    assert.ok(g && g.palette.length <= 16, kind);
  }
  assert.equal(W.frames('nope', idle), null);
  assert.deepEqual(W.crumble(new Map(), 3).map((m) => m.size), [0, 0, 0], 'an empty Bit stays empty');
});

test('every way the person can pick goes from the whole Bit to nothing, and comes back from nothing to it', () => {
  assert.deepEqual(Object.keys(W.WAYS), ['crumble', 'beam', 'packet', 'glitch'], 'the names of the room and the Deck (server/bit/model.js WARPS)');
  for (const [name, [out, back]] of Object.entries(W.WAYS)) {
    const gone = W.frames(out, idle).maps;
    const come = W.frames(back, idle).maps;
    same(gone[0], idle);
    assert.equal(gone.at(-1).size, 0, `${name} ends with nothing`);
    assert.ok(come[0].size <= idle.size / 4, `${name} starts from nothing, or a thin line of light`);
    same(come.at(-1), idle);
    assert.deepEqual([...colours([...gone, ...come])].filter((c) => ![...idle.values()].includes(c)), [], `${name}: only its own colours`);
  }
});

test('the packet is four cells of its body colour that zip up; the glitch slips rows and drops cells', () => {
  const p = W.packetOut(idle);
  const packet = p[W.KINDS.packetOut.n - 3];
  assert.equal(packet.size, 4);
  assert.equal(new Set(packet.values()).size, 1);
  const top = (m) => Math.min(...[...m.keys()].map((k) => Number(k.split(',')[1])));
  assert.equal(top(p[W.KINDS.packetOut.n - 2]), top(packet) - 4, 'up and away');
  const g = W.glitchOut(idle);
  assert.ok(g.slice(2, -1).some((m) => m.size < idle.size), 'cells drop out');
  assert.deepEqual(W.glitchOut(idle), g, 'the same seed gives the same frames');
});

test('in half cells every way starts and ends the same, and its bits go as far', () => {
  const fine = C.cells(bit.renderFrame(bit.clip('idle'), 0, { look: LOOK }).layers, C.FINE);
  const box = { x0: BOX.x0 * 2, x1: BOX.x1 * 2 + 1, y0: BOX.y0 * 2, y1: BOX.y1 * 2 + 1, max: BOX.max * 2 };
  for (const [name, [out, back]] of Object.entries(W.WAYS)) {
    const [gone, come] = [out, back].map((kind) => W.frames(kind, fine, 1, C.FINE).maps);
    same(gone[0], fine);
    assert.equal(gone.at(-1).size, 0, name);
    same(come.at(-1), fine);
    assert.ok(C.grid([fine, ...gone, ...come], box), `${name} fits the grid of the desktop`);
  }
  const top = (m) => Math.min(...[...m.keys()].map((k) => Number(k.split(',')[1])));
  const [packet, up] = W.packetOut(fine, undefined, 0, C.FINE).slice(-3);
  assert.deepEqual([packet.size, top(packet) - top(up)], [16, 8], 'two cells of Bit a side, four up');
  const line = W.beam(fine, undefined, 0, C.FINE)[0];
  assert.equal(new Set([...line.keys()].map((k) => k.split(',')[0])).size, 2, 'the light one cell wide');
});

test("'any' picks one of the four, the pick decides which, an unknown name too", () => {
  assert.deepEqual(W.way('beam'), ['beamOut', 'beam']);
  assert.deepEqual(W.way('any', 0), ['crumble', 'assemble']);
  assert.deepEqual(W.way('any', 0.99), ['glitchOut', 'glitchIn']);
  assert.deepEqual(W.way('nope', 0.5), ['packetOut', 'packetIn']);
  const picked = W.way('any').join();
  assert.ok(Object.values(W.WAYS).some((w) => w.join() === picked), picked);
});
