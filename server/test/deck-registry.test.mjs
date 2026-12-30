import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const reg = require('../actions/registry.js');
const { appLink } = require('../actions/registry-app-link.js');

test('isHttpUrl / isAllowedAppPath', () => {
  assert.equal(reg.isHttpUrl('https://x.com'), true);
  assert.equal(reg.isHttpUrl('ftp://x'), false);
  assert.equal(reg.isHttpUrl('javascript:alert(1)'), false);
  // Platform passed explicitly, like the other two gates: each rule must be
  // assertable wherever the suite runs. Windows: .exe/.lnk, exactly as ever.
  assert.equal(reg.isAllowedAppPath('C:/a/b.exe', 'win32'), true);
  assert.equal(reg.isAllowedAppPath('C:/a/b.LNK', 'win32'), true);
  assert.equal(reg.isAllowedAppPath('C:/a/b.bat', 'win32'), false);
  // macOS adds .app bundles and nothing else.
  assert.equal(reg.isAllowedAppPath('/Applications/Safari.app', 'darwin'), true);
  assert.equal(reg.isAllowedAppPath('/usr/bin/firefox', 'darwin'), false);
  // Linux has no extension convention: a .desktop entry, an AppImage, or a
  // plain extensionless executable is an app; a dotted document name is not —
  // openApp must never become a second openFile. Before the platform branch
  // existed Linux fell back to the Windows list and every key failed.
  assert.equal(reg.isAllowedAppPath('/usr/share/applications/firefox.desktop', 'linux'), true);
  assert.equal(reg.isAllowedAppPath('/home/me/Apps/Krita.AppImage', 'linux'), true);
  assert.equal(reg.isAllowedAppPath('/usr/bin/firefox', 'linux'), true);
  assert.equal(reg.isAllowedAppPath('/home/me/notes.txt', 'linux'), false);
  assert.equal(reg.isAllowedAppPath('/home/me/run.sh', 'linux'), false);
  assert.equal(reg.isAllowedAppPath('', 'linux'), false);
});

test('run rejects unknown actions', async () => {
  const r = reg.createRegistry({});
  assert.deepEqual(await r.run({ type: 'bogus' }), { ok: false, error: 'unknown_action' });
  assert.deepEqual(await r.run(null), { ok: false, error: 'unknown_action' });
});

test('run openApp enforces extension + existence', async () => {
  const calls = [];
  const deps = { platform: 'win32', fileExists: () => true, openExternal: (p) => { calls.push(p); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openApp', path: 'C:/x/y.txt' }), { ok: false, error: 'bad_app_path' });
  const okDeps = { platform: 'win32', fileExists: () => false, openExternal: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(okDeps).run({ type: 'openApp', path: 'C:/x/y.exe' }), { ok: false, error: 'not_found' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openApp', path: 'C:/x/y.exe' }), { ok: true });
  assert.deepEqual(calls, ['C:/x/y.exe']);
});

test('parseLaunchArgs builds an argv array, never a shell line', () => {
  assert.deepEqual(reg.parseLaunchArgs(''), []);
  assert.deepEqual(reg.parseLaunchArgs('  --restore-last-session  '), ['--restore-last-session']);
  // Quotes group; a backslash stays literal so Windows paths survive.
  assert.deepEqual(reg.parseLaunchArgs('--profile-directory="Profile 1" "C:\\My Files\\a.txt"'),
    ['--profile-directory=Profile 1', 'C:\\My Files\\a.txt']);
  assert.deepEqual(reg.parseLaunchArgs('a "" b'), ['a', '', 'b']);
  // Shell metacharacters are just text inside a token: nothing interprets them.
  assert.deepEqual(reg.parseLaunchArgs('--x=1&calc|y'), ['--x=1&calc|y']);
  assert.equal(reg.parseLaunchArgs('--bad "unclosed'), null);
  assert.equal(reg.parseLaunchArgs('a\nb'), null);
  assert.equal(reg.parseLaunchArgs(Array(40).fill('x').join(' ')), null);
});

test('run openApp hands launch arguments over as an array, and refuses where they cannot apply', async () => {
  const seen = [];
  const deps = { platform: 'win32', fileExists: () => true, openExternal: (p, a) => { seen.push([p, a]); return Promise.resolve(); } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'openApp', path: 'C:/x/msedge.exe', args: '--restore-last-session' }), { ok: true });
  assert.deepEqual(seen, [['C:/x/msedge.exe', ['--restore-last-session']]]);
  // No args typed: the original shape, an empty list.
  await r.run({ type: 'openApp', path: 'C:/x/y.exe' });
  assert.deepEqual(seen[1], ['C:/x/y.exe', []]);
  // A .lnk carries its own arguments; dropping the typed ones silently would lie.
  assert.deepEqual(await r.run({ type: 'openApp', path: 'C:/x/y.lnk', args: '--a' }), { ok: false, error: 'args_not_supported' });
  assert.deepEqual(await r.run({ type: 'openApp', path: 'C:/x/y.exe', args: '--a "b' }), { ok: false, error: 'bad_args' });
  // Linux: a plain executable gets them, a .desktop entry (gio launch) cannot.
  const launched = [];
  const lin = reg.createRegistry({ platform: 'linux', fileExists: () => true, launchApp: (p, a) => { launched.push([p, a]); return Promise.resolve({ ok: true }); } });
  assert.deepEqual(await lin.run({ type: 'openApp', path: '/usr/bin/firefox', args: '--private-window' }), { ok: true });
  assert.deepEqual(launched, [['/usr/bin/firefox', ['--private-window']]]);
  assert.deepEqual(await lin.run({ type: 'openApp', path: '/usr/share/applications/firefox.desktop', args: '--a' }),
    { ok: false, error: 'args_not_supported' });
});

test('run openApp on Linux routes through launchApp, never xdg-open', async () => {
  const launched = [];
  const opened = [];
  const deps = {
    platform: 'linux',
    fileExists: () => true,
    openExternal: (p) => { opened.push(p); return Promise.resolve(); },
    launchApp: (p) => { launched.push(p); return Promise.resolve({ ok: true }); },
  };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'openApp', path: '/usr/share/applications/firefox.desktop' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'openApp', path: '/usr/bin/firefox' }), { ok: true });
  // xdg-open OPENS a document; it never launches a program — the generic
  // opener must not have been touched by either launch.
  assert.deepEqual(opened, []);
  assert.deepEqual(launched, ['/usr/share/applications/firefox.desktop', '/usr/bin/firefox']);
  // No launcher dep wired (a non-linux host asked to validate a linux action,
  // or a stripped test double) → a clean refusal, not a silent xdg-open.
  const noLauncher = { platform: 'linux', fileExists: () => true, openExternal: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(noLauncher).run({ type: 'openApp', path: '/usr/bin/firefox' }),
    { ok: false, error: 'unavailable' });
  // A launcher failure surfaces as its error, so the key flashes red honestly.
  const failing = {
    platform: 'linux', fileExists: () => true,
    launchApp: () => Promise.resolve({ ok: false, error: 'launch_failed' }),
  };
  assert.deepEqual(await reg.createRegistry(failing).run({ type: 'openApp', path: '/usr/bin/firefox' }),
    { ok: false, error: 'launch_failed' });
});

