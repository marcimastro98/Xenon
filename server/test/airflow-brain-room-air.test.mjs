// A radiator that breathes room air (options.roomAir): its own chamber (a tester's AIR 5400 LX-R, 4 Dec 2026), or a
// front or side intake. The board reads the main chamber, warmer than the room: kept as the radiator's air, Middle
// held the coolant at 39-43 with the radiator fans still. With the option the CPU on it is modelled and planned on
// the room (limits.js ROOM_AIR), and the case's other fans and the graphics card keep the case air.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createBrain } = require('../airflow/brain.js');
const { airFor, constraints, aimOf } = require('../airflow/brain-needs.js');
const { createRoomAir } = require('../airflow/brain-room.js');
const L = require('../airflow/limits.js');
const Model = require('../js/airflow/airflow-model.js');

const fan = (id, place, maxRpm, minFrac, extra = {}) => ({ id, kind: 'fan', place, maxRpm, minFrac, hasTach: true, controllable: true, curve: [[minFrac * 100, minFrac * maxRpm], [100, maxRpm]], ...extra });
const CHANNELS = [
  { id: 'pump', kind: 'pump', place: null, maxRpm: 2780, minFrac: 0.68, hasTach: true, controllable: true, curve: [[50, 1880], [100, 2780]] },
  fan('rad1', 'radiator', 2120, 0.14), fan('rad2', 'radiator', 2120, 0.14), fan('rad3', 'radiator', 2120, 0.14),
  fan('case1', 'case', 2090, 0.25, { zeroOk: true }),
  fan('gpu1', 'gpu', 3980, 0.3, { zeroOk: true, zeroByDefault: true }),
];
const RADS = ['rad1', 'rad2', 'rad3'];
const ROOM = 26;
const BOARD = 34;
const COLD = { room: 20, board: 23 };
const R = 0.33;
const loads = {
  idle: (rng, st) => { if (st.burst <= 0 && rng() < 0.02) st.burst = 2 + Math.floor(rng() * 4); return st.burst-- > 0 ? 80 + rng() * 30 : 48 + rng() * 8; },
  game: (rng) => 95 + rng() * 25,
};

// The radiator breathes ROOM, the board reads BOARD. The liquid settles at ROOM + P / (G0 + G x sum r^0.8) over the
// radiator fans, the die R x P over it. The first quarter hour is left out: the model is still learning.
function chamber(load, roomAir, seconds = 2400, { room = ROOM, board = BOARD, slider = 50 } = {}) {
  let a = 7;
  const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const brain = createBrain({ channels: CHANNELS, cpuName: 'AMD Ryzen 7 9800X3D 8-Core Processor' });
  const frac = { pump: 0.7, rad1: 0.4, rad2: 0.4, rad3: 0.4, case1: 0.4, gpu1: 0 };
  let liquid = room + 8;
  const st = { burst: 0 };
  const rows = [];
  for (let t = 1; t <= seconds; t += 1) {
    const P = loads[load](rng, st);
    liquid += (room + P / (2 + 3.2 * RADS.reduce((s, id) => s + frac[id] ** 0.8, 0)) - liquid) / 300;
    const at = t * 1000;
    const out = brain.tick({
      at, power: { cpu: P, gpu: 25 + rng() * 10 }, duty: {},
      temps: { cpu: { value: Math.round((liquid + R * P) * 8) / 8, at }, gpu: { value: 40, at }, liquid: { value: Math.round(liquid * 10) / 10, at }, board: { value: board, at } },
      rpm: Object.fromEntries(CHANNELS.map((c) => [c.id, Math.round(frac[c.id] * c.maxRpm)])),
    }, { mode: 'auto', slider, hour: 18, options: { roomAir } });
    for (const c of CHANNELS) if (Number.isFinite(out.fractions[c.id])) frac[c.id] = out.fractions[c.id];
    if (t > 900) rows.push({ liquid, die: liquid + R * P, pump: out.fractions.pump, ambient: out.ambient });
  }
  const mean = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const max = (k) => Math.max(...rows.map((r) => r[k]));
  return { liquid: mean('liquid'), dieMax: max('die'), pumpMax: max('pump'), ambient: rows.at(-1).ambient };
}

