// The four Sonar actions: in the catalog for Deck keys, Bit and widgets (needing the `sonar`
// capability), checked in the registry before anything reaches the mixer (registry-sonar.js),
// reachable from a widget only through the `sonar` category, and the `sonar` stream declared
// on every side that forwards or gates it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const { ACTION_CATALOG, validateAction } = require('../js/deck/deck-actions.js');
const { createRegistry } = require('../actions/registry.js');
const { checkSonarAction, runSonarAction } = require('../actions/registry-sonar.js');
const { SDK_STREAMS, SDK_ACTION_CATEGORIES } = require('../widget-sdk/surface.js');
const feed = require('../js/layers/widget-feed.js');

const SONAR_TYPES = ['sonarVolume', 'sonarMute', 'sonarChatMix', 'sonarMode'];
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

function recordingRegistry(answer = { ok: true }) {
  const ops = [];
  const reg = createRegistry({ sonar: async (op) => { ops.push(op); return answer; } });
  return { ops, reg };
}

test('catalog: Sonar types on Deck keys and for Bit, needing the sonar capability', () => {
  for (const type of SONAR_TYPES) {
    const spec = ACTION_CATALOG.find((a) => a.type === type);
    assert.ok(spec, type);
    assert.equal(spec.group, 'sonar');
    assert.ok(!spec.hidden, `${type} is offered on Deck keys and to Bit`);
    assert.equal(spec.requires, 'sonar');
  }
  // A channel Sonar does not have is no action at all, never the first one in the list.
  assert.equal(validateAction({ type: 'sonarVolume', channel: 'mic', value: '10' }), null);
  assert.equal(validateAction({ type: 'sonarVolume', channel: 'game', value: '10', mode: 'sideways' }), null);
  assert.deepEqual(validateAction({ type: 'sonarVolume', channel: 'game', value: '10' }), { type: 'sonarVolume', channel: 'game', value: '10' });
  // The mix has no control on a key: a key edits the mix the person hears.
  const mix = ACTION_CATALOG.find((a) => a.type === 'sonarVolume').params.find((p) => p.name === 'mix');
  assert.equal(mix.kind, 'hidden');
  assert.equal(validateAction({ type: 'sonarMode', mode: 'party' }), null, 'a mode it does not know is no action at all');
  assert.equal(validateAction({ type: 'sonarMute', channel: 'game', mode: 'loud' }), null, 'nor is a mute mode it does not know');
});

test('registry: volume 0..100 becomes 0..1, clamped, on one of the six channels', async () => {
  const { ops, reg } = recordingRegistry();
  assert.deepEqual(await reg.run({ type: 'sonarVolume', channel: 'game', value: '42' }), { ok: true });
  assert.deepEqual(await reg.run({ type: 'sonarVolume', channel: 'master', value: 140 }), { ok: true });
  assert.deepEqual(await reg.run({ type: 'sonarVolume', channel: 'chatCapture', value: '-3', mix: 'streaming' }), { ok: true });
  assert.deepEqual(ops, [
    { kind: 'volume', channel: 'game', mix: null, unit: 0.42 },
    { kind: 'volume', channel: 'master', mix: null, unit: 1 },
    { kind: 'volume', channel: 'chatCapture', mix: 'streaming', unit: 0 },
  ]);
});

test('registry: refuses a bad channel, mix or value before the mixer hears of it', async () => {
  const { ops, reg } = recordingRegistry();
  // The catalog refuses a channel it does not list before registry-sonar.js is reached.
  for (const channel of ['Game', 'mic', '', '__proto__']) {
    assert.deepEqual(await reg.run({ type: 'sonarVolume', channel, value: '10' }), { ok: false, error: 'unknown_action' }, channel);
    assert.deepEqual(checkSonarAction({ type: 'sonarMute', channel, mode: 'mute' }), { ok: false, error: 'sonar_bad_channel' }, channel);
  }
  const cases = [
    [{ type: 'sonarVolume', channel: 'game', value: '10', mix: 'stream' }, 'sonar_bad_mix'],
    [{ type: 'sonarVolume', channel: 'game', value: '', mode: 'up' }, 'sonar_bad_value'],
    [{ type: 'sonarVolume', channel: 'game', value: '' }, 'sonar_bad_value'],
    [{ type: 'sonarVolume', channel: 'game', value: 'loud' }, 'sonar_bad_value'],
    // Only plain decimals: Number() would read hex, binary and exponents as volumes.
    [{ type: 'sonarVolume', channel: 'game', value: ' 0x10 ' }, 'sonar_bad_value'],
    [{ type: 'sonarVolume', channel: 'game', value: '0b11' }, 'sonar_bad_value'],
    [{ type: 'sonarChatMix', value: '1e2' }, 'sonar_bad_value'],
    [{ type: 'sonarChatMix', value: 'NaN' }, 'sonar_bad_value'],
    [{ type: 'sonarChatMix' }, 'sonar_bad_value'],
  ];
  for (const [action, error] of cases) {
    assert.deepEqual(await reg.run(action), { ok: false, error }, JSON.stringify(action));
  }
  assert.deepEqual(ops, []);
});

