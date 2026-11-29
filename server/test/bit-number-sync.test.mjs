// The Bit's number follows the hub (server/bit/number-sync.js, model.js followHub): a number the
// hub moved is taken with its signature, whether the site shows it too; anything else changes
// nothing, and the hub is asked once a day. Every seed, number and signature here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Model = require('../bit/model.js');
const { createBitStore } = require('../bit/store.js');
const { createNumberSync, MINE_PATH } = require('../bit/number-sync.js');
const { createPublish } = require('../bit/publish.js');

const SEED = '0123456789abcdef';
const ID = 'c'.repeat(64);
const BORN = '2026-11-03T11:00:00.000Z';
const DAY = 24 * 60 * 60 * 1000;

async function harness(t, { bit = { seed: SEED, number: 9, born: BORN, sig: 'old', local: false }, shown = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-num-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  await store.create(false);
  await store.update((m) => ({ model: { ...m, bit, shown } }));
  const calls = [];
  let answer = { ok: true, seed: SEED, number: 4, born: BORN, sig: 'new', shown: false, blocked: false };
  let clock = Date.parse('2026-11-30T10:00:00Z');
  const post = async (path, body) => {
    calls.push({ path, body });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const sync = createNumberSync({ store, scopedId: async () => ID, post, now: () => clock });
  return { store, calls, sync, answer: (a) => { answer = a; }, later: (ms) => { clock += ms; } };
}

test('a number the hub moved is taken, with the signature that covers it', async (t) => {
  const h = await harness(t);
  assert.equal(await h.sync.sync(), true);
  assert.deepEqual(h.calls, [{ path: MINE_PATH, body: { scopedId: ID } }], 'only the scoped id goes');
  const b = h.store.peek().bit;
  assert.deepEqual([b.number, b.sig, b.local, b.seed], [4, 'new', false, SEED]);
  assert.equal(Model.view(h.store.peek(), new Date()).number, 4);
});

test('the site as the hub has it: shown there means shown here, and answered', async (t) => {
  const h = await harness(t);
  h.answer({ ok: true, seed: SEED, number: 9, born: BORN, sig: 'old', shown: true, blocked: false });
  assert.equal(await h.sync.sync(), true);
  assert.equal(h.store.peek().shown, true);
  assert.equal(h.store.peek().prefs.siteAsked, true);
  const off = await harness(t, { shown: true });
  off.answer({ ok: true, seed: SEED, number: 9, born: BORN, sig: 'old', shown: false, blocked: true });
  assert.equal(await off.sync.sync(), true);
  assert.equal(off.store.peek().shown, false, 'taken down on the hub: not shown here either');
});

test('nothing changes for another seed, a Bit the hub does not know, or the same answer', async (t) => {
  const h = await harness(t);
  h.answer({ ok: true, seed: 'fedcba9876543210', number: 2, born: BORN, sig: 'x', shown: true });
  assert.equal(await h.sync.sync(), false);
  assert.equal(h.store.peek().bit.number, 9, 'this Bit stays the person\'s');
  const gone = await harness(t);
  gone.answer({ ok: false, error: 'not_born' });
  assert.equal(await gone.sync.sync(), false);
  assert.equal(gone.store.peek().bit.number, 9, 'a backup on another install keeps its own number');
  assert.equal(gone.store.peek().bit.local, false);
  const same = await harness(t);
  same.answer({ ok: true, seed: SEED, number: 9, born: BORN, sig: 'old', shown: false });
  assert.equal(await same.sync.sync(), false);
});

test('once a day; an unreachable hub is asked again within the hour, not every minute', async (t) => {
  const h = await harness(t);
  await h.sync.sync();
  h.later(60 * 1000);
  assert.equal(await h.sync.sync(), false);
  assert.equal(h.calls.length, 1);
  h.later(DAY);
  h.answer(new Error('offline'));
  assert.equal(await h.sync.sync(), false);
  assert.equal(h.calls.length, 2);
  h.later(10 * 60 * 1000);
  await h.sync.sync();
  assert.equal(h.calls.length, 2, 'not ten minutes later');
  h.later(60 * 60 * 1000);
  h.answer({ ok: true, seed: SEED, number: 3, born: BORN, sig: 'n3', shown: false });
  assert.equal(await h.sync.sync(), true);
  assert.equal(h.calls.length, 3);
  assert.equal(h.store.peek().bit.number, 3);
});

test('a Bit born here, or still an egg, never asks', async (t) => {
  const local = await harness(t, { bit: { seed: SEED, number: null, born: BORN, sig: '', local: true } });
  assert.equal(await local.sync.sync(), false);
  const egg = await harness(t, { bit: null });
  assert.equal(await egg.sync.sync(), false);
  assert.equal(local.calls.length + egg.calls.length, 0);
});

test('in turn with the sheet\'s choice: an answer read before a Hide never lands after it', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-num-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  await store.create(false);
  await store.update((m) => ({ model: { ...m, bit: { seed: SEED, number: 9, born: BORN, sig: 'old', local: false }, shown: true } }));
  const held = [];
  const post = (path) => new Promise((resolve) => held.push({ path, resolve }));
  const publish = createPublish({ store, scopedId: async () => ID, post });
  const sync = createNumberSync({ store, scopedId: async () => ID, post, turn: publish.turn });
  const hide = publish.set(false);
  const asked = sync.sync();
  await new Promise((r) => setImmediate(r));
  assert.equal(held.length, 1, 'the sync waits for the hide');
  held.shift().resolve({ ok: true });
  await hide;
  await new Promise((r) => setImmediate(r));
  assert.equal(held[0].path, MINE_PATH);
  held.shift().resolve({ ok: true, seed: SEED, number: 9, born: BORN, sig: 'old', shown: false });
  await asked;
  assert.equal(store.peek().shown, false);
});
