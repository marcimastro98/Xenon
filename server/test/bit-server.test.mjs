// The person's own Bit on the server (server/bit/): the file, the hatch with a
// stand-in hub, what it learns and what the routes answer. Every seed and name
// here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const Model = require('../bit/model.js');
const Traits = require('../bit/traits.js');
const Pocket = require('../bit/pocket.js');
const { normalizePrefs } = require('../bit/prefs.js');
const { createBitStore } = require('../bit/store.js');
const { createHatch, LOCAL_AFTER_MS } = require('../bit/hatch.js');
const { createRoutes } = require('../bit/handlers.js');

const SEED = '0123456789abcdef';
const NOON = new Date(2026, 11, 3, 12, 0);

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const hubSays = (answer) => async () => answer;
const born = { ok: true, seed: SEED, number: 1284, born: '2026-12-03T11:00:00.000Z', sig: 'made-up' };

test('a new egg is written once, with founder decided at that moment', async (t) => {
  const dir = tempDir(t);
  const store = createBitStore({ dataDir: dir });
  assert.equal(store.onDisk(), false);
  await store.create(true);
  await store.create(false);
  const saved = JSON.parse(readFileSync(join(dir, 'bit.json'), 'utf8'));
  assert.equal(saved.founder, true);
  assert.equal(saved.bit, null);
});

test('the hub hatches the egg: number, gift, first day', async (t) => {
  const store = createBitStore({ dataDir: tempDir(t) });
  await store.create(false);
  const hatch = createHatch({ store, scopedId: async () => 'x'.repeat(64), post: hubSays(born), now: () => NOON });
  assert.deepEqual(await hatch.hatch(), { ok: true, hatched: true });
  const v = Model.view(await store.ready(), new Date());
  assert.equal(v.number, 1284);
  assert.equal(v.local, false);
  assert.equal(v.days, 1);
  assert.equal(v.stage, 'baby');
  assert.equal(v.worn.length, 2, 'a gift at birth, and its home');
  assert.ok(v.worn.includes('hut') && v.owned.includes('hut'));
  assert.deepEqual(await hatch.hatch(), { ok: true, already: true });
});

test('without the hub the egg waits, and after three days a local Bit is born', async (t) => {
  const store = createBitStore({ dataDir: tempDir(t), now: () => NOON });
  await store.create(false);
  let at = NOON.getTime();
  let calls = 0;
  const post = async () => { calls++; throw new Error('offline'); };
  const hatch = createHatch({ store, scopedId: async () => 'id', post, now: () => new Date(at) });
  const first = await hatch.hatch();
  assert.equal(first.error, 'waiting');
  await hatch.hatch();
  assert.equal(calls, 1, 'not asked again before the retry time');
  at += LOCAL_AFTER_MS;
  assert.equal((await hatch.hatch()).hatched, true);
  const v = Model.view(await store.ready(), new Date());
  assert.equal(v.local, true);
  assert.equal(v.number, null);
  assert.match(v.seed, /^[0-9a-f]{16}$/);
});

test('a hub that says no for good: a local Bit at once, never "the internet is missing"', async (t) => {
  const store = createBitStore({ dataDir: tempDir(t), now: () => NOON });
  await store.create(false);
  const hatch = createHatch({ store, scopedId: async () => 'id', post: hubSays({ ok: false, error: 'closed' }), now: () => NOON });
  assert.equal((await hatch.hatch()).hatched, true, 'this network had its Bits this month, or the hub is paused');
  const v = Model.view(await store.ready(), new Date());
  assert.equal(v.local, true);
  assert.equal(v.number, null);
});

test('a busy hub (asked too often this hour) waits and says so, without blaming the internet', async (t) => {
  const store = createBitStore({ dataDir: tempDir(t), now: () => NOON });
  await store.create(false);
  const hatch = createHatch({ store, scopedId: async () => 'id', post: hubSays({ ok: false, error: 'rate_limited' }), now: () => NOON });
  assert.equal((await hatch.hatch()).error, 'busy');
  assert.equal((await store.ready()).bit, null);
});

