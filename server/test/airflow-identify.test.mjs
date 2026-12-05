// Pointing one fan out (server/airflow/identify.js), end to end in Airflow's engine on a pretend
// board (tools/airflow-sim/bench.mjs) through a fake driver: only the fan asked for goes to full
// speed, it goes back by itself, the safety layer still decides, a pump or a fan Xenon does not
// drive is refused with a reason, and neither the fan's check nor what the brain asks is moved
// by it. tools/airflow-sim/identify-mutations.mjs breaks each rule once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createBench } from '../../tools/airflow-sim/bench.mjs';
import { createFakeDriver } from '../../tools/airflow-sim/fake-driver.mjs';

const require = createRequire(import.meta.url);
const { createAirflowLoop } = require('../airflow/loop.js');
const { createAirflowStore } = require('../airflow/store.js');
const { createIdentify, SPIN_MS, SPIN_MAX_MS, BACK_MS, ROOM, WHYS } = require('../airflow/identify.js');
const { STALE_MS } = require('../airflow/limits.js');

const FRONT = 'lhm:board:control-1';
const REAR = 'lhm:board:control-2';
const SLOW = 'lhm:board:control-3';
const PUMP = 'lhm:board:control-4';
const FANS = [FRONT, REAR, SLOW];
const SLOW_SETTLE_MS = 40000;

const fan = (tach, extra) => ({ tach, maxRpm: 1500, floorRpm: 400, knee: 20, stopDuty: null, startDuty: 0, ...extra });
// Two case fans of one kind (one beat group, trimmed to turn alike), a fan that ramps as an
// iCUE LINK hub's do, and a pump.
const board = () => ({
  controls: [
    { id: FRONT, tach: 'lhm:board:fan-1', fans: [fan('lhm:board:fan-1')] },
    { id: REAR, tach: 'lhm:board:fan-2', fans: [fan('lhm:board:fan-2')] },
    { id: SLOW, tach: 'lhm:board:fan-3', settleMs: SLOW_SETTLE_MS, fans: [fan('lhm:board:fan-3', { maxRpm: 2400, floorRpm: 500, rampRpmS: 45 })] },
    { id: PUMP, tach: 'lhm:board:fan-4', kind: 'pump', fans: [fan('lhm:board:fan-4', { maxRpm: 2800, floorRpm: 1300, knee: 0 })] },
  ],
  bios: [],
  biosDuty: () => 60,
});

async function rig(t, { model = null } = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'airflow-identify-'));
  const store = createAirflowStore({ dataDir });
  if (model) await store.update((m) => ({ ...m, ...model }));
  const bench = createBench(board(), { latencyMs: 1500 });
  const driver = createFakeDriver(bench);
  const timers = {
    fn: null,
    setInterval(fn) { this.fn = fn; return {}; }, clearInterval() { this.fn = null; },
    setTimeout() { return {}; }, clearTimeout() {},
  };
  const loop = createAirflowLoop({ drivers: [driver], store, clock: bench.now, timers, situation: () => ({ hour: 14 }) });
  let stopped = false;
  const stop = async () => { if (!stopped) { stopped = true; await loop.stop(); } };
  t.after(async () => { await stop(); await fs.rm(dataDir, { recursive: true, force: true, maxRetries: 3 }); });
  /** Ticks once a second while the engine wants to; `each` sees the status after every tick. */
  async function run(seconds, each = () => {}) {
    for (let n = 0; n < seconds && timers.fn; n += 1) { await timers.fn(); each(loop.status(), n); bench.advance(1000); }
  }
  return { store, bench, driver, loop, run, stop, dataDir };
}

// The fans the check measured on this board, once for the file.
let measured = null;
async function checkedFans(t) {
  if (measured) return measured;
  const r = await rig(t);
  await r.loop.start();
  assert.equal(r.loop.startCheck().ok, true);
  await r.run(60 * 60);
  measured = { fans: r.store.peek().fans, check: r.store.peek().check };
  for (const id of [...FANS, PUMP]) assert.ok(measured.fans[id]?.calib?.maxRpm > 0, `${id} measured`);
  return measured;
}

