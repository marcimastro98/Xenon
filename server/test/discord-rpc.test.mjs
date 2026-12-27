import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const dc = require('../discord/discord-rpc.js');
const reg = require('../actions/registry.js');
const { makeVoiceActions } = require('../discord/rpc-voice-actions.js');
const { PC_ONLY, FREE } = require('../paired/remote-actions.js');
const { validateAction, actionSpec } = require('../js/deck/deck-actions.js');

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return true;
}

// ── Pure helpers ─────────────────────────────────────────────────────────────

test('isSnowflake accepts channel ids, rejects junk', () => {
  assert.equal(dc.isSnowflake('199737254929760257'), true);
  assert.equal(dc.isSnowflake('12345'), true);
  assert.equal(dc.isSnowflake(''), false);
  assert.equal(dc.isSnowflake('abc'), false);
  assert.equal(dc.isSnowflake('123; rm -rf'), false);
  assert.equal(dc.isSnowflake(null), false);
  assert.equal(dc.isSnowflake('1'.repeat(30)), false);   // too long
});

test('toggleValue honours explicit words and flips on toggle', () => {
  assert.equal(dc.toggleValue('mute', false, 'mute', 'unmute'), true);
  assert.equal(dc.toggleValue('unmute', true, 'mute', 'unmute'), false);
  assert.equal(dc.toggleValue('toggle', false, 'mute', 'unmute'), true);
  assert.equal(dc.toggleValue('toggle', true, 'mute', 'unmute'), false);
  assert.equal(dc.toggleValue('deafen', false, 'deafen', 'undeafen'), true);
});

test('nextPttType maps modes and flips on toggle', () => {
  assert.equal(dc.nextPttType('ptt'), 'PUSH_TO_TALK');
  assert.equal(dc.nextPttType('vad'), 'VOICE_ACTIVITY');
  assert.equal(dc.nextPttType('toggle', 'PUSH_TO_TALK'), 'VOICE_ACTIVITY');
  assert.equal(dc.nextPttType('toggle', 'VOICE_ACTIVITY'), 'PUSH_TO_TALK');
  assert.equal(dc.nextPttType('toggle', undefined), 'PUSH_TO_TALK');
});

test('isSoundId accepts default + guild sound ids, rejects junk', () => {
  assert.equal(dc.isSoundId('1'), true);                     // built-in default sound
  assert.equal(dc.isSoundId('199737254929760257'), true);    // guild snowflake
  assert.equal(dc.isSoundId(''), false);
  assert.equal(dc.isSoundId('abc'), false);
  assert.equal(dc.isSoundId('1; rm -rf'), false);
  assert.equal(dc.isSoundId(null), false);
});

test('parseSoundRef splits guild|sound and tolerates a bare id', () => {
  assert.deepEqual(dc.parseSoundRef('199737254929760257|123'), { guildId: '199737254929760257', soundId: '123' });
  assert.deepEqual(dc.parseSoundRef('|7'), { guildId: '', soundId: '7' });    // default sound, no guild
  assert.deepEqual(dc.parseSoundRef('42'), { guildId: '', soundId: '42' });   // bare id (forward-compat)
  assert.deepEqual(dc.parseSoundRef(null), { guildId: '', soundId: '' });
});

test('normNotification projects a NOTIFICATION_CREATE payload to the client-safe shape', () => {
  assert.deepEqual(dc.normNotification({
    title: 'luca (#general, Xenon)', body: 'ciao!',
    icon_url: 'https://cdn.discordapp.com/avatars/1/a.png', channel_id: '199737254929760257',
  }), {
    title: 'luca (#general, Xenon)', body: 'ciao!',
    icon: 'https://cdn.discordapp.com/avatars/1/a.png', channelId: '199737254929760257',
    // A plain message notification carries no message object, so there is no
    // type to report. null, not absent: the Calls classifier reads this field
    // and "Discord did not say" has to be distinguishable from "type 0".
    messageType: null,
  });
});

test('normNotification carries the message TYPE, which is how a ringing call is known', () => {
  // Type 3 is CALL. It is the only language-independent "this is a call" signal
  // anywhere in the product — everything else reads notification wording — so
  // the projection must keep it, and must keep nothing else of the message.
  const n = dc.normNotification({
    title: 'luca', body: '', channel_id: '199737254929760257',
    message: { type: 3, id: '9', content: 'private', author: { id: '1', username: 'luca' } },
  });
  assert.equal(n.messageType, 3);
  assert.equal(n.channelId, '199737254929760257', 'the channel is what answering needs');
  assert.deepEqual(Object.keys(n).sort(), ['body', 'channelId', 'icon', 'messageType', 'title'],
    'no part of the message object other than its type may travel');
});

test('normNotification refuses a message type that is not a number', () => {
  for (const type of ['3', null, {}, NaN, undefined]) {
    const n = dc.normNotification({ title: 't', body: 'b', message: { type } });
    assert.equal(n.messageType, null, JSON.stringify(type) + ' must not become a type');
  }
});

test('normNotification caps lengths and drops payloads with no usable text', () => {
  const long = dc.normNotification({ title: 'T'.repeat(500), body: 'B'.repeat(500) });
  assert.equal(long.title.length, 140);
  assert.equal(long.body.length, 280);
  assert.equal(dc.normNotification({ icon_url: 'https://x/y.png', channel_id: '12345' }), null);
  assert.equal(dc.normNotification(null), null);
  assert.equal(dc.normNotification('junk'), null);
  // Non-string fields never leak through as "[object Object]".
  assert.equal(dc.normNotification({ title: { toString: () => 'x' } }), null);
});

test('normNotification enforces the https-only icon scheme and validates the channel id', () => {
  assert.equal(dc.normNotification({ title: 't', icon_url: 'javascript:alert(1)' }).icon, '');
  assert.equal(dc.normNotification({ title: 't', icon_url: 'data:image/png;base64,AAAA' }).icon, '');
  assert.equal(dc.normNotification({ title: 't', icon_url: 'http://cdn.discordapp.com/a.png' }).icon, '');
  assert.equal(dc.normNotification({ title: 't', icon_url: 'not a url' }).icon, '');
  assert.equal(dc.normNotification({ title: 't', icon_url: 'https://cdn.discordapp.com/a.png' }).icon, 'https://cdn.discordapp.com/a.png');
  assert.equal(dc.normNotification({ title: 't', channel_id: 'abc' }).channelId, '');
  assert.equal(dc.normNotification({ title: 't', channel_id: '199737254929760257' }).channelId, '199737254929760257');
});

test('normSound accepts sound_id|id, drops a non-snowflake guild, needs a numeric id', () => {
  assert.deepEqual(dc.normSound({ sound_id: '123', guild_id: '199737254929760257', name: 'Airhorn' }),
    { id: '123', guildId: '199737254929760257', name: 'Airhorn' });
  assert.deepEqual(dc.normSound({ id: '7', name: 'Quack' }), { id: '7', guildId: '', name: 'Quack' });   // default sound
  assert.deepEqual(dc.normSound({ sound_id: '9', guild_id: 'x' }), { id: '9', guildId: '', name: '9' }); // bad guild dropped, name → id
  assert.equal(dc.normSound({ name: 'no id' }), null);
  assert.equal(dc.normSound(null), null);
});

test('nudgedVolume steps by 10 and clamps to range', () => {
  assert.equal(dc.nudgedVolume(50, 'up', 100), 60);
  assert.equal(dc.nudgedVolume(50, 'down', 100), 40);
  assert.equal(dc.nudgedVolume(95, 'up', 100), 100);      // clamp high
  assert.equal(dc.nudgedVolume(5, 'down', 100), 0);       // clamp low
  assert.equal(dc.nudgedVolume(195, 'up', 200), 200);     // output range
  assert.equal(dc.nudgedVolume(NaN, 'up', 100), 10);      // undefined current → 0-based
});

test('userVolumeAbs keeps Discord\'s full per-user range and rejects loud', () => {
  assert.equal(dc.userVolumeAbs('60'), 60);
  assert.equal(dc.userVolumeAbs('60,5'), 61);       // decimal comma, rounded
  assert.equal(dc.userVolumeAbs('200'), 200);       // the per-user slider really does reach 200
  assert.equal(dc.userVolumeAbs('400'), 200);       // clamped, not refused
  assert.equal(dc.userVolumeAbs('-5'), 0);
  // Empty must NOT become 0: a blank value silencing someone is the loud failure.
  assert.equal(dc.userVolumeAbs(''), null);
  assert.equal(dc.userVolumeAbs('   '), null);
  assert.equal(dc.userVolumeAbs(null), null);
  assert.equal(dc.userVolumeAbs('loud'), null);
});

