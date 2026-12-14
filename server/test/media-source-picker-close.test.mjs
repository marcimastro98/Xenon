// The media source list closes when its picker hides (fewer than two sources).
// Measured in Chromium with the real renderMediaSourcePicker: a list left open
// while the picker hid stayed open, and came back open by itself, under nobody's
// finger, the next time a second source started playing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const MEDIA = readFileSync(new URL('../js/media/media.js', import.meta.url), 'utf8');

function picker(open) {
  let closed = 0;
  const wrap = { _csClose: () => { closed++; } };
  const el = { hidden: false, querySelector: (sel) => (open && sel === '.cs-wrap.cs-open' ? wrap : null) };
  const ctx = vm.createContext({
    MEDIA_SOURCE_STORAGE_KEY: 'k',
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    normalizeMediaSource: (s) => String(s || ''),
    isActiveMediaSession: () => true,
  });
  vm.runInContext(MEDIA, ctx);
  ctx.$ = (id) => (id === 'media-source-picker' ? el : id === 'media-source-select' ? {} : null);
  return { ctx, el, closed: () => closed };
}

test('an open source list closes when the picker hides', () => {
  const p = picker(true);
  vm.runInContext("renderMediaSourcePicker({ sessions: [{ source: 'spotify' }] });", p.ctx);
  assert.equal(p.el.hidden, true);
  assert.equal(p.closed(), 1);
});

test('nothing to close when no list is open', () => {
  const p = picker(false);
  vm.runInContext('renderMediaSourcePicker(null);', p.ctx);
  assert.equal(p.el.hidden, true);
  assert.equal(p.closed(), 0);
});