test('a hub answer that is not a birth is never stored', async (t) => {
  for (const answer of [{ ok: true, seed: 'nothex', number: 3 }, { ok: true, seed: SEED, number: 0 }, { ok: false, error: 'limit' }, { ok: false, error: 'network' }, null]) {
    const store = createBitStore({ dataDir: tempDir(t), now: () => NOON });
    await store.create(false);
    const hatch = createHatch({ store, scopedId: async () => 'id', post: hubSays(answer), now: () => NOON });
    assert.equal((await hatch.hatch()).ok, false);
    assert.equal((await store.ready()).bit, null);
  }
});

test('two taps at once make one call to the hub', async (t) => {
  const store = createBitStore({ dataDir: tempDir(t) });
  await store.create(false);
  let calls = 0;
  const hatch = createHatch({ store, scopedId: async () => 'id', post: async () => { calls++; return born; } });
  await Promise.all([hatch.hatch(), hatch.hatch()]);
  assert.equal(calls, 1);
});

test('a broken file is kept aside, never written over', async (t) => {
  const dir = tempDir(t);
  writeFileSync(join(dir, 'bit.json'), '{not json');
  const store = createBitStore({ dataDir: dir, warn: () => {} });
  await store.create(false);
  const [aside] = readdirSync(dir).filter((name) => name.startsWith('bit.json.aside-'));
  assert.equal(readFileSync(join(dir, aside), 'utf8'), '{not json');
  assert.equal(JSON.parse(readFileSync(join(dir, 'bit.json'), 'utf8')).bit, null);
});

test('a file another program holds is no broken one: nothing is written over it, no egg waits, and it is read once it can be', async (t) => {
  const dir = tempDir(t);
  const first = createBitStore({ dataDir: dir });
  await first.create(false);
  await createHatch({ store: first, scopedId: async () => 'id', post: hubSays(born), now: () => NOON }).hatch();
  const kept = readFileSync(join(dir, 'bit.json'), 'utf8');
  const warned = [];
  const store = createBitStore({ dataDir: dir, warn: (msg) => warned.push(msg) });
  const held = t.mock.method(fs.promises, 'readFile', async () => { throw Object.assign(new Error('held'), { code: 'EBUSY' }); });
  await assert.rejects(store.create(true), { code: 'EBUSY' });
  assert.equal(store.peek(), null);
  const routes = createRoutes({ store, hatch: { hatch: async () => ({}) }, founder: async () => false });
  let answer;
  await routes['GET /api/bit']({}, {}, { json: (out) => { answer = out; } }, {});
  assert.deepEqual(answer, { ok: false, error: 'read_failed' }, 'the page keeps what it has');
  held.mock.restore();
  assert.deepEqual([readFileSync(join(dir, 'bit.json'), 'utf8') === kept, readdirSync(dir), warned], [true, ['bit.json'], []]);
  assert.equal((await store.ready()).bit.number, 1284);
});