test('userVolumeFor nudges from the member\'s current volume and defaults to 100', () => {
  assert.equal(dc.userVolumeFor('up', 60), 70);
  assert.equal(dc.userVolumeFor('down', 60), 50);
  assert.equal(dc.userVolumeFor('up', 195), 200);           // clamp to the per-user max
  assert.equal(dc.userVolumeFor('down', 5), 0);
  // Discord didn't report a volume → treat it as the documented 100 default, so
  // a first nudge moves from where the person actually is, not from silence.
  assert.equal(dc.userVolumeFor('up', null), 110);
  assert.equal(dc.userVolumeFor('down', null), 90);
  assert.equal(dc.userVolumeFor('set', 60, '35'), 35);
  assert.equal(dc.userVolumeFor('set', 60, ''), null);
});

test('encodeFrame / createDecoder round-trip, incl. split across chunks', () => {
  const a = dc.encodeFrame(0, { v: 1, client_id: 'x' });
  const b = dc.encodeFrame(1, { cmd: 'AUTHENTICATE', nonce: 'n1' });
  const got = [];
  const push = dc.createDecoder((op, data) => got.push([op, data]));
  // Feed the two frames chopped at an arbitrary byte to exercise buffering.
  const all = Buffer.concat([a, b]);
  push(all.subarray(0, 5));
  push(all.subarray(5, a.length + 3));
  push(all.subarray(a.length + 3));
  assert.equal(got.length, 2);
  assert.deepEqual(got[0], [0, { v: 1, client_id: 'x' }]);
  assert.deepEqual(got[1], [1, { cmd: 'AUTHENTICATE', nonce: 'n1' }]);
});

// A length that cannot be true used to hang the engine (minus eight left the buffer where it
// was, so the loop never ended) or keep every later byte in memory (two billion to wait for).
const frameOfLength = (len) => {
  const head = Buffer.alloc(8);
  head.writeInt32LE(1, 0);
  head.writeInt32LE(len, 4);
  return Buffer.concat([head, Buffer.from('{}')]);
};

test('createDecoder stops at a frame whose length cannot be true', () => {
  for (const len of [-8, -1, -2147483648, 16 * 1024 * 1024 + 1, 2147483647]) {
    const got = [];
    let broken = 0;
    const push = dc.createDecoder((op, data) => got.push([op, data]), () => { broken += 1; });
    push(dc.encodeFrame(1, { cmd: 'BEFORE' }));
    push(frameOfLength(len));
    push(dc.encodeFrame(1, { cmd: 'AFTER' }));
    assert.deepEqual(got, [[1, { cmd: 'BEFORE' }]], 'length ' + len + ': what came before is delivered, nothing after');
    assert.equal(broken, 1, 'length ' + len + ': the caller is told once');
  }
  // The largest frame allowed is still read, and nobody has to be listening for the bad ones.
  const quiet = dc.createDecoder(() => {});
  quiet(frameOfLength(-8));
  quiet(dc.encodeFrame(1, { cmd: 'AFTER' }));
});

test('a pipe that sends such a frame is closed, and the command waiting on it fails', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const sock = fakePipe();
  let destroyed = 0;
  const answer = sock.write;
  // The first command after sign-in is answered with a broken frame instead of a reply.
  sock.write = (buf) => {
    const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
    if (buf.readInt32LE(0) === 1 && msg.cmd !== 'AUTHENTICATE') { queueMicrotask(() => sock.emit('data', frameOfLength(-8))); return true; }
    return answer(buf);
  };
  sock.destroy = () => { destroyed += 1; queueMicrotask(() => sock.emit('close')); };
  const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: 'secret', tokensFile, connect: () => Promise.resolve(sock) });
  const out = await p.listSoundboardSounds();
  assert.deepEqual(out, [], 'the list degrades to empty, as when Discord is closed');
  assert.ok(destroyed >= 1, 'the pipe was closed');
  p.close();
});

// ── Camera and screen share ──────────────────────────────────────────────────

function callActions({ allowed = true, channel = '300000000000000001', screen = false, game = false } = {}) {
  const sent = [];
  let shown = 0;
  const watchState = { screen };
  const actions = makeVoiceActions({
    userOverrides: new Map(), selfUserId: async () => '', playSoundboard: async () => ({ ok: true }), bumpIdle: () => {},
    currentChannelId: async () => channel, command: async (cmd) => { sent.push(cmd); if (game) watchState.screen = true; }, callAllowed: async () => allowed,
    watchState, showDiscord: () => { shown += 1; },
  });
  return { run: actions.runAction, sent, shown: () => shown };
}

test('the camera and screen keys do nothing without the permission or outside a call, and say which', async () => {
  const noScope = callActions({ allowed: false });
  assert.deepEqual(await noScope.run({ type: 'discordCamera' }), { ok: false, error: 'scope_missing' });
  const noCall = callActions({ channel: null });
  assert.deepEqual(await noCall.run({ type: 'discordScreen' }), { ok: false, error: 'not_in_voice' });
  assert.deepEqual([noScope.sent, noCall.sent, noCall.shown()], [[], [], 0]);
});

test('starting a share brings Discord forward, where the choice is made; stopping it does not', async () => {
  const start = callActions();
  assert.deepEqual(await start.run({ type: 'discordScreen' }), { ok: true, screen: 'choose' });
  assert.deepEqual([start.sent, start.shown()], [['TOGGLE_SCREENSHARE'], 1]);
  const stop = callActions({ screen: true });
  await stop.run({ type: 'discordScreen' });
  assert.equal(stop.shown(), 0);
  const cam = callActions();
  await cam.run({ type: 'discordCamera' });
  assert.deepEqual([cam.sent, cam.shown()], [['TOGGLE_VIDEO'], 0]);
});

test('with a game open Discord shares it at once: its window stays where it is', async () => {
  const p = callActions({ game: true });
  assert.deepEqual(await p.run({ type: 'discordScreen' }), { ok: true, screen: 'game' });
  assert.equal(p.shown(), 0);
});

test('a paired phone and a widget cannot turn the camera on or share the screen', () => {
  const surface = require('../widget-sdk/surface.js');
  for (const type of ['discordCamera', 'discordScreen']) {
    assert.ok(PC_ONLY.has(type) && !FREE.has(type), type);
    assert.doesNotMatch(JSON.stringify(surface), new RegExp(type));
  }
});

// ── Registry dispatch ────────────────────────────────────────────────────────

test('registry routes every discord action through deps.discord', async () => {
  const seen = [];
  const deps = { discord: (action) => { seen.push(action); return Promise.resolve({ ok: true }); } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'discordMute', mode: 'mute' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'discordDeafen', mode: 'toggle' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'discordJoin', channel: '199737254929760257' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'discordLeave' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'discordAudioToggle', feature: 'noise_suppression' }), { ok: true });
  // The dispatcher forwards the VALIDATED action (mode coerced, channel kept).
  assert.equal(seen.length, 5);
  assert.equal(seen[0].type, 'discordMute');
  assert.equal(seen[2].channel, '199737254929760257');
});

test('registry routes discordSoundboard through deps.discord', async () => {
  const seen = [];
  const deps = { discord: (action) => { seen.push(action); return Promise.resolve({ ok: true }); } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'discordSoundboard', sound: '199737254929760257|123' }), { ok: true });
  assert.equal(seen[0].type, 'discordSoundboard');
  assert.equal(seen[0].sound, '199737254929760257|123');
});

test('validateAction keeps discordSoundboard sound ref as capped text', () => {
  assert.deepEqual(validateAction({ type: 'discordSoundboard', sound: '199737254929760257|123', junk: 1 }),
    { type: 'discordSoundboard', sound: '199737254929760257|123' });
  assert.equal(validateAction({ type: 'discordSoundboard' }).sound, '');   // missing → empty default
});

test('registry degrades cleanly when discord dep is missing or fails', async () => {
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'discordMute', mode: 'mute' }), { ok: false, error: 'discord_unavailable' });
  const failing = { discord: () => Promise.resolve({ ok: false, error: 'not_connected' }) };
  assert.deepEqual(await reg.createRegistry(failing).run({ type: 'discordJoin', channel: '1' }), { ok: false, error: 'not_connected' });
});

