import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { appInstalled, listedFolder } = require('../install/native-app-installed.js');

// The app's setup proposes %LOCALAPPDATA%\Xenon but keeps any folder the person picks. A
// tester moved the app into the engine's own folder (Discord, Dec 2026): every place that
// looked only in the default folder then got it wrong. The dashboard offered to install an
// app that was there, the one-tap install called a finished install a failure, and the full
// uninstall left the app behind with its "Installed apps" entry removed.

const LOCAL = String.raw`C:\Users\Jo\AppData\Local`;
const CHOSEN = String.raw`C:\Applications\Xenon`;
const regOut = (value, type = 'REG_SZ') =>
  `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Xenon\r\n    InstallLocation    ${type}    ${value}\r\n\r\n`;

test('the folder the entry names is read with or without the quotes NSIS adds', () => {
  assert.equal(listedFolder(regOut(`"${CHOSEN}"`)), CHOSEN);
  assert.equal(listedFolder(regOut(CHOSEN)), CHOSEN);
  assert.equal(listedFolder(regOut(`"${CHOSEN}\\"`)), CHOSEN);
  assert.equal(listedFolder(regOut(`"${CHOSEN}"`, 'REG_EXPAND_SZ')), CHOSEN);
  assert.equal(listedFolder(regOut(String.raw`D:\My Apps\Xenon`)), String.raw`D:\My Apps\Xenon`);
});

test('only a full path with a drive letter is taken from the entry', () => {
  assert.equal(listedFolder(''), '');
  assert.equal(listedFolder(regOut('Xenon')), '');
  assert.equal(listedFolder(regOut(String.raw`\\server\share\Xenon`)), '');
  assert.equal(listedFolder(regOut('C:Xenon')), '');
  assert.equal(listedFolder('    InstallLocationOld    REG_SZ    C:\\old\r\n'), '');
});

const deps = (files, entry = '') => {
  const asked = { reg: 0 };
  const seen = new Set(files.map((f) => f.toLowerCase()));
  return {
    asked,
    localAppData: LOCAL,
    query: async () => { asked.reg += 1; return entry; },
    exists: async (file) => seen.has(file.toLowerCase()),
  };
};

test('an app in the default folder is found without asking the registry', async () => {
  const d = deps([`${LOCAL}\\Xenon\\xenon-native.exe`]);
  assert.equal(await appInstalled(d), true);
  assert.equal(d.asked.reg, 0);
});

test('an app in a folder chosen in its setup is found through its entry', async () => {
  assert.equal(await appInstalled(deps([`${CHOSEN}\\xenon-native.exe`], regOut(`"${CHOSEN}"`))), true);
  assert.equal(await appInstalled(deps([`${CHOSEN}\\Xenon.exe`], regOut(`"${CHOSEN}"`))), true);
});

test('no program in either folder is no app, and so is an entry that cannot be read', async () => {
  assert.equal(await appInstalled(deps([], regOut(`"${CHOSEN}"`))), false);
  assert.equal(await appInstalled(deps([`${CHOSEN}\\uninstall.exe`], regOut(`"${CHOSEN}"`))), false);
  assert.equal(await appInstalled(deps([`${CHOSEN}\\xenon-native.exe`], '')), false);
  assert.equal(await appInstalled({ ...deps([`${CHOSEN}\\xenon-native.exe`], regOut(CHOSEN)), localAppData: undefined }), true);
});

// ── The scripts share one search (server/install/native-app-dirs.ps1) ─────────
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const DIRS = read('../install/native-app-dirs.ps1');
const SCRIPTS = {
  'install.ps1': read('../install.ps1'),
  'install-native.ps1': read('../install-native.ps1'),
  'uninstall.ps1': read('../uninstall.ps1'),
};

test('the shared search reads the entry first, then the default folder', () => {
  const entryAt = DIRS.indexOf(String.raw`Uninstall\Xenon'`);
  const defaultAt = DIRS.indexOf(String.raw`Join-Path $env:LOCALAPPDATA 'Xenon'`);
  assert.ok(entryAt > 0 && defaultAt > entryAt, 'the folder the setup last wrote comes first');
  assert.match(DIRS, /\.Trim\('"'\)/, 'NSIS stores InstallLocation with literal quotes');
  assert.match(DIRS, /-match '\^\[A-Za-z\]:\\\\'/, 'only a full path with a drive letter');
  assert.doesNotMatch(DIRS, /[^\x00-\x7f]/, 'Windows PowerShell reads a file without a BOM as ANSI');
});

for (const [name, text] of Object.entries(SCRIPTS)) {
  test(`${name} looks for the app through the shared search`, () => {
    assert.match(text, /\. \(Join-Path \$PSScriptRoot 'install\\native-app-dirs\.ps1'\)/);
    assert.doesNotMatch(text, /function Get-NativeApp(Exe|Dirs)/, 'one copy of the search, in native-app-dirs.ps1');
    assert.doesNotMatch(text, /Join-Path \$env:LOCALAPPDATA 'Xenon\\xenon-native\.exe'/, 'the default folder alone misses a chosen one');
  });
}