test('the file read back is cleaned: broken item ids, bad seeds and names', () => {
  const m = Model.normalize({
    bit: { seed: SEED.toUpperCase(), number: 5 }, worn: ['beanie', 'not an id', 'hubHat', 'cap'], owned: ['beanie', 42, 'hubHat', '<b>'], name: 'x'.repeat(80),
  });
  assert.equal(m.bit, null);
  // 'hubHat' is no item the code knows: a hub item (items.js) whose list is not loaded yet keeps its place.
  assert.deepEqual(m.worn, ['cap', 'hubHat'], 'one item per slot, the last one wins, then the ids still unknown');
  assert.deepEqual(m.owned, ['beanie', 'hubHat']);
  assert.equal([...m.name].length, 24);
  assert.equal(Model.cleanName('mail me at someone@example.com'), '');
  assert.equal(Model.cleanName('  Pixel\u0000  the   Brave '), 'Pixel the Brave');
  // The hub's publicName list (test/bit-public.test.js): a name kept here is the one its page shows.
  // The same in other spellings: fullwidth dot, at and digits, small dot, styled letters, other digits.
  const spelt = ['example．com', 'me＠example', 'call ５５５０１２', 'bit﹒ly', '𝐰𝐰𝐰.x', 'x。com', '१२३४५'];
  for (const bad of ['me@example.com', 'https://x', 'www.example', 'example.com', 'discord.gg', 'bit.ly', 'call 5550123', ...spelt]) {
    assert.equal(Model.cleanName(bad), '', bad);
  }
  // A domain with a digit or _ after it, and one a cut at 24 characters would leave behind.
  for (const bad of ['example.com1', 'site.io_x', 'a'.repeat(20) + '.com1']) assert.equal(Model.cleanName(bad), '', bad);
  assert.equal(Model.cleanName('Mr. Bit'), 'Mr. Bit');
  assert.equal(Model.cleanName('Zo' + '́'.repeat(30)), 'Zó́́', 'a pile of combining marks keeps two');
  assert.equal(Model.cleanName('नमस्ते'), 'नमस्ते');
  assert.equal(Model.cleanName('R2-D2'), 'R2-D2');
});

test('a Bit wears only what it owns, and the founder gets the medal', () => {
  const egg = Model.normalize({ founder: true });
  assert.equal(Model.wear(egg, ['beanie']).error, 'egg');
  const { model } = Model.hatched(egg, born, NOON);
  assert.equal(Model.wear(model, ['crown']).error, 'not_owned');
  assert.ok(Model.ownedItems(model).includes('medal'));
  assert.deepEqual(Model.wear(model, ['medal']).model.worn, ['medal']);
  assert.equal(Model.wear(model, 'medal').error, 'bad_request');
});

test('days of use count once a day and move the stage', () => {
  let m = Model.hatched(Model.normalize({}), born, NOON).model;
  assert.equal(Model.countDay(m, NOON), null);
  for (let d = 1; d < 7; d++) m = Model.countDay(m, new Date(2026, 11, 3 + d, 9)).model;
  assert.equal(Model.view(m, new Date()).stage, 'young');
  assert.equal(Model.stageOf(365), 'legend');
});

test('traits: minutes add up, a night counts once per date, and only with someone there', () => {
  let c = Traits.normalizeCounts({});
  const night = new Date(2026, 11, 3, 2, 30);
  c = Traits.add(c, { gaming: true, active: false }, night);
  assert.equal(c.gaming, 1);
  assert.equal(c.night, 0, 'a dashboard on all night is not a night owl');
  c = Traits.add(c, { active: true }, night);
  c = Traits.add(c, { active: true }, new Date(2026, 11, 3, 3, 0));
  assert.equal(c.night, 1);
  c = Traits.add({ ...c, gaming: 20 * 60 - 1 }, { gaming: true }, NOON);
  assert.deepEqual(Traits.earnedItems(c), ['headset']);
  assert.ok(Model.ownedItems(Model.normalize({ traits: c })).includes('headset'));
});

test('what leaves the server: progress of each trait, never the counts', () => {
  const m = Model.hatched(Model.normalize({ traits: { gaming: 600 } }), born, NOON).model;
  const v = Model.view(m, new Date());
  assert.equal(v.traits.find((x) => x.id === 'gamer').progress, 0.5);
  assert.ok(!('gaming' in v) && !JSON.stringify(v).includes('"gaming"'));
});

// ── routes ──

