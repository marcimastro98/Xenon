// A running timer changes a figure on screen a few times a second (server/js/timer/render.js), so it
// ticks on a clock and asks for no frame: a requestAnimationFrame loop kept the whole dashboard drawing
// at the screen's own rate for as long as a timer ran, on every page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../js/timer/render.js', import.meta.url), 'utf8');

function timerPage(timers) {
  const waiting = new Map();
  let nextId = 1;
  const page = { now: 1_000_000, frames: 0, figure: { textContent: '' }, arc: { style: {} }, hidden: false };
  const context = vm.createContext({
    Math, String, Number, Set, Map,
    Date: { now: () => page.now },
    document: {
      get hidden() { return page.hidden; },
      querySelectorAll: (selector) => [selector.includes('data-timer-time') ? page.figure : page.arc],
    },
    cssId: (id) => id,
    fetch: () => new Promise(() => {}),
    requestAnimationFrame: () => { page.frames++; return nextId++; },
    setTimeout: (fn, ms) => { waiting.set(nextId, { fn, at: page.now + ms }); return nextId++; },
    clearTimeout: (id) => waiting.delete(id),
  });
  vm.runInContext(SOURCE, context);
  page.set = (list) => vm.runInContext(`_timerState = ${JSON.stringify(list)}; _startTimerTick();`, context);
  page.run = (ms) => {
    for (const end = page.now + ms; page.now < end;) {
      page.now++;
      for (const [id, timer] of [...waiting]) if (timer.at <= page.now) { waiting.delete(id); timer.fn(); }
    }
  };
  page.waiting = () => waiting.size;
  page.set(timers);
  return page;
}
const running = (over = {}) => ({ id: 'tea', status: 'running', durationSecs: 300, pausedElapsed: 0, startedAt: 1_000_000, ...over });

test('a running timer keeps its figure right and asks for no frame', () => {
  const page = timerPage([running()]);
  page.run(1300);
  assert.equal(page.figure.textContent, '4:59');
  page.run(58_000);
  assert.equal(page.figure.textContent, '4:01');
  assert.equal(page.frames, 0);
  assert.equal(page.waiting(), 1, 'one clock, however often it is started');
});

test('the figure changes within a quarter of a second of the real one', () => {
  const page = timerPage([running({ kind: 'stopwatch' })]);
  page.run(5250);
  assert.equal(page.figure.textContent, '0:05');
});

test('nothing ticks without a running timer, and it starts again with one', () => {
  const page = timerPage([running({ status: 'paused' })]);
  assert.equal(page.waiting(), 0);
  page.set([running()]);
  page.set([running()]);
  assert.equal(page.waiting(), 1);
  page.set([running({ status: 'done' })]);
  page.run(600);
  assert.equal(page.waiting(), 0);
});

test('a hidden page writes nothing and is right again as soon as it is back', () => {
  const page = timerPage([running()]);
  page.run(500);
  page.hidden = true;
  page.figure.textContent = 'untouched';
  page.run(5000);
  assert.equal(page.figure.textContent, 'untouched');
  page.hidden = false;
  page.run(250);
  assert.equal(page.figure.textContent, '4:55');
});

test('the ring moves in half pixels, with no transition running from one tick to the next', () => {
  const page = timerPage([running()]);
  const seen = new Set();
  for (let i = 0; i < 40; i++) { page.run(250); seen.add(page.arc.style.strokeDashoffset); }
  assert.ok(seen.size <= 10, `${seen.size} positions in ten seconds of a five minute timer`);
  for (const offset of seen) assert.equal(Number(offset) * 2 % 1, 0);
  const css = readFileSync(new URL('../components/TimerPanel/TimerPanelCards.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css.match(/\n\.timer-circle-arc \{[^}]*\}/)[0], /transition|will-change/);
});
