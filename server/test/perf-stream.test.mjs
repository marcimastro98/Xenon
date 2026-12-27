// server/performance/perf-stream.js: the `perf` SSE behind the Game performance tile. It
// must cost nothing when no game runs or nothing shows it, and must tell a tile
// once, at once, that the game ended.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { createPerfStream, snapshot, INTERVAL_MS, GRAPH_FRAMES, QUIET_MS } = require('../performance/perf-stream.js');

function fakeFps(over = {}) {
  const state = { fps: 120, ...over };
  return {
    state,
    getFpsDetail: () => ({ fps: state.fps, displayFps: state.fps, presentFps: state.fps == null ? null : state.fps * 2 }),
    getFrameStats: () => (state.fps == null ? null : { process: 'Game.exe', avgFps: 118, low1Fps: 90, low01Fps: null, p99Ms: 12.34 }),
    getFrameWindow: (n) => { state.asked = n; return state.fps == null ? null : { side: 'display', frames: [8.333, 8.36, 16.71] }; },
  };
}

function rig({ wanted = true, clients = true, fps = fakeFps() } = {}) {
  const sent = [];
  const flags = { wanted, clients };
  const s = createPerfStream({ fps, wanted: () => flags.wanted, hasClients: () => flags.clients, broadcast: (p) => sent.push(p) });
  return { s, sent, flags, fps };
}

test('a reading carries the rate, the lows and a rounded graph window', () => {
  const fps = fakeFps();
  const r = snapshot(fps);
  assert.deepEqual(r, {
    active: true, process: 'Game.exe', fps: 120, displayFps: 120, presentFps: 240,
    avgFps: 118, low1Fps: 90, low01Fps: null, p99Ms: 12.34, frames: [8.3, 8.4, 16.7], bench: null, why: null, exclusive: false,
  });
  assert.equal(fps.state.asked, GRAPH_FRAMES);
});

test('no frame rate, or a backend that lacks a call or throws, is never a crash', () => {
  assert.deepEqual(snapshot(fakeFps({ fps: null })), { active: false });
  assert.deepEqual(snapshot(null), { active: false });
  assert.deepEqual(snapshot({ getFpsDetail: () => { throw new Error('boom'); } }), { active: false });
  // macOS stub / Linux without a window: rate yes, graph no.
  const r = snapshot({ getFpsDetail: () => ({ fps: 60 }) });
  assert.equal(r.active, true);
  assert.deepEqual(r.frames, []);
  assert.equal(r.low1Fps, null);
  assert.equal(r.process, '');
});

test('the timer runs only while gaming, and the end is said once', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { s, sent, fps } = rig();
  s.setGaming(true);
  assert.equal(s.running(), true);
  assert.equal(sent.length, 1, 'first reading at once, not after a tick');
  t.mock.timers.tick(INTERVAL_MS * 3);
  assert.equal(sent.length, 4);
  s.setGaming(true);
  t.mock.timers.tick(INTERVAL_MS);
  assert.equal(sent.length, 5, 'a repeated "on" never starts a second timer');
  fps.state.fps = null;
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false });
  t.mock.timers.tick(INTERVAL_MS * 4);
  assert.equal(sent.length, 6, 'an idle reading is sent once, then nothing');
  s.setGaming(false);
  assert.equal(s.running(), false);
  assert.equal(sent.length, 6, 'already said: not repeated on stop');
});

test('stopping after live readings sends one { active: false }', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { s, sent } = rig();
  s.setGaming(true);
  s.setGaming(false);
  s.setGaming(false);
  assert.deepEqual(sent, [sent[0], { active: false }]);
  t.mock.timers.tick(INTERVAL_MS * 5);
  assert.equal(sent.length, 2, 'no tick after stop');
});

test('nobody listening or nothing showing it: no reading is even taken', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let reads = 0;
  const fps = { getFpsDetail: () => { reads++; return { fps: 60 }; } };
  const { s, sent, flags } = rig({ fps, clients: false });
  s.setGaming(true);
  t.mock.timers.tick(INTERVAL_MS * 4);
  flags.clients = true; flags.wanted = false;
  t.mock.timers.tick(INTERVAL_MS * 4);
  assert.equal(reads, 0);
  assert.equal(sent.length, 0);
  s.stop();
  assert.equal(s.running(), false);
});

