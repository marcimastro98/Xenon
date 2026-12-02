// INSTALL.bat run from a second folder (a zip in Downloads, a copy of the code
// from GitHub) used to take the autostart over from the Xenon the person already
// had and start empty, so their settings, widgets and Bit looked gone (Discord,
// Dec 2026). server/install/other-install.ps1 finds that other Xenon first and
// offers to update it instead. Its decisions run here in a real PowerShell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(SERVER, 'install', 'other-install.ps1');
const INSTALL = readFileSync(path.join(SERVER, 'install.ps1'), 'utf8');
const onWindows = process.platform === 'win32';
const PS = onWindows ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '';

/** Dot-sources the library and runs `body`; returns its trimmed output. */
function ps(body, env = {}) {
  const script = `$ErrorActionPreference = 'Stop'\n. $env:XENON_LIB\n${body}`;
  const r = spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    encoding: 'utf8', windowsHide: true, timeout: 60_000, env: { ...process.env, XENON_LIB: LIB, ...env },
  });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}${r.error || ''}`);
  return r.stdout.trim();
}

// The real path: a Windows runner's temp folder is a short name (RUNNER~1) and macOS's
// sits under a link (/var), while the installers report a folder resolved.
function withDirs(fn) {
  const dir = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'xenon-other-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

function xenon(root, { data = false, git = false } = {}) {
  mkdirSync(path.join(root, 'server', 'data'), { recursive: true });
  writeFileSync(path.join(root, 'server', 'server.js'), '');
  if (data) writeFileSync(path.join(root, 'server', 'data', 'settings.json'), '{}');
  if (git) mkdirSync(path.join(root, '.git'));
  return root;
}

const find = (here, candidates) => ps('$r = Find-OtherXenonInstall -Root $env:HERE -Candidates ($env:CANDS -split "\\|"); if ($r) { $r } else { "none" }',
  { HERE: here, CANDS: candidates.join('|') });

test('a fresh folder finds the Xenon already in use elsewhere', { skip: !onWindows }, () => withDirs((d) => {
  const here = xenon(path.join(d, 'Downloads', 'Xenon'));
  const old = xenon(path.join(d, 'Programs', 'Xenon'), { data: true });
  assert.equal(find(here, ['', path.join(d, 'nowhere'), old + '\\']), old);
}));

test('a folder already in use is a repair: nothing is asked', { skip: !onWindows }, () => withDirs((d) => {
  const here = xenon(path.join(d, 'a'), { data: true });
  const old = xenon(path.join(d, 'b'), { data: true });
  assert.equal(find(here, [old]), 'none');
}));

test('the folder itself, an empty Xenon, a non-Xenon and a git checkout are never offered', { skip: !onWindows }, () => withDirs((d) => {
  const here = xenon(path.join(d, 'Here'));
  const empty = xenon(path.join(d, 'empty'));
  const notXenon = path.join(d, 'other');
  mkdirSync(path.join(notXenon, 'server', 'data'), { recursive: true });
  writeFileSync(path.join(notXenon, 'server', 'data', 'settings.json'), '{}');
  const checkout = xenon(path.join(d, 'checkout'), { data: true, git: true });
  assert.equal(find(here, [here.toUpperCase() + '\\', empty, notXenon, checkout]), 'none');
}));

test('the fallback copy never overwrites the data of the Xenon it copies into', { skip: !onWindows }, () => withDirs((d) => {
  const from = xenon(path.join(d, 'from'), { git: true });
  writeFileSync(path.join(from, 'server', 'data', 'settings.json'), '{"new":true}');
  mkdirSync(path.join(from, 'node_modules', 'ws'), { recursive: true });
  writeFileSync(path.join(from, 'node_modules', 'ws', 'index.js'), '');
  writeFileSync(path.join(from, 'server', 'app.js'), 'v2');
  const to = xenon(path.join(d, 'to'), { data: true });
  ps('Copy-XenonTree -From $env:FROM -To $env:TO', { FROM: from, TO: to });
  assert.equal(readFileSync(path.join(to, 'server', 'data', 'settings.json'), 'utf8'), '{}');
  assert.equal(readFileSync(path.join(to, 'server', 'app.js'), 'utf8'), 'v2');
  assert.ok(!existsSync(path.join(to, 'node_modules')) && !existsSync(path.join(to, '.git')));
}));

test('without a console to ask in it carries on here and says so', { skip: !onWindows }, () => {
  const out = ps('Read-OtherInstallChoice -Other "C:\\Xenon" -CanAsk $false');
  assert.match(out, /You already have Xenon[\s\S]*Carrying on here[\s\S]*separate$/);
});

// ── macOS and Linux: install.sh sources other-install.sh ────────────────────

const SH_LIB = path.join(SERVER, 'install', 'other-install.sh');
const INSTALL_SH = readFileSync(path.join(SERVER, 'install.sh'), 'utf8');
function findBash() {
  if (!onWindows) return 'bash';
  try {
    const gitExec = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
    const bash = path.resolve(gitExec, '..', '..', '..', 'bin', 'bash.exe');
    return existsSync(bash) ? bash : null;
  } catch { return null; }
}
const BASH = findBash();
const needsBash = { skip: BASH ? false : 'no bash on this machine' };
const posix = (p) => (onWindows ? p.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`).replace(/\\/g, '/') : p);

