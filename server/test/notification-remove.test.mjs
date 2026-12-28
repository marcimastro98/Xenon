// Taking notifications off Xenon's list: by hand (a swipe, the X, Clear all) and by age. What is removed
// must not come back when the reader seeds the feed again from the PC's notification center.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const wn = require('../notification-open/winnotif.js');
const removal = require('../notification-open/feed-removal.js');
const { parse } = require('../notification-open/routes-remove.js');
const { hub } = require('../settings/current.js');
const { notifWatch } = require('../notification-open/winnotif-state.js');
const { normalizeWindowsNotifications } = require('../settings/normalize-notifications.js');

const HOUR = 3600000;
const dir = mkdtempSync(path.join(os.tmpdir(), 'xenon-notif-'));
const file = path.join(dir, 'removed.json');
const before = hub.settings;
let told = 0;

const line = (obj) => wn._handleLine(JSON.stringify(obj));
const toast = (id, at, app = 'Mail') => ({ id, app, aumid: '', title: `t${id}`, body: 'secret words', at });
const titles = () => wn.getFeed().map((it) => it.title);
const idOf = (title) => wn.getFeed().find((it) => it.title === title).id;
const keep = (keepHours) => { hub.settings = { windowsNotifications: { enabled: true, keepHours } }; };

beforeEach(() => {
  rmSync(file, { force: true });
  removal._resetForTest();
  keep(0);
  wn.init({ isExcluded: () => false, onItem: () => {}, onFeed: () => { told += 1; } });
  line({ event: 'seed', items: [] });
  told = 0;
});
after(() => {
  clearTimeout(notifWatch.expiryTimer);
  notifWatch.expiryTimer = null;
  hub.settings = before;
  rmSync(dir, { recursive: true, force: true });
});

test('one removed is gone, and stays gone after a new seed and after a restart of Xenon', async () => {
  const now = Date.now();
  const center = [toast(3, now - 1000), toast(2, now - 2000), toast(1, now - 3000)];
  line({ event: 'seed', items: center });
  assert.equal(await removal.remove([idOf('t2')], { file }), true);
  assert.deepEqual(titles(), ['t3', 't1']);
  line({ event: 'seed', items: center });
  assert.deepEqual(titles(), ['t3', 't1'], 'the dashboard was opened again');
  removal._resetForTest();
  await removal.load(file);
  line({ event: 'seed', items: center });
  assert.deepEqual(titles(), ['t3', 't1'], 'Xenon was started again');
});

test('clear all takes the older ones the feed had no room for too, and lets new ones in', async () => {
  const now = Date.now();
  const center = Array.from({ length: 40 }, (_, i) => toast(40 - i, now - (i + 1) * 1000));
  line({ event: 'seed', items: center });
  assert.equal(titles().length, 30);
  await removal.remove(wn.getFeed().map((it) => it.id), { all: true, file });
  assert.deepEqual(titles(), []);
  line({ event: 'notification', item: toast(41, now) });
  assert.deepEqual(titles(), ['t41']);
  line({ event: 'seed', items: [toast(41, now), ...center] });
  assert.deepEqual(titles(), ['t41']);
});

test('one that arrived while the others were being cleared is kept', async () => {
  const now = Date.now();
  line({ event: 'seed', items: [toast(1, now - 5000)] });
  const shown = wn.getFeed().map((it) => it.id);
  line({ event: 'notification', item: toast(2, now) });
  await removal.remove(shown, { all: true, file });
  assert.deepEqual(titles(), ['t2']);
});

test('the file says nothing of the notifications, and a broken one counts as none', async () => {
  line({ event: 'seed', items: [toast(1, Date.now(), 'Private Chat')] });
  await removal.remove([idOf('t1')], { file });
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /Private|secret|t1/);
  assert.match(text, /^\{"clearedAt":0,"keys":\["[0-9a-f]{16}"\]\}\n$/);
  writeFileSync(file, '{ broken');
  removal._resetForTest();
  const { warn } = console;
  console.warn = () => {};
  try { await assert.doesNotReject(removal.load(file)); } finally { console.warn = warn; }
  assert.deepEqual(removal.normalize({ clearedAt: 'x', keys: ['../a', 5, 'a'.repeat(16)] }), { clearedAt: 0, keys: ['a'.repeat(16)] });
  assert.equal(removal.normalize({ keys: Array(500).fill('b'.repeat(16)) }).keys.length, 200);
});

test('removing one that is not there changes and writes nothing', async () => {
  assert.equal(await removal.remove([999999], { file }), false);
  assert.equal(existsSync(file), false);
});

test('with a time chosen the old ones go, on a seed, on a save and by themselves', () => {
  const now = Date.now();
  const center = [toast(2, now - 10 * 60000), toast(1, now - 2 * HOUR)];
  line({ event: 'seed', items: center });
  assert.deepEqual(titles(), ['t2', 't1'], 'never is the default');
  assert.equal(notifWatch.expiryTimer, null, 'and it costs no timer');
  told = 0;
  keep(1);
  wn.applyExclusions();
  assert.deepEqual(titles(), ['t2']);
  assert.equal(told, 1);
  line({ event: 'seed', items: center });
  assert.deepEqual(titles(), ['t2']);
  assert.ok(notifWatch.expiryTimer, 'the next one is waited for');
  notifWatch.items[0].at = now - HOUR;
  notifWatch.expiryTimer._onTimeout();
  assert.deepEqual(titles(), []);
  assert.equal(notifWatch.expiryTimer, null);
});

test('stopping the reader stops the wait', () => {
  keep(8);
  line({ event: 'seed', items: [toast(1, Date.now())] });
  assert.ok(notifWatch.expiryTimer);
  require('../notification-open/winnotif-control.js')._stopChild();
  assert.equal(notifWatch.expiryTimer, null);
});

test('only a list of ids is taken', () => {
  assert.deepEqual(parse('{"ids":[1,2]}'), { ids: [1, 2], all: false });
  assert.deepEqual(parse('{"ids":[1],"all":true}'), { ids: [1], all: true });
  for (const bad of ['', 'null', '[]', '{}', '{"ids":[]}', '{"ids":["1"]}', '{"ids":[1.5]}', '{"ids":[-1]}', `{"ids":[${Array(31).fill(1)}]}`]) assert.equal(parse(bad), null, bad);
});

test('the time to keep them is one of the offered ones, or never', () => {
  for (const ok of [0, 1, 8, 24]) assert.equal(normalizeWindowsNotifications({ keepHours: ok }).keepHours, ok);
  for (const bad of [undefined, null, '8', 2, -1, NaN]) assert.equal(normalizeWindowsNotifications({ keepHours: bad }).keepHours, 0);
});