test('server.js gates the stream, seeds GET /perf and stops it on shutdown', () => {
  const s = engineSource();
  assert.match(s, /_perfStream\.setGaming\(st\.gaming && perfWanted\(\)\)/);
  // A tile hidden on its own, or on a hidden surface (overlay shortcut), wants no feed.
  assert.match(s, /function perfWanted\(\) \{[\s\S]{0,400}w\.widget === 'perf' && !w\.off && !layers\.hidden\.includes\(w\.surface\)/);
  // A Store widget granted the `perf` stream keeps it running too.
  assert.match(s, /function perfWanted\(\) \{[\s\S]{0,600}return sdkStreamGranted\('perf'\);\n\}/);
  assert.match(s, /if \(sseClients\.size === 0\) \{\n\s+_perfStream\.setGaming\(false\);[\s\S]{0,400}?\n\s+return;\n\s+\}/);
  // The session log is fed by the same tick, before the payload is built.
  assert.match(s, /_gameSessions\.tick\(gameSessionFacts\(st\.gameRunning, st\.gameProcess\)\)/);
  // ...and each game remembers whether a session ran and how many apps moved.
  assert.match(s, /function gameSessionFacts\(running, game\) \{\n\s+return \{ running, game, perf: \{ active: _serverHubSettings\?\.performance\?\.active === true, moved: perfSession\.shield\.movedCount\(\) \} \};/);
  assert.match(s, /reqPath === '\/perf' && req\.method === 'GET'\) \{[\s\S]{0,120}json\(_perfStream\.snapshot\(\)\)/);
  const shutdown = s.slice(s.indexOf('function _gracefulShutdown'));
  assert.match(shutdown.slice(0, 6000), /_perfStream\.stop\(\);/);
  assert.doesNotMatch(s, /CSRF_MUTATION_PATHS[^\n]*'\/perf'/, 'a read, not a mutation');
});

test('an idle reading carries the last game, and a closed session is told at once', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const flags = { last: { game: 'g', avgFps: 90 } };
  const fps = fakeFps({ fps: null });
  const s = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p), last: () => flags.last });
  assert.deepEqual(s.snapshot(), { active: false, last: { game: 'g', avgFps: 90 } });
  s.sessionEnded();
  assert.deepEqual(sent, [{ active: false, last: { game: 'g', avgFps: 90 } }]);
  fps.state.fps = 120;
  s.setGaming(true);
  const n = sent.length;
  s.sessionEnded();
  assert.equal(sent.length, n, 'a live tile is not interrupted');
  fps.state.fps = null;
  flags.last = null;
  s.setGaming(false);
  assert.deepEqual(sent.at(-1), { active: false, last: null });
  const broken = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: () => {}, last: () => { throw new Error('x'); } });
  assert.deepEqual(broken.snapshot(), { active: false, last: null });
});

test('a live reading says a benchmark is recording, and for how long', () => {
  const fps = fakeFps();
  assert.deepEqual(snapshot(fps, null, () => ({ running: true, game: 'g', elapsedS: 12 })).bench, { elapsedS: 12 });
  assert.equal(snapshot(fps, null, () => ({ running: false })).bench, null);
  assert.equal(snapshot(fps, null, () => { throw new Error('x'); }).bench, null);
  assert.equal(snapshot(fps).bench, null);
  assert.equal(snapshot(fakeFps({ fps: null }), null, () => ({ running: true, elapsedS: 1 })).bench, undefined, 'idle carries no benchmark');
  const s = engineSource();
  assert.match(s, /bench: \(\) => _benchmark\.status\(\)/);
  const shutdown = s.slice(s.indexOf('function _gracefulShutdown'));
  assert.match(shutdown.slice(0, 6000), /_benchmark\.flush\(\)/, 'a run in progress is saved on shutdown');
});

