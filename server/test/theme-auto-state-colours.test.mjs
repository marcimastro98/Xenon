// Auto light/dark keeps following the OS after the user picks their own state
// colours (success / warning / danger / info). Before, any colour edit turned
// Auto's palette off, so the dashboard stayed on the tone it had (GitHub #160).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const ThemeTokens = require('../js/look/theme-tokens.js');
const ThemePalette = require('../js/look/theme-palette.js');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('on Auto the neutral palette flips with the OS and the state colours stay the user\'s', () => {
  const s = { appearance: 'auto', autoPalette: true, contrastGuard: false, accent: '#3366ff', successColor: '#ff00aa', infoColor: '#00aaff' };
  const light = ThemeTokens.derivePalette(s, { resolve: () => 'light' });
  const dark = ThemeTokens.derivePalette(s, { resolve: () => 'dark' });
  assert.equal(light.tone, 'light');
  assert.equal(dark.tone, 'dark');
  for (const p of [light, dark]) {
    assert.equal(p.success, '#ff00aa');
    assert.equal(p.info, '#00aaff');
  }
  assert.equal(light.warning, ThemePalette.STATE.light.warning, 'an untouched role keeps the tone default');
  assert.equal(dark.warning, ThemePalette.STATE.dark.warning);
});

function settingsPage(initial) {
  const ctx = {
    hubSettings: initial,
    _osPrefersDark: true,
    ThemePalette,
    SETTINGS_PRESETS: [],
    normalizeHex: ThemePalette.normalizeHex,
    normalizeSettings: (v) => ({ ...v }),
    saveHubSettings() {}, applyHubSettings() {}, syncSettingsControls() {},
    renderThemeGallery() {}, renderSettingsModal() {}, setSettingsStatus() {}, refreshOsTheme() {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('../js/settings/appearance.js'), ctx);
  vm.runInContext(read('../js/settings/colors.js'), ctx);
  return ctx;
}

test('editing a state colour or the accent leaves Auto on; any other role turns it off', () => {
  const page = settingsPage({ appearance: 'auto', autoPalette: true });
  for (const key of ['successColor', 'warningColor', 'dangerColor', 'infoColor', 'accent']) {
    page.updateSettingsColor(key, '#ff00aa');
    assert.equal(page.hubSettings.autoPalette, true, key);
  }
  page.clearSettingsColor('dangerColor');
  assert.equal(page.hubSettings.autoPalette, true, 'resetting a state colour keeps Auto too');
  page.updateSettingsColor('background', '#102030');
  assert.equal(page.hubSettings.autoPalette, false);
  page.updateSettingsColor('successColor', '#00ff00');
  assert.equal(page.hubSettings.autoPalette, false, 'a frozen palette stays frozen');
});

// What a 5.2.0 accent or state-colour edit left behind: Auto chosen, its palette off,
// one tone's stock colours frozen in the neutral roles (GitHub #160, second report).
const left52 = (tone, extra = {}) => {
  const s = ThemePalette.STOCK[tone];
  return { appearance: 'auto', autoPalette: false, paletteVariants: null, background: s.background, surface: s.surface,
    surfaceAlt: s.surfaceAlt, controlColor: s.controlColor, text: s.text, successColor: '#ff00aa', ...extra };
};

test('the palette a 5.2.0 colour edit froze on Auto reads as Auto again, on both sides', () => {
  const { normalizeHubLook } = require('../settings/normalize-look.js');
  for (const tone of ['dark', 'light']) {
    assert.equal(ThemePalette.autoPaletteOn(left52(tone)), true, tone);
    assert.equal(normalizeHubLook(left52(tone)).autoPalette, true, `server, ${tone}`);
  }
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { background: '#070808'.toUpperCase() })), true, 'hex case does not matter');
  assert.match(read('../js/settings/normalize-settings.js'), /autoPalette: ThemePalette\.autoPaletteOn\(value\),/);
  assert.match(read('../js/settings/normalize-look.js'), /autoPalette: ThemePalette\.autoPaletteOn\(raw\),/);
});

test('a palette with any colour of the user\'s own stays fixed', () => {
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { background: '#102030' })), false, 'own background');
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { mutedText: '#888888' })), false, 'own muted text');
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { text: ThemePalette.STOCK.light.text })), false, 'tones mixed');
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { paletteVariants: { light: { background: '#ffffff' } } })), false, 'own halves');
  assert.equal(ThemePalette.autoPaletteOn(left52('dark', { appearance: 'dark' })), false, 'Dark chosen');
  assert.equal(ThemePalette.autoPaletteOn({ appearance: 'auto' }), true, 'a save older than the flag');
  assert.equal(ThemePalette.autoPaletteOn({ appearance: 'light', autoPalette: true }), true, 'an explicit on stays on');
});

test('Settings says when Auto cannot switch the colours, and stops once Auto follows again', () => {
  const nodes = {};
  const seg = { after(n) { nodes[n.id] = n; } };
  const group = { classList: { toggle() {} } };
  const ctx = {
    hubSettings: left52('dark', { background: '#102030' }),
    t: (k) => `[${k}]`,
    $: () => null,
    renderThemeGallery() {},
    document: {
      querySelector: (sel) => (sel === '.settings-appearance-seg' ? seg : sel === '.settings-theme-group' ? group : null),
      getElementById: (id) => nodes[id] || null,
      createElement: () => ({ hidden: false, setAttribute(k, v) { this[k] = v; } }),
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('../js/settings/appearance.js'), ctx);
  // The note lives with the rest of the Light, Dark and Auto group, synced with the style mode.
  ctx.syncStyleModeControls();
  const note = nodes['settings-auto-fixed-note'];
  assert.equal(note.hidden, false);
  assert.equal(note.textContent, '[settings_auto_fixed_note]');
  for (const patch of [{ autoPalette: true }, { appearance: 'dark' }, { styleMode: 'retro' }, { paletteVariants: { light: { background: '#ffffff' } } }]) {
    ctx.hubSettings = { ...left52('dark', { background: '#102030' }), ...patch };
    ctx.syncStyleModeControls();
    assert.equal(note.hidden, true, JSON.stringify(patch));
  }
  const controls = read('../js/settings/controls.js');
  const sync = controls.slice(controls.indexOf('function syncSettingsControls()'));
  assert.match(sync.slice(0, sync.indexOf('\n}\n')), /syncStyleModeControls\(\);/, 'every sync of Settings reaches the note');
});

test('choosing Auto again turns it back on and keeps the state colours', () => {
  const page = settingsPage({ appearance: 'dark', autoPalette: false, background: '#102030', successColor: '#ff00aa', mutedText: '#888888' });
  page.setAppearance('auto');
  assert.equal(page.hubSettings.autoPalette, true);
  assert.equal(page.hubSettings.successColor, '#ff00aa');
  assert.equal(page.hubSettings.mutedText, null, 'neutral roles still reset to the stock start');
});
