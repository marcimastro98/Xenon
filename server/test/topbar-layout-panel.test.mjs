// Layout mode → "Customize bar" (js/topbar/topbar-layout-panel.js). What a user would
// notice if it broke: no way to open it from the Layout dock, a panel that
// stays on screen after "Done", a list that does not follow the one in
// Settings, or words shown as their translation key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import vm from 'node:vm';
import { appStringsSource } from './i18n-source.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PANEL = read('../js/topbar/topbar-layout-panel.js');
const LOOK_PAGE = read('../js/topbar-look-settings/topbar-look-settings.js');
const LAYOUT = read('../js/dashboard-layout/dashboard-layout.js');
const SETTINGS = read('../js/settings/settings.js');
const INDEX = read('../index.html');
const CSS = read('../components/Topbar/TopbarLayoutPanel.css');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

function loadI18n() {
  const ctx = { window: {}, document: { documentElement: {}, querySelectorAll: () => [] }, localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'en' } };
  vm.createContext(ctx);
  vm.runInContext(appStringsSource() + '\n;globalThis.__i18n = i18n;', ctx);
  return ctx.__i18n;
}

test('the panel loads after the controls it reuses, with its stylesheet', () => {
  const at = (src) => INDEX.indexOf(`src="${src}"`);
  assert.ok(at('js/topbar/topbar-layout-panel.js') > at('js/topbar-look-settings/topbar-look-settings.js'));
  assert.ok(at('js/topbar/topbar-layout-panel.js') > at('js/topbar/topbar-button-options.js'));
  assert.ok(INDEX.includes('href="components/Topbar/TopbarLayoutPanel.css"'));
});

test('the Layout dock opens it, and leaving Layout mode closes it', () => {
  assert.match(LAYOUT, /createDashboardChip\('tbp_open', 'tbp_open', DASHBOARD_LAYOUT_ICONS\.tune, \(\) => window\.TopbarLayoutPanel\.open\(\)\)/);
  assert.match(LAYOUT, /if \(!dashboardLayoutEditing && window\.TopbarLayoutPanel\) window\.TopbarLayoutPanel\.close\(\);/);
});

test('the button list is drawn in Settings and in the panel from one function', () => {
  assert.match(SETTINGS, /\['topbar-actions-editor', 'tbp-actions-editor'\]\.forEach\(renderTopbarActionsEditorIn\)/);
  assert.match(PANEL, /list\('tbp-actions-editor'\)/);
});

test('the look controls can be mounted again elsewhere and are dropped when gone', () => {
  assert.match(LOOK_PAGE, /window\.TopbarLookSettings = \{[^}]*mountInto[^}]*\}/);
  assert.match(LOOK_PAGE, /if \(!mounted\[i\]\[0\]\.isConnected\) mounted\.splice\(i, 1\);/);
  assert.match(PANEL, /mountInto\(built\.presets, 'presets'\)/);
});

test('every listener the panel adds is removed on close', () => {
  assert.match(PANEL, /window\.addEventListener\('keydown', onKey, true\);/);
  const close = PANEL.slice(PANEL.indexOf('function closePanel()'));
  assert.match(close.slice(0, close.indexOf('\n  }\n')), /window\.removeEventListener\('keydown', onKey, true\);/);
});

test('rails are offered only where they exist (Minimal or None, not on a phone)', () => {
  assert.match(PANEL, /classList\.contains\('is-stacked'\)\) return false;/);
  assert.match(PANEL, /layout\.topbarHidden === true\) \|\| hubSettings\.topbarStyle === 'minimal'/);
});

test('words exist in all 11 languages and the panel builds no markup from strings', () => {
  const i18n = loadI18n();
  const keys = new Set();
  for (const m of PANEL.matchAll(/'((?:tbp|tbl|topbar|settings)_[a-z0-9_]+)'/g)) keys.add(m[1]);
  keys.add('tbp_open');
  for (const lang of LANGS) {
    for (const k of keys) {
      assert.equal(typeof i18n[lang][k], 'string', `${lang}.${k}`);
      assert.doesNotMatch(i18n[lang][k], /[–—]/, `${lang}.${k}`);
    }
  }
  assert.doesNotMatch(PANEL, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test('touch targets in the panel are finger-sized, 44px on a phone', () => {
  const touch = CSS.slice(CSS.indexOf('@media (any-pointer: coarse), (max-width: 560px)'));
  for (const what of ['settings-segment-btn', 'island-edit-caret', 'island-edit-eye', 'tbp-close', 'settings-toggle-row']) assert.ok(touch.includes('.' + what), what);
  assert.match(touch, /min-height: 44px/);
  assert.equal(touch.split('@media').length, 2, 'the last word: nothing after it makes a target smaller again');
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\n  \.tbp \{ animation: none; \}/);
});

// 27 Dec 2026: the rails' rows took the Settings page's two columns inside a 400px sheet, and each
// control covered its own name.
test('a row of the panel is one column: the name over its control, never beside it', () => {
  assert.match(CSS, /\.tbp \.settings-row \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  assert.doesNotMatch(PANEL, /tbl-custom-rows/, 'the class that brings the two columns stays in Settings');
});

test('the panel opens as a list of parts, one open at a time', () => {
  assert.match(PANEL, /createElement\('details'\)/);
  assert.match(PANEL, /box\.name = 'tbp-sec';/);
});

test('a part opened below, after a long one was scrolled, shows its name', () => {
  const code = PANEL.slice(PANEL.indexOf('  function section('), PANEL.indexOf('  function closeIcon('));
  const node = () => ({ append() {}, addEventListener(type, fn) { this[type] = fn; } });
  const section = new Function('document', 'text', `${code}; return section;`)({ createElement: node }, node);
  const opened = (box, sheet) => {
    const made = Object.assign(section('title', ''), { open: true, parentElement: { offsetTop: 60, clientHeight: 440, ...sheet }, ...box });
    made.toggle();
    return made.parentElement.scrollTop;
  };
  assert.equal(opened({ offsetTop: 102, offsetHeight: 600 }, { scrollTop: 0 }), 42, 'too long: from its name');
  assert.equal(opened({ offsetTop: 102, offsetHeight: 600 }, { scrollTop: 330 }), 42, 'scrolled past: back to its name');
  assert.equal(opened({ offsetTop: 102, offsetHeight: 200 }, { scrollTop: 0 }), 0, 'it all shows: nothing moves');
});

test('a side holding Settings or Edit dashboard is a switch that stays on and says why', () => {
  assert.match(LOOK_PAGE, /key: 'railRight', label: 'tbl_rail_right', type: 'toggle', on: 'show', off: 'off', note: keeperNote\('right'\)/);
  assert.match(LOOK_PAGE, /input\.disabled = locked;\n\s+input\.checked = locked \|\| l\[row\.key\] === on;/);
});
