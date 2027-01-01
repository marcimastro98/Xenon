'use strict';
// Removing Xenon from the dashboard: hands the job to the uninstaller this system already has,
// in a process that outlives the engine it is about to stop.
//
//   macOS, Linux   server/uninstall.sh
//   Windows        the app's own `--uninstall` when the app installed the engine,
//                  UNINSTALL.bat when INSTALL.bat did

const nodeFs = require('node:fs');
const nodeOs = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

const WINDOWS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\XenonEdge';
const APP_PACKAGE_BINARY = '/usr/bin/xenon-native';
const SYSTEM_PATH = ['/usr/bin', '/bin', '/usr/sbin', '/sbin'];
const LOG_NAME = 'uninstall.log';
// uninstall.sh leaves this beside the log when it stops with Xenon untouched.
const REFUSED_NAME = 'refused';
// A second press while one runs is refused. A run can end with Xenon still here, so it expires.
const IN_FLIGHT_MS = 60_000;
// How long Windows' administrator prompt is waited for.
const PROMPT_TIMEOUT_MS = 300_000;
// What the script needs to find what this engine installed and linked.
const CARRIED_ENV = ['PATH', 'HOME', 'XENON_PORT', 'XENON_NO_CLOSE', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XENON_UNINSTALL_REFUSED'];

function createUninstaller(options) {
  const { root, dataDir, port } = options;
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const fs = options.fsImpl || nodeFs;
  const spawn = options.spawn || childProcess.spawn;
  const execFile = options.execFile || childProcess.execFile;
  const tmpdir = options.tmpdir || nodeOs.tmpdir();
  const node = options.node || process.execPath;
  const now = options.now || Date.now;
  let startedAt = 0;
  let starting = false;
  let refusedMark = '';

  const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
  const script = path.join(root, 'server', 'uninstall.sh');
  const batch = path.join(root, 'UNINSTALL.bat');
  const refused = () => !!refusedMark && exists(refusedMark);

  function appInstalledEngine() {
    try {
      return JSON.parse(fs.readFileSync(path.join(dataDir, 'install-mode.json'), 'utf8')).engine === 'carried';
    } catch { return false; }
  }

  function method() {
    // A git checkout is somebody's working copy: its data and the app beside it are not ours to remove.
    if (exists(path.join(root, '.git'))) return { reason: 'git_checkout' };
    if (platform === 'win32') {
      if (appInstalledEngine()) return { kind: 'windows-app' };
      return exists(batch) ? { kind: 'windows-batch' } : { reason: 'no_uninstaller' };
    }
    if (platform !== 'darwin' && platform !== 'linux') return { reason: 'unsupported_platform' };
    return exists(script) ? { kind: 'script' } : { reason: 'no_uninstaller' };
  }

  function info() {
    const { kind, reason = '' } = method();
    return {
      supported: !!kind,
      reason,
      platform,
      // The .deb and .rpm are the system's: removing one asks for the administrator password.
      needsPassword: platform === 'linux' && exists(APP_PACKAGE_BINARY),
      ...(refused() ? { refused: true } : {}),
    };
  }

  // Resolves once the process exists; rejects when it could not be started at all.
  function launch(file, args, opts) {
    return new Promise((resolve, reject) => {
      const child = spawn(file, args, opts);
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(child); });
    });
  }

  function scriptEnv() {
    // The engine the app carries brings its own Node, which is on nobody's PATH, and a service
    // manager may hand over a PATH without the folders `lsof` and `launchctl` live in.
    const dirs = [path.dirname(node), ...String(env.PATH || '').split(':').filter(Boolean), ...SYSTEM_PATH];
    return { ...env, PATH: [...new Set(dirs)].join(':'), XENON_PORT: String(port), XENON_NO_CLOSE: '1' };
  }

  // On Linux a child of a systemd user service stays in the service's cgroup, and stopping the
  // service (the uninstaller's first step) would kill it: systemd-run gives it a unit of its own.
  // KillMode=process lets the script's own delayed folder delete finish after the script ends.
  async function launchInOwnUnit(args, childEnv, log) {
    const systemdRun = ['/usr/bin/systemd-run', '/bin/systemd-run'].find(exists);
    if (!systemdRun) return false;
    const unitArgs = ['--user', '--collect', '--quiet', `--unit=xenon-uninstall-${Date.now()}`,
      '--property=KillMode=process', `--property=StandardOutput=append:${log}`, `--property=StandardError=append:${log}`,
      ...CARRIED_ENV.filter((name) => childEnv[name]).map((name) => `--setenv=${name}=${childEnv[name]}`),
      // systemd reads `${NAME}` in a command as a variable: `$$` is a plain dollar.
      '/bin/bash', ...args.map((arg) => arg.split('$').join('$$'))];
    return new Promise((resolve) => {
      execFile(systemdRun, unitArgs, { env: childEnv, timeout: 15000 }, (error) => resolve(!error));
    });
  }

  async function startScript(keepData) {
    const dir = fs.mkdtempSync(path.join(tmpdir, 'xenon-uninstall-'));
    const log = path.join(dir, LOG_NAME);
    const args = [script, '--yes', ...(keepData ? ['--keep-data'] : [])];
    refusedMark = path.join(dir, REFUSED_NAME);
    const childEnv = { ...scriptEnv(), XENON_UNINSTALL_REFUSED: refusedMark };
    if (platform === 'linux' && await launchInOwnUnit(args, childEnv, log)) return log;
    const out = fs.openSync(log, 'a');
    try {
      await launch('/bin/bash', args, { detached: true, stdio: ['ignore', out, out], cwd: tmpdir, env: childEnv });
    } finally { fs.closeSync(out); }
    return log;
  }

  // The command line Windows' "Installed apps" runs: the app's executable, quoted, then --uninstall.
  function appExecutable() {
    return new Promise((resolve) => {
      execFile('reg.exe', ['query', WINDOWS_KEY, '/v', 'UninstallString'], { windowsHide: true, timeout: 10000 }, (error, stdout) => {
        const exe = error ? '' : (/UninstallString\s+REG_SZ\s+"([^"\r\n]+)"/.exec(String(stdout)) || [])[1] || '';
        resolve(path.win32.basename(exe).toLowerCase() === 'xenon-native.exe' && exists(exe) ? exe : '');
      });
    });
  }

  async function startWindowsApp(keepData) {
    const exe = await appExecutable();
    if (!exe) throw new Error('app_not_found');
    // An app older than this flag ignores it and asks the same question in its own window.
    await launch(exe, ['--uninstall', keepData ? '--keep-data' : '--delete-data'],
      { detached: true, stdio: 'ignore', cwd: tmpdir });
  }

  // Started elevated from here, so that No in Windows' prompt means no: left to raise itself,
  // UNINSTALL.bat goes on without the rights and still removes everything it can. The path
  // travels as an environment variable (a user name with an apostrophe would break the command
  // line) and reaches cmd inside quotes: elevated on its own, a batch in a folder named with
  // `&` or `;` never starts.
  function startWindowsBatch(keepData) {
    const powershell = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const childEnv = {
      ...env,
      XENON_UNINSTALL_BAT: batch,
      XENON_UNINSTALL_ARGS: ['-Yes', '-KeepShared', ...(keepData ? ['-KeepData'] : [])].join(' '),
    };
    return /** @type {Promise<void>} */ (new Promise((resolve, reject) => {
      execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command',
        'Start-Process -FilePath $env:ComSpec -ArgumentList (\'/d /s /c ""\' + $env:XENON_UNINSTALL_BAT + \'" \' + $env:XENON_UNINSTALL_ARGS + \'"\') -WorkingDirectory $env:TEMP -Verb RunAs -ErrorAction Stop'],
      { windowsHide: true, timeout: PROMPT_TIMEOUT_MS, cwd: tmpdir, env: childEnv },
      (error) => (error ? reject(new Error('not_confirmed')) : resolve()));
    }));
  }

  async function start({ keepData }) {
    const { kind, reason } = method();
    if (!kind) return { ok: false, error: reason };
    // A run that was refused is over: the next press is a new one.
    if (refused()) startedAt = 0;
    if (starting || (startedAt && now() - startedAt < IN_FLIGHT_MS)) return { ok: false, error: 'already_started' };
    starting = true;
    startedAt = now();
    try {
      if (kind === 'script') return { ok: true, log: await startScript(keepData) };
      if (kind === 'windows-app') await startWindowsApp(keepData);
      else await startWindowsBatch(keepData);
      return { ok: true };
    } catch (error) {
      startedAt = 0;
      console.warn(`uninstall: could not start (${error.message})`);
      return { ok: false, error: 'start_failed' };
    } finally {
      starting = false;
    }
  }

  return { info, start };
}

module.exports = { createUninstaller };
