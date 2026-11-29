// tools/dev-install/park.mjs puts the installed Xenon aside for a new-install trial and brings it
// back. These rules decide what it touches, so they are what keeps the real install safe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  places, shortcuts, installerKey, ownProcesses, refuse, readManifest, regValue, PARKED,
} from '../../tools/dev-install/park-lib.mjs';

const ENV = { LOCALAPPDATA: 'C:\\Users\\tester\\AppData\\Local', APPDATA: 'C:\\Users\\tester\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\tester' };
const owned = places(ENV);

test('the places are the engine, the app, its settings and its web profile', () => {
  assert.deepEqual(owned, [
    'C:\\Users\\tester\\AppData\\Local\\Programs\\Xenon',
    'C:\\Users\\tester\\AppData\\Local\\Xenon',
    'C:\\Users\\tester\\AppData\\Roaming\\com.marcimastro98.xenon',
    'C:\\Users\\tester\\AppData\\Local\\com.marcimastro98.xenon',
  ]);
  assert.deepEqual(places({}), [], 'no environment: nothing');
  assert.equal(shortcuts(ENV).length, 2);
});

test('the installer key comes from the app config, never written in the tool', () => {
  assert.equal(installerKey({ productName: 'Xenon', bundle: { publisher: 'Someone' } }), 'HKCU\\Software\\Someone\\Xenon');
  assert.equal(installerKey({ productName: 'Xenon' }), '');
});

test('only processes running from those places are stopped, never this one or a parked copy', () => {
  const list = [
    { pid: 1, path: 'C:\\Program Files\\nodejs\\node.exe', cmd: '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\tester\\AppData\\Local\\Programs\\Xenon\\server\\server.js"' },
    { pid: 2, path: 'C:\\Users\\tester\\AppData\\Local\\Xenon\\xenon-native.exe', cmd: '' },
    { pid: 3, path: 'C:\\Users\\tester\\AppData\\Local\\Programs\\Xenon.parked\\server\\helper\\xenon-helper.exe', cmd: '' },
    { pid: 4, path: 'C:\\Program Files\\nodejs\\node.exe', cmd: 'node tools/dev-install/park.mjs park' },
    { pid: 5, path: 'C:\\Users\\tester\\AppData\\Local\\XenonOther\\x.exe', cmd: '' },
    { pid: 6, path: null, cmd: 'powershell -File c:\\users\\tester\\appdata\\local\\programs\\xenon\\server\\pwsh-worker.ps1' },
  ];
  assert.deepEqual(ownProcesses(list, owned, 4).map((p) => p.pid), [1, 2, 6]);
  assert.deepEqual(ownProcesses(list, owned, 1).map((p) => p.pid), [2, 6], 'never itself');
});

const manifest = { v: 1, places: owned, moved: [owned[0], owned[1]], tasks: ['Xenon App'], shortcuts: [], run: '' };

test('park only a real install, once', () => {
  assert.equal(refuse('park', { manifest: null, live: [true], parked: [] }), '');
  assert.match(refuse('park', { manifest, live: [true], parked: [] }), /already parked/);
  assert.match(refuse('park', { manifest: null, live: [true], parked: [false, true] }), new RegExp(PARKED.replace('.', '\\.')));
  assert.match(refuse('park', { manifest: null, live: [false], parked: [] }), /no Xenon installed/);
});

test('clear and restore never run without a parked Xenon whose folders are all there', () => {
  assert.match(refuse('clear', { manifest: null, live: [true], parked: [] }), /nothing is parked/);
  assert.match(refuse('restore', { manifest: null }), /nothing is parked/);
  assert.match(refuse('restore', { manifest, parked: [true, false] }), /not all there/);
  assert.equal(refuse('clear', { manifest, parked: [true, true, false, false] }), '', 'a place never moved is not required');
  assert.match(refuse('wipe', { manifest }), /unknown action/);
});

test('a manifest is trusted only in its own shape', () => {
  assert.deepEqual(readManifest(JSON.stringify(manifest)), manifest);
  assert.equal(readManifest('{'), null);
  assert.equal(readManifest(JSON.stringify({ ...manifest, moved: ['C:\\Windows'] })), null, 'it only moves its own places');
  assert.equal(readManifest(JSON.stringify({ ...manifest, v: 2 })), null);
});

test('the startup value is read from reg query', () => {
  const out = '\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    Xenon    REG_SZ    "C:\\Users\\tester\\AppData\\Local\\Xenon\\xenon-native.exe" --autostart\r\n';
  assert.equal(regValue(out, 'Xenon'), '"C:\\Users\\tester\\AppData\\Local\\Xenon\\xenon-native.exe" --autostart');
  assert.equal(regValue('ERROR: not found', 'Xenon'), '');
});
