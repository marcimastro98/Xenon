// The "Uninstall Xenon" button: which uninstaller it starts, how, and who may press it.
//
// Nothing here starts a real one: the processes are fakes, and the only requests sent to the real
// route are ones it refuses before reaching the uninstaller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createUninstaller } = require('../uninstall/uninstaller.js');
const { unlinkAntigravity } = require('../uninstall/unlink-integrations.js');
const { routes } = require('../uninstall/routes.js');
const { REMOTE_ADMIN } = require('../paired/refused-paths.js');
const antigravity = require('../antigravity/link.js');

const POSIX_ROOT = path.join(path.sep, 'opt', 'xenon');

// A disk that holds only what the test names, and processes that only record what was asked.
function harness({ platform, files = [], reads = {}, spawnFails = false, execFile, root = POSIX_ROOT, env = {} }) {
  const spawned = [];
  const run = [];
  let clock = 1_000_000;
  const present = new Set(files);
  const uninstaller = createUninstaller({
    root, dataDir: path.join(root, 'server', 'data'), port: 3999, platform, env,
    tmpdir: path.join(path.sep, 'tmp'), node: path.join(path.sep, 'app', 'node-runtime', 'bin', 'node'),
    now: () => clock,
    fsImpl: {
      existsSync: (p) => present.has(p),
      readFileSync: (p) => { if (p in reads) return reads[p]; throw new Error('ENOENT'); },
      mkdtempSync: (prefix) => `${prefix}abc`,
      openSync: () => 7,
      closeSync: () => {},
    },
    spawn: (file, args, opts) => {
      const child = new EventEmitter();
      child.unref = () => { child.unreffed = true; };
      spawned.push({ file, args, opts, child });
      queueMicrotask(() => child.emit(spawnFails ? 'error' : 'spawn', new Error('no such file')));
      return child;
    },
    execFile: (file, args, opts, done) => {
      run.push({ file, args, opts });
      (execFile || ((_f, _a, cb) => cb(new Error('not here'), '')))(file, args, done);
    },
  });
  return { uninstaller, spawned, run, present, later: (ms) => { clock += ms; } };
}

const script = path.join(POSIX_ROOT, 'server', 'uninstall.sh');
const batch = path.join(POSIX_ROOT, 'UNINSTALL.bat');
const marker = path.join(POSIX_ROOT, 'server', 'data', 'install-mode.json');

test('a git checkout is never removed from the dashboard, on any system', async () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    const { uninstaller, spawned, run } = harness({ platform, files: [path.join(POSIX_ROOT, '.git'), script, batch] });
    assert.deepEqual(uninstaller.info(), { supported: false, reason: 'git_checkout', platform, needsPassword: false });
    assert.deepEqual(await uninstaller.start({ keepData: false }), { ok: false, error: 'git_checkout' });
    assert.equal(spawned.length + run.length, 0);
  }
});

test('a copy with no uninstaller, or an unknown system, says so', () => {
  assert.equal(harness({ platform: 'darwin' }).uninstaller.info().reason, 'no_uninstaller');
  assert.equal(harness({ platform: 'win32' }).uninstaller.info().reason, 'no_uninstaller');
  assert.equal(harness({ platform: 'freebsd', files: [script] }).uninstaller.info().reason, 'unsupported_platform');
});

test('only the Linux package asks for a password', () => {
  const pkg = '/usr/bin/xenon-native';
  assert.equal(harness({ platform: 'linux', files: [script, pkg] }).uninstaller.info().needsPassword, true);
  assert.equal(harness({ platform: 'linux', files: [script] }).uninstaller.info().needsPassword, false);
  assert.equal(harness({ platform: 'darwin', files: [script, pkg] }).uninstaller.info().needsPassword, false);
});

test('a run stopped by a refused password is told, and the next press runs', async () => {
  const { uninstaller, spawned, present } = harness({ platform: 'linux', files: [script] });
  assert.equal((await uninstaller.start({ keepData: false })).ok, true);
  assert.equal(uninstaller.info().refused, undefined);
  assert.deepEqual(await uninstaller.start({ keepData: false }), { ok: false, error: 'already_started' });
  // What uninstall.sh writes when it stops with everything still in place.
  const mark = spawned[0].opts.env.XENON_UNINSTALL_REFUSED;
  assert.equal(path.dirname(mark), path.join(path.sep, 'tmp', 'xenon-uninstall-abc'));
  present.add(mark);
  assert.equal(uninstaller.info().refused, true);
  assert.equal((await uninstaller.start({ keepData: false })).ok, true);
});

