#!/usr/bin/env node
// A Xenon test build for one tester, as a zip they unzip and run ("Install beta.cmd").
// Two kinds:
// - full (no --base): the whole tree of `git archive <ref>`, staged through the Xenon
//   updater already installed on their PC (backup, restart, rollback if it does not
//   start; their data untouched), the same swap tools/dev-install does here. ~15 MB.
// - patch (--base <release tag>): only the files <ref> changed in place since that
//   release, each swapped only where the PC still holds the release's exact bytes, with
//   an "Undo beta.cmd". A few KB: small enough for a chat attachment.
//
//   node tools/dev-install/snapshot.mjs --base v5.3.1 --only <file>...   (prints a sha)
//   node tools/tester-build/cli.mjs --ref <sha> --name lx-lights [--base v5.3.1] [--title "LX fan lights"] [--out <dir>]
//
// Windows testers only (the kits drive the Windows install). Nothing is uploaded or sent:
// the zip is handed over by hand.
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, zipName, betaJson, patchPaths, patchJson } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const sys32 = path.join(process.env.WINDIR || 'C:\\Windows', 'System32');
const tarExe = process.platform === 'win32' ? path.join(sys32, 'tar.exe') : 'tar';
const USAGE = 'usage: node tools/tester-build/cli.mjs --ref <ref> --name <slug> [--base <tag>] [--title <text>] [--out <dir>]';

const git = (...a) => execFileSync('git', a, { cwd: repoRoot, encoding: 'utf8' }).trim();
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// Windows' own tools read these files, so they get CRLF whatever the checkout did.
const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

// Through git archive, so each file has the bytes a release zip of that commit ships.
function extractTree(ref, dir, paths = []) {
  fs.mkdirSync(dir, { recursive: true });
  return new Promise((resolve, reject) => {
    const archive = spawn('git', ['archive', '--format=tar', ref, ...(paths.length ? ['--', ...paths] : [])], { cwd: repoRoot, windowsHide: true });
    const tar = spawn(tarExe, ['-xf', '-', '-C', dir], { windowsHide: true });
    archive.stdout.pipe(tar.stdin);
    let err = '';
    archive.stderr.on('data', (d) => { err += d; });
    tar.stderr.on('data', (d) => { err += d; });
    archive.on('error', reject);
    tar.on('error', reject);
    tar.on('close', (code) => (code === 0 ? resolve() : reject(new Error('tar exit ' + code + ': ' + err.trim()))));
  });
}

function readme(b, patched) {
  const how = patched
    ? `It changes ${patched} file(s) of Xenon ${b.version} and nothing else.\n"Undo beta.cmd" puts the previous files back.`
    : 'If the build does not start, the previous Xenon is put back by itself.';
  return crlf(`Xenon test build: ${b.title}
Based on Xenon ${b.version} (${b.commit}), for Windows.

1. Unzip this file anywhere (Downloads is fine).
2. Open the unzipped folder and double-click "Install beta.cmd".
   Windows may ask whether to run it: choose Run.
3. Answer Y. Xenon restarts once.
4. Close the Xenon window and open it again.

Your settings, layouts and data stay as they are. ${how}
The next normal Xenon update replaces this build with the official version.
`);
}

const cmdFile = (script, args = '') => crlf(`@echo off
rem Runs ${script} from this folder. Bypass covers only this one script:
rem a file unzipped from a download is blocked by the default policy otherwise.
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0${script}"${args}
`);

const kitScript = (name) => crlf(fs.readFileSync(path.join(here, 'kit', name), 'utf8'));

// The full kit: the whole tree, staged through the installed updater.
async function fillFull(folder, ref, b) {
  await extractTree(ref, path.join(folder, 'app'));
  fs.writeFileSync(path.join(folder, 'beta.json'), betaJson(b));
  fs.writeFileSync(path.join(folder, 'README.txt'), readme(b, 0));
  fs.writeFileSync(path.join(folder, 'install-beta.ps1'), kitScript('install-beta.ps1'));
  fs.writeFileSync(path.join(folder, 'Install beta.cmd'), cmdFile('install-beta.ps1'));
}

// The patch kit: the files changed in place since the base, each with both hashes.
async function fillPatch(folder, work, ref, base, b) {
  const { paths, refused } = patchPaths(git('diff', '--name-status', '--no-renames', base, ref));
  if (refused.length) throw new Error('a patch only swaps changed files; build a full kit for: ' + refused.join(', '));
  if (!paths.length) throw new Error(`nothing changed between ${base} and ${b.commit}`);
  const was = path.join(work, 'base');
  await extractTree(base, was, paths);
  await extractTree(ref, path.join(folder, 'files'), paths);
  const files = paths.map((p) => ({ path: p, base: sha256(path.join(was, p)), new: sha256(path.join(folder, 'files', p)) }));
  fs.writeFileSync(path.join(folder, 'patch.json'), patchJson({ name: b.name, title: b.title, baseVersion: b.version, commit: b.commit, files }));
  fs.writeFileSync(path.join(folder, 'README.txt'), readme(b, paths.length));
  fs.writeFileSync(path.join(folder, 'install-patch.ps1'), kitScript('install-patch.ps1'));
  fs.writeFileSync(path.join(folder, 'Install beta.cmd'), cmdFile('install-patch.ps1'));
  fs.writeFileSync(path.join(folder, 'Undo beta.cmd'), cmdFile('install-patch.ps1', ' -Undo'));
  for (const p of paths) console.log('  ' + p);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if ('help' in args) { console.log(USAGE); return 0; }
  if ('error' in args) { console.error(args.error + '\n' + USAGE); return 2; }

  const commit = git('rev-parse', '--short', args.ref + '^{commit}');
  let base = args.base;
  if (!base) try { base = git('describe', '--tags', '--abbrev=0', args.ref); } catch { /* no tag behind it */ }
  // A patch keeps the release's version: it says which install it fits.
  const version = JSON.parse(git('show', (args.base || args.ref) + ':package.json')).version;
  const b = { name: args.name, title: args.title, version, commit, base };

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-tester-build-'));
  const folder = path.join(work, zipName(args.name).replace(/\.zip$/, ''));
  try {
    if (args.base) await fillPatch(folder, work, args.ref, args.base, b);
    else await fillFull(folder, args.ref, b);
    const outDir = path.resolve(args.out || path.join(os.tmpdir(), 'xenon-tester-builds'));
    fs.mkdirSync(outDir, { recursive: true });
    const zip = path.join(outDir, zipName(args.name));
    fs.rmSync(zip, { force: true });
    execFileSync(tarExe, ['-a', '-c', '-f', zip, '-C', work, path.basename(folder)], { windowsHide: true });
    const mb = (fs.statSync(zip).size / 1048576).toFixed(2);
    console.log(`${zip}\n${mb} MB, ${args.base ? 'patch for' : 'version'} ${version} (${commit}${base ? ', on ' + base : ''})\nsha256 ${sha256(zip)}`);
    return 0;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('tester-build: ' + e.message); process.exitCode = 1; });
