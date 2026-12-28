// The one thing Bit tells a day (server/bit-daily/): the days it counts, the facts worth a sentence, which one is
// told and when, and what its button does. Every number, title and program here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Log = require('../bit-daily/log.js');
const { KINDS, factsOf } = require('../bit-daily/facts.js');
const { REST_DAYS, rested, choose } = require('../bit-daily/choose.js');
const { createReadings } = require('../bit-daily/readings.js');
const { createKeepsakes } = require('../bit-daily/keepsakes.js');
const { createDaysStore, FILE } = require('../bit-daily/store.js');
const { createDoes } = require('../bit-daily/does.js');
const { createDaily, IDS } = require('../bit-daily/daily.js');

const GB = 1024 ** 3;
const NOW = new Date(2026, 11, 28, 18, 30);
const at = (back, hour = 12, minute = 0) => new Date(2026, 11, 28 - back, hour, minute);
const day = (back, values = {}) => ({ d: Log.dayFrom(NOW, -back), on: 0, game: 0, code: 0, late: 0, cpu: 0, gpu: 0, ...values });
const days = (from, to, values) => Array.from({ length: from - to + 1 }, (_, i) => day(from - i, values));
const only = (kind, known) => factsOf({ days: [], now: NOW, read: {}, ...known }, [kind])[0] || null;

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-bit-daily-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a minute is counted where it belongs, and a day older than the log is dropped', () => {
  const facts = { active: true, gaming: true, coding: false, temps: { cpu: 71.6, gpu: null } };
  let log = Log.addMinute([day(Log.KEEP_DAYS + 3, { on: 5 }), day(1, { on: 9 })], facts, at(0, 2));
  log = Log.addMinute(log, { ...facts, gaming: false, coding: true, temps: { cpu: 64, gpu: 300 } }, at(0, 9));
  assert.deepEqual(log, [day(1, { on: 9 }), day(0, { on: 2, game: 1, code: 1, late: 1, cpu: 72 })]);
  assert.equal(Log.addMinute([], { active: false, gaming: false, coding: true }, NOW)[0].code, 0, 'code left on screen by nobody');
});

test('the saved days are checked one by one', () => {
  const out = Log.normalizeDays([{ d: '2026-12-27', on: '12', game: -4, code: 1e9, cpu: 900, gpu: 65.4 }, { d: 'yesterday', on: 3 }, null, { d: '2026-12-01' }]);
  assert.deepEqual(out.map((d) => d.d), ['2026-12-01', '2026-12-27']);
  assert.deepEqual(out[1], { d: '2026-12-27', on: 12, game: 0, code: 1440, late: 0, cpu: 0, gpu: 65 });
});

