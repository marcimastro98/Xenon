// tools/tester-build: a test build for one tester, installed through their own Xenon updater.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, zipName, betaJson, patchPaths, patchJson } from '../../tools/tester-build/lib.mjs';

const kit = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'tester-build', 'kit');

test('tester-build: the command line is read strictly; ref and a plain name are required', () => {
  assert.deepEqual(parseArgs(['--ref', 'abc123', '--name', 'lx-lights']), { ref: 'abc123', name: 'lx-lights', title: 'lx-lights', out: '', base: '' });
  assert.deepEqual(parseArgs(['--ref', 'abc', '--name', 'lx', '--title', 'LX fan lights', '--out', 'd', '--base', 'v5.3.1']),
    { ref: 'abc', name: 'lx', title: 'LX fan lights', out: 'd', base: 'v5.3.1' });
  assert.deepEqual(parseArgs(['-h']), { help: true });
  assert.match(parseArgs(['--name', 'lx']).error, /--ref is required/);
  assert.match(parseArgs(['--ref', 'a', '--name', '../x']).error, /--name is required/);
  assert.match(parseArgs(['--ref', 'a', '--name', 'LX']).error, /--name is required/);
  assert.match(parseArgs(['--ref', '--name']).error, /--ref needs/);
  assert.match(parseArgs(['--ref', 'a', '--name', 'lx', '--push']).error, /unknown argument: --push/);
});

test('tester-build: the zip name and beta.json say which build it is', () => {
  assert.equal(zipName('lx-lights'), 'Xenon-test-lx-lights.zip');
  const b = JSON.parse(betaJson({ name: 'lx', title: 'LX fan lights', version: '5.3.1', commit: 'abc1234', base: 'v5.3.1' }));
  assert.deepEqual([b.name, b.title, b.version, b.commit, b.base], ['lx', 'LX fan lights', '5.3.1', 'abc1234', 'v5.3.1']);
  assert.ok(!Number.isNaN(Date.parse(b.built)));
});

test("tester-build kit: staged where Xenon's updater stages, applied by the installed applier, data never copied", () => {
  const ps = fs.readFileSync(path.join(kit, 'install-beta.ps1'), 'utf8');
  assert.match(ps, /'Xenon Edge Widget'/, 'the install found from the same task as dev-install');
  assert.match(ps, /server\\data\\update/);
  assert.match(ps, /staged\.json/);
  assert.match(ps, /\/update\/apply/);
  assert.match(ps, /update-apply\.ps1'\) -NoElevate/);
  assert.match(ps, /\$result\.rolledBack/, 'a failed install says whether the old version came back');
  assert.doesNotMatch(ps, /Invoke-Expression|iex |DownloadString|Start-BitsTransfer/, 'the kit downloads and evaluates nothing');
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(ps), 'ASCII only: Windows PowerShell 5.1 reads a BOM-less file as the ANSI code page');
});

test('tester-build patch: only files changed in place, each with the hash of the release and of the build', () => {
  assert.deepEqual(patchPaths('M\tserver/a.js\nM\tserver/js/b.js\n'), { paths: ['server/a.js', 'server/js/b.js'], refused: [] });
  assert.deepEqual(patchPaths('A\tserver/new.js\nD\told.js\nM\tok.js').refused, ['A server/new.js', 'D old.js']);
  const p = JSON.parse(patchJson({ name: 'lx', title: 'LX', baseVersion: '5.3.1', commit: 'abc', files: [{ path: 'server/a.js', base: 'b1', new: 'n1' }] }));
  assert.deepEqual(p, { name: 'lx', title: 'LX', baseVersion: '5.3.1', commit: 'abc', files: [{ path: 'server/a.js', base: 'b1', new: 'n1' }] });
});

test('tester-build patch kit: swaps a file only over the release bytes, keeps the old one, undoes, rolls back', () => {
  const ps = fs.readFileSync(path.join(kit, 'install-patch.ps1'), 'utf8');
  assert.match(ps, /'Xenon Edge Widget'/);
  assert.match(ps, /\$_\.Now -ne \$_\.Base -and \$_\.Now -ne \$_\.New/, 'a file that is neither the release nor the build stops it');
  assert.match(ps, /Xenon test builds/, 'the replaced files are kept outside the install');
  assert.match(ps, /if \(\$Undo\)/);
  assert.match(ps, /Test-Engine 90/, 'the engine must answer after the restart');
  assert.match(ps, /schtasks\.exe'\) \/Run \/TN \$TaskName/, 'restarted through its task, with its own rights');
  assert.doesNotMatch(ps, /server\\data/, 'never touches the data folder');
  assert.doesNotMatch(ps, /Invoke-Expression|iex |DownloadString|Start-BitsTransfer/);
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(ps), 'ASCII only for Windows PowerShell 5.1');
});