test('widgets get the perf stream: relayed on both pages, every field documented', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /es\.addEventListener\('perf', e => \{[\s\S]{0,300}window\.CustomWidget\.onData\('perf', d\)/);
  // Layer windows and the "widgets only" host share one relay table.
  const feed = readFileSync(new URL('../js/layers/widget-feed.js', import.meta.url), 'utf8');
  assert.match(feed, /PLAIN_STREAMS = Object\.freeze\(\{[\s\S]*?perf: 'perf'/);
  const doc = readFileSync(new URL('../../docs/WIDGET_SDK.md', import.meta.url), 'utf8');
  const sec = doc.slice(doc.indexOf('### 3c-ter.'), doc.indexOf('### 3d.'));
  assert.match(sec, /m\.stream === 'perf'/);
  const live = snapshot(fakeFps());
  assert.equal(live.active, true);
  for (const k of Object.keys(live).filter(k => k !== 'active')) assert.match(sec, new RegExp('d\\.' + k + '\\b'), 'documented: ' + k);
});

test('a game that runs but whose frames cannot be read is named once, with whether the reader is installed', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const fps = { ...fakeFps({ fps: null }), isAvailable: () => false };
  const g = { name: 'Game.exe' };
  const s = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p), game: () => g.name });
  assert.deepEqual(s.snapshot(), { active: false, game: 'Game.exe', reader: false });
  s.setGaming(true);
  t.mock.timers.tick(INTERVAL_MS * 4);
  assert.deepEqual(sent, [{ active: false, game: 'Game.exe', reader: false }], 'said once, not four times a second');
  fps.state.fps = 120;
  t.mock.timers.tick(INTERVAL_MS);
  assert.equal(sent.at(-1).active, true);
  fps.state.fps = null;
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', reader: false });
  g.name = '';
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, reader: false }, 'the game closed: still no reader, so the tile keeps its key');
  const n = sent.length;
  s.setGaming(false);
  assert.equal(sent.length, n, 'already idle: nothing more on stop');
  // With the reader installed, `reader` is left out.
  const ok = createPerfStream({ fps: { ...fps, isAvailable: () => true }, wanted: () => true, hasClients: () => true, broadcast: () => {}, game: () => 'Game.exe' });
  assert.deepEqual(ok.snapshot(), { active: false, game: 'Game.exe' });
});

test('before any game the idle reading says what stands in the way, and a change of it goes out at once', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const st = { reader: false, access: 'rights', game: '' };
  const fps = { ...fakeFps({ fps: null }), isAvailable: () => st.reader };
  const s = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p), game: () => st.game, access: () => st.access });
  assert.deepEqual(s.snapshot(), { active: false, reader: false });
  st.reader = true;
  s.setupChanged();
  assert.deepEqual(sent, [{ active: false, access: 'rights' }]);
  st.access = 'signin';
  s.setupChanged();
  assert.deepEqual(sent.at(-1), { active: false, access: 'signin' });
  st.access = null;
  s.setupChanged();
  assert.deepEqual(sent.at(-1), { active: false });
  // With a game running the 4 Hz reading says it already.
  s.setGaming(true);
  const n = sent.length;
  s.setupChanged();
  assert.equal(sent.length, n);
  s.setGaming(false);
});

test('a game whose frames Windows does not let Xenon read says what fixes it, once per change', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const fps = { ...fakeFps({ fps: null }), isAvailable: () => true };
  const a = { state: 'signin' };
  const s = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p), game: () => 'Game.exe', access: () => a.state });
  assert.deepEqual(s.snapshot(), { active: false, game: 'Game.exe', access: 'signin' });
  s.setGaming(true);
  t.mock.timers.tick(INTERVAL_MS * 4);
  assert.equal(sent.length, 1, 'said once');
  a.state = 'rights';
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', access: 'rights' }, 'a new answer is sent');
  // Anything else, or an access check that throws, says nothing.
  a.state = 'weird';
  assert.deepEqual(s.snapshot(), { active: false, game: 'Game.exe' });
  const throwing = createPerfStream({ fps, wanted: () => true, hasClients: () => true, broadcast: () => {}, game: () => 'Game.exe', access: () => { throw new Error('x'); } });
  assert.deepEqual(throwing.snapshot(), { active: false, game: 'Game.exe' });
  // A missing reader is the first thing to fix, so it wins.
  const none = createPerfStream({ fps: { ...fps, isAvailable: () => false }, wanted: () => true, hasClients: () => true, broadcast: () => {}, game: () => 'Game.exe', access: () => 'rights' });
  assert.deepEqual(none.snapshot(), { active: false, game: 'Game.exe', reader: false });
  // While frames read, access is never asked about.
  fps.state.fps = 120;
  assert.equal(s.snapshot().active, true);
  assert.equal('access' in s.snapshot(), false);
});

