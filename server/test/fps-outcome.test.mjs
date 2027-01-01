// The one word the Windows uninstaller may add to the goodbye page about the FPS
// (server/performance/fps-outcome.js -> uninstall.rs bye_page -> docs/bye.js -> the
// hub's /feedback/leave).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { outcomeOf, createFpsOutcome, STATES, FILE } = require('../performance/fps-outcome.js');
const { createPerfStream } = require('../performance/perf-stream.js');

test('every tile reading maps to one word, or to nothing', () => {
  assert.equal(outcomeOf({ active: true, fps: 60 }, true), 'service');
  assert.equal(outcomeOf({ active: true, fps: 60 }, false), 'own');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', reader: false }, false), 'nopm');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', access: 'signin' }, false), 'signin');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', access: 'rights' }, false), 'rights');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', stopping: true }, false), 'stopping');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', behind: true }, false), 'behind');
  assert.equal(outcomeOf({ active: false, game: 'g.exe', quiet: true }, false), 'quiet');
  assert.equal(outcomeOf({ active: false, game: 'g.exe' }, false), null, 'not settled yet');
  assert.equal(outcomeOf({ active: false, last: {} }, false), null, 'no game');
  assert.equal(outcomeOf(null, false), null);
});

function rig(via = false) {
  const writes = [];
  const out = createFpsOutcome({ dataDir: 'D', viaService: () => via, write: async (file, text) => { writes.push([file, JSON.parse(text)]); } });
  return { out, writes, flush: () => new Promise((r) => setImmediate(r)) };
}

test('it writes only when the word changes, and only the word', async () => {
  const r = rig();
  r.out.seen({ active: false, game: 'g.exe', access: 'signin' });
  r.out.seen({ active: false, game: 'g.exe', access: 'signin' });
  r.out.seen({ active: true, fps: 90 });
  r.out.seen({ active: true, fps: 91 });
  await r.flush();
  assert.equal(r.writes.length, 2);
  assert.deepEqual(r.writes.map(([, o]) => o), [{ v: 1, state: 'signin' }, { v: 1, state: 'own' }]);
  assert.match(r.writes[0][0], new RegExp(FILE.replace('.', '\\.') + '$'));
  for (const [, o] of r.writes) assert.ok(STATES.includes(o.state));
});

test('stepping out of a game that was read does not count as a problem', async () => {
  const r = rig(true);
  r.out.seen({ active: true, fps: 60 });
  r.out.seen({ active: false, game: 'g.exe', behind: true });
  r.out.seen({ active: false, game: 'g.exe', stopping: true });
  await r.flush();
  assert.deepEqual(r.writes.map(([, o]) => o.state), ['service', 'stopping']);
});

test('a failed write is tried again at the next reading', async () => {
  let fail = true;
  const writes = [];
  const out = createFpsOutcome({ dataDir: 'D', viaService: () => false, write: async (f, t) => { if (fail) throw new Error('disk'); writes.push(JSON.parse(t)); } });
  out.seen({ active: true, fps: 60 });
  await new Promise((r) => setImmediate(r));
  fail = false;
  out.seen({ active: true, fps: 60 });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(writes, [{ v: 1, state: 'own' }]);
});

test('the Game performance stream hands every reading to it', () => {
  const seen = [];
  const stream = createPerfStream({
    fps: { getFpsDetail: () => ({}), isAvailable: () => false },
    wanted: () => true, hasClients: () => true, broadcast: () => {},
    game: () => 'g.exe', seen: (p) => seen.push(p), intervalMs: 1e9,
  });
  stream.setGaming(true);
  stream.stop();
  assert.deepEqual(seen, [{ active: false, game: 'g.exe', reader: false }]);
});

test('the engine wires it, Windows only', () => {
  const server = engineSource();
  assert.match(server, /seen: require\('\.\/performance\/fps-outcome\.js'\)\.instance\(\)\.seen/);
  const src = readFileSync(new URL('../performance/fps-outcome.js', import.meta.url), 'utf8');
  assert.match(src, /process\.platform === 'win32'/);
});

test('the uninstaller and the goodbye page accept the same words', () => {
  const rust = readFileSync(new URL('../../apps/native/src-tauri/src/engine_install/uninstall_bye.rs', import.meta.url), 'utf8');
  const bye = readFileSync(new URL('../../docs/bye.js', import.meta.url), 'utf8');
  const list = (src, re) => JSON.parse('[' + src.match(re)[1].replace(/'/g, '"') + ']');
  assert.deepEqual(list(rust, /const FPS_STATES: \[&str; \d+\] = \[([^\]]+)\]/), STATES);
  assert.deepEqual(list(bye, /const FPS_STATES = \[([^\]]+)\]/), STATES);
});
