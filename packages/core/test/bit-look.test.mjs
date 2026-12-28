import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const data = require('../src/bit-clips.js');
const bit = require('../src/bit.js');
const G = require('../src/bit-genes.js');
const genome = require('../src/bit-genome.js');
const looks = require('../src/bit-look.js');
const wardrobe = require('../src/bit-wardrobe.js');

const SEED = '0123456789abcdef';
const lookFor = (seed, opts) => looks.lookOf(genome.decode(seed), opts);
const bodyLayer = (frame) => frame.layers.find((l) => l.clipFloor && l.rects.length > data.BODY.length);
const key = (r) => `${r.x},${r.y},${r.w},${r.h}`;

test('a personal Bit keeps the brand body, in its own colour', () => {
  const look = lookFor(SEED);
  for (const c of bit.clips) {
    const rects = bodyLayer(bit.renderFrame(c, 0, { look })).rects.slice(0, data.BODY.length);
    assert.ok(rects.every((r) => r.fill === look.body), c.id);
    const plain = bodyLayer(bit.renderFrame(c, 0)).rects.slice(0, data.BODY.length);
    assert.deepEqual(rects.map(key), plain.map(key), c.id);
  }
});

test('the mood lights the antenna tip, not the body', () => {
  const look = lookFor(SEED);
  const hot = bodyLayer(bit.renderFrame('idle', 0, { look, tint: '255,90,110' })).rects;
  const tip = new Set(look.tip.light.map(([x, y]) => `${x},${y}`));
  const lit = hot.filter((r) => tip.has(`${r.x},${r.y}`) && r.fill === 'rgb(255,90,110)');
  assert.equal(lit.length, tip.size);
});

test('pale Bits get an outline on light screens only', () => {
  const pale = { ...genome.decode(SEED), palette: 'lemon-pastel', classic: false };
  assert.ok(looks.lookOf(pale, { background: '#f4f6f5' }).outline);
  assert.equal(looks.lookOf(pale, { background: '#0b0f14' }).outline, null);
  assert.equal(looks.lookOf(pale).outline, null);
});

test('markings stay on the body, and off the face unless cream', () => {
  for (const p of G.PATTERNS) {
    for (const cell of looks.unitCells(p.cells)) {
      assert.ok(looks.inBody(cell), `${p.id} ${cell}`);
      if (p.role === 'mark') assert.ok(!looks.inFace(cell), `${p.id} ${cell}`);
    }
  }
});

test('its little computer hides the whole Bit, tip included, until it is born', () => {
  // In half cells, as it is drawn: each of a cell's four must be covered.
  const halves = (cells) => cells.flatMap(([x, y, w = 1, h = 1]) => Array.from({ length: w * h * 4 }, (_, i) => [x + (i % (w * 2)) / 2, y + Math.floor(i / (w * 2)) / 2]));
  const egg = new Set(['pcCase', 'pcBase'].flatMap((n) => bit.parts[n].layers.flatMap((l) => halves(l.cells))).map(String));
  const tips = G.TIPS.flatMap((t) => looks.unitCells([...t.stem, ...t.light]));
  for (const cell of halves([...looks.unitCells(data.BODY), ...tips])) assert.ok(egg.has(String(cell)), `${cell} shows`);
  const hatch = bit.clip('hatch');
  assert.equal(hatch.kind, 'react');
  const first = bit.renderFrame(hatch, 0, { look: lookFor(SEED) });
  assert.equal(first.layers.at(-1).transform, null, 'the computer is drawn in front');
  assert.ok(!hatch.frames.at(-1).ex, 'Bit ends out of the computer');
  const off = bit.clip('egg').frames.every((f) => f.ex.some((e) => e[0] === 'pcCase') && !f.ex.some((e) => e[0] === 'pcLed'));
  assert.ok(off, 'before it is born the computer is always there, switched off');
});

test('what it wears has its own colours on any Bit, the hand that holds it the Bit\'s, and the eyes stay on top', () => {
  const fillsOf = (seed, id) => {
    const worn = lookFor(seed, { worn: wardrobe.outfit([id]) }).worn[0];
    return new Set([...worn.over, ...worn.face].map((r) => r.fill));
  };
  assert.deepEqual(fillsOf(SEED, 'beanie'), fillsOf('fedcba9876543210', 'beanie'), 'the same beanie on two Bits');
  assert.ok(fillsOf(SEED, 'mug').has(lookFor(SEED).body), 'a hand in its body colour');
  const look = lookFor(SEED, { worn: wardrobe.outfit(['glasses']) });
  const rects = bodyLayer(bit.renderFrame('idle', 0, { look })).rects;
  const rim = rects.findLastIndex((r) => look.worn[0].face.includes(r));
  const eye = rects.findIndex((r) => r.fill === look.eyes);
  assert.ok(rim >= 0 && eye > rim, 'eyes drawn after the glasses');
});

// The half cells a list of rectangles covers, as 'x,y'.
const halves = (cells) => new Set(cells.flatMap(([x, y, w = 1, h = 1]) => Array.from({ length: w * h * 4 }, (_, i) => `${x + (i % (w * 2)) / 2},${y + Math.floor(i / (w * 2)) / 2}`)));

