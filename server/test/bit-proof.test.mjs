// A bought or a supporter's item on the Bit's public page (server/bit/proof.js): what the app asks the
// hub, what it keeps, what goes out and what never does. Every seed, key and id here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const wardrobe = require('../shared/src/bit-wardrobe.js');
const Model = require('../bit/model.js');
const { createBitStore } = require('../bit/store.js');
const { createProofs } = require('../bit/proof.js');
const { createPublish } = require('../bit/publish.js');
const { createBitBackup } = require('../bit/backup.js');
wardrobe.addItems(require('./fixtures/bit-hub-items.json'));

const SEED = '0123456789abcdef';
const ID = 'b'.repeat(64);
const gift = Model.birthGift(SEED);
const crown = wardrobe.item('crown');
const shop = wardrobe.ITEMS.find((it) => it.source === 'shop' && it.id !== gift && it.slot !== crown.slot);
const hash = (text) => createHash('sha256').update(text).digest('hex');
const serial = (it) => hash(`made-up|${wardrobe.entryOf(it)}`);
const CROWN = { ok: true, proof: 'c'.repeat(64) };
const SHOP = { ok: true, proof: 'd'.repeat(64) };

async function harness(t, worn) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-proof-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const store = createBitStore({ dataDir: dir });
  const now = new Date();
  const egg = Model.normalize({ eggAt: '2026-01-01T00:00:00.000Z' });
  const birth = { seed: SEED, number: 7, born: now.toISOString(), sig: 'made-up' };
  await store.update(() => ({ model: { ...Model.hatched(egg, birth, now).model, owned: [gift, crown.id, shop.id], worn } }));
  const asked = [];
  const answers = { [crown.id]: CROWN, [shop.id]: SHOP };
  const ask = async (o) => {
    asked.push(o);
    const out = answers[o.entryId === wardrobe.entryOf(crown) ? crown.id : shop.id];
    if (out instanceof Error) throw out;
    return out;
  };
  const sent = [];
  const clock = { at: 1_000_000 };
  const proofs = createProofs({ store, ask, serialOf: async (entryId) => hash(`made-up|${entryId}`), now: () => clock.at });
  const publish = createPublish({ store, scopedId: async () => ID, post: async (_p, body) => { sent.push(body); return { ok: true }; }, proofs });
  return { store, clock, asked, answers, sent, publish, proofs, file: () => readFileSync(join(dir, 'bit.json'), 'utf8') };
}

test('each item goes with this PC\'s serial and the hub\'s signature, asked once', async (t) => {
  const h = await harness(t, [crown.id, shop.id]);
  await h.publish.set(true);
  const right = { [crown.id]: `${serial(crown)}.${CROWN.proof}`, [shop.id]: `${serial(shop)}.${SHOP.proof}` };
  assert.deepEqual(h.sent[0].proofs, right);
  assert.deepEqual(h.asked, [crown, shop].map((it) => ({ entryId: wardrobe.entryOf(it), serial: serial(it) })), 'nothing about the Bit goes with it');
  await h.publish.refresh();
  assert.equal(h.asked.length, 2, 'the second page asks nothing');
  assert.deepEqual(h.sent[1].proofs, right);
  assert.equal(Model.view(h.store.peek(), new Date()).proofs, undefined, 'the signatures never go to a screen');
  assert.deepEqual(Model.normalize(JSON.parse(h.file())).proofs, { of: ID, items: { [crown.id]: CROWN.proof, [shop.id]: SHOP.proof } }, 'and they are read back');
});

test('the item it hatched with and a free one ask nothing; the Bit kept private neither', async (t) => {
  const h = await harness(t, [gift]);
  await h.publish.set(true);
  assert.equal(h.asked.length, 0);
  assert.equal('proofs' in h.sent[0], false);
  await h.store.update((m) => ({ model: { ...m, worn: [crown.id] } }));
  await h.publish.set(false);
  assert.equal(h.asked.length, 0);
});

test('a refusal waits an hour, no network or a busy hub only the next change; the page goes up either way', async (t) => {
  const h = await harness(t, [crown.id, shop.id]);
  h.answers[crown.id] = { ok: false, error: 'not_owner' };
  h.answers[shop.id] = new Error('offline');
  assert.equal((await h.publish.set(true)).ok, true);
  assert.equal('proofs' in h.sent[0], false);
  h.answers[shop.id] = SHOP;
  await h.publish.refresh();
  assert.deepEqual(h.asked.map((o) => o.entryId), [crown, shop, shop].map((it) => wardrobe.entryOf(it)));
  assert.deepEqual(Object.keys(h.sent[1].proofs), [shop.id]);
  // It was unlocked on this PC meanwhile.
  h.clock.at += 60 * 60 * 1000;
  h.answers[crown.id] = { ok: false, error: 'unavailable' };
  await h.publish.refresh();
  h.answers[crown.id] = CROWN;
  await h.publish.refresh();
  assert.deepEqual(Object.keys(h.sent[3].proofs).sort(), [crown.id, shop.id].sort());
});

test('a backup carries neither the signatures nor the id they are for, and a restored one brings none', async (t) => {
  const h = await harness(t, [crown.id]);
  await h.publish.set(true);
  assert.ok(h.file().includes(ID), 'kept on this PC');
  const backup = createBitBackup({ store: h.store });
  const section = await backup.save();
  const text = JSON.stringify(section);
  assert.ok(!text.includes(ID) && !text.includes(CROWN.proof), text);
  assert.equal('proofs' in section, false);
  assert.deepEqual(section.worn, [crown.id], 'the Bit itself is all there');
  await backup.restore({ ...section, proofs: { of: 'c'.repeat(64), items: { [crown.id]: 'a'.repeat(64) } } });
  assert.deepEqual(h.store.peek().proofs, { of: '', items: {} });
});

test('signatures of another install are not used, and a broken file gives none', () => {
  const kept = Model.normalize({ proofs: { of: ID, items: { crown: 'a'.repeat(64), later: 'b'.repeat(64), '../x': 'a'.repeat(64), topHat: 'short' } } });
  assert.deepEqual(kept.proofs.items, { crown: 'a'.repeat(64), later: 'b'.repeat(64) }, 'one not known yet too');
  assert.deepEqual(Model.proofsOf(kept, 'c'.repeat(64)), {});
  assert.deepEqual(Model.normalize({ proofs: 'x' }).proofs, { of: '', items: {} });
});

test('an answer that is no signature is not sent, and a file that cannot be written still lets the page go up', async (t) => {
  const h = await harness(t, [crown.id]);
  for (const proof of [undefined, '', 'short', 7]) {
    h.answers[crown.id] = { ok: true, proof };
    assert.equal((await h.publish.set(true)).ok, true);
    assert.equal(h.sent.some((b) => 'proofs' in b), false, String(proof));
  }
  h.answers[crown.id] = CROWN;
  t.mock.method(console, 'warn', () => {});
  t.mock.method(h.store, 'update', async () => { throw new Error('disk full'); });
  await h.publish.refresh();
  assert.deepEqual(h.sent.at(-1).proofs, { [crown.id]: `${serial(crown)}.${CROWN.proof}` });
  assert.equal(console.warn.mock.callCount(), 1);
});
