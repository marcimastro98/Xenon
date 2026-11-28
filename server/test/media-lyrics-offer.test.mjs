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
  const window = {
    __xenonRemote: remote,
    XenonToast: { show: (x) => toasts.push(x) },
    t: (k) => k,
  };
  const ctx = {
    window, document: { addEventListener() {} }, SERVER: 'http://x',
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    apiJson: async (url) => (url.endsWith('/api/features/lyrics') ? feature : { saved }),
  };
  vm.runInNewContext(SRC, ctx);
  return { offer: window.MediaLyrics.maybeOffer, toasts, store };
}

test('the third open offers the free week, once', async () => {
  const { offer, toasts } = load();
  await offer(); await offer();
  assert.equal(toasts.length, 0, 'not on the first two');
  await offer();
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, 'lyrics_offer_title');
  assert.equal(toasts[0].actions[0].label, 'lyrics_trial_start');
  await offer(); await offer();
  assert.equal(toasts.length, 1, 'never again');
});

test('once the week is used, the key is joining', async () => {
  const { offer, toasts } = load({ feature: { ok: true, unlocked: false, passTrialAvailable: false } });
  for (let i = 0; i < 3; i++) await offer();
  assert.equal(toasts[0].actions[0].label, 'trial_support');
});

test('no offer to a supporter, a saved code, a paired device or an answer that failed', async () => {
  for (const opts of [{ feature: { ok: true, unlocked: true } }, { saved: true }, { remote: true }, { feature: null }]) {
    const { offer, toasts } = load(opts);
    for (let i = 0; i < 4; i++) await offer();
    assert.equal(toasts.length, 0, JSON.stringify(opts));
  }
});