test('run openApp resolves a folder target to an executable via resolveAppDir', async () => {
  const calls = [];
  // A folder path (no .exe/.lnk) is resolved to the exe inside it.
  const deps = {
    platform: 'win32',
    fileExists: () => true,
    openExternal: (p) => { calls.push(p); return Promise.resolve(); },
    resolveAppDir: (p) => (p === 'C:/Users/me/AppData/Local/Discord' ? 'C:/Users/me/AppData/Local/Discord/app-1.0.0/Discord.exe' : ''),
  };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openApp', path: 'C:/Users/me/AppData/Local/Discord' }), { ok: true });
  assert.deepEqual(calls, ['C:/Users/me/AppData/Local/Discord/app-1.0.0/Discord.exe']);
  // A folder the resolver can't map → still bad_app_path (no silent success).
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openApp', path: 'C:/some/empty/dir' }), { ok: false, error: 'bad_app_path' });
  // Without a resolver dep, a non-exe path is rejected as before.
  const noResolver = { platform: 'win32', fileExists: () => true, openExternal: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(noResolver).run({ type: 'openApp', path: 'C:/x/folder' }), { ok: false, error: 'bad_app_path' });
});

test('run openFile blocks executables/scripts, requires existence, opens documents', async () => {
  const calls = [];
  const existsDeps = { fileExists: () => true, openExternal: (p) => { calls.push(p); return Promise.resolve(); } };
  // Executable/script extensions are rejected before existence is even checked.
  for (const bad of ['C:/x/run.bat', 'C:/x/run.ps1', 'C:/x/run.vbs', 'C:/x/run.cmd', 'C:/x/run.exe',
    'C:/x/app.appref-ms', 'C:/x/launch.jnlp', 'C:/x/go.url', 'C:/x/x.scf', 'C:/x/q.search-ms']) {
    assert.deepEqual(await reg.createRegistry(existsDeps).run({ type: 'openFile', path: bad }), { ok: false, error: 'blocked_ext' });
  }
  // A safe path that does not exist → not_found.
  const missingDeps = { fileExists: () => false, openExternal: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(missingDeps).run({ type: 'openFile', path: 'C:/x/notes.txt' }), { ok: false, error: 'not_found' });
  // A safe, existing document (or a folder, which has no extension) opens.
  assert.deepEqual(await reg.createRegistry(existsDeps).run({ type: 'openFile', path: 'C:/x/notes.txt' }), { ok: true });
  assert.deepEqual(await reg.createRegistry(existsDeps).run({ type: 'openFile', path: 'C:/Users/me/Documents' }), { ok: true });
  assert.deepEqual(calls, ['C:/x/notes.txt', 'C:/Users/me/Documents']);
});

test('run runScript accepts .bat/.cmd/.ps1, rejects other extensions + missing files', async () => {
  const calls = [];
  // The platform is pinned, like the isRunnableScriptPath test below: .bat and
  // .ps1 are Windows script types and this asserts the WINDOWS gate, which has
  // to hold identically when the suite runs on a Mac.
  const okDeps = { platform: 'win32', fileExists: () => true, runScript: (p, hidden) => { calls.push([p, !!hidden]); return Promise.resolve(); } };
  // A real, existing script runs through the dedicated runScript dep (window
  // defaults to visible → hidden=false).
  for (const good of ['C:/Scripts/test.bat', 'C:/Scripts/test.cmd', 'C:/Scripts/deploy.ps1', 'C:/Scripts/tool.py']) {
    assert.deepEqual(await reg.createRegistry(okDeps).run({ type: 'runScript', path: good }), { ok: true });
  }
  assert.deepEqual(calls, [['C:/Scripts/test.bat', false], ['C:/Scripts/test.cmd', false], ['C:/Scripts/deploy.ps1', false], ['C:/Scripts/tool.py', false]]);
  // window: 'hidden' is passed through to the dep.
  const hidCalls = [];
  await reg.createRegistry({ platform: 'win32', fileExists: () => true, runScript: (_p, h) => { hidCalls.push(!!h); return Promise.resolve(); } })
    .run({ type: 'runScript', path: 'C:/x/s.bat', window: 'hidden' });
  assert.deepEqual(hidCalls, [true]);
  // Non-script extensions are rejected before existence is checked (.exe is an
  // app → openApp, not runScript).
  for (const bad of ['C:/x/notes.txt', 'C:/x/app.exe', 'C:/x/lib.psm1', 'C:/x/doc.docx']) {
    assert.deepEqual(await reg.createRegistry(okDeps).run({ type: 'runScript', path: bad }), { ok: false, error: 'bad_script_ext' });
  }
  // A script that doesn't exist → not_found.
  const missingDeps = { platform: 'win32', fileExists: () => false, runScript: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(missingDeps).run({ type: 'runScript', path: 'C:/x/gone.bat' }), { ok: false, error: 'not_found' });
  // Empty path → empty_path.
  assert.deepEqual(await reg.createRegistry(okDeps).run({ type: 'runScript', path: '   ' }), { ok: false, error: 'empty_path' });
  // No runScript dep wired → unavailable (never a silent success).
  assert.deepEqual(await reg.createRegistry({ platform: 'win32', fileExists: () => true }).run({ type: 'runScript', path: 'C:/x/y.bat' }), { ok: false, error: 'unavailable' });
});

