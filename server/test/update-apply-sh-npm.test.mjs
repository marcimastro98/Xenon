// The macOS and Linux updater's npm step. It ran a plain `npm install`, so msedge-tts's
// preinstall (`npx only-allow pnpm`) ran too, and on an install that runs on the Node the
// app carries there is no npx on PATH: every update on a SteamOS Deck failed there, rolled
// back and said only "dependency installation failed" (Discord, Dec 2026; reproduced in an
// Arch Linux container with no system Node). update-apply.ps1 has skipped scripts since
// v4.11.6. The functions are lifted out of the real script and run, so the shipped text is
// what is tested.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SH = fs.readFileSync(path.join(here, '..', 'update-apply.sh'), 'utf8');
const DEPS = fs.readFileSync(path.join(here, '..', 'updates', 'npm-deps.sh'), 'utf8');
const posix = { skip: process.platform === 'win32' };

function bashFunction(name, src = DEPS) {
  const start = src.indexOf(`${name}() {`);
  assert.ok(start >= 0, `${name} not found`);
  return src.slice(start, src.indexOf('\n}\n', start) + 3);
}

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-npm-'));
}

test('every npm install the updater runs skips the packages\' scripts, and the step is loaded before anything moves', () => {
  const installs = [SH, DEPS].flatMap((src) => src.split('\n')).filter((l) => /"\$NPM_BIN" install\b/.test(l));
  assert.equal(installs.length, 2, 'the update and the rollback\'s reconcile');
  for (const l of installs) assert.match(l, /install --ignore-scripts --no-audit --no-fund/);
  const loaded = SH.indexOf('. "$SERVER_DIR/updates/npm-deps.sh"');
  assert.ok(loaded > 0 && loaded < SH.indexOf("copy_tree \"$APP_DIR\" \"$ROOT_DIR\""), 'from the install that runs, before the copy');
  assert.match(SH, /if ! npm_install_deps "\$ROOT_DIR" "\$UPD_DIR\/npm-install\.log"; then\n\s+NPM_DETAIL="\$\(npm_detail "\$UPD_DIR\/npm-install\.log"\)"\n\s+die "npm install failed"/);
  assert.match(SH, /"\$NPM_DETAIL" 2>\/dev\/null \)"/, 'the failure result carries npm\'s own line');
});

// The step run for real with a stand-in npm: what it passes, what reaches the log, and the
// shared link made only once npm is done.
function runStep(npmBody) {
  const dir = scratch();
  const root = path.join(dir, 'root');
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tools', 'link-shared.mjs'), "import fs from 'node:fs';\nfs.writeFileSync('linked', process.cwd());\n");
  const npm = path.join(dir, 'npm');
  fs.writeFileSync(npm, `#!/bin/sh\necho "npm $*"\n${npmBody}\n`, { mode: 0o755 });
  const log = path.join(dir, 'update.log');
  const script = `log() { echo "LOG $1" >> "$LOG"; }\nNPM_BIN="$1" NODE_BIN="$2" LOG="$3"\n${bashFunction('npm_install_deps')}\nnpm_install_deps "$4" "$5"; echo "status $?" >> "$LOG"`;
  execFileSync('bash', ['-c', script, 'x', npm, process.execPath, log, root, path.join(dir, 'npm.out')]);
  const out = { log: fs.readFileSync(log, 'utf8'), linked: fs.existsSync(path.join(root, 'linked')) };
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

test('npm_install_deps: npm without scripts, then the shared link', posix, () => {
  const ok = runStep('exit 0');
  assert.match(ok.log, /^npm install --ignore-scripts --no-audit --no-fund$/m);
  assert.match(ok.log, /LOG npm install done\n[\s\S]*LOG shared links restored \(exit 0\)\nstatus 0/);
  assert.equal(ok.linked, true);
  const failed = runStep('echo "npm error sh: line 1: npx: command not found"; exit 127');
  assert.match(failed.log, /npx: command not found\nstatus 127/, 'npm\'s output in the log and its status back');
  assert.doesNotMatch(failed.log, /npm install done/);
  assert.equal(failed.linked, false, 'no link over a failed install');
});

test('npm_detail: the line that says the cause, not npm\'s fields', posix, () => {
  const dir = scratch();
  const detail = (text) => {
    const file = path.join(dir, 'npm.log');
    fs.writeFileSync(file, text);
    return execFileSync('bash', ['-c', `${bashFunction('npm_detail')}\nnpm_detail "$1"`, 'x', file], { encoding: 'utf8' });
  };
  try {
    // What npm 11 printed on the Deck-like container.
    assert.equal(detail([
      'npm error code 127', 'npm error path /home/deck/xenon/node_modules/msedge-tts', 'npm error command failed',
      'npm error command sh -c npx only-allow pnpm', 'npm error sh: line 1: npx: command not found',
      'npm error A complete log of this run can be found in: /home/deck/.npm/_logs/x-debug-0.log', '',
    ].join('\n')), 'sh: line 1: npx: command not found');
    assert.equal(detail([
      'npm error code ECONNREFUSED', 'npm error syscall connect', 'npm error errno ECONNREFUSED',
      'npm error FetchError: request to http://127.0.0.1:9/ws/-/ws-8.22.0.tgz failed, reason: connect ECONNREFUSED 127.0.0.1:9',
      'npm error     at ClientRequest.<anonymous> (x.js:1:1)', 'npm error {', 'npm error }', '',
    ].join('\n')), 'FetchError: request to http://127.0.0.1:9/ws/-/ws-8.22.0.tgz failed, reason: connect ECONNREFUSED 127.0.0.1:9');
    // An older npm's prefix.
    assert.equal(detail('npm ERR! code E404\nnpm ERR! 404 Not Found - GET https://registry.npmjs.org/nope\n'), '404 Not Found - GET https://registry.npmjs.org/nope');
    assert.equal(detail('npm error code ENOSPC\nnpm error errno -28\n'), 'code ENOSPC', 'fields alone: the first');
    assert.equal(detail('\nsh: 1: npm: not found\n\n'), 'sh: 1: npm: not found', 'no error line: the last line');
    assert.equal(detail(`npm error ${'x'.repeat(300)}\n`).length, 200);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('json_write_atomic writes a manifest past the 128 KB Linux allows one argument', posix, () => {
  const dir = scratch();
  try {
    const dest = path.join(dir, 'update-manifest.json');
    const files = Array.from({ length: 6000 }, (_, i) => `server/js/some/folder/file-${i}.js`);
    const payload = JSON.stringify({ version: '9.9.9', files });
    assert.ok(payload.length > 200 * 1024);
    const script = `log() { echo "$1" >&2; }\nNODE_BIN="$1"\n${bashFunction('json_write_atomic', SH)}\njson_write_atomic "$2" "$(cat "$3")"`;
    const src = path.join(dir, 'payload.json');
    fs.writeFileSync(src, payload);
    execFileSync('bash', ['-c', script, 'x', process.execPath, dest, src]);
    assert.equal(JSON.parse(fs.readFileSync(dest, 'utf8')).files.length, 6000);
    assert.equal(fs.existsSync(dest + '.tmp'), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
