// The OpenRGB provider against a stand-in for an OpenRGB SDK server (protocol 4, as OpenRGB 1.0
// serves an older client): what it reads, what it writes, and when.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const openrgb = require('../lighting-providers/openrgb.js');

const DRAM = 1;
const COOLER = 3;
const MOTHERBOARD = 0;
const PKT = { COUNT: 0, DATA: 1, VERSION: 40, NAME: 50, LIST_UPDATED: 100, UPDATELEDS: 1050, CUSTOM: 1100 };

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n, 0); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
const text = (s) => { const t = Buffer.from(s + '\0', 'utf8'); return Buffer.concat([u16(t.length), t]); };
const header = (dev, id, len) => Buffer.concat([Buffer.from('ORGB'), u32(dev), u32(id), u32(len)]);

// A protocol 4 controller: no modes, one zone of `leds`, no segments.
function blob({ name, vendor, type, leds }) {
  const body = Buffer.concat([
    u32(type), text(name), text(vendor), text('d'), text('1'), text('s'), text('l'),
    u16(0), u32(0),
    u16(1), text('Zone'), u32(0), u32(leds), u32(leds), u32(leds), u16(0), u16(0),
    u16(leds),
  ]);
  return Buffer.concat([u32(body.length + 4), body]);
}

async function fakeServer(list, { beforeCount } = {}) {
  const state = { list, got: [], sockets: new Set() };
  const server = net.createServer((sock) => {
    state.sockets.add(sock);
    sock.on('close', () => state.sockets.delete(sock));
    sock.on('error', () => {});
    let buf = Buffer.alloc(0);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 16) {
        const dev = buf.readUInt32LE(4);
        const id = buf.readUInt32LE(8);
        const len = buf.readUInt32LE(12);
        if (buf.length < 16 + len) break;
        const body = buf.subarray(16, 16 + len);
        buf = buf.subarray(16 + len);
        state.got.push({ id, dev, body });
        const reply = (pid, data, at = 0) => sock.write(Buffer.concat([header(at, pid, data.length), data]));
        if (id === PKT.VERSION) reply(PKT.VERSION, u32(4));
        else if (id === PKT.COUNT) { beforeCount?.(sock); reply(PKT.COUNT, u32(state.list.length)); }
        else if (id === PKT.DATA) reply(PKT.DATA, blob(state.list[dev]), dev);
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  state.host = '127.0.0.1:' + server.address().port;
  state.ids = (id) => state.got.filter((p) => p.id === id);
  state.listChanged = () => { for (const s of state.sockets) s.write(header(0, PKT.LIST_UPDATED, 0)); };
  state.close = () => new Promise((r) => { for (const s of state.sockets) s.destroy(); server.close(r); });
  return state;
}

const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await new Promise((r) => setTimeout(r, 15)); }
  throw new Error('timed out');
};
const RED = { r: 255, g: 0, b: 0 };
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

test('once OpenRGB says its device list changed, the next frame reads the list again', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length === 1);
  srv.list = [{ ...ASUS, name: 'Razer Strip', leds: 5 }, ASUS];
  srv.listChanged();
  await new Promise((r) => setTimeout(r, 80));
  await openrgb.write(device, RED);
  await openrgb.write(device, RED);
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
  await openrgb.write(device, RED);           // looks again
  await new Promise((r) => setTimeout(r, 50));
  srv.got.length = 0;
  await openrgb.write(device, RED);           // reconnects without the memory
  await openrgb.write(device, RED);
  await until(() => srv.ids(PKT.UPDATELEDS).length >= 1);
  assert.deepEqual([...new Set(srv.ids(PKT.UPDATELEDS).map((p) => p.dev))], [1]);
  await openrgb.release(device);
  await srv.close();
});

test('a colour asked for while the connection comes up is the one painted', async () => {
  const srv = await fakeServer([ASUS]);
  openrgb._useCorsairCheck(async () => []);
  const device = { host: srv.host };
  const BLUE = { r: 0, g: 0, b: 255 };
  await Promise.all([openrgb.write(device, RED), openrgb.write(device, BLUE)]);
  await until(() => srv.ids(PKT.UPDATELEDS).length >= 1);
  assert.deepEqual([...srv.ids(PKT.UPDATELEDS).pop().body.subarray(6, 10)], [0, 0, 255, 0]);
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
