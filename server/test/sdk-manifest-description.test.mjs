// A widget's description is shown in the permission window: one over the 200-character cap
// ends on a whole word with an ellipsis instead of halfway through a word ("a way to corre").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { cleanProse } = require('../widget-sdk/manifest-parts.js');

const LONG = 'Your daily habits and your days-without counts as number plates on a works sign. Tap a plate '
  + 'to mark today and the number grows. Planned weekdays, days off, a history of every plate and a way '
  + 'to correct the last 14 days.';

test('a description within the cap is kept as written, trimmed', () => {
  assert.equal(cleanProse('  Counts deaths per game.  ', 200), 'Counts deaths per game.');
});

test('a long description ends on a whole word with an ellipsis, within the cap', () => {
  const out = cleanProse(LONG, 200);
  assert.ok(out.length <= 200, `length ${out.length}`);
  assert.ok(out.endsWith('…'));
  assert.ok(LONG.startsWith(out.slice(0, -1)));
  assert.match(out, /a way to…$/);
});

test('one very long word is still cut to the cap', () => {
  const out = cleanProse('x'.repeat(300), 200);
  assert.equal(out.length, 200);
  assert.ok(out.endsWith('…'));
});

test('anything that is not text becomes empty', () => {
  assert.equal(cleanProse(42, 200), '');
  assert.equal(cleanProse(undefined, 200), '');
});
