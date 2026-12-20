// A widget reading files on this PC (manifest `files`, POST /sdk/files): only what the manifest
// declares and the person granted, never through a link that leads elsewhere, never inside Xenon's
// own folder, text only and capped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';

const require = createRequire(import.meta.url);
const { normalizeFilePath, normalizeManifestFiles } = require('../widget-sdk/manifest-files.js');
const { readDeclared, FILE_MAX } = require('../widget-sdk/files.js');
const { branches } = require('../widget-sdk/routes-files.js');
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
  const own = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'package.json');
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
    await branches['POST /sdk/files'](req, null, { json: (v) => sent.push(v) }, { sdkPackagesCached: async () => ({ packages: pkgs }) });
    return sent[0];
  };
  try {
    const ask = { pkg: 'notes-reader', items: [{ path: named(path.join(inside, 'today.txt')) }] };
    assert.deepEqual(await call({}, ask), { ok: false, error: 'not_allowed' }, 'no grant');
    assert.deepEqual(await call({ 'notes-reader': { streams: ['files'] } }, ask, [{ id: 'notes-reader' }]), { ok: false, error: 'not_allowed' }, 'nothing declared');
    const r = await call({ 'notes-reader': { streams: ['files'] } }, ask);
    assert.equal(r.ok, true);
    assert.equal(r.items[0].content, 'one\ntwo\n');
    assert.equal(r.items[0].asked, ask.items[0].path);
  } finally {
    hub.settings = was;
  }
});
