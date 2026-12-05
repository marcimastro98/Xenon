// The pump comes last (server/airflow/brain.js pumpFraction, 4 Dec 2026). A beta tester's TITAN
// climbed from 60 to 75 % on an idle PC with the liquid at 42 C while his radiator fans held
// still: the pump climbed from the warmth the slider lets the liquid keep over the air, which is
// where the planner holds it on purpose. It is the part people hear, and its flow adds a degree
// or two: it now holds its low until the liquid is PUMP.span under its ceiling, and never runs
// ahead of the fans that cool the liquid, since a warm case or the quiet end of the slider
// keeps that warmth inside the span itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const L = require('../airflow/limits.js');
const { createBrain } = require('../airflow/brain.js');

const CPU = 'AMD Ryzen 7 9800X3D 8-Core Processor';
const LOW = 0.6;
const TOP = L.COMPONENTS.liquid.full - L.COMPONENTS.liquid.margin;
// Where the pump starts to climb: brain.js PUMP.span under the ceiling.
const CLIMB = TOP - 4;
const fan = (id, place, maxRpm, minFrac, extra = {}) => ({ id, kind: 'fan', place, maxRpm, minFrac, hasTach: true, controllable: true, curve: [[minFrac * 100, minFrac * maxRpm], [100, maxRpm]], ...extra });
const CHANNELS = [
  { id: 'pump', kind: 'pump', place: null, maxRpm: 2780, minFrac: 0.68, hasTach: true, controllable: true, curve: [[50, 1880], [100, 2780]] },
  fan('rad1', 'radiator', 2120, 0.14), fan('rad2', 'radiator', 2120, 0.14), fan('rad3', 'radiator', 2120, 0.14),
  fan('case1', 'case', 2090, 0.25, { zeroOk: true }),
  fan('gpu1', 'gpu', 3980, 0.3, { zeroOk: true, zeroByDefault: true }),
];
const RADS = ['rad1', 'rad2', 'rad3'];
// The same PC with the AIO's fans on a header named for the CPU: placed on the CPU cooler.
const ON_CPU_HEADER = CHANNELS.map((c) => (RADS.includes(c.id) ? { ...c, place: 'cpu' } : c));
// The pump and a case fan, no fan on the liquid Xenon moves: nothing to wait for.
const ALONE = [CHANNELS[0], CHANNELS[4]];

// A radiator in its own chamber: it breathes `radAir`, the board reads the warmer main chamber.
// The liquid settles at radAir + P / (G0 + G x sum r^0.8) over five minutes, the die R x P over it.
function chamber({ seconds, seed, radAir, board, G0, G, load, slider = 50, mode = 'auto', channels = CHANNELS }) {
  let a = seed;
  const rng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const brain = createBrain({ channels, cpuName: CPU });
  const frac = { pump: 0.7, rad1: 0.4, rad2: 0.4, rad3: 0.4, case1: 0.4, gpu1: 0 };
  let liquid = radAir + 8;
  const st = { burst: 0 };
  const outs = [];
  for (let t = 1; t <= seconds; t += 1) {
    const P = load(rng, st);
    liquid += (radAir + P / (G0 + G * RADS.reduce((s, id) => s + frac[id] ** 0.8, 0)) - liquid) / 300;
    const at = t * 1000;
    const out = brain.tick({
      at, power: { cpu: P, gpu: 25 + rng() * 10 }, duty: {},
      temps: { cpu: { value: Math.round((liquid + 0.33 * P) * 8) / 8, at }, gpu: { value: 40, at }, liquid: { value: Math.round(liquid * 10) / 10, at }, board: { value: board, at } },
      rpm: Object.fromEntries(CHANNELS.map((c) => [c.id, Math.round(frac[c.id] * c.maxRpm)])),
    }, { mode, slider, hour: 18 });
    for (const c of CHANNELS) if (Number.isFinite(out.fractions[c.id])) frac[c.id] = out.fractions[c.id];
    outs.push({ liquid: Math.round(liquid * 10) / 10, pump: out.fractions.pump, rad: Math.max(...RADS.map((id) => out.fractions[id])) });
  }
  return outs;
}
// An idle Ryzen: 48-56 W with now and then a few seconds at 80-110 W.
const idle = (rng, st) => {
  if (st.burst <= 0 && rng() < 0.02) st.burst = 2 + Math.floor(rng() * 4);
  return st.burst-- > 0 ? 80 + rng() * 30 : 48 + rng() * 8;
};

test('brain: the pump holds its low while the liquid sits over the warmth the slider allows, short of its ceiling', () => {
  // Middle with the board at 31: the planner holds the liquid near 40 and buys no more air for
  // the degree or two over it. The old pump climbed from 40 to 73 % there.
  for (const seed of [3, 7, 19]) {
    const outs = chamber({ seconds: 3600, seed, radAir: 28, board: 31, G0: 2, G: 1.6, load: idle }).slice(600);
    assert.ok(outs.filter((o) => o.liquid > 40.5 && o.liquid < TOP - L.COMPONENTS.liquid.margin).length > 1200, `seed ${seed}: the liquid never sat over the slider's warmth, or this proves nothing`);
    const climbed = outs.filter((o) => o.liquid <= TOP - 4 && o.pump > LOW + 1e-9);
    assert.equal(climbed.length, 0, `seed ${seed}: the pump at ${climbed[0]?.pump.toFixed(2)} with the liquid at ${climbed[0]?.liquid}`);
  }
});

