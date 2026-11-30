// The Store's news as the engine decides them (server/store-drops/): what counts as news, the
// one main drop, the reader behind the page and the menu, and the address.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rules = require('../store-drops/drop-rules.js');
const { createDrops } = require('../store-drops/engine-drops.js');
const { createRead } = require('../store-drops/routes.js');
const cat = require('../store-catalog/community-catalog.js');

const NOW = Date.parse('2026-11-27T12:00:00Z');
const DAY = 24 * 3600 * 1000;
const day = (ago) => new Date(NOW - ago * DAY).toISOString().slice(0, 10);
const pack = (id, extra = {}) => ({ id, name: id.toUpperCase(), supportersOnly: true, addedAt: day(2), ...extra });
const limited = (id, extra = {}, lim = {}) => pack(id, { supportersOnly: false, limited: { dropId: id + '-drop', fulfillment: 'hub', total: 50, claimed: 10, ...lim }, ...extra });
const ids = (list) => list.map((d) => d.id);

test('news is a paid creation of the last 30 days that this PC does not have', () => {
  const entries = [
    pack('fresh'),
    pack('old', { addedAt: day(31) }),
    pack('free', { supportersOnly: false }),
    pack('locked', { supportersOnly: false, locked: true }),
    pack('over', { activeUntil: new Date(NOW - 1000).toISOString() }),
    pack('tomorrow', { addedAt: day(-3) }),
    pack('Bad Id'),
    null,
  ];
  assert.deepEqual(ids(rules.select(entries, { now: NOW })).sort(), ['fresh', 'locked']);
});

test('a limited edition is news while copies are left and the hub keeps it open', () => {
  const entries = [limited('open'), limited('gone', {}, { claimed: 50 }), limited('closed', {}, { active: false }), limited('none', {}, { total: 0 })];
  assert.deepEqual(ids(rules.select(entries, { now: NOW })), ['open']);
  // The hub's live stock wins over the published numbers.
  assert.deepEqual(rules.select(entries, { now: NOW, live: { 'open-drop': { left: 0, soldOut: true } } }), []);
  const [one] = rules.select(entries, { now: NOW, live: { 'open-drop': { total: 50, claimed: 47, left: 3 } } });
  assert.deepEqual([one.tier, one.left, one.total], ['limited', 3, 50]);
});

test('what this PC already has is not news', () => {
  const entries = [pack('bought'), limited('numbered'), pack('widget', { pkgId: 'com.example.clock' }), pack('other')];
  const installs = [{ source: 'catalog', sourceId: 'bought' }, { source: 'catalog', sourceId: 'numbered-drop-17' }, { source: 'file', sourceId: 'other' }];
  assert.deepEqual(ids(rules.select(entries, { now: NOW, installs, pkgIds: ['com.example.clock'] })), ['other']);
  assert.deepEqual(ids(rules.select(entries, { now: NOW, installs: 'broken' })).sort(), ['bought', 'numbered', 'other', 'widget']);
});

test('limited editions are told first, then the newest; the wire shape names no code', () => {
  const entries = [pack('a', { addedAt: day(5) }), pack('b', { addedAt: day(1), sparks: 300, code: 'SECRET' }), limited('c', { addedAt: day(9) })];
  const out = rules.select(entries, { now: NOW });
  assert.deepEqual(ids(out), ['c', 'b', 'a']);
  assert.deepEqual(out[1], { id: 'b', name: 'B', description: '', tier: 'supporters', sparks: 300, addedAt: day(1), main: false });
});

test('the news carries its Store paper and ink, only when both are checked hex and text reads on them', () => {
  const [one] = rules.select([pack('p', { preview: { bg: '#f6f7f1', text: '#1d2320', accent: '#6b2a8c' } })], { now: NOW });
  assert.deepEqual(one.paper, { bg: '#f6f7f1', text: '#1d2320' });
  const paper = (preview) => rules.select([pack('q', { preview })], { now: NOW })[0].paper;
  assert.equal(paper({ bg: '#fff', text: '#000' }), undefined, 'short hex is left to the Store');
  assert.equal(paper({ bg: '#f6f7f1' }), undefined, 'one colour alone says nothing about what can be read');
  assert.equal(paper({ bg: 'red;x', text: '#000000' }), undefined);
  assert.equal(paper({ bg: '#777777', text: '#888888' }), undefined, 'grey on grey would not read');
  assert.equal(paper(null), undefined);
});

