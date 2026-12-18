// Frame rows from the sensor service's PresentMon (server/fps-relay.ps1), read by
// the engine through a pipe (server/performance/fps-service-source.js), and how the
// service says it offers them (server/sensor-service/reader.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createServiceSource, WANT_EVERY_MS, CONNECT_WAIT_MS } = require('../performance/fps-service-source.js');
const { createSensorService, SCRIPTS } = require('../sensor-service/reader.js');
const { createFpsAccess } = require('../sensor-service/fps-access.js');
const { isPinnedAt } = require('../performance/presentmon-launch.js');

const PIPE = 'XenonFps-0123456789abcdef0123456789abcdef';
const USER = 'S-1-5-21-1111111111-2222222222-3333333333-1001';

// Timers the test moves by hand.
function fakeTimers() {
  let t = 0;
  let seq = 0;
  const due = new Map();
  const add = (fn, ms, every) => { const id = ++seq; due.set(id, { fn, at: t + ms, every }); return id; };
  return {
    now: () => t,
    timers: {
      setTimeout: (fn, ms) => add(fn, ms, 0),
      setInterval: (fn, ms) => add(fn, ms, ms),
      clearTimeout: (id) => due.delete(id),
      clearInterval: (id) => due.delete(id),
    },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...due.entries()].filter(([, d]) => d.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, d] = next;
        t = d.at;
        if (d.every) d.at += d.every; else due.delete(id);
        d.fn();
      }
      t = end;
    },
  };
}

// A net.connect stand-in: `refuse` answers ENOENT (no pipe yet), otherwise it connects.
function fakeConnect({ refuse = () => false } = {}) {
  const sockets = [];
  const paths = [];
  function connect(p) {
    paths.push(p);
    const s = new EventEmitter();
    s.destroyed = false;
    s.destroy = () => { s.destroyed = true; };
    sockets.push(s);
    setImmediate(() => {
      if (refuse()) s.emit('error', Object.assign(new Error('no pipe'), { code: 'ENOENT' }));
      else s.emit('connect');
    });
    return s;
  }
  return { connect, sockets, paths };
}

function fakeService(info = { pipe: PIPE, error: null }) {
  const wants = [];
  return { wants, svc: () => ({ fpsPipe: async () => info, wantFps: async (kind, pid) => { wants.push(`${kind}:${pid}`); } }) };
}

const tick = () => new Promise((r) => setImmediate(r));
const closed = (reader) => new Promise((r) => reader.once('close', (code, signal) => r({ code, signal })));

test('off Windows the service is never asked', async () => {
  const s = fakeService();
  const src = createServiceSource({ service: s.svc, platform: 'darwin' });
  assert.equal(src.current(), null);
  assert.equal(await src.refresh(), null);
});

test('the service\'s reader is known from its heartbeat, read again at most every few seconds', async () => {
  let calls = 0;
  const clock = fakeTimers();
  const src = createServiceSource({ service: () => ({ fpsPipe: async () => { calls++; return { pipe: PIPE }; } }), platform: 'win32', now: clock.now });
  assert.equal(src.current(), null, 'not known yet: the caller reads on its own');
  await tick();
  assert.deepEqual(src.current(), { pipe: PIPE });
  assert.equal(calls, 1, 'no second read within the interval');
  clock.advance(5000);
  src.current();
  await tick();
  assert.equal(calls, 2);
});

test('a reader asks for the pipe, connects to it and hands its rows on as stdout', async () => {
  const s = fakeService();
  const clock = fakeTimers();
  const net = fakeConnect();
  const src = createServiceSource({ service: s.svc, connect: net.connect, platform: 'win32', now: clock.now, timers: clock.timers });
  const reader = src.open('main', '', { pipe: PIPE });
  assert.deepEqual(s.wants, ['main:'], 'asked at once');
  assert.deepEqual(net.paths, [`\\\\.\\pipe\\${PIPE}-main`]);
  await tick();
  const rows = [];
  reader.stdout.on('data', (d) => rows.push(d.toString()));
  net.sockets[0].emit('data', Buffer.from('Application,ProcessID\n'));
  await tick();
  assert.deepEqual(rows, ['Application,ProcessID\n']);
  clock.advance(WANT_EVERY_MS * 3);
  assert.equal(s.wants.length, 4, 'asked again while it reads: the service forgets a request after 10 s');
  const end = closed(reader);
  net.sockets[0].emit('close');
  assert.deepEqual(await end, { code: 0, signal: null });
  clock.advance(WANT_EVERY_MS * 3);
  assert.equal(s.wants.length, 4, 'no more requests once it ended');
});

