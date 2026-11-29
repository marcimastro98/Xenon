// The person's own Bit on xenon-app.com (server/bit/publish.js): on by default for a Bit the
// hub hatches, then by the person's choice; what goes to the hub, and what happens when the
// hub says no. Every seed, number and name here is made up.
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
const { createHatch } = require('../bit/hatch.js');
const { createPublish, PUBLISH_PATH } = require('../bit/publish.js');
const { createRoutes } = require('../bit/handlers.js');
const Traits = require('../bit/traits.js');

const SEED = '0123456789abcdef';
const ID = 'b'.repeat(64);
const born = { ok: true, seed: SEED, number: 1284, born: '2026-12-03T11:00:00.000Z', sig: 'made-up' };

async function harness(t, { local = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-pub-'));
  // A refresh the hub answered may still be writing bit.json when a test ends: rm retries on ENOTEMPTY.
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  await store.create(false);
  const sent = [];
  let answer = { ok: true };
  const post = async (path, body) => {
    if (path !== PUBLISH_PATH) return local ? null : born;
    sent.push(body);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const hatch = createHatch({ store, scopedId: async () => ID, post, now: () => (local ? new Date(Date.now() + 4 * 86400000) : new Date()) });
  const publish = createPublish({ store, scopedId: async () => ID, post });
  const told = [];
  const routes = createRoutes({ store, hatch, founder: async () => false, publish, changed: (b) => told.push(b) });
  const call = async (key, body) => {
    const out = [];
    const ctx = { json: (v) => out.push(v), readBody: async () => (typeof body === 'string' ? body : JSON.stringify(body ?? {})) };
    await routes[key]({}, {}, ctx, {});
    return out[0];
  };
  // Hatched straight through hatch.js: the route's own default (shown at once) has its own tests below.
  await hatch.hatch();
  return { call, store, sent, told, hatch, answer: (a) => { answer = a; } };
}

// What runs after a route answered (a write to bit.json in between): waited for, up to a second.
const until = async (done) => { for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 5)); };

test('shown by choice: the hub hears the name, outfit and stage, and the view gets its page', async (t) => {
  const h = await harness(t);
  await h.call('POST /api/bit/name', { name: 'Pixel' });
  assert.equal(h.sent.length, 0, 'nothing goes while it is not shown');
  const r = await h.call('POST /api/bit/publish', { public: true });
  assert.equal(r.ok, true);
  assert.equal(r.bit.shown, true);
  assert.equal(r.bit.page, 'https://xenon-app.com/bit.html#1284');
  const [body] = h.sent;
  assert.deepEqual(Object.keys(body).sort(), ['name', 'public', 'scopedId', 'stage', 'traits', 'worn']);
  assert.deepEqual([body.scopedId, body.public, body.name, body.stage], [ID, true, 'Pixel', 'baby']);
  assert.deepEqual(body.traits, [], 'no trait earned yet');
  assert.ok(Array.isArray(body.worn));
  const off = await h.call('POST /api/bit/publish', { public: false });
  assert.equal(off.bit.shown, false);
  assert.equal(off.bit.page, '');
  assert.deepEqual(h.sent[1], { scopedId: ID, public: false }, 'taking it down sends nothing else');
});

test('while shown, a new name goes to the hub too', async (t) => {
  const h = await harness(t);
  await h.call('POST /api/bit/publish', { public: true });
  await h.call('POST /api/bit/name', { name: 'Nova' });
  await new Promise((r) => setImmediate(r));
  assert.equal(h.sent.at(-1).name, 'Nova');
  await h.call('POST /api/bit/prefs', { reactions: 'few' });
  await new Promise((r) => setImmediate(r));
  assert.equal(h.sent.length, 2, 'a change the page does not show sends nothing');
});