function harness(t, { fresh = false, settings = {} } = {}) {
  const store = createBitStore({ dataDir: tempDir(t) });
  const hatch = createHatch({ store, scopedId: async () => 'id', post: hubSays(born) });
  let asked = null;
  const told = [];
  const routes = createRoutes({ store, hatch, founder: async (f) => { asked = f; return !f; }, settings: () => settings, changed: (b) => told.push(b) });
  const call = async (key, body) => {
    const out = [];
    const ctx = { json: (v) => out.push(v), readBody: async () => (typeof body === 'string' ? body : JSON.stringify(body ?? {})) };
    await routes[key]({}, {}, ctx, { FRESH_INSTALL: fresh });
    return out[0];
  };
  return { call, store, asked: () => asked, told: () => told };
}

test('GET /api/bit writes the egg once and tells whether it hatched', async (t) => {
  const h = harness(t, { fresh: true });
  const r = await h.call('GET /api/bit');
  assert.equal(r.ok, true);
  assert.equal(r.bit.hatched, false);
  assert.equal(r.bit.founder, false);
  assert.equal(h.asked(), true, 'the fresh start was handed to the founder test');
  assert.equal(h.store.onDisk(), true);
});

// Pump Bit drew the classic Bit on a real PC: the reader was tested on the view alone, while
// the route answers { ok, bit: view }. This runs the route's own answer through it.
test('a widget draws the hatched Bit from what GET /api/bit really answers', async (t) => {
  const h = harness(t);
  await h.call('POST /api/bit/hatch');
  const answer = JSON.parse(JSON.stringify(await h.call('GET /api/bit')));
  const window = {};
  const src = new URL('../js/custom-widget/stream-readers.js', import.meta.url);
  vm.runInNewContext(readFileSync(src, 'utf8'), { window });
  const seen = window.CustomWidgetStreamReaders.bit(answer);
  assert.equal(seen.hatched, true);
  assert.equal(seen.genes.palette, answer.bit.genes.palette);
});

test('hatch, wear and name through the routes; bad bodies are refused', async (t) => {
  const h = harness(t);
  assert.equal((await h.call('POST /api/bit/wear', { worn: [] })).error, 'egg');
  const hatched = await h.call('POST /api/bit/hatch');
  assert.equal(hatched.bit.number, 1284);
  assert.equal((await h.call('POST /api/bit/name', { name: 'Pixel' })).bit.name, 'Pixel');
  assert.equal((await h.call('POST /api/bit/name', { name: 'call 5551234567' })).error, 'bad_name');
  assert.equal((await h.call('POST /api/bit/wear', '[1,2]')).error, 'bad_request');
  assert.equal((await h.call('POST /api/bit/wear', '{oops')).error, 'bad_request');
  assert.equal((await h.call('POST /api/bit/wear', { worn: ['crown'] })).error, 'not_owned');
});

