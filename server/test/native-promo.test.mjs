// The "Try the native app" promo (js/native-bridge.js initNativePromo) is offered only where its
// installer runs: GET /api/native/status says so with `offered`, Windows only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { browserSource } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const { branches } = require('../updates/routes.js');

test('native status: the install is offered only on Windows, where its installer runs', async () => {
  let body = null;
  await branches['GET /api/native/status']({}, {}, { json: (b) => { body = b; }, err500: (m) => assert.fail(m) });
  assert.equal(body.offered, process.platform === 'win32');
  assert.equal(typeof body.installed, 'boolean');
});

test('native promo: never shown inside the app, its menu window included, nor where nothing installs', () => {
  const src = browserSource('server/js/native-bridge.js');
  const fn = src.slice(src.indexOf('async function initNativePromo'), src.indexOf('chip.hidden = false'));
  assert.match(fn, /window\.__XENON_LAYER_SHELL__ === true\) return;/);
  assert.match(fn, /window\.__XENON_NATIVE__ === true/);
  assert.match(fn, /status\.offered === false\) return;/);
});
