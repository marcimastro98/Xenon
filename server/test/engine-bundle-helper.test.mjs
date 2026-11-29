// The setup carries the signed Xenon Helper (tools/engine-bundle/carry-helper.mjs), so a new
// install has it before its first start. Until 5.3 it came as a download some seconds after the
// engine started, and in that window Alt+Shift+X, the sound meters and the disk tile all said
// the helper was missing during the first run. The shell side (only a missing helper is
// placed, and a failure there never stops the install) is tested in Rust
// (engine_install/tests/helper.rs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { carryHelper, parseCarryArgs } from '../../tools/engine-bundle/carry-helper.mjs';
import { parseArgs } from '../../tools/engine-bundle/cli.mjs';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-carry-'));
  const engine = join(dir, 'engine');
  mkdirSync(join(engine, 'app', 'server'), { recursive: true });
  const info = JSON.stringify({ version: '5.3.0', files: ['server/server.js'] });
  writeFileSync(join(engine, 'bundle.json'), info);
  const exe = join(dir, 'xenon-helper.exe');
  writeFileSync(exe, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4096, 1)]));
  return { dir, engine, exe, info, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('the helper lands where the engine runs it, outside the update manifest', (t) => {
  const s = scratch();
  t.after(s.done);
  const dest = carryHelper({ exe: s.exe, engineDir: s.engine, platform: 'win32' });
  assert.equal(dest, join(s.engine, 'app', 'server', 'helper', 'xenon-helper.exe'));
  assert.deepEqual(readFileSync(dest), readFileSync(s.exe));
  assert.equal(readFileSync(join(s.engine, 'bundle.json'), 'utf8'), s.info, 'the self-update never lists or removes it');
  // server/engine/paths.js runs it from server/helper/xenon-helper.exe on Windows.
  assert.match(read('server/engine/paths.js'), /path\.join\(SERVER_DIR, 'helper',\s*process\.platform === 'win32' \? 'xenon-helper\.exe'/);
});

test('a broken release step fails the build instead of shipping a setup without its helper', (t) => {
  const s = scratch();
  t.after(s.done);
  assert.throws(() => carryHelper({ exe: join(s.dir, 'missing.exe'), engineDir: s.engine, platform: 'win32' }), /no helper at/);
  assert.throws(() => carryHelper({ exe: s.exe, engineDir: join(s.dir, 'nowhere'), platform: 'win32' }), /no engine built/);
  const text = join(s.dir, 'notes.txt');
  writeFileSync(text, 'x'.repeat(4096));
  assert.throws(() => carryHelper({ exe: text, engineDir: s.engine, platform: 'win32' }), /not a helper program/);
  const tiny = join(s.dir, 'tiny.exe');
  writeFileSync(tiny, 'MZ');
  assert.throws(() => carryHelper({ exe: tiny, engineDir: s.engine, platform: 'win32' }), /not a helper program/);
  assert.throws(() => carryHelper({ exe: s.exe, engineDir: s.engine, platform: 'darwin' }), /not a helper program/, 'a Windows exe is no Mac helper');
  assert.throws(() => carryHelper({ exe: s.exe, engineDir: s.engine, platform: 'linux' }), /no helper to carry/);
});

// The Mac helper is a universal Mach-O (a fat header); a local build may be one 64-bit slice.
test('a Mac helper lands runnable where the engine spawns it', (t) => {
  const s = scratch();
  t.after(s.done);
  for (const magic of ['cafebabe', 'cffaedfe']) {
    const exe = join(s.dir, `xenon-helper-${magic}`);
    writeFileSync(exe, Buffer.concat([Buffer.from(magic, 'hex'), Buffer.alloc(4096, 1)]), { mode: 0o644 });
    const dest = carryHelper({ exe, engineDir: s.engine, platform: 'darwin' });
    assert.equal(dest, join(s.engine, 'app', 'server', 'helper', 'xenon-helper'));
    assert.deepEqual(readFileSync(dest), readFileSync(exe));
    if (process.platform !== 'win32') assert.equal(statSync(dest).mode & 0o777, 0o755);
  }
  assert.match(read('server/engine/paths.js'), /: 'xenon-helper'\);/);
});

test('the helper is named on the command line, by either tool', () => {
  assert.equal(parseCarryArgs(['h.exe']).exe, resolve('h.exe'));
  assert.equal(parseCarryArgs(['h.exe', '--engine', 'e']).engineDir, resolve('e'));
  assert.throws(() => parseCarryArgs([]), /which helper/);
  assert.throws(() => parseCarryArgs(['h.exe', '--out', 'x']), /unknown option/);
  assert.equal(parseArgs(['--helper', 'h.exe'], 'win32', 'x64').helper, resolve('h.exe'));
  assert.equal(parseArgs([], 'win32', 'x64').helper, '', 'a local build carries none unless asked');
});

const job = (name) => read('.github/workflows/release.yml').split(/\n  (?=[a-z-]+:\n)/).find((j) => j.startsWith(`${name}:\n`)) || '';

test('the release carries the helper it just signed, before the installer is built', () => {
  const native = job('native');
  const at = (name) => native.indexOf(`- name: ${name}`);
  const carry = at('Put the signed helper in the engine');
  assert.ok(carry > 0, 'the native job carries the helper');
  assert.ok(at('Build the engine the installer carries') < carry, 'into an engine already built');
  assert.ok(at('Sign the helper and the capture engine') < carry, 'only once it is signed');
  assert.ok(carry < at("Sign the engine's native files") && carry < at('Build the native app (signed updater artifacts)'), 'before the setup is made');
  const step = native.slice(carry, native.indexOf('\n\n', carry));
  assert.match(step, /if: env\.XENON_SIGN_THUMBPRINT != ''/, 'an unsigned build carries no helper');
  assert.match(step, /tools\/engine-bundle\/carry-helper\.mjs win-tools\/helper\/xenon-helper\.exe/);
});

test('the Mac release builds and signs its helper first, then carries it into the app', () => {
  const mac = job('native-macos');
  const at = (name) => mac.indexOf(`- name: ${name}`);
  const build = at('Build the macOS helper');
  const carry = at('Put the signed helper in the engine');
  assert.ok(build > 0 && carry > 0, 'the macOS job builds and carries the helper');
  assert.ok(at('Import the macOS signing certificate into a trusted keychain') < build, 'with the identity already in reach');
  assert.ok(build < at('Build the engine the app carries') && at('Build the engine the app carries') < carry, 'into an engine already built');
  assert.ok(carry < at("Sign the engine's native files") && carry < at('Build the native app (signed updater artifacts)'), 'before the app is sealed');
  const built = mac.slice(build, mac.indexOf('\n\n', build));
  assert.match(built, /codesign --force --options runtime --timestamp --sign "\$APPLE_SIGNING_IDENTITY" "\$BIN"/, 'hardened, as notarization asks');
  assert.ok(built.indexOf('codesign --force') < built.indexOf('tar -czf stage/xenon-helper-macos.tar.gz'), 'the download is the same signed file');
  const step = mac.slice(carry, mac.indexOf('\n\n', carry));
  assert.match(step, /if: env\.APPLE_SIGNING_IDENTITY != ''/, 'an unsigned build carries no helper');
  assert.match(step, /tools\/engine-bundle\/carry-helper\.mjs "\$RUNNER_TEMP\/helper-mac\/xenon-helper"/);
  const selftest = mac.slice(at('Install the carried engine into a temporary folder and start it'));
  assert.match(selftest.slice(0, selftest.indexOf('\n\n')), /the carried helper was not placed/, 'the install test checks it landed');
});
