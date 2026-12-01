// The Store says which entries do not work on this computer's system, from the review's tags.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { notHereOn, OS_TAGS } = require('../store-catalog/os-fit.js');

test('an entry tagged no-macos is marked on a Mac only', () => {
  const entry = { id: 'x', tags: ['system', 'no-macos'] };
  assert.equal(notHereOn(entry, 'darwin'), 'macos');
  assert.equal(notHereOn(entry, 'win32'), null);
  assert.equal(notHereOn(entry, 'linux'), null);
});

test('an entry tagged no-linux is marked on Linux only', () => {
  const entry = { id: 'x', tags: ['no-linux'] };
  assert.equal(notHereOn(entry, 'linux'), 'linux');
  assert.equal(notHereOn(entry, 'darwin'), null);
});

test('no tags, odd shapes and unknown systems mark nothing', () => {
  assert.equal(notHereOn({ id: 'x' }, 'darwin'), null);
  assert.equal(notHereOn({ id: 'x', tags: 'no-macos' }, 'darwin'), null);
  assert.equal(notHereOn(null, 'darwin'), null);
  assert.equal(notHereOn({ tags: ['no-macos'] }, 'toString'), null);
  assert.equal(notHereOn({ tags: ['no-macos'] }, 'freebsd'), null);
});

test('the Store words cover every system the tags name', async () => {
  const { readFile } = await import('node:fs/promises');
  const words = await readFile(new URL('../js/community-gallery/words.js', import.meta.url), 'utf8');
  for (const { os } of Object.values(OS_TAGS)) assert.ok(words.includes(`'gallery_not_on_${os}'`), os);
  const search = await readFile(new URL('../js/community-gallery/order.js', import.meta.url), 'utf8');
  for (const { tag } of Object.values(OS_TAGS)) assert.ok(search.includes(`'${tag}'`), `search skips ${tag}`);
});
