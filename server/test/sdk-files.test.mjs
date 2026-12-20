// A widget reading files on this PC (manifest `files`, POST /sdk/files): only what the manifest
// declares and the person granted, never through a link that leads elsewhere, never inside Xenon's
// own folder, text only and capped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { normalizeFilePath, normalizeManifestFiles } = require('../widget-sdk/manifest-files.js');
const { readDeclared, FILE_MAX, FOLDER_ENTRIES_MAX } = require('../widget-sdk/files.js');
const { routes } = require('../widget-sdk/routes-files.js');
const { hub } = require('../settings/current.js');

const slash = (p) => p.split(path.sep).join('/');
// A full path as a manifest names one on this machine (C:/… on Windows, /… elsewhere).
const named = (p) => slash(p);

function tree() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-files-')));
  const inside = path.join(root, 'notes');
  fs.mkdirSync(inside);
  fs.writeFileSync(path.join(inside, 'today.txt'), 'one\ntwo\n');
  fs.writeFileSync(path.join(inside, 'blob.bin'), Buffer.from([1, 0, 2]));
  fs.writeFileSync(path.join(root, 'secret.txt'), 'not yours');
  return { root, inside };
}

test('a path is a macro, a drive or a root path, with no step out', () => {
  assert.equal(normalizeFilePath('<Documents>/notes/today.txt'), '<Documents>/notes/today.txt');
  assert.equal(normalizeFilePath('{Documents}\\notes\\'), '<Documents>/notes', 'watchPath form and back slashes');
  assert.equal(normalizeFilePath('<Home>'), '<Home>');
  assert.equal(normalizeFilePath('c:/Users/x/a.txt'), 'C:/Users/x/a.txt');
  assert.equal(normalizeFilePath('/var/log/a.log'), '/var/log/a.log');
  for (const bad of ['<Documents>/../x', '<Documents>/./x', 'notes/a.txt', '<Nope>/a', 'C:/', '/', '<Documents>/a?b', '', 7, 'C:/a\u0000b']) {
    assert.equal(normalizeFilePath(bad), null, String(bad));
  }
});

test('the manifest list: up to 8 files or folders, anything else refuses the package', () => {
  assert.deepEqual(normalizeManifestFiles(undefined), { ok: true, files: [] });
  assert.deepEqual(normalizeManifestFiles([{ type: 'file', path: '<Documents>/a.txt' }, { kind: 'folder', path: '<Temp>/logs' }, { type: 'file', path: '<Documents>/a.txt' }]),
    { ok: true, files: [{ kind: 'file', path: '<Documents>/a.txt' }, { kind: 'folder', path: '<Temp>/logs' }] });
  assert.equal(normalizeManifestFiles([{ type: 'url', path: '<Documents>/a' }]).ok, false);
  assert.equal(normalizeManifestFiles([{ type: 'file', path: '../a' }]).ok, false);
  assert.equal(normalizeManifestFiles(Array.from({ length: 9 }, (_, i) => ({ type: 'file', path: `/a/${i}` }))).ok, false);
  assert.equal(normalizeManifestFiles('x').ok, false);
  for (const broad of ['<Home>', '<Runtime>', '/Users/someone', '/home', 'C:/Users/someone', 'C:/Users', '<Home>/Library', '<Home>/AppData', '<Home>/.ssh', '<Home>/.config']) {
    assert.equal(normalizeManifestFiles([{ kind: 'folder', path: broad }]).ok, false, `a whole home is never a folder: ${broad}`);
  }
  assert.equal(normalizeManifestFiles([{ kind: 'folder', path: '/Users/someone/notes' }]).ok, true);
  assert.equal(normalizeManifestFiles([{ kind: 'folder', path: '<Home>/notes' }]).ok, true);
  assert.equal(normalizeManifestFiles([{ kind: 'file', path: '<Home>/todo.txt' }]).ok, true);
});

