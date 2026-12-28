// A file of Xenon's own, read once and then held in memory (server/files/own-file.js): one that is not there, one another
// program holds and one that is broken are three different things, and only the last is put aside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { readOwn, setAside } = require('../files/own-file.js');

async function dirOf(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'own-file-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
const code = (name) => Object.assign(new Error(name), { code: name });

test('it answers what the file says, and null when there is none', async (t) => {
  const file = path.join(await dirOf(t), 'a.json');
  assert.equal(await readOwn(file), null);
  await fsp.writeFile(file, 'hello');
  assert.equal(await readOwn(file), 'hello');
});

test('one held for a moment is waited for; one held for longer, or that cannot be read, is told and never taken as missing', async (t) => {
  const answers = [];
  const read = t.mock.method(fs.promises, 'readFile', async () => { const next = answers.shift(); if (typeof next === 'string') return next; throw next; });
  answers.push(code('EBUSY'), code('EPERM'), code('EACCES'), 'hello');
  assert.equal(await readOwn('x'), 'hello');
  answers.push(...Array.from({ length: 20 }, () => code('EBUSY')));
  await assert.rejects(readOwn('x'), { code: 'EBUSY' });
  answers.length = 0;
  answers.push(code('EIO'), 'hello');
  read.mock.resetCalls();
  await assert.rejects(readOwn('x'), { code: 'EIO' });
  assert.equal(read.mock.callCount(), 1, 'waiting does not mend a disk');
});

test('put aside twice, both are kept; one that is gone already is no error', async (t) => {
  const dir = await dirOf(t);
  const file = path.join(dir, 'a.json');
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  for (const text of ['first', 'second']) {
    await fsp.writeFile(file, text);
    await setAside(file);
    t.mock.timers.tick(1);
  }
  await setAside(file);
  const names = (await fsp.readdir(dir)).sort();
  assert.deepEqual(names, ['a.json.aside-1000', 'a.json.aside-1001']);
  assert.deepEqual(await Promise.all(names.map((name) => fsp.readFile(path.join(dir, name), 'utf8'))), ['first', 'second']);
});