test('every drawing is what its rows say, and where two colours meet one goes on under the other', () => {
  const art = { ...require('../src/bit-art-head.js'), ...require('../src/bit-art-body.js'), ...require('../src/bit-art-hand.js') };
  assert.deepEqual(Object.keys(art).sort(), wardrobe.ITEMS.map((it) => it.id).sort(), 'one drawing for each item of the code');
  for (const [id, parts] of Object.entries(art)) {
    for (const part of [parts].flat()) {
      const { at, rows } = part;
      assert.equal(new Set(rows.map((row) => row.length)).size, 1, `${id}: rows of one width`);
      const layers = wardrobe.drawn(part).map((l) => halves(l.cells));
      const top = (i, j) => layers.findLastIndex((on) => on.has(`${at[0] + i / 2},${at[1] + j / 2}`));
      const inkAt = {};
      rows.forEach((row, j) => [...row].forEach((ink, i) => {
        const layer = top(i, j);
        assert.equal(layer < 0, ink === '.', `${id}: ${i},${j}`);
        if (layer < 0) return;
        assert.equal(inkAt[layer] ??= ink, ink, `${id}: a colour a layer`);
        for (const [n, m] of [[i + 1, j], [i, j + 1]]) {
          const next = top(n, m);
          if (next < 0 || next === layer) continue;
          const [low, x, y] = next < layer ? [next, i, j] : [layer, n, m];
          assert.ok(layers[low].has(`${at[0] + x / 2},${at[1] + y / 2}`), `${id}: a gap at ${i},${j} for the ground to show through`);
        }
      }));
      assert.equal(new Set(Object.values(inkAt)).size, layers.length, `${id}: no colour twice`);
    }
  }
});

test('what it wears at its neck is under any mouth it makes, and its shoes stay off the one at rest', () => {
  const { MOUTHS } = require('../src/bit-clips.js');
  const mouths = halves(Object.values(MOUTHS).flat());
  const [[x, y, w]] = MOUTHS.flat;
  const near = halves([[x - 0.5, y - 0.5, w + 1, 2]]);
  for (const it of wardrobe.ITEMS) {
    const clear = { neck: mouths, feet: near }[it.slot];
    const on = halves(it.layers.flatMap((l) => l.cells));
    if (clear) assert.deepEqual([...on].filter((at) => clear.has(at)), [], `${it.id} beside its mouth reads as lips, whiskers or a tongue`);
  }
  assert.deepEqual(lookFor(SEED, { worn: wardrobe.outfit(['scarf', 'sneakers']) }).worn.map((w) => w.id), ['sneakers', 'scarf'], 'a scarf falls over its shoes');
});

test('a card frames an item with its Bit and never cuts an eye in two', () => {
  const eyes = require('../src/bit-clips.js').EYES.open;
  for (const it of wardrobe.ITEMS) for (const least of [6, 8]) { // the room's cards and the site's
    const [x, y, side] = wardrobe.closeUp(it, least);
    const seen = halves(it.layers.flatMap((l) => l.cells)).values().map((at) => at.split(',').map(Number));
    if (it.slot !== 'home') assert.ok(seen.every(([i, j]) => i > x && i + 0.5 < x + side && j > y && j + 0.5 < y + side), `${it.id}: whole`);
    for (const [ex, ey, w, h] of eyes) {
      const out = ex + w <= x || ex >= x + side || ey + h <= y || ey >= y + side;
      assert.ok(out || (ex >= x && ex + w <= x + side && ey >= y && ey + h <= y + side), `${it.id}: an eye cut in two`);
    }
  }
});

test('a hat lifts the antenna\'s tip on top of it, but in a clip where it would leave the stage', () => {
  const plain = lookFor(SEED);
  const look = lookFor(SEED, { worn: wardrobe.outfit(['topHat']) });
  const light = (id, of) => {
    const frames = bit.clip(id).frames.map((f) => ({ ...f, tint: undefined })); // a frame may have its own light
    const { rects } = bodyLayer(bit.renderFrame({ ...bit.clip(id), tint: '1,2,3', frames }, 0, { look: of }));
    return Math.min(...rects.filter((r) => r.fill === 'rgb(1,2,3)').map((r) => r.y));
  };
  const hat = look.worn[0];
  assert.ok(hat.raise > 0);
  assert.equal(light('idle', look), light('idle', plain) - hat.raise);
  const top = Math.min(...hat.over.filter((r) => r.x < 7 && r.x + r.w > 6).map((r) => r.y));
  assert.equal(top, -hat.raise, 'it stands on the hat, no gap and none of it inside');
  const cap = (x, slot = 'head') => wardrobe.validate({ id: 'testCap', slot, source: 'shop', price: 100, layers: [{ fill: '#ffffff', cells: [[x, -1, 3, 3]] }] });
  assert.deepEqual([cap(4), cap(7), cap(6.5, 'hand')], [[], [], []]);
  for (const x of [3.5, 6.5]) assert.deepEqual(cap(x), ['half the antenna'], 'its tip would stand on half of it');
  const jumps = bit.clips.filter((c) => light(c.id, look) === light(c.id, plain));
  assert.ok(jumps.length > 0 && jumps.length < bit.clips.length / 4, `${jumps.length} clips keep it where it was`);
  assert.ok(jumps.every((c) => c.kind !== 'mood'), 'never a mood');
});