test('registry routes the per-user voice actions through deps.discord', async () => {
  const seen = [];
  const deps = { discord: (action) => { seen.push(action); return Promise.resolve({ ok: true }); } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'discordUserVol', user: '900', mode: 'set', value: '60' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'discordUserMute', user: '900', mode: 'toggle' }), { ok: true });
  assert.deepEqual(seen[0], { type: 'discordUserVol', user: '900', mode: 'set', value: '60' });
  assert.deepEqual(seen[1], { type: 'discordUserMute', user: '900', mode: 'toggle' });
});

// SDK-only, like mediaSeek: the Deck editor must not offer a key whose target is
// a user id that only means anything while that person is in the channel.
test('the per-user voice actions are hidden from the Deck editor but validate', () => {
  for (const type of ['discordUserVol', 'discordUserMute']) {
    assert.equal(actionSpec(type).hidden, true, type + ' must be hidden from the picker');
  }
  // Unknown mode → first option; an unknown extra field is dropped; value is optional.
  assert.deepEqual(validateAction({ type: 'discordUserVol', user: '900', mode: 'bogus', junk: 1 }),
    { type: 'discordUserVol', user: '900', mode: 'up' });
  assert.deepEqual(validateAction({ type: 'discordUserMute', user: '900', mode: 'mute' }),
    { type: 'discordUserMute', user: '900', mode: 'mute' });
  // The id is free text here and re-validated as a snowflake in the provider.
  assert.equal(validateAction({ type: 'discordUserVol', user: '9'.repeat(80) }).user.length, 25);
});

test('validateAction coerces discord params to the catalog', () => {
  // Unknown mode → first option; unknown feature → first option.
  assert.equal(validateAction({ type: 'discordPtt', mode: 'bogus' }).mode, 'toggle');
  assert.equal(validateAction({ type: 'discordAudioToggle', feature: 'evil' }).feature, 'noise_suppression');
  // Channel is free text (validated as a snowflake later in the provider), capped.
  assert.equal(validateAction({ type: 'discordJoin', channel: '199737254929760257' }).channel, '199737254929760257');
});

// ── Provider (mocked pipe) ───────────────────────────────────────────────────

// A join with a non-snowflake channel is rejected BEFORE any socket is opened.
test('provider.runAction rejects a bad channel without connecting', async () => {
  let connected = false;
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => { connected = true; return Promise.reject(new Error('should not connect')); },
  });
  assert.deepEqual(await p.runAction({ type: 'discordJoin', channel: 'not-an-id' }), { ok: false, error: 'bad_channel' });
  assert.equal(connected, false);
});

// A minimal fake IPC pipe that speaks the handshake→READY→AUTHENTICATE dance and
// answers each command with a success frame echoing its nonce.
// Waits for something the provider does in its own time, up to five seconds, instead of
// guessing how long that takes on a busy machine. The assertion after it still decides.
const until = async (seen) => {
  for (let i = 0; i < 500 && !seen(); i++) await new Promise((r) => setTimeout(r, 10));
};

function fakePipe(onCommand) {
  const sock = new EventEmitter();
  sock.destroy = () => {};
  sock.write = (buf) => {
    const op = buf.readInt32LE(0);
    const len = buf.readInt32LE(4);
    const msg = JSON.parse(buf.subarray(8, 8 + len).toString('utf8'));
    queueMicrotask(() => {
      if (op === 0) { sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })); return; }
      if (op === 1 && msg.cmd === 'AUTHENTICATE') { sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHENTICATE', nonce: msg.nonce, data: {} })); return; }
      if (op === 1) {
        const data = onCommand ? onCommand(msg.cmd, msg.args) : {};
        // { rpcError: { code, message } } answers the command as Discord does when it refuses one.
        const frame = data && data.rpcError ? { cmd: msg.cmd, nonce: msg.nonce, evt: 'ERROR', data: data.rpcError } : { cmd: msg.cmd, nonce: msg.nonce, data };
        sock.emit('data', dc.encodeFrame(1, frame));
      }
    });
    return true;
  };
  return sock;
}

test('provider.login reports discord_not_running when no pipe connects', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_not_running')),
  });
  assert.deepEqual(await p.login(), { ok: false, error: 'discord_not_running' });
});

test('provider.login reports discord_pipe_busy distinctly (pipe exists but refused)', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_pipe_busy')),
  });
  assert.deepEqual(await p.login(), { ok: false, error: 'discord_pipe_busy' });
});

// Access-denied (Discord elevated) and pipe-busy both surface as EPERM-family
// failures but need opposite advice: "restart Discord un-elevated" vs "wait and
// retry". Conflating them told users to wait for something that never clears.
test('provider.login reports discord_pipe_denied distinctly (Discord elevated)', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_pipe_denied')),
  });
  assert.deepEqual(await p.login(), { ok: false, error: 'discord_pipe_denied' });
});

// An unexpected connector throw must not masquerade as a specific diagnosis.
test('provider.login falls back to discord_not_running on an unknown connect error', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('something_else_entirely')),
  });
  assert.deepEqual(await p.login(), { ok: false, error: 'discord_not_running' });
});

test('provider.login needs both client id and secret', async () => {
  const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: '', connect: () => Promise.reject(new Error('x')) });
  assert.equal(p.configured(), false);
  assert.deepEqual(await p.login(), { ok: false, error: 'no_client' });
});

test('provider.runAction drives the full handshake + SET over a mocked pipe', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const sent = [];
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      sent.push([cmd, args]);
      if (cmd === 'GET_VOICE_SETTINGS') return { mute: false, mode: { type: 'VOICE_ACTIVITY' }, input: { volume: 50 } };
      return {};
    })),
  });
  // Explicit mute needs no GET (value is known) → one SET_VOICE_SETTINGS.
  assert.deepEqual(await p.runAction({ type: 'discordMute', mode: 'mute' }), { ok: true });
  const set = sent.find((s) => s[0] === 'SET_VOICE_SETTINGS');
  assert.deepEqual(set[1], { mute: true });
  // A toggle reads current state first, then flips it.
  sent.length = 0;
  assert.deepEqual(await p.runAction({ type: 'discordMute', mode: 'toggle' }), { ok: true });
  assert.ok(sent.some((s) => s[0] === 'GET_VOICE_SETTINGS'));
  assert.deepEqual(sent.find((s) => s[0] === 'SET_VOICE_SETTINGS')[1], { mute: true });
  p.close();
});

// A provider whose access token has expired, so the next use goes through a refresh.
function expiredProvider(answer) {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'old', refreshToken: 'r', expiresAt: Date.now() - 1000, username: 'me' } }));
  return dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    fetch: async () => answer,
    connect: () => Promise.resolve(fakePipe(() => ({}))),
  });
}
const tokenAnswer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

for (const [name, answer] of [
  ['a server error', tokenAnswer(503, null)],
  ['a rate limit', tokenAnswer(429, { message: 'You are being rate limited.' })],
  ['an answer with no token', tokenAnswer(200, {})],
]) {
  test(`a failed refresh keeps the Discord link on ${name}`, async () => {
    const p = expiredProvider(answer);
    assert.equal((await p.runAction({ type: 'discordMute', mode: 'mute' })).ok, false);
    assert.equal((await p.status()).connected, true);
    p.close();
  });
}

test('a revoked refresh token unlinks Discord', async () => {
  const p = expiredProvider(tokenAnswer(400, { error: 'invalid_grant' }));
  assert.equal((await p.runAction({ type: 'discordMute', mode: 'mute' })).ok, false);
  assert.equal((await p.status()).connected, false);
  p.close();
});

test('the voice watch stays linked through a failed refresh, and retries', async () => {
  const p = expiredProvider(tokenAnswer(503, null));
  const seen = [];
  const stop = p.watchVoice((voice) => seen.push(voice));
  assert.ok(await waitFor(() => seen.length > 0));
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(seen.some((voice) => voice.connected === false), false);
  stop();
});

// A Client Secret reset in the Developer Portal: Discord answers invalid_client
// to every renewal. It used to read as "Discord closed" and retry every 30 s for
// days while the widget said "open Discord".
test('a refused Client Secret says so, keeps the login and stops retrying', async () => {
  let calls = 0;
  const answer = tokenAnswer(401, { error: 'invalid_client' });
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'old', refreshToken: 'r', expiresAt: Date.now() - 1000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    fetch: async () => { calls++; return answer; },
    connect: () => Promise.resolve(fakePipe(() => ({}))),
  });
  const seen = [];
  const stop = p.watchVoice((voice) => seen.push(voice));
  assert.ok(await waitFor(() => seen.some((voice) => voice.connected === false)));
  const st = await p.status();
  assert.equal(st.connected, false);
  assert.equal(st.secretRejected, true);
  const r = await p.runAction({ type: 'discordMute', mode: 'mute' });
  assert.equal(r.ok, false);
  const after = calls;
  await new Promise((resolve) => setTimeout(resolve, 2300));
  assert.equal(calls, after, 'no retry loop against a refused secret');
  // The login stays stored: saving the new secret renews it, no new link needed.
  assert.equal(JSON.parse(fs.readFileSync(tokensFile, 'utf8')).discord.refreshToken, 'r');
  stop();
  p.close();
});