test('a refresh says it is one, and comes after a choice made before it, bursts as one', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-pub-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  await store.create(false);
  await store.update((m) => ({ model: { ...m, bit: { seed: SEED, number: 1284, born: born.born, sig: 'x', local: false } } }));
  const sent = [];
  const held = [];
  const post = (_path, body) => new Promise((resolve) => { sent.push(body); held.push(() => resolve({ ok: true })); });
  const publish = createPublish({ store, scopedId: async () => ID, post });
  const tick = () => new Promise((r) => setImmediate(r));

  const on = publish.set(true);
  await tick();
  const first = publish.refresh();
  for (let i = 0; i < 5; i++) assert.equal(publish.refresh(), first, 'one refresh waits for its turn, the rest join it');
  const off = publish.set(false);
  assert.equal(sent.length, 1, 'one call out at a time');
  held.shift()();
  assert.deepEqual(await on, { ok: true });
  await tick();
  assert.equal(sent[1].refresh, true);
  held.shift()();
  await first;
  await tick();
  assert.deepEqual(sent[2], { scopedId: ID, public: false }, 'the hide goes last, as it was asked last');
  held.shift()();
  assert.deepEqual(await off, { ok: true });
  assert.equal(store.peek().shown, false);
  assert.equal(await publish.refresh(), false, 'a hidden Bit sends no refresh');
  assert.equal(sent.length, 3);
});

test('the hub has it hidden: a refresh stops showing it here too', async (t) => {
  const h = await harness(t);
  await h.call('POST /api/bit/publish', { public: true });
  h.answer({ ok: false, error: 'not_shown' });
  await h.call('POST /api/bit/name', { name: 'Late' });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(h.sent.at(-1).refresh, true);
  assert.equal(Model.view(await h.store.ready(), new Date()).shown, false);
});

test('the hub says no: the choice is not kept, and a Bit taken down stops being shown', async (t) => {
  const h = await harness(t);
  h.answer(new Error('offline'));
  const r = await h.call('POST /api/bit/publish', { public: true });
  assert.deepEqual([r.ok, r.error, r.bit.shown], [false, 'network', false]);
  h.answer({ ok: true });
  await h.call('POST /api/bit/publish', { public: true });
  h.answer({ ok: false, error: 'taken_down' });
  await h.call('POST /api/bit/name', { name: 'Again' });
  await new Promise((r2) => setImmediate(r2));
  await new Promise((r2) => setImmediate(r2));
  assert.equal(Model.view(await h.store.ready(), new Date()).shown, false);
  const again = await h.call('POST /api/bit/publish', { public: true });
  assert.deepEqual([again.ok, again.error], [false, 'taken_down']);
});

test('only a Bit with the hub\'s number has a page, and the body must say yes or no', async (t) => {
  const h = await harness(t, { local: true });
  const v = Model.view(await h.store.ready(), new Date());
  assert.equal(v.local, true);
  assert.equal((await h.call('POST /api/bit/publish', { public: true })).error, 'no_number');
  assert.equal(h.sent.length, 0);
  assert.equal((await h.call('POST /api/bit/publish', { public: 'yes' })).error, 'bad_request');
  assert.equal((await h.call('POST /api/bit/publish', '{oops')).error, 'bad_request');
});

test('the choice is kept in the file, and a file that says shown with no number shows no page', () => {
  const m = Model.normalize({ bit: { seed: SEED, number: 7, born: born.born, sig: 'x' }, shown: true });
  assert.equal(m.shown, true);
  assert.equal(Model.normalize({ shown: 'yes' }).shown, false);
  const local = Model.normalize({ bit: { seed: SEED, number: null, born: born.born, sig: '', local: true }, shown: true });
  assert.equal(Model.view(local, new Date()).page, '');
  assert.equal(Model.setShown(local, true).error, 'no_number');
});

test('a Bit the hub hatches is on the site at once, and its birth view hears it', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-pub-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  await store.create(false);
  const sent = [];
  const post = async (path, body) => { if (path !== PUBLISH_PATH) return born; sent.push(body); return { ok: true }; };
  const hatch = createHatch({ store, scopedId: async () => ID, post });
  const publish = createPublish({ store, scopedId: async () => ID, post });
  const told = [];
  const routes = createRoutes({ store, hatch, founder: async () => false, publish, changed: (b) => told.push(b) });
  const out = [];
  await routes['POST /api/bit/hatch']({}, {}, { json: (v) => out.push(v), readBody: async () => '{}' }, {});
  await until(() => told.at(-1)?.shown === true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].public, true);
  assert.equal(store.peek().shown, true);
  assert.equal(store.peek().prefs.siteAsked, true, 'the default counts as answered: no question in its room');
  assert.equal(told.at(-1).shown, true, 'every surface hears it is up');
  assert.equal(told.at(-1).page, 'https://xenon-app.com/bit.html#1284');
  assert.equal(await publish.showNew(), false, 'once');
  assert.equal(sent.length, 1);
});