test('run runScript off Windows: the POSIX vocabulary runs, the Windows one is refused', async () => {
  // The gate is a statement about a HANDLER, so the RUN path has to be proven
  // on both, not only the pure predicate. A .bat reaching a Mac would be
  // spawned and fail with "no interpreter"; refusing it at the boundary is the
  // whole point of having one.
  for (const platform of ['darwin', 'linux']) {
    const calls = [];
    const deps = { platform, fileExists: () => true, runScript: (p) => { calls.push(p); return Promise.resolve(); } };
    for (const good of ['/home/me/deploy.sh', '/home/me/tool.py', '/home/me/task.js']) {
      assert.deepEqual(await reg.createRegistry(deps).run({ type: 'runScript', path: good }), { ok: true }, `${platform} ${good}`);
    }
    for (const bad of ['/home/me/test.bat', '/home/me/test.cmd', '/home/me/deploy.ps1']) {
      assert.deepEqual(await reg.createRegistry(deps).run({ type: 'runScript', path: bad }),
        { ok: false, error: 'bad_script_ext' }, `${platform} ${bad}`);
    }
    assert.deepEqual(calls, ['/home/me/deploy.sh', '/home/me/tool.py', '/home/me/task.js']);
  }
  // AppleScript is macOS-only: accepting it on Linux would validate a key that
  // then fails at run time for want of osascript.
  const macDeps = { platform: 'darwin', fileExists: () => true, runScript: () => Promise.resolve() };
  const linuxDeps = { platform: 'linux', fileExists: () => true, runScript: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(macDeps).run({ type: 'runScript', path: '/x/a.scpt' }), { ok: true });
  assert.deepEqual(await reg.createRegistry(linuxDeps).run({ type: 'runScript', path: '/x/a.scpt' }), { ok: false, error: 'bad_script_ext' });
});

test('run openFile off Windows: the POSIX blocklist applies to the run path too', async () => {
  // `open` runs a .command in Terminal and launches an .app — one tap of code
  // execution through the endpoint that is supposed to open documents only.
  const deps = { platform: 'darwin', fileExists: () => true, openExternal: () => Promise.resolve() };
  for (const bad of ['/Users/me/evil.command', '/Applications/Thing.app', '/Users/me/x.py', '/Users/me/x.sh']) {
    assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openFile', path: bad }), { ok: false, error: 'blocked_ext' }, bad);
  }
  // A document still opens. On Windows .sh is a document; .py is not any more:
  // with Python installed, opening one runs it, so it belongs to a "Run script"
  // key (isRunnableScriptPath accepts it), not to "Open file".
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openFile', path: '/Users/me/notes.txt' }), { ok: true });
  const winDeps = { platform: 'win32', fileExists: () => true, openExternal: () => Promise.resolve() };
  assert.deepEqual(await reg.createRegistry(winDeps).run({ type: 'openFile', path: 'C:/x/notes.sh' }), { ok: true });
  assert.deepEqual(await reg.createRegistry(winDeps).run({ type: 'openFile', path: 'C:/x/script.py' }), { ok: false, error: 'blocked_ext' });
  assert.equal(reg.isRunnableScriptPath('C:/x/script.py', 'win32'), true, 'and Run script still takes it');
});

test('isRunnableScriptPath', () => {
  // The platform is passed explicitly so the expectations hold wherever the
  // suite runs, not only on the machine the feature shipped from.
  for (const ext of ['bat', 'CMD', 'ps1', 'py', 'js', 'rb', 'jar', 'vbs', 'sh']) {
    assert.equal(reg.isRunnableScriptPath(`C:/a/b.${ext}`, 'win32'), true, ext);
  }
  for (const ext of ['psm1', 'exe', 'txt']) {
    assert.equal(reg.isRunnableScriptPath(`C:/a/b.${ext}`, 'win32'), false, ext);
  }
});

test('isRunnableScriptPath: the POSIX list is its own, in both directions', () => {
  // Real script types off Windows that the Windows list has no reason to carry.
  for (const ext of ['command', 'zsh', 'scpt', 'applescript']) {
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'darwin'), true, ext);
    assert.equal(reg.isRunnableScriptPath(`C:/a/b.${ext}`, 'win32'), false, ext);
  }
  // AppleScript is macOS-only. POSIX_SCRIPT_RUNNERS registers osascript only on
  // darwin, so accepting .scpt/.applescript on Linux would validate here and
  // then fail with "no interpreter" — the gate must refuse them there instead.
  for (const ext of ['scpt', 'applescript']) {
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'linux'), false, ext);
  }
  // ...while the shell types the Linux runner table DOES carry stay runnable.
  for (const ext of ['command', 'zsh']) {
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'linux'), true, ext);
  }
  // Windows-only types are refused HERE rather than reaching a runner table
  // that has no entry for them — a key that validates and then fails is worse
  // than one that never validates.
  for (const ext of ['bat', 'cmd', 'ps1', 'vbs', 'vbe', 'wsf']) {
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'darwin'), false, ext);
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'linux'), false, ext);
  }
  // The shared middle stays runnable everywhere.
  for (const ext of ['sh', 'bash', 'py', 'js', 'rb', 'jar']) {
    assert.equal(reg.isRunnableScriptPath(`/u/s.${ext}`, 'linux'), true, ext);
  }
});

