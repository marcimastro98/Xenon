'use strict';
// The temperature a drive reports about itself, asked of Windows: no driver, no
// administrator, no other program (IOCTL_STORAGE_QUERY_PROPERTY on a handle opened with no
// access). Only solid-state drives are asked: asking a spinning disk could keep it from
// sleeping, or wake it.

const QUERY_PROPERTY = 0x002d1400;
const GET_DEVICE_NUMBER = 0x002d1080;
const SEEK_PENALTY = 7;    // STORAGE_PROPERTY_ID
const TEMPERATURE = 52;    // StorageDeviceTemperatureProperty, Windows 10 on
const DRIVES_LOOKED_AT = 32;

const property = (id) => { const query = Buffer.alloc(12); query.writeUInt32LE(id, 0); return query; };

// Koffi, loaded at the first read. Every call runs on its worker threads.
function windowsCalls() {
  const koffi = require('koffi');
  const k32 = koffi.load('kernel32.dll');
  const createFile = k32.func('intptr_t __stdcall CreateFileW(str16 path, uint32 access, uint32 share, void *security, uint32 creation, uint32 flags, intptr_t template)');
  const control = k32.func('bool __stdcall DeviceIoControl(intptr_t handle, uint32 code, void *input, uint32 inputSize, void *output, uint32 outputSize, _Out_ uint32 *returned, void *overlapped)');
  const closeHandle = k32.func('bool __stdcall CloseHandle(intptr_t handle)');
  const run = (fn, ...args) => new Promise((resolve, reject) => fn.async(...args, (err, res) => (err ? reject(err) : resolve(res))));
  return {
    // Share read and write, open existing.
    async open(path) {
      const handle = await run(createFile, path, 0, 3, null, 3, 0, 0);
      return Number(handle) === -1 ? null : handle;
    },
    async ask(handle, code, input, size) {
      const output = Buffer.alloc(size);
      const returned = [0];
      const ok = await run(control, handle, code, input, input ? input.length : 0, output, size, returned, null);
      return ok ? output.subarray(0, returned[0]) : null;
    },
    close: (handle) => run(closeHandle, handle),
  };
}

// STORAGE_TEMPERATURE_DATA_DESCRIPTOR: the count at 12, the first sensor's °C at 26.
function celsiusOf(answer) {
  if (!answer || answer.length < 28 || answer.readUInt16LE(12) < 1) return null;
  const celsius = answer.readInt16LE(26);
  return celsius > 0 && celsius < 130 ? celsius : null;
}

function createDriveTemps(calls) {
  async function on(path, use) {
    const handle = await calls.open(path);
    if (handle === null) return null;
    try { return await use(handle); } finally { await calls.close(handle); }
  }

  const driveTemp = (number) => on(`\\\\.\\PhysicalDrive${number}`, async (handle) => {
    // Unknown (a USB bridge that does not say) counts as spinning: not asked.
    const spins = await calls.ask(handle, QUERY_PROPERTY, property(SEEK_PENALTY), 12);
    if (!spins || spins.length < 9 || spins[8] !== 0) return null;
    return celsiusOf(await calls.ask(handle, QUERY_PROPERTY, property(TEMPERATURE), 512));
  });

  // The physical drive under a letter; null for a network drive or a volume over several disks.
  const driveOf = (letter) => on(`\\\\.\\${letter}`, async (handle) => {
    const answer = await calls.ask(handle, GET_DEVICE_NUMBER, null, 12);
    return answer && answer.length >= 8 ? answer.readUInt32LE(4) : null;
  });

  // { byDrive: { 0: 41 }, byLetter: { 'C:': 41 } }, only what answered.
  return async function read(letters) {
    const byDrive = {};
    for (let number = 0; number < DRIVES_LOOKED_AT; number++) {
      const celsius = await driveTemp(number);
      if (celsius !== null) byDrive[number] = celsius;
    }
    const byLetter = {};
    for (const letter of letters) {
      const number = await driveOf(letter);
      if (number !== null && number in byDrive) byLetter[letter] = byDrive[number];
    }
    return { byDrive, byLetter };
  };
}

let real = null;
function readDriveTemps(letters) {
  if (!real) real = createDriveTemps(windowsCalls());
  return real(letters);
}

module.exports = { readDriveTemps, createDriveTemps };
