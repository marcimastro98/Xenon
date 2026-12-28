// `spotifyLaunch`: a widget, a Deck key or Bit opens Spotify on this computer, and a widget learns
// which device is this PC without the PC's name. Asked for by a widget author on Discord.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const { makeOpenSpotify } = require('../media/spotify-open.js');
const { namedAsThisComputer, markThisComputer } = require('../streaming/spotify-this-computer.js');
const { macName } = require('../system/computer-names.js');
const { createSpotifyProvider } = require('../media/stream-spotify.js');
const { makeSpotifyActions } = require('../media/spotify-actions.js');
const { createRegistry } = require('../actions/registry.js');
const { validateAction, actionSpec } = require('../js/deck/deck-actions.js');
const { SDK_ACTION_CATEGORIES } = require('../widget-sdk/surface.js');
const { remoteMayRun } = require('../paired/remote-actions.js');
const { branches: aiTools } = require('../streaming/tools.js');

function opener({ launched = { ok: true, minimized: true }, played = { ok: true } } = {}) {
  const calls = [];
  const open = makeOpenSpotify({
    provider: () => ({
      computerIds: async () => { calls.push('ids'); return new Set(['old']); },
      playWhenReady: async (names, known) => { calls.push(['play', names, [...known]]); return played; },
    }),
    launch: async (o) => { calls.push(['launch', o]); return launched; },
    names: async () => ['desk-pc'],
    minimized: () => true,
  });
  return { open, calls };
}

test('open only starts the app; play then waits for it and starts the music there', async () => {
  const a = opener();
  assert.deepEqual(await a.open(), { ok: true, minimized: true });
  assert.deepEqual(a.calls, [['launch', { minimized: true }]]);
  const b = opener();
  assert.deepEqual(await b.open({ play: true }), { ok: true, launched: true, minimized: true });
  assert.deepEqual(b.calls, ['ids', ['launch', { minimized: true }], ['play', ['desk-pc'], ['old']]]);
});

test('an app that did not start is not waited for, and one not ready says so', async () => {
  const a = opener({ launched: { ok: false, error: 'launch_failed' } });
  assert.deepEqual(await a.open({ play: true }), { ok: false, error: 'launch_failed' });
  assert.equal(a.calls.length, 2, 'nothing played');
  const b = opener({ played: { ok: false, error: 'not_started' } });
  assert.equal((await b.open({ play: true })).error, 'not_started');
});

test('presses while it opens are one opening, and the next one after it opens again', async () => {
  const { open, calls } = opener();
  await Promise.all([open(), open(), open()]);
  assert.equal(calls.length, 1);
  await open();
  assert.equal(calls.length, 2);
});

test('the action answers ok or the reason, and nothing but the mode reaches the opener', async () => {
  const seen = [];
  const run = (result, action) => createRegistry({ spotify: makeSpotifyActions({ runAction: null, openSpotify: async (o) => { seen.push(o); return result; }, getMediaInfo: null, mediaAction: null }) }).run(action);
  assert.deepEqual(await run({ ok: true, minimized: true }, { type: 'spotifyLaunch' }), { ok: true });
  assert.deepEqual(await run({ ok: true }, { type: 'spotifyLaunch', mode: 'play', path: 'C:\\evil.exe', args: '--x' }), { ok: true });
  assert.deepEqual(await run({ ok: true }, { type: 'spotifyLaunch', mode: 'rm -rf' }), { ok: true });
  assert.deepEqual(seen, [{ play: false }, { play: true }, { play: false }]);
  assert.deepEqual(await run({ ok: false, error: 'not_started' }, { type: 'spotifyLaunch', mode: 'play' }), { ok: false, error: 'not_started' });
  assert.deepEqual(await createRegistry({}).run({ type: 'spotifyLaunch' }), { ok: false, error: 'spotify_unavailable' });
  assert.deepEqual(validateAction({ type: 'spotifyLaunch', args: 'x' }), { type: 'spotifyLaunch', mode: 'open' });
});

test('it is in the spotify category on both sides, on the Deck, and a phone may press it', () => {
  assert.ok(SDK_ACTION_CATEGORIES.spotify.includes('spotifyLaunch'));
  assert.match(read('../js/custom-widget/custom-widget.js'), /spotify: \[[^\]]*'spotifyLaunch'/);
  assert.ok(!actionSpec('spotifyLaunch').hidden);
  assert.equal(remoteMayRun({ type: 'spotifyLaunch', mode: 'play' }, { configs: {} }).ok, true);
});

test('Bit opens Spotify, and plays only when asked', async () => {
  const ran = [];
  const ask = (fnArgs) => aiTools.spotify_control({ fnArgs, runAction: async (a) => { ran.push(a); return { ok: true }; } }, { streams: {} });
  await ask({ action: 'open' });
  await ask({ action: 'open', value: 'play' });
  assert.deepEqual(ran, [{ type: 'spotifyLaunch', mode: 'open' }, { type: 'spotifyLaunch', mode: 'play' }]);
});

const LIST = [
  { id: 'a', name: 'Desk-PC', type: 'Computer' },
  { id: 'b', name: 'desk-pc', type: 'Smartphone' },
  { id: 'c', name: 'Other', type: 'Computer' },
];

test('this computer is the one computer with its name, never a guess', () => {
  assert.equal(namedAsThisComputer(LIST, ['desk-pc']).id, 'a');
  assert.equal(namedAsThisComputer(LIST, ['host.local', 'Other']).id, 'c');
  assert.equal(namedAsThisComputer(LIST, ['nobody']), null);
  assert.equal(namedAsThisComputer([{ type: 'computer', name: '' }], ['', undefined]), null, 'no name matches no name');
  assert.equal(namedAsThisComputer([...LIST, { id: 'd', name: 'DESK-PC', type: 'computer' }], ['desk-pc']), null, 'two alike');
  assert.deepEqual(markThisComputer({ devices: 'x' }, ['a']), { devices: 'x' });
});

test("a widget's devices say which is this PC, and never the PC's name when Spotify is closed on it", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xe-so-'));
  try {
    const tokensFile = join(dir, 't.json');
    writeFileSync(tokensFile, JSON.stringify({ spotify: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Date.now() + 1e6 } }));
    const ask = (devices) => createSpotifyProvider({
      clientId: 'cid', tokensFile, computerNames: async () => ['desk-pc'],
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ devices }) }),
    }).query('devices', {});
    const open = await ask(LIST);
    assert.deepEqual(open.data.devices.map((d) => d.this_computer), [true, false, false]);
    assert.equal(open.data.devices[0].name, 'Desk-PC', "the rest is Spotify's own");
    const closed = await ask([LIST[2]]);
    assert.doesNotMatch(JSON.stringify(closed), /desk-pc/i);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a Mac is asked its friendly name, and silence is no name', async () => {
  assert.equal(await macName((_c, _a, _o, done) => done(null, "Sam's MacBook\n")), "Sam's MacBook");
  assert.equal(await macName((_c, _a, _o, done) => done(new Error('no scutil'))), '');
});

test('the docs say how to open it, what it answers and how to find this PC', () => {
  const doc = read('../../docs/WIDGET_SDK.md');
  for (const said of ['`launch_failed`', '`not_started`', "mode: 'play'", '`this_computer`']) assert.ok(doc.includes(said), said);
  assert.match(read('../../docs/create/index.html'), /<code>spotifyLaunch<\/code>/);
});
