// The OpenRGB provider against a stand-in for an OpenRGB SDK server (protocol 4, as OpenRGB 1.0
// serves an older client): what it reads, what it writes, and when.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DRAM, COOLER, MOTHERBOARD, PKT, header, PER_LED, AUTOMATIC_SAVE, CUSTOM_SAVES, fakeServer, until, RED, BLUE, painted, freePort } from './openrgb-fake.mjs';
const require = createRequire(import.meta.url);
const openrgb = require('../lighting-providers/openrgb.js');

openrgb._useRetryDelays([0, 40, 80]);
const ASUS = { name: 'ASUS Aura Motherboard', vendor: 'ASUS', type: MOTHERBOARD, leds: 3 };
const MEMORY = { name: 'Corsair Dominator Platinum', vendor: 'Corsair', type: DRAM, leds: 12 };
const HUB = { name: 'Corsair iCUE Link System Hub', vendor: 'Corsair', type: COOLER, leds: 186 };

test('a device-list notice that arrives before a reply is not read as that reply', async () => {
  const srv = await fakeServer([ASUS, { ...ASUS, name: 'MSI GPU', leds: 4 }], {
    beforeCount: (sock) => sock.write(header(0, PKT.LIST_UPDATED, 0)),
  });
  openrgb._useCorsairCheck(async () => []);
  const found = await openrgb.probe(srv.host);
  assert.equal(found.model, 'OpenRGB (2 devices)');
  assert.equal(found.ledCount, 7);
  await srv.close();
});

test('adding OpenRGB reads its devices and changes none of them', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  assert.ok(await openrgb.probe(srv.host));
  await until(() => srv.ids(PKT.DATA).length === 1);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(srv.ids(PKT.CUSTOM), [], 'no device is switched to direct mode by a probe');
  assert.deepEqual(srv.ids(PKT.UPDATELEDS), []);
  await srv.close();
});

test('painting switches each device to direct mode once, then sends all of its LEDs', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  await openrgb.write(device, RED);
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 2);
  assert.deepEqual(srv.ids(PKT.CUSTOM).map((p) => p.dev), [0]);
  const leds = srv.ids(PKT.UPDATELEDS)[0].body;
  assert.equal(leds.readUInt16LE(4), 3);
  assert.deepEqual([...leds.subarray(6, 10)], [255, 0, 0, 0]);
  await openrgb.release(device);
  await srv.close();
});

test('once OpenRGB says its device list changed, Xenon reads it again and paints it, with no new frame', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  srv.list = [{ ...ASUS, name: 'Razer Strip', leds: 5 }, ASUS];
  srv.listChanged();
  await until(() => srv.ids(PKT.COUNT).length === 2 && srv.ids(PKT.UPDATELEDS).some((p) => p.dev === 1));
  const last = srv.ids(PKT.UPDATELEDS).filter((p) => p.dev === 0).pop();
  assert.equal(last.body.readUInt16LE(4), 5, 'device 0 is now the 5-LED strip');
  await openrgb.release(device);
  await srv.close();
});

test('Corsair memory follows Xenon only while no program that drives Corsair lights runs; the LINK hub never', async () => {
  for (const [others, painted] of [[[], [0, 2]], [['iCUE.exe'], [2]], [['OpenLinkHub'], [2]], [['unknown'], [2]]]) {
    const srv = await fakeServer([MEMORY, HUB, ASUS]);
    openrgb._useCorsairCheck(async () => others);
    const device = { host: srv.host };
    await openrgb.write(device, RED);
    await until(() => srv.ids(PKT.UPDATELEDS).length === painted.length);
    assert.deepEqual(srv.ids(PKT.UPDATELEDS).map((p) => p.dev).sort(), painted, others.join() || 'nothing else runs');
    assert.deepEqual(srv.ids(PKT.CUSTOM).map((p) => p.dev).sort(), painted);
    await openrgb.release(device);
    await srv.close();
  }
});

test('when iCUE starts while Xenon paints Corsair memory, the memory is left alone from the next look', async () => {
  const srv = await fakeServer([MEMORY, ASUS]);
  let others = [];
  openrgb._useCorsairCheck(async () => others, 0);
  const device = { host: srv.host };
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 2);
  others = ['iCUE.exe'];
  await openrgb.write(device, BLUE);          // looks again, then reads the devices again
  await until(() => srv.ids(PKT.COUNT).length === 2 && srv.ids(PKT.UPDATELEDS).length >= 4);
  const after = srv.got.slice(srv.got.lastIndexOf(srv.ids(PKT.COUNT)[1]));
  assert.deepEqual([...new Set(after.filter((p) => p.id === PKT.UPDATELEDS).map((p) => p.dev))], [1]);
  assert.deepEqual(painted(srv), [0, 0, 255, 0], 'the colour last asked for');
  await openrgb.release(device);
  await srv.close();
});

// The Lighting page's Corsair line goes once an OpenRGB on this PC answers (lights/drivers.js): it
// then paints the Corsair memory, or this PC has none OpenRGB can see. Never while connecting or after a release.
test('the provider says when an OpenRGB on this PC answers, with Corsair memory or without', async () => {
  const withMemory = await fakeServer([MEMORY, ASUS]);
  const noMemory = await fakeServer([ASUS]);
  try {
    openrgb._useCorsairCheck(async () => [], 0);
    assert.equal(openrgb.answersHere(), false, 'nothing connected');
    await openrgb.write({ host: noMemory.host }, RED);
    await until(() => noMemory.ids(PKT.UPDATELEDS).length === 1);
    assert.equal(openrgb.answersHere(), true, 'no Corsair memory on it: the line has nothing left to ask');
    await openrgb.release({ host: noMemory.host });
    assert.equal(openrgb.answersHere(), false, 'released');
    await openrgb.write({ host: withMemory.host }, RED);
    await until(() => withMemory.ids(PKT.UPDATELEDS).length === 2);
    assert.equal(openrgb.answersHere(), true);
    await openrgb.release({ host: withMemory.host });
    assert.equal(openrgb.answersHere(), false);
  } finally {
    await Promise.all([withMemory.close(), noMemory.close()]);
  }
});

