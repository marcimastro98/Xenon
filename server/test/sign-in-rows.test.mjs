// Settings → General → This PC: what starts with the PC. The page only shows what the app says
// the system holds, so the rows are built from an answer, never from a guess, and a change stays
// locked until the app has read the system back. The Rust half (which entry each system has) is
// tested in apps/native/src-tauri/src/sign_in_engine/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SOURCE = read('../js/settings/sign-in-rows.js');
const RUST = '../../apps/native/src-tauri/src/';

function page({ native = true, caps = { signInSwitch: true }, remote = false, framed = false } = {}) {
  const { document } = makeDom();
  const byId = {};
  const add = (id) => { const el = document.createElement('div'); el.id = id; byId[id] = el; return el; };
  const group = add('group');
  group.append(add('settings-auto-open-row'));
  const overlay = add('settings-overlay');
  overlay.hidden = true;
  document.getElementById = (id) => byId[id] || null;
  const sent = [];
  const said = [];
  let onOverlay = null;
  const window = {
    __XENON_NATIVE__: native, __XENON_NATIVE_CAPS__: caps, __xenonRemote: remote,
    XenonNative: { afterLoad: (fn) => fn() },
    __xenonSignal: (url) => url + '#nonce',
    location: { set href(url) { sent.push(url); } },
  };
  window.window = window;
  window.top = framed ? {} : window;
  const context = {
    window, document, Object, String,
    setSettingsStatus: (key, mode) => said.push([key, mode]),
    MutationObserver: class { constructor(fn) { onOverlay = fn; } observe() {} },
  };
  vm.runInNewContext(SOURCE, context);
  const rows = () => group.children.map((row) => ({
    id: row.id, shown: row.style.display !== 'none', check: row.children[0],
  })).filter((row) => row.id !== 'settings-auto-open-row');
  return {
    window, sent, said, rows,
    open() { overlay.hidden = false; onOverlay?.(); },
    click(i, on) { const { check } = rows()[i]; check.checked = on; check.dispatchEvent({ type: 'change' }); },
    answer: (state) => window.XenonSignIn.onState({ open: true, engine: true, phone: false, failed: false, ...state }),
  };
}

test('only an app that can change it offers the switches', () => {
  assert.ok(page().window.XenonSignIn);
  for (const other of [{ native: false }, { caps: {} }, { caps: undefined, native: false }, { remote: true }, { framed: true }]) {
    const p = page(other);
    p.open();
    assert.equal(p.window.XenonSignIn, undefined, JSON.stringify(other));
    assert.deepEqual(p.sent, []);
  }
});

test('opening Settings asks the app, and nothing shows before it answers', () => {
  const p = page();
  assert.deepEqual(p.sent, []);
  p.open();
  assert.deepEqual(p.sent, ['xenon-app:sign-in-ask#nonce']);
  assert.equal(p.rows().length, 0);
  p.answer({});
  assert.deepEqual(p.rows().map((r) => [r.id, r.shown, r.check.checked]),
    [['settings-sign-in-open-row', true, true], ['settings-sign-in-engine-row', false, true]]);
  assert.deepEqual(p.said, [], 'reading is not saving');
});

test('the background switch comes only with the first one off', () => {
  const p = page();
  p.open();
  p.answer({ open: false });
  assert.deepEqual(p.rows().map((r) => [r.shown, r.check.checked]), [[true, false], [true, true]]);
  p.answer({ open: false, engine: false });
  assert.equal(p.rows()[1].check.checked, false);
  p.answer({ open: false, engine: null });
  assert.equal(p.rows()[1].shown, false, 'no engine entry on this PC: nothing to switch');
  assert.equal(p.rows().length, 2, 'built once');
});

test('with the phone as the only screen, only the background switch means something', () => {
  const p = page();
  p.open();
  p.answer({ open: false, phone: true });
  assert.deepEqual(p.rows().map((r) => r.shown), [false, true]);
});

test('a change is locked until the app says what stands', () => {
  const p = page();
  p.open();
  p.answer({ open: false });
  p.click(1, false);
  assert.equal(p.sent.at(-1), 'xenon-app:sign-in-engine?on=0#nonce');
  assert.ok(p.rows().every((r) => r.check.disabled));
  p.open();
  assert.equal(p.sent.length, 2, 'no question over a change in progress');
  p.answer({ open: false, engine: false });
  assert.ok(p.rows().every((r) => !r.check.disabled));
  assert.deepEqual(p.said, [['settings_saved', 'ok']]);
  p.click(0, true);
  assert.equal(p.sent.at(-1), 'xenon-app:sign-in-open?on=1#nonce');
});

test('a change the PC refused goes back to how it was, and says so', () => {
  const p = page();
  p.open();
  p.answer({ open: false });
  p.click(1, false);
  p.answer({ open: false, engine: true, failed: true });
  assert.equal(p.rows()[1].check.checked, true);
  assert.deepEqual(p.said, [['settings_sign_in_failed', 'error']]);
});

test('the app takes the same signals from the dashboard and from the menu window', () => {
  const verbs = '"sign-in-ask" | "sign-in-open" | "sign-in-engine"';
  assert.ok(read(RUST + 'startup/signals.rs').includes(verbs));
  assert.ok(read(RUST + 'layers/window.rs').includes('Kind::Menu && matches!(url.path(), ' + verbs));
  assert.ok(read(RUST + 'layers/spec/pages.rs').includes('"signInSwitch"'));
  assert.match(read(RUST + 'startup/script.rs'), /"signInSwitch": !cfg!\(debug_assertions\)/);
});

test('installing again keeps the engine off at sign-in when the person switched it off', () => {
  const ps = read('../install.ps1');
  assert.match(ps, /if \(\$keepSignInOff\) \{ \$trigger\.Enabled = \$false \}/);
  assert.ok(ps.indexOf('$keepSignInOff = ($signIns') < ps.indexOf('Register-ScheduledTask `'));
  const sh = read('../install.sh');
  const unit = sh.slice(sh.indexOf('register_linux_systemd() {'));
  const asked = unit.indexOf('was="$(systemctl --user is-enabled');
  assert.ok(asked > 0 && asked < unit.indexOf('cat > "$UNIT"'), 'read before the unit is written');
  assert.match(unit, /\[ "\$was" != 'disabled' \] \|\| systemctl --user disable "\$UNIT_NAME" >\/dev\/null 2>&1\n  return 0/);
  assert.match(ps, /if \(\$keepSignInOff\) \{ foreach \(\$t in \$task\.Triggers\) \{ \$t\.Enabled = \$false \} \}/, 'the schtasks.exe fallback too');
  assert.match(sh, /if mac_engine_kept_off; then\n    rm -f "\$PLIST"/);
  assert.match(read(RUST + 'engine_install/windows.rs'), /keep_choice\(task_xml\(root, &task_user\(\)\)\)/);
});