test('isBlockedOpenPath: openFile blocks one-tap execution on every platform', () => {
  // The Windows vocabulary, unchanged — and it applies as the BASE list on
  // every platform (the POSIX list only ever adds). `.jar` matters off
  // Windows too: a desktop with a Java file association executes it on open.
  for (const ext of ['exe', 'lnk', 'bat', 'ps1', 'js', 'hta', 'desktop', 'jar']) {
    assert.equal(reg.isBlockedOpenPath(`C:/x/f.${ext}`, 'win32'), true, ext);
    assert.equal(reg.isBlockedOpenPath(`/x/f.${ext}`, 'darwin'), true, ext);
    assert.equal(reg.isBlockedOpenPath(`/x/f.${ext}`, 'linux'), true, ext);
  }
  // What `open` would execute, launch or install on one tap. None of it means
  // anything to the Windows handler, which is why it needed its own list.
  for (const ext of ['command', 'app', 'workflow', 'terminal', 'scpt', 'pkg', 'webloc', 'sh', 'py', 'appimage']) {
    assert.equal(reg.isBlockedOpenPath(`/x/f.${ext}`, 'darwin'), true, ext);
    assert.equal(reg.isBlockedOpenPath(`/x/f.${ext}`, 'linux'), true, ext);
  }
  // …and the POSIX list does not tighten the Windows one, where those names are
  // documents. (.py is blocked on Windows by its own list: opening it runs it
  // when Python is installed; a "Run script" key is the way to run one.)
  for (const ext of ['command', 'app', 'sh', 'pkg']) {
    assert.equal(reg.isBlockedOpenPath(`C:/x/f.${ext}`, 'win32'), false, ext);
  }
  // Ordinary documents and folders stay openable everywhere.
  for (const plat of ['win32', 'darwin', 'linux']) {
    assert.equal(reg.isBlockedOpenPath('/x/notes.txt', plat), false, plat);
    assert.equal(reg.isBlockedOpenPath('/x/report.pdf', plat), false, plat);
    assert.equal(reg.isBlockedOpenPath('/x/some folder', plat), false, plat);
  }
});

test('isBlockedOpenPath: Windows types that run on open (macro Office, .wsb, .msu, Monad shells)', () => {
  for (const ext of ['wsb', 'msu', 'docm', 'dotm', 'xlsm', 'xltm', 'xlsb', 'xlam', 'pptm', 'potm', 'ppsm', 'sldm',
    'pyzw', 'msh', 'msh1', 'msh2', 'msh1xml', 'msh2xml', 'ps2xml', 'psc2', 'shs', 'adp']) {
    assert.equal(reg.isBlockedOpenPath(`C:/x/f.${ext}`, 'win32'), true, ext);
    assert.equal(reg.isBlockedOpenPath(`/x/f.${ext}`, 'linux'), true, ext);
  }
  // Plain Office documents and MATLAB data stay openable.
  for (const ext of ['docx', 'xlsx', 'pptx', 'ppsx', 'mat']) {
    assert.equal(reg.isBlockedOpenPath(`C:/x/f.${ext}`, 'win32'), false, ext);
  }
  // Windows strips trailing dots/spaces and resolves ::$DATA to the file itself.
  for (const v of ['C:/x/run.bat.', 'C:/x/run.bat. . ', 'C:/x/run.bat::$DATA', 'C:\\x\\run.ps1\\']) {
    assert.equal(reg.isBlockedOpenPath(v, 'win32'), true, v);
  }
});

test('isBlockedOpenPath POSIX: trailing slashes, .tool, executables and bundle-shaped folders', () => {
  for (const plat of ['darwin', 'linux']) {
    for (const v of ['/x/Evil.app/', '/x/Evil.app//', '/x/Thing.workflow/', '/x/run.tool', '/x/old.term']) {
      assert.equal(reg.isBlockedOpenPath(v, plat, () => null), true, `${plat} ${v}`);
    }
  }
  const fake = (table) => (p) => table[p] || null;
  const file = (mode) => ({ isFile: () => true, isDirectory: () => false, mode });
  const dir = { isFile: () => false, isDirectory: () => true, mode: 0o40755 };
  const fsView = fake({
    '/x/notes': file(0o100755),          // no extension, but executable: `open` runs it in Terminal
    '/x/readme': file(0o100644),
    '/x/report.pdf': file(0o100777),     // a document name opens in its viewer even when executable (FAT/exFAT sticks)
    '/x/payload.xyz': file(0o100755),    // an unknown extension is a Unix executable to `open`
    '/x/Sneaky': dir,
    '/x/Sneaky/Contents/Info.plist': file(0o100644),
    '/x/Photos': dir,
  });
  for (const plat of ['darwin', 'linux']) {
    assert.equal(reg.isBlockedOpenPath('/x/notes', plat, fsView), true, plat);
    assert.equal(reg.isBlockedOpenPath('/x/report.pdf', plat, fsView), false, plat);
    assert.equal(reg.isBlockedOpenPath('/x/payload.xyz', plat, fsView), true, plat);
    assert.equal(reg.isBlockedOpenPath('/x/readme', plat, fsView), false, plat);
    assert.equal(reg.isBlockedOpenPath('/x/Photos/', plat, fsView), false, plat);
  }
  // A folder shaped like an app bundle is launched by LaunchServices on macOS.
  assert.equal(reg.isBlockedOpenPath('/x/Sneaky', 'darwin', fsView), true);
  assert.equal(reg.isBlockedOpenPath('/x/Sneaky/', 'darwin', fsView), true);
  assert.equal(reg.isBlockedOpenPath('/x/Sneaky', 'linux', fsView), false);
  // Windows never consults the filesystem for this gate.
  assert.equal(reg.isBlockedOpenPath('C:/x/notes', 'win32', () => file(0o100755)), false);
});

test('run openFile POSIX uses the injected statPath for the executable check', async () => {
  const opened = [];
  const deps = {
    platform: 'darwin', fileExists: () => true,
    statPath: (p) => (p === '/Users/me/payload' ? { isFile: () => true, isDirectory: () => false, mode: 0o100755 } : null),
    openExternal: (p) => { opened.push(p); return Promise.resolve(); },
  };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openFile', path: '/Users/me/payload' }), { ok: false, error: 'blocked_ext' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openFile', path: '/Users/me/Evil.app/' }), { ok: false, error: 'blocked_ext' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openFile', path: '/Users/me/notes.txt' }), { ok: true });
  assert.deepEqual(opened, ['/Users/me/notes.txt']);
});