test('on a ground that needs the outline, what it wears has it too, and never over the body', () => {
  const worn = wardrobe.outfit(['santaHat', 'sneakers', 'balloon']);
  const light = lookFor(SEED, { worn, background: '#f4f6f5' });
  assert.ok(light.outline, 'a dressed Bit has its outline on a light ground, whatever its colour');
  assert.equal(lookFor(SEED, { worn, background: '#0b0f14' }).outline, null);
  for (const w of light.worn) {
    const edge = w.over.filter((r) => r.fill === light.outline);
    assert.ok(edge.length > 8, `${w.id} has an edge`);
    assert.ok(edge.every((r) => r.w === 0.5 && r.h === 0.5 && !looks.inBody([Math.floor(r.x), Math.floor(r.y)])), `${w.id}: half a cell thick, off the body`);
  }
  const bare = lookFor(SEED, { worn });
  assert.equal(bare.worn.flatMap((w) => w.over).length + light.worn.flatMap((w) => w.over).filter((r) => r.fill === light.outline).length, light.worn.flatMap((w) => w.over).length, 'nothing else changes');
});

test('an item that would leave the stage is set down for that clip only', () => {
  const look = lookFor(SEED, { worn: wardrobe.outfit(['mug']) });
  const [mug] = look.worn;
  const has = (clipId) => bit.renderFrame(clipId, 0, { look }).layers.some((l) => mug.over.every((r) => l.rects.includes(r)));
  assert.ok(has('idle'));
  assert.ok(!has('moonwalk'));
});

test('an outfit holds one item per slot and drops unknown ids', () => {
  const o = wardrobe.outfit(['cap', 'beanie', 'nope', 'scarf']);
  assert.deepEqual(o.map((i) => i.id), ['beanie', 'scarf']);
  assert.deepEqual(wardrobe.outfit(null), []);
  for (const it of wardrobe.ITEMS) assert.deepEqual(wardrobe.validate(it), [], it.id);
  assert.ok(wardrobe.validate({ id: 'x', slot: 'hat', source: 'shop', layers: [{ fill: 'red', cells: [[6.25, 0]] }] }).length >= 5);
});

test('items from the hub join the wardrobe only when they keep every rule', () => {
  const hat = { id: 'testHalo', slot: 'head', source: 'supporter', month: '2031-01', layers: [{ fill: '#ffd75e', cells: [[3, 1, 3], [7, 1, 2]] }], names: { en: 'Halo' } };
  const birth = wardrobe.birthItem(0.99);
  wardrobe.addItems([
    hat,
    { ...hat, id: 'beanie' }, // an id of the code
    { ...hat, id: 'testLow', layers: [{ fill: '#ffd75e', cells: [[3, 10, 1, 2]] }] }, // under the floor
    { ...hat, id: 'testOdd', fine: [{ fill: '#ffd75e', cells: [[3.2, 1]] }] }, // off the half cells
    { ...hat, id: 'testTrait', source: 'trait' }, // only supporters' and shop items come this way
    { ...hat, id: 'testBroken', layers: 'x' },
    null,
  ]);
  assert.equal(wardrobe.item('testHalo').names.en, 'Halo');
  assert.equal(wardrobe.item('beanie').source, 'shop', 'the code item stays');
  for (const id of ['testLow', 'testOdd', 'testTrait', 'testBroken']) assert.equal(wardrobe.item(id), null, id);
  assert.ok(wardrobe.ITEMS.some((it) => it.id === 'testHalo'));
  assert.deepEqual(wardrobe.outfit(['testHalo']).map((it) => it.id), ['testHalo']);
  assert.ok(!wardrobe.supporterOut(new Date('2030-12-31T23:00:00Z')).some((it) => it.id === 'testHalo'));
  assert.ok(wardrobe.supporterOut(new Date('2031-01-01T00:00:00Z')).some((it) => it.id === 'testHalo'));
  wardrobe.addItems([{ ...hat, layers: [{ fill: 'accent', cells: [[3, 1, 3]] }] }]);
  assert.equal(wardrobe.item('testHalo').layers[0].fill, 'accent', 'the same id again replaces it');
  wardrobe.addItems([{ ...hat, id: 'testFine', fine: [{ fill: '#ffd75e', cells: [[3, -0.5, 6, 2.5]] }] }]);
  assert.deepEqual(lookFor(SEED, { worn: wardrobe.outfit(['testFine']) }).worn[0].over.map(key), ['3,-0.5,6,2.5'], 'drawn in half cells where it comes so');
  wardrobe.addItems([{ ...hat, id: 'testCheap', source: 'shop', price: 50, month: undefined }]);
  assert.equal(wardrobe.birthItem(0.99), birth, "a hub item never changes what a Bit hatches wearing (the hub reads it from the seed)");
});