test('prefs: only known keys and values, and every change is told to all surfaces', async (t) => {
  const h = harness(t);
  const r = await h.call('POST /api/bit/prefs', { classic: true, reactions: 'few' });
  assert.equal(r.bit.everywhere, false);
  assert.equal(r.bit.reactionsPerHour, 2);
  assert.equal(h.told().length, 1);
  assert.equal((await h.call('POST /api/bit/prefs', { place: 'ceiling' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { sounds: 'yes' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { card: 'gold' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { card: 'stage' })).bit.prefs.card, 'stage');
  // The dashboard's corner is gone: a corner or both from an older surface or Deck key is the bar, and the
  // spot it was dragged to there is not kept.
  assert.equal((await h.call('POST /api/bit/prefs', { place: 'corner' })).bit.prefs.place, 'topbar');
  assert.equal((await h.call('POST /api/bit/prefs', { place: 'off' })).bit.prefs.place, 'off');
  assert.equal((await h.call('POST /api/bit/prefs', { place: 'both' })).bit.prefs.place, 'topbar');
  assert.equal(Object.hasOwn((await h.call('POST /api/bit/prefs', { spot: { x: 0.25, y: 0.1 }, roam: 'stay' })).bit.prefs, 'spot'), false);
  assert.equal((await h.call('POST /api/bit/prefs', { roam: 'fly' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { warp: 'beam' })).bit.prefs.warp, 'beam');
  assert.equal((await h.call('POST /api/bit/prefs', { warp: 'explode' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { roam: 'walk' })).bit.prefs.roam, 'walk');
  // On the desktop: the main screen, every screen in turn or off, and where along the bar it was dragged (null: its usual place).
  assert.equal((await h.call('POST /api/bit/prefs', { deskX: 0.4213 })).bit.prefs.deskX, 0.421);
  assert.equal((await h.call('POST /api/bit/prefs', { desk: 'main' })).bit.prefs.desk, 'main', 'a new Bit travels; one screen is a choice');
  assert.equal((await h.call('POST /api/bit/prefs', { desk: 'off' })).bit.prefs.desk, 'off');
  assert.equal((await h.call('POST /api/bit/prefs', { desk: 'everywhere' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { deskX: 1.5 })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { deskX: '0.5' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { deskX: null })).bit.prefs.deskX, null);
  // Dropped away from the bar, on another screen: how high (null: on the bar) and which screen ('' the main one).
  const pinned = (await h.call('POST /api/bit/prefs', { deskX: 0.3, deskY: 0.2504, deskScreen: '\\\\.\\DISPLAY6' })).bit.prefs;
  assert.deepEqual([pinned.deskX, pinned.deskY, pinned.deskScreen], [0.3, 0.25, '\\\\.\\DISPLAY6']);
  for (const bad of [{ deskY: -1 }, { deskY: '0.5' }, { deskScreen: 'a\nb' }, { deskScreen: 7 }, { deskScreen: 'x'.repeat(65) }]) {
    assert.equal((await h.call('POST /api/bit/prefs', bad)).error, 'bad_value', JSON.stringify(bad));
  }
  const back = (await h.call('POST /api/bit/prefs', { deskX: null, deskY: null, deskScreen: '' })).bit.prefs;
  assert.deepEqual([back.deskX, back.deskY, back.deskScreen], [null, null, '']);
  // The guided setup, once seen (js/bit-companion/room-setup.js): only a yes.
  assert.equal((await h.call('POST /api/bit/prefs', { setup: 'done' })).error, 'bad_value');
  assert.equal((await h.call('POST /api/bit/prefs', { setup: true })).bit.prefs.setup, true);
  await h.call('POST /api/bit/prefs', { classic: true });
  assert.equal(h.told().length, 14, 'no change, nothing told');
});

test("prefs: what a tap opens, and the pocket's own keys (known ones, once each, at most eight)", async (t) => {
  const h = harness(t);
  const first = (await h.call('POST /api/bit/prefs', { tap: 'chat' })).bit.prefs;
  assert.deepEqual([first.tap, first.keys], ['chat', []]);
  assert.equal((await h.call('POST /api/bit/prefs', { tap: 'room' })).bit.prefs.tap, 'room');
  assert.equal((await h.call('POST /api/bit/prefs', { tap: 'menu' })).error, 'bad_value');
  assert.deepEqual((await h.call('POST /api/bit/prefs', { keys: ['timer', 'dnd', 'area'] })).bit.prefs.keys, ['timer', 'dnd', 'area']);
  assert.equal((await h.call('POST /api/bit/prefs', { keys: ['timer', 'mic', 'area', 'dnd', 'shot'] })).bit.prefs.keys.length, 5, 'five: the extra is free until the hub says otherwise');
  for (const bad of [['timer', 'timer'], ['nope'], 'timer', [...Pocket.IDS.slice(0, 9)], [7], null]) {
    assert.equal((await h.call('POST /api/bit/prefs', { keys: bad })).error, 'bad_value', JSON.stringify(bad));
  }
  assert.deepEqual((await h.call('POST /api/bit/prefs', { keys: [] })).bit.prefs.keys, [], 'back to the usual four');
});

test('prefs: a tap can run one key of the pocket, a known one only', async (t) => {
  const h = harness(t);
  const set = (await h.call('POST /api/bit/prefs', { tap: 'key', tapKey: 'mic' })).bit.prefs;
  assert.deepEqual([set.tap, set.tapKey], ['key', 'mic']);
  for (const bad of ['nope', 7, null, ['mic']]) {
    assert.equal((await h.call('POST /api/bit/prefs', { tapKey: bad })).error, 'bad_value', JSON.stringify(bad));
  }
  assert.equal((await h.call('POST /api/bit/prefs', { tapKey: '' })).bit.prefs.tapKey, '', 'none: the tap opens the pocket');
  assert.equal(normalizePrefs({ tap: 'key', tapKey: 'gone-key' }).tapKey, '', 'a key an older version kept and this one lacks');
});

test('the Vitals Bit becomes the companion where it lived', async (t) => {
  const h = harness(t, { settings: { vitals: { pet: { enabled: true, position: 'topbar', sounds: true } } } });
  const r = await h.call('GET /api/bit');
  assert.deepEqual(r.bit.prefs, { place: 'topbar', reactions: 'normal', sounds: true, classic: false, pose: '', card: 'plain', roam: 'mix', warp: 'any', desk: 'all', deskX: null, deskY: null, deskScreen: '', deskScreens: [], deskSize: 'small', deskNotch: true, tap: 'pocket', tapKey: '', keys: [], setup: false, met: false, siteAsked: false, deck: true, daily: true });
  const { prefsFromVitals } = require('../bit/handlers.js');
  assert.equal(prefsFromVitals({ vitals: { pet: { enabled: false, position: 'topbar' } } }).place, 'topbar', 'no Vitals Bit: by the clock all the same');
});

test('founder: a fresh start or a birth seen days ago is not one; an old install is', async (t) => {
  const { founder } = require('../bit/index.js');
  const dir = tempDir(t);
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(await founder(true, dir, now), false);
  assert.equal(await founder(false, dir, now), true, 'no record: older than the version ping');
  writeFileSync(join(dir, 'version-ping.json'), JSON.stringify({ born: 'known', first: '2026-12-09' }));
  assert.equal(await founder(false, dir, now), false);
  writeFileSync(join(dir, 'version-ping.json'), JSON.stringify({ born: 'known', first: '2026-11-01' }));
  assert.equal(await founder(false, dir, now), true);
  require('../bit/index.js').stop();
});

test('a backup carries a hatched Bit and gives the same one back; an egg travels as nothing', async (t) => {
  const { createBitBackup } = require('../bit/backup.js');
  const from = createBitStore({ dataDir: tempDir(t) });
  await from.create(true);
  assert.equal(await createBitBackup({ store: from }).save(), null);
  await from.update((m) => Model.hatched(m, born, NOON));
  await from.update((m) => Model.rename(m, 'Pixel'));
  const section = JSON.parse(JSON.stringify(await createBitBackup({ store: from }).save()));
  const to = createBitStore({ dataDir: tempDir(t) });
  await createBitBackup({ store: to }).restore(section);
  const v = Model.view(await to.ready(), new Date());
  assert.equal(v.seed, SEED);
  assert.equal(v.name, 'Pixel');
  assert.equal(v.founder, true);
  assert.equal(to.onDisk(), true);
  await assert.rejects(createBitBackup({ store: to }).restore({ bit: { seed: 'x' } }), /bit_shape/);
});

test('the engine puts the Bit in the backup and gives it back', async () => {
  const { engineSource } = await import('./engine-source.mjs');
  const server = engineSource();
  assert.match(server, /bit: await part\('bit', \(\) => require\('\.\/bit\/index\.js'\)\.backup\.save\(\), null\)/);
  assert.match(server, /if \(d\.bit && typeof d\.bit === 'object'\) await apply\('bit', \(\) => require\('\.\/bit\/index\.js'\)\.backup\.restore\(d\.bit\)\);/);
});
