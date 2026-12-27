// The microphone and headphones menus of the Discord tile: what Discord offers, and choosing one
// (server/discord/rpc-devices.js), who may ask for it, and the shape of the saved favourite sounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';

const require = createRequire(import.meta.url);
const { makeDevices } = require('../discord/rpc-devices.js');
const { makeVoiceReads } = require('../discord/rpc-voice-reads.js');
const { makeVoiceActions } = require('../discord/rpc-voice-actions.js');
const { ACTION_CATALOG } = require('../js/deck/deck-actions.js');
const { normalizeSnowflakeList } = require('../discord/snowflake-list.js');

const HEADSET = { id: '{0.0.0.00000000}.{aa}', name: 'Desk headset' };

function discord({ input = {}, output = {} } = {}) {
  const sent = [];
  const settings = {
    input: { available_devices: [{ id: 'default', name: 'Default' }], device_id: 'default', volume: 90, ...input },
    output: { available_devices: [{ id: 'default', name: 'Default' }, HEADSET], device_id: 'default', volume: 100, ...output },
  };
  const command = async (cmd, args) => {
    if (cmd === 'GET_VOICE_SETTINGS') return settings;
    sent.push([cmd, args]);
    return {};
  };
  return { sent, ...makeDevices({ command }) };
}

test('each side lists its devices with the chosen one', async () => {
  const r = await discord().audioDevices();
  assert.deepEqual(r.input, { chosen: 'default', list: [{ id: 'default', name: 'Default' }] });
  assert.deepEqual(r.output.list[1], HEADSET);
});

test('a chosen device that is unplugged is said as none, not as the first one', async () => {
  const r = await discord({ output: { device_id: 'gone' } }).audioDevices();
  assert.equal(r.output.chosen, '');
});

test('an answer with nothing in it, or none at all, is not an error for the page', async () => {
  const empty = await makeDevices({ command: async () => null }).audioDevices();
  assert.deepEqual(empty, { ok: true, input: { chosen: '', list: [] }, output: { chosen: '', list: [] } });
  const off = await makeDevices({ command: async () => { throw new Error('discord_closed'); } }).audioDevices();
  assert.deepEqual(off, { ok: false, error: 'discord_closed' });
});

test('choosing changes only the device of that side, never its volume', async () => {
  const d = discord();
  assert.deepEqual(await d.setDevice('output', HEADSET.id), { ok: true });
  assert.deepEqual(d.sent, [['SET_VOICE_SETTINGS', { output: { device_id: HEADSET.id } }]]);
});

test('a device that is gone, or a side that does not exist, is refused before Discord is asked', async () => {
  const d = discord();
  assert.equal((await d.setDevice('input', HEADSET.id)).error, 'device_gone');
  assert.equal((await d.setDevice('volume', 'default')).error, 'bad_device');
  assert.deepEqual(d.sent, []);
});

test('the live voice state says only that the devices changed, never which they are', async () => {
  const { deviceRev } = makeDevices({ command: async () => null });
  const vs = { input: { available_devices: [HEADSET], device_id: HEADSET.id, volume: 10 }, output: {} };
  const first = deviceRev(vs);
  assert.equal(deviceRev({ ...vs, input: { ...vs.input, volume: 70 } }), first, 'a volume is not a device');
  assert.ok(deviceRev({ ...vs, input: { ...vs.input, available_devices: [] } }) > first, 'unplugged');
  const { voiceState } = makeVoiceReads({
    creds: async () => ({}), watchState: {}, deviceRev, command: async (cmd) => (cmd === 'GET_VOICE_SETTINGS' ? vs : null),
  });
  const state = await voiceState();
  assert.equal(typeof state.deviceRev, 'number');
  assert.ok(!JSON.stringify(state).includes(HEADSET.name) && !JSON.stringify(state).includes(HEADSET.id));
});

test('from a paired device nobody can ask Discord for one more permission', async () => {
  const { branches } = require('../discord/routes.js');
  const said = [];
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ ask: ['call'] }))]), { headers: {} });
  await branches['POST /stream/discord/login'](req, null, { json: (d) => said.push(d), isRemote: true }, { refreshDiscordWatch() { throw new Error('went on'); } });
  assert.deepEqual(said, [{ ok: false, error: 'pc_only' }]);
});

test('the action reaches it, and is not offered as a Deck key', async () => {
  const seen = [];
  const { runAction } = makeVoiceActions({ setDevice: async (...a) => { seen.push(a); return { ok: true }; } });
  assert.deepEqual(await runAction({ type: 'discordDevice', side: 'input', device: 'default' }), { ok: true });
  assert.deepEqual(seen, [['input', 'default']]);
  assert.equal(ACTION_CATALOG.find((a) => a.type === 'discordDevice').hidden, true);
});

test('favourite sounds keep the short ids of Discord’s own sounds, and nothing else', () => {
  assert.deepEqual(normalizeSnowflakeList(['1', '700000000000000001', '1', 'x', '', null, '-3'], 50, 1), ['1', '700000000000000001']);
  assert.deepEqual(normalizeSnowflakeList(['1', '700000000000000001']), ['700000000000000001'], 'the other lists are as before');
});
