// The `audioSpectrum` stream: the program that listens, who keeps it on, and what each widget gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createSpectrumListener, readingOf } from '../audio/spectrum-listener.js';
import { createSpectrumWatch, KEEP_MS, MAX_SOURCES } from '../audio/spectrum-watch.js';

const BANDS = new Array(32).fill(500);
const line = (o) => JSON.stringify({ source: '', bands: BANDS, bass: 700, mid: 300, treble: 100, level: 650, beats: 4, ...o });

function fakeProgram() {
  const started = [];
  const spawn = (exe, args) => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
    child.written = [];
    child.stdin = Object.assign(new EventEmitter(), { write: (s) => child.written.push(JSON.parse(s)), end: () => { child.ended = true; } });
    child.kill = () => { child.killed = true; };
    started.push(Object.assign(child, { exe, args }));
    return child;
  };
  return { spawn, started };
}

test('a line becomes a reading in 0..1, and junk becomes nothing', () => {
  const r = readingOf(line({ source: 'spotify' }));
  assert.deepEqual({ app: r.app, state: r.state, bass: r.bass, beats: r.beats, n: r.bands.length, b: r.bands[0] },
    { app: 'spotify', state: 'playing', bass: 0.7, beats: 4, n: 32, b: 0.5 });
  assert.equal(readingOf(line({ bass: 99999, mid: -4, treble: 'x', beats: -1 })).bass, 1);
  assert.equal(readingOf(line({ bass: 1, mid: -4 })).mid, 0);
  const none = readingOf('{"source":"spotify","state":"no_app"}');
  assert.equal(none.state, 'no_app');
  assert.ok(none.bands.every((b) => b === 0));
  for (const bad of ['', 'nope', 'null', '{"bands":[]}', '{"source":"","bands":[1,2]}', '{"source":1,"state":"playing"}', '{"source":"","state":"<b>"}']) {
    assert.equal(readingOf(bad), null, bad);
  }
});

test('the program runs only while something is asked for, with no shell', () => {
  const { spawn, started } = fakeProgram();
  const got = [];
  const l = createSpectrumListener({ exe: '/x/xenon-capture', onReading: (r) => got.push(r), spawn, existsSync: () => true });
  l.listenTo([]);
  assert.equal(started.length, 0);
  l.listenTo(['']);
  assert.deepEqual(started[0].args, ['listen']);
  assert.deepEqual(started[0].written, [{ sources: [''] }]);
  l.listenTo(['']);
  assert.equal(started[0].written.length, 1, 'the same wish is not said twice');
  l.listenTo(['', 'spotify']);
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].written[1], { sources: ['', 'spotify'] });
  const text = line({}) + '\n' + line({ source: 'discord' }) + '\n';
  started[0].stdout.emit('data', text.slice(0, 20));
  started[0].stdout.emit('data', text.slice(20));
  assert.deepEqual(got.map((r) => r.app), [''], 'split lines are joined, a source nobody asked for is dropped');
  l.listenTo([]);
  assert.ok(started[0].ended && started[0].killed && !l.running());
  started[0].stdout.emit('data', line({}) + '\n');
  assert.equal(got.length, 1, 'nothing after the stop');
});

test('an engine that cannot listen says so and is not started over and over', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { spawn, started } = fakeProgram();
  const got = [];
  const l = createSpectrumListener({ exe: 'x', onReading: (r) => got.push(r.state), spawn, existsSync: () => true, now: () => 0 });
  l.listenTo(['']);
  for (let i = 0; i < 3; i++) { started.at(-1).emit('exit', 2); t.mock.timers.tick(1500); }
  assert.equal(started.length, 3);
  assert.deepEqual(got, ['unsupported']);
  l.listenTo(['', 'spotify']);
  assert.equal(started.length, 3, 'asking for more does not skip the wait');
  t.mock.timers.tick(60000);
  assert.equal(started.length, 4);
  l.stop();
  started[3].emit('exit', 0);
  t.mock.timers.tick(120000);
  assert.equal(started.length, 4);
});