// A PC learned for four hours of idle and games with the switch off (the card's power steps too, so both models are
// calibrated), the radiator breathing a 32 C room under a 34 C board at slider 10, then a game in which the switch is
// on or still off: the coolant's highest in its first ten minutes.
function learnedThenGame(roomAir) {
  let a = 13;
  const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const brain = createBrain({ channels: CHANNELS, cpuName: 'AMD Ryzen 7 9800X3D 8-Core Processor' });
  const frac = { pump: 0.7, rad1: 0.4, rad2: 0.4, rad3: 0.4, case1: 0.4, gpu1: 0 };
  const schedule = [];
  for (let i = 0, t = 0; i < 4; i += 1) schedule.push([(t += 2400), 'idle', false], [(t += 1800), 'game', false]);
  schedule.push([17400, 'idle', false], [18000, 'game', roomAir]);
  let liquid = 40;
  let highest = -Infinity;
  const st = { burst: 0 };
  for (let t = 1; t <= 18000; t += 1) {
    const [, load, on] = schedule.find(([until]) => t <= until);
    const P = loads[load](rng, st);
    const card = load === 'idle' ? (rng() < 0.03 ? 90 + rng() * 20 : 25 + rng() * 10) : 180 + rng() * 40;
    liquid += (32 + P / (2 + 3.2 * RADS.reduce((s, id) => s + frac[id] ** 0.8, 0)) - liquid) / 300;
    const at = t * 1000;
    const out = brain.tick({
      at, power: { cpu: P, gpu: card }, duty: {},
      temps: { cpu: { value: Math.round((liquid + R * P) * 8) / 8, at }, gpu: { value: Math.round(38 + 0.12 * card), at }, liquid: { value: Math.round(liquid * 10) / 10, at }, board: { value: 34, at } },
      rpm: Object.fromEntries(CHANNELS.map((c) => [c.id, Math.round(frac[c.id] * c.maxRpm)])),
    }, { mode: 'auto', slider: 10, hour: 18, options: { roomAir: on } });
    for (const c of CHANNELS) if (Number.isFinite(out.fractions[c.id])) frac[c.id] = out.fractions[c.id];
    if (t > 17400) highest = Math.max(highest, liquid);
  }
  return highest;
}

test('limits: the room a radiator is taken to breathe sits under every liquid target by the slider\'s own rise', () => {
  for (const bias of [0, 0.25, 0.5, 0.75, 1]) {
    assert.ok(Math.abs(L.targetFor('liquid', bias) - (L.ROOM_AIR + L.liquidRiseFor(bias))) < 0.051, `bias ${bias}`);
  }
});

test('needs: a heat source sheds its heat to its own air when it has one, else to the case air', () => {
  assert.equal(airFor('cpu', { ambient: 34 }), 34);
  assert.equal(airFor('cpu', { ambient: 34, airOf: { cpu: 27 } }), 27);
  assert.equal(airFor('gpu', { ambient: 34, airOf: { cpu: 27 } }), 34);
});

test('needs: the CPU on a radiator that breathes room air is planned and aimed as if the case air were the room', () => {
  // The same PC two ways: the board at 34 with the radiator on room air at 27, and a case whose air is 27. Each
  // read of the air (comfort, ceilings, the all-core aim) must take the radiator's: in a whole-brain run the
  // correction makes up for one left on the case air, at a cost no single number there shows.
  const model = { coefficients: () => ({ theta1: 0.05, R: 0.4 }) };
  const cpu = { Peff: 150, Pdev: 10, hasPower: true };
  const targets = { cpu: 85, liquid: L.targetFor('liquid', 0.5) };
  const ceilings = { cpu: 95, liquid: L.COMPONENTS.liquid.full - L.COMPONENTS.liquid.margin };
  const chamber = { cpu, ambient: 34, airOf: { cpu: 27, liquid: 27 }, liquidTarget: true };
  const room = { cpu, ambient: 27, liquidTarget: true };
  const plan = (readings) => constraints({ models: { cpu: model }, readings, targets, ceilings, bias: 0.5 })[0];
  const { model: _m, ...asChamber } = plan(chamber);
  const { model: _r, ...asRoom } = plan(room);
  assert.deepEqual(asChamber, asRoom);
  assert.ok(aimOf('cpu', targets.cpu, room, model) > targets.cpu, 'the aim must sit over the target, or this proves nothing');
  assert.equal(aimOf('cpu', targets.cpu, chamber, model), aimOf('cpu', targets.cpu, room, model));
});

