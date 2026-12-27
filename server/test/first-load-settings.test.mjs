// A page that opens with no settings of its own (a new install, a new screen) and saves something
// before it has read the engine's: what it saved is made of factory values, so it never counts as
// newer than what the engine holds. On a slow first start it did, and the new install lost Bit as
// its AI, with the Sparks to try it, and its anonymous counts. The real save.js, hydrate.js and
// hydrate-apply.js, with an engine that answers when the test says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const src = (p) => readFileSync(new URL('../js/settings/' + p, import.meta.url), 'utf8');
const CODE = [src('save.js'), 'let hubSettings = loadHubSettings();', src('hydrate.js'), src('hydrate-apply.js'),
  'this.settings = () => hubSettings; this.edit = (more) => { hubSettings = { ...hubSettings, ...more }; saveHubSettings(); };'].join('\n');
const KEY = 'settings';
const plain = (value) => JSON.parse(JSON.stringify(value));

// The shape normalizeSettings gives the fields that matter here: what is missing gets a factory value.
const normalize = (value) => {
  const v = value || {};
  return { ...v, rev: Number(v.rev) || 0, aiProvider: v.aiProvider || 'gemini', usageStats: v.usageStats === true, tab: v.tab || '' };
};

function page({ mirror = null, server }) {
  const store = new Map(mirror ? [[KEY, JSON.stringify(mirror)]] : []);
  const posts = [];
  const timers = [];
  let answer = () => {};
  const ctx = {
    console, JSON, Date, SETTINGS_STORAGE_KEY: KEY, SETTINGS_STORE_KEY: 'store', _settingsReadOnly: false, DASHBOARD_GRID_COLUMNS: 24,
    _weatherConfigDirty: false, _weatherConfigSavePending: false, weatherConfigSaveTimer: null,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    normalizeSettings: normalize, SettingsSecrets: { stripSettingsSecrets: (s) => s },
    fetch: (_url, init) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(init.body).settings); return Promise.resolve({ ok: true, arrayBuffer: async () => {} }); }
      return new Promise((resolve) => { answer = () => resolve({ ok: true, json: async () => ({ settings: plain(server) }) }); });
    },
    setTimeout: (fn) => timers.push(fn), clearTimeout: (id) => { if (id) timers[id - 1] = null; },
    promoteLegacySeenFlags() {}, flushStartupCardWaiters() {}, geminiKeyReady: () => false, getDashboardLayout: () => ({ pages: [] }),
    _dashboardPlacementSig: () => '', _weatherSyncSig: () => ({}), applyHubSettings() {}, reconcileAutoOpenBrowser() {}, $: () => null,
    document: { readyState: 'loading', addEventListener() {} },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return {
    ctx, posts,
    async read() {
      const done = ctx.hydrateHubSettingsFromServer();
      await new Promise(setImmediate);
      answer();
      await done;
      for (const fn of timers.splice(0)) fn?.();
      await new Promise(setImmediate);
    },
  };
}

const NEW_INSTALL = { rev: 0, storeId: 'pc-1', aiProvider: 'xenon', usageStats: true };

test('a new install keeps its own settings when the page saves before reading them', async () => {
  const p = page({ server: NEW_INSTALL });
  p.ctx.edit({ tab: 'media' });
  p.ctx.edit({ tab: 'discord' });
  assert.equal(p.posts.length, 0, 'nothing leaves the page before it has read the engine');
  await p.read();
  assert.equal(p.ctx.settings().aiProvider, 'xenon');
  assert.equal(p.ctx.settings().usageStats, true);
  assert.deepEqual(p.posts.map((s) => [s.aiProvider, s.usageStats]), [['xenon', true]], 'and what it then sends says the same');
});

test('a second screen that opens empty does not undo a young install either', async () => {
  const p = page({ server: { ...NEW_INSTALL, rev: 1 } });
  for (const tab of ['a', 'b', 'c']) p.ctx.edit({ tab });
  await p.read();
  assert.equal(p.ctx.settings().aiProvider, 'xenon');
});

test('a change that never reached the engine before a shutdown still wins', async () => {
  const p = page({ mirror: { rev: 7, aiProvider: 'openai', usageStats: true }, server: { ...NEW_INSTALL, rev: 6 } });
  await p.read();
  assert.equal(p.ctx.settings().aiProvider, 'openai');
  assert.equal(p.posts.at(-1).aiProvider, 'openai');
});

test('a page with settings of its own, changed before the engine answers, keeps the change', async () => {
  const p = page({ mirror: { rev: 6, aiProvider: 'xenon', usageStats: true }, server: { ...NEW_INSTALL, rev: 6 } });
  p.ctx.edit({ aiProvider: 'ollama' });
  await p.read();
  assert.equal(p.posts.at(-1).aiProvider, 'ollama');
});

test('after the first read every save counts as before', async () => {
  const p = page({ server: NEW_INSTALL });
  await p.read();
  p.ctx.edit({ tab: 'media' });
  assert.equal(p.ctx.settings().rev, 1);
});