test('a game reader names its process, digits only', async () => {
  const s = fakeService();
  const net = fakeConnect();
  const clock = fakeTimers();
  const src = createServiceSource({ service: s.svc, connect: net.connect, platform: 'win32', now: clock.now, timers: clock.timers });
  const reader = src.open('game', '4242', { pipe: PIPE });
  assert.deepEqual(s.wants, ['game:4242']);
  assert.equal(net.paths[0], `\\\\.\\pipe\\${PIPE}-game`);
  reader.kill();
});

test('until the service opens the pipe the reader tries again, then ends with the reason on stderr', async () => {
  const s = fakeService();
  const clock = fakeTimers();
  const net = fakeConnect({ refuse: () => true });
  const src = createServiceSource({ service: s.svc, connect: net.connect, platform: 'win32', now: clock.now, timers: clock.timers });
  const reader = src.open('main', '', { pipe: PIPE });
  let err = '';
  reader.stderr.on('data', (d) => { err += d; });
  const end = closed(reader);
  for (let i = 0; i < 40 && net.paths.length < 4; i++) { await tick(); clock.advance(500); }
  assert.ok(net.paths.length >= 4, 'tried again every half second');
  for (let i = 0; i < 80; i++) { await tick(); clock.advance(500); }
  const { code } = await end;
  assert.equal(code, 1);
  assert.match(err, /^error: the sensor service did not open its frame reader \(ENOENT\)/m, 'createStderrTail logs this line');
  assert.ok(clock.now() >= CONNECT_WAIT_MS);
});

test('kill() ends it like a child: asynchronously, SIGTERM, the pipe closed', async () => {
  const s = fakeService();
  const net = fakeConnect();
  const clock = fakeTimers();
  const src = createServiceSource({ service: s.svc, connect: net.connect, platform: 'win32', now: clock.now, timers: clock.timers });
  const reader = src.open('main', '', { pipe: PIPE });
  await tick();
  let sync = true;
  const end = closed(reader).then((r) => { assert.equal(sync, false, 'never inside kill()'); return r; });
  reader.kill();
  sync = false;
  assert.deepEqual(await end, { code: null, signal: 'SIGTERM' });
  assert.equal(net.sockets[0].destroyed, true);
  net.sockets[0].emit('close');
  await tick();
});

// -- what the service says (reader.js) ------------------------------------------

function rig() {
  const root = mkdtempSync(join(tmpdir(), 'xenon-fps-svc-'));
  const env = { ProgramData: join(root, 'pd') };
  const readings = join(env.ProgramData, 'Xenon Sensors');
  mkdirSync(join(readings, 'want'), { recursive: true });
  const serverDir = join(root, 'server');
  mkdirSync(serverDir);
  for (const f of SCRIPTS) writeFileSync(join(serverDir, f), 'script ' + f);
  const sha = createHash('sha256');
  for (const f of SCRIPTS) sha.update(readFileSync(join(serverDir, f)));
  const hash = sha.digest('hex');
  const t = 1_000_000;
  const svc = createSensorService({ env, serverDir, platform: 'win32', now: () => t });
  const beat = (o) => writeFileSync(join(readings, 'service.json'), JSON.stringify({ v: 1, hash, pid: 1, at: t, ...o }));
  return { svc, beat, hash, wantDir: join(readings, 'want'), done: () => rmSync(root, { recursive: true, force: true }) };
}

test('the service offers its reader only with this engine\'s scripts and a well-formed pipe name', async () => {
  const r = rig();
  try {
    assert.equal(await r.svc.fpsPipe(), null, 'no service');
    r.beat({ fps: null });
    assert.equal(await r.svc.fpsPipe(), null, 'no PresentMon or no SID: no reader');
    r.beat({ fps: { v: 1, pipe: PIPE, error: null } });
    assert.deepEqual(await r.svc.fpsPipe(), { pipe: PIPE, error: null });
    r.beat({ fps: { v: 1, pipe: PIPE }, hash: 'older' });
    assert.equal(await r.svc.fpsPipe(), null, 'an older service: the update prompt first');
    for (const pipe of ['XenonFps-x', '..\\XenonFps-0123456789abcdef0123456789abcdef', 'Other-0123456789abcdef0123456789abcdef']) {
      r.beat({ fps: { v: 1, pipe } });
      assert.equal(await r.svc.fpsPipe(), null, pipe);
    }
  } finally { r.done(); }
});

