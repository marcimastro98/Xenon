// The idle pause and its setting (server/js/ambient/ambient-idle.js): "Pause animations when
// idle" switched off must hold whatever the order the page's scripts and its settings arrive in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../js/ambient/ambient-idle.js', import.meta.url), 'utf8');
const IDLE_MS = 60000;

// The page as the file finds it. `settings` is what settings.js holds when the file loads
// (a top-level `let` there, so a bare name here); undefined is a page without settings.js.
function page(settings) {
  const timers = new Map();
  let nextId = 1;
  const classes = new Set();
  const heard = {};
  const hear = (name, fn) => { (heard[name] ||= []).push(fn); };
  const window = { addEventListener: hear };
  const ctx = {
    window,
    document: {
      hidden: false,
      body: { offsetHeight: 0, classList: { add: (c) => classes.add(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } },
      addEventListener: hear,
      getAnimations: () => [],
    },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/140.0 Safari/537.36' },
    setTimeout: (fn, ms) => { timers.set(nextId, { fn, ms }); return nextId++; },
    clearTimeout: (id) => { timers.delete(id); },
  };
  const before = settings === undefined ? '' : `let hubSettings = ${JSON.stringify(settings)};\n`;
  vm.runInNewContext(before + SRC, ctx);
  return {
    idle: window.AmbientIdle,
    paused: () => classes.has('ambient-idle'),
    countdowns: () => [...timers.values()].filter((t) => t.ms === IDLE_MS).length,
    // A minute without input: every countdown armed so far runs out.
    wait() { for (const [id, t] of [...timers]) if (t.ms === IDLE_MS) { timers.delete(id); t.fn(); } },
    touch() { for (const fn of heard.pointerdown) fn(); },
  };
}

test('switched off before the file loads: no countdown starts and nothing pauses', () => {
  // The order a slow load gives: the settings were applied, with nobody to tell, before this file ran.
  const p = page({ idleAnimationPause: false });
  assert.equal(p.countdowns(), 0);
  p.touch();
  assert.equal(p.countdowns(), 0, 'a touch does not start one either');
  p.wait();
  assert.equal(p.paused(), false);
});

test('switched off, then on from Settings: the countdown starts from that moment', () => {
  const p = page({ idleAnimationPause: false });
  p.idle.setEnabled(true);
  assert.equal(p.countdowns(), 1);
  p.wait();
  assert.equal(p.paused(), true);
});

test('on, by the setting or with no settings on the page: the page pauses after a minute, and a touch wakes it', () => {
  for (const settings of [{ idleAnimationPause: true }, {}, undefined]) {
    const p = page(settings);
    assert.equal(p.countdowns(), 1);
    p.wait();
    assert.equal(p.paused(), true);
    p.touch();
    assert.equal(p.paused(), false);
  }
});

test('on at load, then switched off: the countdown is dropped and a paused page wakes', () => {
  const p = page({ idleAnimationPause: true });
  p.wait();
  assert.equal(p.paused(), true);
  p.idle.setEnabled(false);
  assert.equal(p.paused(), false);
  p.touch();
  assert.equal(p.countdowns(), 0);
});