test('days between two dates never lose one to a clock change', () => {
  assert.equal(Log.daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(Log.daysBetween('2026-03-28', '2026-03-30'), 2);
});

test('hours of play: a week, its nights, and the week before', () => {
  const log = [...days(16, 8, { on: 60, game: 30 }), ...days(7, 1, { on: 120, game: 80, late: 0 })];
  log.at(-1).late = 20;
  log.at(-3).late = 7;
  log.at(-4).late = 2;
  const f = only('games', { days: log });
  assert.deepEqual(f.vars, { minutes: 560, since: false, nights: 2, diff: 350 });
  assert.equal(only('games', { days: days(16, 1, { game: 20 }) }), null, 'under three hours there is nothing to say');
});

test('in the first days the hours are said since Bit is here, and never compared', () => {
  assert.equal(only('games', { days: days(2, 1, { game: 200 }) }), null, 'two days are too few');
  assert.deepEqual(only('games', { days: days(3, 1, { game: 100 }) }).vars, { minutes: 300, since: true, nights: 0, diff: 0 });
  assert.equal(only('games', { days: days(9, 1, { game: 100 }) }).vars.diff, 0, 'half a week before is no comparison');
});

test('hours at the PC count from ten in a week', () => {
  assert.deepEqual(only('pc', { days: days(8, 1, { on: 160 }) }).vars, { minutes: 1120, since: false });
  assert.equal(only('pc', { days: days(8, 1, { on: 60 }) }), null);
});

test('hotter than usual: the part that rose most, only against enough days', () => {
  const log = [...days(8, 2, { cpu: 70, gpu: 60 }), day(1, { cpu: 80, gpu: 78 })];
  assert.deepEqual(only('hot', { days: log }).vars, { part: 'gpu', temp: 78, diff: 18 });
  assert.equal(only('hot', { days: [...days(4, 2, { cpu: 60 }), day(1, { cpu: 90 })] }), null, 'three days are not "usual"');
  assert.equal(only('hot', { days: [...days(8, 2, { cpu: 40 }), day(1, { cpu: 60 })] }), null, 'warm is not hot');
  assert.equal(only('hot', { days: days(9, 2, { cpu: 90 }) }), null, 'the PC was off yesterday');
});

test('what is read becomes a fact only past its threshold', () => {
  assert.equal(only('space', { read: { disk: { safe: 4 * GB } } }), null);
  assert.deepEqual(only('space', { read: { disk: { safe: 38 * GB } } }), { kind: 'space', score: 52 + 38 * 0.7, vars: { bytes: 38 * GB }, can: 'disk' });
  assert.equal(only('full', { read: { disk: { safe: 0, daysToFull: null } } }), null);
  assert.deepEqual(only('full', { read: { disk: { daysToFull: 9.4, drive: 'C:' } } }).vars, { days: 9, drive: 'C:' });
  assert.equal(only('memory', { read: { memory: { app: 'editor', mb: 2000, pct: 40 } } }), null);
  assert.equal(only('memory', { read: { memory: { app: 'browser', mb: 9000, pct: 28 } } }).vars.app, 'browser');
  assert.equal(only('fps', { read: { fps: { game: 'somegame', fps: 90, pct: -8 } } }), null);
  assert.equal(only('fps', { read: { fps: { game: 'somegame', fps: 71.4, pct: -20.6 } } }).vars.pct, -21);
  assert.equal(only('quiet', { read: { fans: true } }).can, 'quiet');
});

const HOUR_MS = 3600e3;
const ago = (days) => NOW.getTime() - days * 24 * HOUR_MS;
const game = (id, name, over = {}) => ({ id, name, bytes: 40 * GB, playedAt: 0, installedAt: ago(90), ...over });

test('the games on this PC: how many nobody opened, one left for months, each named once before any twice', () => {
  const never = [game('1', 'Paper Lantern'), game('2', 'Copper Tide')];
  const f = only('unplayed', { read: { games: { never, left: [] } } });
  assert.deepEqual(f, { kind: 'unplayed', score: 78, vars: { count: 2, game: 'Paper Lantern' }, can: 'play', ref: '1' });
  const told = [{ kind: 'unplayed', vars: { game: 'Paper Lantern' } }, { kind: 'forgotten', vars: { game: 'Copper Tide' } }];
  assert.equal(only('unplayed', { told, read: { games: { never, left: [] } } }).ref, '2');
  assert.equal(only('unplayed', { told: [...told, { kind: 'unplayed', vars: { game: 'Copper Tide' } }], read: { games: { never, left: [] } } }).ref, '1', 'all named: from the first again');
  assert.equal(only('unplayed', { read: { games: { never: [], left: [] } } }), null);
  const left = [game('3', 'Night Harbor', { playedAt: ago(400) })];
  assert.deepEqual(only('forgotten', { read: { games: { never: [], left } } }).vars, { game: 'Night Harbor', days: 400, bytes: 40 * GB });
  assert.equal(only('forgotten', { read: { games: null } }), null, 'no Steam here');
});

test('this day in another year, the oldest file and how long the account is here: no path, no file name', () => {
  const lane = { years: 2, game: 'Paper Lantern', shots: true, paths: ['/somewhere/a.jpg'] };
  assert.deepEqual(only('back', { read: { back: lane } }), { kind: 'back', score: 92, vars: { years: 2, game: 'Paper Lantern', shots: true }, can: 'look' });
  assert.equal(only('back', { read: { back: null } }), null);
  assert.deepEqual(only('oldest', { read: { oldest: new Date(2009, 2, 14).getTime() } }), { kind: 'oldest', score: 84, vars: { year: 2009 }, can: 'reveal' });
  assert.equal(only('oldest', { read: { oldest: 0 } }), null);
  assert.deepEqual(only('met', { read: { met: ago(1200) } }).vars, { days: 1200 });
  assert.equal(only('met', { read: { met: ago(20) } }), null);
});

test('a kind rests after it was told, longer when nobody opened it, and never twice in a row', () => {
  const told = (back, kind, open = true) => ({ d: Log.dayFrom(NOW, -back), kind, open });
  const today = Log.dayFrom(NOW, 0);
  assert.deepEqual(rested(['fps', 'hot'], [], today), ['fps', 'hot']);
  assert.deepEqual(rested(['fps', 'hot'], [told(3, 'fps'), told(1, 'hot')], today), ['fps']);
  assert.deepEqual(rested(['fps'], [told(30, 'fps')], today), [], 'the last one told, however long ago');
  const ignored = [told(9, 'fps', false), told(4, 'fps', false), told(1, 'space')];
  assert.deepEqual(rested(['fps'], ignored, today), []);
  assert.deepEqual(rested(['fps'], [told(20, 'fps', false), told(9, 'fps', false), told(1, 'space')], today), ['fps']);
  assert.deepEqual(Object.keys(REST_DAYS).sort(), [...KINDS].sort());
  assert.equal(choose([]), null);
  assert.equal(choose([{ kind: 'a', score: 1 }, { kind: 'b', score: 3 }, { kind: 'c', score: 3 }]).kind, 'b');
});

const none = {
  disk: () => null, sessions: () => null, processes: async () => null, game: () => '', fans: async () => null, account: async () => 0,
  steam: { library: async () => null, memories: async () => [] }, keepsakes: async () => ({ oldest: null, pictures: [] }),
};

test('the readings: only what the kinds need, and a broken one costs its own fact', async () => {
  const asked = [];
  let root = { i: 4, path: 'C:\\', drive: 'C:', label: 'System' };
  const disk = {
    status: async () => { asked.push('disk'); return { index: { on: true, ready: true }, roots: [root] }; },
    overview: async (i) => ({ ok: true, i, categories: { temp: { bytes: 6 * GB, count: 1 }, installers: { bytes: 50 * GB, count: 2 } }, insights: { forecast: { state: 'filling', daysToFull: 40 } } }),
  };
  const warned = [];
  const read = createReadings({ ...none, disk: () => disk, processes: async () => { throw new Error('gone'); }, account: async () => 7, warn: (m) => warned.push(m) });
  assert.deepEqual(await read(['met'], NOW), { met: 7 });
  assert.deepEqual(asked, [], 'the drive is not read for a kind that rests');
  assert.deepEqual(await read(['full', 'memory'], NOW), { disk: { safe: 6 * GB, daysToFull: 40, drive: 'C:' } });
  assert.match(warned[0], /memory could not be read: gone/);
  root = { i: 0, path: '/Users/someone', drive: '/', label: 'Macintosh HD' };
  assert.equal((await read(['full'], NOW)).disk.drive, 'Macintosh HD', 'a drive with no letter goes by its name');
});

test('a drive whose index is not ready yet says nothing', async () => {
  const disk = { status: async () => ({ index: { on: true, ready: true, building: true }, roots: [{ i: 0, path: '/' }] }), overview: async () => assert.fail('not asked') };
  assert.deepEqual(await createReadings({ ...none, disk: () => disk })(['space'], NOW), { disk: null });
});

test('memory: the biggest program somebody can do something about', async () => {
  const now = { totalMB: 32000, usedMB: 20000, apps: [{ n: 'Memory Compression', c: 0, m: 15000 }, { n: 'mygame.exe', c: 9, m: 12000 }, { n: 'browser.exe', c: 3, m: 9600 }] };
  const read = createReadings({ ...none, processes: async () => now, game: () => 'mygame' });
  assert.deepEqual((await read(['memory'], NOW)).memory, { app: 'browser.exe', mb: 9600, pct: 30 });
});

test('FPS: the last game against the time before, both long enough and recent', async () => {
  const session = (over) => ({ game: 'somegame', end: NOW.getTime() - 3600e3, durationS: 1800, avgFps: 60, ...over });
  const pct = async (latest, previous) => (await createReadings({ ...none, sessions: () => ({ compare: () => ({ latest, previous }) }) })(['fps'], NOW)).fps?.pct;
  assert.equal(await pct(session({ avgFps: 75 }), session({})), 25);
  assert.equal(await pct(session({ avgFps: 75 }), null), undefined);
  assert.equal(await pct(session({ avgFps: 75, durationS: 90 }), session({})), undefined);
  assert.equal(await pct(session({ avgFps: 75, end: NOW.getTime() - 3 * 86400e3 }), session({})), undefined);
});

test('the games: never opened only where Steam keeps dates and they are here for days, left only when big and old', async () => {
  const games = [
    game('1', 'Small and new'), game('2', 'Huge and new', { bytes: 90 * GB }), game('3', 'Installed yesterday', { installedAt: ago(1) }),
    game('4', 'Unknown install', { installedAt: 0 }), game('5', 'Left long ago', { playedAt: ago(900) }), game('6', 'Left', { playedAt: ago(200) }),
    game('7', 'Played last month', { playedAt: ago(30) }), game('8', 'Left but tiny', { playedAt: ago(900), bytes: GB / 2 }),
  ];
  const read = (dated) => createReadings({ ...none, steam: { ...none.steam, library: async () => ({ games, dated }) } })(['unplayed'], NOW);
  const ids = ({ games: g }) => [g.never.map((x) => x.id), g.left.map((x) => x.id)];
  assert.deepEqual(ids(await read(true)), [['2', '1'], ['5', '6']]);
  assert.equal((await read(false)).games, null);
});

test('this day in other years: the screenshots of a game with a name first, the pictures saved only without any', async () => {
  const shot = (year, name, file) => ({ year, game: name, path: file });
  const steam = (list) => ({ ...none.steam, memories: async () => list });
  const keepsakes = async () => ({ oldest: { path: '/x/letter.doc', at: 5 }, pictures: [{ year: 2019, path: '/p/2.png' }, { year: 2019, path: '/p/1.png' }, { year: 2024, path: '/p/3.png' }] });
  const back = async (list) => (await createReadings({ ...none, keepsakes, steam: steam(list) })(['back'], NOW)).back;
  assert.deepEqual(await back([shot(2023, '', '/s/9.jpg'), shot(2023, '', '/s/8.jpg'), shot(2025, 'Paper Lantern', '/s/1.jpg')]),
    { years: 1, game: 'Paper Lantern', shots: true, paths: ['/s/1.jpg'] });
  assert.deepEqual(await back([]), { years: 7, game: '', shots: false, paths: ['/p/1.png', '/p/2.png'] });
  assert.equal((await createReadings(none)(['back'], NOW)).back, null);
  assert.equal((await createReadings({ ...none, keepsakes })(['oldest'], NOW)).oldest, 5);
});

test('the look at old files: the oldest of their own, the pictures of this day, once a day and only where it may', async (t) => {
  const home = tempDir(t);
  const put = (file, when, bytes = 60 * 1024) => {
    const full = join(home, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, Buffer.alloc(bytes));
    utimesSync(full, when, when);
    return full;
  };
  const photo = put('pictures/2009/trip.jpg', new Date(2009, 2, 14, 10));
  put('downloads/kit/manual.doc', new Date(1998, 5, 1));
  put('pictures/empty-clock.jpg', new Date(1980, 0, 1));
  put('documents/tiny.doc', new Date(2003, 1, 1), 900);
  put('documents/node_modules/old.jpg', new Date(2004, 1, 1));
  put('documents/readme.txt', new Date(2001, 1, 1));
  const same = put('downloads/screenshot.png', new Date(2021, 11, 28, 9));
  put('desktop/today.png', new Date(2026, 11, 28, 8));
  put('desktop/icon.png', new Date(2021, 11, 28, 9), 2000);
  let may = false;
  let asked = 0;
  const keepsakes = createKeepsakes({ folder: async (kind) => { asked += 1; return join(home, kind); }, allowed: () => may });
  assert.deepEqual(await keepsakes(NOW), { oldest: null, pictures: [] });
  assert.equal(asked, 0, 'where the system would ask the person first, nothing is looked at');
  may = true;
  const [a, b] = await Promise.all([keepsakes(NOW), keepsakes(at(0, 23))]);
  assert.deepEqual(a, { oldest: { path: photo, at: new Date(2009, 2, 14, 10).getTime() }, pictures: [{ year: 2021, path: same }] });
  assert.equal(a, b);
  assert.equal(asked, 5, 'one look for the whole day');
  let clock = 0;
  const slow = createKeepsakes({ folder: async (kind) => join(home, kind), allowed: () => true, clock: () => (clock += 9000) });
  assert.equal((await slow(NOW)).oldest, null, 'stopped half way it does not say which is the oldest');
});

test('the fans are offered only while Xenon drives them in a mode that is not a choice for noise', async () => {
  const fans = async (m) => (await createReadings({ ...none, fans: async () => m })(['quiet'], NOW)).fans;
  assert.equal(await fans({ drive: 'on', mode: 'auto' }), true);
  assert.equal(await fans({ drive: 'on', mode: 'cool' }), false);
  assert.equal(await fans({ drive: 'shadow', mode: 'auto' }), false);
  assert.equal(await fans(null), false);
});

const NO_DOES = { airflow: null, start: async () => {}, reveal: () => {}, hand: () => [], pictures: async () => [], oldest: async () => '' };

test('the buttons: a game starts, the pictures come as ids, the oldest file is shown in its folder', async () => {
  const did = [];
  let paths = ['/s/1.jpg', '/s/2.jpg', '/s/3.jpg', '/s/4.jpg', '/s/5.jpg'];
  let file = '/p/old.doc';
  const does = createDoes({
    airflow: null, start: async (id) => { did.push('start ' + id); }, reveal: (p) => { did.push('reveal ' + p); },
    hand: (list) => list.map((p) => 'id of ' + p), pictures: async () => paths, oldest: async () => file,
  });
  assert.deepEqual(await does.play.run({ ref: '101' }), { ok: true });
  assert.deepEqual(await does.look.run(), { ok: true, pics: ['id of /s/1.jpg', 'id of /s/3.jpg', 'id of /s/5.jpg'] });
  assert.deepEqual(await does.reveal.run(), { ok: true });
  assert.deepEqual(did, ['start 101', 'reveal /p/old.doc']);
  paths = [];
  file = '';
  assert.deepEqual(await does.look.run(), { ok: false, error: 'not_found' });
  assert.deepEqual(await does.reveal.run(), { ok: false, error: 'not_found' });
});

test('the button of the fans goes one mode quieter and back to the one there was', async () => {
  const asked = [];
  const airflow = { store: { ready: async () => ({ mode: 'balanced' }) }, actions: { run: async (a) => { asked.push(a.mode); return { ok: true, mode: a.mode }; } } };
  const does = createDoes({ ...NO_DOES, airflow });
  const out = await does.quiet.run();
  assert.deepEqual(out, { ok: true, undo: 'balanced' });
  await does.quiet.undo({ undo: out.undo });
  assert.deepEqual(asked, ['quiet', 'balanced']);
});

// The engine around it: its clock, what every screen heard and what was counted.
function rig(t, { read = async () => ({ met: ago(500) }), does = {} } = {}) {
  const dataDir = tempDir(t);
  const seen = { told: [], counted: [], reads: 0 };
  const clock = { now: at(0, 9) };
  const store = createDaysStore({ dataDir });
  const daily = createDaily({
    store, does, clock: () => clock.now,
    read: async (kinds, now) => { seen.reads += 1; return read(kinds, now); },
    tell: (view) => seen.told.push(view), count: (id) => seen.counted.push(id),
  });
  const here = { active: true, idleKnown: true, gaming: false, coding: false, open: true, temps: { cpu: null, gpu: null } };
  async function minutes(n, facts = {}, bit = {}) {
    for (let i = 0; i < n; i++) {
      await daily.minute({ ...here, ...facts }, { on: true, born: '2026-12-01T10:00:00.000Z', ...bit });
      clock.now = new Date(clock.now.getTime() + 60000);
    }
  }
  return { daily, store, seen, clock, minutes, file: join(dataDir, FILE) };
}

test('it speaks once a day, after ten minutes with somebody there, and every screen hears it', async (t) => {
  const { daily, seen, minutes, clock, file } = rig(t);
  await minutes(9);
  assert.equal(daily.view(), null);
  await minutes(1);
  assert.deepEqual(seen.told, [{ day: '2026-12-28', kind: 'met', vars: { days: 499 }, can: '', open: false, did: false, undo: false, until: new Date(2026, 11, 29).getTime() }]);
  assert.deepEqual(seen.counted, ['bit.day.met.told']);
  await minutes(60);
  assert.equal(seen.reads, 1, 'nothing more is read that day');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).told.length, 1);
  clock.now = at(-1, 0, 1);
  await minutes(1);
  assert.equal(seen.told.at(-1), null, "yesterday's comes down at midnight");
  assert.equal(daily.view(), null);
});

