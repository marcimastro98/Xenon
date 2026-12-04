// OpenRGB painted LED by LED: an effect of the lights runs across the LEDs of what OpenRGB drives
// (RAM, a board, a strip) as it does on the fans and the pump, instead of one colour at a time on
// all of them; the album cover's colours spread across them. Asked for by a beta tester (Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DRAM, MOTHERBOARD, PKT, fakeServer, until, RED, BLUE } from './openrgb-fake.mjs';

const require = createRequire(import.meta.url);
// Never the real iCUE: a busy one would hang the run and the test would drive real lights.
const fs = require('fs');
const realExists = fs.existsSync;
fs.existsSync = (p) => !String(p).endsWith('iCUESDK.x64_2019.dll') && realExists(p);

const openrgb = require('../lighting-providers/openrgb.js');
const external = require('../lights/lighting-external.js');
openrgb._useRetryDelays([0, 40, 80]);
openrgb._useCorsairCheck(async () => []);

const RAM = { name: 'Kingston Fury DRAM', vendor: 'Kingston', type: DRAM, leds: 3 };
const BOARD = { name: 'ASUS Aura Motherboard', vendor: 'ASUS', type: MOTHERBOARD, leds: 2 };
const GREEN = { r: 0, g: 255, b: 0 };
const WHITE = { r: 255, g: 255, b: 255 };
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

// The colours a controller was last sent, one "r,g,b" per LED.
function lastLeds(srv, dev) {
  const body = srv.ids(PKT.UPDATELEDS).filter((p) => p.dev === dev).pop().body;
  const n = body.readUInt16LE(4);
  return Array.from({ length: n }, (_, i) => [...body.subarray(6 + i * 4, 9 + i * 4)].join(','));
}

test('a frame gives each LED its own colour, controller after controller, in the order the shape lists them', async () => {
  const srv = await fakeServer([RAM, BOARD]);
  const device = { id: 'openrgb:frame', host: srv.host };
  try {
    assert.equal(openrgb.shapeOf(device), null, 'no LEDs to give before it is connected');
    await openrgb.write(device, RED);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 2);
    const shape = openrgb.shapeOf(device);
    assert.equal(shape.id, 'openrgb:frame');
    assert.deepEqual(shape.ledIds, ['0:0', '0:1', '0:2', '1:0', '1:1']);
    assert.deepEqual(shape.segments.map((s) => [s.kind, s.ledIds.length]), [['strip', 3], ['strip', 2]], 'one line per controller');
    assert.equal(openrgb.shapeOf(device), shape, 'the same object while connected, so the engine keeps its parts');

    await openrgb.writeFrame(device, [RED, GREEN, BLUE, WHITE, { r: 300, g: -4, b: 12.6 }]);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 4);
    assert.deepEqual(lastLeds(srv, 0), ['255,0,0', '0,255,0', '0,0,255']);
    assert.deepEqual(lastLeds(srv, 1), ['255,255,255', '255,0,13'], 'out of range values are clamped, not wrapped');

    await openrgb.writeFrame(device, [BLUE, GREEN]);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 6);
    assert.deepEqual([...lastLeds(srv, 0), ...lastLeds(srv, 1)], ['0,0,255', '0,255,0', '0,255,0', '0,255,0', '0,255,0'],
      'a frame drawn for fewer LEDs (the list changed since) leaves none dark');
  } finally {
    await openrgb.release(device);
    await srv.close();
  }
  assert.equal(openrgb.shapeOf(device), null, 'released: no LEDs to give');
});

test('a frame asked for while OpenRGB is still connecting is the one painted', async () => {
  const srv = await fakeServer([RAM]);
  const device = { id: 'openrgb:early', host: srv.host };
  try {
    await Promise.all([openrgb.write(device, RED), openrgb.writeFrame(device, [GREEN, BLUE, WHITE])]);
    await until(() => srv.ids(PKT.UPDATELEDS).length >= 1);
    assert.deepEqual(lastLeds(srv, 0), ['0,255,0', '0,0,255', '255,255,255']);
  } finally {
    await openrgb.release(device);
    await srv.close();
  }
});

test('the album cover\'s colours spread across every LED, first to last', async () => {
  const srv = await fakeServer([RAM, BOARD]);
  const device = { id: 'openrgb:album', host: srv.host };
  try {
    await openrgb.writeGradient(device, [RED, BLUE]);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 2);
    assert.deepEqual(lastLeds(srv, 0), ['255,0,0', '255,0,0', '255,0,0'], 'not connected yet: the first colour on every LED');
    await openrgb.writeGradient(device, [RED, BLUE]);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 4);
    const leds = [...lastLeds(srv, 0), ...lastLeds(srv, 1)];
    assert.equal(leds[0], '255,0,0');
    assert.equal(leds.at(-1), '0,0,255');
    assert.ok(new Set(leds).size >= 4, 'a gradient, not two blocks: ' + leds.join(' '));
  } finally {
    await openrgb.release(device);
    await srv.close();
  }
});

test('the fan-out sends a frame to a device it lists among the shapes, once per change', async () => {
  const srv = await fakeServer([RAM]);
  const id = 'openrgb:fanout';
  try {
    external.applyConfig({ openrgb: { devices: [{ id, host: srv.host }] } });
    assert.deepEqual(external.shapes(), [], 'nothing until OpenRGB answers');
    external.writeWith(() => RED);
    await until(() => external.shapes().length === 1);
    assert.equal(external.shapes()[0].id, id);
    const frame = [GREEN, BLUE, WHITE];
    await new Promise((r) => setTimeout(r, 60));   // past the provider's 20 writes a second
    external.writeWith(() => frame);
    await until(() => srv.ids(PKT.UPDATELEDS).length === 2);
    assert.deepEqual(lastLeds(srv, 0), ['0,255,0', '0,0,255', '255,255,255']);
    await new Promise((r) => setTimeout(r, 60));
    external.writeWith(() => [...frame]);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(srv.ids(PKT.UPDATELEDS).length, 2, 'the same frame again is not sent');
    external.applyConfig({ openrgb: { devices: [{ id, host: srv.host, optedIn: false }] } });
    assert.deepEqual(external.shapes(), [], 'an opted-out device is not drawn');
  } finally {
    external.applyConfig({});
    await srv.close();
  }
});

