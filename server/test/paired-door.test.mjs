// The door lent to one pairing (paired/door.js) and the four requests that move it
// (paired/routes-access.js): open for the code on screen, written down only when somebody comes in,
// shut by itself when nobody does. The real routes and the real device registry, no network.
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const door = require('../paired/door.js');
const { hub } = require('../settings/current.js');
const remote = require('../paired/remote-access.js');
const { desiredBindHost } = require('../paired/bind-host.js');
const { branches } = require('../paired/routes-access.js');
const MINUTE = 60 * 1000;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

beforeEach(() => { door.takeBack(); hub.settings = {}; });

function pc(settings = {}, { slow = 0 } = {}) {
  hub.settings = settings;
  const remoteAccess = remote.createRemoteAccess({ dir: mkdtempSync(join(tmpdir(), 'xenon-door-')) });
  const said = { moved: [], hungUp: 0, writes: 0 };
  const engine = {
    PORT: 3030, remoteAccess, remoteHttps: { status: () => ({ running: false }) }, _peerIp: () => '192.0.2.50',
    remoteAccessEnabled: () => door.isOpen(), _syncRemoteHttps: async () => {}, _dropRemoteSockets: () => { said.hungUp += 1; },
    applyBindHost: () => said.moved.push(desiredBindHost()),
    readHubSettingsForUpdate: async () => hub.settings, writeHubSettings: async (next) => { if (slow) await wait(slow); said.writes += 1; return next; },
  };
  const ask = async (path, body = {}) => {
    let answer;
    const req = Object.assign(Readable.from([JSON.stringify(body)]), { headers: {}, socket: {} });
    const res = Object.assign(new EventEmitter(), { writeHead() {}, end: (text) => { answer = JSON.parse(text); } });
    await branches['POST /api/remote-access/' + path](req, res, { json: (value) => { answer = value; }, err500: (why) => { throw new Error(why); } }, engine);
    res.emit('finish');
    await new Promise((resolve) => { setImmediate(() => setImmediate(resolve)); });
    return answer;
  };
  return { said, ask, on: () => hub.settings.remoteAccess?.enabled === true };
}

// A test machine can have no network: then no code is made, and there is nothing to try.
const online = remote.pairingAddresses().length > 0;
const live = online ? test : test.skip;

test('the switch alone still decides for everyone who does not ask for the loan', async () => {
  const p = pc();
  assert.equal(desiredBindHost(), '127.0.0.1');
  assert.deepEqual(await p.ask('pair'), { ok: false, error: 'disabled' });
  assert.equal(door.isOpen(), false);
});

live('a code asked with the door lends it: open at once, and nothing written', async () => {
  const p = pc();
  const made = await p.ask('pair', { open: true });
  assert.equal(made.ok, true);
  assert.equal(door.isOpen(), true);
  assert.deepEqual(p.said.moved, ['0.0.0.0'], 'moved after the answer was out');
  assert.equal(p.said.writes, 0);
  assert.equal(p.on(), false, 'an engine that starts again finds it shut');
});

live('the code cancelled takes the door with it', async () => {
  const p = pc();
  await p.ask('pair', { open: true });
  await p.ask('pair/cancel');
  assert.equal(door.isOpen(), false);
  assert.deepEqual(p.said.moved, ['0.0.0.0', '127.0.0.1']);
  assert.equal(p.said.hungUp, 1);
});

live('somebody comes in: the door is kept, and leaving afterwards does not shut it', async () => {
  const p = pc();
  const { code } = await p.ask('pair', { open: true });
  assert.equal((await p.ask('redeem', { code, name: 'iPhone' })).ok, true);
  assert.equal(p.on(), true);
  await p.ask('pair/cancel');
  assert.equal(door.isOpen(), true);
  assert.equal(p.said.hungUp, 0);
});

// The device is saved, then the switch: a cancel in between left the switch on and the network shut
// (seen on a real engine, 3 times in 55), and the phone could never come back.
live('somebody comes in at the very moment the page is left: in for good, or not at all', async () => {
  for (const late of [0, 1, 3, 8, 15, 25]) {
    const p = pc({}, { slow: 10 });
    const { code } = await p.ask('pair', { open: true });
    const phone = p.ask('redeem', { code, name: 'iPhone' });
    await wait(late);
    await p.ask('pair/cancel');
    const isIn = (await phone).ok;
    assert.deepEqual([p.on(), door.isOpen(), desiredBindHost()], isIn ? [true, true, '0.0.0.0'] : [false, false, '127.0.0.1'], late + ' ms');
    assert.equal(p.said.moved.at(-1), desiredBindHost(), 'and the engine listens where it says');
  }
});

live('turned off as somebody comes in: off is the last word', async () => {
  const p = pc({}, { slow: 10 });
  const { code } = await p.ask('pair', { open: true });
  const phone = p.ask('redeem', { code, name: 'iPhone' });
  await wait(3);
  await p.ask('enable', { value: false });
  await phone;
  assert.deepEqual([p.on(), door.isOpen(), p.said.moved.at(-1)], [false, false, '127.0.0.1']);
});

live('the codes that follow renew the loan, and never open a door shut meanwhile', async () => {
  const p = pc();
  await p.ask('pair', { open: true });
  assert.equal((await p.ask('pair')).ok, true);
  assert.equal(door.isLent(), true);
  await p.ask('enable', { value: false });
  assert.deepEqual(await p.ask('pair'), { ok: false, error: 'disabled' });
  assert.equal(door.isOpen(), false);
});

live('a wrong code keeps nothing', async () => {
  const p = pc();
  await p.ask('pair', { open: true });
  assert.equal((await p.ask('redeem', { code: 'WRONGONE' })).ok, false);
  assert.equal(p.on(), false);
});

live('a door the person opened is never lent: a code cancelled or run out leaves it open', async () => {
  const p = pc({ remoteAccess: { enabled: true } });
  await p.ask('pair', { open: true });
  assert.equal(door.isLent(), false);
  await p.ask('pair/cancel');
  assert.equal(p.on(), true);
  assert.deepEqual([p.said.moved, p.said.hungUp], [[], 0]);
});

live('the switch pressed during the loan is the person\'s own choice, on or off', async () => {
  for (const value of [true, false]) {
    const p = pc();
    await p.ask('pair', { open: true });
    await p.ask('enable', { value });
    assert.equal(door.isLent(), false);
    await p.ask('pair/cancel');
    assert.equal(door.isOpen(), value);
  }
});

live('nobody asks any more (a browser killed, a page gone): it shuts by itself after its code', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  try {
    const p = pc();
    const answer = p.ask('pair', { open: true });
    await answer;
    mock.timers.tick(3 * MINUTE);
    assert.equal(door.isOpen(), true, 'the next code can still take its place');
    await p.ask('pair', { open: true });
    mock.timers.tick(3 * MINUTE);
    assert.equal(door.isOpen(), true, 'a new code renews it');
    mock.timers.tick(door.GRACE_MS);
    assert.equal(door.isOpen(), false);
    assert.equal(p.said.moved.at(-1), '127.0.0.1');
    assert.equal(p.said.hungUp, 1);
  } finally { mock.timers.reset(); }
});