test('it waits: nobody at the PC, no screen, a game', async (t) => {
  const { seen, minutes } = rig(t);
  await minutes(30, { active: false });
  await minutes(30, { open: false });
  await minutes(30, { gaming: true });
  assert.equal(seen.reads, 0);
  await minutes(1);
  assert.equal(seen.told.length, 1, 'then at the first good minute');
});

test('on the day it was born it looks around a little longer first', async (t) => {
  const { seen, minutes } = rig(t);
  const born = { born: at(0, 8).toISOString() };
  await minutes(14, {}, born);
  assert.equal(seen.reads, 0);
  await minutes(1, {}, born);
  assert.equal(seen.told.length, 1);
});

test('where the PC cannot say whether somebody is there, an open screen is enough', async (t) => {
  const { seen, minutes } = rig(t);
  await minutes(10, { active: false, idleKnown: false });
  assert.equal(seen.told.length, 1);
});

test('nothing worth saying: it says nothing and looks again half an hour later', async (t) => {
  let met = ago(3);
  const { seen, minutes } = rig(t, { read: async () => ({ met }) });
  await minutes(10);
  assert.deepEqual([seen.reads, seen.told.length], [1, 0]);
  await minutes(29);
  assert.equal(seen.reads, 1);
  met = ago(300);
  await minutes(1);
  assert.deepEqual([seen.reads, seen.told.length], [2, 1]);
});

