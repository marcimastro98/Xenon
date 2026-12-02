// On a Mac two login entries start Xenon: the app's own (`--autostart`) and the agent that
// opens Xenon.app so the engine inherits the app's Full Disk Access. The agent used to open
// the app with no arguments, and whenever it won the race at sign-in the app took it for the
// user opening Xenon and showed its window (in "Widgets only", its menu). Both writers of that
// agent, install.sh and the app's own engine installer, must now open it as a sign-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('install.sh writes the macOS agent so it opens Xenon as a sign-in', () => {
  const sh = read('../install.sh');
  const fn = sh.slice(sh.indexOf('register_macos_app_agent() {'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.match(body, /<string>\/usr\/bin\/open<\/string>\n\s+<string>-a<\/string>\n\s+<string>\$app<\/string>\n\s+<string>--args<\/string>\n\s+<string>--autostart<\/string>\n\s+<\/array>/);
});

test("the app's engine installer writes the same agent, and brings an older one up to date", () => {
  const rs = read('../../apps/native/src-tauri/src/engine_install/macos.rs');
  assert.match(rs, /<string>\/usr\/bin\/open<\/string>\n\s+<string>-a<\/string>\n\s+<string>\{app\}<\/string>\n\s+<string>--args<\/string>\n\s+<string>--autostart<\/string>\n\s+<\/array>/);
  const ensure = rs.slice(rs.indexOf('pub fn ensure_login_item'));
  const existing = ensure.slice(0, ensure.indexOf('RUNTIME_DIR'));
  assert.match(existing, /opens_as_by_hand\(&t\)/, 'checked before the install.sh-made early return');
  assert.match(existing, /write_login_agent\(&home\)/);
});

test('a login launch with --autostart is never taken for the user opening Xenon', () => {
  const lib = read('../../apps/native/src-tauri/src/lib.rs');
  assert.match(lib, /if args\.iter\(\)\.any\(\|a\| a == "--autostart"\) \{\n\s+return;\n\s+\}\n\s+monitor::reveal\(app\);/);
  const startup = read('../../apps/native/src-tauri/src/startup.rs');
  assert.match(startup, /let autostarted = std::env::args\(\)\.any\(\|a\| a == "--autostart"\);/);
});