test('reading: only what is declared, a folder one level, a file only when it changed', async () => {
  const { root, inside } = tree();
  const files = [{ kind: 'folder', path: named(inside) }];
  const r = await readDeclared(files, named(path.join(inside, 'today.txt')));
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'file');
  assert.equal(r.content, 'one\ntwo\n');
  assert.equal(r.path, slash(path.join(inside, 'today.txt')));
  const again = await readDeclared(files, named(path.join(inside, 'today.txt')), r.mtimeMs);
  assert.equal(again.ok, true);
  assert.equal(again.content, undefined, 'unchanged since: no content');
  const folder = await readDeclared(files, named(inside));
  assert.equal(folder.kind, 'folder');
  assert.deepEqual(folder.entries.map((e) => e.name).sort(), ['blob.bin', 'today.txt']);
  assert.deepEqual(await readDeclared(files, named(path.join(root, 'secret.txt'))), { ok: false, error: 'not_declared' });
  assert.deepEqual(await readDeclared(files, named(inside) + '/../secret.txt'), { ok: false, error: 'bad_path' });
  assert.equal((await readDeclared(files, named(path.join(inside, 'blob.bin')))).error, 'not_text');
  assert.equal((await readDeclared(files, named(path.join(inside, 'gone.txt')))).error, 'missing');
  const one = [{ kind: 'file', path: named(path.join(inside, 'today.txt')) }];
  assert.equal((await readDeclared(one, named(path.join(inside, 'blob.bin')))).error, 'not_declared', 'a file entry is that file only');
});

test('a link inside a declared folder that leads out of it is refused', { skip: process.platform === 'win32' && 'links need rights on Windows' }, async () => {
  const { root, inside } = tree();
  fs.symlinkSync(path.join(root, 'secret.txt'), path.join(inside, 'peek.txt'));
  const r = await readDeclared([{ kind: 'folder', path: named(inside) }], named(path.join(inside, 'peek.txt')));
  assert.deepEqual(r, { ok: false, error: 'not_declared' });
});

test('Xenon\'s own folder is never readable, even when a widget declares it', async () => {
  const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
  const declared = [{ kind: 'folder', path: named(path.dirname(path.dirname(own))) }];
  const r = await readDeclared(declared, named(own));
  assert.deepEqual(r, { ok: false, error: 'not_declared' });
});

test('a file over the cap is refused, not cut', async () => {
  const { inside } = tree();
  const big = path.join(inside, 'big.txt');
  fs.writeFileSync(big, 'a'.repeat(FILE_MAX + 1));
  assert.equal((await readDeclared([{ kind: 'file', path: named(big) }], named(big))).error, 'too_big');
});

test('the route reads only for a granted package that declares files', async () => {
  const { inside } = tree();
  const pkg = { id: 'notes-reader', files: [{ kind: 'folder', path: named(inside) }] };
  const was = hub.settings;
  const call = async (grants, body, pkgs = [pkg]) => {
    hub.settings = { sdkWidgets: { enabled: true, grants } };
    const sent = [];
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { headers: {} });
    await routes['POST /sdk/files'](req, null, { json: (v) => sent.push(v) }, { sdkPackagesCached: async () => ({ packages: pkgs }) });
    return sent[0];
  };
  try {
    const ask = { pkg: 'notes-reader', items: [{ path: named(path.join(inside, 'today.txt')) }] };
    assert.deepEqual(await call({}, ask), { ok: false, error: 'not_allowed' }, 'no grant');
    assert.deepEqual(await call({ 'notes-reader': { streams: ['files'] } }, ask, [{ id: 'notes-reader' }]), { ok: false, error: 'not_allowed' }, 'nothing declared');
    assert.deepEqual(await call({ 'notes-reader': { streams: ['files'] } }, ask), { ok: false, error: 'not_allowed' }, 'the stream alone approves no path');
    const approved = { 'notes-reader': { streams: ['files'], files: [`folder:${named(inside)}`] } };
    const later = { id: 'notes-reader', files: [{ kind: 'folder', path: named(path.dirname(inside)) }] };
    assert.deepEqual(await call(approved, ask, [later]), { ok: false, error: 'not_allowed' }, 'a path added by an update reads nothing until approved');
    const r = await call(approved, ask);
    assert.equal(r.ok, true);
    assert.equal(r.items[0].content, 'one\ntwo\n');
    assert.equal(r.items[0].asked, ask.items[0].path);
  } finally {
    hub.settings = was;
  }
});

