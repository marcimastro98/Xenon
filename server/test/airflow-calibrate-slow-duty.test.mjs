// A header whose chip eases toward a new duty over many seconds. LibreHardwareMonitor
// 0.9.6 drives the system fan headers of MSI's NCT6687D-R boards (X870, Z890) that way:
// a duty set there ramps at about 2 % a second, then falls back to the BIOS speed
// (LHM pull 2294, not in a release). The check still took the duty as applied at once:
// a fan slowing for half a minute was paired with the next header lowered, so on a
// tester's X870E board (Dec 2026) two fans read as having no speed, one as not starting,
// and an empty header was measured with another header's fan, a different set each run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createBench } from '../../tools/airflow-sim/bench.mjs';

const require = createRequire(import.meta.url);
const { createFanCheck } = require('../airflow/calibrate.js');
const { createSafety } = require('../airflow/safety.js');

const C = (n) => `lhm:lpc-nct6687dr-0:control-${n}`;
const F = (n) => `lhm:lpc-nct6687dr-0:fan-${n}`;
const fan = (n, extra) => ({ tach: F(n), maxRpm: 1600, floorRpm: 300, knee: 20, stopDuty: null, startDuty: 0, ...extra });

// The tester's board as LHM names it: CPU fan, pump, chipset and EZ-Connect headers
// (empty), System Fan #1..#6 at 10..15 with fans on #1..#4. `ramp`: the system headers'
// pace, % a second.
function board(ramp) {
  const sys = (n, fans) => ({ id: C(n), tach: F(n), dutyRampS: ramp, fans });
  return {
    controls: [
      { id: C(0), tach: F(0), fans: [fan(0, { maxRpm: 1776 })] },
      { id: C(1), tach: F(1), kind: 'pump', fans: [fan(1, { maxRpm: 2848, floorRpm: 1500, knee: 0 })] },
      { id: C(2), tach: F(2), fans: [] },
      { id: C(3), tach: F(3), fans: [] },
      sys(10, [fan(10, { maxRpm: 2700 })]), sys(11, [fan(11)]), sys(12, [fan(12)]), sys(13, [fan(13)]),
      sys(14, []), sys(15, []),
    ],
    bios: [],
    biosDuty: () => 60,
  };
}

function runCheck(bench, { withOut = true } = {}) {
  const check = createFanCheck({ channels: bench.channels(), clock: bench.now });
  const safety = createSafety({ clock: bench.now });
  const alerts = [];
  let view = check.view();
  while (!view.done && bench.now() < 15 * 60000) {
    const read = bench.read();
    const reading = withOut ? read : { at: read.at, tachs: read.tachs, duty: read.duty };
    view = check.step(reading);
    const v = safety.check({
      temps: { cpu: { value: 45, at: bench.now() } }, channels: check.safetyChannels(reading),
      plan: { at: bench.now(), targets: view.targets, allowZero: true },
    });
    alerts.push(...v.alerts);
    bench.apply(Object.fromEntries(Object.entries(v.channels).filter(([, x]) => x.action === 'set').map(([id, x]) => [id, x.duty])));
    bench.advance(1000);
  }
  return { view, alerts };
}

const tachsOf = (result) => Object.fromEntries(Object.entries(result.calibs).filter(([, c]) => c.hasTach).map(([id, c]) => [id, c.tachs]));

test('headers whose chip eases the duty for many seconds are left to the PC, and no fan is given to another header', () => {
  for (const [ramp, seed] of [[1, 1], [1, 2], [2, 1], [2, 2], [0.5, 3]]) {
    const { view, alerts } = runCheck(createBench(board(ramp), { seed }));
    assert.equal(view.why, null);
    assert.deepEqual(alerts, []);
    assert.deepEqual(tachsOf(view.result), { [C(0)]: [F(0)], [C(1)]: [F(1)] }, `${ramp} % a second, seed ${seed}`);
    for (const n of [10, 11, 12, 13]) {
      assert.equal(view.result.problems[C(n)], 'slow-duty', `System Fan at ${n}, ${ramp} % a second, seed ${seed}`);
      assert.equal(view.result.calibs[C(n)], undefined, 'nothing kept for it');
    }
    // An easing header that moved nothing and reads no fan is empty, as it says, not too slow.
    for (const n of [2, 3, 14, 15]) assert.equal(view.result.calibs[C(n)].hasTach, false, `the empty header at ${n} stays empty`);
  }
});

test('an empty easing header whose guessed reading is another header\'s fan stays empty', () => {
  const spec = board(2);
  spec.controls.find((c) => c.id === C(15)).tach = F(0);
  const { view } = runCheck(createBench(spec));
  assert.equal(view.result.problems[C(15)], undefined);
  assert.equal(view.result.calibs[C(15)].hasTach, false);
});

test('a chip that eases the duty quickly is waited for, then paired as usual', () => {
  const { view } = runCheck(createBench(board(8)));
  assert.equal(view.why, null);
  assert.deepEqual(view.result.problems, {});
  assert.deepEqual(tachsOf(view.result), {
    [C(0)]: [F(0)], [C(1)]: [F(1)], [C(10)]: [F(10)], [C(11)]: [F(11)], [C(12)]: [F(12)], [C(13)]: [F(13)],
  });
});

test('a driver that does not report the duty a chip puts out is judged as before', () => {
  const { view } = runCheck(createBench(board(undefined)), { withOut: false });
  assert.equal(view.why, null);
  assert.deepEqual(view.result.problems, {});
  assert.equal(Object.keys(tachsOf(view.result)).length, 6);
});
