// What the engine keeps of the saved presets. An imported page carries its tile pictures
// inside, and one such page used to empty the whole list on the next save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { sanitizeDashboardPresets } = require('../settings/normalize-passthrough.js');
const AS = require('../js/ambient-scene.js');

const MB = 1024 * 1024;
const preset = (id, pictureChars = 0) => ({
  id, name: id, kind: 'page',
  data: { items: [{ type: 'widget', widget: 'notes', style: { decor: { bg: { src: 'data:image/png;base64,' + 'A'.repeat(pictureChars) } } } }] },
});
const ids = (list) => list.map((p) => p.id);

test('a page with pictures is stored, and so are the presets beside it', () => {
  const kept = sanitizeDashboardPresets([preset('mine'), preset('imported', 3 * MB)]);
  assert.deepEqual(ids(kept), ['mine', 'imported']);
  assert.equal(kept[1].data.items[0].style.decor.bg.src.length, 'data:image/png;base64,'.length + 3 * MB);
});

test('past the room for presets only what does not fit is left out', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const kept = sanitizeDashboardPresets([preset('a', 7 * MB), preset('b', 7 * MB), preset('too-big', 7 * MB), preset('small')]);
  assert.deepEqual(ids(kept), ['a', 'b', 'small']);
  assert.equal(warn.mock.callCount(), 1);
});

test('at most 60 presets, as copies, and an empty list for what is not a list', () => {
  const many = Array.from({ length: 61 }, (_, i) => preset('p' + i));
  const kept = sanitizeDashboardPresets(many);
  assert.equal(kept.length, 60);
  assert.notEqual(kept[0], many[0]);
  for (const bad of [null, undefined, 'x', {}]) assert.deepEqual(sanitizeDashboardPresets(bad), []);
});

test('the presets and the Ambient scenes leave a third of a settings save for the rest', () => {
  const room = /const PRESETS_MAX_CHARS = ([^;]+);/.exec(readFileSync(new URL('../settings/normalize-passthrough.js', import.meta.url), 'utf8'));
  const body = /const READ_BODY_MAX_BYTES = ([^;]+);/.exec(engineSource());
  assert.ok(room && body);
  const presets = Function('return ' + room[1])();
  assert.ok(presets >= 4 * 4 * MB, 'room for four shared pages with pictures');
  assert.ok((presets + AS.SCENES_TOTAL_MAX_CHARS) * 3 <= Function('return ' + body[1])() * 2);
});
