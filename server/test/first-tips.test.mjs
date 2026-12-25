// What Xenon can do, one tip at a time over a new install's first weeks (js/first-run/tips.js), on the
// real inbox (ai/bit-messages.js): never two waiting, never one day after the other, never a thing the
// person already found or this PC cannot do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const { createBitMessages } = createRequire(import.meta.url)('../ai/bit-messages.js');
const CODE = readFileSync(new URL('../js/first-run/tips.js', import.meta.url), 'utf8');
const DAY = 86400000;
const START = new Date(2026, 11, 1, 12).getTime(); // the first run's day

function pc(t, { native = true, more = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-tips-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const clock = { now: START };
  const disk = []; // what the inbox is writing: a load is over when it is
  const track = (promise) => { disk.push(promise); return promise; };
  const idle = async () => { for (let i = 0; i < 10; i++) { await Promise.all(disk); await new Promise((r) => setImmediate(r)); } };
  const inbox = createBitMessages({ file: path.join(dir, 'm.json'), now: () => clock.now, settings: () => ({ firstRunDay: '2026-12-01' }), log: { warn() {} } });
  const { document } = makeDom();
  const did = [];
  const has = { guiding: true, paired: false, fps: true, down: false, key: 'Alt+Shift+X', bit: { hatched: true, prefs: { place: 'topbar', desk: 'all', roam: 'mix' } } };
  const seen = ['edit'];
  const kinds = {};
  const listeners = {};
  const intervals = [];
  const ctx = {
    document, console, SERVER: '', JSON, Promise,
    Date: class extends Date { static now() { return clock.now; } },
    t: (key) => (key === 'tip_key_text' ? 'Press {key} now. Then look.' : key),
    makeEl: (tag, cls) => Object.assign(document.createElement(tag), { className: cls }),
    setInterval: (fn, ms) => intervals.push({ fn, ms }),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    __XENON_NATIVE__: native, __XENON_NATIVE_CAPS__: { bitDesk: true },
    hubSettings: { usageMode: 'dashboard', editGuide: 'on' },
    XenonStartupCards: { whenReady: (fn) => fn(), usageHistory: () => ({ firstRunDay: '2026-12-01' }) },
    EditDashboard: { guiding: () => has.guiding },
    FirstWidget: { show: () => did.push('guide') },
    XenonHints: { seen: async () => seen, once: async (id, show) => { if (seen.includes(id) || show() === false) return false; seen.push(id); return true; } },
    XenonUsageMarks: { uses: {
      phone: async () => (has.paired ? null : { label: 'phone label', run: async () => { did.push('phone'); return null; } }),
      fps: async () => (has.fps ? { label: 'fps label', run: async () => ({ done: 'placed', undo: () => did.push('undo') }) } : null),
    } },
    CommunityGallery: { open: () => did.push('store') },
    BitApp: { state: () => has.bit },
    BitSheet: { open: () => did.push('room') },
    XenonToast: { show: (o) => did.push(o) },
    BitMessages: {
      kind: (name, parts) => { kinds[name] = parts; },
      firstLine: (text) => text.split('. ')[0],
      told: () => track(has.down ? Promise.resolve(null) : inbox.view().then((v) => v.messages)),
      file: (messages, live) => track(inbox.post({ messages, live })),
    },
    fetch: async (url, opts) => { if (opts.method === 'POST') did.push(url); return { ok: true, json: async () => ({ menuKey: has.key }) }; },
    ...more,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const load = async () => { vm.runInContext(CODE, ctx); await idle(); };
  const waiting = async () => (await inbox.view()).next?.id || null;
  // A day at the PC: the page loads, the card of the day is shown, and closed unless ignored.
  const day = async (n, { close = true } = {}) => {
    clock.now = START + n * DAY;
    await load();
    const id = await waiting();
    if (id) { await inbox.shown(id); if (close) await inbox.read(id); }
    return id;
  };
  const press = async (id) => {
    const go = kinds.tip.extra(null, null, () => did.push('closed'), { id });
    await idle();
    if (!go.hidden) go.click();
    await idle();
    return go;
  };
  return { settle: idle, ctx, clock, inbox, has, seen, kinds, listeners, intervals, did, load, waiting, day, press };
}

test('one every two days, in order, from the day after the first run', async (t) => {
  const p = pc(t);
  const got = {};
  for (let n = 0; n <= 14; n++) { const id = await p.day(n); if (id) got[n] = id; }
  assert.deepEqual(got, { 1: 'tip:widget', 3: 'tip:phone', 5: 'tip:store', 7: 'tip:fps', 9: 'tip:bit', 11: 'tip:key' });
});

test('one that was ignored does not come back, and the next one still comes', async (t) => {
  const p = pc(t);
  assert.equal(await p.day(1, { close: false }), 'tip:widget');
  assert.equal(await p.day(3), 'tip:phone', 'the next takes its place');
  assert.equal(await p.day(4), null, 'the ignored one has expired: not even as an old card');
  assert.equal(await p.day(5), 'tip:store');
});

test('what the person did meanwhile is never told, even when it was already waiting', async (t) => {
  const p = pc(t);
  p.has.guiding = false;
  p.clock.now = START + DAY;
  await p.load();
  assert.equal(await p.waiting(), 'tip:phone');
  p.has.paired = true;
  p.listeners['xenon-usage-mark']({ detail: 'start.store' });
  await p.load();
  assert.equal(await p.waiting(), 'tip:fps');
  p.has.fps = false;
  p.has.bit.prefs.desk = 'off';
  await p.load();
  const { next } = await p.inbox.view();
  assert.deepEqual([next.id, next.body], ['tip:bit', 'tip_bit_text'], '"only on the dashboard" is an answer of its birth: its room is still to find');
  p.has.bit.prefs.roam = 'stay';
  await p.load();
  assert.equal(await p.waiting(), 'tip:key', 'its room was found already');
  p.has.key = '';
  await p.load();
  assert.equal(await p.waiting(), null);
});

test('the guide is offered again only after it was shown', async (t) => {
  const p = pc(t);
  p.seen.length = 0;
  assert.equal(await p.day(1), 'tip:phone');
});

test('an install that updates never gets one, however new its first day looks', async (t) => {
  const p = pc(t);
  p.ctx.hubSettings.editGuide = '';
  assert.equal(await p.day(1), null);
  p.ctx.hubSettings.editGuide = 'done';
  assert.equal(await p.day(2), 'tip:widget', 'their first widget is placed, or not: the guide says which');
});

test('the inbox not answering is not "nothing told": nothing is taken back or filed', async (t) => {
  const p = pc(t);
  assert.equal(await p.day(1, { close: false }), 'tip:widget');
  p.has.down = true;
  p.clock.now += 3600000;
  await p.load();
  p.has.down = false;
  assert.equal((await p.inbox.view()).messages[0].id, 'tip:widget');
});

test('turned off, or done from elsewhere, the one still waiting goes at once', async (t) => {
  const p = pc(t);
  p.has.guiding = false;
  p.has.paired = true;
  p.clock.now = START + DAY;
  await p.load();
  assert.equal(await p.waiting(), 'tip:store');
  await p.listeners['xenon-usage-mark']({ detail: 'start.store' });
  await p.settle();
  assert.equal(await p.waiting(), 'tip:fps');
  await p.kinds.tip.off().run();
  assert.equal(await p.waiting(), null);
});

test('the last one does not outlive the three weeks, and a phone sees none', async (t) => {
  const p = pc(t);
  p.clock.now = START + 21 * DAY;
  await p.load();
  assert.equal(await p.waiting(), 'tip:widget');
  assert.equal((await p.inbox.view('phone')).next, null);
  p.clock.now += DAY;
  assert.equal(await p.waiting(), null);
});

test('none in "widgets only", after the first weeks, or once they are turned off', async (t) => {
  const widgets = pc(t);
  widgets.ctx.hubSettings.usageMode = 'widgets';
  assert.equal(await widgets.day(1), null);
  assert.equal(await pc(t).day(22), null);
  const off = pc(t);
  await off.day(1);
  await off.kinds.tip.off().run();
  assert.ok(off.seen.includes('tips-off'));
  assert.equal(await off.day(3), null);
});

test('in a browser nothing speaks of what only the app does', async (t) => {
  const p = pc(t, { native: false });
  Object.assign(p.has, { guiding: false, paired: true, fps: false });
  p.seen.push('tip-store');
  p.clock.now = START + DAY;
  await p.load();
  const { next } = await p.inbox.view();
  assert.deepEqual([next.id, next.body], ['tip:bit', 'tip_bit_text'], 'its room, without the desktop');
  p.has.bit.prefs.roam = 'stay';
  await p.load();
  assert.equal(await p.waiting(), null, 'no key over other apps');
});

test('its button does it, says how it went, and is not there when it was done meanwhile', async (t) => {
  const p = pc(t);
  await p.load();
  for (const [id, want] of [['tip:widget', 'guide'], ['tip:phone', 'phone'], ['tip:store', 'store'], ['tip:bit', 'room'], ['tip:key', '/screen-menu']]) {
    p.did.length = 0;
    await p.press(id);
    assert.deepEqual(p.did, ['closed', want], id);
  }
  p.did.length = 0;
  await p.press('tip:fps');
  const toast = p.did[1];
  assert.deepEqual([toast.type, toast.message], ['success', 'placed']);
  toast.actions[0].onClick();
  assert.equal(p.did.at(-1), 'undo');
  p.has.paired = true;
  p.did.length = 0;
  assert.equal((await p.press('tip:phone')).hidden, true);
  for (const id of ['tip:nope', 'tip:constructor', 'tip:__proto__']) assert.equal((await p.press(id)).hidden, true, id);
  assert.deepEqual(p.did, []);
});

test('a dashboard that stays open for weeks looks again by itself', async (t) => {
  const p = pc(t);
  await p.load();
  assert.equal(p.intervals.length, 1);
  p.clock.now = START + DAY;
  await p.intervals[0].fn();
  assert.equal(await p.waiting(), 'tip:widget');
});
