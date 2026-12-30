// The pump screens Xenon knows (pump-screen/models.js), the iCUE installed (icue-version.js), the
// widget's manifest for it (icue.js) and what the first run can offer for the pump (offer.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { MODELS, modelOf, CORSAIR, NZXT } = require('../pump-screen/models.js');
const { pumpsIn } = require('../pump-screen/detect.js');
const { icueVersion, versionIn, atLeast } = require('../pump-screen/icue-version.js');
const { manifestFor } = require('../pump-screen/icue.js');
const { createOffer } = require('../pump-screen/offer.js');
const Route = require('../js/pump/face-route.js');

// A program's bytes with its fixed version block.
function program(major, minor, build = 0, revision = 0) {
  const b = Buffer.alloc(200, 1);
  Buffer.from([0xbd, 0x04, 0xef, 0xfe]).copy(b, 96);
  b.writeUInt32LE(major * 65536 + minor, 104);
  b.writeUInt32LE(build * 65536 + revision, 108);
  return b;
}

test('every model has one id, a name, a glass and the program that reaches it', () => {
  const ids = MODELS.map((m) => `${m.vendorId}:${m.productId}`);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of MODELS) {
    assert.deepEqual(modelOf(m.vendorId, m.productId), m);
    assert.ok(m.model.length > 3 && ['round', 'square'].includes(m.shape));
    assert.equal(m.route, m.vendorId === NZXT ? 'cam' : 'icue');
    const [found] = pumpsIn([m]);
    assert.equal(found.model, m.model);
    assert.equal(found.direct, m.productId === 0x0c4e, 'Xenon draws by itself only on the screen tried for real');
  }
  assert.equal(modelOf(CORSAIR, 0x0c3f), null, 'the iCUE LINK hub is no screen');
});

test('a CORSAIR device that names itself an LCD is found with its own name; others are not', () => {
  const [one] = pumpsIn([{ vendorId: CORSAIR, productId: 0x9999, product: ' CORSAIR NAUTILUS II LCD ' }]);
  assert.equal(one.model, 'CORSAIR NAUTILUS II LCD');
  assert.equal(one.route, 'icue');
  assert.deepEqual(pumpsIn([{ vendorId: CORSAIR, productId: 0x9998, product: 'CORSAIR K70' }, { vendorId: NZXT, productId: 0x9999, product: 'Kraken LCD' }]), []);
});

test('the version is read from the program\'s own bytes, and a file without one says none', () => {
  assert.deepEqual(versionIn(program(5, 54, 46, 2)), [5, 54, 46, 2]);
  assert.equal(versionIn(Buffer.alloc(64)), null);
  assert.equal(versionIn(program(5, 54).subarray(0, 106)), null, 'cut short');
  assert.equal(atLeast([5, 54], 5, 54), true);
  assert.equal(atLeast([6, 0], 5, 54), true);
  assert.equal(atLeast([5, 53], 5, 54), false);
  assert.equal(atLeast(null, 5, 54), false);
});

test('the newest iCUE in the folders is the one that counts; none is null', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'xenon-icue-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(await icueVersion({ roots: [root, join(root, 'missing')] }), null);
  for (const [name, minor] of [['Corsair iCUE5 Software', 54], ['Old', 20]]) {
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'iCUE.exe'), program(5, minor));
  }
  assert.deepEqual((await icueVersion({ roots: [root] })).slice(0, 2), [5, 54]);
});

test('the rectangular screens are asked for only where iCUE knows them', () => {
  const base = { min_app_version: '5.0', supported_devices: [{ type: 'pump_lcd' }] };
  assert.equal(manifestFor(base, null), base);
  assert.equal(manifestFor(base, [5, 53, 0, 0]), base);
  const now = manifestFor(base, [5, 54, 46, 0]);
  assert.deepEqual(now.supported_devices, [{ type: 'pump_lcd' }, { type: 'pump_dashboard_lcd' }]);
  assert.equal(now.min_app_version, '5.54');
  assert.equal(base.supported_devices.length, 1, 'the package\'s own manifest is left as it is');
});

test('a panel that is nearly square is a square, not a round glass', () => {
  const shape = (width, height) => Route.route(new URLSearchParams({ via: 'icue' }), null, width, height).shape;
  assert.equal(shape(480, 480), 'round');
  for (const [w, h] of [[624, 696], [696, 624]]) assert.equal(shape(w, h), 'square', `${w}x${h}`);
});

const PUMP = { brand: 'corsair', model: 'CORSAIR iCUE LINK LCD', shape: 'round', route: 'icue', direct: true };
const offerOf = (o = {}) => createOffer({
  detect: async () => o.pumps ?? [PUMP], direct: o.direct === undefined ? { free: async () => true } : o.direct,
  isOn: async () => o.on === true, hasIcue: async () => o.icue !== false,
})();

test('the pump is offered the shortest way: at once when its screen is free, else through its program', async () => {
  assert.deepEqual(await offerOf(), { brand: 'corsair', model: 'CORSAIR iCUE LINK LCD', shape: 'round', way: 'direct', on: false });
  assert.equal((await offerOf({ direct: { free: async () => false } })).way, 'icue');
  assert.equal((await offerOf({ direct: { free: async () => { throw new Error('no'); } } })).way, 'icue');
  assert.equal((await offerOf({ direct: null })).way, 'icue');
  assert.equal((await offerOf({ on: true })).on, true);
});

test('no pump, or a CORSAIR one with no iCUE to go through, is no offer; an NZXT one needs no iCUE', async () => {
  assert.equal(await offerOf({ pumps: [] }), null);
  assert.equal(await offerOf({ direct: null, icue: false }), null);
  assert.equal((await offerOf({ pumps: [{ ...PUMP, brand: 'nzxt', route: 'cam', direct: false }], icue: false })).way, 'cam');
});