test('isBlockedOpenPath on the host POSIX platform checks the real execute bit', { skip: process.platform === 'win32' }, async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const d = mkdtempSync(join(tmpdir(), 'xenon-reg-'));
  try {
    const f = join(d, 'payload');
    writeFileSync(f, 'x');
    chmodSync(f, 0o644);
    assert.equal(reg.isBlockedOpenPath(f), false);
    chmodSync(f, 0o755);
    assert.equal(reg.isBlockedOpenPath(f), true);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('run returns {ok:false} when an injected effect throws (never propagates)', async () => {
  const deps = { platform: 'win32', fileExists: () => true, openExternal: () => Promise.reject(new Error('boom')) };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openApp', path: 'C:/x/y.exe' }), { ok: false, error: 'boom' });
});

test('run openUrl enforces http(s) and calls openExternal', async () => {
  const calls = [];
  const deps = { openExternal: (u) => { calls.push(u); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openUrl', url: 'file:///etc' }), { ok: false, error: 'bad_url' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openUrl', url: 'https://ok.com' }), { ok: true });
  assert.deepEqual(calls, ['https://ok.com']);
});

test('normalizeUrl defaults a bare domain to https and rejects non-http schemes', () => {
  assert.equal(reg.normalizeUrl('www.google.com'), 'https://www.google.com');
  assert.equal(reg.normalizeUrl('https://x.com'), 'https://x.com');
  assert.equal(reg.normalizeUrl('http://x.com'), 'http://x.com');
  assert.equal(reg.normalizeUrl('javascript:alert(1)'), '');
  assert.equal(reg.normalizeUrl('file:///etc'), '');
  assert.equal(reg.normalizeUrl(''), '');
});

test('run openUrl opens a bare domain via https', async () => {
  const calls = [];
  const deps = { openExternal: (u) => { calls.push(u); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openUrl', url: 'www.google.com' }), { ok: true });
  assert.deepEqual(calls, ['https://www.google.com']);
});

test('run media/micMute/volume delegate to deps', async () => {
  const log = [];
  const deps = {
    mediaAction: (c) => { log.push('media:' + c); return Promise.resolve(); },
    micMute: (m) => { log.push('mic:' + m); return Promise.resolve({ muted: true }); },
    volume: (m) => { log.push('vol:' + m); return Promise.resolve(); },
  };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'media', cmd: 'next' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'micMute', mode: 'toggle' }), { ok: true, muted: true });
  assert.deepEqual(await r.run({ type: 'volume', mode: 'up' }), { ok: true });
  assert.deepEqual(log, ['media:next', 'mic:toggle', 'vol:up']);
});

test('run mediaSeek validates, caps and cleanly delegates absolute seconds', async () => {
  const calls = [];
  const registry = reg.createRegistry({
    mediaSeek: (position) => { calls.push(position); return Promise.resolve({ ok: true }); },
  });
  assert.deepEqual(await registry.run({ type: 'mediaSeek', position: 12.6, extra: 'dropped' }), { ok: true });
  assert.deepEqual(await registry.run({ type: 'mediaSeek', position: '90001' }), { ok: true });
  assert.deepEqual(calls, [13, 86400]);

  for (const position of ['', '   ', '-1', 'NaN', 'Infinity']) {
    assert.deepEqual(
      await registry.run({ type: 'mediaSeek', position }),
      { ok: false, error: 'bad_position' },
      position,
    );
  }
  assert.deepEqual(calls, [13, 86400], 'invalid positions must never reach the host');

  assert.deepEqual(
    await reg.createRegistry({}).run({ type: 'mediaSeek', position: 10 }),
    { ok: false, error: 'unavailable' },
  );
  assert.deepEqual(
    await reg.createRegistry({ mediaSeek: () => Promise.resolve({ ok: false, error: 'not_seekable' }) })
      .run({ type: 'mediaSeek', position: 10 }),
    { ok: false, error: 'not_seekable' },
  );
  assert.deepEqual(
    await reg.createRegistry({ mediaSeek: () => Promise.resolve({ ok: false }) })
      .run({ type: 'mediaSeek', position: 10 }),
    { ok: false, error: 'seek_failed' },
  );
});

test('run obs actions map + delegate to deps.obs', async () => {
  const calls = [];
  const deps = { obs: (rt, rd) => { calls.push([rt, rd]); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'obsScene', scene: 'Game' }), { ok: true });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'obsRecord', mode: 'toggle' }), { ok: true });
  assert.deepEqual(calls, [['SetCurrentProgramScene', { sceneName: 'Game' }], ['ToggleRecord', {}]]);
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'obsScene', scene: 'Game' }), { ok: false, error: 'obs_unavailable' });
});

test('run obsSceneNext delegates to deps.obsNext', async () => {
  let called = 0;
  const r = reg.createRegistry({ obsNext: () => { called++; return Promise.resolve(); } });
  assert.deepEqual(await r.run({ type: 'obsSceneNext' }), { ok: true });
  assert.equal(called, 1);
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'obsSceneNext' }), { ok: false, error: 'obs_unavailable' });
});

test('run sbDoAction maps to a DoAction request + delegates to deps.streamerbot', async () => {
  const calls = [];
  const deps = { streamerbot: (r) => { calls.push(r); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbDoAction', action: 'guid-1' }), { ok: true });
  assert.deepEqual(calls, [{ request: 'DoAction', action: { id: 'guid-1' } }]);
  // Empty action id is rejected before any side-effect.
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbDoAction', action: '' }), { ok: false, error: 'bad_sb_action' });
  // No dep configured → clean unavailable, never a throw.
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'sbDoAction', action: 'guid-1' }), { ok: false, error: 'streamerbot_unavailable' });
});

test('run sbSendMessage / sbCodeTrigger route through deps.streamerbot with the right request', async () => {
  const calls = [];
  const deps = { streamerbot: (r) => { calls.push(r); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbSendMessage', platform: 'twitch', message: 'hi' }), { ok: true });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbCodeTrigger', trigger: 'My Trigger' }), { ok: true });
  assert.deepEqual(calls, [
    { request: 'SendMessage', platform: 'twitch', message: 'hi', bot: true, internal: false },
    { request: 'ExecuteCodeTrigger', triggerName: 'My Trigger' },
  ]);
  // Invalid params are rejected at the boundary, before any side-effect. (An unknown
  // platform can't reach here — it's a select, coerced to a valid option on validate —
  // so an empty message is the reachable rejection for SendMessage.)
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbSendMessage', platform: 'twitch', message: '' }), { ok: false, error: 'bad_sb_action' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'sbCodeTrigger', trigger: '' }), { ok: false, error: 'bad_sb_action' });
});