test('the voice watch reports unlinked once the refresh token is revoked', async () => {
  const p = expiredProvider(tokenAnswer(400, { error: 'invalid_grant' }));
  const seen = [];
  const stop = p.watchVoice((voice) => seen.push(voice));
  assert.ok(await waitFor(() => seen.some((voice) => voice.connected === false)));
  stop();
});

test('provider.voiceState reads settings + channel into a client-safe shape', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd) => {
      if (cmd === 'GET_VOICE_SETTINGS') {
        return {
          mute: true, deaf: false, mode: { type: 'PUSH_TO_TALK' },
          input: { volume: 62.5 }, output: { volume: 140.2 },
          noise_suppression: true, echo_cancellation: false, automatic_gain_control: false, qos: true,
        };
      }
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '199737254929760257', name: 'General', type: 2 };
      return {};
    })),
  });
  const vs = await p.voiceState();
  assert.equal(vs.ok, true);
  assert.equal(vs.connected, true);
  assert.equal(vs.mute, true);
  assert.equal(vs.deaf, false);
  assert.equal(vs.mode, 'PUSH_TO_TALK');
  assert.equal(vs.inputVolume, 63);           // rounded
  assert.equal(vs.outputVolume, 140);
  assert.deepEqual(vs.features, { noise_suppression: true, echo_cancellation: false, automatic_gain_control: false, qos: true });
  assert.deepEqual(vs.channel, { id: '199737254929760257', name: 'General' });   // no token/guild leak
  p.close();
});

test('provider.voiceState degrades to { ok:false } when not connected', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_not_running')),
  });
  const vs = await p.voiceState();
  assert.equal(vs.ok, false);
  assert.ok(vs.error);
});

test('channelMembers maps voice_states to a client-safe member list', () => {
  const ch = {
    id: '1', name: 'General',
    voice_states: [
      { user: { id: '10', username: 'bob', global_name: 'Bob' }, nick: 'Bobby', voice_state: { self_mute: true }, volume: 60.4, mute: false },
      { user: { id: '11', username: 'ann' }, voice_state: { deaf: true } },
      { nick: 'ghost' },                    // no user → skipped
    ],
  };
  const m = dc.channelMembers(ch);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0], { id: '10', name: 'Bobby', avatar: '', mute: true, deaf: false, volume: 60, localMute: false, speaking: false });  // nick wins, self_mute → mute; '10' is no snowflake, so no avatar
  // Discord reported no local settings for ann: volume stays null rather than a
  // guessed 100, so a widget slider can't open at a value the machine isn't at.
  assert.deepEqual(m[1], { id: '11', name: 'ann', avatar: '', mute: false, deaf: true, volume: null, localMute: false, speaking: false });
  assert.deepEqual(dc.channelMembers(null), []);
  assert.equal(dc.channelMembers({ voice_states: Array.from({ length: 80 }, (_, i) => ({ user: { id: String(i), username: 'u' + i } })) }).length, 50);  // capped
});

// The two mutes in one entry are different facts and must not be merged: the
// member's own mic (everyone sees it) vs what THIS client plays (nobody else does).
test('channelMembers keeps the member mic mute and the local mute apart', () => {
  const [m] = dc.channelMembers({ voice_states: [
    { user: { id: '10', username: 'bob' }, voice_state: { self_mute: false }, mute: true, volume: 0 },
  ] });
  assert.equal(m.mute, false, 'their microphone is live');
  assert.equal(m.localMute, true, 'we are the ones not listening');
  assert.equal(m.volume, 0);
});

test('provider.voiceState includes the current channel members', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd) => {
      if (cmd === 'GET_VOICE_SETTINGS') return { mute: false, mode: { type: 'VOICE_ACTIVITY' } };
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return {
        id: '199737254929760257', name: 'General', type: 2,
        voice_states: [{ user: { id: '900', username: 'alice' }, nick: 'Alice', voice_state: {} }],
      };
      return {};
    })),
  });
  const vs = await p.voiceState();
  assert.deepEqual(vs.channel, { id: '199737254929760257', name: 'General' });
  assert.equal(vs.members.length, 1);
  assert.equal(vs.members[0].name, 'Alice');
  assert.equal(vs.members[0].speaking, false);
  p.close();
});

// ── Per-user local playback (SET_USER_VOICE_SETTINGS) ────────────────────────

// A tokens file with our own account id, so the "that's you" check has something
// to compare against.
function userVoiceTokens() {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me', userId: '500000000000000000' } }));
  return tokensFile;
}

// A provider in a voice channel holding alice (900, turned down to 60) and bob
// (901, locally muted). `sent` records every command that reached the pipe.
function userVoiceProvider(sent) {
  return dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile: userVoiceTokens(),
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      sent.push([cmd, args]);
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '199737254929760257', name: 'General', type: 2 };
      if (cmd === 'GET_CHANNEL') return { id: '199737254929760257', name: 'General', voice_states: [
        { user: { id: '900000000000000001', username: 'alice' }, voice_state: {}, volume: 60, mute: false },
        { user: { id: '900000000000000002', username: 'bob' }, voice_state: {}, volume: 100, mute: true },
      ] };
      return {};
    })),
  });
}

test('setUserVolume sets an absolute volume, having checked the person is there', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '900000000000000001', mode: 'set', value: '45' }), { ok: true });
  assert.deepEqual(sent.find((s) => s[0] === 'SET_USER_VOICE_SETTINGS')[1], { user_id: '900000000000000001', volume: 45 });
  // Even a value that needs no computing is preceded by the read: it is the only
  // thing that can tell a success from a setting applied to an empty chair.
  assert.ok(sent.some((s) => s[0] === 'GET_CHANNEL'));
  p.close();
});

test('setUserVolume nudges from what Discord currently reports for that member', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '900000000000000001', mode: 'up' }), { ok: true });
  assert.ok(sent.some((s) => s[0] === 'GET_CHANNEL'));
  assert.deepEqual(sent.find((s) => s[0] === 'SET_USER_VOICE_SETTINGS')[1], { user_id: '900000000000000001', volume: 70 });   // 60 → 70
  p.close();
});

test('setUserMute flips the LOCAL mute, not the member\'s microphone', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  // bob is locally muted → a toggle unmutes him for us.
  assert.deepEqual(await p.runAction({ type: 'discordUserMute', user: '900000000000000002', mode: 'toggle' }), { ok: true });
  assert.deepEqual(sent.find((s) => s[0] === 'SET_USER_VOICE_SETTINGS')[1], { user_id: '900000000000000002', mute: false });
  sent.length = 0;
  assert.deepEqual(await p.runAction({ type: 'discordUserMute', user: '900000000000000001', mode: 'mute' }), { ok: true });
  assert.deepEqual(sent.find((s) => s[0] === 'SET_USER_VOICE_SETTINGS')[1], { user_id: '900000000000000001', mute: true });
  p.close();
});

// Discord has no per-user setting for yourself — it would report success and
// change nothing, which is exactly the failure this codebase refuses to ship.
test('the per-user actions refuse the user\'s own account', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '500000000000000000', mode: 'set', value: '50' }),
    { ok: false, error: 'self_not_supported' });
  assert.deepEqual(await p.runAction({ type: 'discordUserMute', user: '500000000000000000', mode: 'mute' }),
    { ok: false, error: 'self_not_supported' });
  assert.equal(sent.some((s) => s[0] === 'SET_USER_VOICE_SETTINGS'), false);
  p.close();
});

test('the per-user actions name why they could not act', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  // Not a snowflake: refused before anything is sent.
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: 'not-an-id', mode: 'set', value: '50' }),
    { ok: false, error: 'bad_user' });
  // A blank 'set' value must fail loud rather than silence the person.
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '900000000000000001', mode: 'set', value: '' }),
    { ok: false, error: 'bad_value' });
  // Someone who isn't in this channel: Discord would accept it silently, so both
  // the nudging and the absolute path have to catch it.
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '999000000000000000', mode: 'up' }),
    { ok: false, error: 'user_not_here' });
  assert.deepEqual(await p.runAction({ type: 'discordUserVol', user: '999000000000000000', mode: 'set', value: '50' }),
    { ok: false, error: 'user_not_here' });
  assert.deepEqual(await p.runAction({ type: 'discordUserMute', user: '999000000000000000', mode: 'mute' }),
    { ok: false, error: 'user_not_here' });
  assert.equal(sent.some((s) => s[0] === 'SET_USER_VOICE_SETTINGS'), false);
  p.close();
});