test('the settings cleaner keeps the approved paths and drops anything else', () => {
  const ctx = vm.createContext({ window: {}, console });
  for (const f of ['js/settings/allowed-values.js', 'js/settings/normalize-widgets-feeds.js']) {
    vm.runInContext(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), ctx);
  }
  const out = vm.runInContext('normalizeSdkWidgets', ctx)({ enabled: true, grants: { 'notes-reader': {
    streams: ['files'], files: ['folder:<Documents>/notes', 'file:/a/b.txt', 'folder:<Documents>/notes', 'disk:/x', 7, 'file:'],
  } } });
  assert.deepEqual(JSON.parse(JSON.stringify(out.grants['notes-reader'].files)), ['folder:<Documents>/notes', 'file:/a/b.txt']);
});

test('keys, browser profiles and Xenon backups are never read, even inside a declared folder', async () => {
  const { inside } = tree();
  for (const rel of ['.ssh/id_ed25519', '.config/gcloud/creds.json', '.env', 'app/.git/config', 'Google/Chrome/Default/Login Data',
    'BraveSoftware/x.txt', 'Microsoft/Protect/key', 'KeePassXC/db.txt', 'xenon-backup-2026-12-20.json',
    'Microsoft Edge/Default/History', 'Google Chrome/Local State', 'Arc/User Data/x', 'com.operasoftware.Opera/x', 'Opera Software/x']) {
    const f = path.join(inside, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'secret');
    assert.equal((await readDeclared([{ kind: 'folder', path: named(inside) }], named(f))).error, 'not_declared', rel);
  }
});

test('a folder past the cap says so', async () => {
  const { inside } = tree();
  for (let i = 0; i < FOLDER_ENTRIES_MAX + 1; i++) fs.writeFileSync(path.join(inside, `f${i}.txt`), '');
  const r = await readDeclared([{ kind: 'folder', path: named(inside) }], named(inside));
  assert.equal(r.entries.length, FOLDER_ENTRIES_MAX);
  assert.equal(r.more, true);
});

test('a declared folder that is a link to a home reads nothing', { skip: process.platform === 'win32' && 'links need rights on Windows' }, async () => {
  const { root } = tree();
  const toHome = path.join(root, 'innocent', 'notes');
  fs.mkdirSync(path.dirname(toHome));
  fs.symlinkSync(os.homedir(), toHome);
  const declared = [{ kind: 'folder', path: named(toHome) }];
  assert.equal(normalizeManifestFiles(declared).ok, true, 'the name alone looks fine');
  assert.equal((await readDeclared(declared, named(toHome))).error, 'not_declared');
});

test('a path declared as a file never lists a folder', async () => {
  const { inside } = tree();
  const r = await readDeclared([{ kind: 'file', path: named(inside) }], named(inside));
  assert.equal(r.error, 'not_a_file');
});

test('nothing inside the folders where apps keep their data, but Corsair\'s own', async () => {
  const home = os.homedir();
  for (const rel of ['Library/Application Support/Firefox/Profiles/a/logins.json', 'AppData/Roaming/discord/x.json', '.config/gh/hosts.yml']) {
    const f = path.join(home, rel);
    const r = await readDeclared([{ kind: 'folder', path: named(path.join(home, rel.split('/')[0], rel.split('/')[1])) }], named(f));
    assert.equal(r.error, 'not_declared', rel);
  }
});

test('the temp folder counts by where it really is, even when it is named another way', { skip: process.platform === 'win32' && 'links need rights on Windows' }, async () => {
  // Windows can name the temp folder with a short 8.3 step while the file's real path has the long one:
  // here the temp folder, inside the home's app data, is named through a link instead.
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-files-')));
  const home = path.join(base, 'home');
  const realTemp = path.join(home, process.platform === 'darwin' ? 'Library' : '.cache', 'temp');
  fs.mkdirSync(path.join(realTemp, 'notes'), { recursive: true });
  fs.writeFileSync(path.join(realTemp, 'notes', 'today.txt'), 'hi');
  const namedTemp = path.join(base, 'TEMPLI~1');
  fs.symlinkSync(realTemp, namedTemp);
  const saved = { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
  process.env.HOME = home;
  process.env.TMPDIR = namedTemp;
  try {
    const folder = path.join(realTemp, 'notes');
    const r = await readDeclared([{ kind: 'folder', path: named(folder) }], named(path.join(folder, 'today.txt')));
    assert.equal(r.ok, true, JSON.stringify(r));
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
