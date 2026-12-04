// An AIO's liquid (coolant) temperature as Airflow reads it, shown on the pump screen, the Fans
// tile, the SDK streams and to Bit: only a reading the safety layer would steer by, and never an
// old one once Airflow stops reading (asked for by a beta tester, 4 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createBench, defaultBench } from '../../tools/airflow-sim/bench.mjs';
import { createFakeDriver } from '../../tools/airflow-sim/fake-driver.mjs';

const require = createRequire(import.meta.url);
const { liquidOf } = require('../airflow/loop-status.js');
const { STALE_MS } = require('../airflow/limits.js');
const { createAirflowLoop } = require('../airflow/loop.js');
const { createAirflowStore } = require('../airflow/store.js');
const { rememberLiquid, liquidTemp, LIQUID_FRESH_MS } = require('../system/liquid-reading.js');
const { hwTempUnitOf } = require('../settings/hw-temp-unit.js');
const { airflowSection } = require('../menu/menu-airflow.js');
const { airflowView } = await import('./airflow-view-fixture.mjs');
const LayerTiles = require('../js/layers/layer-tiles.js');

const AT = 1_000_000;

test('a fresh, sane liquid reading is given to a tenth of a degree', () => {
  assert.equal(liquidOf({ liquid: { value: 38.26, at: AT } }, null, AT), 38.3);
  assert.equal(liquidOf({ liquid: { value: 38.26, at: AT - STALE_MS } }, null, AT), 38.3);
});

test('no liquid sensor, an old reading, an impossible one or one the safety layer distrusts: none', () => {
  assert.equal(liquidOf(null, null, AT), null);
  assert.equal(liquidOf({ cpu: { value: 50, at: AT } }, null, AT), null);
  assert.equal(liquidOf({ liquid: { value: 38, at: AT - STALE_MS - 1 } }, null, AT), null);
  assert.equal(liquidOf({ liquid: { value: 255, at: AT } }, null, AT), null);
  assert.equal(liquidOf({ liquid: { value: Number.NaN, at: AT } }, null, AT), null);
  assert.equal(liquidOf({ liquid: { value: 38, at: Number.NaN } }, null, AT), null);
  assert.equal(liquidOf({ liquid: { value: 38, at: AT } }, { untrusted: ['liquid'] }, AT), null);
  assert.equal(liquidOf({ liquid: { value: 38, at: AT } }, { untrusted: ['cpu'] }, AT), 38);
});

async function engine(t, temps) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'airflow-liquid-'));
  const store = createAirflowStore({ dataDir });
  await store.update((m) => ({ ...m, drive: 'shadow' }));
  const bench = createBench(defaultBench(), { latencyMs: 1500 });
  const driver = createFakeDriver(bench, { temps });
  const timers = {
    fn: null,
    setInterval(fn) { this.fn = fn; return {}; }, clearInterval() { this.fn = null; },
    setTimeout() { return {}; }, clearTimeout() {},
  };
  const seen = [];
  const loop = createAirflowLoop({
    drivers: [driver], store, clock: bench.now, timers, situation: () => ({ hour: 14 }), warn: () => {},
    onStatus: (s) => seen.push(s),
  });
  t.after(async () => { await loop.stop(); await fs.rm(dataDir, { recursive: true, force: true, maxRetries: 3 }); });
  await loop.start();
  for (let i = 0; i < 3 && timers.fn; i += 1) { await timers.fn(); bench.advance(1000); }
  return { loop, store, driver, seen };
}

test('the engine tells the liquid it reads in every status, and none once Airflow is switched off', async (t) => {
  const { loop, store, seen } = await engine(t, { liquid: 38.26 });
  assert.equal(loop.status().liquid, 38.3);
  assert.ok(seen.length > 0 && seen.every((s) => s.liquid === 38.3));
  await store.update((m) => ({ ...m, drive: 'off' }));
  loop.refresh();
  assert.equal(seen.at(-1).liquid, null, 'a stopped engine leaves no number behind');
});

test('a PC without a liquid sensor gets null, never 0', async (t) => {
  const { loop } = await engine(t, {});
  assert.equal(loop.status().liquid, null);
});

test('the system payload carries only a fresh liquid reading', (t) => {
  t.after(() => rememberLiquid(null, 0));
  const now = Date.now();
  rememberLiquid(38.3, now - 1000);
  assert.equal(liquidTemp(now), 38.3);
  rememberLiquid(38.3, now - LIQUID_FRESH_MS - 1);
  assert.equal(liquidTemp(now), null, 'Airflow stopped reading: no old number on a pump screen');
  rememberLiquid(null, now);
  assert.equal(liquidTemp(now), null);
  rememberLiquid(Number.NaN, now);
  assert.equal(liquidTemp(now), null);
});

test('the menu names the unit to show the coolant in: its own window has no settings', () => {
  assert.equal(hwTempUnitOf({ hwTempUnit: 'f', tempUnit: 'c' }), 'f');
  assert.equal(hwTempUnitOf({ hwTempUnit: 'auto', tempUnit: 'f' }), 'f', 'auto follows the weather unit');
  assert.equal(hwTempUnitOf({ hwTempUnit: 'c', tempUnit: 'f' }), 'c');
  assert.equal(hwTempUnitOf(null), 'c');
  const fansTab = (units) => airflowSection({ airflow: airflowView(), units })[0].tabs.find((t) => t.id === 'fans');
  assert.deepEqual([fansTab({ hwTempUnit: 'f' }).liquid, fansTab({ hwTempUnit: 'f' }).unit], [36.4, 'f']);
  assert.equal(fansTab(undefined).unit, 'c');
  const client = readFileSync(new URL('../js/menu/xenon-menu-airflow.js', import.meta.url), 'utf8');
  assert.doesNotMatch(client, /toDisplayHwTemp/, 'the menu window has no hubSettings: the model\'s unit decides');
});

test('the Fans tile on a desktop or overlay page loads the unit helpers', () => {
  const { js } = LayerTiles.lite('fans');
  assert.ok(js.indexOf('js/system/readings.js') >= 0 && js.indexOf('js/system/readings.js') < js.indexOf('js/fans-widget/readings.js'), 'readings.js before the tile');
});

test('the system payload is given the liquid by system-info.js', () => {
  const src = readFileSync(new URL('../system/system-info.js', import.meta.url), 'utf8');
  assert.match(src, /liquidTemp: liquidTemp\(\),/);
  const index = readFileSync(new URL('../airflow/index.js', import.meta.url), 'utf8');
  assert.match(index, /rememberLiquid\(status\.liquid, status\.at\)/, 'every status Airflow publishes hands its liquid over');
});