// A PC Xenon drives, settled for a while.
async function driving(t, { model = {}, seconds = 90 } = {}) {
  const { fans, check } = await checkedFans(t);
  const r = await rig(t, { model: { drive: 'on', fans, check, ...model } });
  await r.loop.start();
  await r.run(seconds);
  return r;
}

const fanOf = (s, id) => s.fans.find((f) => f.id === id);
const planned = (s) => Object.fromEntries(s.fans.map((f) => [f.id, f.planned]));
// What the safety layer let through to the driver on its last command.
const written = (driver) => driver.log.findLast((e) => e.call === 'apply').verdicts;
const rpmOf = (r, id) => fanOf(r.loop.status(), id).rpm;

test('only the fan asked for goes to full speed; the others keep what Airflow asks', async (t) => {
  const r = await driving(t);
  const before = { plan: planned(r.loop.status()), rpm: Object.fromEntries([...FANS, PUMP].map((id) => [id, rpmOf(r, id)])) };
  assert.equal(r.loop.status().state, 'driving');
  assert.equal(r.loop.status().identify, null);
  assert.equal(r.loop.identify.state(FRONT), 'ready');
  assert.deepEqual(r.loop.identify.start(FRONT), { ok: true, why: null, seconds: SPIN_MS / 1000 });
  assert.equal(r.loop.identify.state(FRONT), 'on', 'told at once, before the next tick');
  await r.run(7);
  const s = r.loop.status();
  assert.equal(s.identify, FRONT);
  assert.deepEqual(written(r.driver)[FRONT], { action: 'set', duty: 100, write: false });
  assert.ok(rpmOf(r, FRONT) > 0.9 * 1500, `the fan is heard: ${rpmOf(r, FRONT)} rpm`);
  for (const id of [REAR, SLOW, PUMP]) {
    assert.equal(written(r.driver)[id].duty, fanOf(s, id).planned, `${id} at what the brain asks`);
    assert.ok(Math.abs(fanOf(s, id).planned - before.plan[id]) <= 1, `${id} asked the same as before`);
    assert.ok(Math.abs(rpmOf(r, id) - before.rpm[id]) < 60, `${id} turns as before: ${rpmOf(r, id)} / ${before.rpm[id]}`);
    assert.equal(r.loop.identify.state(id), id === PUMP ? 'pump' : 'ready');
  }
  assert.ok(fanOf(s, FRONT).planned < 60, 'the plan shown is still the brain\'s, not the spin');
  assert.equal(fanOf(s, FRONT).xenon, true);
});

test('it goes back by itself after the spin, and a press on it again ends it sooner', async (t) => {
  const r = await driving(t);
  const before = rpmOf(r, FRONT);
  r.loop.identify.start(FRONT);
  let full = 0;
  await r.run(SPIN_MS / 1000 + 8, (s) => { if (s.identify === FRONT) full += 1; });
  assert.equal(full, SPIN_MS / 1000, 'full speed for the spin, not a tick more');
  assert.equal(r.loop.status().identify, null);
  assert.equal(r.loop.identify.state(FRONT), 'ready');
  assert.equal(written(r.driver)[FRONT].duty, fanOf(r.loop.status(), FRONT).planned, 'back to what Airflow asks');
  assert.ok(Math.abs(rpmOf(r, FRONT) - before) < 80, `and to its speed: ${rpmOf(r, FRONT)} / ${before}`);

  r.loop.identify.start(FRONT);
  await r.run(3);
  assert.equal(r.loop.status().identify, FRONT);
  r.loop.identify.stop();
  assert.equal(r.loop.identify.state(FRONT), 'ready');
  await r.run(2);
  assert.equal(r.loop.status().identify, null);
  assert.equal(written(r.driver)[FRONT].duty, fanOf(r.loop.status(), FRONT).planned);
});

