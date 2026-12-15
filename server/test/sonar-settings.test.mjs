// Settings → Streaming → SteelSeries Sonar (js/settings/sonar-settings.js), run on a small fake DOM.
//
// Found on the real PC (GG 125): with Settings open, its status line flipped between
// "Connecting to Sonar…" and the real state twice a second, also with the switch off. Settings
// calls sync() each time it draws its values; sync() flushed the settings to the engine, the save
// came back as a settings push, Settings drew its values again, and so on: a POST /settings (a
// write of settings.json) and a read of Sonar every half second for as long as Settings was open.
// Then the verifier found the read path could paint an answer meant for the other switch position,
// say "not answering" with the switch off, and wait forever on a request that never came back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const M = require('../js/audio/sonar-model.js');
const SOURCE = readFileSync(new URL('../js/settings/sonar-settings.js', import.meta.url), 'utf8');

class FakeElement {
  constructor(tag) {
    Object.assign(this, { tag, children: [], parentElement: null, dataset: {}, attrs: {}, listeners: {}, hidden: false, className: '', id: '', textContent: '', checked: false, disabled: false });
  }
  append(...nodes) { for (const n of nodes) { n.parentElement = this; this.children.push(n); } }
  after(node) { const p = this.parentElement; node.parentElement = p; p.children.splice(p.children.indexOf(this) + 1, 0, node); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  closest(sel) { let n = this; while (n && !n.matches(sel)) n = n.parentElement; return n; }
  matches(sel) {
    if (sel.startsWith('.')) return this.className.split(' ').includes(sel.slice(1));
    const role = /^\[data-role="(.+)"\]$/.exec(sel);
    return !!role && this.dataset.role === role[1];
  }
  *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
  querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
}

function page({ enabled, answers }) {
  const root = new FakeElement('body');
  const wlGroup = new FakeElement('div'); wlGroup.className = 'settings-group';
  const wlBox = new FakeElement('input'); wlBox.id = 'settings-wavelink-enabled';
  wlGroup.append(wlBox); root.append(wlGroup);
  const calls = { flush: 0, save: 0, state: 0 };
  const box = {
    hubSettings: { sonar: { enabled } },
    normalizeSettings: (s) => s,
    saveHubSettings: () => { calls.save += 1; },
    flushHubSettingsToServer: async () => { calls.flush += 1; },
    // An answer is a state, `null` (no JSON), a function (a request held until the test lets it go) or an Error.
    fetchWithDeadline: async (path, ms) => {
      assert.equal(path, '/api/sonar/state');
      assert.ok(Number.isFinite(ms) && ms > 0, 'every state request has a deadline');
      calls.state += 1;
      let said = answers.shift();
      if (typeof said === 'function') said = await new Promise(said);
      if (said instanceof Error) throw said;
      return { json: async () => { if (said === null) throw new SyntaxError('not JSON'); return said; } };
    },
    makeEl: (tag, cls, text) => { const n = new FakeElement(tag); n.className = cls || ''; if (text) n.textContent = text; return n; },
    document: {
      getElementById: (id) => { for (const n of root.walk()) if (n.id === id) return n; return null; },
      querySelector: (sel) => root.querySelector(sel),
    },
  };
  box.window = box;
  box.SonarModel = M;
  box.t = (k) => k;
  vm.runInNewContext(SOURCE, box);
  const status = () => box.document.getElementById('settings-sonar-status');
  const settle = () => new Promise((done) => setImmediate(done));
  return { box, calls, status, settle };
}

const connected = { enabled: true, connected: true, mode: 'classic', channels: [], chatMix: { available: true, balance: 0, state: 'enabled' }, installed: true };
const off = { enabled: false, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' }, installed: true };

test('drawing Settings again never saves the settings: no loop through the settings push', async () => {
  const { box, calls, settle } = page({ enabled: true, answers: [connected, connected, connected] });
  for (let i = 0; i < 3; i += 1) { box.SonarSettings.sync(); await settle(); }
  assert.equal(calls.flush, 0, 'a redraw only reads the state');
  assert.equal(calls.save, 0);
  assert.equal(calls.state, 3);
});

test('a redraw keeps the line it has instead of flashing "Connecting"', async () => {
  const { box, status, settle } = page({ enabled: true, answers: [connected, connected] });
  box.SonarSettings.sync(); await settle();
  assert.equal(status().textContent, 'sonar_state_connected_classic');
  box.SonarSettings.sync();
  assert.equal(status().textContent, 'sonar_state_connected_classic', 'no loading text while the answer is on its way');
});

test('switch off: the line never says it is connecting', async () => {
  const { box, status, settle } = page({ enabled: false, answers: [off] });
  box.SonarSettings.sync();
  assert.ok(status().hidden || status().textContent === '', 'nothing to say before the answer');
  await settle();
  assert.ok(status().hidden, 'nothing to say after it');
});

test('the switch and "Check again" do send the settings first, so the engine reads the new value', async () => {
  const { box, calls, settle } = page({ enabled: false, answers: [off, connected, connected] });
  box.SonarSettings.sync(); await settle();
  const toggle = box.document.getElementById('settings-sonar-enabled');
  toggle.checked = true;
  toggle.listeners.change();
  await settle();
  assert.equal(calls.save, 1);
  assert.equal(calls.flush, 1);
  assert.equal(box.hubSettings.sonar.enabled, true);
  box.document.querySelector('[data-role="sonar-check"]').listeners.click();
  await settle();
  assert.equal(calls.flush, 2);
});

const unavailable = { enabled: true, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' }, error: 'sonar_unavailable', installed: true };

test('an answer asked with the switch on is not painted once the switch is off', async () => {
  let release;
  const held = (done) => { release = () => done(unavailable); };
  const { box, status, settle } = page({ enabled: true, answers: [held, off, off] });
  box.SonarSettings.sync();                       // a redraw asks; the engine is slow
  const toggle = box.document.getElementById('settings-sonar-enabled');
  toggle.checked = false;
  toggle.listeners.change();                      // the person turns it off
  await settle(); await settle();
  box.SonarSettings.sync();                       // the settings push draws Settings again
  await settle();
  release();                                      // the slow answer, from when it was on, comes in
  await settle(); await settle();
  assert.ok(status().hidden, 'the line stays empty with the switch off: ' + status().textContent);
});

test('no answer (engine restarting, phone lost the link): "not answering" only while the switch is on', async () => {
  for (const [enabled, failure] of [[false, null], [false, new Error('aborted')], [true, null], [true, new Error('aborted')]]) {
    const { box, status, settle } = page({ enabled, answers: [failure] });
    box.SonarSettings.sync();
    await settle(); await settle();
    if (enabled) assert.equal(status().textContent, 'sonar_state_unavailable', String(failure));
    else assert.ok(status().hidden, 'switch off, ' + String(failure) + ': ' + status().textContent);
  }
});

test('a request that ran out of time does not stop the next redraw from asking', async () => {
  const { box, calls, status, settle } = page({ enabled: true, answers: [new Error('aborted'), connected] });
  box.SonarSettings.sync();
  await settle(); await settle();
  box.SonarSettings.sync();
  await settle(); await settle();
  assert.equal(calls.state, 2);
  assert.equal(status().textContent, 'sonar_state_connected_classic');
});

// Round 2: on then off within one save, with a slow answer from the engine that still had "on".
test('an answer for the other switch position is never painted, whenever it was asked', async () => {
  let release;
  const held = (done) => { release = () => done(unavailable); };
  const { box, status, settle } = page({ enabled: false, answers: [off, held, off] });
  box.SonarSettings.sync(); await settle(); await settle();   // Settings open, switch off
  const toggle = box.document.getElementById('settings-sonar-enabled');
  toggle.checked = true; toggle.listeners.change();   // on: its check flushes, then asks
  toggle.checked = false; toggle.listeners.change();  // off before that answer: the same check
  await settle(); await settle();
  box.SonarSettings.sync();                           // the "off" save comes back and redraws
  await settle();
  release();                                          // the engine's answer, still "on"
  await settle(); await settle();
  assert.ok(status().hidden, 'switch off, the line stays empty: ' + status().textContent);
});
