import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { makeDom, settle, windowKeys } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(HERE, '..', 'js', name), 'utf8');
const SRC = read('dialog-focus.js') + read('presets/preset-share.js');
const { decodePreset } = createRequire(import.meta.url)('../js/presets/preset-share.js');

// A code made on the dashboard says which Xenon made it, as the backup and Bit's codes do:
// it used to read a window.APP_VERSION no script sets, so every one carried ''.
function rig(answer) {
  const { document, descendants, matches } = makeDom();
  document.readyState = 'complete';
  const copied = [];
  const window = { location: { origin: 'http://127.0.0.1:3030', hash: '', pathname: '/', search: '' }, ShareCard: { open() {} } };
  windowKeys(window);
  const fetch = async (url) => {
    if (url !== '/version') throw new Error('unexpected ' + url);
    if (!answer) throw new Error('offline');
    return { ok: true, json: async () => answer };
  };
  vm.runInNewContext(SRC, {
    window, document, location: window.location, history: { replaceState() {} }, fetch,
    navigator: { clipboard: { writeText: async (text) => { copied.push(text); } } },
    TextEncoder, TextDecoder, btoa, atob, URL, setTimeout, clearTimeout, console,
  });
  const all = (selector) => descendants(document.body).filter((n) => matches(n, selector));
  return { all, copied, share: window.PresetShare };
}

async function sharedThemeVersion(answer) {
  const r = rig(answer);
  await settle();
  await r.share.exportTheme();
  await settle();
  r.all('.settings-btn').find((k) => k.textContent === 'Copy link').click();
  await settle();
  const link = r.copied.find((t) => t.includes('#preset='));
  return decodePreset(link.slice(link.indexOf('#preset=') + 8)).appVersion;
}

test('a code made here carries the running Xenon version', async () => {
  assert.equal(await sharedThemeVersion({ version: '5.3.2', platform: 'darwin' }), '5.3.2');
});

test('without an answer from the engine the code is still made, with no version', async () => {
  assert.equal(await sharedThemeVersion(null), '');
  assert.equal(await sharedThemeVersion({ version: 42 }), '');
});