test('the per-user actions report not_in_channel when the user is not in a call', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile: userVoiceTokens(),
    connect: () => Promise.resolve(fakePipe(() => ({}))),    // no selected voice channel
  });
  assert.deepEqual(await p.runAction({ type: 'discordUserMute', user: '900000000000000001', mode: 'toggle' }),
    { ok: false, error: 'not_in_channel' });
  p.close();
});

// Discord restores per-user settings when the app that changed them disconnects,
// so an idle close would silently undo what the user just did. The socket is held
// while an override is live and released once it returns to its default.
test('an active per-user override holds the socket open, and giving it back releases it', async () => {
  const sent = [];
  const p = userVoiceProvider(sent);
  await p.runAction({ type: 'discordUserVol', user: '900000000000000001', mode: 'set', value: '45' });
  assert.equal(p.holdingUserOverrides(), true);
  await p.runAction({ type: 'discordUserMute', user: '900000000000000002', mode: 'mute' });
  assert.equal(p.holdingUserOverrides(), true);
  await p.runAction({ type: 'discordUserVol', user: '900000000000000001', mode: 'set', value: '100' });
  assert.equal(p.holdingUserOverrides(), true, '901 is still muted');
  await p.runAction({ type: 'discordUserMute', user: '900000000000000002', mode: 'unmute' });
  assert.equal(p.holdingUserOverrides(), false, 'everything back to default → let the socket idle out');
  p.close();
});

test('provider.voiceRoster lists each voice channel with its current members', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      if (cmd === 'GET_GUILDS') return { guilds: [{ id: 'g1', name: 'Server One' }] };
      if (cmd === 'GET_CHANNELS') return { channels: [
        { id: '100', name: 'General', type: 2 },   // voice
        { id: '101', name: 'text', type: 0 },       // text → ignored
        { id: '102', name: 'AFK', type: 2 },        // voice, empty
      ] };
      if (cmd === 'GET_CHANNEL') {
        if (args.channel_id === '100') return { id: '100', name: 'General', voice_states: [
          { user: { id: '900', username: 'alice' }, nick: 'Alice', voice_state: { self_mute: true } },
        ] };
        return { id: args.channel_id, name: 'AFK', voice_states: [] };
      }
      return {};
    })),
  });
  const r = await p.voiceRoster();
  assert.equal(r.ok, true);
  assert.equal(r.channels.length, 2);                 // only the two voice channels
  const general = r.channels.find((c) => c.id === '100');
  assert.equal(general.name, 'General');
  assert.equal(general.guild, 'Server One');
  assert.equal(general.members.length, 1);
  assert.deepEqual(general.members[0], { id: '900', name: 'Alice', avatar: '', mute: true, deaf: false, volume: null, localMute: false, speaking: false });
  assert.deepEqual(r.channels.find((c) => c.id === '102').members, []);   // nobody inside
  p.close();
});

test('provider.channelCatalog lists the servers with their icons and text channels', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const hash = '0123456789abcdef0123456789abcdef';
  const asked = [];
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      asked.push(cmd);
      if (cmd === 'GET_GUILDS') return { guilds: [
        { id: '199737254929760257', name: 'Server One' },
        { id: '199737254929760258', name: 'Server Two' },
      ] };
      if (cmd === 'GET_GUILD') {
        // Server Two's answer names another server's icon: it must not be taken.
        if (args.guild_id === '199737254929760257') return { id: args.guild_id, name: 'Server One', icon_url: `https://cdn.discordapp.com/icons/199737254929760257/${hash}.jpg` };
        // …and here it even claims to be that other server.
        if (args.guild_id === '199737254929760258') return { id: '199737254929760257', name: 'Server Two', icon_url: `https://cdn.discordapp.com/icons/199737254929760257/${hash}.jpg` };
        return { id: args.guild_id, name: 'Server Two', icon_url: `https://cdn.discordapp.com/icons/199737254929760257/${hash}.jpg` };
      }
      if (cmd === 'GET_CHANNELS') {
        if (args.guild_id === '199737254929760258') return { channels: [{ id: '300000000000000001', name: 'lobby', type: 2 }] };
        return { channels: [
          { id: '100000000000000001', name: 'Info', type: 4 },          // category: left out
          { id: '100000000000000002', name: 'general', type: 0 },
          { id: '100000000000000003', name: 'news', type: 5 },
          { id: '100000000000000004', name: 'General', type: 2 },      // voice
          { id: '100000000000000005', name: 'help', type: 15 },
          { id: '100000000000000006', name: 'clips', type: 16 },
          { id: '100000000000000007', name: 'Stage', type: 13 },       // stage: left out
          { id: 'not-an-id', name: 'broken', type: 0 },               // not a snowflake: left out
          { id: '100000000000000008', name: 'proto', type: 'constructor' }, // not a channel type: left out
          { id: '100000000000000009', name: 'string', type: '0' },        // a type is a number
        ] };
      }
      return {};
    })),
  });
  const r = await p.channelCatalog();
  assert.deepEqual(r.channels, [
    { id: '100000000000000004', name: 'General', guild: 'Server One', guildId: '199737254929760257' },
    { id: '300000000000000001', name: 'lobby', guild: 'Server Two', guildId: '199737254929760258' },
  ]);
  assert.deepEqual(r.guilds, [
    { id: '199737254929760257', name: 'Server One', icon: `https://cdn.discordapp.com/icons/199737254929760257/${hash}.png?size=64`, text: [
      { id: '100000000000000002', name: 'general', type: 'text' },
      { id: '100000000000000003', name: 'news', type: 'announcement' },
      { id: '100000000000000005', name: 'help', type: 'forum' },
      { id: '100000000000000006', name: 'clips', type: 'media' },
    ] },
    { id: '199737254929760258', name: 'Server Two', icon: '', text: [] },
  ]);
  // The icons are kept: the next read asks Discord for the channels again, not for the icons.
  const before = asked.filter((c) => c === 'GET_GUILD').length;
  assert.equal(before, 2);
  await p.channelCatalog();
  assert.equal(asked.filter((c) => c === 'GET_GUILD').length, before);
  p.close();
});

test('provider.channelCatalog degrades to empty lists when not connected', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_not_running')),
  });
  assert.deepEqual(await p.channelCatalog(), { channels: [], guilds: [] });
});

test('provider.voiceRoster degrades to { ok:false } when not connected', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_not_running')),
  });
  const r = await p.voiceRoster();
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test('provider.listVoiceChannels keeps the 30-guild cap but includes the active voice guild', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const guilds = Array.from({ length: 35 }, (_, i) => ({ id: String(1000 + i), name: `Guild ${i + 1}` }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      if (cmd === 'GET_GUILDS') return { guilds };
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: 'ch_1034', guild_id: '1034', name: 'Voice' };
      if (cmd === 'GET_CHANNELS') return { channels: [{ id: `ch_${args.guild_id}`, name: 'Voice', type: 2 }] };
      return {};
    })),
  });
  const chans = await p.listVoiceChannels();
  assert.equal(chans.length, 31);
  assert.equal(chans[30].guild, 'Guild 35');
  assert.equal(chans[30].guildId, '1034');
  p.close();
});

test('provider.listVoiceChannels keeps the channel the user is in even when the cap cut its server', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  // 30 servers of 11 voice channels: the 300 cap ends inside the 28th, so the 30th is cut.
  const guilds = Array.from({ length: 30 }, (_, i) => ({ id: `9000000000000000${10 + i}`, name: `Guild ${i + 1}` }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      if (cmd === 'GET_GUILDS') return { guilds };
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: 'v900000000000000039_4', guild_id: '900000000000000039', name: 'Voice' };
      if (cmd === 'GET_CHANNELS') return { channels: Array.from({ length: 11 }, (_, n) => ({ id: `v${args.guild_id}_${n}`, name: 'Voice', type: 2 })) };
      return {};
    })),
  });
  const chans = await p.listVoiceChannels();
  assert.equal(chans.length, 311, 'the cap, then the whole server the user is in');
  assert.ok(chans.some((c) => c.id === 'v900000000000000039_4'));
  assert.equal(new Set(chans.map((c) => c.id)).size, chans.length, 'no channel twice');
  const catalog = await p.channelCatalog();
  assert.ok(catalog.channels.some((c) => c.id === 'v900000000000000039_4'), 'the SDK catalog has it too');
  assert.equal(catalog.guilds.filter((gu) => gu.id === '900000000000000039').length, 1, 'its server once');
  p.close();
});

