// The round Xenon button over an app that covers the dashboard: its switch in Settings → General and
// the word to the app (js/settings/native-shell.js, js/native-bridge.js). What covers what is the app's
// (apps/native/src-tauri/src/layers/return_button.rs, with its own tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const BRIDGE = read('../js/native-bridge.js');
const SHELL = read('../js/settings/native-shell.js');
const cut = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

function bridge(caps, isNative = true) {
  const due = [];
  const location = { sent: [], set href(url) { this.sent.push(url); } };
  const ctx = vm.createContext({
    isNative, afterLoad: (fn) => fn(), setTimeout: (fn) => due.push(fn),
    window: { location, __XENON_NATIVE_CAPS__: caps },
  });
  vm.runInContext(cut(BRIDGE, 'const switchesToTell = [];', '  // During the user\'s own Windows Remote Desktop') + ';this.shellSwitch = shellSwitch;', ctx);
  const set = ctx.shellSwitch('returnButton', 'cover-on', 'cover-off');
  return { set, other: ctx.shellSwitch('rdpToggle', 'rdp-on', 'rdp-off'), sent: location.sent, pass: () => { for (const fn of due.splice(0)) fn(); } };
}

test('the app hears the latest state once, after the page has loaded', () => {
  const b = bridge({ returnButton: true });
  b.set(true);
  b.set(false);
  b.set(true);
  assert.deepEqual(b.sent, [], 'a signal during the load would cancel it');
  b.pass();
  assert.deepEqual(b.sent, ['xenon-home:cover-on']);
  b.set(true);
  b.pass();
  assert.equal(b.sent.length, 1, 'nothing new to say');
  b.set(false);
  b.pass();
  assert.deepEqual(b.sent, ['xenon-home:cover-on', 'xenon-home:cover-off']);
});

test('two switches told at start go one after the other: together the first would be lost', () => {
  const b = bridge({ returnButton: true, rdpToggle: true });
  b.set(true);
  b.other(false);
  b.pass();
  assert.deepEqual(b.sent, ['xenon-home:cover-on']);
  b.pass();
  assert.deepEqual(b.sent, ['xenon-home:cover-on', 'xenon-home:rdp-off']);
  b.pass();
  assert.equal(b.sent.length, 2);
});

test('an app that does not know the switch is never told: it would go to the desktop', () => {
  for (const b of [bridge({}), bridge(undefined), bridge({ returnButton: false }), bridge({ returnButton: true }, false)]) {
    b.set(true);
    b.pass();
    assert.deepEqual(b.sent, []);
  }
});

function row(returnButton, coverButton, isNative = true) {
  const hint = { dataset: {} };
  const nodes = { 'settings-cover-button-row': { style: {}, querySelector: () => hint }, 'settings-cover-button': {} };
  const told = [];
  const ctx = vm.createContext({
    $: (id) => nodes[id], t: (key) => key, hubSettings: { coverButton }, normalizeSettings: (s) => s,
    saveHubSettings: () => told.push('saved'),
    window: { __XENON_NATIVE_CAPS__: { returnButton }, XenonNative: { isNative, setCoverButton: (on) => told.push(on) } },
  });
  vm.runInContext(cut(SHELL, 'function syncSwipeHomeControl', '\nfunction updateSwipeHomeGesture'), ctx);
  ctx.syncSwipeHomeControl();
  const check = nodes['settings-cover-button'];
  return { ctx, check, told, shown: nodes['settings-cover-button-row'].style.display !== 'none', hint: hint.textContent };
}

test('the switch is there where the app can do it, off until it is turned on', () => {
  const r = row(true, undefined);
  assert.ok(r.shown);
  assert.equal(r.check.checked, false);
  assert.equal(r.check.disabled, false);
  assert.equal(r.hint, 'settings_cover_button_hint');
  r.check.checked = true;
  r.check.onchange();
  assert.equal(r.ctx.hubSettings.coverButton, true);
  assert.deepEqual(r.told, [false, 'saved', true]);
});

test('on Wayland it says why not; in a browser or an older app there is no row', () => {
  const r = row(false, true);
  assert.ok(r.shown);
  assert.equal(r.check.disabled, true);
  assert.equal(r.check.checked, false, 'it does nothing here, whatever another PC chose');
  assert.equal(r.hint, 'settings_cover_button_no');
  assert.equal(row(undefined, true).shown, false);
  assert.equal(row(true, true, false).shown, false);
});