test('a game read by nothing says why: the reader keeps ending, another app in front, or no frame for a while', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const st = { failing: false, front: 'game', now: 1_000_000 };
  const fps = { ...fakeFps({ fps: null }), isAvailable: () => true, readerFailing: () => st.failing };
  const s = createPerfStream({
    fps, wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p),
    game: () => 'Game.exe', access: () => null, front: () => st.front, now: () => st.now,
  });
  s.setGaming(true);
  assert.deepEqual(sent, [{ active: false, game: 'Game.exe' }], 'the game in front, the reader fine: nothing to say yet');
  st.now += QUIET_MS;
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', quiet: true }, 'no frame for QUIET_MS: said once');
  t.mock.timers.tick(INTERVAL_MS * 4);
  assert.equal(sent.length, 2);
  st.front = 'Discord';
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', behind: true });
  st.failing = true;
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', stopping: true }, 'a reader that keeps ending comes first');
  // Back in front with a healthy reader: the quiet count starts again.
  st.failing = false;
  st.front = 'game';
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe' });
  // Throwing helpers say nothing more than the game.
  const throwing = createPerfStream({ fps: { ...fps, readerFailing: () => { throw new Error('x'); } }, wanted: () => true, hasClients: () => true, broadcast: () => {}, game: () => 'Game.exe', front: () => { throw new Error('y'); } });
  assert.deepEqual(throwing.snapshot(), { active: false, game: 'Game.exe' });
  // Unknown front (nothing recent): never "behind".
  st.front = '';
  assert.deepEqual(s.snapshot(), { active: false, game: 'Game.exe' });
});

test('a game left behind stays "behind" after game mode lets it go, until it is back or closed', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const st = { front: 'game', game: 'Game.exe' };
  const s = createPerfStream({
    fps: { ...fakeFps({ fps: null }), isAvailable: () => true, readerFailing: () => false },
    wanted: () => true, hasClients: () => true, broadcast: (p) => sent.push(p), last: () => null,
    game: () => st.game, access: () => null, front: () => st.front, now: () => 0,
  });
  s.setGaming(true);
  st.front = 'Discord';
  t.mock.timers.tick(INTERVAL_MS);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', behind: true });
  // Game mode lets go (game-judge's grace is over): the tile is not sent back to "start a game".
  s.setGaming(false);
  s.setGaming(false);
  assert.deepEqual(sent.at(-1), { active: false, game: 'Game.exe', behind: true });
  assert.equal(sent.length, 2, 'nothing new to say');
  // The game closes behind the other app: the tile goes idle once.
  st.game = '';
  s.setGaming(false);
  assert.deepEqual(sent.at(-1), { active: false, last: null });
  s.setGaming(false);
  assert.equal(sent.length, 3);
});

test('a pause is no proof of silence: the quiet clock starts again after one', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sent = [];
  const st = { now: 0, clients: true };
  const s = createPerfStream({
    fps: { ...fakeFps({ fps: null }), isAvailable: () => true, readerFailing: () => false },
    wanted: () => true, hasClients: () => st.clients, broadcast: (p) => sent.push(p),
    game: () => 'Game.exe', access: () => null, front: () => 'game', now: () => st.now,
  });
  s.setGaming(true);
  st.now = 5000;
  s.setGaming(false);
  st.now = 3_600_000;
  s.setGaming(true);
  assert.equal(sent.at(-1).quiet, undefined, 'a stream stopped and started again');
  st.clients = false;
  t.mock.timers.tick(INTERVAL_MS);
  st.now += QUIET_MS * 3;
  st.clients = true;
  t.mock.timers.tick(INTERVAL_MS);
  assert.equal(s.snapshot().quiet, undefined, 'nobody looked meanwhile');
  st.now += QUIET_MS;
  assert.equal(s.snapshot().quiet, true, 'then QUIET_MS of real silence');
});

test('the stutter line carries the program that weighs on the PC, checked, never trusted', () => {
  const why = (w) => snapshot(fakeFps(), null, null, () => w).why;
  assert.deepEqual(why({ verdict: 'low', reason: 'cpu_bound', app: { name: 'encoder', cpu: 15, path: 'x' } }),
    { verdict: 'low', reason: 'cpu_bound', app: { name: 'encoder', cpu: 15 } });
  assert.deepEqual(why({ verdict: 'stutter', reason: 'ram_full', app: { name: 'browser', ramMB: 3400 } }),
    { verdict: 'stutter', reason: 'ram_full', app: { name: 'browser', ramMB: 3400 } });
  for (const app of [null, { name: '' , cpu: 5 }, { name: 'a' }, { name: 3, cpu: 5 }, { name: 'a', cpu: 'lots' }]) {
    assert.deepEqual(why({ verdict: 'low', reason: 'cpu_bound', app }), { verdict: 'low', reason: 'cpu_bound' }, JSON.stringify(app));
  }
});
