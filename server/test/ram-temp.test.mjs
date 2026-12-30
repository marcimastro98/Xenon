// The RAM sticks' temperature: read only for who turned it on, never waited for, and
// never a number that stopped being true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRamTemp } = require('../system/ram-temp.js');
const { createSensorService } = require('../sensor-service/reader.js');
const { ramTemp: linuxRamTemp } = require('../platform/linux-hwmon.js');

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('turned off, nothing is read', async () => {
  let reads = 0;
  const ram = createRamTemp({ wanted: () => false, read: async () => { reads += 1; return 40; } });
  assert.equal(ram(), null);
  await settle();
  assert.equal(reads, 0);
});

test('the reading is not waited for and is asked for every ten seconds', async () => {
  let clock = 100000;
  let reads = 0;
  const ram = createRamTemp({ wanted: () => true, read: async () => { reads += 1; return 30 + reads; }, now: () => clock });
  assert.equal(ram(), null);
  await settle();
  assert.equal(ram(), 31);
  clock += 9000;
  assert.equal(ram(), 31);
  assert.equal(reads, 1);
  clock += 1000;
  assert.equal(ram(), 31);
  await settle();
  assert.equal(ram(), 32);
});

test('a failed read or a turn off leaves no old number', async () => {
  let clock = 100000;
  let on = true;
  let fail = false;
  const ram = createRamTemp({ wanted: () => on, read: async () => { if (fail) throw new Error('gone'); return 33; }, now: () => clock });
  ram();
  await settle();
  assert.equal(ram(), 33);
  fail = true;
  clock += 10000;
  ram();
  await settle();
  assert.equal(ram(), null);
  fail = false;
  clock += 10000;
  ram();
  await settle();
  on = false;
  assert.equal(ram(), null);
  on = true;
  assert.equal(ram(), null);
});

test('after a while with nobody asking, the old number is not shown', async () => {
  let clock = 100000;
  let celsius = 55;
  const ram = createRamTemp({ wanted: () => true, read: async () => celsius, now: () => clock });
  ram();
  await settle();
  assert.equal(ram(), 55);
  clock += 8 * 3600000;
  celsius = 34;
  assert.equal(ram(), null);
  await settle();
  assert.equal(ram(), 34);
});

test('a read in flight while it is turned off answers for nobody', async () => {
  let on = true;
  let answer;
  const ram = createRamTemp({ wanted: () => on, read: () => new Promise((resolve) => { answer = resolve; }) });
  ram();
  on = false;
  ram();
  on = true;
  answer(50);
  await settle();
  assert.equal(ram(), null);
});

function service() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-ram-'));
  const dir = path.join(root, 'Xenon Sensors');
  fs.mkdirSync(path.join(dir, 'want'), { recursive: true });
  const clock = { t: 1000000 };
  return {
    dir,
    clock,
    svc: createSensorService({ env: { ProgramData: root }, platform: 'win32', now: () => clock.t }),
    put: (leaf, value) => fs.writeFileSync(path.join(dir, leaf), JSON.stringify(value)),
    end: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test('no sensor service: the engine reads by itself', async () => {
  const r = service();
  try { assert.equal(await r.svc.ram(), null); } finally { r.end(); }
});

test('the service is asked by name, and answers once it has read', async () => {
  const r = service();
  try {
    r.put('service.json', { v: 1, hash: 'x', at: r.clock.t });
    assert.deepEqual(await r.svc.ram(), { ramTemp: null });
    assert.ok(fs.existsSync(path.join(r.dir, 'want', 'ram-temp')));
    r.put('ram.json', { at: r.clock.t, data: { ramTemp: 41.5 } });
    assert.deepEqual(await r.svc.ram(), { ramTemp: 41.5 });
    r.clock.t += 40000;
    r.put('service.json', { v: 1, hash: 'x', at: r.clock.t });
    assert.deepEqual(await r.svc.ram(), { ramTemp: null });
  } finally { r.end(); }
});

test('Linux: the hottest stick the kernel reports, and nothing from other chips', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-hwmon-'));
  const chip = (dir, name, milli) => {
    fs.mkdirSync(path.join(root, dir));
    fs.writeFileSync(path.join(root, dir, 'name'), name + '\n');
    if (milli !== undefined) fs.writeFileSync(path.join(root, dir, 'temp1_input'), milli + '\n');
  };
  try {
    const at = root.split(path.sep).join('/');
    assert.equal(await linuxRamTemp(at), null);
    chip('hwmon0', 'k10temp', 80000);
    chip('hwmon1', 'spd5118', 39500);
    chip('hwmon2', 'jc42', 41250);
    chip('hwmon3', 'spd5118');
    chip('hwmon4', 'jc42', 255000);
    assert.equal(await linuxRamTemp(at), 41.3);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// The script itself runs on Windows only: these are the rules it must keep.
test('sensors.ps1 takes the RAM bus with a time limit, and the service asks for RAM apart', () => {
  const sensors = fs.readFileSync(new URL('../sensors.ps1', import.meta.url), 'utf8');
  assert.match(sensors, /'Global\\Access_SMBUS\.HTP\.Method'/);
  assert.match(sensors, /\$lock\.WaitOne\(\$RamBusWaitMs\)/);
  assert.match(sensors, /ReleaseMutex\(\)/);
  assert.match(sensors, /Threadripper/);
  assert.match(sensors, /if \(\$htype -eq 'Memory'\) \{ continue \}/);
  const svc = fs.readFileSync(new URL('../sensor-service.ps1', import.meta.url), 'utf8');
  assert.match(svc, /EnumerateFiles\('ram-temp'\)/);
  assert.match(svc, /\$interval -and \(Test-RamWanted\)/);
  assert.ok(svc.indexOf("Write-Reading 'ram.json'") > svc.indexOf('Invoke-FanHands $fanName'), 'the fans are not kept waiting');
  assert.match(sensors, /\$ram\.sensor\.Value = \$null/);
});
