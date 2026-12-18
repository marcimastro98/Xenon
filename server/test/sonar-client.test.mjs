// SteelSeries GG Sonar client (server/audio/sonar-*.js) against a fake GG and a fake Sonar that
// answer as the real ones were measured to (sonar-fakes.mjs): discovery through coreProps.json and
// GG's /subApps, a stale file, a Sonar restarted on another port, both modes, a write in the
// wrong mode, a write Sonar did not apply, clamping, the chat mix and the mode switch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startRig, writeCoreProps, deadPort, sonarRunning, sonarStopped } from './sonar-fakes.mjs';

const require = createRequire(import.meta.url);
const { createSonar, writePath, writeOutcome } = require('../audio/sonar-client.js');
const { findSonar, corePropsPath, ggInstalled } = require('../audio/sonar-discovery.js');
const { parseGgAddress, parseSonarAddress, loopbackRequest } = require('../audio/sonar-http.js');
const { checkSonarAction } = require('../actions/registry-sonar.js');

const on = async () => ({ enabled: true });
const channel = (state, id) => state.channels.find((c) => c.id === id);
// An action as the registry would hand it on, checked by registry-sonar.js first.
const op = (action) => { const c = checkSonarAction(action); assert.equal(c.ok, true, JSON.stringify(c)); return c.op; };

async function withRig(fn) {
  const rig = await startRig();
  try { await fn(rig, createSonar(on, { corePropsFile: rig.file })); } finally { await rig.stop(); }
}

test('addresses: only a loopback host with a port is followed', () => {
  assert.deepEqual(parseGgAddress('127.0.0.1:6327'), { host: '127.0.0.1', port: 6327 });
  assert.deepEqual(parseGgAddress('[::1]:6327'), { host: '::1', port: 6327 });
  for (const bad of ['192.168.1.20:6327', 'localhost:6327', 'example.com:443', '127.0.0.1', '127.0.0.1:0', '127.0.0.1:70000', '', null, 6327]) {
    assert.equal(parseGgAddress(bad), null, String(bad));
  }
  assert.deepEqual(parseSonarAddress('http://127.0.0.1:61234'), { host: '127.0.0.1', port: 61234 });
  for (const bad of ['https://127.0.0.1:61234', 'http://10.0.0.2:61234', 'http://127.0.0.1', 'http://user:pw@127.0.0.1:1', 'http://127.0.0.1:1/x', 'nonsense']) {
    assert.equal(parseSonarAddress(bad), null, bad);
  }
});

test('coreProps lives under ProgramData, and nowhere without it', () => {
  assert.equal(corePropsPath({}), '');
  assert.match(corePropsPath({ PROGRAMDATA: 'C:\\ProgramData' }), /SteelSeries.GG.coreProps\.json$/);
});

test('discovery: GG answers over its self-signed HTTPS and names Sonar\'s port', async () => {
  await withRig(async (rig) => {
    const found = await findSonar(rig.file);
    assert.deepEqual(found, { ok: true, base: { host: '127.0.0.1', port: rig.sonar.port } });
    assert.deepEqual(rig.gg.seen, ['/subApps']);
    assert.equal(await ggInstalled(rig.file), true);
  });
});

