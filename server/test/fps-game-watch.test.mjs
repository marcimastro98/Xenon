// fpsmon.js: when the second PresentMon reads the game (fps-game-watch.js).
//
// Measured on the PC, 18 Dec 2026: while a game draws, the display-tracked main
// session can stay almost blind (10 rows in 25 s for every process). The second
// session used to start only on one of its composed rows and stop 15 s after the
// last, so the counter stayed empty 15-60 s at a time. Now the game Xenon found
// has its reader from the first second, for as long as it runs, unless the main
// session reads it whole (flip rows at a real frame rate, with the display side).
import { test, mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const cp = require('child_process');
const spawned = [];
let refuseGame = false;
const realSpawn = cp.spawn;
cp.spawn = (exe, args) => {
  if (refuseGame && args.includes('-process_id')) throw new Error('refused');
  const p = new EventEmitter();
  Object.assign(p, { exe, args, stdout: new EventEmitter(), stderr: new EventEmitter(), killed: false });
  p.kill = () => { p.killed = true; };
  p.unref = () => p;
  spawned.push(p);
  return p;
};
const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
Object.defineProperty(process, 'platform', { value: 'win32' });
const fpsmon = require('../performance/fpsmon.js');
cp.spawn = realSpawn;
after(() => Object.defineProperty(process, 'platform', realPlatform));

const START = Date.UTC(2026, 11, 18, 14, 0, 0);
const presentMons = () => spawned.filter((p) => !/logman/i.test(p.exe));
const gameReaders = () => presentMons().filter((p) => p.args.includes('-process_id'));
const HEADER = 'Application,ProcessID,PresentMode,msBetweenPresents,msBetweenDisplayChange\n';

let game = null;
fpsmon.setTrackedGame(() => game);

function withClock(run) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  try {
    fpsmon.resumeFpsMonitor();
    const main = presentMons().at(-1);
    main.stdout.emit('data', Buffer.from(HEADER));
    run(main);
  } finally {
    game = null;
    refuseGame = false;
    fpsmon.pauseFpsMonitor();
    mock.timers.reset();
  }
}

test('a game the main session does not see gets its own reader within a second', () => withClock(() => {
  const before = gameReaders().length;
  game = { pid: 4100, name: 'blindgame' };
  mock.timers.tick(1000);
  assert.equal(gameReaders().length, before + 1, 'no composed row was needed');
  const reader = gameReaders().at(-1);
  assert.deepEqual(reader.args.slice(reader.args.indexOf('-process_id'), reader.args.indexOf('-process_id') + 2), ['-process_id', '4100']);
}));

test('the reader stays for as long as the game runs, past the 15 s it used to last', () => withClock(() => {
  game = { pid: 4101, name: 'longgame' };
  mock.timers.tick(1000);
  const reader = gameReaders().at(-1);
  reader.stdout.emit('data', Buffer.from('Application,ProcessID,msBetweenPresents\n'));
  for (let s = 0; s < 120; s++) {
    reader.stdout.emit('data', Buffer.from('longgame.exe,4101,4.1667\n'.repeat(240)));
    mock.timers.tick(1000);
  }
  assert.equal(reader.killed, false, 'two minutes later, still reading');
  assert.equal(gameReaders().at(-1), reader, 'and still the same one');
  assert.equal(fpsmon.getCurrentFps(), 240);
}));

test('a game the main session reads whole needs no second reader', () => withClock((main) => {
  const before = gameReaders().length;
  game = { pid: 4102, name: 'flipgame' };
  // Its frames at 240 FPS, in a flip the main session reads with the display side.
  main.stdout.emit('data', Buffer.from('flipgame.exe,4102,Hardware: Independent Flip,4.1667,4.1667\n'.repeat(12)));
  mock.timers.tick(1000);
  assert.equal(gameReaders().length, before, 'the main session is enough');
  assert.equal(fpsmon.getFpsDetail().displayFps, 240);
}));

test('a reader already running steps aside once the main session reads the game whole', () => withClock((main) => {
  game = { pid: 4103, name: 'switchgame' };
  mock.timers.tick(1000);
  const reader = gameReaders().at(-1);
  for (let s = 0; s < 20; s++) {
    main.stdout.emit('data', Buffer.from('switchgame.exe,4103,Hardware: Independent Flip,4.1667,4.1667\n'.repeat(240)));
    mock.timers.tick(1000);
  }
  assert.equal(reader.killed, true, 'it lingered, then went');
}));

test('a few stray flip rows of a blind main session do not send the reader away', () => withClock((main) => {
  game = { pid: 4104, name: 'straygame' };
  mock.timers.tick(1000);
  const reader = gameReaders().at(-1);
  for (let s = 0; s < 60; s++) {
    if (s % 4 === 0) main.stdout.emit('data', Buffer.from('straygame.exe,4104,Hardware: Independent Flip,0.77,\n'));
    mock.timers.tick(1000);
  }
  assert.equal(reader.killed, false);
}));

test('the reader goes when the game is no longer there', () => withClock(() => {
  game = { pid: 4105, name: 'gonegame' };
  mock.timers.tick(1000);
  const reader = gameReaders().at(-1);
  game = { pid: 0, name: '' };
  for (let s = 0; s < 20; s++) mock.timers.tick(1000);
  assert.equal(reader.killed, true);
}));

// Found by the verifier: a second client of the same game (same exe, another pid)
// sent composed rows that asked for ITS pid while the watch asked for the game's,
// and the reader was stopped and started every second, with a trace each time.
test('another process with the game\'s name never pulls the reader back and forth', () => withClock((main) => {
  const before = gameReaders().length;
  game = { pid: 5000, name: 'mmo' };
  for (let s = 0; s < 10; s++) {
    main.stdout.emit('data', Buffer.from('mmo.exe,5001,Composed: Flip,16.7,16.7\n'));
    mock.timers.tick(1000);
  }
  const started = gameReaders().slice(before);
  assert.equal(started.length, 1, started.map((p) => p.args[p.args.indexOf('-process_id') + 1]).join(','));
  assert.equal(started[0].args[started[0].args.indexOf('-process_id') + 1], '5000', 'the game Xenon found');
}));

// Also the verifier's: with no second reader (a game that refuses new traces), the
// blind main session's strays added up over a minute into 10 samples, and 3794 FPS.
test('strays spread over time never add up to a frame rate', () => withClock((main) => {
  refuseGame = true;
  game = { pid: 5100, name: 'tracelessgame' };
  const seen = [];
  for (let s = 0; s < 60; s++) {
    if (s % 2 === 0) main.stdout.emit('data', Buffer.from('tracelessgame.exe,5100,Composed: Flip,0.2636,\n'));
    mock.timers.tick(1000);
    seen.push(fpsmon.getCurrentFps());
  }
  assert.deepEqual([...new Set(seen)], [null]);
}));

test('nothing keeps ticking while the monitor is paused', () => withClock(() => {
  fpsmon.pauseFpsMonitor();
  const before = presentMons().length;
  game = { pid: 4106, name: 'pausedgame' };
  for (let s = 0; s < 10; s++) mock.timers.tick(1000);
  assert.equal(presentMons().length, before, 'no reader while nobody is watching');
}));
