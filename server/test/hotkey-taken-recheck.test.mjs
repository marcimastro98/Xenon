// A helper that holds SOME combos keeps running, so the exit path never looked
// again at the ones another app held when it started: Alt+Space stayed dead for
// the whole session after that app let it go. These run the real listener code
// from server.js against a fake helper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineSource } from './engine-source.mjs';
import { EventEmitter } from 'node:events';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const server = engineSource().replace(/\r\n/g, '\n');

function slice(from, to) {
  const start = server.indexOf(from);
  const end = server.indexOf(to, start);
  assert.ok(start > 0 && end > start, 'listener code moved: ' + from);
  return server.slice(start, end + to.length);
}

function rig(helperReady) {
  const code = [
    slice('const _hotkey = {', '\n'),
    // On this branch the pieces live in separate modules, so each is cut out on its own.
    'let _hotkeyRetryTimer = null;',
    slice('const HOTKEY_RETRY_MS', '\n}\n'),
    slice('function _scheduleHotkeyRetry(ms) {', '\n}\n'),
    slice('function _recheckTakenHotkeys() {', '\n}\n'),
    slice('function _cancelHotkeyRetry() {', '\n}\n'),
    slice('function refreshHotkeyListener() {', '  proc.unref();\n}\n'),
    slice('function wakeHotkeys() {', '\n}\n'),
    'this._hotkey = _hotkey; this.refreshHotkeyListener = refreshHotkeyListener; this.wakeHotkeys = wakeHotkeys;',
  ].join('\n');
  const timers = [];
  const spawned = [];
  const ctx = {
    _serverHubSettings: { searchSettings: { hotkeyEnabled: true, hotkeyCombo: 'alt+space' } },
    _hotkeyBindings: () => [{ slot: 'spotlight', combo: 'alt+space' }, { slot: 'menu', combo: 'ctrl+alt+shift+f7' }],
    _linuxHotkey: null,
    _shuttingDown: false,
    _widgetKeys: { setRelease() {} },
    fs: { existsSync: () => true },
    HELPER_EXE: 'helper',
    routeHotkeyIndex() {}, routeHotkeyRelease() {},
    Math, Date, Number, Array, Object, JSON, String,
    setTimeout: (fn, ms) => { const t = { fn, ms, unref() {} }; timers.push(t); return t; },
    clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
    spawn: () => {
      const p = new EventEmitter();
      p.stdout = new EventEmitter(); p.stdout.setEncoding = () => {};
      p.stdin = { end: () => setImmediate(() => p.emit('exit', 0)) };
      p.kill = () => {}; p.unref = () => {};
      spawned.push(p);
      const held = helperReady(spawned.length);
      setImmediate(() => p.stdout.emit('data', JSON.stringify({ event: 'ready', registered: held }) + '\n'));
      return p;
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  const runTimer = () => { const t = timers.shift(); assert.ok(t, 'a timer is pending'); t.fn(); return t.ms; };
  return { ctx, timers, spawned, runTimer };
}
const tick = () => new Promise((r) => setImmediate(r));

test('a combo another app held at start is looked at again, and taken once it is free', async () => {
  // First helper: Alt+Space (index 0) belongs to someone else. Second one: free.
  const r = rig((n) => (n === 1 ? [1] : [0, 1]));
  r.ctx.refreshHotkeyListener();
  await tick();
  assert.equal(r.ctx._hotkey.state, 'taken');
  assert.equal(r.ctx._hotkey.slots.menu, 'listening');
  assert.equal(r.timers.length, 1, 'a recheck is booked');
  assert.equal(r.runTimer(), 15000);
  // The new helper starts only after the old one let its combos go.
  assert.equal(r.spawned.length, 1);
  await tick(); await tick();
  assert.equal(r.spawned.length, 2);
  await tick();
  assert.equal(r.ctx._hotkey.state, 'listening');
  assert.equal(r.ctx._hotkey.slots.spotlight, 'listening');
  assert.equal(r.timers.length, 0, 'nothing more to look at');
  assert.equal(r.ctx._hotkey.takenChecks, 0);
});

test('a combo that stays taken is looked at less and less often, never faster than the cap', async () => {
  const r = rig(() => [1]);
  r.ctx.refreshHotkeyListener();
  const waits = [];
  for (let i = 0; i < 7; i++) {
    await tick();
    waits.push(r.runTimer());
    await tick(); await tick();
  }
  assert.deepEqual(waits, [15000, 30000, 60000, 120000, 240000, 300000, 300000]);
  assert.equal(r.spawned.length, 8);
});

test('no recheck when everything was free', async () => {
  const r = rig(() => [0, 1]);
  r.ctx.refreshHotkeyListener();
  await tick();
  assert.equal(r.ctx._hotkey.state, 'listening');
  assert.equal(r.timers.length, 0);
});

test('a shutdown between stopping the old helper and its exit starts no new one', async () => {
  const r = rig(() => [1]);
  r.ctx.refreshHotkeyListener();
  await tick();
  r.ctx._shuttingDown = true;
  r.runTimer();
  await tick(); await tick();
  assert.equal(r.spawned.length, 1);
});

// A first run's preset adds Deck keys right before "press the key": the table changed, and the
// new helper used to start while the old one still held Alt+Shift+X, read it as taken and left
// the key dead for 15 s.
test('a new table starts the new helper only once the old one has let its combos go', async () => {
  const r = rig(() => [0, 1, 2]);
  r.ctx.refreshHotkeyListener();
  await tick();
  const old = r.spawned[0];
  old.stdin.end = () => {};   // still holding its combos
  r.ctx._hotkeyBindings = () => [{ slot: 'spotlight', combo: 'alt+space' }, { slot: 'menu', combo: 'ctrl+alt+shift+f7' }, { slot: 'deck-0', combo: 'ctrl+shift+f12' }];
  r.ctx.refreshHotkeyListener();
  await tick(); await tick();
  assert.equal(r.spawned.length, 1, 'not while the old one holds the keys');
  r.ctx.refreshHotkeyListener();
  await tick();
  assert.equal(r.spawned.length, 1, 'a second change while it leaves starts nothing either');
  old.emit('exit', 0);
  await tick(); await tick();
  assert.equal(r.spawned.length, 2, 'one new helper, once');
  assert.deepEqual({ ...r.ctx._hotkey.slots }, { spotlight: 'listening', menu: 'listening', 'deck-0': 'listening' });
});

// A new install fetches Xenon Helper some seconds after the engine first asked for the shortcuts:
// that refresh found no helper and nothing looked again, so Alt+Shift+X could stay dead through
// the first run until something else happened to change the shortcuts.
test('shortcuts asked for before the helper arrived start the moment it does', async () => {
  const r = rig(() => [0, 1]);
  r.ctx.fs.existsSync = () => false;
  r.ctx.refreshHotkeyListener();
  assert.equal(r.ctx._hotkey.state, 'helper_missing');
  assert.equal(r.spawned.length, 0);
  r.ctx.fs.existsSync = () => true;
  r.ctx.wakeHotkeys();
  await new Promise(setImmediate);
  assert.equal(r.spawned.length, 1);
  r.ctx.wakeHotkeys();
  await new Promise(setImmediate);
  assert.equal(r.spawned.length, 1, 'a second arrival restarts nothing');
});

test('the helper arriving wakes the shortcuts', () => {
  const src = readFileSync(new URL('../updates/helper-up-to-date.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function helperArrived() {'), src.indexOf('\n}\n', src.indexOf('function helperArrived() {')));
  assert.match(body, /\bwakeHotkeys\(\);/);
});
