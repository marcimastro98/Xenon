// The app hands the engine its setup carries to an older installed engine
// (apps/native/src-tauri/src/engine_install/handoff.rs). It does that through the
// engine's own update path, the one every engine since 5.0 has: it writes a build
// where self-update.js prepares one (DATA_DIR/update/app + staged.json) and asks
// POST /update/apply. These tests pin the engine's side of that contract, so a
// later engine cannot drop or reshape it without the app's handoff failing here
// first: a newer setup over that engine would otherwise leave it old, silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createSelfUpdate } = require('../updates/self-update.js');
const { branches } = require('../updates/routes-update.js');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '..');
const HANDOFF = path.join(SERVER, '..', 'apps', 'native', 'src-tauri', 'src', 'engine_install');

function fakeFs(marker) {
  return {
    existsSync: (p) => /update-apply\.(ps1|sh)$/.test(String(p)) || /[\\/]app[\\/]server[\\/]server\.js$/.test(String(p)),
    readFileSync: (p) => {
      if (String(p).endsWith('staged.json')) return JSON.stringify(marker);
      throw new Error('unexpected read ' + p);
    },
    writeFileSync: () => {},
    rmSync: () => {},
  };
}

function make(platform, marker = { version: '5.3.2', at: 1, from: 'setup' }) {
  const calls = [];
  const spawn = (file, args, opts) => { calls.push({ file, args, opts }); return { unref() {}, on() {} }; };
  const su = createSelfUpdate({ root: 'C:\\X', dataDir: 'C:\\X\\server\\data', fsImpl: fakeFs(marker), spawn, platform });
  return { su, calls };
}

test('a build the app wrote (staged.json with a version, app/server/server.js) is a staged build', () => {
  assert.deepEqual(make('win32').su.staged(), { version: '5.3.2' });
  assert.equal(make('win32', { at: 1 }).su.staged(), null, 'no version, no build');
});

for (const platform of ['win32', 'darwin', 'linux']) {
  test(`${platform}: apply({ quiet }) runs the applier with no browser tab at the end`, () => {
    const { su, calls } = make(platform);
    assert.deepEqual(su.apply({ port: 3030, quiet: true, hidden: true }), { ok: true, started: true });
    assert.equal(calls.length, 1);
    const { args, opts } = calls[0];
    const env = opts.env || {};
    const quietSent = env.XENON_UPDATE_QUIET === '1' || args.includes('--setenv=XENON_UPDATE_QUIET=1');
    assert.ok(quietSent, 'XENON_UPDATE_QUIET reaches the applier');
  });
}

function fakeReq(body) {
  const req = Readable.from(body ? [Buffer.from(body)] : []);
  req.headers = {};
  return req;
}

async function callApply(body) {
  let applied = null;
  let answer = null;
  const selfUpdate = { apply: (o) => { applied = o; return { ok: true, started: true }; } };
  await branches['POST /update/apply'](fakeReq(body), {}, { json: (v) => { answer = v; }, err500: (m) => { throw new Error(m); } }, { PORT: 4321, selfUpdate });
  return { applied, answer };
}

test('POST /update/apply never opens a browser tab when the update is done, whatever it is sent', async () => {
  for (const body of ['', '{"quiet":false}', 'not json']) {
    const { applied, answer } = await callApply(body);
    assert.deepEqual(applied, { port: 4321, quiet: true });
    assert.deepEqual(answer, { ok: true, started: true });
  }
});

test('every updater takes the port and quiet from its environment, as the app starts it', () => {
  // handoff_launch.rs starts the INSTALLED engine's updater itself, because
  // engines up to 5.3.2-beta.1 ignore quiet on POST /update/apply and open a tab.
  // It relies on what every updater since 5.0 reads; dropping any of it here
  // breaks the next app's handoff to this engine.
  const sh = fs.readFileSync(path.join(SERVER, 'update-apply.sh'), 'utf8');
  const ps1 = fs.readFileSync(path.join(SERVER, 'update-apply.ps1'), 'utf8');
  assert.match(sh, /\$\{XENON_UPDATE_QUIET:-\}" = '1' \] && QUIET=1/);
  assert.match(sh, /XENON_PORT/);
  assert.match(ps1, /^param\(\[switch\]\$Worker, \[switch\]\$NoElevate\b/m);
  assert.match(ps1, /\$env:XENON_UPDATE_QUIET\) -eq '1'/);
  assert.match(ps1, /\$env:XENON_PORT/);
  const rust = fs.readFileSync(path.join(HANDOFF, 'handoff_launch.rs'), 'utf8');
  for (const piece of ['"XENON_UPDATE_QUIET", "1"', '"XENON_PORT"', '"-NoElevate"', '--setenv=XENON_UPDATE_QUIET=1', '--setenv=XENON_PORT=']) {
    assert.ok(rust.includes(piece), piece);
  }
});

test('self-status still says whether the engine can update itself and what it has staged', () => {
  const src = fs.readFileSync(path.join(SERVER, 'updates', 'routes-update.js'), 'utf8');
  const at = src.indexOf("'GET /update/self-status'");
  const route = src.slice(at, src.indexOf("'POST /update/prepare'", at));
  assert.match(route, /supported: !unsupportedFor/);
  assert.match(route, /staged: selfUpdate\.staged\(\)/);
});

test('the app never stages what either applier protects', () => {
  // update-apply.sh is_protected_path and update-apply.ps1 $protectedPrefixes:
  // the handoff's left_out() must name each of them, or a build staged by the
  // app would carry files the applier refuses and a release zip never has.
  const sh = fs.readFileSync(path.join(SERVER, 'update-apply.sh'), 'utf8');
  const ps1 = fs.readFileSync(path.join(SERVER, 'update-apply.ps1'), 'utf8');
  const shList = /is_protected_path\(\) \{[^\n]*\n\s*case "\$1" in\n\s*([^)]*)\)/.exec(sh)[1].split('|').map((p) => p.replace(/\/\*$/, ''));
  const psList = [...(/\$protectedPrefixes = @\(([^)]*)\)/.exec(ps1)[1].matchAll(/'([^']+)'/g))].map((m) => m[1].replace(/\\/g, '/').replace(/\/$/, ''));
  const rust = fs.readFileSync(path.join(HANDOFF, 'handoff_stage.rs'), 'utf8');
  for (const p of new Set([...shList, ...psList])) {
    const last = p.split('/').pop();
    assert.ok(rust.includes(`"${last}"`), `handoff_stage.rs left_out() names ${p}`);
  }
});

test('the POSIX updater copies without rsync, and says so where the app looks', () => {
  // handoff_stage.rs applier_copies(): an install without updates/copy-tree.sh has
  // an updater that needs rsync, so the app leaves it alone on a machine without one.
  const sh = fs.readFileSync(path.join(SERVER, 'update-apply.sh'), 'utf8');
  assert.match(sh, /^\. "\$SERVER_DIR\/updates\/copy-tree\.sh"$/m);
  assert.doesNotMatch(sh, /^\s*rsync /m, 'every copy goes through copy_tree');
  assert.match(fs.readFileSync(path.join(SERVER, 'updates', 'copy-tree.sh'), 'utf8'), /^copy_tree\(\) \{/m);
  const rust = fs.readFileSync(path.join(HANDOFF, 'handoff_stage.rs'), 'utf8');
  assert.ok(rust.includes('join("updates").join("copy-tree.sh")'));
});