test('brain: in a warm case or at the quiet end the pump never runs ahead of the fans that cool the liquid', () => {
  // The planner's comfort for the liquid, air plus the warmth the slider allows, is over
  // PUMP.span under the ceiling here: the liquid alone cannot tell this from heat to shed.
  const cases = {
    'board 33, Middle': { radAir: 30, board: 33, G0: 2, G: 1.6 },
    'board 34, Middle, a bigger radiator': { radAir: 31, board: 34, G0: 2.5, G: 3 },
    'board 31, slider 30': { radAir: 28, board: 31, G0: 2, G: 1.6, slider: 30 },
    'board 31, Quiet': { radAir: 28, board: 31, G0: 2, G: 1.6, mode: 'quiet' },
    'board 33, Middle, the fans on a CPU header': { radAir: 30, board: 33, G0: 2, G: 1.6, channels: ON_CPU_HEADER },
    'board 31, Quiet, the fans on a CPU header': { radAir: 28, board: 31, G0: 2, G: 1.6, mode: 'quiet', channels: ON_CPU_HEADER },
  };
  for (const [name, c] of Object.entries(cases)) {
    for (const seed of [3, 7]) {
      const outs = chamber({ seconds: 3600, seed, load: idle, ...c }).slice(600);
      assert.ok(outs.filter((o) => o.liquid > TOP - 4 && o.liquid < TOP).length > 1200, `${name} #${seed}: the liquid never sat in the pump's span, or this proves nothing`);
      const ahead = outs.filter((o) => o.liquid < TOP && o.pump > Math.max(LOW, o.rad) + 1e-9);
      assert.equal(ahead.length, 0, `${name} #${seed}: the pump at ${ahead[0]?.pump.toFixed(2)} with the radiator fans at ${ahead[0]?.rad.toFixed(2)}`);
    }
  }
});

test('brain: a pump with no fan on its liquid to wait for climbs only in the last degrees under the liquid\'s ceiling, to full at it', () => {
  const brain = createBrain({ channels: ALONE, cpuName: CPU });
  const rpm = { pump: 1900, case1: 1000 };
  let at = 0;
  const pumpAt = (liquid) => {
    let out;
    for (let i = 0; i < 3; i += 1) {
      at += 1000;
      out = brain.tick({ at, power: { cpu: 60, gpu: 30 }, duty: {}, rpm, temps: { cpu: { value: liquid + 20, at }, gpu: { value: 40, at }, liquid: { value: liquid, at }, board: { value: 30, at } } }, { mode: 'auto', slider: 50, hour: 18 });
    }
    return out.fractions.pump;
  };
  for (const [liquid, pump] of [[36, LOW], [TOP - 4, LOW], [TOP - 2, (LOW + 1) / 2], [TOP, 1], [TOP + 2, 1]]) {
    assert.ok(Math.abs(pumpAt(liquid) - pump) < 1e-9, `liquid ${liquid}: pump ${pumpAt(liquid)}, not ${pump}`);
  }
});

test('brain: past the liquid\'s ceiling the pump climbs from its low whatever the radiator fans do, to full at its limit', () => {
  // In its first seconds Xenon holds the speeds the fans turn at (brain.js WARMUP_MS): the
  // radiator fans stay at their floor whatever the liquid reads.
  const pumpAt = (liquid) => {
    const brain = createBrain({ channels: CHANNELS, cpuName: CPU });
    const rpm = { pump: 1900, rad1: 300, rad2: 300, rad3: 300, case1: 600, gpu1: 0 };
    let out;
    for (let at = 1000; at <= 3000; at += 1000) {
      out = brain.tick({ at, power: { cpu: 20, gpu: 20 }, duty: {}, rpm, temps: { cpu: { value: liquid + 4, at }, gpu: { value: 40, at }, liquid: { value: liquid, at }, board: { value: 30, at } } }, { mode: 'auto', slider: 50, hour: 18 });
      assert.ok(Math.max(...RADS.map((id) => out.fractions[id])) < 0.2, `liquid ${liquid}: the radiator fans left their floor, or this proves nothing`);
    }
    return out.fractions.pump;
  };
  const full = L.COMPONENTS.liquid.full;
  for (const [liquid, pump] of [[TOP - 2, LOW], [TOP, LOW], [TOP + 2, (LOW + 1) / 2], [full - 1, LOW + (1 - LOW) * 0.75], [full, 1], [full + 2, 1]]) {
    assert.ok(Math.abs(pumpAt(liquid) - pump) < 1e-9, `liquid ${liquid}: pump ${pumpAt(liquid)}, not ${pump}`);
  }
});