test('the request is a file name in want: fps-main or fps-game-<digits>, nothing else', async () => {
  const r = rig();
  try {
    await r.svc.wantFps('main');
    await r.svc.wantFps('game', 4242);
    await r.svc.wantFps('game', '12; rm');
    await r.svc.wantFps('game', '');
    await r.svc.wantFps('other', 1);
    assert.deepEqual(readdirSync(r.wantDir).sort(), ['fps-game-4242', 'fps-main']);
  } finally { r.done(); }
});

test('Settings offers the update when this engine has the pinned PresentMon and the service has no reader', async () => {
  const r = rig();
  try {
    r.beat({ fps: null });
    assert.deepEqual(await r.svc.state(), { running: true, outdated: false });
    assert.deepEqual(await r.svc.state({ pinnedPresentMon: true }), { running: true, outdated: true });
    r.beat({ fps: { v: 1, pipe: PIPE } });
    assert.deepEqual(await r.svc.state({ pinnedPresentMon: true }), { running: true, outdated: false });
  } finally { r.done(); }
});

test('only the pinned release counts: another PresentMon would never reach the service', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-pm-pin-'));
  try {
    const file = join(dir, 'PresentMon.exe');
    writeFileSync(file, 'reviewed bytes');
    const sha = createHash('sha256').update('reviewed bytes').digest('hex');
    assert.equal(await isPinnedAt(file, sha), true);
    assert.equal(await isPinnedAt(file, 'e57a2f8ee1de1ef1a5516d875f1b115e881943cd729fe9c5a2f88b1dc79a8a3b'), false, 'a different build');
    writeFileSync(file, 'changed bytes!');
    assert.equal(await isPinnedAt(file, sha), false, 'a changed file is hashed again');
    assert.equal(await isPinnedAt(join(dir, 'missing.exe'), sha), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const routes = readFileSync(new URL('../sensor-service/routes.js', import.meta.url), 'utf8');
  assert.match(routes, /pinnedPresentMon: presentMonHere\(\) && await bundledIsPinned\(\)/);
});

test('while the service reads, the engine\'s own token has nothing to say', async () => {
  const record = JSON.stringify({ v: 1, sid: USER, member: true, at: 1 });
  const fsp = { stat: async () => ({ isFile: () => true, size: record.length }), readFile: async () => record };
  const token = `"pc\\someone","${USER}"\r\n"Group","Alias","S-1-16-8192","Enabled"`;
  const run = (exe, args, opts, cb) => cb(null, token);
  let serving = false;
  const access = createFpsAccess({ env: { ProgramData: 'C:\\ProgramData' }, platform: 'win32', run, fsp, serving: () => serving });
  assert.equal(await access.refresh(), 'signin', 'the group from the next sign-in');
  serving = true;
  assert.equal(access.current(), null, 'the tile drops the line at once');
  assert.equal(await access.refresh(), null);
  assert.equal(access.worthTelling(), null, 'and no pop-up');
});

// -- the service's side (fps-relay.ps1, sensor-service.ps1, enable-sensors.ps1) --

const SERVER = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, SERVER), 'utf8');
const RELAY = read('fps-relay.ps1');
const SERVICE = read('sensor-service.ps1');
const ENABLE = read('enable-sensors.ps1');
const COMMAND = read('enable-sensors-command.ps1');

test('the relay takes only listed names from the user and never opens a file there', () => {
  const wants = RELAY.slice(RELAY.indexOf('function Get-FpsWants'), RELAY.indexOf('function New-FpsPipe'));
  assert.match(wants, /\.EnumerateFiles\('fps-\*'\)/);
  assert.match(wants, /\$fi\.Name -eq 'fps-main'/);
  assert.match(wants, /\^fps-game-\(\\d\{1,10\}\)\$/);
  assert.match(wants, /ReparsePoint/, 'a link is skipped');
  assert.doesNotMatch(RELAY, /ReadAllText|ReadAllBytes|Get-Content|\[IO\.File\]::Open|OpenRead|Invoke-Expression|iex |Start-Process/);
});

