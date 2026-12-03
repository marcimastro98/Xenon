import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const openrgb = require('../lighting-providers/openrgb.js');

// --- helpers to build a synthetic controller-data blob (OpenRGB NetworkProtocol) ---
function str(s) {
  const utf = Buffer.from(s + '\0', 'utf8'); // OpenRGB strings carry a trailing NUL in the length
  const out = Buffer.alloc(2 + utf.length);
  out.writeUInt16LE(utf.length, 0);
  utf.copy(out, 2);
  return out;
}
function u16(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n, 0); return b; }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function i32(n) { const b = Buffer.alloc(4); b.writeInt32LE(n, 0); return b; }

// Minimal proto-4 controller blob: the modes given (none by default), one zone, no segments.
function modeBlob({ name, flags, colorMode }) {
  return Buffer.concat([
    str(name), i32(0), u32(flags), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(colorMode),
    u16(1), u32(0x0000ff),   // one mode colour
  ]);
}
function controllerBlob({ name, vendor, zoneLeds, numLeds, modes = [] }) {
  return Buffer.concat([
    u32(0),            // data_size (unused by the parser)
    u32(0),            // device type
    str(name),
    str(vendor),
    str('desc'), str('1.0'), str('serial'), str('loc'),
    u16(modes.length), // numModes
    i32(0),            // active mode
    ...modes.map(modeBlob),
    u16(1),            // numZones
    str('Zone 1'), i32(0), u32(0), u32(zoneLeds), u32(zoneLeds),
    u16(0),            // matrixLen
    u16(0),            // numSegments (proto >= 4)
    u16(numLeds),      // top-level LED count
  ]);
}

test('openrgb header() writes the ORGB magic + LE fields', () => {
  const h = openrgb._header(3, 1050, 42);
  assert.equal(h.length, 16);
  assert.equal(h.toString('ascii', 0, 4), 'ORGB');
  assert.equal(h.readUInt32LE(4), 3);    // device id
  assert.equal(h.readUInt32LE(8), 1050); // packet id
  assert.equal(h.readUInt32LE(12), 42);  // data length
});

test('openrgb splitHostPort defaults to 6742 and honours an explicit port', () => {
  assert.deepEqual(openrgb._splitHostPort('192.168.1.5'), { ip: '192.168.1.5', port: 6742 });
  assert.deepEqual(openrgb._splitHostPort('192.168.1.5:7000'), { ip: '192.168.1.5', port: 7000 });
  assert.deepEqual(openrgb._splitHostPort(' 127.0.0.1 '), { ip: '127.0.0.1', port: 6742 });
});

test('openrgb splitHostPort reads an IPv6 address bare or in brackets', () => {
  assert.deepEqual(openrgb._splitHostPort('::1'), { ip: '::1', port: 6742 });
  assert.deepEqual(openrgb._splitHostPort('[::1]'), { ip: '::1', port: 6742 });
  assert.deepEqual(openrgb._splitHostPort('[fe80::2]:7000'), { ip: 'fe80::2', port: 7000 });
});

test('openrgb parseController reads name/vendor/LED count (proto 4)', () => {
  const blob = controllerBlob({ name: 'ASUS Aura MB', vendor: 'ASUSTek', zoneLeds: 10, numLeds: 10 });
  const info = openrgb._parseController(blob, 4);
  assert.equal(info.name, 'ASUS Aura MB');
  assert.equal(info.vendor, 'ASUSTek');
  assert.equal(info.numLeds, 10);
  assert.equal(openrgb._parseLedCount(blob, 4), 10);
});

test('openrgb parseController reads each mode name, flags and colour mode (proto 4)', () => {
  const modes = [{ name: 'Direct', flags: 1 << 5, colorMode: 1 }, { name: 'Rainbow Wave', flags: 1 | 1 << 9, colorMode: 0 }];
  const info = openrgb._parseController(controllerBlob({ name: 'Corsair DDR5', vendor: 'Corsair', zoneLeds: 10, numLeds: 10, modes }), 4);
  assert.deepEqual(info.modes, modes);
  assert.equal(info.numLeds, 10, 'the blob is read through to its LED count');
});

test('openrgb parseController falls back to the zone LED sum when numLeds is 0', () => {
  const blob = controllerBlob({ name: 'RAM', vendor: 'Generic', zoneLeds: 8, numLeds: 0 });
  assert.equal(openrgb._parseController(blob, 4).numLeds, 8);
});

test('openrgb parseController survives a truncated blob (returns 0 LEDs)', () => {
  const info = openrgb._parseController(Buffer.alloc(6), 4);
  assert.equal(info.numLeds, 0);
});

test('openrgb skips Corsair controllers so it never fights iCUE', () => {
  assert.ok(openrgb._isCorsairController({ name: 'Corsair Vengeance RGB', vendor: '' }));
  assert.ok(openrgb._isCorsairController({ name: 'K95 Platinum', vendor: 'Corsair' }));
  assert.ok(!openrgb._isCorsairController({ name: 'ASUS Aura MB', vendor: 'ASUSTek' }));
});

// OpenRGB is never found by Scan (lighting-external.js: manualOnly): the guide says to add it,
// and the address of this PC is already in the field.
test('the OpenRGB guide says to add it with this PC address, in every language, and never to scan', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../js/i18n/', import.meta.url);
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const line = fs.readFileSync(new URL(file, dir), 'utf8').split('\n').find((l) => l.includes('lighting_desc_openrgb:'));
    assert.ok(line, file);
    assert.match(line, /127\.0\.0\.1/, file);
    assert.match(line, /SDK Server/, file);
    assert.match(line, /PawnIO/, file + ': on Windows OpenRGB reads memory only with PawnIO, as administrator (tested on Corsair DDR5, 3 Dec 2026)');
    assert.doesNotMatch(line, /Settings → SDK Server|⚠/, file);
  }
  const page = fs.readFileSync(new URL('../js/lighting/lighting-connections.js', import.meta.url), 'utf8');
  assert.match(page, /if \(p\.id === 'openrgb' && !hereAdded\) input\.value = OPENRGB_HERE;/);
});