test('brain: the pump waits for an AIO\'s fans on a CPU header too, never for a case fan', () => {
  // In its first seconds Xenon holds the speeds the fans turn at: the AIO's fans, on a header
  // named for the CPU, at about 70 %, a case fan faster still.
  const channels = [CHANNELS[0], fan('cpu1', 'cpu', 2000, 0.2), CHANNELS[4]];
  const brain = createBrain({ channels, cpuName: CPU });
  const rpm = { pump: 1900, cpu1: 1400, case1: 1900 };
  let out;
  for (let at = 1000; at <= 3000; at += 1000) {
    out = brain.tick({ at, power: { cpu: 20, gpu: 20 }, duty: {}, rpm, temps: { cpu: { value: 48, at }, gpu: { value: 40, at }, liquid: { value: TOP - 1, at }, board: { value: 30, at } } }, { mode: 'auto', slider: 50, hour: 18 });
  }
  const f = out.fractions;
  assert.ok(f.cpu1 > 0.65 && f.cpu1 < 0.85 && f.case1 > f.cpu1, `fans ${JSON.stringify(f)}, or this proves nothing`);
  assert.ok(Math.abs(f.pump - f.cpu1) < 1e-9, `pump ${f.pump}, the AIO's fans ${f.cpu1}`);
});

test('brain: radiator fans the safety layer found jammed hold the pump back no more', () => {
  // Handed back to the board, they move no air Xenon can count on: the pump keeps its ramp.
  const brain = createBrain({ channels: CHANNELS, cpuName: CPU });
  const rpm = { pump: 1900, rad1: 300, rad2: 300, rad3: 300, case1: 600, gpu1: 0 };
  let out;
  for (let at = 1000; at <= 3000; at += 1000) {
    out = brain.tick({ at, power: { cpu: 20, gpu: 20 }, duty: {}, rpm, temps: { cpu: { value: 48, at }, gpu: { value: 40, at }, liquid: { value: TOP - 2, at }, board: { value: 30, at } } }, { mode: 'auto', slider: 50, hour: 18, stalled: RADS });
  }
  assert.ok(Math.abs(out.fractions.pump - (LOW + 1) / 2) < 1e-9, `pump ${out.fractions.pump}`);
});

test('brain: a pump with no liquid to read, real or worked out from the die, runs at full', () => {
  const brain = createBrain({ channels: CHANNELS, cpuName: CPU });
  const rpm = { pump: 1900, rad1: 1500, rad2: 1500, rad3: 1500, case1: 1000, gpu1: 0 };
  for (let at = 1000; at <= 5000; at += 1000) {
    const out = brain.tick({ at, power: { cpu: 60, gpu: 30 }, duty: {}, rpm, temps: { gpu: { value: 40, at }, board: { value: 30, at } } }, { mode: 'auto', slider: 50, hour: 18 });
    assert.equal(out.fractions.pump, 1, `at ${at}`);
  }
});

// While it learns, the brain lets the fans slow down but never speed up on a PC under its targets (brain.js
// `learning`). On the owner's PC the liquid climbed 41.4 -> 42.7 at 55 W with the radiator held at 20 %: the hold read
// the dies only. A liquid at the pump's climb is no guess: from there the fans that cool it may climb.
test('brain: the learning hold lets the radiator climb once the liquid reaches where the pump would', () => {
  const brain = createBrain({ channels: CHANNELS, cpuName: CPU });
  const found = { pump: 0.6, rad1: 0.2, rad2: 0.2, rad3: 0.2, case1: 0.3, gpu1: 0 };
  const frac = { ...found };
  const rows = [];
  for (let t = 1; t <= 900; t += 1) {
    const liquid = Math.round(Math.min(44, 40 + (4 * t) / 600) * 10) / 10;
    const at = t * 1000;
    const out = brain.tick({
      at, power: { cpu: 55, gpu: 30 }, duty: {},
      temps: { cpu: { value: liquid + 14, at }, gpu: { value: 40, at }, liquid: { value: liquid, at }, board: { value: 30, at } },
      rpm: Object.fromEntries(CHANNELS.map((c) => [c.id, Math.round(frac[c.id] * c.maxRpm)])),
    }, { mode: 'auto', slider: 50, hour: 18, driving: true });
    for (const c of CHANNELS) if (Number.isFinite(out.fractions[c.id])) frac[c.id] = out.fractions[c.id];
    rows.push({ liquid, rad: Math.max(...RADS.map((id) => out.fractions[id])), calibrated: brain.models.cpu.state().calibrated });
  }
  assert.ok(rows.every((r) => !r.calibrated), 'the brain must still be learning, or this proves nothing');
  const under = rows.filter((r) => r.liquid < CLIMB - 0.1);
  assert.ok(Math.max(...under.map((r) => r.rad)) <= found.rad1 + 1e-9, 'under the pump\'s climb the hold stands');
  const past = rows.filter((r) => r.liquid >= CLIMB + 0.5);
  assert.ok(Math.max(...past.map((r) => r.rad)) > found.rad1 + 0.05, `held at ${Math.max(...past.map((r) => r.rad))} with the liquid at 44`);
});