test('macOS runs uninstall.sh detached, outside the folder it deletes, with the choice made', async () => {
  const { uninstaller, spawned } = harness({ platform: 'darwin', files: [script], env: { PATH: '/usr/bin' } });
  const answer = await uninstaller.start({ keepData: true });
  assert.equal(answer.ok, true);
  assert.equal(path.basename(answer.log), 'uninstall.log');
  const [{ file, args, opts, child }] = spawned;
  assert.equal(file, '/bin/bash');
  assert.deepEqual(args, [script, '--yes', '--keep-data']);
  assert.equal(opts.detached, true);
  assert.equal(child.unreffed, true);
  assert.equal(opts.cwd, path.join(path.sep, 'tmp'));
  assert.equal(opts.env.XENON_PORT, '3999');
  assert.equal(opts.env.XENON_NO_CLOSE, '1');
  const dirs = opts.env.PATH.split(':');
  assert.equal(dirs[0], path.join(path.sep, 'app', 'node-runtime', 'bin'), "the app's own Node is found first");
  assert.ok(dirs.includes('/usr/sbin') && dirs.includes('/bin'));
  assert.equal(dirs.length, new Set(dirs).size);
});

test('deleting everything does not pass --keep-data, and a second press is refused while one runs', async () => {
  const { uninstaller, spawned, later } = harness({ platform: 'darwin', files: [script] });
  await uninstaller.start({ keepData: false });
  assert.deepEqual(spawned[0].args, [script, '--yes']);
  assert.deepEqual(await uninstaller.start({ keepData: false }), { ok: false, error: 'already_started' });
  later(61_000);
  assert.equal((await uninstaller.start({ keepData: false })).ok, true);
});

test('an uninstaller that cannot start says so, and can be tried again', async () => {
  const { uninstaller } = harness({ platform: 'darwin', files: [script], spawnFails: true });
  assert.deepEqual(await uninstaller.start({ keepData: true }), { ok: false, error: 'start_failed' });
  assert.deepEqual(await uninstaller.start({ keepData: true }), { ok: false, error: 'start_failed' });
});

test("Linux gives the script a unit of its own, so stopping Xenon's service does not kill it", async () => {
  const { uninstaller, spawned, run } = harness({
    platform: 'linux', files: [script, '/usr/bin/systemd-run'], execFile: (_f, _a, done) => done(null, ''),
  });
  assert.equal((await uninstaller.start({ keepData: false })).ok, true);
  assert.equal(spawned.length, 0);
  const [{ file, args }] = run;
  assert.equal(file, '/usr/bin/systemd-run');
  assert.ok(args.includes('--user') && args.includes('--property=KillMode=process'));
  assert.deepEqual(args.slice(-3), ['/bin/bash', script, '--yes']);
});

test('Linux without a user manager still starts the script', async () => {
  const { uninstaller, spawned } = harness({ platform: 'linux', files: [script, '/usr/bin/systemd-run'] });
  assert.equal((await uninstaller.start({ keepData: true })).ok, true);
  assert.deepEqual(spawned[0].args, [script, '--yes', '--keep-data']);
});

const installedApps = (exe) => (_file, _args, done) =>
  done(null, `\r\nHKEY_CURRENT_USER\\...\\XenonEdge\r\n    UninstallString    REG_SZ    "${exe}" --uninstall\r\n\r\n`);

test("an engine the app installed is removed by the app Windows lists, with the choice made", async () => {
  const exe = 'C:\\Users\\a user\\AppData\\Local\\Xenon\\xenon-native.exe';
  for (const [keepData, flag] of [[true, '--keep-data'], [false, '--delete-data']]) {
    const { uninstaller, spawned } = harness({
      platform: 'win32', files: [batch, exe], reads: { [marker]: '{"engine":"carried"}' }, execFile: installedApps(exe),
    });
    assert.deepEqual(await uninstaller.start({ keepData }), { ok: true });
    assert.equal(spawned[0].file, exe);
    assert.deepEqual(spawned[0].args, ['--uninstall', flag]);
  }
});

