// A new install has Community widgets off. On 28 Dec 2026 the first creation of the free week was refused for that,
// after a minute of work: now it is saved and put on the page, and it runs once the person presses Allow or Turn on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const { hub } = require('../settings/current.js');
const { branches } = require('../widget-sdk/tools.js');

async function create(settings) {
  const before = hub.settings;
  hub.settings = settings;
  const installed = [];
  const clientActions = [];
  try {
    const result = await branches.create_widget(
      { fnArgs: { id: 'switch-off-test', files: [{ path: 'index.html', content: '<p>x</p>' }] }, clientActions, provider: 'gemini', pictures: [] },
      { aiPresetDeps: () => ({}), trialVault: { has: () => false }, widgetExportable: () => true,
        installWidgetPayload: async (p, origin) => { installed.push([p.id, origin]); return { ok: true, id: p.id, name: 'Test', tile: true }; } });
    return { result, installed, clientActions };
  } finally { hub.settings = before; }
}

test('with widgets switched off, what Bit made is saved and placed, and Bit is told it waits for a press', async () => {
  const off = await create({ sdkWidgets: { enabled: false } });
  assert.equal(off.result.ok, true);
  assert.deepEqual(off.installed, [['switch-off-test', 'creator']]);
  assert.deepEqual(off.clientActions, [{ action: 'place_created_widget', args: { id: 'switch-off-test' } }]);
  assert.match(off.result.note, /switched off on this PC, so it does not run yet: tell the user to press Allow/);
  const on = await create({ sdkWidgets: { enabled: true } });
  assert.doesNotMatch(on.result.note, /switched off/);
});

test('in safe mode nothing new is written', async () => {
  const safe = await create({ safeMode: true, sdkWidgets: { enabled: true } });
  assert.deepEqual([safe.result.error, safe.installed, safe.clientActions], ['sdk_disabled', [], []]);
});

function place({ granted, byBit }) {
  const src = readFileSync(new URL('../js/custom-widget/custom-widget.js', import.meta.url), 'utf8');
  const at = src.indexOf('  function placePackage(');
  const saved = [];
  const asked = [];
  const ctx = {
    packageById: (id) => ({ id }), sdk: () => ({ enabled: false, assign: {} }), packageGranted: () => granted,
    persist: (patch) => saved.push(patch), openPermDialog: (pkg) => asked.push(pkg.id),
  };
  vm.runInNewContext(`${src.slice(at, src.indexOf('\n  }\n', at) + 5)};this.run = placePackage;`, ctx);
  ctx.run('w', () => 'custom-1', () => {}, byBit);
  return JSON.parse(JSON.stringify({ saved, asked }));
}

test('Bit never flips the switch: the permission window does, or the tile\'s own button', () => {
  assert.deepEqual(place({ granted: false, byBit: true }), { saved: [], asked: ['w'] });
  assert.deepEqual(place({ granted: true, byBit: true }), { saved: [{ assign: { 'custom-1': 'w' } }], asked: [] });
  assert.deepEqual(place({ granted: false }), { saved: [{ enabled: true }], asked: ['w'] }, 'a person who adds one turns them on');
  const client = readFileSync(new URL('../js/ai/client-actions.js', import.meta.url), 'utf8');
  assert.match(client, /placeCreated\(String\(args\.id\), \{ byBit: true \}\)/);
});
