// The microphone key that did nothing with no dashboard open.
//
// Reported on macOS in "widgets only": the Mute microphone key in Bit's pocket
// answered ok and the microphone stayed on. The mute needs the microphone's id,
// which only a read of the audio devices fills in, and with no dashboard open
// nothing had read them: the command was never sent. Pinned here: the devices
// are read first when nothing knows the microphone, the outcome is true only
// when the system took the change, and the callers report a failure as one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { setMicMute } = require('../audio/mic-mute.js');
const { micMuteKey } = require('../audio/mic-key.js');
const tools = require('../audio/tools.js').branches;

function fakes(cache, { readFills = '', failExec = false } = {}) {
  const calls = { exec: [], reads: 0 };
  return {
    calls,
    deps: {
      cache,
      read: async () => { calls.reads++; if (readFills) cache.micId = readFills; },
      exec: async (args) => { calls.exec.push(args); if (failExec) throw new Error('no device'); },
    },
  };
}

test('an empty cache reads the devices before muting, then mutes that microphone', async () => {
  const cache = { micId: '', speakerName: '' };
  const { calls, deps } = fakes(cache, { readFills: 'Built-in Microphone' });
  assert.equal(await setMicMute(true, deps), true);
  assert.equal(calls.reads, 1);
  assert.deepEqual(calls.exec, [['/Mute', 'Built-in Microphone']]);
});

test('a known microphone is muted without reading the devices again', async () => {
  const { calls, deps } = fakes({ micId: 'Mic', speakerName: 'Speakers' });
  assert.equal(await setMicMute(false, deps), true);
  assert.equal(calls.reads, 0);
  assert.deepEqual(calls.exec, [['/Unmute', 'Mic']]);
});

test('no microphone anywhere is a failure, not a silent yes', async () => {
  const { calls, deps } = fakes({ micId: '', speakerName: '' });
  assert.equal(await setMicMute(true, deps), false);
  assert.deepEqual(calls.exec, []);
});

test('a command the system refused is a failure', async () => {
  const { deps } = fakes({ micId: 'Mic', speakerName: '' }, { failExec: true });
  assert.equal(await setMicMute(true, deps), false);
});

test('Bit says the microphone is muted only when it is', async () => {
  const { audioCache } = require('../audio/device-cache.js');
  audioCache.muted = false;
  const refused = await tools['mute_mic']({ clientActions: [] }, { setMicMute: async () => false });
  assert.equal(refused.ok, false);
  assert.equal(audioCache.muted, false);
  const done = await tools['mute_mic']({ clientActions: [] }, { setMicMute: async () => true });
  assert.deepEqual([done.ok, done.muted, audioCache.muted], [true, true, true]);
  audioCache.muted = false;
});

test('a key press that changed nothing fails and leaves the key as it was', async () => {
  const cache = { micId: '', speakerName: '', muted: false };
  const { deps } = fakes(cache);
  await assert.rejects(micMuteKey('toggle', deps), /microphone unavailable/);
  assert.equal(cache.muted, false);
  cache.micId = 'Mic';
  assert.deepEqual(await micMuteKey('toggle', deps), { muted: true });
  assert.deepEqual(await micMuteKey('mute', deps), { muted: true });
  assert.deepEqual(await micMuteKey('unmute', deps), { muted: false });
});