test('discovery: no file, a non-loopback address, a stale file, Sonar off', async () => {
  // No usable coreProps means no GG here: its own code, so the tile keeps "GG is not installed".
  assert.deepEqual(await findSonar(''), { ok: false, error: 'sonar_gg_missing' });
  assert.deepEqual(await findSonar('/nonexistent/coreProps.json'), { ok: false, error: 'sonar_gg_missing' });
  assert.equal((await createSonar(on, { corePropsFile: '' }).read()).error, 'sonar_gg_missing');
  assert.deepEqual(await createSonar(on, { corePropsFile: '' }).runAction({ kind: 'mode', mode: 'toggle' }), { ok: false, error: 'sonar_gg_missing' });
  assert.equal(await ggInstalled(''), false);

  const remote = writeCoreProps('192.0.2.10:6327');
  try {
    assert.deepEqual(await findSonar(remote.file), { ok: false, error: 'sonar_gg_missing' });
    assert.equal(await ggInstalled(remote.file), false);
  } finally { remote.remove(); }

  // GG quit: the file stays, nothing answers at its address.
  const stale = writeCoreProps(`127.0.0.1:${await deadPort()}`);
  try {
    assert.deepEqual(await findSonar(stale.file), { ok: false, error: 'sonar_gg_not_running' });
    const state = await createSonar(on, { corePropsFile: stale.file }).read();
    assert.equal(state.connected, false);
    assert.equal(state.error, 'sonar_gg_not_running');
  } finally { stale.remove(); }

  await withRig(async (rig, sonar) => {
    rig.ggState.info = sonarStopped;
    assert.deepEqual(await findSonar(rig.file), { ok: false, error: 'sonar_not_running' });
    assert.equal((await sonar.read()).error, 'sonar_not_running');
    // GG naming a Sonar address off this machine is not followed.
    rig.ggState.info = () => sonarRunning(rig.sonar.port, '192.0.2.10');
    assert.deepEqual(await findSonar(rig.file), { ok: false, error: 'sonar_unavailable' });
  });
});

test('classic mode: every channel and the master, channel volumes already scaled by the master', async () => {
  await withRig(async (rig, sonar) => {
    rig.sonar.mixer.classic.master.volume = 0.5;
    rig.sonar.mixer.classic.game.volume = 0.8;
    const state = await sonar.read();
    assert.equal(state.enabled, true);
    assert.equal(state.connected, true);
    assert.equal(state.mode, 'classic');
    assert.deepEqual(state.channels.map((c) => c.id), ['game', 'chatRender', 'media', 'aux', 'chatCapture', 'master']);
    assert.deepEqual(channel(state, 'game'), { id: 'game', volume: 40, muted: false });
    assert.deepEqual(channel(state, 'master'), { id: 'master', volume: 50, muted: false });
    assert.equal(state.mixes, undefined);
    assert.deepEqual(state.chatMix, { available: true, balance: 0, state: 'enabled' });
    assert.equal(state.error, undefined);
  });
});

test('stream mode: both mixes, channels are the monitoring mix', async () => {
  await withRig(async (rig, sonar) => {
    rig.sonar.mixer.mode = 'stream';
    rig.sonar.mixer.stream.streaming.media.volume = 0.25;
    rig.sonar.mixer.stream.monitoring.media.volume = 0.75;
    rig.sonar.mixer.stream.streaming.chatCapture.muted = true;
    const state = await sonar.read();
    assert.equal(state.mode, 'stream');
    assert.deepEqual(channel(state, 'media'), { id: 'media', volume: 75, muted: false });
    assert.deepEqual(state.mixes.monitoring, state.channels);
    assert.deepEqual(state.mixes.streaming.find((c) => c.id === 'media'), { id: 'media', volume: 25, muted: false });
    assert.equal(state.mixes.streaming.find((c) => c.id === 'chatCapture').muted, true);
  });
});

test('writes: volume and mute in classic, per mix in stream', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'chatRender', value: '30' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'chatRender').volume, 30);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMute', channel: 'media', mode: 'toggle' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'media').muted, true);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMute', channel: 'media', mode: 'toggle' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'media').muted, false);
    assert.ok(rig.sonar.calls.includes('PUT /volumeSettings/classic/chatRender/Volume/0.3'));

    rig.sonar.mixer.mode = 'stream';
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '10', mix: 'streaming' })), { ok: true });
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMute', channel: 'aux', mode: 'mute' })), { ok: true });
    const state = await sonar.read();
    assert.equal(state.mixes.streaming.find((c) => c.id === 'game').volume, 10);
    assert.equal(state.mixes.monitoring.find((c) => c.id === 'game').volume, 50, 'the other mix is untouched');
    assert.equal(state.mixes.monitoring.find((c) => c.id === 'aux').muted, true, 'no mix named = monitoring');
    assert.ok(rig.sonar.calls.includes('PUT /volumeSettings/streamer/streaming/game/volume/0.1'));
  });
});