test('no default for a Bit born here, one already answered, or when the hub cannot be reached', async (t) => {
  const local = await harness(t, { local: true });
  const pub = createPublish({ store: local.store, scopedId: async () => ID, post: async () => ({ ok: true }) });
  assert.equal(await pub.showNew(), false);
  const h = await harness(t);
  await h.call('POST /api/bit/prefs', { siteAsked: true });
  const pub2 = createPublish({ store: h.store, scopedId: async () => ID, post: async (_p, b) => { h.sent.push(b); return { ok: true }; } });
  assert.equal(await pub2.showNew(), false, 'Not now holds');
  assert.equal(h.sent.length, 0);
  const off = await harness(t);
  off.answer(new Error('offline'));
  const pub3 = createPublish({ store: off.store, scopedId: async () => ID, post: async () => { throw new Error('offline'); } });
  assert.equal(await pub3.showNew(), false);
  assert.equal(off.store.peek().prefs.siteAsked, false, 'still asked in its room later');
});

test('the ids of the traits it earned go with it, never the counts behind them', async (t) => {
  const h = await harness(t);
  await h.store.update((m) => ({ model: { ...m, traits: { ...m.traits, gaming: 20 * 60, coding: 3 } } }));
  await h.call('POST /api/bit/publish', { public: true });
  const [body] = h.sent;
  assert.deepEqual(body.traits, ['gamer']);
  assert.deepEqual(body.traits, Traits.earnedIds(h.store.peek().traits));
  assert.ok(!JSON.stringify(body).includes('1200'), 'no minutes');
});

test('a choice on its sheet counts as answered, and an older file has never been asked', () => {
  const m = Model.normalize({ bit: { seed: SEED, number: 7, born: born.born, sig: 'x' } });
  assert.equal(m.prefs.siteAsked, false);
  assert.equal(Model.setShown(m, false).model.prefs.siteAsked, true, 'Hide on a Bit not shown is an answer too');
  assert.equal(Model.setShown(Model.setShown(m, true).model, true), null);
  assert.equal(Model.setPrefs(m, { siteAsked: 'yes' }).error, 'bad_value');
});

// A Bit shown by a Xenon from before traits went never sent any: its page waits for them.
test('a shown Bit sends its traits once after start, then only when it earns one; a failure waits', async (t) => {
  const h = await harness(t);
  await h.store.update((m) => ({ model: { ...m, shown: true, traits: { ...m.traits, gaming: 20 * 60 } } }));
  let answer = { ok: true };
  const publish = createPublish({ store: h.store, scopedId: async () => ID, post: async (path, body) => {
    h.sent.push(body);
    if (answer instanceof Error) throw answer;
    return answer;
  } });
  await publish.refreshTraits();
  assert.deepEqual(h.sent.map((b) => [b.refresh, b.traits]), [[true, ['gamer']]], 'the first tick after start');
  assert.equal(await publish.refreshTraits(), false);
  assert.equal(h.sent.length, 1, 'the same traits go once');
  await h.store.update((m) => ({ model: { ...m, traits: { ...m.traits, night: 10 } } }));
  await publish.refreshTraits();
  assert.deepEqual(h.sent.at(-1).traits, ['gamer', 'nightOwl'], 'a new one goes');

  answer = new Error('offline');
  await h.store.update((m) => ({ model: { ...m, traits: { ...m.traits, coding: 20 * 60 } } }));
  await publish.refreshTraits();
  await publish.refreshTraits();
  assert.equal(h.sent.length, 3, 'a failed try is not repeated every minute');

  const hidden = await harness(t);
  await hidden.store.update((m) => ({ model: { ...m, traits: { ...m.traits, gaming: 20 * 60 } } }));
  const quiet = createPublish({ store: hidden.store, scopedId: async () => ID, post: async (path, body) => { hidden.sent.push(body); return { ok: true }; } });
  assert.equal(await quiet.refreshTraits(), false);
  assert.equal(hidden.sent.length, 0, 'not shown: nothing goes');
});
