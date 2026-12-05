// The duty a board header's chip puts out reaches the fan check (calibrate.js pair()): the
// Windows driver reports it as `out` beside the duty it set, for motherboard headers only
// (graphics cards and coolers report the one set), and the engine's merge carries it on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { createLhmDriver } = require('../airflow/driver-lhm.js');
const { createFanFiles } = require('../airflow/fan-files.js');
const { mergePolls } = require('../airflow/sense.js');

const NOW = 1_800_000_000_000;
const ctl = (k, id, extra) => ({ k, id, hw: 'Chip', type: 'mb', name: `Fan #${k + 1}`, min: 0, max: 100, value: 40, held: null, duty: null, restorable: true, ...extra });
const fan = {
  v: 1, at: NOW, gen: 1700, guard: null, hot: false, lhm: true,
  controls: [
    // Held at 50, the chip still easing toward it at 78.4 (an MSI NCT6687D-R system header).
    ctl(0, '/lpc/nct6687dr/0/control/10', { held: 'set', duty: 50, value: 78.4 }),
    ctl(1, '/lpc/nct6687dr/0/control/11', { value: null }),
    ctl(2, '/gpu-nvidia/0/control/0', { type: 'gpu', min: 30, held: 'set', duty: 50, value: 48 }),
  ],
  fans: [{ id: '/lpc/nct6687dr/0/fan/10', name: 'System Fan #1', rpm: 1500 }],
  temps: { cpu: 46 }, power: {},
};

test('a board header reports the duty its chip puts out; a card reports none, and the merge keeps it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'xenon-airflow-lhm-out-'));
  mkdirSync(join(root, 'fan'));
  const file = join(root, 'fan.json');
  writeFileSync(file, JSON.stringify({ at: NOW, data: fan }));
  utimesSync(file, NOW / 1000, NOW / 1000);
  const files = createFanFiles();
  await files.stat(root);
  try {
    const driver = createLhmDriver({ service: { readingsDir: root, state: async () => ({ running: true, outdated: false }) }, files, now: () => NOW });
    const p = await driver.poll();
    const ids = driver.channels().map((c) => c.id);
    assert.deepEqual(ids.map((id) => p.out[id]), [78.4, null, null]);
    assert.deepEqual(ids.map((id) => p.duty[id]), [50, null, 50], 'the duty set is unchanged');
    const snap = mergePolls([driver], [p], NOW);
    assert.equal(snap.out[ids[0]], 78.4);
  } finally {
    void files.close();
    rmSync(root, { recursive: true, force: true });
  }
});
