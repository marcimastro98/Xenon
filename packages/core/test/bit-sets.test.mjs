// The shop's sets (src/bit-sets.js): each set three shop items, one place each on the body, no item in two sets,
// so a set is tried on whole and kept in one step; progress says what a Bit has of it and what it lacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SETS, progress } = require('../src/bit-sets.js');
const wardrobe = require('../src/bit-wardrobe.js');
const bit = require('../src/bit.js');
const looks = require('../src/bit-look.js');
const genome = require('../src/bit-genome.js');

test('every set is shop items only, one place each, none drawn into another set', () => {
  assert.ok(SETS.length >= 3);
  const seen = new Set();
  for (const set of SETS) {
    assert.match(set.id, /^[a-z]+$/, 'an id that is also its string key (mybit_set_<id>)');
    const items = set.items.map((id) => wardrobe.item(id));
    assert.ok(items.every((it) => it && it.source === 'shop' && it.price > 0), `${set.id}: shop items with a price`);
    assert.equal(new Set(items.map((it) => it.slot)).size, items.length, `${set.id}: one place each`);
    assert.ok(items.every((it) => it.slot !== 'move' && it.slot !== 'home'), `${set.id}: worn on the Bit`);
    for (const id of set.items) { assert.ok(!seen.has(id), `${id} in one set only`); seen.add(id); }
  }
  assert.equal(new Set(SETS.map((s) => s.id)).size, SETS.length, 'ids are unique');
  assert.ok(Object.isFrozen(SETS) && SETS.every((s) => Object.isFrozen(s) && Object.isFrozen(s.items)));
});

test('progress: what it has of a set and what it lacks, in the set order', () => {
  const set = { items: ['cap', 'gamepad', 'sneakers'] };
  assert.deepEqual(progress(set, ['sneakers', 'beanie', 'cap']), { owned: ['cap', 'sneakers'], missing: ['gamepad'] });
  assert.deepEqual(progress(set, undefined), { owned: [], missing: ['cap', 'gamepad', 'sneakers'] });
  assert.deepEqual(progress(set, ['cap', 'gamepad', 'sneakers']).missing, []);
});

test('worn together, every thing of a set stays in sight', () => {
  const MOST = 0.6;
  for (const set of SETS) {
    // Each thing in a colour of its own, to count what shows of it alone and in the set.
    const plain = set.items.map((id, i) => ({ ...wardrobe.item(id), layers: wardrobe.item(id).layers.filter((l) => l.fill !== 'body').map((l) => ({ ...l, fill: `#0000f${i}` })) }));
    const shown = (worn, i) => {
      const { layers } = bit.renderFrame('idle', 0, { look: looks.lookOf(genome.decode('0123456789abcdef'), { worn }) });
      const on = new Map();
      for (const r of layers.flatMap((l) => l.rects)) for (let y = r.y; y < r.y + r.h; y += 0.5) for (let x = r.x; x < r.x + r.w; x += 0.5) on.set(`${x},${y}`, r.fill);
      return [...on.values()].filter((fill) => fill === `#0000f${i}`).length;
    };
    set.items.forEach((id, i) => {
      const part = shown(plain, i) / shown([plain[i]], i);
      assert.ok(part >= MOST, `${set.id}: ${Math.round(part * 100)}% of ${id} shows`);
    });
  }
});
