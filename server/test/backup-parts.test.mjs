// A backup whose parts cannot all be read just now says which it left out (server/settings/backup-parts.js), and the page tells it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { engineSource } from './engine-source.mjs';
import { appStrings } from './i18n-source.mjs';

const require = createRequire(import.meta.url);
const { createBackupParts } = require('../settings/backup-parts.js');
const IT = appStrings().it;
const held = async () => { throw Object.assign(new Error('held'), { code: 'EBUSY' }); };

test('a part that cannot be read stops no other and is named', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { part, leftOut } = createBackupParts();
  assert.deepEqual([await part('deck', async () => 1, null), await part('bit', held, null), await part('tasks', async () => [], [])], [1, null, []]);
  assert.deepEqual(leftOut, ['bit']);
});

test('no part of the engine\'s backup is lost in silence', () => {
  const source = engineSource();
  const make = source.slice(source.indexOf('async function buildBackup('), source.indexOf('async function saveBackupToDisk('));
  assert.doesNotMatch(make, /\.catch\(/);
  assert.match(make, /leftOut,/);
});

function page(answer, header = '') {
  const shown = [];
  const sandbox = {
    console: { error: () => {} }, document: { querySelector: () => null, getElementById: () => null, addEventListener: () => {} },
    isEmbeddedView: () => !header, showHubToast: (_app, title, meta) => shown.push([title, meta]), XenonToast: { show: ({ type, title, message }) => shown.push([type, title, message]) }, t: (key) => IT[key],
    XenonSaveFile: { today: () => 'x', JSON_TYPE: {}, save: async ({ make }) => { await make(); return 'saved'; } },
    fetch: async () => ({ ok: true, json: async () => answer, blob: async () => ({}), headers: { get: () => header } }),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(new URL('../js/settings/backup-reset.js', import.meta.url), 'utf8'), sandbox);
  return { shown, make: () => sandbox.exportBackup() };
}

test('the page says what is missing, saved by the PC or by the browser', async () => {
  const again = 'Rifai il backup tra poco.';
  const onDisk = page({ ok: true, path: 'C:/b.json', leftOut: ['bit', 'tasks'] });
  await onDisk.make();
  assert.deepEqual(onDisk.shown, [['warning', 'Backup fatto, ma non completo', `Manca: Bit, Task. ${again} · C:/b.json`]]);
  const saved = page(null, 'bit');
  await saved.make();
  assert.deepEqual(saved.shown, [['warning', 'Backup fatto, ma non completo', `Manca: Bit. ${again}`]]);
  const whole = page({ ok: true, path: 'C:/b.json', leftOut: [] });
  await whole.make();
  assert.deepEqual(whole.shown, [[IT.settings_backup_saved, 'C:/b.json']]);
});