test('one odd reading of a sensor is not the peak of the day', async (t) => {
  const { store, minutes } = rig(t);
  await minutes(1, { temps: { cpu: 60, gpu: 50 } });
  await minutes(1, { temps: { cpu: 99, gpu: 52 } });
  await minutes(1, { temps: { cpu: 61, gpu: null } });
  assert.deepEqual([store.peek().days[0].cpu, store.peek().days[0].gpu], [61, 50]);
});

test('what the person does with it is counted once, and one screen shows the line', async (t) => {
  const { daily, seen, minutes } = rig(t);
  assert.deepEqual(await daily.did('open'), { ok: false, error: 'nothing_today' });
  await minutes(10);
  assert.deepEqual(await daily.did('show'), { ok: true, first: true });
  assert.deepEqual(await daily.did('show'), { ok: true, first: false });
  await daily.did('open');
  await daily.did('open');
  await daily.did('why');
  assert.deepEqual(seen.counted, ['bit.day.met.told', 'bit.day.met.open', 'bit.day.met.why']);
  assert.equal(seen.told.length, 2, 'the others hear it was read, once');
  assert.equal(daily.view().open, true);
  assert.equal((await daily.did('go')).error, 'bad_request', 'no button on this one');
});

test('its button does what was kept, can be taken back, and a failure changes nothing', async (t) => {
  const ran = [];
  const does = { quiet: { run: async () => { ran.push('quiet'); return { ok: true, undo: 'auto' }; }, undo: async (x) => { ran.push(x.undo); return { ok: true }; } } };
  const { daily, seen, minutes } = rig(t, { read: async () => ({ fans: true }), does });
  await minutes(10);
  const out = await daily.did('go');
  assert.equal(out.ok, true);
  assert.deepEqual([out.today.did, out.today.undo], [true, true]);
  assert.deepEqual(await daily.did('go'), { ok: false, error: 'bad_request', today: out.today }, 'done already');
  assert.equal((await daily.did('undo')).today.did, false);
  assert.deepEqual(ran, ['quiet', 'auto']);
  does.quiet.run = async () => ({ ok: false, error: 'airflow_off' });
  const failed = await daily.did('go');
  assert.deepEqual([failed.ok, failed.error, failed.today.did], [false, 'airflow_off', false]);
  assert.deepEqual(seen.counted, ['bit.day.quiet.told', 'bit.day.quiet.go']);
});

