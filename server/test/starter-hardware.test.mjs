// What Xenon can drive on this PC, for the first run (starter-presets/hardware.js), and the lights
// among it (lights/look-around.js): what is slow or fails is "not found", and a paired device cannot ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createHardware, fansOf } = require('../starter-presets/hardware.js');
const { summary } = require('../lights/look-around.js');
const { remotePathAllowed } = require('../paired/remote-access.js');

const NONE = { pump: () => null, lights: () => null, fans: () => null };

test('a PC with nothing to drive hears of nothing', async () => {
  assert.deepEqual(await createHardware(NONE).found(), { pump: null, lights: null, fans: null });
});

test('one that is late or fails is not found, and the others still are', async () => {
  const warned = [];
  const found = await createHardware({
    pump: () => new Promise(() => {}), lights: () => { throw new Error('no session'); },
    fans: async () => ({ drive: 'off', fans: [{ kind: 'fan' }, { kind: 'pump' }] }), deadlineMs: 30, warn: (m) => warned.push(m),
  }).found();
  assert.deepEqual(found, { pump: null, lights: null, fans: { count: 1, on: false } });
  assert.equal(warned.length, 1);
  assert.match(warned[0], /lights.*no session/);
});

test('only what turns air is a fan, and they are on only when Airflow really drives them', () => {
  assert.equal(fansOf(null), null);
  assert.equal(fansOf({ fans: [{ kind: 'pump' }] }), null);
  assert.deepEqual(fansOf({ drive: 'shadow', fans: [{ kind: 'fan' }] }), { count: 1, on: false });
  assert.deepEqual(fansOf({ drive: 'on', fans: [{}, {}] }), { count: 2, on: true });
});

test('the lights are named once each, three at most, and say whether they are all on the desk', () => {
  assert.equal(summary([]), null);
  assert.equal(summary([{ model: 'Hub', ledCount: 0 }]), null, 'a device with no light');
  assert.deepEqual(summary([{ model: 'K70', type: 1, ledCount: 100 }, { model: 'M75', type: 2, ledCount: 3 }]), { count: 2, names: ['K70', 'M75'], place: 'desk', ready: true });
  const many = summary([{ model: 'K70', type: 1 }, { name: 'RAM', type: 128 }, { name: 'RAM', type: 128 }, { name: 'Fans' }, { name: 'Strip' }]);
  assert.deepEqual([many.count, many.names, many.place], [5, ['K70', 'RAM', 'Fans'], 'case']);
});

test('a phone or a tablet cannot ask what is in the PC', () => {
  assert.equal(remotePathAllowed('/api/starter/hardware'), false);
});