test('no engine on this computer: unsupported, nothing started', () => {
  const { spawn, started } = fakeProgram();
  const got = [];
  const l = createSpectrumListener({ exe: 'x', onReading: (r) => got.push(r.state), spawn, existsSync: () => false });
  l.listenTo(['']);
  assert.deepEqual(got, ['unsupported']);
  assert.equal(started.length, 0);
});

function watchRig() {
  const rig = { heard: [], now: 0, granted: true };
  rig.watch = createSpectrumWatch({ listener: { listenTo: (s) => { rig.heard = s; }, stop: () => { rig.heard = []; }, lastOf: (app) => rig.last?.[app] }, granted: () => rig.granted, now: () => rig.now });
  return rig;
}

test('a page keeps its sources for as long as it says so', () => {
  const r = watchRig();
  assert.deepEqual(r.watch.watch('page-aaaa', ['', 'Spotify.exe', 7]), { ok: true, sources: ['', 'spotify'], last: [] });
  r.watch.watch('page-bbbb', ['discord']);
  assert.deepEqual(r.heard, ['', 'spotify', 'discord']);
  r.now = KEEP_MS - 1;
  r.watch.watch('page-bbbb', ['discord']);
  r.now = KEEP_MS + 1;
  r.watch.refresh();
  assert.deepEqual(r.heard, ['discord']);
  r.watch.watch('page-bbbb', []);
  assert.deepEqual(r.heard, []);
  r.watch.stop();
});

test('no permission, no listening, even for a page already there', () => {
  const r = watchRig();
  r.watch.watch('page-aaaa', ['']);
  r.granted = false;
  r.watch.refresh();
  assert.deepEqual(r.heard, []);
  assert.deepEqual(r.watch.watch('page-aaaa', ['']), { ok: false, error: 'not_granted' });
  r.watch.stop();
});

test('bad requests change nothing and the sources have a limit', () => {
  const r = watchRig();
  for (const [page, sources] of [[1, ['']], ['x', ['']], ['page-aaaa', 'spotify'], [undefined, undefined]]) {
    assert.equal(r.watch.watch(page, sources).error, 'bad_request');
  }
  assert.deepEqual(r.watch.watch('page-aaaa', ['a\nb', 'x'.repeat(65)]).sources, []);
  r.watch.watch('page-aaaa', ['a', 'b', 'c', 'd', 'e']);
  assert.equal(r.heard.length, MAX_SOURCES);
  r.watch.stop();
});

// ---- the page's side ----

const PAGE = readFileSync(new URL('../js/custom-widget/spectrum.js', import.meta.url), 'utf8');
function pageRig() {
  const rig = { said: [], posts: [], frames: new Map(), tick: null, document: { hidden: false } };
  const window = {};
  vm.runInNewContext(PAGE, {
    window, document: rig.document, crypto, Uint8Array, Map, Set, JSON, Array,
    setInterval: (fn) => { rig.tick = fn; return 1; }, clearInterval: () => { rig.tick = null; },
  });
  rig.s = window.CustomWidgetSpectrum;
  rig.s.use({
    frames: rig.frames, hears: (e) => e.seen === true, post: (e, m) => rig.posts.push([e.id, m]),
    api: async (_path, o) => { rig.said.push(JSON.parse(o.body)); return { ok: true, last: rig.last || [] }; },
  });
  rig.add = (id, more = {}) => { const e = { id, ready: true, seen: true, ...more }; rig.frames.set(id, e); return e; };
  return rig;
}
const GRANT = { streams: ['audioSpectrum'] };

test('each widget hears its own source', () => {
  const r = pageRig();
  r.add('pc');
  const app = r.add('app');
  r.s.ask(app, GRANT, { app: 'Spotify.exe' });
  assert.deepEqual([...r.said.at(-1).sources], ['', 'spotify']);
  assert.match(r.said[0].page, /^[a-f0-9]{24}$/);
  r.s.deliver({ app: '', bass: 1 });
  r.s.deliver({ app: 'spotify', bass: 2 });
  r.s.deliver(null);
  assert.deepEqual(r.posts.map(([id, m]) => [id, m.stream, m.data.bass]), [['pc', 'audioSpectrum', 1], ['app', 'audioSpectrum', 2]]);
});