test('one fan at a time: another fan\'s press takes the place of the first', async (t) => {
  const r = await driving(t);
  r.loop.identify.start(FRONT);
  await r.run(4);
  assert.equal(r.loop.identify.start(REAR).ok, true);
  assert.equal(r.loop.identify.state(FRONT), 'ready');
  await r.run(4);
  const s = r.loop.status();
  assert.equal(s.identify, REAR);
  assert.equal(written(r.driver)[REAR].duty, 100);
  assert.equal(written(r.driver)[FRONT].duty, fanOf(s, FRONT).planned);
  assert.ok(fanOf(s, FRONT).planned < 60);
});

test('a fan that ramps slowly spins longer, and a press while it spins starts its time again', async (t) => {
  const r = await driving(t);
  const before = rpmOf(r, SLOW);
  const seconds = SLOW_SETTLE_MS / 2000;
  assert.deepEqual(r.loop.identify.start(SLOW), { ok: true, why: null, seconds });
  let full = 0;
  await r.run(seconds + 5, (s) => { if (s.identify === SLOW) full += 1; });
  assert.equal(full, seconds);
  assert.ok(rpmOf(r, SLOW) > before + 500, `it gained enough to tell: ${before} to ${rpmOf(r, SLOW)}`);

  await r.run(60);
  r.loop.identify.start(FRONT);
  await r.run(6);
  assert.equal(r.loop.identify.start(FRONT).ok, true, 'spinning already: its time starts again');
  full = 0;
  await r.run(SPIN_MS / 1000 + 5, (s) => { if (s.identify === FRONT) full += 1; });
  assert.equal(full, SPIN_MS / 1000);
});

test('too hot: every fan goes to full, the spin is over and none starts until it has cooled', async (t) => {
  const r = await driving(t);
  r.loop.identify.start(FRONT);
  await r.run(3);
  r.driver.state.temps.cpu = 110;
  await r.run(3);
  const s = r.loop.status();
  assert.equal(s.safety, 'full');
  assert.equal(s.identify, null, 'the safety layer took over');
  for (const id of [...FANS, PUMP]) assert.equal(written(r.driver)[id].duty, 100, id);
  assert.deepEqual(r.loop.identify.start(REAR), { ok: false, why: 'hot' });
  assert.equal(r.loop.identify.state(REAR), 'hot');
  r.driver.state.temps.cpu = 45;
  await r.run(120);
  assert.equal(r.loop.status().safety, 'brain');
  assert.equal(r.loop.status().identify, null, 'a spin the heat ended does not come back');
});

test('a sensor lost during the spin hands the fan back to the PC: the spin never holds it', async (t) => {
  const r = await driving(t);
  r.loop.identify.start(FRONT);
  await r.run(3);
  delete r.driver.state.temps.cpu;
  await r.run(STALE_MS / 1000 + 3);
  assert.deepEqual(written(r.driver)[FRONT], { action: 'firmware', why: 'sensor' });
  assert.equal(r.loop.status().identify, null);
  assert.equal(r.loop.identify.state(FRONT), 'not-driven');
  assert.deepEqual(r.loop.identify.start(FRONT), { ok: false, why: 'not-driven' });
});

test('a fan that stalls during the spin is handed back with the alert, as in normal driving', async (t) => {
  const r = await driving(t);
  r.loop.identify.start(FRONT);
  await r.run(2);
  r.bench.fan('lhm:board:fan-1').dead = true;
  let alerted = false;
  await r.run(12, (s) => { if (s.alerts.some((a) => a.code === 'stall' && a.id === FRONT)) alerted = true; });
  assert.ok(alerted);
  assert.deepEqual(written(r.driver)[FRONT], { action: 'firmware', why: 'stall' });
  assert.equal(r.loop.status().identify, null);
  assert.equal(r.loop.identify.state(FRONT), 'not-driven');
});