test('steps: up and down from the volume Sonar has now, held inside 0..100, per mix in stream', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', mode: 'up', value: '5' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'game').volume, 55);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', mode: 'down', value: '200' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'game').volume, 0);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', mode: 'up', value: '300' })), { ok: true });
    assert.ok(rig.sonar.calls.includes('PUT /volumeSettings/classic/game/Volume/1'));

    rig.sonar.mixer.mode = 'stream';
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', mode: 'down', value: '10', mix: 'streaming' })), { ok: true });
    const state = await sonar.read();
    assert.equal(state.mixes.streaming.find((c) => c.id === 'game').volume, 40);
    assert.equal(state.mixes.monitoring.find((c) => c.id === 'game').volume, 50, 'the other mix is untouched');
  });
});

test('wrong mode: a mix named in classic, and a read caught between two modes', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '10', mix: 'streaming' })), { ok: false, error: 'sonar_wrong_mode' });
    assert.ok(!rig.sonar.calls.some((c) => c.startsWith('PUT ')), 'nothing was written');

    // Sonar answers 500 to a route of the other mode; a write that hits it is a named error.
    rig.sonar.mixer.modeLies = true;
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '10' })), { ok: false, error: 'sonar_wrong_mode' });
    const state = await sonar.read();
    assert.equal(state.connected, false);
    assert.equal(state.error, 'sonar_wrong_mode');
  });
  assert.deepEqual(writeOutcome({ status: 500, body: { error: 'Cannot be called in current mode' } }, 'game'), { ok: false, error: 'sonar_wrong_mode' });
});

test('a 200 with `devices: {}` was not applied, and the state says so until a write lands', async () => {
  await withRig(async (rig, sonar) => {
    rig.sonar.mixer.devicesOff = true;
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' })), { ok: false, error: 'sonar_not_applied' });
    assert.equal(channel(await sonar.read(), 'game').volume, 50);
    assert.equal((await sonar.read()).error, 'sonar_not_applied');
    rig.sonar.mixer.devicesOff = false;
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' })), { ok: true });
    assert.equal((await sonar.read()).error, undefined);
  });
  assert.deepEqual(writeOutcome({ status: 200, body: { masters: {}, devices: {} } }, 'game'), { ok: false, error: 'sonar_not_applied' });
  assert.deepEqual(writeOutcome({ status: 200, body: { masters: { classic: { volume: 1 } }, devices: {} } }, 'master'), { ok: true });
  // A 200 that does not name what changed is never reported as done.
  assert.deepEqual(writeOutcome({ status: 200, body: 'ok' }, 'game'), { ok: false, error: 'sonar_unavailable' });
  assert.deepEqual(writeOutcome({ status: 200, body: null }, 'game'), { ok: false, error: 'sonar_unavailable' });
  assert.deepEqual(writeOutcome({ status: 200, body: [] }, 'game'), { ok: false, error: 'sonar_unavailable' });
  assert.deepEqual(writeOutcome({ status: 200, body: { masters: { classic: {} } } }, 'game'), { ok: false, error: 'sonar_not_applied' });
  assert.deepEqual(writeOutcome({ status: 200, body: { devices: [1] } }, 'game'), { ok: false, error: 'sonar_not_applied' });
});

