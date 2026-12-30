// The temperature a drive reports about itself: who is asked, what is believed, and where the
// number goes. Windows is played by a fake that answers like the real structures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createDriveTemps } = require('../disk/drive-temps-windows.js');
const { createDiskTemps } = require('../disk/drive-temps.js');
const { tempsByMount, readDriveTemps } = require('../platform/linux-disks.js');

const seekPenalty = (spins) => { const out = Buffer.alloc(12); out[8] = spins ? 1 : 0; return out; };
const temperature = (celsius) => {
  const out = Buffer.alloc(40);
  out.writeUInt16LE(1, 12);
  out.writeInt16LE(celsius, 26);
  return out;
};
const deviceNumber = (n) => { const out = Buffer.alloc(12); out.writeUInt32LE(n, 4); return out; };

// drives: { 0: { spins, celsius } }, letters: { 'C:': 0 }
function fakeWindows({ drives, letters = {} }) {
  const log = { asked: [], open: 0 };
  const calls = {
    async open(path) {
      const name = path.slice(4);
      const drive = /^PhysicalDrive(\d+)$/.exec(name)?.[1];
      if (drive !== undefined ? !(drive in drives) : !(name in letters)) return null;
      log.open++;
      return name;
    },
    async ask(name, code, input) {
      if (name in letters) return letters[name] === null ? null : deviceNumber(letters[name]);
      const number = Number(name.replace('PhysicalDrive', ''));
      const drive = drives[number];
      const id = input.readUInt32LE(0);
      log.asked.push([number, id]);
      if (id === 7) return drive.spins === undefined ? null : seekPenalty(drive.spins);
      return drive.answer !== undefined ? drive.answer : temperature(drive.celsius);
    },
    async close() { log.open--; },
  };
  return { calls, log };
}

test('solid-state drives are asked, spinning and unknown ones are left alone', async () => {
  const { calls, log } = fakeWindows({
    drives: { 0: { spins: true, celsius: 29 }, 1: { spins: false, celsius: 29 }, 3: { spins: false, celsius: 41 }, 4: { celsius: 33 } },
    letters: { 'C:': 3, 'D:': 0, 'E:': 1, 'N:': null },
  });
  const answer = await createDriveTemps(calls)(['C:', 'D:', 'E:', 'N:', 'Q:']);
  assert.deepEqual(answer, { byDrive: { 1: 29, 3: 41 }, byLetter: { 'C:': 41, 'E:': 29 } });
  assert.deepEqual(log.asked.filter(([, id]) => id === 52).map(([n]) => n), [1, 3], 'the temperature is asked of nobody else');
  assert.equal(log.open, 0, 'every handle is closed');
});

test('an answer that is not a temperature is not believed', async () => {
  const short = Buffer.alloc(20);
  const none = Buffer.alloc(40);
  const { calls } = fakeWindows({
    drives: { 0: { spins: false, celsius: 0 }, 1: { spins: false, celsius: 255 }, 2: { spins: false, answer: short }, 3: { spins: false, answer: none }, 4: { spins: false, answer: null } },
  });
  assert.deepEqual(await createDriveTemps(calls)([]), { byDrive: {}, byLetter: {} });
});

test('the card gets it by drive, the diskIo rows by physical number', () => {
  const temps = createDiskTemps(() => ({ byLetter: { 'C:': 41 }, byDrive: { 3: 41 } }));
  assert.deepEqual(temps.withTemps([{ drive: 'C:' }, { drive: 'D:' }]), [{ drive: 'C:', temperature: 41 }, { drive: 'D:', temperature: null }]);
  assert.equal(temps.ofPhysical('phys3'), 41);
  assert.equal(temps.ofPhysical('phys0'), null);
  assert.equal(temps.ofPhysical('nvme0n1'), null);
  const nothing = createDiskTemps(() => null);
  assert.equal(nothing.withTemps(null), null);
  assert.deepEqual(nothing.withTemps([{ drive: 'C:' }]), [{ drive: 'C:', temperature: null }]);
  assert.equal(nothing.ofPhysical('phys3'), null);
});

test('the warmest drive is the one number, and each drive is a row of the sensor list', () => {
  const temps = createDiskTemps(() => ({ byLetter: { 'C:': 41, 'D:': null, 'E:': 48 }, byDrive: {} }));
  assert.equal(temps.hottest([{ temperature: 41 }, { temperature: null }, { temperature: 48 }]), 48);
  assert.equal(temps.hottest([{ temperature: null }]), null);
  assert.equal(temps.hottest(null), null);
  const rows = temps.sensorRows();
  assert.deepEqual(rows.map((r) => [r.id, r.hw, r.value]), [['drive/C:', 'C:', 41], ['drive/E:', 'E:', 48]]);
  const { normalizeSensorCatalog } = require('../js/system/sensor-sources.js');
  assert.equal(normalizeSensorCatalog(rows).length, 2, 'the list keeps these entries');
  assert.deepEqual(createDiskTemps(() => null).sensorRows(), []);
});

test('Linux: a mount takes the temperature of the disk its partition is on, and only that one', () => {
  const mounts = [{ dev: 'nvme0n1p2', mount: '/' }, { dev: 'sda1', mount: '/a' }, { dev: 'sdaa1', mount: '/b' }, { dev: 'mapper/vg-x', mount: '/c' }];
  assert.deepEqual(tempsByMount(mounts, { nvme0n1: 40, sda: 30 }), { '/': 40, '/a': 30 });
});

test('Linux: a SATA disk and an nvme controller both give their chip\'s reading', async () => {
  const hwmon = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-hwmon-'));
  const chip = (name, inside, milli) => {
    fs.mkdirSync(path.join(hwmon, name, 'device', ...inside), { recursive: true });
    fs.writeFileSync(path.join(hwmon, name, 'temp1_input'), String(milli));
  };
  try {
    chip('hwmon0', ['block', 'sda'], 31000);
    chip('hwmon1', ['nvme0n1'], 41850);
    chip('hwmon2', ['nvme1c1n1'], 38000);
    chip('hwmon3', ['power'], 55000);   // a chip that is no disk
    assert.deepEqual({ ...await readDriveTemps({ hwmon }) }, { sda: 31, nvme0n1: 41.9, nvme1n1: 38 });
    assert.deepEqual({ ...await readDriveTemps({ hwmon, skip: async (disk) => disk === 'sda' }) }, { nvme0n1: 41.9, nvme1n1: 38 });
  } finally { fs.rmSync(hwmon, { recursive: true, force: true }); }
});