test('a pump is never sped up, an unknown fan is refused', async (t) => {
  const r = await driving(t);
  assert.deepEqual(r.loop.identify.start(PUMP), { ok: false, why: 'pump' });
  assert.deepEqual(r.loop.identify.start('lhm:board:control-9'), { ok: false, why: 'unknown-fan' });
  assert.deepEqual(r.loop.identify.start(undefined), { ok: false, why: 'unknown-fan' });
  await r.run(3);
  assert.equal(r.loop.status().identify, null);
  assert.equal(written(r.driver)[PUMP].duty, fanOf(r.loop.status(), PUMP).planned);
});

test('only a fan Xenon drives now: off, watching, left to the PC as a whole or one fan', async (t) => {
  const { fans, check } = await checkedFans(t);
  for (const model of [{ drive: 'off' }, { drive: 'shadow' }, { drive: 'on', mode: 'pc' }]) {
    const r = await rig(t, { model: { fans, check, ...model } });
    await r.loop.start();
    await r.run(20);
    const from = r.driver.log.length;
    assert.equal(r.loop.identify.state(FRONT), 'not-driving', JSON.stringify(model));
    assert.deepEqual(r.loop.identify.start(FRONT), { ok: false, why: 'not-driving' });
    await r.run(5);
    assert.equal(r.driver.log.slice(from).filter((e) => e.call === 'apply').length, 0, 'nothing is written');
    assert.equal(r.loop.identify.state(PUMP), 'pump', 'a pump says so whatever the state');
  }
  const left = await driving(t, { model: { fans: { ...fans, [REAR]: { ...fans[REAR], leave: true } } } });
  assert.deepEqual(left.loop.identify.start(REAR), { ok: false, why: 'not-driven' });
  await left.run(3);
  assert.equal(written(left.driver)[REAR], undefined, 'the fan left to the PC is never commanded');
  assert.equal(left.loop.identify.state(FRONT), 'ready');
});

test('switching Airflow off, handing the fans or one fan to the PC, or stopping the engine ends the spin', async (t) => {
  const pc = await driving(t);
  pc.loop.identify.start(FRONT);
  await pc.run(3);
  await pc.store.update((m) => ({ ...m, mode: 'pc' }));
  await pc.run(2);
  assert.equal(pc.loop.status().state, 'pc');
  assert.equal(pc.loop.status().identify, null, 'the PC has the fans: nothing spins on Xenon\'s word');
  assert.equal(pc.loop.identify.state(FRONT), 'not-driving');
  assert.notEqual(pc.driver.log.at(-1).call, 'apply');

  const off = await driving(t);
  off.loop.identify.start(FRONT);
  await off.run(3);
  await off.store.update((m) => ({ ...m, drive: 'off' }));
  off.loop.refresh();
  assert.equal(off.loop.status().identify, null, 'told at once');
  assert.equal(off.loop.identify.state(FRONT), 'not-driving');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(off.driver.log.at(-1).call, 'release');

  const left = await driving(t);
  left.loop.identify.start(FRONT);
  await left.run(3);
  await left.store.update((m) => ({ ...m, fans: { ...m.fans, [FRONT]: { ...m.fans[FRONT], leave: true } } }));
  await left.run(2);
  assert.equal(left.loop.status().identify, null);
  assert.equal(written(left.driver)[FRONT], undefined, 'the PC has it');

  const stopped = await driving(t);
  stopped.loop.identify.start(FRONT);
  await stopped.run(3);
  await stopped.stop();
  assert.equal(stopped.driver.log.at(-1).call, 'release', 'every fan back to the PC');
  assert.notEqual(stopped.loop.identify.state(FRONT), 'on');
});

