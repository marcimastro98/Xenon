// Which fan drivers a PC gets (server/airflow/drivers.js) and what the brain hears
// about the person (server/airflow/situation.js): no driver on a Mac, "laptop" on
// a Linux laptop, the held note kept bounded, the call facts asked for only when
// they are used, the fan names read at most once a minute.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { driversFor, driverPlatform, linuxLaptop, heldNote, notOnLaptop, linkWanted } = require('../airflow/drivers.js');
const { createSituation, createLabels, LABELS_EVERY_MS } = require('../airflow/situation.js');
const LayerWhen = require('../js/layers/layer-when.js');

async function tmp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'airflow-platform-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('drivers: a Mac gets none and says so', () => {
  const p = driversFor({ platform: 'darwin', dataDir: os.tmpdir() });
  assert.deepEqual([p.drivers.length, p.none], [0, 'platform']);
});

test('drivers: only the real Xenon drives fans: not a test process, not a copy on another port, unless told', () => {
  assert.equal(driverPlatform({}, 'win32', 3030), 'win32');
  assert.equal(driverPlatform({}, 'linux', 3030), 'linux');
  assert.equal(driverPlatform({ NODE_TEST_CONTEXT: 'child-v8' }, 'win32', 3030), 'none');
  assert.equal(driverPlatform({ NODE_TEST_CONTEXT: 'child' }, 'linux', 3030), 'none');
  // A copy beside it (the restructure gate, the CI rigs, a side copy) is on another port.
  assert.equal(driverPlatform({}, 'win32', 3039), 'none');
  assert.equal(driverPlatform({ XENON_AIRFLOW: '1' }, 'win32', 3039), 'win32');
  assert.equal(driverPlatform({ XENON_AIRFLOW: '0' }, 'win32', 3030), 'none');
  // A test process never drives fans, even with the copy's switch left in the shell it runs from.
  assert.equal(driverPlatform({ XENON_AIRFLOW: '1', NODE_TEST_CONTEXT: 'child-v8' }, 'win32', 3999), 'none');
  // This file runs under node --test: the rule holds here, on Windows too.
  assert.ok(process.env.NODE_TEST_CONTEXT, 'run this file with node --test');
  assert.deepEqual(driversFor({ platform: driverPlatform(process.env, 'win32', 3030), dataDir: os.tmpdir() }).drivers, []);
});

// The engine's own Airflow, in a process that is not a test (as the gate's servers are), on another port, as
// Windows: no fan driver module is ever loaded. Each one is replaced by a stand-in that only records its name, so
// this test can never reach real fans, on the PC either, even when the rule breaks.
const DRIVER_MODULES = ['driver-lhm.js', 'driver-link.js', 'driver-hwmon.js', 'watchdog.js'];
const COPY_PROBE = `
const Module = require('node:module');
const path = require('node:path');
const asked = [];
const load = Module._load;
Module._load = function (request, parent, isMain) {
  const name = path.basename(request);
  if (${JSON.stringify(DRIVER_MODULES)}.includes(name)) { asked.push(name); return new Proxy({}, { get: () => () => ({}) }); }
  return load.call(this, request, parent, isMain);
};
Object.defineProperty(process, 'platform', { value: 'win32' });
const airflow = require(process.argv[1]);
airflow.start().then(() => { process.stdout.write(JSON.stringify({ asked, available: airflow.available() })); process.exit(0); });
`;

test('the engine run beside the real Xenon on another port loads no fan driver', async () => {
  const { execFileSync } = await import('node:child_process');
  const env = { ...process.env, XENON_PORT: '3999' };
  delete env.NODE_TEST_CONTEXT;
  delete env.XENON_AIRFLOW;
  const engine = require.resolve('../airflow/index.js');
  const out = execFileSync(process.execPath, ['-e', COPY_PROBE, engine], { env, encoding: 'utf8', timeout: 60000 });
  assert.deepEqual(JSON.parse(out.slice(out.lastIndexOf('{"asked"'))), { asked: [], available: false });
});

test('in a test process Airflow never starts: the data folder it would read and, at stop, write is left alone', async () => {
  const { DATA_DIR } = require('../engine/paths.js');
  const file = path.join(DATA_DIR, 'airflow-learned.json');
  const stamp = () => fs.stat(file).then((s) => s.mtimeMs, () => null);
  const before = await stamp();
  // Run straight with node, not node --test, this process would be the real Xenon on 3030 and start Airflow for real.
  assert.ok(process.env.NODE_TEST_CONTEXT, 'run this file with node --test');
  const airflow = require('../airflow/index.js');
  await airflow.start();
  await airflow.stop();
  assert.equal(await stamp(), before);
});

test('drivers: Linux gets hwmon, which answers "laptop" on a laptop before touching anything', async () => {
  let asked = 0;
  const p = driversFor({ platform: 'linux', dataDir: os.tmpdir(), laptop: async () => { asked += 1; return true; } });
  assert.deepEqual(p.drivers.map((d) => d.id), ['hwmon', 'link']);
  assert.deepEqual(await p.drivers[0].available(), { ok: false, why: 'laptop' });
  await p.drivers[0].available();
  assert.equal(asked, 1, 'read once');
  p.stop();
});