test('the relay runs only its own PresentMon, with a fixed argv and its own session names', () => {
  assert.match(RELAY, /\$FpsExe = Join-Path \$here 'PresentMon\.exe'/, 'from Program Files, next to the service');
  const args = RELAY.slice(RELAY.indexOf('function Get-FpsArguments'), RELAY.indexOf('function Open-FpsReader'));
  assert.match(args, /'-output_stdout -stop_existing_session -no_top -session_name '/);
  assert.match(args, /' -process_id ' \+ \$Target \+ ' -no_track_display -terminate_on_proc_exit'/);
  assert.match(RELAY, /main = 'XenonFpsService'; game = 'XenonFpsServiceGame'/);
  const { ETW_SESSION_NAME, GAME_SESSION_NAME } = require('../performance/presentmon-session.js');
  assert.doesNotMatch(RELAY, new RegExp(`'${ETW_SESSION_NAME}'|'${GAME_SESSION_NAME}'`), 'never the engine\'s own sessions');
  assert.match(RELAY, /\$psi\.UseShellExecute = \$false/);
  assert.match(RELAY, /& \$FpsLogman stop \$FpsSessions\[\$Kind\] -ets/, 'a killed reader\'s trace is stopped by name');
});

test('every PresentMon the relay starts ends with the service, or the relay offers no reader', () => {
  // schtasks /End kills only PowerShell: without the job, PresentMon outlived it (18 Dec 2026).
  const job = RELAY.slice(RELAY.indexOf('function New-FpsJob'), RELAY.indexOf('$FpsJob = New-FpsJob'));
  assert.match(job, /'CreateJobObjectW'/);
  assert.match(job, /WriteInt32\(\$info, 16, 0x2000\)/, 'JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE in LimitFlags');
  assert.match(job, /SetInformationJobObject\(\$job, 9, \$info, \$size\)/, 'the extended limit information');
  assert.doesNotMatch(job, /Add-Type/, 'nothing compiled through a temp folder');
  const start = RELAY.slice(RELAY.indexOf('function Start-FpsPresentMon'), RELAY.indexOf('function Close-FpsReader'));
  assert.ok(start.indexOf('AssignProcessToJobObject') > start.indexOf('[Diagnostics.Process]::Start'), 'each reader joins the job');
  assert.ok(start.indexOf('AssignProcessToJobObject') < start.indexOf('CopyToAsync'), 'before any frame is handed on');
  assert.match(start, /\$Reader\.proc\.Kill\(\)[\s\S]*throw/, 'one that cannot join is stopped, never left running');
  const ready = RELAY.slice(RELAY.indexOf('function Test-FpsReady'), RELAY.indexOf('function Get-FpsWants'));
  assert.match(ready, /\$null -ne \$FpsJob/, 'no job, no reader: the engine reads on its own');
});

test('only the named user may open the pipe, and only to read it', () => {
  const pipe = RELAY.slice(RELAY.indexOf('function New-FpsPipe'), RELAY.indexOf('function Get-FpsArguments'));
  assert.match(pipe, /\$user, \[IO\.Pipes\.PipeAccessRights\]'Read, WriteAttributes, Synchronize'/);
  assert.match(pipe, /\$system, \[IO\.Pipes\.PipeAccessRights\]::FullControl/);
  assert.doesNotMatch(pipe, /S-1-1-0|S-1-5-4\b|S-1-5-11|S-1-5-32-545|Everyone/, 'no group: one user');
  assert.match(pipe, /PipeDirection\]::Out/, 'nothing is read from the engine');
  assert.match(RELAY, /\$FpsSidPattern = '\^S-1-\(5-21\|12-1\)\(-\\d\{1,10\}\)\{4\}\$'/);
  assert.match(RELAY, /'XenonFps-' \+ \$global:XenonFps\.nonce/, 'a new nonce at every service start');
});

test('the service carries the relay: installed, hashed, ticking, stopped on exit', () => {
  const listed = (text, start) => text.slice(text.indexOf(start), text.indexOf(')', text.indexOf(start)));
  assert.ok(SCRIPTS.includes('fps-relay.ps1'), 'the engine hashes it: a changed copy shows "update sensors"');
  assert.ok(listed(ENABLE, '$ServiceFiles = @(').includes("'fps-relay.ps1'"));
  assert.deepEqual(listed(SERVICE, "foreach ($f in @('sensor-service.ps1'").match(/'[^']+\.ps1'/g).map((s) => s.slice(1, -1)), SCRIPTS,
    'the same scripts in the same order on both sides, or the hashes never match');
  assert.ok(SERVICE.indexOf(". (Join-Path $here 'fps-relay.ps1')") > SERVICE.indexOf('$mutex.WaitOne(0)'), 'only the instance that holds the lock');
  assert.match(SERVICE, /\$fpsActive = Update-FpsRelays/);
  assert.match(SERVICE, /fps = \(Get-FpsBeat\)/);
  const fin = SERVICE.slice(SERVICE.lastIndexOf('} finally {'));
  assert.ok(fin.indexOf('Stop-FpsRelays') > 0);
  assert.match(SERVICE, /\[string\]\$UserSid,/);
});