test('"not applied" clears once Sonar is a new process, the switch goes off, or any write lands', async () => {
  await withRig(async (rig, sonar) => {
    const refuse = async () => {
      rig.sonar.mixer.devicesOff = true;
      assert.equal((await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' }))).error, 'sonar_not_applied');
      rig.sonar.mixer.devicesOff = false;
      assert.equal((await sonar.read()).error, 'sonar_not_applied');
    };
    // Sonar restarted (its devices back, on a new port): the next read is clean, no fader moved.
    await refuse();
    await rig.sonar.restart();
    rig.ggState.info = () => sonarRunning(rig.sonar.port);
    assert.equal((await sonar.read()).error, undefined);
    // close() starts over.
    await refuse();
    sonar.close();
    assert.equal((await sonar.read()).error, undefined);
  });
  // The same Sonar looked up again (one request timed out, GG names the same port), or a mode
  // change that lands: neither says the devices that refused now work, so the notice stays.
  {
    const rig = await startRig();
    let failNextChat = false;
    const request = async (target, what) => {
      if (failNextChat && what.path === '/v1/chatMix') { failNextChat = false; throw Object.assign(new Error('timeout'), { code: 'timeout' }); }
      return loopbackRequest(target, what);
    };
    const sonar = createSonar(on, { corePropsFile: rig.file, request });
    try {
      rig.sonar.mixer.devicesOff = true;
      assert.equal((await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' }))).error, 'sonar_not_applied');
      failNextChat = true;
      await sonar.read();
      assert.equal((await sonar.read()).error, 'sonar_not_applied');
      assert.deepEqual(await sonar.runAction(op({ type: 'sonarMode', mode: 'toggle' })), { ok: true });
      assert.equal((await sonar.read()).error, 'sonar_not_applied');
    } finally { await rig.stop(); }
  }
  // The master answers even while the devices refuse, so a master write that lands proves
  // nothing; and a refusal still counts when another request failed while it was in flight.
  {
    const rig = await startRig();
    let failMode = false;
    let slowPut = null;
    let putReached = () => {};
    const request = async (target, what) => {
      if (failMode && what.path === '/mode') { failMode = false; throw Object.assign(new Error('timeout'), { code: 'timeout' }); }
      if (slowPut && what.method === 'PUT') { const wait = slowPut; slowPut = null; putReached(); await wait; }
      return loopbackRequest(target, what);
    };
    const sonar = createSonar(on, { corePropsFile: rig.file, request });
    try {
      rig.sonar.mixer.devicesOff = true;
      assert.equal((await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' }))).error, 'sonar_not_applied');
      assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'master', value: '80' })), { ok: true });
      assert.deepEqual(await sonar.runAction(op({ type: 'sonarMute', channel: 'master', mode: 'toggle' })), { ok: true });
      assert.equal((await sonar.read()).error, 'sonar_not_applied');

      sonar.close();
      let release;
      slowPut = new Promise((r) => { release = r; });
      // The other request fails only once the write is in flight, not after a fixed wait a slow runner overran.
      const inFlight = new Promise((r) => { putReached = r; });
      const write = sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '30' }));
      await inFlight;
      failMode = true;
      await sonar.read();
      release();
      assert.equal((await write).error, 'sonar_not_applied');
      assert.equal((await sonar.read()).error, 'sonar_not_applied');
    } finally { await rig.stop(); }
  }
  // Switched off and on again: the old refusal is not carried over.
  const rig = await startRig();
  let enabled = true;
  const sonar = createSonar(async () => ({ enabled }), { corePropsFile: rig.file });
  try {
    rig.sonar.mixer.devicesOff = true;
    await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '20' }));
    rig.sonar.mixer.devicesOff = false;
    enabled = false;
    await sonar.read();
    enabled = true;
    assert.equal((await sonar.read()).error, undefined);
  } finally { await rig.stop(); }
});

test('clamping: out-of-range numbers land on the edge Sonar accepts', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '250' })), { ok: true });
    assert.ok(rig.sonar.calls.includes('PUT /volumeSettings/classic/game/Volume/1'));
    assert.equal(channel(await sonar.read(), 'game').volume, 100);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'game', value: '-5' })), { ok: true });
    assert.equal(channel(await sonar.read(), 'game').volume, 0);
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarChatMix', value: '-300' })), { ok: true });
    assert.ok(rig.sonar.calls.includes('PUT /v1/chatMix?balance=-1'));
    assert.equal((await sonar.read()).chatMix.balance, -100);
  });
  assert.equal(writePath('classic', 'game', 'monitoring', 'volume', '0.5'), '/volumeSettings/classic/game/Volume/0.5');
  assert.equal(writePath('stream', 'game', 'streaming', 'mute', 'true'), '/volumeSettings/streamer/streaming/game/isMuted/true');
});