test('the fan check ends a spin, and none starts while it runs', async (t) => {
  const r = await driving(t);
  r.loop.identify.start(FRONT);
  await r.run(3);
  assert.equal(r.loop.startCheck().ok, true);
  await r.run(4);
  assert.equal(r.loop.status().state, 'checking');
  assert.equal(r.loop.status().identify, null);
  assert.deepEqual(r.loop.identify.start(REAR), { ok: false, why: 'checking' });
  assert.equal(r.loop.identify.state(REAR), 'checking');
  r.loop.cancelCheck();
});

// The same board, warm enough that the two case fans are trimmed to turn alike, and the same
// seconds twice, once with a fan held at full for a minute. Read by its tachometer, that fan
// drags the trim to its end and the model with it: the brain then asks more of both case fans
// for minutes. Read where the brain asked it, only its own trim waits for the spin to end.
test('the brain never hears of the spin: it asks the same of every fan, during and after', async (t) => {
  const warm = async () => {
    const r = await driving(t, { seconds: 0 });
    Object.assign(r.driver.state.temps, { cpu: 70 });
    Object.assign(r.driver.state.power, { cpu: 90 });
    await r.run(240);
    return r;
  };
  const plain = await warm();
  const spun = await warm();
  const asked = { plain: [], spun: [] };
  const seconds = 200;
  await plain.run(seconds, (s) => asked.plain.push(planned(s)));
  await spun.run(seconds, (s, n) => {
    asked.spun.push(planned(s));
    if (n < 60 && n % 8 === 0) assert.equal(spun.loop.identify.start(FRONT).ok, true);
  });
  assert.ok(asked.plain.some((a) => a[FRONT] !== asked.plain[0][FRONT]), 'the plan moves in these seconds: there is something to disturb');
  for (let n = 0; n < seconds; n += 1) {
    const [with_, without] = [asked.spun[n], asked.plain[n]];
    for (const id of [REAR, SLOW, PUMP]) assert.ok(Math.abs(with_[id] - without[id]) <= 1, `${id} at ${n} s: ${with_[id]} with the spin, ${without[id]} without`);
    // Its own trim stands still while it spins, then catches up.
    assert.ok(Math.abs(with_[FRONT] - without[FRONT]) <= (n < 120 ? 2 : 1), `the fan itself at ${n} s: ${with_[FRONT]} with the spin, ${without[FRONT]} without`);
  }
});

test('pointed out again and again, a fan keeps its check: a spin is never a fan that changed', async (t) => {
  const r = await driving(t);
  const { fans } = await checkedFans(t);
  // Ten minutes of presses on the two kinds of fan, each as soon as the last spin is over.
  await r.run(600, (s, n) => {
    if (s.identify == null && n % 2 === 0) r.loop.identify.start(n % 4 === 0 ? SLOW : FRONT);
  });
  const m = r.store.peek();
  for (const id of [...FANS, PUMP]) assert.deepEqual(m.fans[id].calib, fans[id].calib, id);
  assert.deepEqual(m.check.problems, {});
  await r.stop();
  const learned = await createAirflowStore({ dataDir: r.dataDir }).readLearned();
  for (const [id, w] of Object.entries(learned.health.wear)) assert.ok(Math.abs(w.ratio - 1) < 0.1, `${id} reads as it was checked: ${w.ratio}`);
});

// The rules alone, on a status made by hand.
function unit({ fans, channels = [], state = 'driving', safety = 'brain', at = 1000 }) {
  let now = at;
  const identify = createIdentify({ clock: () => now });
  const status = { at, state, safety, fans };
  identify.settle(status, { at, channels, verdict: null });
  // The engine at rest publishing again now: the status is fresh, and a spin is over.
  const again = () => identify.settle({ ...status, at: now }, { at: now, channels, verdict: null });
  return { identify, status, channels, later: (ms) => { now += ms; return now; }, now: () => now, again };
}
// What the brain answers each tick: the duty of each fan and the share of its top speed it asks.
const brain = (duties, fractions = {}) => ({ duties, fractions });
const A = { id: 'lhm:chip0:0', kind: 'fan', xenon: true, rpm: 600 };
const chA = { id: A.id, maxRpm: 1500, settleMs: null };
const through = (id) => ({ mode: 'brain', channels: { [id]: { action: 'set', duty: 100, write: true } } });

