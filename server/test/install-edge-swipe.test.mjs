// The installer turned off Windows' touch edge swipes for the whole PC, and
// restarted Explorer, on every native install, also on PCs with no touchscreen
// (a user: "Xenon changed many parts of the system by itself"). The policy exists
// only so a swipe on a touchscreen reaches Xenon: server/install/edge-swipe.ps1
// now writes it only where Windows reports a touchscreen, and restarts Explorer
// only when it just wrote it. The decisions run here in a real PowerShell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(SERVER, 'install', 'edge-swipe.ps1');
const SOURCE = readFileSync(LIB, 'utf8');
const INSTALL = readFileSync(path.join(SERVER, 'install.ps1'), 'utf8');
const onWindows = process.platform === 'win32';
const PS = onWindows ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '';

/** Dot-sources the library and runs `body`; returns its trimmed output. */
function ps(body) {
  const script = `$ErrorActionPreference = 'Stop'\n. $env:XENON_LIB\n${body}`;
  const r = spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    encoding: 'utf8', windowsHide: true, timeout: 60_000, env: { ...process.env, XENON_LIB: LIB },
  });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}${r.error || ''}`);
  return r.stdout.trim();
}

const action = (touch, current, elevated) => ps(`Get-EdgeSwipeAction $${touch} ${current} $${elevated}`);

test('install.ps1 loads the one copy of the edge-swipe step before a native install uses it', () => {
  const at = (s) => { const i = INSTALL.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at(". (Join-Path $PSScriptRoot 'install\\edge-swipe.ps1')") < at('  Disable-WindowsEdgeSwipe'));
  assert.doesNotMatch(INSTALL, /function Disable-WindowsEdgeSwipe/);
});

test('Explorer is restarted only after the policy was just written', () => {
  const body = SOURCE.slice(SOURCE.indexOf('function Disable-WindowsEdgeSwipe'));
  const write = body.indexOf("New-ItemProperty -Path $EdgeUiPolicyKey -Name 'AllowEdgeSwipe'");
  const restart = body.indexOf('Stop-Process -Name explorer');
  assert.ok(write > 0 && restart > write);
  for (const early of ["if ($action -eq 'no_touch')", "if ($action -eq 'already') { return }", "if ($action -eq 'needs_admin')"]) {
    const i = body.indexOf(early);
    assert.ok(i > 0 && i < write, early);
  }
});

test('a PC without a touchscreen keeps its edge swipes, elevated or not', { skip: !onWindows }, () => {
  assert.equal(action('false', '$null', 'true'), 'no_touch');
  assert.equal(action('false', '$null', 'false'), 'no_touch');
  // A policy already there is left as it is: no write, no Explorer restart.
  assert.equal(action('false', '0', 'true'), 'no_touch');
});

test('with a touchscreen the policy is written once, and never again', { skip: !onWindows }, () => {
  assert.equal(action('true', '$null', 'true'), 'apply');
  assert.equal(action('true', '1', 'true'), 'apply');
  assert.equal(action('true', '0', 'true'), 'already');
  assert.equal(action('true', '0', 'false'), 'already');
  assert.equal(action('true', '$null', 'false'), 'needs_admin');
});

test('only a touch digitizer or touch points count as a touchscreen', { skip: !onWindows }, () => {
  const metrics = (digitizer, touches) => ps(`Test-TouchScreenMetrics ${digitizer} ${touches}`);
  assert.equal(metrics(0, 0), 'False');
  assert.equal(metrics(0x04 | 0x80, 0), 'False'); // a pen alone
  assert.equal(metrics(0x01 | 0x80, 10), 'True'); // built in
  assert.equal(metrics(0x02 | 0x80, 10), 'True'); // plugged in, as the Xeneon Edge
  assert.equal(metrics(0, 10), 'True'); // no mask, the touch points tell
});

test('asking Windows for a touchscreen answers yes or no and never throws', { skip: !onWindows }, () => {
  assert.match(ps('Test-TouchScreenPresent'), /^(True|False)$/);
});
