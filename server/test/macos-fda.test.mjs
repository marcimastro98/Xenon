// The macOS Full Disk Access notice: a warning only for a permission this Mac gave and lost,
// never on a new install, where the Disk widget and Settings, Search say it in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const SOURCE = readFileSync(new URL('../js/system/macos-fda.js', import.meta.url), 'utf8');

// The page as macos-fda.js sees it: /index/status answers from `statuses` one call at a time,
// timers run when told, toasts are collected.
function page({ statuses, stored = {} }) {
  const toasts = [];
  const timers = [];
  const store = new Map(Object.entries(stored));
  const window = {
    XenonToast: { show: (opts) => toasts.push(opts) },
    addEventListener: () => {},
  };
  const ctx = {
    window,
    document: { readyState: 'complete' },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    fetch: async () => ({ json: async () => statuses.shift() || {} }),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx, { filename: 'macos-fda.js' });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const runAll = async () => {
    while (timers.length) { timers.shift()(); await settle(); await settle(); }
  };
  return { toasts, store, runAll };
}

test('a new Mac that never gave the permission gets no warning', async () => {
  const p = page({ statuses: [{ fdaGranted: false, fdaBlocked: true }] });
  await p.runAll();
  assert.deepEqual(p.toasts, []);
});

test('a permission seen once and then taken away gets the warning, with the button to the pane', async () => {
  const p = page({ statuses: [{ fdaGranted: false, fdaBlocked: true }], stored: { xenonMacFdaHad: '1' } });
  await p.runAll();
  assert.equal(p.toasts.length, 1);
  assert.equal(p.toasts[0].duration, 0, 'it stays until it is dealt with');
  assert.equal(p.toasts[0].actions.length, 1);
  assert.doesNotMatch(p.toasts[0].message, /aggiornamento/i, 'no claim that an update took it');
});

test('a Mac that has the permission is remembered, so a later loss is told', async () => {
  const p = page({ statuses: [{ fdaGranted: true, fdaBlocked: false }, { fdaGranted: true, fdaBlocked: false }] });
  await p.runAll();
  assert.equal(p.store.get('xenonMacFdaHad'), '1');
  assert.deepEqual(p.toasts, []);
});

test('off macOS nothing is remembered and nothing shows', async () => {
  const p = page({ statuses: [{ fdaGranted: false, fdaBlocked: false }, { fdaGranted: false, fdaBlocked: false }] });
  await p.runAll();
  assert.equal(p.store.has('xenonMacFdaHad'), false);
  assert.deepEqual(p.toasts, []);
});

test('the server says granted only after macOS has answered, never from the starting default', async () => {
  const { macDiskAccess } = require('../search/mac-disk-access.js');
  const { macFdaAnswer } = require('../search/mac-fda-answer.js');
  assert.equal(macDiskAccess.granted, true, 'nothing is withheld before the first probe');
  assert.equal(macFdaAnswer.answered, false, 'so granted alone proves nothing');
  const routes = readFileSync(new URL('../search/routes-files.js', import.meta.url), 'utf8');
  assert.match(routes, /fdaGranted: process\.platform === 'darwin' && macFdaAnswer\.answered && macDiskAccess\.granted/);
  const roots = readFileSync(new URL('../search/living-index-roots.js', import.meta.url), 'utf8');
  assert.ok(roots.indexOf('macFdaAnswer.answered = true') < roots.indexOf('if (granted === macDiskAccess.granted) return;'),
    'marked answered before the early return, so an unchanged yes still counts');
});
