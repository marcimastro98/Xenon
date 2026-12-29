// The space of a page is measured in one place, less the margin it keeps for the glow
// around the tiles at its edge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
const require = createRequire(import.meta.url);

globalThis.getComputedStyle = (page) => page.pad || {};
const PageRoom = require('../js/grid/page-room.js');

const page = (clientWidth, clientHeight, pad) => {
  const has = new Set();
  return { clientWidth, clientHeight, pad, has, classList: { toggle: (name, on) => (on ? has.add(name) : has.delete(name)) } };
};
const PAD = { paddingLeft: '10px', paddingRight: '10px', paddingTop: '8px', paddingBottom: '0px' };

test('the margin of a page is not space for its tiles', () => {
  assert.deepEqual(PageRoom.of(page(390, 771, PAD)), { width: 370, height: 763 });
  assert.deepEqual(PageRoom.of(page(1252, 696)), { width: 1252, height: 696 });
});

test('a page off screen has no space at all, never a negative one', () => {
  assert.deepEqual(PageRoom.of(page(0, 0, PAD)), { width: 0, height: 0 });
  assert.deepEqual(PageRoom.of(null), { width: 0, height: 0 });
});

test('a page is marked as fitting only while its rows are inside it', () => {
  const p = page(1252, 696);
  PageRoom.markFit(p, 696.4);
  assert.ok(p.has.has('is-fit'));
  PageRoom.markFit(p, 720);
  assert.ok(!p.has.has('is-fit'), 'rows below the edge: the page scrolls and must cut');
});

test('nobody measures a page by its raw box', () => {
  const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  for (const file of ['../js/grid/dashboard-portrait.js', '../js/tile-arrange/arrange-apply.js']) {
    assert.doesNotMatch(read(file), /(?:page|box)\.client(?:Width|Height) *[-/,}]/, file);
    assert.match(read(file), /PageRoom\.of\(/, file);
  }
  assert.doesNotMatch(read('../js/grid/dashboard-grid.js'), /parent(?:Element)?\.client(?:Width|Height)/);
});