test('a button that opens a screen stays there to be pressed again', async (t) => {
  const { daily, seen, minutes } = rig(t, { read: async () => ({ disk: { safe: 20 * GB } }), does: { disk: { run: async () => ({ ok: true, open: 'disk' }) } } });
  await minutes(10);
  for (let i = 0; i < 2; i++) {
    const out = await daily.did('go');
    assert.deepEqual([out.ok, out.open, out.today.did], [true, 'disk', false]);
  }
  assert.deepEqual(seen.counted, ['bit.day.space.told', 'bit.day.space.go']);
});

test('pictures it shows stay there to be seen again, and a phone starts no game', async (t) => {
  const does = {
    look: { run: async () => ({ ok: true, pics: ['r1', 'r2'] }) },
    play: { run: async () => ({ ok: true }) },
  };
  const back = rig(t, { read: async () => ({ back: { years: 1, game: '', shots: false, paths: ['/p/1.png'] } }), does });
  await back.minutes(10);
  const out = await back.daily.did('go', true);
  assert.deepEqual([out.ok, out.pics, out.today.did], [true, ['r1', 'r2'], false]);
  const kept = readFileSync(back.file, 'utf8');
  assert.doesNotMatch(kept, /1\.png|r1/, 'where the pictures are is written nowhere');
  const left = rig(t, { read: async () => ({ games: { never: [game('101', 'Paper Lantern')], left: [] } }), does });
  await left.minutes(10);
  assert.equal('ref' in left.daily.view(), false);
  assert.deepEqual([(await left.daily.did('go', true)).error, left.daily.view().did], ['pc_only', false]);
  assert.equal((await left.daily.did('go')).today.did, true);
});