/** Sources the library (with install.sh's step/warn/fail) and runs `body` in bash. */
function sh(body, env = {}, input = '') {
  const prelude = 'set -uo pipefail\nstep() { printf "==> %s\\n" "$1"; }\nwarn() { printf "  ! %s\\n" "$1"; }\n'
    + 'fail() { printf "FAIL %s\\n" "$1"; exit 9; }\n. "$LIB"\n';
  const r = spawnSync(BASH, ['--noprofile', '--norc', '-c', prelude + body], {
    encoding: 'utf8', timeout: 60_000, input, env: { ...process.env, LIB: posix(SH_LIB), ...env },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}`.trim() };
}

const shFind = (here, candidates) => sh('printf "%s" "$CANDS" | tr "|" "\\n" | find_other_xenon_install "$HERE" || echo none',
  { HERE: posix(here), CANDS: candidates.map(posix).join('|') }).out;

test('sh: a fresh folder finds the Xenon in use elsewhere; a folder in use, a checkout and itself never', needsBash, () => withDirs((d) => {
  const here = xenon(path.join(d, 'Downloads', 'Xenon'));
  const old = xenon(path.join(d, 'Support', 'Xenon'), { data: true });
  assert.equal(shFind(here, [path.join(d, 'nowhere'), old]), posix(realpathSync(old)), 'the real path: /var is /private/var on macOS');
  const checkout = xenon(path.join(d, 'checkout'), { data: true, git: true });
  assert.equal(shFind(here, [here, xenon(path.join(d, 'empty')), checkout]), 'none');
  const used = xenon(path.join(d, 'used'), { data: true });
  assert.equal(shFind(used, [old]), 'none');
}));

test('sh: the update copies into the other Xenon, keeps its data and installs from there', needsBash, () => withDirs((d) => {
  const from = xenon(path.join(d, 'from'), { git: true });
  writeFileSync(path.join(from, 'server', 'data', 'stray.json'), '{"new":true}');
  mkdirSync(path.join(from, 'node_modules', 'ws'), { recursive: true });
  writeFileSync(path.join(from, 'node_modules', 'ws', 'index.js'), '');
  writeFileSync(path.join(from, 'server', 'app.js'), 'v2');
  writeFileSync(path.join(from, 'server', 'install.sh'), 'echo "child ran in $(cd "$(dirname "$0")/.." && pwd -P)"\n');
  const to = xenon(path.join(d, 'to'), { data: true });
  writeFileSync(path.join(to, 'server', 'data', 'stray.json'), '{"mine":true}');
  // No terminal: it says so and carries on here.
  const quiet = sh('xenon_install_candidates() { printf "%s\\n" "$TO"; }\nROOT_DIR="$FROM"\ncheck_other_install; echo carried-on',
    { FROM: posix(from), TO: posix(to) });
  assert.match(quiet.out, /You already have Xenon[\s\S]*Carrying on here[\s\S]*carried-on$/);
  assert.ok(!existsSync(path.join(to, 'server', 'app.js')), 'nothing copied when carrying on here');
  // The update itself, as the person's Enter picks it (the prompt is forced past the tty check).
  const r = sh('xenon_install_candidates() { printf "%s\\n" "$TO"; }\nask_about_other_install() { return 0; }\nROOT_DIR="$FROM"\ncheck_other_install; echo RETURNED',
    { FROM: posix(from), TO: posix(to) });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /child ran in /);
  assert.doesNotMatch(r.out, /RETURNED/);
  assert.equal(readFileSync(path.join(to, 'server', 'data', 'settings.json'), 'utf8'), '{}');
  assert.equal(readFileSync(path.join(to, 'server', 'data', 'stray.json'), 'utf8'), '{"mine":true}');
  assert.equal(readFileSync(path.join(to, 'server', 'app.js'), 'utf8'), 'v2');
  assert.ok(!existsSync(path.join(to, 'node_modules')) && !existsSync(path.join(to, '.git')));
}));

test('install.sh sources it before Node is set up, and the temp-folder move uses the same copy', () => {
  const at = (s) => { const i = INSTALL_SH.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('. "$SERVER_DIR/install/other-install.sh"') < at('VOLATILE_REASON="$(volatile_root_reason'));
  assert.ok(at('  continue_install_in "$PERM_ROOT"') < at('\ncheck_other_install\n'));
  assert.ok(at('\ncheck_other_install\n') < at('# ── 1) Node.js'));
  assert.doesNotMatch(INSTALL_SH, /cp -R "\$ROOT_DIR"/, 'the old copy overwrote server/data');
});

test('install.ps1 asks before any component is installed, and the move skips .git', () => {
  const at = (s) => { const i = INSTALL.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at(". (Join-Path $PSScriptRoot 'install\\other-install.ps1')") < at('if ($volatileReason) { Invoke-RelocateFromVolatileRoot'));
  assert.ok(at('\nInvoke-OtherInstallCheck') < at('\n$installMode = Read-InstallMode'));
  assert.match(INSTALL, /'\/XD', \(Join-Path \$root 'node_modules'\), \(Join-Path \$root '\.git'\)/);
  assert.match(INSTALL, /if \(-not \$copied\) \{ Copy-XenonTree -From \$root -To \$dest \}/);
});
