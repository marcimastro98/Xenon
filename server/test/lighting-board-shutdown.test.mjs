// The PC shuts down while a program that paints the motherboard runs (iCUE started at boot, with
// its GIGABYTE plugin). Xenon had left the board to that program, so nothing darkened it: the
// lights stayed on with the PC off (reported 29 Nov 2026). Now a shutdown takes the board from
// scratch, paints it black and keeps painting it until this process ends, and Xenon asks Windows
// to end it after the other programs. A sleep still leaves the board to the program that has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setImmediate as settle, setTimeout as wait } from 'node:timers/promises';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const P = require('../lighting-native/fusion2-protocol.js');
const native = require('../lighting-native/index.js');
const hid = require('../hid/index.js');
const { createHoldDark, HOLD_DARK_MS } = require('../lighting-native/hold-dark.js');
const { leaveLast, LAST_LEVEL, DEFAULT_LEVEL } = require('../platform/shutdown-last.js');

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
// What has to happen is waited for, never given a fixed time: a busy machine takes longer.
async function until(done, what) {
  for (let i = 0; i < 1000 && !done(); i++) await wait(5);
  assert.ok(done(), what);
}

// A pretend IT5711 on a pretend USB link: every packet Xenon sends it.
async function withBoard(run) {
  const sent = [];
  const reply = (fill) => { const b = Buffer.alloc(64); b[0] = 0xCC; fill(b); return b; };
  const info = reply((b) => { b[3] = 1; b[11] = 3; b.writeUInt32LE(((0x5711 << 16) | 1) >>> 0, 56); });
  const dev = {
    setFeature: async (buf) => { sent.push(buf); },
    getFeature: async () => (sent[sent.length - 1][1] === 0x60 ? info : reply(() => {})),
    close: async () => {},
  };
  const real = { list: hid.list, open: hid.open };
  hid.list = async () => [{ path: 'node', vendorId: P.VENDOR_ID, productId: 0x5711, usagePage: P.USAGE_PAGE, usage: P.USAGE }];
  hid.open = async () => dev;
  try {
    await native.start();
    await run(sent);
  } finally {
    await native.stop();
    native.resume();
    Object.assign(hid, real);
  }
}
const cmds = (list) => list.map((p) => p[1]);
const STRIP_REGS = [0, 1, 2, 3].map((s) => P.stripPackets(s, [{ r: 0, g: 0, b: 0 }], P.byteOrder(0))[0][1]);
const allBlack = (list) => list.filter((p) => STRIP_REGS.includes(p[1])).every((p) => p.subarray(5, 5 + p[4]).every((b) => b === 0));

test('a shutdown takes a board another program paints, darkens it and keeps darkening it', async () => {
  await withBoard(async (sent) => {
    native.yieldTo(['icue']);
    const at = sent.length;
    await native.powerDown({ off: true });
    const first = sent.slice(at);
    assert.deepEqual(cmds(first).slice(0, 4), [P.CMD.LAMP_ARRAY, P.CMD.BEAT, P.CMD.LED_COUNT, P.CMD.EFFECTS_OFF], 'set up from scratch: the other program changed its modes');
    assert.ok(STRIP_REGS.every((reg) => first.some((p) => p[1] === reg)), 'every header painted');
    assert.ok(allBlack(first), 'all black');
    assert.equal(cmds(first).at(-1), P.CMD.APPLY);
    const afterFirst = sent.length;
    const again = () => sent.slice(afterFirst);
    await until(() => cmds(again()).includes(P.CMD.LAMP_ARRAY) && cmds(again()).includes(P.CMD.APPLY), 'painted again: that program lit it on its way out');
    assert.ok(allBlack(again()));
    native.resume();
    await wait(50);
    const still = sent.length;
    await wait(HOLD_DARK_MS + 100);
    assert.equal(sent.length, still, 'the PC stayed on after all: the board is that program\'s again');
  });
});