test('drivers: a desktop driver keeps its own answer', async () => {
  const d = notOnLaptop({ id: 'x', available: async () => ({ ok: true, why: null }) }, async () => false);
  assert.deepEqual(await d.available(), { ok: true, why: null });
  const broken = notOnLaptop({ id: 'x', available: async () => ({ ok: true, why: null }) }, async () => { throw new Error('io'); });
  assert.deepEqual(await broken.available(), { ok: true, why: null }, 'a read that fails is no laptop');
});

test('laptop: a system battery is a laptop; a mouse battery or a UPS is not', async (t) => {
  const root = await tmp(t);
  const supply = async (name, type, scope) => {
    await fs.mkdir(path.join(root, name));
    await fs.writeFile(path.join(root, name, 'type'), `${type}\n`);
    if (scope) await fs.writeFile(path.join(root, name, 'scope'), `${scope}\n`);
  };
  await supply('hidpp_battery_0', 'Battery', 'Device');
  await supply('ups', 'UPS');
  await supply('AC', 'Mains');
  assert.equal(await linuxLaptop({ root }), false);
  await supply('BAT0', 'Battery');
  assert.equal(await linuxLaptop({ root }), true);
  assert.equal(await linuxLaptop({ root: path.join(root, 'missing') }), false);
});

test('held note: what is saved comes back, a huge or broken note reads as none', async (t) => {
  const dataDir = await tmp(t);
  const note = heldNote({ dataDir });
  assert.equal(await note.loadHeld(), null);
  assert.equal(await note.saveHeld({ boot: 'b', held: [{ id: 'a' }] }), true);
  assert.deepEqual(await note.loadHeld(), { boot: 'b', held: [{ id: 'a' }] });
  assert.equal(await note.saveHeld({ junk: 'x'.repeat(300 * 1024) }), false, 'too big is refused, not written');
  await fs.writeFile(path.join(dataDir, 'airflow-held.json'), '{not json');
  assert.equal(await note.loadHeld(), null);
});

test('situation: nothing is asked while Airflow is off', () => {
  let model = null;
  const s = createSituation({ wanted: () => model });
  assert.deepEqual(s.source.rules(), []);
  model = { drive: 'off', options: { callQuiet: true } };
  assert.deepEqual(s.source.rules(), []);
});

test('situation: on, the game and its program are asked; calls only when quiet calls is on', () => {
  let model = { drive: 'on', options: { callQuiet: true } };
  const s = createSituation({ wanted: () => model });
  assert.deepEqual([...LayerWhen.factsNeeded(s.source.rules())].sort(), ['call', 'front', 'game', 'live', 'recording']);
  model = { drive: 'shadow', options: { callQuiet: false } };
  assert.deepEqual([...LayerWhen.factsNeeded(s.source.rules())].sort(), ['front', 'game']);
});

test('situation: the game is the program in front while a game runs', () => {
  const s = createSituation({ wanted: () => ({ drive: 'on', options: {} }) });
  const at = new Date(2026, 10, 22, 23, 30).getTime();
  assert.deepEqual(s.now(at), { hour: 23, game: null, call: false, recording: false });
  s.source.onFacts({ game: true, front: 'game.exe', call: true, live: true });
  assert.deepEqual(s.now(at), { hour: 23, game: 'game.exe', call: true, recording: true });
  s.source.onFacts({ game: false, front: 'editor.exe' });
  assert.equal(s.now(at).game, null);
  s.source.onFacts(null);
  assert.equal(s.now(at).call, false);
});

test('labels: read at most once a minute, kept when a read fails', async () => {
  let now = 0;
  let reads = 0;
  let fail = false;
  const labels = createLabels({ clock: () => now, read: async () => { reads += 1; if (fail) throw new Error('busy'); return { fanLabels: { 'mb|a': 'Front' } }; } });
  const settle = () => new Promise((r) => setImmediate(r));
  assert.deepEqual(labels.get(), {});
  await settle();
  assert.deepEqual(labels.get(), { 'mb|a': 'Front' });
  await settle();
  now += LABELS_EVERY_MS - 1;
  labels.get();
  await settle();
  assert.equal(reads, 1);
  fail = true;
  now += 1;
  labels.get();
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 2);
  assert.deepEqual(labels.get(), { 'mb|a': 'Front' });
});

test('the LINK hub is wanted only when allowed, not "the PC drives", and while Airflow works', () => {
  const m = (over = {}) => ({ drive: 'on', mode: 'auto', options: { linkHub: true }, ...over });
  assert.equal(linkWanted(m(), false), true);
  assert.equal(linkWanted(m({ drive: 'shadow' }), false), true);
  // Off: a look at the menu never takes it (its lights would go off), a fan check does.
  assert.equal(linkWanted(m({ drive: 'off' }), false), false);
  assert.equal(linkWanted(m({ drive: 'off' }), true), true);
  assert.equal(linkWanted(m({ mode: 'pc' }), true), false);
  assert.equal(linkWanted(m({ options: { linkHub: false } }), true), false);
  assert.equal(linkWanted(m({ options: {} }), true), false);
  assert.equal(linkWanted(null, true), false);
});
