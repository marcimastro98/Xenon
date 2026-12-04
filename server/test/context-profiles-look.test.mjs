// A context profile with a Style gives back, when its activity ends, the look it found: the whole
// look, every colour and the animated background included. A look never saved as a card used to come
// back as its base style's stock look, so the end of a game took the person's own background with it
// (found while answering a bug report, 4 Dec 2026). The gallery and the profiles run here together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(SERVER, 'js', p), 'utf8');

const STOCK = { styleMode: 'liquid', accent: '#6ee787', bgCustom: { enabled: false, code: '' } };
const MINE = { enabled: true, code: 'function draw(ctx){ctx.fillRect(0,0,1,1);}' };

function world(look, cards = []) {
  let onActivity = null;
  const timers = [];
  const ctx = {
    hubSettings: {
      ...look, customThemes: cards,
      contextProfiles: { enabled: true, revertOnExit: true, map: { gaming: { page: '', lighting: '', deck: '', style: 'retro' } } },
    },
    BUILTIN_THEMES: [{ id: 'liquid', skin: 'liquid', accent: '#6ee787' }, { id: 'retro', skin: 'retro', accent: '#f5c518' }],
    THEME_SETTING_KEYS: ['styleMode', 'accent', 'bgCustom'],
    DEFAULT_HUB_SETTINGS: STOCK,
    TopbarLook: require('../js/topbar/topbar-look.js'),
    normalizeSettings: (s) => s,
    normalizeHex: (v) => String(v || '').toLowerCase(),
    saveHubSettings() {}, applyHubSettings() {}, renderSettingsModal() {}, setSettingsStatus() {},
    PerfMode: { onActivityChange: (fn) => { onActivity = fn; }, activity: () => 'other' },
    document: { readyState: 'complete' },
    structuredClone,
    setTimeout: (fn) => timers.push(fn), clearTimeout: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('settings/theme-gallery.js'), ctx);
  vm.runInContext(read('grid/context-profiles.js'), ctx);
  return {
    ctx,
    async game() { await onActivity('gaming'); },
    async gameOver() { await onActivity('other'); while (timers.length) timers.shift()(); },
  };
}

test('a look never saved as a card comes back whole when the game ends, its background included', async () => {
  const w = world({ styleMode: 'liquid', accent: '#ff3366', bgCustom: MINE });
  await w.game();
  assert.equal(w.ctx.hubSettings.styleMode, 'retro', 'the profile puts its style on');
  assert.equal(w.ctx.hubSettings.bgCustom.enabled, false);
  await w.gameOver();
  assert.equal(w.ctx.hubSettings.styleMode, 'liquid');
  assert.equal(w.ctx.hubSettings.accent, '#ff3366');
  assert.deepEqual({ ...w.ctx.hubSettings.bgCustom }, MINE, 'the animated background came back');
});

test('a saved theme in use comes back as it was', async () => {
  const card = { id: 'ct_mine', name: 'Mine', styleMode: 'liquid', accent: '#3366ff', bgCustom: MINE };
  const w = world({ styleMode: 'liquid', accent: '#3366ff', bgCustom: MINE }, [card]);
  await w.game();
  await w.gameOver();
  assert.equal(w.ctx.findActiveThemeId(), 'ct_mine');
  assert.deepEqual({ ...w.ctx.hubSettings.bgCustom }, MINE);
});

test('a style the person picks during the game stays when it ends', async () => {
  const w = world({ styleMode: 'liquid', accent: '#ff3366', bgCustom: MINE });
  await w.game();
  w.ctx.applyThemeById('liquid');
  await w.gameOver();
  assert.equal(w.ctx.hubSettings.accent, '#6ee787', 'their own pick, not the look from before the game');
});