test('run lighting delegates the validated action to deps.lighting', async () => {
  const calls = [];
  const deps = { lighting: (a) => { calls.push(a); return Promise.resolve(true); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'lighting', mode: 'set', color: '#ff0000', style: 'breathing' }), { ok: true });
  assert.deepEqual(calls, [{ type: 'lighting', mode: 'set', color: '#ff0000', style: 'breathing' }]);
  // restore form
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'lighting', mode: 'restore' }), { ok: true });
  // not wired → clean failure
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'lighting', mode: 'set', color: '#fff' }), { ok: false, error: 'lighting_unavailable' });
});

test('run never executes the ai action server-side (it is client-only)', async () => {
  // Whether or not Plan A has added `ai` to the catalog, the server must refuse it:
  // 'unsupported' if it's a known-but-unhandled type, 'unknown_action' if absent.
  const r = await reg.createRegistry({}).run({ type: 'ai', mode: 'open' });
  assert.equal(r.ok, false);
});

test('isAppUserModelId accepts PackageFamilyName!AppId and rejects unsafe values', () => {
  assert.equal(reg.isAppUserModelId('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'), true);
  assert.equal(reg.isAppUserModelId('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'), true);
  assert.equal(reg.isAppUserModelId('no-bang-here'), false);
  assert.equal(reg.isAppUserModelId('a!b!c'), false);
  assert.equal(reg.isAppUserModelId('bad space!App'), false);
  assert.equal(reg.isAppUserModelId('x"; calc !App'), false);
});

test('run openStoreApp validates the AUMID and launches via deps.openStoreApp', async () => {
  const calls = [];
  const deps = { openStoreApp: (id) => { calls.push(id); return Promise.resolve(); } };
  // A malformed AUMID is rejected before any launch.
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openStoreApp', appId: 'not a valid id' }), { ok: false, error: 'bad_app_id' });
  // Valid AUMID but no dep wired → clean failure.
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'openStoreApp', appId: 'A.B_hash!App' }), { ok: false, error: 'unavailable' });
  // Valid AUMID + dep → launched with the exact id.
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openStoreApp', appId: 'A.B_hash!App' }), { ok: true });
  assert.deepEqual(calls, ['A.B_hash!App']);
});

test('isSteamAppId accepts digit-only ids and rejects anything else', () => {
  assert.equal(reg.isSteamAppId('1086940'), true);
  assert.equal(reg.isSteamAppId('730'), true);
  assert.equal(reg.isSteamAppId(' 400 '), true);              // trimmed
  assert.equal(reg.isSteamAppId(''), false);
  assert.equal(reg.isSteamAppId('12a'), false);
  assert.equal(reg.isSteamAppId('123456789012345'), false);  // over 12 digits
  assert.equal(reg.isSteamAppId('-1'), false);
  assert.equal(reg.isSteamAppId('1; calc'), false);
});

test('run launchSteamGame validates the AppID and launches via the steam:// deep link', async () => {
  const calls = [];
  const deps = { openExternal: (u) => { calls.push(u); return Promise.resolve(); } };
  // A non-numeric AppID is rejected before any launch (no injection reaches openExternal).
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'launchSteamGame', gameId: 'x"; calc' }), { ok: false, error: 'bad_app_id' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'launchSteamGame', gameId: '' }), { ok: false, error: 'bad_app_id' });
  // A valid AppID builds the canonical rungameid URL.
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'launchSteamGame', gameId: '1086940' }), { ok: true });
  assert.deepEqual(calls, ['steam://rungameid/1086940']);
});

test('an app link keeps its text, and what would break out of it is encoded', () => {
  assert.equal(appLink(' obsidian://open?vault=Notes&file=Today '), 'obsidian://open?vault=Notes&file=Today');
  assert.equal(appLink('fluent://v1/actions/run?id=fixGrammar&text=Hi%20there'), 'fluent://v1/actions/run?id=fixGrammar&text=Hi%20there');
  // Windows puts the link between quotes on the app's own command line.
  assert.equal(appLink('shortcuts://run-shortcut?name=My Shortcut" --x'), 'shortcuts://run-shortcut?name=My%20Shortcut%22%20--x');
});

test('an app link is refused when it is no link, or opens files, scripts or shared folders', () => {
  for (const bad of ['', '   ', null, 'obsidian', 'obsidian://', 'C:\\x\\a.exe', 'c://x', '--args://x', '://x', 'app://a\nb', 'app://a\u0000b']) {
    assert.equal(appLink(bad), '', JSON.stringify(bad));
  }
  for (const scheme of ['file', 'FILE', 'smb', 'afp', 'javascript', 'vbscript', 'data', 'search-ms', 'ms-msdt', 'ms-officecmd', 'ms-appinstaller', 'shell']) {
    assert.equal(appLink(scheme + '://host/x'), '', scheme);
  }
});

test('run openAppLink checks the link first, and says when nothing opened it', async () => {
  const calls = [];
  const deps = { openExternal: (u) => { calls.push(u); return Promise.resolve(); } };
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openAppLink', link: 'file:///Applications/Calculator.app' }), { ok: false, error: 'bad_app_link' });
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openAppLink', link: '' }), { ok: false, error: 'bad_app_link' });
  assert.deepEqual(calls, []);
  assert.deepEqual(await reg.createRegistry(deps).run({ type: 'openAppLink', link: 'obsidian://open?vault=Notes' }), { ok: true });
  assert.deepEqual(calls, ['obsidian://open?vault=Notes']);
  const nobody = { openExternal: () => Promise.reject(new Error('Command failed: open')) };
  assert.deepEqual(await reg.createRegistry(nobody).run({ type: 'openAppLink', link: 'nobody://x' }), { ok: false, error: 'app_link_failed' });
});