test('a colour asked for while the connection comes up is the one painted', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  await Promise.all([openrgb.write(device, RED), openrgb.write(device, BLUE)]);
  await until(() => srv.ids(PKT.UPDATELEDS).length >= 1);
  assert.deepEqual(painted(srv), [0, 0, 255, 0]);
  await openrgb.release(device);
  await srv.close();
});

test('a release while connecting leaves no connection and changes no light', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  const painting = openrgb.write(device, RED);
  await openrgb.release(device);
  await painting;
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(srv.sockets.size, 0, 'the socket is closed');
  assert.deepEqual(srv.ids(PKT.CUSTOM), []);
  assert.deepEqual(srv.ids(PKT.UPDATELEDS), []);
  await srv.close();
});

// The iCUE check sees this PC only: an OpenRGB elsewhere never gets its Corsair memory painted.
test('Corsair memory is decided about only for an OpenRGB on this PC', () => {
  for (const ip of ['127.0.0.1', 'localhost', '::1', '[::1]']) assert.equal(openrgb._isHere(ip), true, ip);
  for (const ip of ['192.168.1.50', '10.0.0.2', 'gaming-pc.local', '']) assert.equal(openrgb._isHere(ip), false, ip);
});

// Corsair memory below protocol 4 has no Direct mode: OpenRGB would paint it in Custom, which
// stores every change in the module, so every frame would write its memory.
test('a device whose paint mode saves every change is never painted, Corsair memory or not', async () => {
  const old = { ...MEMORY, name: 'Corsair Vengeance RGB Pro', modes: [CUSTOM_SAVES] };
  const pad = { ...ASUS, name: 'Keypad', vendor: 'Acme', modes: [{ name: 'Static', flags: PER_LED | AUTOMATIC_SAVE }] };
  const srv = await fakeServer([old, pad, ASUS]);
  openrgb._useCorsairCheck(async () => []);
  assert.equal((await openrgb.probe(srv.host)).model, 'OpenRGB (1 device)');
  const device = { host: srv.host };
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(srv.ids(PKT.CUSTOM).map((p) => p.dev), [2]);
  assert.deepEqual(srv.ids(PKT.UPDATELEDS).map((p) => p.dev), [2]);
  await openrgb.release(device);
  await srv.close();
});

test('an OpenRGB that starts after Xenon gets the colour once it answers, with no new frame', async () => {
  const port = await freePort();
  openrgb._useCorsairCheck(async () => []);
  const device = { host: '127.0.0.1:' + port };
  await openrgb.write(device, RED);           // nothing listens yet
  await openrgb.write(device, BLUE);
  const srv = await fakeServer([ASUS], { port });
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  assert.deepEqual(painted(srv), [0, 0, 255, 0]);
  await openrgb.release(device);
  await srv.close();
});

test('an OpenRGB that restarts is painted again when it is back', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  await openrgb.write(device, BLUE);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  srv.dropClients();
  await until(() => srv.ids(PKT.COUNT).length === 2 && srv.ids(PKT.UPDATELEDS).length === 2);
  assert.deepEqual(painted(srv), [0, 0, 255, 0]);
  await openrgb.release(device);
  await srv.close();
});

test('removing OpenRGB while Xenon waits for it stops the waiting and changes no light', async () => {
  const port = await freePort();
  openrgb._useCorsairCheck(async () => []);
  const device = { host: '127.0.0.1:' + port };
  await openrgb.write(device, RED);
  await openrgb.forget(device);
  const srv = await fakeServer([ASUS], { port });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(srv.ids(PKT.COUNT).length, 0, 'never connects');
  await srv.close();
});

// A restored backup replaces the lighting config whole (lighting-external applyConfig): an
// OpenRGB it leaves out is let go as if removed in Settings, waiting or connected.
test('an OpenRGB a new lighting config leaves out is never connected again nor painted', async () => {
  const external = require('../lights/lighting-external.js');
  openrgb._useCorsairCheck(async () => []);
  const port = await freePort();
  external.applyConfig({ openrgb: { devices: [{ id: 'openrgb:waiting', host: '127.0.0.1:' + port }] } });
  external.write(RED);
  await new Promise((r) => setTimeout(r, 20));
  external.applyConfig({});
  const late = await fakeServer([ASUS], { port });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(late.ids(PKT.COUNT).length, 0, 'a waiting retry is dropped');
  await late.close();

  const srv = await fakeServer([ASUS]);
  external.applyConfig({ openrgb: { devices: [{ id: 'openrgb:live', host: srv.host }] } });
  external.write(BLUE);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  external.applyConfig({ openrgb: { devices: [{ id: 'openrgb:live', host: srv.host, optedIn: false }] } });
  await until(() => srv.sockets.size === 0);
  srv.listChanged();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(srv.ids(PKT.COUNT).length, 1, 'no new read after it was opted out');
  assert.equal(srv.ids(PKT.UPDATELEDS).length, 1);
  external.applyConfig({});
  await srv.close();
});
