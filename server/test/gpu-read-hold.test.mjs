// system/gpu-read.js: a GPU reading that carried no answer keeps the last one for a while,
// so a card reporting [N/A] now and then does not blink the tile, but not for good. #180 saw
// a GPU temperature stand still through a game: a reading that stopped coming is dropped
// after HOLD_MS, so the tile hides it, and the log says the reads fail and when they are back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Each test gets a fresh module with the collector answering what the test says.
function load(answers) {
  const stub = (file, exports) => {
    const id = require.resolve(file);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  };
  for (const f of ['../system/gpu-read.js', '../system/sensor-reads-state.js']) delete require.cache[require.resolve(f)];
  stub('../system/native-collectors.js', { nativeCollectors: { gpu: async () => { const a = answers.shift(); if (a instanceof Error) throw a; return a; } } });
  stub('../system/sensor-rate.js', { sensorRateMs: () => 5000 });
  return require('../system/gpu-read.js');
}

function clock(t0 = 1_000_000) {
  const real = Date.now;
  let now = t0;
  Date.now = () => now;
  return { at: (s) => { now = t0 + s * 1000; }, restore: () => { Date.now = real; } };
}

function quiet() {
  const said = [];
  const { warn, log } = console;
  console.warn = (...a) => said.push(a.join(' '));
  console.log = (...a) => said.push(a.join(' '));
  return { said, restore: () => { console.warn = warn; console.log = log; } };
}

test('a reading with no answer keeps the last one for a while, then is dropped', async () => {
  const c = clock();
  try {
    const { getGpuInfo } = load([
      { gpu: 40, gpuTemp: 61, gpuName: 'RTX 5080' },
      { gpu: 99, gpuTemp: null, gpuName: 'RTX 5080' },
      { gpu: 98, gpuTemp: null, gpuName: 'RTX 5080' },
      { gpu: 97, gpuTemp: 70, gpuName: 'RTX 5080' },
    ]);
    assert.equal((await getGpuInfo()).gpuTemp, 61);
    c.at(6);
    assert.equal((await getGpuInfo()).gpuTemp, 61, 'one read without it: the last one stays');
    c.at(31);
    const late = await getGpuInfo();
    assert.equal(late.gpuTemp, null, 'thirty seconds without it: dropped, never a number that froze');
    assert.equal(late.gpu, 98, 'the readings that keep coming are untouched');
    c.at(37);
    assert.equal((await getGpuInfo()).gpuTemp, 70, 'and it comes back with the next answer');
  } finally { c.restore(); }
});

test('reads that fail drop what they held after the same time, and the log says so once', async () => {
  const c = clock();
  const q = quiet();
  try {
    const { getGpuInfo } = load([
      { gpu: 40, gpuTemp: 61, gpuName: 'RTX 5080', gpuFans: [{ name: 'Fan 1', rpm: 900 }] },
      new Error('worker timeout'),
      new Error('worker timeout'),
      { gpu: 41, gpuTemp: 62, gpuName: 'RTX 5080' },
    ]);
    await getGpuInfo();
    c.at(6);
    const first = await getGpuInfo();
    assert.equal(first.gpuTemp, 61, 'a read that fails keeps the last answer at first');
    c.at(31);
    const late = await getGpuInfo();
    assert.equal(late.gpuTemp, null);
    assert.equal(late.gpu, null);
    assert.deepEqual(late.gpuFans, [], 'the fan list empties, it never turns into null');
    assert.equal(late.gpuName, 'RTX 5080', 'the card keeps its name');
    c.at(37);
    assert.equal((await getGpuInfo()).gpuTemp, 62);
    assert.deepEqual(q.said, ['gpu: reading failed: worker timeout', 'gpu: reading again'],
      'one line when the reads start failing, one when they are back: never one per tick');
  } finally { c.restore(); q.restore(); }
});

test('a fresh cache is served without a read, as before', async () => {
  const c = clock();
  try {
    const answers = [{ gpu: 10, gpuTemp: 50, gpuName: 'GPU' }];
    const { getGpuInfo } = load(answers);
    await getGpuInfo();
    c.at(2);
    assert.equal((await getGpuInfo()).gpuTemp, 50);
    assert.equal(answers.length, 0, 'no second read inside the sensor rate');
  } finally { c.restore(); }
});