// The first paint goes out before OpenRGB answers, so as one colour: once it is connected (at every
// start, and every resume, since a release drops the connection) Xenon paints again with its LEDs,
// even when nothing moves and nothing else changes. Found by the independent check (4 Dec 2026).
test('once OpenRGB answers, a look that holds still is painted again LED by LED: the album gradient, a still palette', async (t) => {
  const lighting = require('../lights/lighting.js');
  const srv = await fakeServer([RAM, BOARD]);
  const id = 'openrgb:still';
  const allLeds = () => [...lastLeds(srv, 0), ...lastLeds(srv, 1)];
  t.after(async () => {
    lighting.clearAlbum();
    lighting.setEnabled(false);
    lighting.setAnimation({ style: 'none', chain: null, palette: null });
    external.applyConfig({});
    await srv.close();
  });
  external.applyConfig({ openrgb: { devices: [{ id, host: srv.host }] } });
  lighting.setAnimation({ style: 'still', palette: ['#ff0000', '#0000ff'] });
  lighting.setEnabled(true);
  await until(() => srv.ids(PKT.UPDATELEDS).length >= 2 && new Set(allLeds()).size > 2, 2000);
  assert.ok(/^\d+,0,0$/.test(allLeds()[0]) && /^0,0,\d+$/.test(allLeds().at(-1)), 'red to blue: ' + allLeds().join(' '));

  // The album: a release drops the connection, as when the lights go idle; then a song plays.
  lighting.setEnabled(false);
  lighting.setAnimation({ style: 'none' });
  await until(() => external.shapes().length === 0);
  lighting.setEffectEnabled('musicAlbum', true);
  lighting.setAlbumColor('#ff0000', ['#ff0000', '#0000ff']);
  await until(() => external.shapes().length === 1);
  await until(() => new Set(allLeds()).size > 2, 2000);
  assert.equal(allLeds()[0].split(',')[2], '0', 'starts on the cover\'s first colour');
});

// The rate limit (20 writes a second for OpenRGB) held a change back until "the next tick", which a
// look that holds still never has: two quick changes left the lights on the first one.
test('a colour changed twice within the rate limit ends on the second, with nothing moving', async (t) => {
  const lighting = require('../lights/lighting.js');
  const srv = await fakeServer([RAM]);
  const id = 'openrgb:quick';
  t.after(async () => {
    lighting.clearManual();
    lighting.setEnabled(false);
    external.applyConfig({});
    await srv.close();
  });
  external.applyConfig({ openrgb: { devices: [{ id, host: srv.host }] } });
  lighting.setAnimation({ style: 'none' });
  lighting.setManualColor('#ff0000');
  lighting.setEnabled(true);
  await until(() => external.shapes().length === 1);
  await new Promise((r) => setTimeout(r, 100));
  lighting.setManualColor('#00ff00');
  lighting.setManualColor('#0000ff');
  await until(() => lastLeds(srv, 0).every((c) => /^0,0,[1-9]\d*$/.test(c)), 1000);
});

test('with an effect on, OpenRGB gets it LED by LED; a light set to its own colour or switched off does not', async (t) => {
  const lighting = require('../lights/lighting.js');
  const srv = await fakeServer([RAM, BOARD]);
  const id = 'openrgb:effect';
  const count = () => srv.ids(PKT.UPDATELEDS).length;
  t.after(async () => {
    lighting.setDeviceMode(id, { mode: 'follow' });
    lighting.setEnabled(false);
    lighting.setAnimation({ style: 'none', chain: null });
    external.applyConfig({});
    await srv.close();
  });
  external.applyConfig({ openrgb: { devices: [{ id, host: srv.host }] } });
  lighting.setAnimation({ style: 'comet', palette: ['#ff0000'] });
  lighting.setEnabled(true);
  await until(() => external.shapes().length === 1);
  await until(() => new Set(lastLeds(srv, 0)).size > 1, 3000);   // the ticker repaints
  const leds = [...lastLeds(srv, 0), ...lastLeds(srv, 1)];
  assert.ok(leds.every((c) => /^\d+,0,0$/.test(c)), 'in the look\'s red: ' + leds.join(' '));

  lighting.setAnimation({ style: 'breathe', palette: ['#ff0000'], chain: true });
  await until(() => lastLeds(srv, 0)[0] !== lastLeds(srv, 1)[0], 3000);
  assert.equal(new Set(lastLeds(srv, 0)).size, 1, 'breathing: each controller one colour, out of step with the next');

  lighting.setDeviceMode(id, { mode: 'color', color: '#00ff00' });
  const allLeds = () => [...lastLeds(srv, 0), ...lastLeds(srv, 1)];
  const green = (c) => /^0,([1-9]\d*),0$/.test(c);
  await until(() => allLeds().every(green));
  await settle();
  const before = count();
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(count(), before, 'a fixed colour is not sent again at every tick');

  lighting.setDeviceMode(id, { mode: 'off' });
  await until(() => allLeds().every((c) => c === '0,0,0'));
});
