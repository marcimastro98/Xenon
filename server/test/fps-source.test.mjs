// The FPS card and the PresentMon row say only what this machine can do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

test('the network reading names the frame-rate reader of this machine', () => {
  const backend = require('../performance/fps-monitor.js').backend;
  const want = { win32: 'presentmon', linux: 'mangohud' }[process.platform] || null;
  assert.equal(backend, want);
  assert.match(read('../system/network-info.js'), /fpsSource: fpsMonitor\.backend \|\| null,/);
});

function cardWith(fpsSource) {
  const attrs = new Set();
  const sub = { hidden: false, dataset: { i18n: 'net_fps_sub' }, textContent: 'Borderless / windowed games' };
  const box = { toggleAttribute: (n, on) => { if (on) attrs.add(n); else attrs.delete(n); }, querySelector: () => sub };
  const val = { textContent: '', closest: () => box };
  const parts = { 'net-fps-value': val };
  const ctx = {
    window: {}, document: {}, t: (k) => `[${k}]`,
    sf: (_root, id) => parts[id] || null, setFill: () => {}, formatBandwidth: () => ({ value: '0', unit: 'bps' }),
  };
  vm.createContext(ctx);
  vm.runInContext(read('../js/system/network.js'), ctx);
  ctx.applyNetworkInto({}, { fps: null, fpsSource });
  return { absent: attrs.has('data-system-card-absent'), sub };
}

test('a Mac has no FPS card; Windows and Linux keep it', () => {
  assert.equal(cardWith(null).absent, true);
  assert.equal(cardWith('presentmon').absent, false);
  assert.equal(cardWith('mangohud').absent, false);
  assert.equal(cardWith(undefined).absent, false, 'an older engine says nothing: the card stays');
});

test('on Linux the card says MangoHud, not Windows window modes', () => {
  assert.equal(cardWith('mangohud').sub.textContent, '[net_fps_sub_mangohud]');
  assert.equal(cardWith('mangohud').sub.dataset.i18n, 'net_fps_sub_mangohud');
  assert.equal(cardWith('presentmon').sub.dataset.i18n, 'net_fps_sub');
});

test('no reader, no "Install PresentMon" in Settings', () => {
  assert.match(read('../js/settings/game-mode.js'), /if \(data\.fpsBackend === null\) \{ row\.hidden = true; return; \}/);
  assert.match(read('../components/DashboardLayout/DashboardLayout.css'), /\[data-system-card-absent\] \{/);
});