test('switched off, what it counted is deleted and the screens let go of it', async (t) => {
  const { daily, seen, minutes, file } = rig(t);
  await minutes(10);
  assert.equal(existsSync(file), true);
  await minutes(3, {}, { on: false });
  assert.equal(existsSync(file), false);
  assert.equal(daily.view(), null);
  assert.equal(seen.told.at(-1), null);
  assert.deepEqual(seen.counted.filter((id) => id === 'bit.day.off'), ['bit.day.off']);
});

test('a restart finds the day as it was left; a broken file starts again', async (t) => {
  const { store, file, minutes, daily } = rig(t);
  await minutes(12);
  await daily.did('open');
  await store.flush();
  const again = createDaysStore({ dataDir: join(file, '..') });
  await again.ready();
  assert.deepEqual(again.peek(), store.peek());
  writeFileSync(file, '{"told": [{"d": "2026-12-28", "kind": "made-up"}], "days": 7}');
  const broken = createDaysStore({ dataDir: join(file, '..') });
  await broken.ready();
  assert.deepEqual(broken.peek(), { v: 1, days: [], told: [] });
});

test('a file another program holds loses no day: it is read once it can be', async (t) => {
  const { store, file, minutes } = rig(t);
  await minutes(12);
  await store.flush();
  const again = createDaysStore({ dataDir: join(file, '..') });
  const held = t.mock.method(fs.promises, 'readFile', async () => { throw Object.assign(new Error('held'), { code: 'EBUSY' }); });
  await assert.rejects(again.ready(), { code: 'EBUSY' });
  assert.equal(again.peek(), null);
  held.mock.restore();
  await again.ready();
  assert.deepEqual(again.peek(), store.peek());
});

