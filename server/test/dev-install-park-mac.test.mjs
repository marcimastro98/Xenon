// park.mjs on a Mac (tools/dev-install/park-mac.mjs): the places a Mac install owns and the
// processes that are its own. When it may run is park-lib's refuse, tested in dev-install-park.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs';
import { macPlaces, macParkDir, macOwnProcesses, parsePs, AGENT_LABEL } from '../../tools/dev-install/park-mac-lib.mjs';
import { refuse, parkDir } from '../../tools/dev-install/park-lib.mjs';

const HOME = '/Users/someone';

test('the app first, then every Library place the shell and the engine write', () => {
  const p = macPlaces(HOME);
  assert.equal(p[0], '/Applications/Xenon.app', 'park refuses without the app');
  assert.ok(p.includes(`${HOME}/Library/Application Support/Xenon`), 'the engine and its data');
  assert.ok(p.includes(`${HOME}/Library/WebKit/com.marcimastro98.xenon`), "the dashboard's localStorage");
  assert.ok(p.includes(`${HOME}/Library/LaunchAgents/${AGENT_LABEL}.plist`), 'the login agent');
  assert.equal(new Set(p).size, p.length);
  assert.ok(!p.includes(macParkDir(HOME)), 'the notes are never parked or cleared');
  assert.deepEqual(macPlaces(''), []);
  assert.deepEqual(macPlaces('relative/home'), []);
});

test('the places match what the Mac install writes', () => {
  const src = (rel) => readFileSync(new URL(`../../apps/native/src-tauri/src/${rel}`, import.meta.url), 'utf8');
  assert.match(src('engine_install/macos.rs'), /const LABEL: &str = "com\.marcimastro98\.xenon\.backend";/);
  assert.match(src('engine_install/macos.rs'), /Library\/Application Support\/Xenon/);
  assert.match(src('engine_install/macos.rs'), /Library\/Logs\/Xenon/);
  const conf = JSON.parse(readFileSync(new URL('../../apps/native/src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  assert.equal(conf.identifier, 'com.marcimastro98.xenon');
});

test('only processes running from those places, never a parked copy or this one', () => {
  const owned = macPlaces(HOME);
  const list = parsePs([
    '  101 /Applications/Xenon.app/Contents/MacOS/xenon-native',
    `  102 ${HOME}/Library/Application Support/Xenon/node-runtime/bin/node ${HOME}/Library/Application Support/Xenon/server/server.js`,
    `  103 ${HOME}/Library/Application Support/Xenon-parked/x`,
    '  104 /Applications/Xenon.app.parked/Contents/MacOS/xenon-native',
    '  105 /usr/bin/node /Applications/Xenon.app/Contents/Resources/x.js',
    'garbage',
  ].join('\n'));
  assert.equal(list.length, 5);
  assert.deepEqual(macOwnProcesses(list, owned, 999).map((p) => p.pid), [101, 102, 105]);
  assert.deepEqual(macOwnProcesses(list, owned, 105).map((p) => p.pid), [101, 102]);
});

test('the same refusals as on Windows, and the Windows notes folder needs Windows', () => {
  const n = macPlaces(HOME).length;
  const none = Array(n).fill(false);
  assert.match(refuse('park', { manifest: null, live: none, parked: none }), /no Xenon installed/);
  assert.match(refuse('clear', { manifest: null, live: none, parked: none }), /nothing is parked/);
  assert.equal(parkDir({}), '');
});