test('rules: why a fan cannot be pointed out, in the order a person would fix it', () => {
  const pc = { ...A, id: 'lhm:chip0:1', xenon: false };
  const pump = { ...A, id: 'lhm:chip0:2', kind: 'pump' };
  const of = (over, id = A.id) => unit({ fans: [A, pc, pump], channels: [chA, { ...chA, id: pc.id }, { ...chA, id: pump.id }], ...over }).identify.state(id);
  assert.equal(of({}), 'ready');
  assert.equal(of({}, 'nope'), 'unknown-fan');
  assert.equal(of({}, pump.id), 'pump');
  assert.equal(of({ state: 'checking' }, pump.id), 'pump');
  assert.equal(of({ state: 'checking' }), 'checking');
  for (const state of ['off', 'watching', 'pc', 'unavailable']) assert.equal(of({ state }), 'not-driving', state);
  assert.equal(of({ safety: 'full' }), 'hot');
  assert.equal(of({ safety: 'full' }, pc.id), 'hot', 'every fan runs at full then, the PC\'s too');
  assert.equal(of({}, pc.id), 'not-driven');
  assert.equal(unit({ fans: [A], channels: [] }).identify.state(A.id), 'not-driven', 'no checked top speed');
  assert.equal(unit({ fans: [{ ...A, rpm: null }], channels: [chA] }).identify.state(A.id), 'ready', 'a driven fan whose speed is not read this second: still Xenon\'s');
  for (const code of ['pump', 'checking', 'not-driving', 'hot', 'not-driven', 'fast', 'unknown-fan']) assert.ok(WHYS.includes(code), code);
});

test('rules: a fan already near full speed would not stand out', () => {
  const at = (rpm) => unit({ fans: [{ ...A, rpm }], channels: [chA] }).identify;
  const edge = chA.maxRpm * (1 - ROOM);
  assert.equal(at(edge).state(A.id), 'ready');
  assert.equal(at(edge + 1).state(A.id), 'fast');
  assert.deepEqual(at(1400).start(A.id), { ok: false, why: 'fast' });
});

test('rules: a status that is old means the engine stopped ticking: refused, and a spin under way is over', () => {
  const u = unit({ fans: [A], channels: [chA] });
  u.later(STALE_MS);
  assert.equal(u.identify.state(A.id), 'ready');
  u.later(1);
  assert.deepEqual(u.identify.start(A.id), { ok: false, why: 'not-driving' });

  // A tick that hangs or fails publishes nothing: the fan is not called spinning, nor started again.
  const hung = unit({ fans: [A], channels: [chA] });
  hung.identify.start(A.id);
  hung.later(STALE_MS);
  assert.equal(hung.identify.state(A.id), 'on');
  hung.later(1);
  assert.equal(hung.identify.state(A.id), 'not-driving');
  assert.deepEqual(hung.identify.start(A.id), { ok: false, why: 'not-driving' });
  hung.again();
  assert.equal(hung.identify.state(A.id), 'ready', 'over for good: the engine back does not bring it back');
});

test('rules: a spin never lasts longer than its time, whatever the control says or the clock does', () => {
  const slow = (settleMs) => unit({ fans: [A], channels: [{ ...chA, settleMs }] }).identify.start(A.id).seconds;
  assert.deepEqual([slow(null), slow(40000), slow(60000), slow(600000)], [SPIN_MS / 1000, 20, SPIN_MAX_MS / 1000, SPIN_MAX_MS / 1000]);

  // The PC's clock set back, three seconds in, by an hour or by two seconds: the spin ends there,
  // it does not start its time again.
  const out = brain({ [A.id]: 30 });
  for (const back of [3600000, 2000]) {
    const u = unit({ fans: [A], channels: [chA] });
    u.identify.start(A.id);
    assert.equal(u.identify.targets(out, true, u.later(3000))[A.id], 100);
    assert.equal(u.identify.targets(out, true, u.later(-back))[A.id], 30, `back ${back} ms`);
    assert.equal(u.identify.targets(out, true, u.later(1000))[A.id], 30);
  }
});

