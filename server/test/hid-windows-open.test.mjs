// hid-windows.js open(): Windows keeps a mouse or keyboard collection for itself and refuses
// read/write access to it. A reader that only sends feature reports (a Razer mouse answers
// on its mouse collection) may open it with no access, as hidapi does; nobody else does.
// koffi is a stand-in here: no DLL is loaded and no device is touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const READ_WRITE = 0xC0000000;
const INVALID = -1;

function withFakeKoffi(answer) {
  const opened = [];
  const calls = {
    CreateFileW: (path, access) => { opened.push([path, access]); return answer(path, access); },
    CloseHandle: () => true,
    HidD_SetFeature: () => true,
    HidD_GetFeature: () => true,
  };
  const func = (sig) => {
    const name = /__stdcall (\w+)/.exec(sig)[1];
    const f = () => {};
    f.async = (...args) => { const done = args.pop(); done(null, (calls[name] || (() => false))(...args)); };
    return f;
  };
  const koffi = { struct() {}, load: () => ({ func }) };
  const koffiId = require.resolve('koffi');
  const hidId = require.resolve('../hid/hid-windows.js');
  const before = require.cache[koffiId];
  require.cache[koffiId] = { id: koffiId, filename: koffiId, loaded: true, exports: koffi };
  delete require.cache[hidId];
  const hid = require('../hid/hid-windows.js');
  const restore = () => {
    delete require.cache[hidId];
    if (before) require.cache[koffiId] = before; else delete require.cache[koffiId];
  };
  return { hid, opened, restore };
}

// The mouse collection refuses read/write, as Windows does; a vendor one takes it.
const windowsLike = (path, access) => (path === 'mouse' && access === READ_WRITE ? INVALID : 7);

test('a mouse collection opens with no access only for a reader that asks for it', async () => {
  const { hid, opened, restore } = withFakeKoffi(windowsLike);
  try {
    await assert.rejects(hid.open({ path: 'mouse', featureLength: 91 }), /could not open/, 'by default, as before');
    assert.deepEqual(opened, [['mouse', READ_WRITE]]);
    opened.length = 0;
    const link = await hid.open({ path: 'mouse', featureLength: 91 }, { noAccess: true });
    assert.deepEqual(opened, [['mouse', READ_WRITE], ['mouse', 0]], 'read/write first, then no access');
    await link.setFeature([0, 1, 2]);
    await link.close();
  } finally { restore(); }
});

test('a collection that takes read/write is opened as before, once', async () => {
  const { hid, opened, restore } = withFakeKoffi(windowsLike);
  try {
    const link = await hid.open({ path: 'vendor', featureLength: 64 }, { noAccess: true });
    assert.deepEqual(opened, [['vendor', READ_WRITE]]);
    await link.close();
  } finally { restore(); }
});

test('a device that refuses even no access is still an error', async () => {
  const { hid, restore } = withFakeKoffi(() => INVALID);
  try {
    await assert.rejects(hid.open({ path: 'gone', featureLength: 91 }, { noAccess: true }), /could not open/);
  } finally { restore(); }
});

test('the Razer reader asks for it, for every interface it tries', async () => {
  const razer = require('../device-battery/razer.js');
  const asked = [];
  const hid = { open: async (info, opts) => { asked.push([info.productId, opts]); throw new Error('could not open the USB device'); } };
  assert.deepEqual(await razer.readRazerDevices(hid, [{ productId: 0xab, product: 'Razer Basilisk V3 Pro' }]), []);
  assert.deepEqual(asked, [[0xab, { noAccess: true }]]);
});