test('nothing but Xenon is started from what the registry says', async () => {
  for (const exe of ['C:\\Windows\\System32\\cmd.exe', 'C:\\gone\\xenon-native.exe']) {
    const { uninstaller, spawned } = harness({
      platform: 'win32', files: ['C:\\Windows\\System32\\cmd.exe'], reads: { [marker]: '{"engine":"carried"}' },
      execFile: installedApps(exe),
    });
    assert.deepEqual(await uninstaller.start({ keepData: true }), { ok: false, error: 'start_failed' });
    assert.equal(spawned.length, 0);
  }
});

test('an INSTALL.bat engine is removed by UNINSTALL.bat, raised from here, keeping shared programs', async () => {
  const { uninstaller, run } = harness({
    platform: 'win32', files: [batch], env: { SystemRoot: 'C:\\Windows' }, execFile: (_f, _a, done) => done(null, ''),
  });
  assert.deepEqual(await uninstaller.start({ keepData: true }), { ok: true });
  const [{ file, args, opts }] = run;
  assert.ok(file.endsWith('powershell.exe'));
  // The path travels as a variable, never inside the command line.
  assert.ok(!args.join(' ').includes(batch));
  assert.match(args.at(-1), /-Verb RunAs -ErrorAction Stop/);
  // Through cmd, with the path in quotes: a folder named with `&` or `;` still starts.
  assert.ok(args.at(-1).includes("-FilePath $env:ComSpec -ArgumentList ('/d /s /c \"\"' + $env:XENON_UNINSTALL_BAT"));
  assert.equal(opts.env.XENON_UNINSTALL_BAT, batch);
  assert.equal(opts.env.XENON_UNINSTALL_ARGS, '-Yes -KeepShared -KeepData');
});

test("No in Windows' administrator prompt removes nothing, and says so", async () => {
  const { uninstaller, spawned, run } = harness({ platform: 'win32', files: [batch] });
  assert.deepEqual(await uninstaller.start({ keepData: false }), { ok: false, error: 'start_failed' });
  assert.deepEqual(await uninstaller.start({ keepData: false }), { ok: false, error: 'start_failed' });
  assert.equal(run.length, 2);
  assert.equal(spawned.length, 0);
});

test('a second press while the first is still starting is refused', async () => {
  let answer;
  const { uninstaller, later } = harness({ platform: 'win32', files: [batch], execFile: (_f, _a, done) => { answer = done; } });
  const first = uninstaller.start({ keepData: true });
  later(120_000);
  assert.deepEqual(await uninstaller.start({ keepData: true }), { ok: false, error: 'already_started' });
  answer(null, '');
  assert.deepEqual(await first, { ok: true });
});

test('the Linux unit gets what the script needs, dollars in a path left as written', async () => {
  const root = path.join(path.sep, 'opt', '${odd}', 'xenon');
  const { uninstaller, run } = harness({
    platform: 'linux', root, files: [path.join(root, 'server', 'uninstall.sh'), '/usr/bin/systemd-run'],
    env: { HOME: '/home/somebody', CODEX_HOME: '/srv/codex', PATH: '/usr/bin' }, execFile: (_f, _a, done) => done(null, ''),
  });
  await uninstaller.start({ keepData: false });
  const [{ args }] = run;
  assert.ok(args.includes('--setenv=HOME=/home/somebody') && args.includes('--setenv=CODEX_HOME=/srv/codex'));
  assert.equal(args.at(-2), path.join(root, 'server', 'uninstall.sh').split('$').join('$$'));
});