test('the full uninstall runs the app uninstaller wherever the app is, and only beside its program', () => {
  const text = SCRIPTS['uninstall.ps1'];
  const at = text.indexOf("Step 'Removing the native app'");
  const step = text.slice(at, text.indexOf("Step 'Removing bundled extras", at));
  assert.match(step, /foreach \(\$nativeUninstaller in @\(Get-NativeAppUninstallers\)\)/, 'every folder found before the first run');
  assert.doesNotMatch(step, /Remove-PathSafe \$(dir|nativeUninstaller)/, "a chosen folder is the person's: only the uninstaller removes files there");
  const loopAt = step.indexOf('foreach ($nativeUninstaller in');
  const entryGone = step.indexOf(String.raw`Remove-RegItem  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Xenon'`);
  assert.ok(loopAt > 0 && entryGone > loopAt, 'the entry naming the folder is removed only after it was read');
  const fn = DIRS.slice(DIRS.indexOf('function Get-NativeAppUninstallers'));
  assert.match(fn, /'xenon-native\.exe', 'Xenon\.exe'/, 'an uninstall.exe alone does not make a folder the app');
});

test('the one-tap install starts the app from the folder its setup used', () => {
  const text = SCRIPTS['install-native.ps1'];
  const waitAt = text.indexOf('$proc.WaitForExit()');
  const findAt = text.indexOf('$appExe = Get-NativeAppExe', waitAt);
  assert.ok(waitAt > 0 && findAt > waitAt, 'looked for after the setup finished');
});

// ── The same search, run in a real Windows PowerShell ─────────────────────────
// The entry is a throwaway key under HKCU\Software, never the app's own, and the default
// folder a temp one: nothing of the machine's real Xenon is read or touched.
const onWindows = process.platform === 'win32';
const POWERSHELL = onWindows ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '';
const LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'install', 'native-app-dirs.ps1');

/** Runs `body` with the library loaded, its entry at a test key holding `location` (none when null). */
function search(body, { local, location = null }) {
  const key = `HKCU:\\Software\\XenonTest-${randomUUID()}`;
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '. $env:XENON_LIB',
    `$NativeAppEntryKey = '${key}'`,
    'try {',
    location === null ? '' : `  New-Item -Path '${key}' -Force | Out-Null; New-ItemProperty -Path '${key}' -Name InstallLocation -Value $env:XENON_LOCATION | Out-Null`,
    `  ${body}`,
    // Only a key that was made is removed: a failed Remove-Item, even a silenced one, is the
    // last command's result, and -Command turns it into exit code 1.
    `} finally { if (Test-Path -LiteralPath '${key}') { Remove-Item -LiteralPath '${key}' -Recurse -Force } }`,
  ].join('\n');
  const r = spawnSync(POWERSHELL, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    encoding: 'utf8', windowsHide: true, timeout: 60_000,
    env: { ...process.env, XENON_LIB: LIB, LOCALAPPDATA: local, XENON_LOCATION: location ?? '' },
  });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}${r.error || ''}`);
  return r.stdout.trim().split(/\r?\n/).filter(Boolean);
}

function withApp(fn) {
  const dir = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'xenon-app-'));
  const app = (folder) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'xenon-native.exe'), '');
    return folder;
  };
  try { return fn({ local: path.join(dir, 'Local'), chosen: path.join(dir, 'Applications', 'Xenon'), app }); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

test('PowerShell: the app in a chosen folder is the one found, even with an old copy in the default', { skip: !onWindows }, () => withApp(({ local, chosen, app }) => {
  app(path.join(local, 'Xenon'));
  app(chosen);
  assert.deepEqual(search('Get-NativeAppExe', { local, location: `"${chosen}"` }), [path.join(chosen, 'xenon-native.exe')]);
}));

test('PowerShell: without an entry the default folder is used', { skip: !onWindows }, () => withApp(({ local, app }) => {
  app(path.join(local, 'Xenon'));
  assert.deepEqual(search('Get-NativeAppExe', { local }), [path.join(local, 'Xenon', 'xenon-native.exe')]);
  assert.deepEqual(search('@(Get-NativeAppDirs) | ForEach-Object { $_ }', { local }), [path.join(local, 'Xenon')]);
}));

test('PowerShell: an entry naming the default folder lists it once, and a relative one is ignored', { skip: !onWindows }, () => withApp(({ local }) => {
  const same = `"${path.join(local, 'XENON')}\\"`;
  assert.equal(search('@(Get-NativeAppDirs).Count', { local, location: same })[0], '1');
  assert.deepEqual(search('@(Get-NativeAppDirs) | ForEach-Object { $_ }', { local, location: 'Xenon' }), [path.join(local, 'Xenon')]);
  assert.deepEqual(search('if (Get-NativeAppExe) { "found" } else { "none" }', { local, location: 'Xenon' }), ['none']);
}));

test('PowerShell: an uninstaller runs only where the app is beside it', { skip: !onWindows }, () => withApp(({ local, chosen, app }) => {
  mkdirSync(path.join(local, 'Xenon'), { recursive: true });
  writeFileSync(path.join(local, 'Xenon', 'uninstall.exe'), '');
  app(chosen);
  writeFileSync(path.join(chosen, 'uninstall.exe'), '');
  assert.deepEqual(search('Get-NativeAppUninstallers', { local, location: `"${chosen}"` }), [path.join(chosen, 'uninstall.exe')]);
}));
