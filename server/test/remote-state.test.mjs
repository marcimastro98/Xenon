import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync as readBrowserFile } from './browser-source.mjs';
const require = createRequire(import.meta.url);
const { buildState } = require('../remote-control/state.js');

test('aggrega correttamente uno stato pronto', async () => {
  const deps = {
    installer: { isInstalled: () => Promise.resolve(true) },
    tailscale: { getStatus: () => Promise.resolve({ installed: true, connected: true, ip: '100.64.0.5' }) },
    sunshine: { isResponding: () => Promise.resolve(true), listClients: () => Promise.resolve([{ name: 'phone' }]) },
  };
  const s = await buildState(deps);
  assert.equal(s.ready, true);
  assert.equal(s.tailscale.ip, '100.64.0.5');
  assert.equal(s.connectedClients.length, 1);
  assert.equal(s.installed.sunshine, true);
  assert.equal(s.installed.tailscale, true);
  assert.equal(s.sunshineResponding, true);
});

test('ready=false se Sunshine non risponde', async () => {
  const deps = {
    installer: { isInstalled: () => Promise.resolve(true) },
    tailscale: { getStatus: () => Promise.resolve({ installed: true, connected: true, ip: '1.2.3.4' }) },
    sunshine: { isResponding: () => Promise.resolve(false), listClients: () => Promise.resolve([]) },
  };
  const s = await buildState(deps);
  assert.equal(s.ready, false);
  assert.deepEqual(s.connectedClients, []);
});

test('ready=false se Tailscale non connesso', async () => {
  const deps = {
    installer: { isInstalled: () => Promise.resolve(true) },
    tailscale: { getStatus: () => Promise.resolve({ installed: true, connected: false, ip: '' }) },
    sunshine: { isResponding: () => Promise.resolve(true), listClients: () => Promise.resolve([]) },
  };
  const s = await buildState(deps);
  assert.equal(s.ready, false);
});

test('non esplode se un controllo rigetta', async () => {
  const deps = {
    installer: { isInstalled: () => Promise.reject(new Error('x')) },
    tailscale: { getStatus: () => Promise.resolve({ installed: false, connected: false, ip: '' }) },
    sunshine: { isResponding: () => Promise.resolve(false), listClients: () => Promise.resolve([]) },
  };
  const s = await buildState(deps);
  assert.equal(s.ready, false);
  assert.equal(s.installed.sunshine, false);
});

test('non chiama listClients se Sunshine non risponde', async () => {
  let called = false;
  const deps = {
    installer: { isInstalled: () => Promise.resolve(true) },
    tailscale: { getStatus: () => Promise.resolve({ installed: true, connected: true, ip: '1.2.3.4' }) },
    sunshine: { isResponding: () => Promise.resolve(false), listClients: () => { called = true; return Promise.resolve([]); } },
  };
  await buildState(deps);
  assert.equal(called, false);
});

test('include blocked quando il servizio e fermo e selectedScreen', async () => {
  const deps = {
    installer: { isInstalled: async () => true },
    tailscale: { getStatus: async () => ({ installed: true, connected: true, ip: '1.2.3.4' }) },
    sunshine: { isResponding: async () => true, listClients: async () => [] },
    service: { isRunning: async () => false },
    selectedScreen: 'D2',
  };
  const s = await buildState(deps);
  assert.equal(s.blocked, true);
  assert.equal(s.selectedScreen, 'D2');
});

test('blocked false quando il servizio gira', async () => {
  const deps = {
    installer: { isInstalled: async () => true },
    tailscale: { getStatus: async () => ({ installed: true, connected: true, ip: '1.2.3.4' }) },
    sunshine: { isResponding: async () => true, listClients: async () => [] },
    service: { isRunning: async () => true },
    selectedScreen: '',
  };
  const s = await buildState(deps);
  assert.equal(s.blocked, false);
});

test('onDemand viene propagato nello stato (default false)', async () => {
  const base = {
    installer: { isInstalled: async () => true },
    tailscale: { getStatus: async () => ({ installed: true, connected: true, ip: '1.2.3.4' }) },
    sunshine: { isResponding: async () => true, listClients: async () => [] },
  };
  assert.equal((await buildState(base)).onDemand, false, 'default false quando assente');
  assert.equal((await buildState({ ...base, onDemand: true })).onDemand, true);
});

// The page opens its panel only on a remote Xenon set up: the two tools alone are not a setup.
test('the state says whether Xenon saved its own sign-in, as a yes or no only', async () => {
  const deps = {
    installer: { isInstalled: () => Promise.resolve(true) },
    tailscale: { getStatus: () => Promise.resolve({ installed: true, connected: false, ip: '' }) },
    sunshine: { isResponding: () => Promise.resolve(false), listClients: () => Promise.resolve([]) },
  };
  assert.equal((await buildState(deps)).configured, false);
  assert.equal((await buildState({ ...deps, configured: true })).configured, true);
  assert.equal((await buildState({ ...deps, configured: 'yes' })).configured, false, 'only a real true');
  const src = (await import('node:fs')).readFileSync(new URL('../remote-control/index.js', import.meta.url), 'utf8');
  assert.match(src, /const configured = !!\(rc\.sunshineUser && rc\.sunshinePass\);/);
});

test('the page: tools alone open the setup, a setup done opens the panel, and close needs a setup', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const src = readBrowserFile(new URL('../js/remote-control/status.js', import.meta.url), 'utf8');
  const win = {};
  vm.runInNewContext(src, { window: win, document: { querySelectorAll: () => [] }, fetch: () => Promise.reject(new Error('no')), console });
  const api = Object.values(win).find((v) => v && typeof v.setUp === 'function');
  assert.ok(api, 'status.js exposes setUp');
  const tools = { installed: { sunshine: true, tailscale: true } };
  assert.equal(api.setUp(tools), false, 'a gamer with Tailscale already has not set anything up');
  assert.equal(api.setUp({ ...tools, configured: true }), true);
  assert.equal(api.setUp({ ...tools, ready: true }), true, 'a link that works is a setup too');
  assert.equal(api.setUp({ installed: { sunshine: true }, configured: true }), false);
  const page = readBrowserFile(new URL('../js/remote-control/remote-control.js', import.meta.url), 'utf8');
  assert.match(page, /if \(setUp\(status\) && !state\._wizardOpen\) \{/);
  assert.match(page, /if \(setUp\(status\)\) \{\r?\n\s+head\.appendChild\(button\('settings-btn', 'remote\.setup_close'/);
});