test('a page that asked while the file was held hears today\'s thing once it can be read', async (t) => {
  const { store, minutes, daily, file } = rig(t);
  await minutes(12);
  await store.flush();
  const told = [];
  const again = createDaily({ store: createDaysStore({ dataDir: join(file, '..') }), read: {}, does: {}, tell: (today) => told.push(today?.kind), count: () => {}, clock: () => new Date(2026, 11, 28, 10, 30) });
  await again.minute({ active: false, gaming: false, temps: {} }, { on: true, born: '2026-01-01T00:00:00Z' }, new Date(2026, 11, 28, 10, 30));
  assert.deepEqual(told, [daily.view().kind]);
  await again.minute({ active: false, gaming: false, temps: {} }, { on: true, born: '2026-01-01T00:00:00Z' }, new Date(2026, 11, 28, 10, 31));
  assert.equal(told.length, 1);
});

test('every count it may make is on its list', () => {
  assert.equal(new Set(IDS).size, 1 + KINDS.length * 4);
  assert.ok(IDS.includes('bit.day.space.go') && IDS.includes('bit.day.off'));
});

test('two screens pressing its button together are one press', async (t) => {
  let runs = 0;
  const does = { play: { run: async () => { runs += 1; await new Promise((r) => setTimeout(r, 5)); return { ok: true }; } } };
  const { daily, seen, minutes } = rig(t, { read: async () => ({ games: { never: [game('101', 'Paper Lantern')], left: [] } }), does });
  await minutes(10);
  const both = await Promise.all([daily.did('go'), daily.did('go')]);
  assert.deepEqual(both.map((o) => [o.ok, o.today.did]), [[true, true], [true, true]]);
  assert.equal(runs, 1);
  assert.deepEqual(seen.counted.filter((id) => id.endsWith('.go')), ['bit.day.unplayed.go']);
});