test('the main drop is the featured one, for 14 days, on a PC installed before it came out', () => {
  const main = (extra) => rules.select([pack('m', { featured: 'main', ...extra }), pack('n')], { now: NOW, installedDay: day(20) });
  assert.deepEqual(main({}).map((d) => d.main), [true, false]);
  assert.deepEqual(main({ featured: 'on' }).map((d) => d.main), [false, false]);
  assert.deepEqual(main({ addedAt: day(15) }).map((d) => d.main), [false, false], 'after 14 days it is a card like the others');
  const newPc = rules.select([pack('m', { featured: 'main', addedAt: day(5) })], { now: NOW, installedDay: day(1) });
  assert.equal(newPc[0].main, false, 'a PC installed after the drop is not stopped for it');
  const sameDay = rules.select([pack('m', { featured: 'main', addedAt: day(1) })], { now: NOW, installedDay: day(1) });
  assert.equal(sameDay[0].main, true);
  const noDay = rules.select([pack('m', { featured: 'main' })], { now: NOW, installedDay: '' });
  assert.equal(noDay[0].main, true, 'an install older than the field was there before');
  const two = rules.select([pack('m1', { featured: 'main', addedAt: day(3) }), pack('m2', { featured: 'main', addedAt: day(1) })], { now: NOW });
  assert.deepEqual(two.filter((d) => d.main).map((d) => d.id), ['m2'], 'never two');
});

const reader = (over = {}) => {
  const asked = { stock: [] };
  const read = createDrops({
    catalog: async () => ({ ok: true, entries: [pack('a'), limited('b'), pack('c')] }),
    stock: async (list) => { asked.stock.push(list); return { ok: true, drops: {} }; },
    settings: () => ({ contentInstalls: [], firstRunDay: day(40) }),
    readIds: async () => new Set(['drop:a']),
    now: () => NOW,
    ...over,
  });
  return { read, asked };
};

test('the reader counts what Bit has not been read yet, and asks the hub for the live stock', async () => {
  const { read, asked } = reader();
  const out = await read();
  assert.deepEqual([out.ok, ids(out.drops), out.unread], [true, ['b', 'a', 'c'], 2]);
  assert.deepEqual(asked.stock, [['b-drop']]);
  assert.deepEqual(ids((await read(['x'])).drops), ['b', 'a', 'c']);
});

test('the switch off means no news at all; no catalog means not known', async () => {
  const off = reader({ settings: () => ({ monthlyDrops: false }), catalog: async () => { throw new Error('must not be asked'); } });
  assert.deepEqual(await off.read(), { ok: true, drops: [], unread: 0 });
  assert.equal(await reader({ catalog: async () => ({ ok: false, entries: [] }) }).read(), null);
  const noHub = reader({ stock: async () => { throw new Error('offline'); }, readIds: async () => { throw new Error('unreadable'); } });
  assert.equal((await noHub.read()).unread, 3, 'the published numbers stand, and nothing counts as read');
});

test('the address cleans the widget list and never throws at the page', async () => {
  const seen = { pkgs: null };
  const answer = createRead({
    read: async (pkgs) => { seen.pkgs = pkgs; return { ok: true, drops: [], unread: 0 }; },
  });
  const call = async (fn, query) => { let out; await fn({}, {}, { json: (x) => { out = x; }, urlObj: new URL('http://x/api/community/drops' + query) }); return out; };
  assert.deepEqual(await call(answer, '?pkgs=com.example.clock,../etc,UPPER,a'), { ok: true, drops: [], unread: 0 });
  assert.deepEqual(seen.pkgs, ['com.example.clock', 'a']);
  const broken = createRead({ read: async () => { throw new Error('boom'); } });
  assert.deepEqual(await call(broken, ''), { ok: false, drops: [], unread: 0 });
  const unknown = createRead({ read: async () => null });
  assert.deepEqual(await call(unknown, ''), { ok: false, drops: [], unread: 0 });
});

// ── The catalog, once its refresh has landed ──
const resp = (list) => ({ notModified: false, text: JSON.stringify({ entries: list.map((id) => ({ id, kind: 'theme', name: id, code: 'abc' })) }), etag: list.join('-') });

beforeEach(() => { cat._resetCache(); cat._setFetcher(null); });

test('a decision waits for the refresh a stale catalog started, and gets the new list', async () => {
  const answers = [resp(['a']), resp(['a', 'b'])];
  let calls = 0;
  cat._setFetcher(async () => answers[Math.min(calls++, 1)]);
  await cat.fetchCatalog();
  cat._expireCache();
  assert.deepEqual((await cat.fetchVisibleCatalog(false)).entries.map((e) => e.id), ['a'], 'the Store itself still opens on the kept copy');
  cat._expireCache();
  assert.deepEqual((await cat.fetchSettledCatalog()).entries.map((e) => e.id), ['a', 'b']);
});

test('a refresh that fails leaves the last good copy, and a fresh catalog asks nobody', async () => {
  let calls = 0;
  cat._setFetcher(async () => { if (calls++) throw new Error('offline'); return resp(['a']); });
  await cat.fetchCatalog();
  assert.deepEqual((await cat.fetchSettledCatalog()).entries.map((e) => e.id), ['a']);
  assert.equal(calls, 1);
  cat._expireCache();
  const out = await cat.fetchSettledCatalog();
  assert.deepEqual([out.ok, out.entries.map((e) => e.id)], [true, ['a']]);
});

test('the reader says which news Bit has already been read', async () => {
  const out = await reader().read();
  assert.deepEqual(out.drops.map((d) => [d.id, d.read === true]), [['b', false], ['a', true], ['c', false]]);
});