test('brain: a radiator in its own chamber holds its coolant at the slider\'s target at idle and in a game', () => {
  const idleOff = chamber('idle', false);
  const idleOn = chamber('idle', true);
  const gameOff = chamber('game', false);
  const gameOn = chamber('game', true);
  const target = L.targetFor('liquid', 0.5);
  // Today: the coolant rides the main chamber's air plus the slider's rise.
  assert.ok(idleOff.liquid > target + 3 && gameOff.liquid > target + 5, `off: idle ${idleOff.liquid}, game ${gameOff.liquid}`);
  for (const [name, r] of [['idle', idleOn], ['game', gameOn]]) {
    assert.ok(r.liquid < target + 1, `${name}: the coolant at ${r.liquid.toFixed(1)}, its target ${target}`);
    // The pump waits for the fans under the ceiling's ramp (brain.js pumpFraction).
    assert.ok(r.pumpMax < 0.61, `${name}: the pump at ${r.pumpMax}`);
    // The case air is still what the board reads: only the CPU's cooler breathes the room.
    assert.equal(Math.round(r.ambient), BOARD);
  }
  assert.ok(gameOn.dieMax < gameOff.dieMax - 4, `the die in a game: ${gameOn.dieMax.toFixed(1)} on, ${gameOff.dieMax.toFixed(1)} off`);
});

test('brain: in a room colder than ROOM_AIR the case air is the cooler bound, and the option changes nothing', () => {
  for (const load of ['idle', 'game']) {
    assert.deepEqual(chamber(load, true, 1500, COLD), chamber(load, false, 1500, COLD), load);
  }
  // A board that flips between two whole degrees: the model read under its smoothed air, a cold room's idle liquid
  // ran 1.5 K warmer with the option on (verifier, 5 Dec 2026). In a cold room the model sees the case air now.
  const room = createRoomAir();
  assert.deepEqual(room.air(true, 23.5, 1000), { cpu: 23.5, liquid: 23.5 });
  assert.equal(room.modelAir(24), 24);
  assert.equal(room.modelAir(23), 23);
});

test('brain: in a room warmer than ROOM_AIR the option never runs the CPU or its coolant warmer than without it', () => {
  // The slider's target there sits under what the radiator can reach: on ROOM_AIR alone it was called out of reach
  // from the first second, the correction was held and the liquid ran up to 2.5 K warmer (verifier, 5 Dec 2026).
  for (const [slider, room, board] of [[25, 30, 30], [10, 32, 34]]) {
    const off = chamber('game', false, 2400, { room, board, slider });
    const on = chamber('game', true, 2400, { room, board, slider });
    const at = `slider ${slider}, room ${room}, board ${board}`;
    assert.ok(on.liquid <= off.liquid + 0.2, `${at}: coolant ${on.liquid.toFixed(1)} on, ${off.liquid.toFixed(1)} off`);
    assert.ok(on.dieMax <= off.dieMax + 0.3, `${at}: die ${on.dieMax.toFixed(1)} on, ${off.dieMax.toFixed(1)} off`);
  }
});

test('brain: turned on in the middle of a game in a hot room, the switch never lets the coolant overshoot', () => {
  // Taken to the room at once, a model fitted on the case air read 7 K of headroom and halved the radiator: the liquid
  // ran 3.4 K over the switch left off (verifier, 5 Dec 2026). The CPU's air comes down to the room by ROOM_EASE.
  const off = learnedThenGame(false);
  const on = learnedThenGame(true);
  assert.ok(on <= off + 0.5, `coolant max ${on.toFixed(1)} turned on, ${off.toFixed(1)} left off`);
});

test('model: the radiator breathes the case air unless the person says room air', () => {
  assert.equal(Model.normalize({}).options.roomAir, false);
  assert.equal(Model.normalize({ options: { roomAir: true } }).options.roomAir, true);
  assert.equal(Model.normalize({ options: { roomAir: 'yes' } }).options.roomAir, false);
});
