// What the first run learns about the apps on this PC (server/starter-presets/).
//
// What matters: only signs leave, never a name; a slow or broken app list answers "nothing
// found" within the deadline; a paired device cannot ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createFacts, DEADLINE_MS } = require('../starter-presets/facts.js');
const { createRead } = require('../starter-presets/routes.js');
const { remotePathAllowed } = require('../paired/remote-access.js');

const APPS = [{ name: 'Steam', path: 'x' }, { name: 'OBS Studio' }, { name: 'Some Private Tool' }, null, { name: 42 }];

async function answer(read) {
  let out = null;
  await read({}, {}, { json: (body) => { out = body; } });
  return out;
}

test('the answer carries signs and never an app name', async () => {
  const facts = createFacts({ listApps: async () => APPS });
  const out = await answer(createRead(facts));
  assert.deepEqual(out, { ok: true, found: ['streaming', 'gaming'] });
  assert.ok(!/steam|obs|private/i.test(JSON.stringify(out)));
});

test('a list that takes too long answers nothing found, in time', async () => {
  let release = null;
  const slow = new Promise((resolve) => { release = resolve; });
  const facts = createFacts({ listApps: () => slow, deadlineMs: 30 });
  const t0 = Date.now();
  assert.deepEqual(await facts.found(), []);
  assert.ok(Date.now() - t0 < 1000);
  release(APPS);
});

test('a list that fails, or is not a list, is nothing found', async () => {
  assert.deepEqual(await createFacts({ listApps: async () => { throw new Error('no'); } }).found(), []);
  assert.deepEqual(await createFacts({ listApps: () => { throw new Error('no'); } }).found(), []);
  assert.deepEqual(await createFacts({ listApps: async () => 'steam' }).found(), []);
});

test('watts are a sign only when one is really read, a stopped card at 0 W included', async () => {
  const found = (power) => createFacts({ listApps: async () => [], readPower: async () => power }).found();
  assert.deepEqual(await found({ cpu: null, gpu: 0, psu: null, total: null }), ['watts']);
  assert.deepEqual(await found({ cpu: 41.5, gpu: null, psu: null, total: null }), ['watts']);
  assert.deepEqual(await found({ cpu: null, gpu: null, psu: null, total: null }), []);
  assert.deepEqual(await found(undefined), []);
});

test('sensors that fail or come late cost only their own sign', async () => {
  const apps = async () => APPS;
  assert.deepEqual(await createFacts({ listApps: apps, readPower: async () => { throw new Error('no'); } }).found(), ['streaming', 'gaming']);
  assert.deepEqual(await createFacts({ listApps: apps, readPower: () => new Promise(() => {}), deadlineMs: 30 }).found(), ['streaming', 'gaming']);
});

test('a paired device cannot ask', () => {
  assert.equal(remotePathAllowed('/api/starter/facts', 'GET'), false);
});

test('the deadline is short enough for a first run', () => {
  assert.ok(DEADLINE_MS <= 2000);
});
