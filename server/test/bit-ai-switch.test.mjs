// The one switch for Bit and the AI (settings.bitAi, 30 Nov 2026): off, the server has no Bit to give
// (its routes answer bit_off, GET /api/bit says off so every Bit of the page goes), holds Bit's own
// notes and Sparks cards but not the news, listens for no wake word, keeps no pet, answers no AI
// request; the page hides what talks or shows Bit, and the chat tile says how to turn them on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { hub } = require('../settings/current.js');
const { createRoutes } = require('../bit/handlers.js');
const { createBitMessages } = require('../ai/bit-messages.js');
const { wakeWordWanted } = require('../ai/wake-word-wanted.js');
const { vitalsPetCfg } = require('../vitals/pet-config.js');
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];
const KEYS = ['bitai_label', 'bitai_hint', 'bitai_off_title', 'bitai_off_line', 'bitai_on_btn', 'bitai_skip', 'bitai_off_toast'];

/** Runs fn with hub.settings set to `settings`, then puts the old ones back. */
function withHub(settings, fn) {
  const before = hub.settings;
  hub.settings = settings;
  try { return fn(); } finally { hub.settings = before; }
}

test('Bit\'s routes answer bit_off while the switch is off, and GET /api/bit says off', async () => {
  const settings = { bitAi: false };
  let reached = 0;
  const store = { onDisk: () => { reached++; return true; }, ready: async () => { reached++; return {}; } };
  const routes = createRoutes({ store, hatch: { hatch: async () => { reached++; return {}; } }, founder: async () => false, settings: () => settings });
  const call = async (key) => {
    const out = [];
    await routes[key]({}, {}, { json: (v) => out.push(v), readBody: async () => '{}' }, {});
    return out[0];
  };
  assert.deepEqual(await call('GET /api/bit'), { ok: false, error: 'bit_off', bit: { ok: false, off: true } });
  for (const key of Object.keys(routes).filter((k) => k !== 'GET /api/bit')) {
    assert.deepEqual(await call(key), { ok: false, error: 'bit_off' }, key);
  }
  assert.equal(reached, 0, 'nothing of Bit is read or made while off');
  settings.bitAi = true;
  await call('GET /api/bit').catch(() => {});
  assert.ok(reached > 0, 'on again, the routes run');
});

