// The shop's sets (src/bit-sets.js): each set three shop items, one place each on the body, no item in two sets,
// so a set is tried on whole and kept in one step; progress says what a Bit has of it and what it lacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SETS, progress } = require('../src/bit-sets.js');
const wardrobe = require('../src/bit-wardrobe.js');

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
