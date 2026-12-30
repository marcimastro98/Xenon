'use strict';
// How warm each drive is, for the disk card and the SDK's `disks` and `diskIo`. Windows asks
// the drive (drive-temps-windows.js), Linux reads what the kernel publishes, macOS has no
// collector for it. Spinning disks are not asked on either.

const { createLazyReading } = require('../system/lazy-reading.js');
const { nativeCollectors } = require('../system/native-collectors.js');
const { readDriveTemps } = require('./drive-temps-windows.js');
const { diskLetters } = require('./letters-state.js');

// Drives warm slowly.
const EVERY_MS = 30000;
const STALE_MS = 90000;

async function read() {
  if (nativeCollectors) return { byLetter: nativeCollectors.mountTemps ? await nativeCollectors.mountTemps() : {}, byDrive: {} };
  if (process.platform !== 'win32') return { byLetter: {}, byDrive: {} };
  return readDriveTemps((diskLetters.cache.letters || ['C']).map((letter) => `${letter}:`));
}

function createDiskTemps(reading) {
  return {
    // The card's list of disks, each with `temperature`, null where it cannot be read.
    withTemps(disks) {
      const known = reading();
      return disks?.map((disk) => ({ ...disk, temperature: known?.byLetter[disk.drive] ?? null })) ?? null;
    },
    // The warmest drive of that list that says, for who shows one number (`diskTemp`).
    hottest(disks) {
      const temps = (disks ?? []).map((disk) => disk.temperature).filter(Number.isFinite);
      return temps.length ? Math.max(...temps) : null;
    },
    // The drives as entries of the Windows sensor list, which LibreHardwareMonitor is not asked for.
    sensorRows() {
      return Object.entries(reading()?.byLetter ?? {}).filter(([, value]) => Number.isFinite(value))
        .map(([drive, value]) => ({ id: `drive/${drive}`, hw: drive, hwKind: 'storage', type: 'temperature', name: 'Drive', value, unit: '°C' }));
    },
    // One physical disk of the `diskIo` rows, named `phys<N>` on Windows.
    ofPhysical(id) {
      const number = /^phys(\d+)$/.exec(id)?.[1];
      return number === undefined ? null : reading()?.byDrive[number] ?? null;
    },
  };
}

const diskTemps = createDiskTemps(createLazyReading({ everyMs: EVERY_MS, staleMs: STALE_MS, read }));

module.exports = { ...diskTemps, createDiskTemps };
