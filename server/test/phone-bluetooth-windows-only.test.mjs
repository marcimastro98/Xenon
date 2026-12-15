// The phone read over Bluetooth is declared on Windows only (SUPPORTED_PLATFORMS in
// transfer/phone.js). Elsewhere its Settings block and its widget are not offered, so a Mac
// never shows a switch that can only answer "not on this system"; the paired-device access
// on the same page stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync as readFileSyncRaw } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';
import { engineSource } from './engine-source.mjs';

const readFileSync = (p) => readFileSyncRaw(p, 'utf8').replace(/\r\n/g, '\n');
const src = (p) => readFileSync(new URL('../' + p, import.meta.url));
const GATE = src('js/settings/platform-usage.js');

function settingsPage(platform) {
  const { document } = makeDom();
  const content = document.createElement('div');
  const group = (id) => {
    const box = document.createElement('div');
    box.className = 'settings-group';
    box.dataset.settingsCat = 'phone';
    if (id) {
      const row = document.createElement('label');
      row.id = id;
      box.appendChild(row);
    }
    content.appendChild(box);
    return box;
  };
  const bluetooth = group('settings-phone-row');
  const pairing = group(null);
  document.body.appendChild(content);
  const ctx = { document, window: {}, t: () => '', syncAudioCommsControl: () => {}, syncSwipeHomeControl: () => {} };
  vm.createContext(ctx);
  vm.runInContext(GATE + '\napplyPlatformGating(' + JSON.stringify(platform) + ');', ctx);
  return { bluetooth, pairing };
}

test('the server declares the Bluetooth phone on Windows only, which the client gates assume', () => {
  const phone = engineSource('server/transfer/phone.js');
  assert.match(phone, /const SUPPORTED_PLATFORMS = new Set\(\['win32'\]\);/,
    'a platform added here must also come off the gates in platform-usage.js and dashboard-palette.js');
});

for (const platform of ['darwin', 'linux']) {
  test(`on ${platform} the Bluetooth block goes and the paired-device access stays`, () => {
    const { bluetooth, pairing } = settingsPage(platform);
    assert.equal(bluetooth.hidden, true);
    assert.equal(bluetooth.dataset.unavailable, '1', 'the category switch must not show it again');
    assert.notEqual(pairing.dataset.unavailable, '1');
  });
}

test('on Windows the Bluetooth block is offered', () => {
  const { bluetooth } = settingsPage('win32');
  assert.notEqual(bluetooth.dataset.unavailable, '1');
});

test('the widget list offers the phone widget only where it can work', () => {
  const palette = src('js/grid/dashboard-palette.js');
  assert.match(palette, /const WINDOWS_ONLY = new Set\(\['secondscreen', 'phone'\]\);/);
  assert.match(palette, /builtins = builtins\.filter\(b => offered\(b\.id\)\);/);
  assert.match(palette, /\.filter\(\(m\) => !\(m\.id === 'remote' && !remoteConfigured\(\)\) && offered\(m\.id\)\);/);
});