// A bad soundboard ref (non-numeric sound id) is rejected BEFORE any socket opens.
test('provider.runAction rejects a bad soundboard ref without connecting', async () => {
  let connected = false;
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => { connected = true; return Promise.reject(new Error('should not connect')); },
  });
  assert.deepEqual(await p.runAction({ type: 'discordSoundboard', sound: '|not-a-number' }), { ok: false, error: 'bad_sound' });
  assert.equal(connected, false);
});

test('provider.runAction plays a soundboard sound into the current channel', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const sent = [];
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      sent.push([cmd, args]);
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '111', name: 'General', type: 2 };
      return {};
    })),
  });
  // The stored ref carries the sound's origin guild; play targets the current channel.
  assert.deepEqual(await p.runAction({ type: 'discordSoundboard', sound: '199737254929760257|123' }), { ok: true });
  const play = sent.find((s) => s[0] === 'PLAY_SOUNDBOARD_SOUND');
  assert.deepEqual(play[1], { sound_id: '123', guild_id: '199737254929760257', channel_id: '111' });
  p.close();
});

test('provider.runAction names a sound Discord refuses (4018), so the widget can say why', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd) => {
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '111', name: 'General', type: 2 };
      if (cmd === 'PLAY_SOUNDBOARD_SOUND') return { rpcError: { code: 4018, message: 'Invalid Sound.' } };
      return {};
    })),
  });
  // A sound from another server without Nitro: Discord answers 4018 and plays nothing.
  assert.deepEqual(await p.runAction({ type: 'discordSoundboard', sound: '199737254929760257|123' }), { ok: false, error: 'sound_refused' });
  p.close();
});

test("provider.runAction plays one of Discord's default sounds with guild 0, the only guild Discord accepts for them", async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const sent = [];
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      sent.push([cmd, args]);
      if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '111', name: 'General', type: 2 };
      return {};
    })),
  });
  // Without a guild Discord answers 4018 Invalid Sound (airhorn is sound 2, listed with no guild).
  assert.deepEqual(await p.runAction({ type: 'discordSoundboard', sound: '|2' }), { ok: true });
  assert.deepEqual(await p.runAction({ type: 'discordSoundboard', sound: '3' }), { ok: true });
  const plays = sent.filter((s) => s[0] === 'PLAY_SOUNDBOARD_SOUND').map((s) => s[1]);
  assert.deepEqual(plays, [{ sound_id: '2', guild_id: '0', channel_id: '111' }, { sound_id: '3', guild_id: '0', channel_id: '111' }]);
  p.close();
});

test('provider.listSoundboardSounds maps sounds and labels them with guild names', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(fakePipe((cmd) => {
      if (cmd === 'GET_SOUNDBOARD_SOUNDS') return { sounds: [
        { sound_id: '123', guild_id: '199737254929760257', name: 'Airhorn' },
        { id: '7', name: 'Quack' },       // built-in default (no guild)
        { name: 'broken' },               // no id → dropped
      ] };
      if (cmd === 'GET_GUILDS') return { guilds: [{ id: '199737254929760257', name: 'Server One' }] };
      return {};
    })),
  });
  const sounds = await p.listSoundboardSounds();
  assert.equal(sounds.length, 2);
  assert.deepEqual(sounds[0], { id: '123', guildId: '199737254929760257', name: 'Airhorn', guild: 'Server One' });
  assert.deepEqual(sounds[1], { id: '7', guildId: '', name: 'Quack', guild: '' });
  p.close();
});

test('provider.listSoundboardSounds degrades to [] when not connected', async () => {
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(os.tmpdir(), 'no-such-tokens.json'),
    connect: () => Promise.reject(new Error('discord_not_running')),
  });
  assert.deepEqual(await p.listSoundboardSounds(), []);
  p.close();
});

test('provider.watchVoice pushes state, then flips speaking live on a SPEAKING event', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  const sock = fakePipe((cmd) => {
    if (cmd === 'GET_VOICE_SETTINGS') return { mute: false, mode: { type: 'VOICE_ACTIVITY' } };
    if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return {
      id: '111', name: 'General', type: 2,
      voice_states: [{ user: { id: '900', username: 'alice' }, nick: 'Alice', voice_state: {} }],
    };
    return {};                              // SUBSCRIBE/UNSUBSCRIBE acks
  });
  const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: 'secret', tokensFile, connect: () => Promise.resolve(sock) });
  const states = [];
  const stop = p.watchVoice((s) => states.push(s));
  await until(() => states[states.length - 1]?.members);
  const first = states[states.length - 1];
  assert.equal(first.ok, true);
  assert.equal(first.channel.name, 'General');
  assert.equal(first.members[0].speaking, false);
  // A SPEAKING_START DISPATCH (no nonce) flips the member without any refetch.
  sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'SPEAKING_START', data: { channel_id: '111', user_id: '900' } }));
  await until(() => states[states.length - 1].members[0].speaking);
  assert.equal(states[states.length - 1].members[0].speaking, true);
  stop();
  p.close();
});

test('provider.watchVoice subscribes VOICE_STATE_* and refreshes the roster on a member join', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000, username: 'me' } }));
  // A mutable roster: a member joins between the initial snapshot and the event.
  const roster = [{ user: { id: '900', username: 'alice' }, nick: 'Alice', voice_state: {} }];
  const sock = fakePipe((cmd) => {
    if (cmd === 'GET_VOICE_SETTINGS') return { mute: false, mode: { type: 'VOICE_ACTIVITY' } };
    if (cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '111', name: 'General', type: 2, voice_states: roster };
    return {};
  });
  // Capture every SUBSCRIBE event name + channel the provider registers.
  const subs = [];
  const origWrite = sock.write;
  sock.write = (buf) => {
    try {
      if (buf.readInt32LE(0) === 1) {
        const len = buf.readInt32LE(4);
        const msg = JSON.parse(buf.subarray(8, 8 + len).toString('utf8'));
        if (msg.cmd === 'SUBSCRIBE') subs.push(`${msg.evt}@${msg.args && msg.args.channel_id}`);
      }
    } catch { /* not a JSON frame — ignore */ }
    return origWrite(buf);
  };
  const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: 'secret', tokensFile, connect: () => Promise.resolve(sock) });
  const states = [];
  const stop = p.watchVoice((s) => states.push(s));
  await until(() => states[states.length - 1]?.members?.length === 1);
  assert.equal(states[states.length - 1].members.length, 1);
  // Membership events are subscribed per-channel alongside speaking.
  for (const evt of ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE']) {
    assert.ok(subs.includes(`${evt}@111`), `missing subscription ${evt}@111`);
  }
  // Someone joins → a VOICE_STATE_CREATE fires; the debounced recompute re-reads
  // the (now larger) roster and pushes it to the widget.
  roster.push({ user: { id: '901', username: 'bob' }, nick: 'Bob', voice_state: {} });
  sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'VOICE_STATE_CREATE', data: { channel_id: '111', user: { id: '901' } } }));
  await until(() => states[states.length - 1].members.length === 2);   // after the 300ms VOICE_STATE debounce
  assert.equal(states[states.length - 1].members.length, 2);
  assert.ok(states[states.length - 1].members.some((m) => m.id === '901'));
  stop();
  p.close();
});

// ── Notification mirroring (opt-in scope + live feed) ────────────────────────

test('watchVoice subscribes NOTIFICATION_CREATE when wanted and delivers projected items', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000 } }));
  const sock = fakePipe((cmd) => (cmd === 'GET_VOICE_SETTINGS' ? { mute: false } : {}));
  const subs = [];
  const origWrite = sock.write;
  sock.write = (buf) => {
    try {
      if (buf.readInt32LE(0) === 1) {
        const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
        if (msg.cmd === 'SUBSCRIBE') subs.push(msg.evt);
      }
    } catch { /* not a JSON frame — ignore */ }
    return origWrite(buf);
  };
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(sock), wantNotifications: () => true,
  });
  const got = [];
  const stop = p.watchVoice(() => {}, (n) => got.push(n));
  for (let i = 0; i < 200 && p.notifStatus() !== 'ok'; i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(subs.includes('NOTIFICATION_CREATE'));
  assert.equal(p.notifStatus(), 'ok');
  sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'NOTIFICATION_CREATE', data: {
    title: 'luca', body: 'hey', icon_url: 'https://cdn.discordapp.com/a.png', channel_id: '199737254929760257',
  } }));
  await until(() => got.length > 0);
  assert.deepEqual(got, [{ title: 'luca', body: 'hey', icon: 'https://cdn.discordapp.com/a.png', channelId: '199737254929760257', messageType: null }]);
  stop();
  p.close();
});