test('run sdkMacro: resolves steps via deps, runs them in order, skips nested macros', async () => {
  const calls = [];
  const deps = {
    mediaAction: (cmd) => { calls.push('media:' + cmd); return Promise.resolve(); },
    volume: (mode) => { calls.push('volume:' + mode); return Promise.resolve(); },
    sdkMacro: async (pkg, id) => (pkg === 'demo' && id === 'quiet' ? [
      { action: { type: 'volume', mode: 'mute' }, delayMs: 0 },
      { action: { type: 'sdkMacro', macro: 'demo/quiet' }, delayMs: 0 },   // must be skipped
      { action: { type: 'media', cmd: 'playpause' }, delayMs: 0 },
    ] : null),
  };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'sdkMacro', macro: 'demo/quiet' }), { ok: true });
  assert.deepEqual(calls, ['volume:mute', 'media:playpause']);
  // Unknown package/macro (or a grant the dep refused) → clean failure.
  assert.deepEqual(await r.run({ type: 'sdkMacro', macro: 'demo/nope' }), { ok: false, error: 'macro_unavailable' });
  // Malformed refs never reach the dep.
  assert.deepEqual(await r.run({ type: 'sdkMacro', macro: 'noslash' }), { ok: false, error: 'bad_macro' });
  assert.deepEqual(await r.run({ type: 'sdkMacro', macro: 'trailing/' }), { ok: false, error: 'bad_macro' });
  // No dep wired → sdk_unavailable, never a throw.
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'sdkMacro', macro: 'a/b' }), { ok: false, error: 'sdk_unavailable' });
});

test('run sdkMacro: a failing step reports the first error but still runs the rest', async () => {
  const calls = [];
  const deps = {
    mediaAction: () => { calls.push('media'); return Promise.resolve(); },
    micMute: () => { throw new Error('mic_boom'); },
    sdkMacro: async () => [
      { action: { type: 'micMute', mode: 'mute' }, delayMs: 0 },
      { action: { type: 'media', cmd: 'next' }, delayMs: 0 },
    ],
  };
  const r = await reg.createRegistry(deps).run({ type: 'sdkMacro', macro: 'demo/x' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'mic_boom');
  assert.deepEqual(calls, ['media']);
});

test('run timer actions: start clamps minutes, toggle/cancel address by label, errors surface', async () => {
  const calls = [];
  const deps = { timers: {
    start: async (label, secs) => { calls.push(['start', label, secs]); return { ok: true }; },
    toggle: async (label) => (label === 'Pasta' ? { ok: true } : { ok: false, error: 'not_found' }),
    cancel: async (label) => { calls.push(['cancel', label]); return { ok: true }; },
  } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'timerStart', label: 'Pasta', minutes: '1,5' }), { ok: true });
  assert.deepEqual(calls[0], ['start', 'Pasta', 90]);                       // decimal comma accepted
  await r.run({ type: 'timerStart', label: 'Long', minutes: '99999' });
  assert.equal(calls[1][2], 86400);                                          // clamped to 24h
  await r.run({ type: 'timerStart', label: 'Blink', minutes: '0.01' });
  assert.equal(calls[2][2], 5);                                              // floor 5s
  assert.deepEqual(await r.run({ type: 'timerStart', label: '', minutes: '5' }), { ok: false, error: 'empty_label' });
  assert.deepEqual(await r.run({ type: 'timerStart', label: 'X', minutes: 'abc' }), { ok: false, error: 'bad_minutes' });
  assert.deepEqual(await r.run({ type: 'timerToggle', label: 'Pasta' }), { ok: true });
  assert.deepEqual(await r.run({ type: 'timerToggle', label: 'Nope' }), { ok: false, error: 'not_found' });
  assert.deepEqual(await r.run({ type: 'timerCancel', label: 'Pasta' }), { ok: true });
  // No dep wired → clean unavailable, never a throw.
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'timerStart', label: 'X', minutes: '5' }), { ok: false, error: 'unavailable' });
});

test('run typeText: strips CR, rejects empty, degrades without a dep', async () => {
  const sent = [];
  const r = reg.createRegistry({ typeText: async (text) => { sent.push(text); return { ok: true }; } });
  assert.deepEqual(await r.run({ type: 'typeText', text: 'ciao\r\nmondo 🚀' }), { ok: true });
  assert.equal(sent[0], 'ciao\nmondo 🚀');
  assert.deepEqual(await r.run({ type: 'typeText', text: '   ' }), { ok: false, error: 'empty_text' });
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'typeText', text: 'x' }), { ok: false, error: 'unavailable' });
});

test('run sdkHandler: splits the ref, passes args through, surfaces dep errors', async () => {
  const calls = [];
  const deps = { sdkHandler: async (pkg, id, args) => {
    calls.push([pkg, id, args]);
    if (pkg === 'demo' && id === 'ping') return { ok: true };
    return { ok: false, error: 'handler_unavailable' };
  } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'sdkHandler', handler: 'demo/ping', args: '{"n":1}' }), { ok: true });
  assert.deepEqual(calls[0], ['demo', 'ping', '{"n":1}']);
  assert.deepEqual(await r.run({ type: 'sdkHandler', handler: 'demo/nope' }), { ok: false, error: 'handler_unavailable' });
  assert.deepEqual(await r.run({ type: 'sdkHandler', handler: 'noslash' }), { ok: false, error: 'bad_handler' });
  assert.deepEqual(await r.run({ type: 'sdkHandler', handler: 'trailing/' }), { ok: false, error: 'bad_handler' });
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'sdkHandler', handler: 'a/b' }), { ok: false, error: 'sdk_unavailable' });
});

test('run volume/appVolume set modes clamp and reject bad values', async () => {
  const calls = [];
  const r = reg.createRegistry({
    volume: async (mode, value) => calls.push(['volume', mode, value]),
    appVolume: async (app, mode, value) => { calls.push(['app', app, mode, value]); return { ok: true }; },
  });
  assert.deepEqual(await r.run({ type: 'volume', mode: 'set', value: '150' }), { ok: true });
  assert.deepEqual(calls[0], ['volume', 'set', 100]);                       // clamped
  assert.deepEqual(await r.run({ type: 'volume', mode: 'set', value: 'abc' }), { ok: false, error: 'bad_value' });
  assert.deepEqual(await r.run({ type: 'appVolume', app: 'spotify.exe', mode: 'set', value: '42,5' }), { ok: true });
  assert.deepEqual(calls[1], ['app', 'spotify.exe', 'set', 43]);            // decimal comma + round
  // Legacy modes still pass no value through.
  await r.run({ type: 'volume', mode: 'up' });
  assert.deepEqual(calls[2], ['volume', 'up', undefined]);
});

