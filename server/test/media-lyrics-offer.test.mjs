// js/media/media-lyrics.js: the free lyrics of the Media tile offer the Lyrics widget once, the
// third time someone opens them, and never to a supporter, never on a paired device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SRC = readFileSync(new URL('../js/media/media-lyrics.js', import.meta.url), 'utf8');

function load({ feature = { ok: true, unlocked: false, passTrialAvailable: true }, saved = false, remote = false } = {}) {
  const store = new Map();
  const toasts = [];
  const opened = [];
  const window = {
    __xenonRemote: remote,
    SupporterPass: { price: () => '50 USD a year or 5 USD a month' },
    SupportSheet: { open: (...args) => opened.push(args) },
    XenonToast: { show: (x) => toasts.push(x) },
    t: (k) => k,
  };
  const ctx = {
    window, document: { addEventListener() {} }, SERVER: 'http://x',
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    apiJson: async (url) => (url.endsWith('/api/features/lyrics') ? feature : { saved }),
  };
  vm.runInNewContext(SRC, ctx);
  return { offer: window.MediaLyrics.maybeOffer, toasts, store, opened };
}

test('the third open offers the free week, once', async () => {
  const { offer, toasts } = load();
  await offer(); await offer();
  assert.equal(toasts.length, 0, 'not on the first two');
  await offer();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, 'layout_widget_lyrics', 'the widget by its name');
  assert.equal(toasts[0].image, '/assets/tile-previews/lyrics.webp', 'and its picture');
  assert.deepEqual([toasts[0].actions[0].label, toasts[0].actions[0].terms], ['trial_try_btn', 'trial_try_terms'], 'the words every free-week key has');
  await offer(); await offer();
  assert.equal(toasts.length, 1, 'never again');
});

test('once the week is used, the key is joining, with its price', async () => {
  const { offer, toasts, opened } = load({ feature: { ok: true, unlocked: false, passTrialAvailable: false } });
  for (let i = 0; i < 3; i++) await offer();
  assert.deepEqual([toasts[0].actions[0].label, toasts[0].actions[0].terms], ['trial_support', '50 USD a year or 5 USD a month']);
  toasts[0].actions[0].onClick();
  assert.deepEqual(opened, [['lyrics-offer']], 'the sheet opens on the yearly plan, the one it picks by itself');
});

test('no offer to a supporter, a saved code, a paired device or an answer that failed', async () => {
  for (const opts of [{ feature: { ok: true, unlocked: true } }, { saved: true }, { remote: true }, { feature: null }]) {
    const { offer, toasts } = load(opts);
    for (let i = 0; i < 4; i++) await offer();
    assert.equal(toasts.length, 0, JSON.stringify(opts));
  }
});