test('enable-sensors.ps1 copies PresentMon only when it is the pinned release, and names the user to the task', () => {
  const pinned = /const PRESENTMON_SHA256 = '([0-9a-f]{64})';/.exec(read('performance/presentmon-download.js'))[1];
  assert.ok(ENABLE.includes(`$PresentMonSha256 = '${pinned.toUpperCase()}'`), 'the same hash as the download and install.ps1');
  assert.match(ENABLE, /\$PresentMonLeaf = 'presentmon\\PresentMon\.exe'/);
  const install = ENABLE.slice(ENABLE.indexOf('function Install-SensorService'), ENABLE.indexOf('if ($TaskName -notmatch'));
  assert.match(install, /\$pm = \$files\[\$PresentMonLeaf\]\s+if \(\$pm -and \(Get-Sha256Hex \$pm\) -eq \$PresentMonSha256\) \{ \[IO\.File\]::WriteAllBytes\(\(Join-Path \$pfDir 'PresentMon\.exe'\), \$pm\) \}/,
    'from the bytes read once before the prompt, checked against the pin');
  assert.ok(install.indexOf('/End /TN $ServiceTask') < install.indexOf("'PresentMon.exe'"), 'the old reader is ended before its file is replaced');
  assert.match(ENABLE, /-File "' \+ \$script \+ '" -UserSid ' \+ \$Sid\)/);
  assert.match(install, /Register-SensorTask \$pfDir \$account \$Sid/);
  // Every path that reads files for the elevated step reads PresentMon too.
  assert.equal((ENABLE.match(/\(Get-CheckedHashes \$PSScriptRoot\)/g) || []).length, 3);
  assert.doesNotMatch(ENABLE, /foreach \(\$f in @\('enable-sensors\.ps1'\) \+ \$ServiceFiles\)/);
  const hashes = COMMAND.slice(COMMAND.indexOf('function Get-CheckedHashes'), COMMAND.indexOf('function ConvertTo-PsLiteral'));
  assert.match(hashes, /if \(\[IO\.File\]::Exists\(\(Join-Path \$Dir \$PresentMonLeaf\)\)\) \{ \$leaves \+= \$PresentMonLeaf \}/);
  // Only the way to the prompt loads the command file: the elevated step runs from checked bytes.
  assert.match(ENABLE, /if \(-not \$Elevated\) \{\s+\. \(Join-Path \$PSScriptRoot 'enable-sensors-command\.ps1'\)/);
  assert.doesNotMatch(ENABLE.slice(ENABLE.indexOf('# -- Elevated from here')), /enable-sensors-command/);
});

test('a frame reader never makes the sensors late: the wait ends when the next reading is due', () => {
  const loop = SERVICE.slice(SERVICE.indexOf('while ($true)'), SERVICE.indexOf('Start-Sleep -Milliseconds $sleep'));
  // At the default 5 s pace a flat 2 s tick found a reading due at 4.95 s only at 6 s.
  assert.match(loop, /\$untilRead = \$lastRead \+ \$interval - \(Get-NowMs\)/);
  assert.match(loop, /if \(\$fpsTick -and \$interval -and -not \$fanActive\) \{ \$sleep = \[Math\]::Max\(1, \[Math\]::Min\(\$sleep, \$untilRead\)\) \}/);
  // Without a frame reader the pace is exactly what it was.
  const fpsCap = loop.indexOf('if ($fpsActive)');
  assert.ok(fpsCap > 0 && fpsCap < loop.indexOf('$untilRead ='), 'the cap applies after the frame tick');
});

test('a relay that cannot open its pipe says why in the heartbeat', () => {
  assert.match(SERVICE, /try \{ \$fpsActive = Update-FpsRelays \} catch \{ \$global:XenonFps\.error = [^}]*\}/);
});