test('run volume/appVolume set: an EMPTY value rejects loud instead of coercing to 0', async () => {
  const calls = [];
  const r = reg.createRegistry({
    volume: async (mode, value) => calls.push(['volume', mode, value]),
    appVolume: async (app, mode, value) => { calls.push(['app', app, mode, value]); return { ok: true }; },
  });
  // Number('') === 0 — without the guard a blank "set volume" key would mute the PC.
  assert.deepEqual(await r.run({ type: 'volume', mode: 'set', value: '' }), { ok: false, error: 'bad_value' });
  assert.deepEqual(await r.run({ type: 'volume', mode: 'set' }), { ok: false, error: 'bad_value' });        // optional param omitted
  assert.deepEqual(await r.run({ type: 'appVolume', app: 'x.exe', mode: 'set', value: '  ' }), { ok: false, error: 'bad_value' });
  assert.equal(calls.length, 0);
});

// ── Claude Code keys ─────────────────────────────────────────────────────────

test('claudeAsk passes the key config to the runner and reports its refusal', async () => {
  const seen = [];
  const deps = { claudeRun: (o) => { seen.push(o); return Promise.resolve({ ok: true }); } };
  const r = reg.createRegistry(deps);
  assert.deepEqual(await r.run({ type: 'claudeAsk', projectId: 'p1', prompt: 'run the tests', model: 'opus' }), { ok: true });
  assert.deepEqual(seen[0], { projectId: 'p1', prompt: 'run the tests', model: 'opus' });

  // The runner is the authority on whether the project still exists; the key
  // must surface that refusal rather than swallow it.
  const no = reg.createRegistry({ claudeRun: () => Promise.resolve({ ok: false, error: 'unknown_project' }) });
  assert.deepEqual(await no.run({ type: 'claudeAsk', projectId: 'gone', prompt: 'hi' }), { ok: false, error: 'unknown_project' });
});

test('claudeAsk refuses an empty prompt and a missing runner', async () => {
  const r = reg.createRegistry({ claudeRun: () => Promise.resolve({ ok: true }) });
  assert.deepEqual(await r.run({ type: 'claudeAsk', projectId: 'p1', prompt: '   ' }), { ok: false, error: 'empty_prompt' });
  const bare = reg.createRegistry({});
  assert.deepEqual(await bare.run({ type: 'claudeAsk', projectId: 'p1', prompt: 'x' }), { ok: false, error: 'claude_unavailable' });
});

test('claudeStop reports honestly when there was nothing to stop', async () => {
  assert.deepEqual(await reg.createRegistry({ claudeStop: () => true }).run({ type: 'claudeStop' }), { ok: true });
  assert.deepEqual(await reg.createRegistry({ claudeStop: () => false }).run({ type: 'claudeStop' }),
    { ok: false, error: 'nothing_running' });
  assert.deepEqual(await reg.createRegistry({}).run({ type: 'claudeStop' }), { ok: false, error: 'claude_unavailable' });
});

test('a Claude key can never carry a folder path, only a project id', async () => {
  const seen = [];
  const r = reg.createRegistry({ claudeRun: (o) => { seen.push(o); return Promise.resolve({ ok: true }); } });
  // Extra fields a hand-edited or imported key might smuggle in are dropped by
  // the shared validator before the registry ever sees them.
  await r.run({ type: 'claudeAsk', projectId: 'p1', prompt: 'x', cwd: 'C:/Windows', path: 'C:/secrets' });
  assert.equal('cwd' in seen[0], false);
  assert.equal('path' in seen[0], false);
});

test('there is no Deck action that answers a pending permission', () => {
  const { ACTION_CATALOG } = require('../js/deck/deck-actions.js');
  const claude = ACTION_CATALOG.filter(a => a.group === 'claude').map(a => a.type);
  assert.deepEqual(claude.sort(), ['claudeAsk', 'claudeStop']);
});

// macOS hides the .app extension in Finder, so the path a Mac user types is the
// one macOS showed them: /Applications/Helium, not /Applications/Helium.app.
// Reported on Discord — folder and URL keys worked, every app key did not.
test('openApp on macOS completes the hidden .app extension', async () => {
  const opened = [];
  const deps = {
    platform: 'darwin',
    // Only the real bundle exists, which is exactly the state on disk.
    fileExists: (p) => p === '/Applications/Helium.app',
    openExternal: (p) => { opened.push(p); return Promise.resolve(); },
  };
  assert.deepEqual(
    await reg.createRegistry(deps).run({ type: 'openApp', path: '/Applications/Helium' }),
    { ok: true },
  );
  assert.deepEqual(opened, ['/Applications/Helium.app'], 'the bundle is what gets launched');

  // A trailing slash is how a path arrives when it was dragged rather than typed.
  opened.length = 0;
  assert.deepEqual(
    await reg.createRegistry(deps).run({ type: 'openApp', path: '/Applications/Helium/' }),
    { ok: true },
  );
  assert.deepEqual(opened, ['/Applications/Helium.app']);
});

test('completing the extension cannot invent an app that is not there', async () => {
  const deps = { platform: 'darwin', fileExists: () => false, openExternal: () => Promise.resolve() };
  assert.deepEqual(
    await reg.createRegistry(deps).run({ type: 'openApp', path: '/Applications/Nope' }),
    { ok: false, error: 'bad_app_path' },
  );
});

// The completion must never turn a document into an app: notes.txt.app is not a
// thing, and a name that already carries an extension is left alone.
test('a path with an extension is never completed', () => {
  const exists = () => true;
  assert.equal(reg.completeDarwinBundle('/Users/me/notes.txt', 'darwin', exists), '');
  assert.equal(reg.completeDarwinBundle('/Applications/Safari.app', 'darwin', exists), '');
  assert.equal(reg.completeDarwinBundle('/Applications/Helium', 'darwin', exists), '/Applications/Helium.app');
});

// Windows and Linux keep the boundary they had: no .app is invented anywhere else.
test('the .app completion is macOS only', async () => {
  for (const platform of ['win32', 'linux']) {
    assert.equal(reg.completeDarwinBundle('/Applications/Helium', platform, () => true), '',
      platform + ' does not complete bundles');
  }
  const winDeps = { platform: 'win32', fileExists: () => true, openExternal: () => Promise.resolve() };
  assert.deepEqual(
    await reg.createRegistry(winDeps).run({ type: 'openApp', path: 'C:/Apps/Helium' }),
    { ok: false, error: 'bad_app_path' },
  );
});