test('every uninstaller understands what the button sends it', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const sh = read('../uninstall.sh');
  for (const flag of ['--yes', '--keep-data']) assert.match(sh, new RegExp(`${flag}[|)]`));
  assert.match(sh, /XENON_PORT:-3030/);
  const ps1 = read('../uninstall.ps1');
  for (const name of ['Yes', 'KeepData', 'KeepShared']) assert.match(ps1, new RegExp(`\\[switch\\]\\$${name}\\b`));
  assert.match(read('../../UNINSTALL.bat'), /uninstall\.ps1" %\*/);
  const rust = read('../../apps/native/src-tauri/src/engine_install/uninstall_steps.rs');
  for (const flag of ['--keep-data', '--delete-data']) assert.ok(rust.includes(`"${flag}"`));
  for (const source of [sh, ps1]) assert.ok(source.includes('unlink-integrations.js'));
  // The one step a person can refuse (the Linux password) comes before anything is stopped.
  assert.ok(sh.indexOf('! remove_linux_package "$LINUX_PKG"') > 0);
  assert.ok(sh.indexOf('! remove_linux_package "$LINUX_PKG"') < sh.indexOf("step 'Stopping Xenon'"));
});

// The real function, with the commands it reaches for replaced: nothing here can touch a package.
test('a refused password leaves the mark the button waits for, and a notice only without it', { skip: process.platform === 'win32' }, () => {
  const linux = new URL('../uninstall/linux-app.sh', import.meta.url).pathname;
  const stubs = 'ok() { :; }; info() { :; }; warn() { :; }; id() { echo 1000; }; sudo() { return 1; }; '
    + 'pkexec() { return 126; }; notify-send() { : > "$NOTIFIED"; }; DRY_RUN=0';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-refused-'));
  const notice = path.join(dir, 'notice');
  const remove = (mark) => spawnSync('bash', ['-c', `${stubs}; . "$1"; remove_linux_package deb`, 'sh', linux], {
    encoding: 'utf8', env: { ...process.env, XENON_UNINSTALL_REFUSED: mark, NOTIFIED: notice },
  });
  try {
    const mark = path.join(dir, 'refused');
    const fromButton = remove(mark);
    assert.equal(fromButton.status, 1);
    assert.ok(!fs.existsSync(notice));
    assert.ok(fs.existsSync(mark));
    const fromFileManager = remove('');
    assert.equal(fromFileManager.status, 1);
    assert.ok(fs.existsSync(notice));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function ask(route, { body = '', isRemote = false, origin = 'http://127.0.0.1:3030' } = {}) {
  let answer;
  await routes[route]({ headers: origin ? { origin } : {} }, {}, { json: (value) => { answer = value; }, readBody: async () => body, isRemote });
  return answer;
}

test('a paired phone can neither see the button nor press it', async () => {
  assert.ok(REMOTE_ADMIN.has('/api/uninstall'), 'refused at the paired door');
  assert.deepEqual(await ask('GET /api/uninstall', { isRemote: true }), { ok: false, error: 'local_only' });
  assert.deepEqual(await ask('POST /api/uninstall', { body: '{"keepData":true}', isRemote: true }), { ok: false, error: 'local_only' });
});

test('a request no browser page made removes nothing', async () => {
  // A Deck webhook key, say. With no Origin it is refused before the body is read.
  assert.deepEqual(await ask('POST /api/uninstall', { body: 'nonsense', origin: '' }), { ok: false, error: 'not_from_the_dashboard' });
});

test('a request that does not say what to keep removes nothing', async () => {
  // Never send this route a boolean here: it is wired to the real uninstaller.
  for (const body of ['', 'nonsense', '{}', '{"keepData":"false"}', '{"keepData":0}', 'null']) {
    assert.deepEqual(await ask('POST /api/uninstall', { body }), { ok: false, error: 'bad_request' }, body);
  }
});

test("Antigravity's hooks come out, and the copy Xenon made of their file goes with them", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-unlink-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const where = { home, dataDir: path.join(home, 'xenon-data') };
  assert.equal(await unlinkAntigravity(where), 'not-linked');
  const file = antigravity.hooksPath(home);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"theirs":{}}');
  assert.equal((await antigravity.link(3999, where)).ok, true);
  assert.equal(await unlinkAntigravity(where), 'unlinked');
  assert.equal((await antigravity.status(where)).linked, false);
  assert.ok(fs.readFileSync(file, 'utf8').includes('theirs'), 'what was theirs stays');
  assert.equal(fs.existsSync(file + antigravity.BACKUP_SUFFIX), false);
});
