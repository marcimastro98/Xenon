// The System tile's FPS card and the Settings row say only what this machine can do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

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

test('a card for a reader this machine has not got is not drawn', () => {
  assert.match(read('../components/DashboardLayout/DashboardLayout.css'), /\[data-system-card-absent\] \{/);
});

// On Windows the FPS wait for one key, in Settings, Performance: the card offers the way there.
function realCard({ remote = false } = {}) {
  const { document } = makeDom();
  const box = document.createElement('div');
  box.setAttribute('data-system-card', 'fps');
  const make = (cls, to = box) => { const n = document.createElement('div'); n.className = cls; to.appendChild(n); return n; };
  const tag = make('stat-na', make('stat-head'));
  const value = make('stat-value');
  const sub = make('stat-sub');
  sub.dataset.i18n = 'net_fps_sub';
  const opened = [];
  const ctx = {
    window: { __xenonRemote: remote, t: (k) => `[${k}]` }, document, t: (k) => `[${k}]`,
    makeEl: (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; },
    openSettingsCategory: (cat) => opened.push(cat),
    sf: (_root, id) => ({ 'net-fps-value': value, 'net-fps-tag': tag })[id] || null, setFill: () => {}, formatBandwidth: () => ({ value: '0', unit: 'bps' }),
  };
  vm.createContext(ctx);
  vm.runInContext(read('../js/system/sensor-access.js'), ctx);
  vm.runInContext(read('../js/system/network.js'), ctx);
  return { sub, tag, opened, show: (data) => ctx.applyNetworkInto({}, { fps: null, fpsSource: 'presentmon', ...data }), key: () => box.querySelector('.stat-key'), keys: () => box.querySelectorAll('.stat-key').length };
}

test('while the FPS are off the card says how to turn them on, and stops once they are', () => {
  const card = realCard();
  card.show({ fpsSetup: false });
  assert.equal(card.key(), null);
  assert.deepEqual([card.tag.hidden, card.sub.hidden], [false, false]);

  card.show({ fpsSetup: true });
  assert.equal(card.key().hidden, false);
  assert.deepEqual([card.tag.hidden, card.sub.hidden], [true, true], 'the key stands in for "N/A"');
  assert.equal(card.key().dataset.i18n, 'sensors_turn_on', 'follows a change of language');
  assert.equal(card.key().getAttribute('aria-label'), '[fps_turn_on]', 'said with its subject to who cannot see the card');
  card.key().click();
  assert.deepEqual(card.opened, ['performance']);

  card.show({ fpsSetup: true });
  assert.equal(card.keys(), 1, 'made once');
  card.show({ fpsSetup: false });
  assert.equal(card.key().hidden, true);
  assert.deepEqual([card.tag.hidden, card.sub.hidden], [false, false]);
  card.show({ fps: 120, fpsSetup: true });
  assert.equal(card.key().hidden, true, 'a frame rate that reads needs no key');
  assert.deepEqual([card.tag.hidden, card.sub.hidden], [true, true]);
});

test('a phone keeps the plain card: Windows asks on the PC', () => {
  const card = realCard({ remote: true });
  card.show({ fpsSetup: true });
  assert.equal(card.key(), null);
  assert.deepEqual([card.tag.hidden, card.sub.hidden], [false, false]);
});

test('"to be turned on" is only what the key can put right', () => {
  const { fpsBlocked, canTurnOn } = require('../performance/fps-blocked.js');
  const win = (available) => ({ backend: 'presentmon', isAvailable: () => available });
  assert.deepEqual(fpsBlocked(win(false), () => 'rights'), { reader: false }, 'the missing reader comes first');
  assert.deepEqual(fpsBlocked(win(true), () => 'rights'), { access: 'rights' });
  assert.deepEqual(fpsBlocked(win(true), () => 'signin'), { access: 'signin' });
  assert.equal(fpsBlocked(win(true), () => null), null);
  assert.equal(fpsBlocked(win(true), () => { throw new Error('x'); }), null, 'not known is not a problem to show');
  assert.equal(fpsBlocked({}, () => null), null, 'a reader that cannot say is not a missing one');

  assert.equal(canTurnOn(win(false), () => null), true);
  assert.equal(canTurnOn(win(true), () => 'rights'), true);
  assert.equal(canTurnOn(win(true), () => 'signin'), false, 'only a restart of the PC does it');
  assert.equal(canTurnOn(win(true), () => null), false);
  assert.equal(canTurnOn({ backend: 'mangohud', isAvailable: () => false }, () => null), false, 'Linux: MangoHud comes from the distro');
  assert.equal(canTurnOn({ backend: null, isAvailable: () => false }, () => null), false, 'a Mac has no reader');
  assert.match(read('../system/network-info.js'), /fpsSetup: canTurnOn\(/);
});

// Settings, Performance: the MangoHud row, on Linux only. On Windows the page's one key
// (js/system/sensor-access.js) covers the reader too.
async function mangoRow(status) {
  const node = () => ({ hidden: true, textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const els = { 'settings-gamemode-install-row': node(), 'settings-gamemode-note': node() };
  const synced = [];
  const ctx = {
    SERVER: '', $: (id) => els[id] || null, t: (k) => `[${k}]`, apiJson: async () => status,
    window: { PerfHudRtss: { sync: (r) => synced.push(r) } },
  };
  vm.createContext(ctx);
  vm.runInContext(read('../js/settings/game-mode.js'), ctx);
  await ctx.refreshGameModeStatus();
  return { hidden: els['settings-gamemode-install-row'].hidden, note: els['settings-gamemode-note'], synced };
}

test('the MangoHud row says whether it is there, and only Linux has it', async () => {
  const ready = await mangoRow({ fpsBackend: 'mangohud', fpsAvailable: true, rtss: null });
  assert.equal(ready.hidden, false, 'it stays: a game still has to be started with it');
  assert.equal(ready.note.attrs['data-i18n'], 'settings_gamemode_mangohud_ready');
  assert.deepEqual(ready.synced, [null]);
  const missing = await mangoRow({ fpsBackend: 'mangohud', fpsAvailable: false });
  assert.equal(missing.note.textContent, '[settings_gamemode_mangohud_missing]');
  for (const status of [{ fpsBackend: 'presentmon', fpsAvailable: false }, { fpsBackend: null }, null]) {
    assert.equal((await mangoRow(status)).hidden, true, JSON.stringify(status));
  }
});