test('it never speaks to an empty room, however long somebody was there in the morning', async (t) => {
  const { seen, minutes } = rig(t);
  await minutes(12, { open: false });
  await minutes(60, { active: false });
  assert.equal(seen.told.length, 0);
  await minutes(1);
  assert.equal(seen.told.length, 1);
});

test('switched off while it chooses, it tells nothing and leaves nothing', async (t) => {
  let answer;
  const { daily, seen, minutes, file } = rig(t, { read: () => new Promise((r) => { answer = r; }) });
  await minutes(9);
  const tenth = minutes(1);
  await new Promise((r) => setTimeout(r, 5));
  await minutes(1, {}, { on: false });
  answer({ met: ago(500) });
  await tenth;
  assert.equal(daily.view(), null);
  assert.equal(seen.told.filter(Boolean).length, 0);
  assert.equal(existsSync(file), false);
});

test('a file that cannot be read does not outlive its switch', async (t) => {
  for (const body of ['{broken', '[]', '{"told":[{"d":"2026-12-28","kind":"made-up"}]}']) {
    const { minutes, file, seen } = rig(t);
    writeFileSync(file, body);
    await minutes(2, {}, { on: false });
    assert.equal(existsSync(file), false, body);
    assert.deepEqual(seen.counted, []);
  }
});

test('switched off while its button works or while it is being written, no file comes back', async (t) => {
  let finish;
  const does = { play: { run: () => new Promise((r) => { finish = () => r({ ok: true }); }) } };
  const { daily, store, minutes, file } = rig(t, { read: async () => ({ games: { never: [game('101', 'Paper Lantern')], left: [] } }), does });
  await minutes(10);
  const pressed = daily.did('go');
  while (!finish) await new Promise((r) => setTimeout(r, 1));
  await minutes(1, {}, { on: false });
  finish();
  await pressed;
  assert.equal(existsSync(file), false);
  store.setDays([{ d: '2026-12-28', min: 1 }]);
  await Promise.all([store.flush(), store.clear()]);
  assert.equal(existsSync(file), false);
});

test('thousands of pictures copied on one day are no memory, and do not hold the engine', async (t) => {
  const dir = tempDir(t);
  const when = new Date(2021, 11, 28, 9);
  for (let i = 0; i < 3000; i++) { const f = join(dir, `${i}.png`); writeFileSync(f, Buffer.alloc(41 * 1024)); utimesSync(f, when, when); }
  let longest = 0; let last = performance.now();
  const beat = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 2);
  const keepsakes = createKeepsakes({ folder: async (kind) => (kind === 'pictures' ? dir : join(dir, 'none')), allowed: () => true });
  last = performance.now();
  const found = await keepsakes(NOW);
  await new Promise((r) => setTimeout(r, 5));
  clearInterval(beat);
  assert.deepEqual(found.pictures, []);
  assert.ok(longest < 150, `held for ${Math.round(longest)} ms`);
});
