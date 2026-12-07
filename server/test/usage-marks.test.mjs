// A new install's first steps and Bit's day-3 question (server/usage-marks/).
//
// What matters: a step counts once, only in the first week of an install SEEN being born,
// only when the anonymous counts take it; the question is due once, days 2 to 6; an answer
// goes out once, with the OS and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { createMarks, START, CHECKIN_REASONS, daysBetween, osWord } = require('../usage-marks/marks.js');

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 20, 15);

function rig({ born = 'known', first = '2026-11-20', firstWeek = true, on = true, ok = true, platform = 'win32' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-marks-'));
  const r = { dir, at: T0, counted: [], sent: [], on };
  r.make = () => createMarks({
    dataDir: dir,
    record: (id) => { if (!r.on) return false; r.counted.push(id); return true; },
    birth: async () => ({ first, born, firstWeek }),
    send: async (url, body) => { r.sent.push({ url, body }); return { ok }; },
    hubBase: 'https://hub.test',
    write: async (file, data) => fs.promises.writeFile(file, data),
    now: () => r.at,
    platform,
  });
  r.marks = r.make();
  return r;
}

test('a step counts once, and a fresh process remembers it', async () => {
  const r = rig();
  assert.deepEqual(await r.marks.mark('start.store'), { ok: true, counted: true });
  assert.deepEqual(await r.marks.mark('start.store'), { ok: true, counted: false });
  assert.deepEqual(await r.make().mark('start.store'), { ok: true, counted: false });
  assert.deepEqual(r.counted, ['start.open', 'start.store'], 'the open goes in before the first step');
});

test('only the first 7 days of an install seen being born count', async () => {
  const late = rig();
  late.at = T0 + 7 * DAY;
  assert.equal((await late.marks.mark('start.settings')).counted, false);
  const lastDay = rig();
  lastDay.at = T0 + 6 * DAY;
  assert.equal((await lastDay.marks.mark('start.settings')).counted, true);
  // An old install whose state file was lost is not new.
  const unknown = rig({ born: 'unknown' });
  assert.equal((await unknown.marks.mark('start.settings')).counted, false);
  assert.equal(unknown.counted.length + late.counted.length, 0);
});

test('opening Xenon is the base: counted once, alone or with the first step', async () => {
  const r = rig();
  assert.equal((await r.marks.mark('start.open')).counted, true);
  assert.equal((await r.marks.mark('start.open')).counted, false);
  assert.equal((await r.marks.mark('start.settings')).counted, true);
  assert.deepEqual(r.counted, ['start.open', 'start.settings']);
});

test('an install born on a build that did not count its first week counts nothing', async () => {
  // Born on 5.3.1, updated on day 2: its first day's steps never went out, so none count.
  const r = rig({ firstWeek: false });
  for (const id of ['start.open', 'start.mode.dashboard', 'start.store']) assert.equal((await r.marks.mark(id)).counted, false, id);
  assert.deepEqual(r.counted, []);
  r.at = T0 + 2 * DAY;
  assert.equal((await r.marks.checkin()).due, true, 'Bit\'s question still goes to any install seen being born');
});

test('with the counts off nothing is counted or remembered, so it can count later', async () => {
  const r = rig({ on: false });
  assert.equal((await r.marks.mark('start.phone')).counted, false);
  r.on = true;
  assert.equal((await r.marks.mark('start.phone')).counted, true);
});

test('the first run\'s own widgets do not count: a widget counts after the usage answer', async () => {
  const r = rig();
  assert.equal((await r.marks.mark('start.widget')).counted, false);
  await r.marks.mark('start.mode.widgets');
  assert.equal((await r.marks.mark('start.widget')).counted, true);
  assert.deepEqual(r.counted, ['start.open', 'start.mode.widgets', 'start.widget']);
});

test('an invented step is refused; the support counts have no first-week gate', async () => {
  const r = rig({ born: 'unknown' });
  for (const bad of ['start.bit', 'start.', 'cap.screenshot', 42, undefined]) {
    assert.deepEqual(await r.marks.mark(bad), { ok: false, error: 'bad_request' }, String(bad));
  }
  assert.equal((await r.marks.mark('support.sheet')).counted, true);
  assert.equal((await r.marks.mark('support.sheet')).counted, true, 'every open counts');
  assert.deepEqual(r.counted, ['support.sheet', 'support.sheet']);
});

test('two steps at once are both kept on disk', async () => {
  const r = rig();
  await Promise.all([r.marks.mark('start.store'), r.marks.mark('start.settings'), r.marks.mark('start.phone')]);
  const saved = JSON.parse(fs.readFileSync(path.join(r.dir, 'usage-marks.json'), 'utf8'));
  assert.deepEqual(saved.marked.sort(), ['open', 'phone', 'settings', 'store']);
});

test('a broken state file reads as nothing marked', async () => {
  const r = rig();
  fs.writeFileSync(path.join(r.dir, 'usage-marks.json'), '{nope');
  assert.equal((await r.marks.mark('start.store')).counted, true);
  fs.writeFileSync(path.join(r.dir, 'usage-marks.json'), JSON.stringify({ marked: ['../x', 'store'], checkin: 'odd' }));
  const again = r.make();
  assert.equal((await again.mark('start.store')).counted, false);
  assert.equal((await again.checkin()).due, false, 'day 0 is too early');
});

test('the question is due on days 2 to 6, until it is filed', async () => {
  const r = rig();
  assert.equal((await r.marks.checkin()).due, false);
  r.at = T0 + 2 * DAY;
  assert.deepEqual(await r.marks.checkin(), { ok: true, due: true, reasons: CHECKIN_REASONS });
  await r.marks.filed();
  assert.equal((await r.make().checkin()).due, false, 'filed once, never again');
  const old = rig();
  old.at = T0 + 7 * DAY;
  assert.equal((await old.marks.checkin()).due, false);
  assert.equal((await rig({ born: 'unknown' }).marks.checkin()).due, false);
});

test('an answer goes to the hub once, with the OS and nothing else', async () => {
  const r = rig({ platform: 'darwin' });
  assert.deepEqual(await r.marks.answer('heavy'), { ok: true, sent: true });
  assert.deepEqual(await r.marks.answer('useful'), { ok: true, sent: false });
  assert.deepEqual(r.sent, [{ url: 'https://hub.test/feedback/leave', body: { ask: 'day3', reason: 'heavy', os: 'mac' } }]);
  assert.deepEqual(await r.marks.answer('<script>'), { ok: false, error: 'bad_request' });
  assert.equal((await r.make().checkin()).due, false);
});

test('Bit shows at most five answers, all on the hub\'s list', async () => {
  assert.ok(CHECKIN_REASONS.length <= 5);
  const HUB = path.resolve(import.meta.dirname, '..', '..', '..', 'xenon-supporter-hub', 'src', 'leave-feedback.js');
  if (!fs.existsSync(HUB)) return;
  const hub = await import(new URL('file:///' + HUB.replace(/\\/g, '/')).href);
  for (const r of CHECKIN_REASONS) assert.ok(hub.REASONS.includes(r), r);
  const usage = await import(new URL('file:///' + path.join(path.dirname(HUB), 'usage-features.js').replace(/\\/g, '/')).href);
  assert.deepEqual(usage.START_MILESTONES, START);
});

test('day math and OS words', () => {
  assert.equal(daysBetween('2026-11-20', '2026-11-27'), 7);
  assert.equal(daysBetween('nope', '2026-11-27'), -1);
  assert.equal(osWord('linux'), 'linux');
  assert.equal(osWord('freebsd'), '');
});

test('the routes are wired, guarded and reachable as the rules say', () => {
  const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
  assert.match(read('feature-routes.js'), /require\('\.\/usage-marks\/routes\.js'\)/);
  const { routes } = require('../usage-marks/routes.js');
  assert.deepEqual(Object.keys(routes).sort(), ['GET /api/checkin', 'POST /api/checkin/answer', 'POST /api/checkin/filed', 'POST /api/usage/mark']);
  for (const p of ['/api/usage/mark', '/api/checkin/filed', '/api/checkin/answer']) {
    assert.ok(engineSource().includes(`'${p}'`), 'CSRF list: ' + p);
    assert.ok(engineSource('server/paired/remote-access.js').includes(`'${p}'`), 'paired GET-mutator list: ' + p);
  }
});

test('the Store news counts are plain counts, and never say which drop', async () => {
  const r = rig({ born: 'unknown' });
  for (const id of ['drop.stage', 'drop.card', 'drop.open']) assert.equal((await r.marks.mark(id)).counted, true, id);
  assert.deepEqual(await r.marks.mark('drop.vanguard-50'), { ok: false, error: 'bad_request' });
  assert.deepEqual(r.counted, ['drop.stage', 'drop.card', 'drop.open']);
});

test('the things to try after "Not sure what to do with it" are two plain counts, never which one', async () => {
  const r = rig({ born: 'unknown' });
  for (const id of ['checkin.uses', 'checkin.use']) assert.equal((await r.marks.mark(id)).counted, true, id);
  assert.deepEqual(await r.marks.mark('checkin.use.fps'), { ok: false, error: 'bad_request' });
  assert.deepEqual(r.counted, ['checkin.uses', 'checkin.use']);
});