test('a widget off screen, in the background or without permission keeps nothing on', () => {
  const r = pageRig();
  const e = r.add('a');
  r.add('service', { service: true });
  r.s.sync();
  assert.equal(r.said.length, 1);
  r.tick();
  assert.equal(r.said.length, 2, 'said again while it lasts');
  e.seen = false;
  r.s.sync();
  assert.deepEqual([...r.said.at(-1).sources], []);
  assert.equal(r.tick, null);
  r.s.sync();
  assert.equal(r.said.length, 3, 'and nothing more after that');
  e.seen = true;
  r.document.hidden = true;
  r.s.sync();
  assert.equal(r.said.length, 3);
  r.document.hidden = false;
  const before = r.said.length;
  r.s.ask(e, { streams: [] }, { app: 'x' });
  assert.equal(r.said.length, before);
});

test('a widget can stop listening, and one that comes later gets the last state', () => {
  const r = pageRig();
  const e = r.add('a');
  r.s.sync();
  r.s.ask(e, GRANT, { on: false });
  assert.deepEqual([...r.said.at(-1).sources], []);
  r.s.ask(e, GRANT, { on: true });
  r.s.deliver({ app: '', state: 'no_permission' });
  const late = r.add('b');
  r.s.ask(late, GRANT, {});
  assert.deepEqual(structuredClone(r.posts.at(-1)), ['b', { type: 'data', stream: 'audioSpectrum', data: { app: '', state: 'no_permission' } }]);
});

test('a page that comes later is given what was said before it', async () => {
  const w = watchRig();
  w.last = { spotify: { app: 'spotify', state: 'no_app' } };
  assert.deepEqual(w.watch.watch('page-aaaa', ['', 'spotify']).last, [w.last.spotify]);
  w.watch.stop();

  const r = pageRig();
  r.last = [{ app: '', state: 'no_permission' }];
  r.add('a');
  r.s.sync();
  await new Promise(setImmediate);
  assert.deepEqual(r.posts.map(([id, m]) => [id, m.data.state]), [['a', 'no_permission']]);
});

test('the answer never covers a reading heard since', async () => {
  const r = pageRig();
  r.last = [{ app: '', level: 0.9 }];
  r.add('a');
  r.s.sync();
  r.s.deliver({ app: '', level: 0 });
  await new Promise(setImmediate);
  assert.deepEqual(r.posts.map(([, m]) => m.data.level), [0]);
});

test('a second widget, and one back on screen, get the last reading once', () => {
  const r = pageRig();
  const a = r.add('a');
  r.s.sync();
  r.s.deliver({ app: '', level: 0.9 });
  r.add('b');
  r.s.sync();
  r.s.sync();
  assert.deepEqual(r.posts.map(([id]) => id), ['a', 'b']);
  a.seen = false;
  r.s.sync();
  r.s.deliver({ app: '', level: 0 });
  a.seen = true;
  r.s.sync();
  assert.deepEqual([r.posts.at(-1)[0], r.posts.at(-1)[1].data.level], ['a', 0]);
  const n = r.posts.length;
  r.s.start(a);
  assert.equal(r.posts.length, n + 1, 'a frame loaded again knows nothing');
});

test('the listener keeps the last reading of each source, beats included', () => {
  const { spawn, started } = fakeProgram();
  const l = createSpectrumListener({ exe: 'x', onReading: () => {}, spawn, existsSync: () => true });
  l.listenTo(['', 'spotify']);
  started[0].stdout.emit('data', line({ beats: 37 }) + '\n{"source":"","state":"no_app","beats":37}\n');
  assert.deepEqual([l.lastOf('').state, l.lastOf('').beats], ['no_app', 37]);
  l.listenTo(['spotify']);
  assert.equal(l.lastOf(''), undefined);
  l.stop();
});