test('watchVoice without the wantNotifications opt-in never subscribes NOTIFICATION_CREATE', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000 } }));
  const sock = fakePipe((cmd) => (cmd === 'GET_VOICE_SETTINGS' ? { mute: false } : {}));
  const subs = [];
  const origWrite = sock.write;
  sock.write = (buf) => {
    try {
      if (buf.readInt32LE(0) === 1) {
        const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
        if (msg.cmd === 'SUBSCRIBE') subs.push(msg.evt);
      }
    } catch { /* ignore */ }
    return origWrite(buf);
  };
  const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: 'secret', tokensFile, connect: () => Promise.resolve(sock) });
  const stop = p.watchVoice(() => {}, () => { throw new Error('must never be called'); });
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(!subs.includes('NOTIFICATION_CREATE'));
  assert.equal(p.notifStatus(), 'off');
  stop();
  p.close();
});

test('a token minted without the scope reports scope_missing but keeps the voice watch alive', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3600_000 } }));
  // Like fakePipe, but the NOTIFICATION_CREATE subscribe is rejected (no scope).
  const sock = new EventEmitter();
  sock.destroy = () => {};
  sock.write = (buf) => {
    const op = buf.readInt32LE(0);
    const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
    queueMicrotask(() => {
      if (op === 0) { sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })); return; }
      if (msg.cmd === 'AUTHENTICATE') { sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHENTICATE', nonce: msg.nonce, data: {} })); return; }
      if (msg.cmd === 'SUBSCRIBE' && msg.evt === 'NOTIFICATION_CREATE') {
        sock.emit('data', dc.encodeFrame(1, { cmd: 'SUBSCRIBE', nonce: msg.nonce, evt: 'ERROR', data: { message: 'missing scope' } }));
        return;
      }
      const data = msg.cmd === 'GET_VOICE_SETTINGS' ? { mute: false } : {};
      sock.emit('data', dc.encodeFrame(1, { cmd: msg.cmd, nonce: msg.nonce, data }));
    });
    return true;
  };
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(sock), wantNotifications: () => true,
  });
  const states = [];
  const stop = p.watchVoice((s) => states.push(s), () => {});
  assert.equal(await waitFor(() => p.notifStatus() === 'scope_missing'), true);
  assert.equal(p.notifStatus(), 'scope_missing');
  // The voice watch itself still delivered a live snapshot.
  assert.equal(states[states.length - 1].ok, true);
  stop();
  p.close();
});

test('login requests the notification scope only when wanted', async () => {
  const authScopes = [];
  const mkDeps = (want) => ({
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json'),
    wantNotifications: () => want,
    connect: () => Promise.resolve(fakePipe((cmd, args) => {
      if (cmd === 'AUTHORIZE') { authScopes.push(args.scopes); return { code: 'abc' }; }
      return {};
    })),
    fetch: async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/users/@me')
        ? { id: '1', username: 'me' }
        : { access_token: 't', refresh_token: 'r', expires_in: 3600 }),
    }),
  });
  assert.equal((await dc.createDiscordProvider(mkDeps(false)).login()).ok, true);
  assert.equal(authScopes[0].includes('rpc.notifications.read'), false);
  assert.equal((await dc.createDiscordProvider(mkDeps(true)).login()).ok, true);
  assert.equal(authScopes[1].includes('rpc.notifications.read'), true);
});

// ── Login error classification ───────────────────────────────────────────────

test('errDetail caps and stringifies Discord-provided text', () => {
  assert.equal(dc.errDetail('  boom  '), 'boom');
  assert.equal(dc.errDetail(null), '');
  assert.equal(dc.errDetail('x'.repeat(500)).length, 200);
});

test('loginCloseError maps "Invalid Client ID" to its own code, keeps the message', () => {
  const e = dc.loginCloseError({ code: 4000, message: 'Invalid Client ID' });
  assert.equal(e.message, 'invalid_client_id');
  assert.equal(e.detail, 'Invalid Client ID');
  const other = dc.loginCloseError({ code: 1000, message: 'connection reset' });
  assert.equal(other.message, 'discord_closed');
  assert.equal(other.detail, 'connection reset');
  assert.equal(dc.loginCloseError(null).message, 'discord_closed');
});

test('authorizeError keeps an explicit deny as authorize_denied, else authorize_failed + detail', () => {
  assert.equal(dc.authorizeError({ message: 'Authorization denied by user' }).message, 'authorize_denied');
  assert.equal(dc.authorizeError({ message: 'User cancelled the request' }).message, 'authorize_denied');
  assert.equal(dc.authorizeError(null).message, 'authorize_denied');   // no message → assume deny
  const e = dc.authorizeError({ message: 'Something else went wrong' });
  assert.equal(e.message, 'authorize_failed');
  assert.equal(e.detail, 'Something else went wrong');
});

// The exact message a real user hit (the `rpc` scope is owner/tester-only and is
// refused for an Activity app or one with no redirect registered). It must NOT
// fall into authorize_failed, whose note blames the signed-in account alone.
test('authorizeError singles out invalid_scope, keeping Discord\'s wording', () => {
  const e = dc.authorizeError({ message: 'OAuth2 Error: invalid_scope: The requested scope is invalid, unknown, or malformed.' });
  assert.equal(e.message, 'invalid_scope');
  assert.equal(e.detail, 'OAuth2 Error: invalid_scope: The requested scope is invalid, unknown, or malformed.');
});

// An app with no redirect registered: AUTHORIZE sends none, so Discord has no
// fallback. The fix is on the app's OAuth2 page, not the signed-in account.
test('authorizeError singles out a missing redirect, keeping Discord\'s wording', () => {
  const msg = 'OAuth2 Error: invalid_request: Missing "redirect_uri" in request.';
  const e = dc.authorizeError({ message: msg });
  assert.equal(e.message, 'redirect_missing');
  assert.equal(e.detail, msg);
});

test('login surfaces the real-world invalid_scope rejection end to end', async () => {
  const p = dc.createDiscordProvider(loginDeps((sock, msg) => {
    sock.emit('data', dc.encodeFrame(1, {
      cmd: 'AUTHORIZE', nonce: msg.nonce, evt: 'ERROR',
      data: { code: 4007, message: 'OAuth2 Error: invalid_scope: The requested scope is invalid, unknown, or malformed.' },
    }));
  }));
  assert.deepEqual(await p.login(), {
    ok: false, error: 'invalid_scope',
    detail: 'OAuth2 Error: invalid_scope: The requested scope is invalid, unknown, or malformed.',
  });
});

// A login-dance pipe: handshake → READY; AUTHORIZE answered by `onAuthorize`
// (return a frame body, or emit whatever you like on the socket yourself).
function loginPipe(onAuthorize) {
  const sock = new EventEmitter();
  sock.destroy = () => {};
  sock.write = (buf) => {
    const op = buf.readInt32LE(0);
    const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
    queueMicrotask(() => {
      if (op === 0) { sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })); return; }
      if (op === 1 && msg.cmd === 'AUTHORIZE') onAuthorize(sock, msg);
    });
    return true;
  };
  return sock;
}

function loginDeps(onAuthorize, fetchImpl) {
  return {
    clientId: 'id', clientSecret: 'secret',
    tokensFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json'),
    connect: () => Promise.resolve(loginPipe(onAuthorize)),
    fetch: fetchImpl || (async () => ({ ok: true, json: async () => ({ access_token: 't', refresh_token: 'r', expires_in: 3600 }) })),
  };
}

test('login surfaces an AUTHORIZE rejection as authorize_failed with Discord\'s message', async () => {
  const p = dc.createDiscordProvider(loginDeps((sock, msg) => {
    sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHORIZE', nonce: msg.nonce, evt: 'ERROR', data: { message: 'Invalid scopes' } }));
  }));
  assert.deepEqual(await p.login(), { ok: false, error: 'authorize_failed', detail: 'Invalid scopes' });
});

test('login surfaces a close-with-Invalid-Client-ID as invalid_client_id', async () => {
  const p = dc.createDiscordProvider(loginDeps((sock) => {
    sock.emit('data', dc.encodeFrame(2, { code: 4000, message: 'Invalid Client ID' }));
  }));
  assert.deepEqual(await p.login(), { ok: false, error: 'invalid_client_id', detail: 'Invalid Client ID' });
});