test('chat mix: changed only while Sonar says it is enabled', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarChatMix', value: '40' })), { ok: true });
    assert.deepEqual((await sonar.read()).chatMix, { available: true, balance: 40, state: 'enabled' });

    rig.sonar.mixer.chatMix.state = 'differentDeviceSelected';
    const state = await sonar.read();
    assert.deepEqual(state.chatMix, { available: false, balance: 40, state: 'differentDeviceSelected' });
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarChatMix', value: '0' })), { ok: false, error: 'sonar_chatmix_different_device' });

    // Only that state means "Game and Chat on different devices": any other one gets the general code,
    // so the sentence shown never names a cause Sonar did not report.
    for (const other of ['noDeviceSelected', 'disabled', 'somethingNew']) {
      rig.sonar.mixer.chatMix.state = other;
      assert.deepEqual(await sonar.runAction(op({ type: 'sonarChatMix', value: '0' })), { ok: false, error: 'sonar_chatmix_unavailable' }, other);
    }
    assert.ok(!rig.sonar.calls.includes('PUT /v1/chatMix?balance=0'), 'a refused chat mix never reaches Sonar');

    rig.sonar.mixer.chatMix.state = '<b>odd</b>';
    assert.equal((await sonar.read()).chatMix.state, 'unknown', 'an unexpected state is not passed on as text');
  });
});

test('mode: toggle, a named mode, and the same mode as a no-op', async () => {
  await withRig(async (rig, sonar) => {
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMode', mode: 'toggle' })), { ok: true });
    assert.equal(rig.sonar.mixer.mode, 'stream');
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMode', mode: 'stream' })), { ok: true });
    assert.equal(rig.sonar.calls.filter((c) => c.startsWith('PUT /mode/')).length, 1, 'already in stream: nothing sent');
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarMode', mode: 'classic' })), { ok: true });
    assert.equal((await sonar.read()).mode, 'classic');
  });
});

test('Sonar restarted on another port: the next call asks GG again', async () => {
  await withRig(async (rig, sonar) => {
    assert.equal((await sonar.read()).connected, true);
    const before = rig.gg.seen.length;
    await rig.sonar.restart();
    assert.deepEqual(await sonar.runAction(op({ type: 'sonarVolume', channel: 'aux', value: '60' })), { ok: true });
    assert.equal(rig.gg.seen.length, before + 1, 'one more /subApps');
    assert.equal(channel(await sonar.read(), 'aux').volume, 60);

    // Sonar gone and GG saying so: a named error, then back once it runs again.
    await rig.sonar.stop();
    rig.ggState.info = sonarStopped;
    assert.equal((await sonar.read()).error, 'sonar_not_running');
    await rig.sonar.restart();
    rig.ggState.info = () => sonarRunning(rig.sonar.port);
    assert.equal((await sonar.read()).connected, true);
  });
});

test('switched off in Settings: actions answer sonar_off and reach nothing', async () => {
  await withRig(async (rig) => {
    const off = createSonar(async () => ({ enabled: false }), { corePropsFile: rig.file });
    assert.deepEqual(await off.runAction(op({ type: 'sonarMode', mode: 'toggle' })), { ok: false, error: 'sonar_off' });
    const broken = createSonar(async () => { throw new Error('settings unreadable'); }, { corePropsFile: rig.file });
    assert.deepEqual(await broken.runAction(op({ type: 'sonarMode', mode: 'toggle' })), { ok: false, error: 'sonar_off' });
    assert.deepEqual(rig.gg.seen, []);
    assert.deepEqual(rig.sonar.calls, []);
  });
});

test('switched off in Settings: a read answers the off state and asks neither GG nor Sonar', async () => {
  await withRig(async (rig) => {
    const off = createSonar(async () => ({ enabled: false }), { corePropsFile: rig.file });
    const state = await off.read();
    assert.deepEqual(state, { enabled: false, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' } });
    const broken = createSonar(async () => { throw new Error('settings unreadable'); }, { corePropsFile: rig.file });
    assert.equal((await broken.read()).enabled, false);
    assert.deepEqual(rig.gg.seen, []);
    assert.deepEqual(rig.sonar.calls, []);
  });
});