test('rules: the spin goes into the plan only while driving, for its time, on a fan the brain plans', () => {
  const u = unit({ fans: [A], channels: [chA] });
  const duties = { [A.id]: 30, other: 40 };
  const out = brain(duties);
  assert.equal(u.identify.targets(out, true, u.now()), duties, 'nothing asked: the plan as it is');
  assert.deepEqual(u.identify.targets(null, true, u.now()), {}, 'no brain, no plan');
  u.identify.start(A.id);
  assert.deepEqual(u.identify.targets(out, true, u.now()), { [A.id]: 100, other: 40 });
  assert.deepEqual(duties, { [A.id]: 30, other: 40 }, 'the brain\'s own plan is not written over');
  assert.equal(u.identify.targets(out, true, u.later(SPIN_MS - 1))[A.id], 100);
  assert.equal(u.identify.targets(out, true, u.later(1)), duties, 'time is up');
  assert.equal(u.identify.state(A.id), 'not-driving', 'and no status came since: the engine is not ticking');
  u.again();
  assert.equal(u.identify.state(A.id), 'ready');

  u.identify.start(A.id);
  assert.equal(u.identify.targets(out, false, u.now()), duties, 'watching or handed back: never');
  assert.equal(u.identify.state(A.id), 'ready');
  u.identify.start(A.id);
  assert.deepEqual(u.identify.targets(brain({ other: 40 }), true, u.now()), { other: 40 }, 'a fan the brain no longer plans');
  assert.equal(u.identify.state(A.id), 'ready');
});

test('rules: a status ends the spin unless its tick put it through the safety layer', () => {
  const start = () => {
    const u = unit({ fans: [A], channels: [chA] });
    u.identify.start(A.id);
    return u;
  };
  const tick = (u, verdict, apply = true) => {
    const at = u.later(1000);
    if (apply) u.identify.targets(brain({ [A.id]: 30 }), true, at);
    return u.identify.settle({ ...u.status, at }, { at, channels: u.channels, verdict });
  };
  assert.equal(tick(start(), through(A.id)), A.id);
  assert.equal(tick(start(), { mode: 'full', channels: { [A.id]: { action: 'set', duty: 100, write: true } } }), null, 'too hot');
  assert.equal(tick(start(), { mode: 'brain', channels: { [A.id]: { action: 'firmware', why: 'stall' } } }), null, 'handed back');
  assert.equal(tick(start(), { mode: 'brain', channels: {} }), null, 'not judged at all');
  assert.equal(tick(start(), through(A.id), false), null, 'a tick that never put it in the plan (the fan check)');
  assert.equal(tick(start(), null), null, 'not a tick: Airflow at rest, or only looked at');
  // A tick that began before the press publishes after it: the spin waits for the next one.
  const u = start();
  const early = u.now() - 1;
  assert.equal(u.identify.settle({ ...u.status, at: early }, { at: early, channels: u.channels, verdict: through(A.id) }), A.id);
  assert.equal(tick(u, through(A.id)), A.id);
  // Only that one: a second status from before the press (a clock set back) ends it.
  const twice = start();
  const first = { ...twice.status, at: early };
  assert.equal(twice.identify.settle(first, { at: early, channels: twice.channels, verdict: through(A.id) }), A.id);
  assert.equal(twice.identify.settle(first, { at: early, channels: twice.channels, verdict: through(A.id) }), null);
});