test('registry: a step up or down is a distance from the volume Sonar has now', async () => {
  const { ops, reg } = recordingRegistry();
  await reg.run({ type: 'sonarVolume', channel: 'game', mode: 'up', value: '5' });
  await reg.run({ type: 'sonarVolume', channel: 'chatCapture', mode: 'down', value: '-10' });
  await reg.run({ type: 'sonarVolume', channel: 'master', mode: 'up', value: '500' });
  assert.deepEqual(ops, [
    { kind: 'volume', channel: 'game', mix: null, delta: 0.05 },
    { kind: 'volume', channel: 'chatCapture', mix: null, delta: -0.1 },
    { kind: 'volume', channel: 'master', mix: null, delta: 1 },
  ]);
});

test('registry: chat mix -100..100 becomes -1..1, mute and mode pass their choice on', async () => {
  const { ops, reg } = recordingRegistry();
  await reg.run({ type: 'sonarChatMix', value: '-25' });
  await reg.run({ type: 'sonarChatMix', value: '900' });
  await reg.run({ type: 'sonarMute', channel: 'aux', mode: 'unmute', mix: 'monitoring' });
  // An unknown mute mode is no action at all, never a toggle nobody asked for.
  assert.deepEqual(await reg.run({ type: 'sonarMute', channel: 'aux', mode: 'whatever' }), { ok: false, error: 'unknown_action' });
  await reg.run({ type: 'sonarMode', mode: 'stream' });
  assert.deepEqual(ops, [
    { kind: 'chatMix', balance: -0.25 },
    { kind: 'chatMix', balance: 1 },
    { kind: 'mute', channel: 'aux', mix: 'monitoring', mode: 'unmute' },
    { kind: 'mode', mode: 'stream' },
  ]);
});

test('registry: the mixer\'s own refusals come back named; no dep is sonar_unavailable', async () => {
  for (const error of ['sonar_off', 'sonar_gg_not_running', 'sonar_not_running', 'sonar_wrong_mode', 'sonar_not_applied']) {
    const { reg } = recordingRegistry({ ok: false, error });
    assert.deepEqual(await reg.run({ type: 'sonarMode', mode: 'toggle' }), { ok: false, error });
  }
  assert.deepEqual(await createRegistry({}).run({ type: 'sonarMode', mode: 'toggle' }), { ok: false, error: 'sonar_unavailable' });
  assert.deepEqual(await runSonarAction({ type: 'sonarMode', mode: 'toggle' }, async () => null), { ok: false, error: 'sonar_unavailable' });
  assert.deepEqual(checkSonarAction({ type: 'sonarMute', channel: 'game', mode: 'loud' }), { ok: false, error: 'sonar_bad_value' });
  assert.deepEqual(checkSonarAction({ type: 'sonarMode', mode: 'loud' }), { ok: false, error: 'sonar_bad_value' });
});

test('SDK: the sonar stream and the sonar action category, mirrored where the client gates them', () => {
  assert.ok(SDK_STREAMS.includes('sonar'));
  assert.deepEqual([...SDK_ACTION_CATEGORIES.sonar], SONAR_TYPES);
  for (const [cat, types] of Object.entries(SDK_ACTION_CATEGORIES)) {
    if (cat !== 'sonar') assert.ok(!types.some((t) => t.startsWith('sonar')), `${cat} must not reach the Sonar mixer`);
  }
  const widget = read('../js/custom-widget/custom-widget.js');
  assert.ok(widget.includes("    sonar: ['sonarVolume', 'sonarMute', 'sonarChatMix', 'sonarMode'],"));
  const words = read('../js/custom-widget/permission-words.js');
  assert.ok(words.includes("sonar: ['cw_stream_sonar', 'Read your SteelSeries Sonar mixer']"));
  assert.ok(words.includes("sonar: ['cw_act_sonar', 'Change your SteelSeries Sonar mixer']"));
  // Forwarded to granted widgets by the dashboard and by the widget-only pages.
  assert.equal(feed.PLAIN_STREAMS.sonar, 'sonar');
  assert.ok(read('../js/main.js').includes("es.addEventListener('sonar', e => { try { const d = JSON.parse(e.data); if (window.SonarWidget) window.SonarWidget.onSSE(d); if (window.Deck) window.Deck.refreshStates({ sonarState: d }); if (window.CustomWidget) window.CustomWidget.onData('sonar', d); } catch {} });"));
});