test('login maps an invalid_client token exchange to bad_client_secret', async () => {
  const p = dc.createDiscordProvider(loginDeps(
    (sock, msg) => sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHORIZE', nonce: msg.nonce, data: { code: 'abc' } })),
    async () => ({ ok: false, status: 401, json: async () => ({ error: 'invalid_client', error_description: 'Invalid client credentials' }) }),
  ));
  assert.deepEqual(await p.login(), { ok: false, error: 'bad_client_secret', detail: 'Invalid client credentials' });
});

test('login maps a thrown token exchange (network) to token_network_failed', async () => {
  const p = dc.createDiscordProvider(loginDeps(
    (sock, msg) => sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHORIZE', nonce: msg.nonce, data: { code: 'abc' } })),
    async () => { throw new Error('fetch failed'); },
  ));
  assert.deepEqual(await p.login(), { ok: false, error: 'token_network_failed', detail: 'fetch failed' });
});

test('login keeps token_exchange_failed for other OAuth errors, with the description', async () => {
  const p = dc.createDiscordProvider(loginDeps(
    (sock, msg) => sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHORIZE', nonce: msg.nonce, data: { code: 'abc' } })),
    async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant', error_description: 'Invalid redirect_uri' }) }),
  ));
  assert.deepEqual(await p.login(), { ok: false, error: 'token_exchange_failed', detail: 'Invalid redirect_uri' });
});

test('a second concurrent login is refused with login_in_progress', async () => {
  let firstSock = null;
  const deps = loginDeps((sock) => { firstSock = sock; /* dialog pending — never answer */ });
  // The retry after the first login settles must not wait out the 120s authorize
  // timeout — fail its pipe connect instantly instead.
  const pipeOnce = deps.connect;
  let calls = 0;
  deps.connect = () => (++calls >= 2 ? Promise.reject(new Error('discord_not_running')) : pipeOnce());
  const p = dc.createDiscordProvider(deps);
  const first = p.login();
  await waitFor(() => !!firstSock);
  assert.deepEqual(await p.login(), { ok: false, error: 'login_in_progress' });
  firstSock.emit('close');                       // user closes Discord mid-consent
  assert.equal((await first).error, 'discord_closed');
  // The guard is released — the same provider accepts a fresh login attempt.
  assert.equal((await p.login()).error, 'discord_not_running');
});

test('a rejected AUTHENTICATE whose refresh hard-fails clears creds and reports not_connected', async () => {
  const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
  fs.writeFileSync(tokensFile, JSON.stringify({ discord: { accessToken: 'revoked', refreshToken: 'r', expiresAt: Date.now() + 3600_000 } }));
  const sock = new EventEmitter();
  sock.destroy = () => {};
  sock.write = (buf) => {
    const op = buf.readInt32LE(0);
    const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
    queueMicrotask(() => {
      if (op === 0) { sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })); return; }
      if (msg.cmd === 'AUTHENTICATE') sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHENTICATE', nonce: msg.nonce, evt: 'ERROR', data: { message: 'Invalid token' } }));
    });
    return true;
  };
  const p = dc.createDiscordProvider({
    clientId: 'id', clientSecret: 'secret', tokensFile,
    connect: () => Promise.resolve(sock),
    // The refresh attempt is refused hard (token revoked) → creds are cleared.
    fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) }),
  });
  const r = await p.voiceState();
  assert.deepEqual(r, { ok: false, error: 'not_connected' });
  assert.equal((await p.status()).connected, false);   // creds actually cleared
  p.close();
});

// ── Member avatars (asked for on Discord: "show their avatar with their name") ──
// The address is built here from two checked values, never taken from the
// wire: it lands in an <img src> on the dashboard.
test('avatarUrl builds Discord CDN addresses from a checked id and hash', () => {
  const id = '80351110224678912';
  const hash = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  assert.equal(dc.avatarUrl({ id, avatar: hash }), `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=64`);
  // Animated: the .png is the still first frame, calmer on a dashboard.
  assert.equal(dc.avatarUrl({ id, avatar: 'a_' + hash }), `https://cdn.discordapp.com/avatars/${id}/a_${hash}.png?size=64`);
});

test('guildIconUrl takes only the hash, and only for the same server', () => {
  const id = '199737254929760257';
  const hash = '0123456789abcdef0123456789abcdef';
  const want = `https://cdn.discordapp.com/icons/${id}/${hash}.png?size=64`;
  assert.equal(dc.guildIconUrl({ id, icon: hash }), want);
  assert.equal(dc.guildIconUrl({ id, icon_url: `https://cdn.discordapp.com/icons/${id}/${hash}.jpg` }), want);
  assert.equal(dc.guildIconUrl({ id, icon_url: `https://cdn.discordapp.com/icons/${id}/a_${hash}.gif?size=128` }),
    `https://cdn.discordapp.com/icons/${id}/a_${hash}.png?size=64`);
  for (const bad of [
    `https://cdn.discordapp.com/icons/199737254929760258/${hash}.jpg`,   // another server's icon
    `https://evil.example/icons/${id}/${hash}.jpg`,
    `https://cdn.discordapp.com/icons/${id}/${hash}.jpg/../../x`,
    'javascript:alert(1)',
    null,
  ]) assert.equal(dc.guildIconUrl({ id, icon_url: bad }), '', String(bad));
  assert.equal(dc.guildIconUrl({ id, icon: 'not-a-hash' }), '');
  assert.equal(dc.guildIconUrl({ id: 'x', icon: hash }), '');
});

test('avatarUrl falls back to Discord\'s own default avatar', () => {
  const id = '80351110224678912';
  // New usernames: (id >> 22) % 6. Legacy discriminators: discriminator % 5.
  assert.equal(dc.avatarUrl({ id, avatar: null, discriminator: '0' }),
    `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`);
  assert.equal(dc.avatarUrl({ id, discriminator: '1337' }), 'https://cdn.discordapp.com/embed/avatars/2.png');
});

test('avatarUrl never passes along what it was not built from', () => {
  for (const bad of [null, {}, { id: '12' }, { id: '../../x', avatar: 'a'.repeat(32) }, { id: 'javascript:alert(1)' }]) {
    assert.equal(dc.avatarUrl(bad), '', JSON.stringify(bad));
  }
  // A malformed hash is not interpolated: the default avatar is used instead.
  for (const hash of ['"><img src=x onerror=alert(1)>', '../../../evil', 'A'.repeat(32), 'a'.repeat(31)]) {
    const url = dc.avatarUrl({ id: '80351110224678912', avatar: hash });
    assert.match(url, /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/[0-5]\.png$/, hash);
  }
});

test('channelMembers carries each member\'s avatar', () => {
  const [m] = dc.channelMembers({ voice_states: [
    { user: { id: '80351110224678912', username: 'bob', avatar: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' } },
  ] });
  assert.equal(m.avatar, 'https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3d4e5f60718293a4b5c6d7e8f90.png?size=64');
});

// A discord-ipc-N in a shared /tmp could have been created by another local
// user to receive our RPC handshake and OAuth token: only our own socket counts.
test('trustedIpcSocket accepts only a real socket owned by our uid', () => {
  const st = (over) => ({ isSocket: () => true, uid: 1000, ...over });
  const getuid = () => 1000;
  assert.equal(dc.trustedIpcSocket('/tmp/discord-ipc-0', { lstatSync: () => st(), getuid }), true);
  assert.equal(dc.trustedIpcSocket('/tmp/discord-ipc-0', { lstatSync: () => st({ uid: 1001 }), getuid }), false);
  assert.equal(dc.trustedIpcSocket('/tmp/discord-ipc-0', { lstatSync: () => st({ isSocket: () => false }), getuid }), false);
  assert.equal(dc.trustedIpcSocket('/tmp/discord-ipc-0', { lstatSync: () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); }, getuid }), false);
});

test('trustedIpcSocket against the real filesystem: our socket yes, a regular file no', { skip: process.platform === 'win32' }, async () => {
  const net = await import('node:net');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-ipc-'));
  const sockPath = path.join(dir, 'discord-ipc-0');
  const server = net.createServer(() => {});
  await new Promise((r) => server.listen(sockPath, r));
  try {
    assert.equal(dc.trustedIpcSocket(sockPath), true);
    const f = path.join(dir, 'discord-ipc-1');
    fs.writeFileSync(f, '');
    assert.equal(dc.trustedIpcSocket(f), false);
    const l = path.join(dir, 'discord-ipc-2');
    fs.symlinkSync(sockPath, l);
    assert.equal(dc.trustedIpcSocket(l), false, 'a symlink is not the socket itself');
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