test('rules: the brain reads the fan at the speed it asked of it, until the fan is back there or too long has passed', () => {
  const u = unit({ fans: [A], channels: [chA] });
  const rpm = (v) => ({ [A.id]: v, other: 900 });
  // The brain asks this share of the fan's top speed (1500 rpm) from now on.
  const asks = (share) => u.identify.targets(brain({ [A.id]: 30 }, { [A.id]: share }), true, u.now());
  const live = rpm(1480);
  asks(0.4);
  assert.equal(u.identify.unseen(live, u.now()), live, 'no spin: the readings as they are');
  u.identify.start(A.id);
  assert.deepEqual(u.identify.unseen(rpm(1480), u.now()), rpm(600));
  asks(0.5);
  assert.deepEqual(u.identify.unseen(rpm(1480), u.later(1000)), rpm(750), 'it follows what the brain asks meanwhile');
  assert.deepEqual(u.identify.unseen(rpm(null), u.later(1000)), rpm(null), 'a reading gone missing is passed on as missing, never made up');
  assert.deepEqual(u.identify.unseen(rpm(1480), u.later(1000)), rpm(750), 'and held again when it is read again');
  u.identify.stop();
  assert.deepEqual(u.identify.unseen(rpm(1200), u.later(2000)), rpm(750), 'still coming down');
  assert.deepEqual(u.identify.unseen(rpm(826), u.later(1000)), rpm(750), 'not back yet');
  assert.deepEqual(u.identify.unseen(rpm(825), u.later(1000)), rpm(825), 'back: the real reading again');
  assert.deepEqual(u.identify.unseen(rpm(1480), u.later(1000)), rpm(1480), 'and from then on');

  // The brain wants it faster by the time it comes down: back as soon as the two meet.
  u.again();
  u.identify.start(A.id);
  u.identify.stop();
  assert.deepEqual(u.identify.unseen(rpm(1300), u.later(1000)), rpm(750));
  asks(0.9);
  assert.deepEqual(u.identify.unseen(rpm(1300), u.later(1000)), rpm(1300));

  // A fan that never comes down to what is asked is read as it is after a while.
  asks(0.4);
  u.again();
  u.identify.start(A.id);
  u.identify.stop();
  assert.deepEqual(u.identify.unseen(rpm(900), u.later(BACK_MS - 1)), rpm(600));
  assert.deepEqual(u.identify.unseen(rpm(900), u.later(1)), rpm(900));
});

test('rules: on its way back a fan is judged where the brain asks it, and another fan\'s press starts its way back', () => {
  const B = { ...A, id: 'lhm:chip0:1' };
  const u = unit({ fans: [A, B], channels: [chA, { ...chA, id: B.id }] });
  const rpm = (a, b) => ({ [A.id]: a, [B.id]: b });
  u.identify.targets(brain({ [A.id]: 30, [B.id]: 30 }, { [A.id]: 0.4, [B.id]: 0.4 }), true, u.now());
  u.identify.start(A.id);
  // The status now shows it near its top speed: without the spin it would read as too fast to stand out.
  u.identify.settle({ ...u.status, fans: [{ ...A, rpm: 1450 }, B] }, { at: u.now(), channels: u.channels, verdict: null });
  assert.equal(u.identify.state(A.id), 'ready', 'pressed again while it comes down: offered');
  assert.equal(u.identify.start(A.id).ok, true);
  assert.equal(u.identify.start(B.id).ok, true);
  assert.deepEqual([u.identify.state(A.id), u.identify.state(B.id)], ['ready', 'on']);
  assert.deepEqual(u.identify.unseen(rpm(1450, 1450), u.later(1000)), rpm(600, 600), 'both read where the brain asked');
  assert.deepEqual(u.identify.unseen(rpm(1450, 1450), u.later(BACK_MS - 1000)), rpm(1450, 600), 'the first one\'s way back began when the second was pressed');
});