test('a sleep leaves that board alone, and a board Xenon paints is darkened once', async () => {
  await withBoard(async (sent) => {
    native.yieldTo(['icue']);
    const at = sent.length;
    await native.powerDown();
    await wait(HOLD_DARK_MS + 100);
    assert.equal(sent.length, at, 'asleep: the program that paints it wakes with the PC');
    native.resume();
    await native.retake();
    const own = sent.length;
    await native.powerDown({ off: true });
    const dark = sent.length;
    assert.ok(dark > own && allBlack(sent.slice(own)), 'Xenon\'s own board: black');
    await wait(HOLD_DARK_MS + 100);
    assert.equal(sent.length, dark, 'nobody else writes to it: once is enough');
  });
});

test('a program that quits while the PC goes off: the board is set up again at the wake', async () => {
  await withBoard(async (sent) => {
    native.yieldTo(['icue']);
    await native.powerDown();
    const at = sent.length;
    await native.retake();
    assert.deepEqual(native.status().yieldedTo, [], 'the board is Xenon\'s again');
    assert.equal(sent.length, at, 'but nothing is sent to a PC going off');
    native.resume();
    await until(() => sent.length >= at + 2, 'the board is set up at the wake');
    assert.deepEqual(cmds(sent.slice(at)), [P.CMD.LAMP_ARRAY, P.CMD.BEAT], 'awake: the start-up packets first');
  });
  const src = read('../lights/configure.js');
  assert.match(src, /if \(bridge\.poweredDown\) \{ native\.retake\(\); return; \}/, 'the lights tell the board even then');
});

test('the black is painted one at a time, and stops when told', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const turns = async (n) => { for (let i = 0; i < n; i++) { t.mock.timers.tick(5); await settle(); } };
  let open;
  let paints = 0;
  const hold = createHoldDark({ every: 5 });
  hold.start(() => { paints++; return new Promise((r) => { open = r; }); });
  hold.start(() => assert.fail('already holding'));
  await turns(8);
  assert.equal(paints, 1, 'a slow link never stacks paints');
  open();
  await settle();
  await turns(1);
  assert.equal(paints, 2);
  hold.stop();
  open();
  await settle();
  await turns(4);
  assert.equal(paints, 2);
  assert.equal(hold.on(), false);
  const failing = createHoldDark({ every: 5 });
  let tries = 0;
  failing.start(async () => { tries++; throw new Error('timeout'); });
  await turns(3);
  failing.stop();
  assert.equal(tries, 3, 'a paint that fails is tried again');
});

test('only a real shutdown says "off"; the watch passes its word on', () => {
  const power = read('../lights/power.js');
  assert.match(power, /async function powerDown\(ev\) \{[\s\S]*?native\.powerDown\(\{ off: ev === 'ending' \}\)/);
  assert.match(read('../platform/session-watch-lights.js'), /lighting\.powerDown\(ev\)/);
});

test('Xenon asks Windows to end it after the other programs, only while it drives lights', () => {
  const calls = [];
  const set = (level) => { calls.push(level); return true; };
  assert.equal(leaveLast(true, { platform: 'win32', set }), true);
  assert.equal(leaveLast(false, { platform: 'win32', set }), true);
  assert.deepEqual(calls, [LAST_LEVEL, DEFAULT_LEVEL]);
  assert.ok(LAST_LEVEL >= 0x100 && LAST_LEVEL < DEFAULT_LEVEL, 'in the range Windows keeps for apps, below the default');
  assert.equal(leaveLast(true, { platform: 'linux', set: () => assert.fail('nothing to ask off Windows') }), false);
  assert.equal(leaveLast(true, { platform: 'win32', set: () => { throw new Error('no koffi'); } }), false);
  assert.match(read('../platform/session-watch-sync.js'), /if \(on\) _sessionWatch\.start\(\); else _sessionWatch\.stop\(\);\n\s+leaveLast\(on\);/);
  // The watch's own host goes just before the server, so its word still finds the server alive.
  const script = read('../session-watch.ps1');
  const level = Number(/const uint SHUTDOWN_LEVEL = (0x[0-9A-Fa-f]+);/.exec(script)[1]);
  assert.equal(level, LAST_LEVEL + 1);
  assert.match(script, /SetProcessShutdownParameters\(SHUTDOWN_LEVEL, SHUTDOWN_NORETRY\);/);
});
