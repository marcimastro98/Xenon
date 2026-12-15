// The Sonar watch (server/audio/sonar-watch.js) reads the mixer only while the setting is on AND
// someone listens (a dashboard open with a widget granted the `sonar` stream), reads faster for a
// moment after an action, stops when the last listener leaves, and leaves no timer behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { createSonarWatch, deckUsesSonar } = require('../audio/sonar-watch.js');
const { sdkStreamGranted } = require('../widget-sdk/grants.js');
const { hub } = require('../settings/current.js');
const { routes, stop: stopRoutes } = require('../audio/routes-sonar.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function rig({ on = true, listening = true, pollMs = 40, fastWindowMs = 60 } = {}) {
  const gate = { on, listening };
  const sent = [];
  const reads = { n: 0, volume: 50 };
  const client = {
    read: async () => { reads.n += 1; return { enabled: true, connected: true, mode: 'classic', channels: [{ id: 'game', volume: reads.volume, muted: false }], chatMix: { available: true, balance: 0, state: 'enabled' } }; },
    runAction: async () => { reads.volume += 10; return { ok: true }; },
  };
  const watch = createSonarWatch({
    client, isOn: () => gate.on, listening: () => gate.listening, broadcast: (s) => sent.push(s),
    pollMs, fastMs: 5, fastWindowMs,
  });
  return { gate, sent, reads, watch };
}

test('nothing is read with the setting off or nobody listening', async () => {
  for (const g of [{ on: false, listening: true }, { on: true, listening: false }, { on: false, listening: false }]) {
    const r = rig(g);
    r.watch.refresh();
    await wait(60);
    assert.equal(r.reads.n, 0, JSON.stringify(g));
    assert.equal(r.watch.isRunning(), false);
    r.watch.stop();
  }
});

test('polls while wanted, sends only changes, and stops when the listener leaves', async () => {
  const r = rig();
  r.watch.refresh();
  await wait(200);
  assert.equal(r.watch.isRunning(), true);
  assert.ok(r.reads.n >= 2, `read ${r.reads.n} times`);
  assert.equal(r.sent.length, 1, 'an unchanged mixer is sent once');

  r.gate.listening = false;
  r.watch.refresh();
  assert.equal(r.watch.isRunning(), false);
  const n = r.reads.n;
  await wait(100);
  assert.equal(r.reads.n, n, 'no read after the last listener left');
});

test('a listener that goes away is noticed on the next tick too', async () => {
  const r = rig();
  r.watch.refresh();
  await wait(10);
  r.gate.listening = false; // no refresh() call: the tick itself checks
  await wait(200);
  assert.equal(r.watch.isRunning(), false);
});

test('the setting switched off stops the watch and tells widgets', async () => {
  const r = rig();
  r.watch.refresh();
  await wait(10);
  r.gate.on = false;
  r.watch.refresh();
  assert.equal(r.watch.isRunning(), false);
  assert.deepEqual(r.sent.at(-1), { enabled: false, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' } });
  assert.deepEqual(await r.watch.buildState(), r.sent.at(-1));
});

test('after an action it reads fast for a moment, then back to the slow pace', async () => {
  // A slow pace far longer than the test, so every read seen here is a fast one.
  const r = rig({ pollMs: 10000, fastWindowMs: 300 });
  r.watch.refresh();
  await wait(20);
  const before = r.reads.n;
  assert.deepEqual(await r.watch.act({ kind: 'mode', mode: 'toggle' }), { ok: true });
  await wait(150);
  assert.ok(r.reads.n - before >= 3, `fast window read ${r.reads.n - before} times`);
  assert.equal(r.sent.at(-1).channels[0].volume, 60, 'the change reached the widgets');
  await wait(250);
  const settled = r.reads.n;
  await wait(150);
  assert.ok(r.reads.n - settled <= 1, 'slow again after the window');
  r.watch.stop();
});

test('a dashboard that connects while it runs gets the mixer again; stop leaves no timer', async () => {
  const r = rig();
  r.watch.refresh();
  await wait(10);
  const sent = r.sent.length;
  r.watch.refresh();
  await wait(200);
  assert.equal(r.sent.length, sent + 1);
  r.watch.stop();
  const n = r.reads.n;
  await wait(100);
  assert.equal(r.reads.n, n);
});

test('the real gate: a widget must be granted the sonar stream, with widgets on', () => {
  const saved = hub.settings;
  try {
    hub.settings = { sdkWidgets: { enabled: true, grants: { 'example.pkg': { streams: ['media'] } } } };
    assert.equal(sdkStreamGranted('sonar'), false);
    hub.settings = { sdkWidgets: { enabled: true, grants: { 'example.pkg': { streams: ['sonar'] } } } };
    assert.equal(sdkStreamGranted('sonar'), true);
    hub.settings = { sdkWidgets: { enabled: false, grants: { 'example.pkg': { streams: ['sonar'] } } } };
    assert.equal(sdkStreamGranted('sonar'), false, 'widgets switched off grant nothing');
    hub.settings = { safeMode: true, sdkWidgets: { enabled: true, grants: { 'example.pkg': { streams: ['sonar'] } } } };
    assert.equal(sdkStreamGranted('sonar'), false, 'safe mode grants nothing');
  } finally { hub.settings = saved; }
});

test('GET /api/sonar/state answers the off shape while the setting is off', async () => {
  const saved = hub.settings;
  try {
    hub.settings = { sonar: { enabled: false } };
    let body = null;
    await routes['GET /api/sonar/state']({}, {}, { json: (v) => { body = v; } });
    // `installed` says whether GG is here at all; this test machine has no GG.
    assert.deepEqual(body, { enabled: false, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' }, installed: false });
  } finally { hub.settings = saved; stopRoutes(); }
});

test('a Deck key or fader on Sonar makes the watch wanted; other Decks do not', () => {
  const deck = (keys) => ({ 'deck-1': { profiles: [{ pages: [{ keys }] }] } });
  assert.equal(deckUsesSonar(deck([{ action: { type: 'sonarMute', channel: 'chatCapture', mode: 'toggle' } }])), true);
  assert.equal(deckUsesSonar(deck([{ slider: { target: 'sonarGame' } }])), true);
  assert.equal(deckUsesSonar(deck([{ action: { type: 'volume', mode: 'set', value: '20' } }, { label: 'sonar' }])), false);
  assert.equal(deckUsesSonar({}), false);
  const loop = {}; loop.self = loop;
  assert.equal(deckUsesSonar(loop), true, 'an unreadable shape fails open');
  // Wired where every Deck save passes (server.js), so a new Sonar fader starts the watch.
  assert.match(engineSource(), /function _refreshDeckShortcuts\(configs\) \{[^}]*noteDeckSonar\(configs\);/);
});