test('off, Bit\'s own notes and Sparks cards wait; the news and drops still come', async () => {
  const settings = { bitAi: false };
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bit-ai-off-'));
  const inbox = createBitMessages({ file: path.join(dir, 'm.json'), settings: () => settings, log: { warn() {} } });
  await inbox.post({ messages: [
    { id: 'bit:hello', kind: 'bit', title: 'Bit says hi' },
    { id: 'sparks:low', kind: 'sparks', title: 'Sparks' },
  ] });
  assert.equal((await inbox.view()).next, null, 'Bit and Sparks wait');
  await inbox.post({ messages: [{ id: 'hub:news', kind: 'hub', title: 'News' }] });
  assert.equal((await inbox.view()).next.id, 'hub:news', 'the news is not Bit');
  await inbox.read('hub:news');
  settings.bitAi = true;
  assert.ok(['bit:hello', 'sparks:low'].includes((await inbox.view()).next?.id), 'on again, they come back');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('off: no wake word, no pet', () => {
  withHub({ bitAi: false, aiWakeWord: true, vitals: { enabled: true, pet: { enabled: true } } }, () => {
    assert.equal(wakeWordWanted(), false);
    assert.equal(vitalsPetCfg(), null);
  });
});

test('off: /api/ai answers bit_off before any provider, and a widget asking the AI hears no_ai', () => {
  const server = engineSource();
  assert.match(server, /\.bitAi === false \? 'bit_off'/);
  assert.match(src('ai/user-ai-blockers.js'), /if \(settings\.bitAi === false\) return 'no_ai';/);
  assert.match(src('ai/routes-voice.js'), /bitAi !== false/, 'the voice session is not offered');
  assert.match(src('bit/index.js'), /bitAi === false\) return;/, 'its moods stop ticking');
});

test('both normalizers keep the switch on unless it is exactly false', () => {
  const { normalizeHubAssistant } = require('../settings/normalize-assistant.js');
  const server = (v) => normalizeHubAssistant(v).bitAi;
  assert.equal(server({}), true);
  assert.equal(server({ bitAi: false }), false);
  assert.equal(server({ bitAi: 'no' }), true);
  assert.match(src('js/settings/normalize-settings.js'), /bitAi: value\.bitAi !== false,/);
  assert.match(src('settings/defaults-assistant.js'), /bitAi: true,/);
});

/** bit-ai-switch.js on a page with no Settings open yet: what it saves and when the page follows. */
function page(settings, extra = {}) {
  const steps = [];
  const listeners = {};
  const ctx = {
    console,
    hubSettings: settings,
    _hubHydratedFromServer: true,
    _settingsReadOnly: false,
    normalizeSettings: (v) => ({ ...v, bitAi: v.bitAi !== false }),
    saveHubSettings: () => steps.push('save'),
    flushHubSettingsToServer: () => { steps.push('flush'); return new Promise((res) => setImmediate(() => { steps.push('saved'); res(); })); },
    BitApp: { ask: () => steps.push(`ask:${ctx.hubSettings.bitAi}`) },
    showHubToast: (...a) => steps.push(`toast:${a[2]}`),
    t: (k) => k,
    makeEl: () => ({ dataset: {}, append() {}, setAttribute() {}, addEventListener() {} }),
    document: {
      documentElement: { classList: { has: new Set(), toggle(c, on) { if (on) this.has.add(c); else this.has.delete(c); } } },
      querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({}), createTextNode: () => ({}),
    },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    ...extra,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('js/bit-companion/bit-ai-switch.js'), ctx);
  const off = () => ctx.document.documentElement.classList.has.has('bit-ai-off');
  return { ctx, steps, listeners, off };
}

test('the switch saves to the server first, then the page follows; the same value twice does nothing', async () => {
  const p = page({ bitAi: true });
  assert.deepEqual(p.steps, [], 'loading it asks nothing: the page has its Bit already');
  await p.ctx.BitAiSwitch.set(false);
  assert.deepEqual(p.steps, ['save', 'flush', 'saved', 'ask:false'], 'the page asks for its Bit only once the server has the switch');
  assert.equal(p.ctx.BitAiSwitch.isOn(), false);
  assert.equal(p.off(), true);
  await p.ctx.BitAiSwitch.set(false);
  assert.equal(p.steps.length, 4);
  await p.ctx.BitAiSwitch.set(true);
  assert.deepEqual(p.steps.slice(4), ['save', 'flush', 'saved', 'ask:true']);
  assert.equal(p.off(), false);
});

test('the dashboard follows in the same save: the chat gives its place to the Agenda off, and takes it back on', async () => {
  const { DEFAULT_DASHBOARD_LAYOUT } = require('../grid/layout-defaults.js');
  const { normalizeDashboardLayout } = require('../grid/layout-normalize.js');
  const start = normalizeDashboardLayout(JSON.parse(JSON.stringify(DEFAULT_DASHBOARD_LAYOUT)));
  const rules = require('../shared/src/bit-ai-layout.js');
  let saved = null;
  const p = page({ bitAi: true, dashboardLayout: start, bitAiParked: [] }, {
    Xenon: { bitAiLayout: rules },
    getDashboardLayout: () => normalizeDashboardLayout(p.ctx.hubSettings.dashboardLayout),
    applyDashboardLayout: () => p.steps.push('layout'),
  });
  p.ctx.saveHubSettings = () => { saved = JSON.parse(JSON.stringify(p.ctx.hubSettings)); p.steps.push('save'); };
  await p.ctx.BitAiSwitch.set(false);
  assert.deepEqual(p.steps, ['save', 'flush', 'saved', 'ask:false', 'layout'], 'drawn again once the server has it');
  assert.equal(saved.bitAi, false);
  assert.equal(saved.dashboardLayout.widgets.chat.visible, false, 'one save holds the switch and the layout');
  assert.equal(saved.dashboardLayout.groups['media-group'], undefined, 'the Agenda came out from behind Playback');
  assert.deepEqual({ x: saved.dashboardLayout.widgets.agenda.x, visible: saved.dashboardLayout.widgets.agenda.visible }, { x: start.widgets.chat.x, visible: true });
  assert.deepEqual(saved.bitAiParked.map((e) => e.id), ['chat']);
  await p.ctx.BitAiSwitch.set(true);
  assert.deepEqual(normalizeDashboardLayout(saved.dashboardLayout), start, 'on again: the dashboard it had');
  assert.deepEqual(saved.bitAiParked, []);
});

test('while off, a layout saved with a Bit tile in it (a starter page) gives that place too, noted with the rest', () => {
  const rules = require('../shared/src/bit-ai-layout.js');
  const p = page({ bitAi: false, bitAiParked: [{ id: 'chat', by: 'weather' }] }, { Xenon: { bitAiLayout: rules } });
  const layout = { widgets: { chat: { visible: false }, bit: { visible: true, x: 0, y: 0, w: 8, h: 8, page: 'p2' }, weather: { visible: true }, disk: { visible: false, x: 0, y: 0, w: 4, h: 4, page: 'dashboard' } }, groups: {} };
  const kept = p.ctx.BitAiSwitch.keepOff(layout);
  assert.equal(kept.widgets.bit.visible, false);
  assert.deepEqual({ ...kept.widgets.disk }, { visible: true, x: 0, y: 0, w: 8, h: 8, page: 'p2' });
  assert.deepEqual([...p.ctx.hubSettings.bitAiParked].map((e) => e.id), ['chat', 'bit']);
  const on = page({ bitAi: true }, { Xenon: { bitAiLayout: rules } });
  assert.equal(on.ctx.BitAiSwitch.keepOff(layout), layout, 'on: saved as it is');
  assert.match(src('js/dashboard-layout/layout-store-and-dock.js'), /const kept = window\.BitAiSwitch \? window\.BitAiSwitch\.keepOff\(layout\) : layout;[^\n]*\n\s*hubSettings = normalizeSettings\(\{ \.\.\.hubSettings, dashboardLayout: kept \}\);/);
  assert.match(src('js/grid/dashboard-palette.js'), /hubSettings\?\.bitAi === false && \(id === 'chat' \|\| id === 'bit'\)/, 'the "+" list offers no Bit tile');
});

test('switched on another screen: the settings that come in are followed, once per change', () => {
  const p = page({ bitAi: true });
  p.ctx.hubSettings = { bitAi: false };
  p.ctx.BitAiSwitch.follow();
  p.ctx.BitAiSwitch.follow();
  assert.deepEqual(p.steps, ['ask:false']);
  assert.equal(p.off(), true);
  const apply = src('js/settings/apply.js');
  assert.match(apply, /classList\.toggle\('bit-ai-off', hubSettings\.bitAi === false\);\s*window\.BitAiSwitch\?\.follow\(\);/, 'from the first paint, before this file loads');
});

test('off from Bit\'s birth: switched off, then a note says where they come back', async () => {
  const p = page({ bitAi: true });
  await p.ctx.BitAiSwitch.decline();
  assert.deepEqual(p.steps, ['save', 'flush', 'saved', 'ask:false', 'toast:bitai_off_toast']);
});

test('a page not yet merged with the server saves locally only and still follows', async () => {
  const p = page({ bitAi: true });
  p.ctx._hubHydratedFromServer = false;
  await p.ctx.BitAiSwitch.set(false);
  assert.deepEqual(p.steps, ['save', 'ask:false']);
});

test('the page: the switch file loads with Bit\'s, the off class hides the right places, and Ctrl+B opens nothing', () => {
  assert.match(src('js/bit-companion/companion.js'), /'js\/bit-companion\/bit-ai-switch\.js'/);
  const css = src('components/AIPanel/AIPanel.css');
  for (const sel of ['.bit-ai-off .topbtn-xenon', '.bit-ai-off .spot-bit', '.bit-ai-off .ph-act[data-ph-action="bit"]', '#settings-bit-ai', '.bit-ai-off .bit-ai-off-note']) assert.ok(css.includes(sel), sel);
  assert.match(src('js/phone/phone-view.js'), /sel: '\.topbtn-xenon', icon: BIT_ICON, key: 'ph_ai', id: 'bit'/, 'the phone bar marks its Bit button');
  assert.match(src('js/spotlight/spotlight.js'), /function openChat\(\) \{[^\n]*\n\s*if \(typeof hubSettings !== 'object' \|\| hubSettings\?\.bitAi !== false\)/);
  assert.match(src('js/ambient/ambient.js'), /bitOn && enabled\(\)\) speak/);
  assert.match(src('js/vitals-pet/saved.js'), /hubSettings\?\.bitAi !== false && v\.enabled/);
  assert.match(src('js/ai/bit-app.js'), /const off = bit\?\.off === true;/);
});

test('every word of the switch in all eleven languages, none left in English by mistake', () => {
  const en = src('js/i18n/en.js');
  for (const lang of LANGS) {
    const text = src(`js/i18n/${lang}.js`);
    for (const key of KEYS) {
      const m = text.match(new RegExp(`^\\s*${key}: '((?:[^'\\\\]|\\\\.)*)',$`, 'm'));
      assert.ok(m && m[1].trim(), `${lang}.${key}`);
      if (lang !== 'en' && key !== 'bitai_label') assert.ok(!en.includes(`${key}: '${m[1]}'`), `${lang}.${key} is translated`);
    }
  }
});
