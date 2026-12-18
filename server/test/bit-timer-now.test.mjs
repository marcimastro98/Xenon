// The timer started from Bit's pocket, seen.
//
// Reported on macOS in "widgets only": "if it starts you can't see anything". A timer from the
// pocket showed nowhere until it rang 25 minutes later. Now Bit on the desktop (or in the notch)
// gives its place to the time left now and then, and the pocket's timer key says how long is left
// and stops it. Pinned here: which timer counts, when the time left shows, how it is written, and
// that the desktop and the pocket are wired to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { soonest, phase, clock } = require('../js/bit-companion/timer-now.js');
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

const NOW = 1_000_000;
const running = (label, secs, startedAt = NOW, extra = {}) => ({ label, durationSecs: secs, status: 'running', startedAt, pausedElapsed: 0, ...extra });

test('the running countdown that ends first counts; paused, done and stopwatches do not', () => {
  const timers = [
    running('Long', 3600),
    running('Bit', 1500),
    { label: 'Paused', durationSecs: 60, status: 'paused', pausedElapsed: 10 },
    running('Watch', 0, NOW, { kind: 'stopwatch' }),
    running('Over', 10, NOW - 20000),
  ];
  assert.deepEqual(soonest(timers, NOW), { label: 'Bit', startedAt: NOW, endsAt: NOW + 1500 * 1000 });
  assert.equal(soonest([], NOW), null);
  assert.equal(soonest(null, NOW), null);
});

test('time already run before a pause is taken off', () => {
  const t = running('Bit', 300, NOW, { pausedElapsed: 100 });
  assert.equal(soonest([t], NOW).endsAt, NOW + 200 * 1000);
});

test('the time left shows at once, then a while every minute, then all through the last seconds', () => {
  const from = NOW;
  const end = NOW + 25 * 60000;
  assert.deepEqual(phase(NOW, from, end), { show: true, until: NOW + 6000 });
  assert.equal(phase(NOW + 7000, from, end).show, false);
  assert.equal(phase(NOW + 7000, from, end).until, NOW + 60000);
  assert.deepEqual(phase(NOW + 61000, from, end), { show: true, until: NOW + 65000 });
  assert.equal(phase(NOW + 66000, from, end).show, false);
  assert.deepEqual(phase(end - 9000, from, end), { show: true, until: end });
  assert.deepEqual(phase(end, from, end), { show: false, until: Infinity });
});

test('a short timer goes straight to its last seconds without a gap', () => {
  const end = NOW + 12000;
  assert.deepEqual(phase(NOW, NOW, end), { show: true, until: end - 10000 });
  assert.deepEqual(phase(end - 10000, NOW, end), { show: true, until: end });
});

test('the clock reads minutes and seconds, and hours from an hour up', () => {
  assert.equal(clock(1500), '25:00');
  assert.equal(clock(65.2), '1:06');
  assert.equal(clock(9), '0:09');
  assert.equal(clock(0), '0:00');
  assert.equal(clock(-3), '0:00');
  assert.equal(clock(3900), '1h05');
  assert.equal(clock(36000), '10h', 'ten hours up: the hours alone, inside Bit\'s 20-cell screen');
});

test('a timer started again under the same name shows at once again', (t) => {
  const { live } = require('../js/bit-companion/timer-now.js');
  let clockNow = NOW;
  t.mock.method(Date, 'now', () => clockNow);
  const w = { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: () => true, setTimeout: () => 0, clearTimeout: () => {} };
  const timer = live(w);
  timer.heard({ timers: [running('Bit', 1500, NOW)] });
  assert.ok(timer.showing(), 'heard: shown at once');
  clockNow = NOW + 10000;
  timer.heard({ timers: [running('Bit', 1500, NOW)] });
  assert.equal(timer.showing(), null, 'the same timer, ten seconds in: between two showings');
  timer.heard({ timers: [running('Bit', 1500, clockNow)] });
  assert.ok(timer.showing(), 'started again: shown at once');
});

test('only a change is told: the same timers again do not redraw the pocket and move its focus', (t) => {
  const { live } = require('../js/bit-companion/timer-now.js');
  t.mock.method(Date, 'now', () => NOW);
  let told = 0;
  const w = { CustomEvent: class { constructor(type) { this.type = type; } }, dispatchEvent: (e) => { if (e.type === 'xenon-bit-timer') told++; return true; }, setTimeout: () => 0, clearTimeout: () => {} };
  const timer = live(w);
  timer.heard({ timers: [] });
  timer.heard({ timers: [] });
  assert.equal(told, 0, 'nothing running, twice: nothing told');
  timer.heard({ timers: [running('Bit', 1500)] });
  const afterStart = told;
  assert.ok(afterStart >= 1, 'a timer started: told');
  timer.heard({ timers: [running('Bit', 1500), running('Longer', 9000)] });
  assert.equal(told, afterStart, 'another timer that ends later: the one shown is the same, nothing told');
  timer.heard({ timers: [] });
  assert.ok(told > afterStart, 'stopped: told');
});

test('the desktop Bit, the pocket and the stream are wired to it', () => {
  const desk = read('../js/bit-companion/desk.js');
  assert.match(desk, /BitTimer\?\.showing\(\)/);
  assert.match(desk, /addEventListener\('xenon-bit-timer-show', schedule\)/);
  assert.match(read('../js/bit-companion/pocket.js'), /addEventListener\('xenon-bit-timer', drawKeys/);
  assert.match(read('../js/bit-companion/desk-frames.js'), /function countdown\(/);
  const pocket = read('../js/bit-companion/pocket.js');
  assert.match(pocket, /type: 'timerCancel'/);
  assert.match(pocket, /BitTimer\?\.load\(\)/);
  assert.match(read('../js/bit-companion/moments.js'), /on\('timer_update', \(d\) => window\.BitTimer\?\.heard\(d\)\)/);
  for (const loader of ['../js/bit-companion/companion.js', '../js/bit-companion/desk-driver.js']) {
    assert.match(read(loader), /'js\/bit-companion\/timer-now\.js'/, loader);
  }
});
