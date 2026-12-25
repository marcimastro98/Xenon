// One start of the engine, from "listening" to a browser tab or to nothing.
//
// sign-in-open-rule.test.mjs checks the rule; this checks what is done with it: which
// questions the system is asked and in what order, that the sign-in is written down before
// anything opens, that a failure anywhere ends in no tab and never in an error the engine
// would die of, and what exactly would be run to open the tab on each system. The system,
// the settings, the file and the browser are all stand-ins: nothing here reads a task, writes
// to the data folder or starts a program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { openDashboardAtSignIn, signInOpenSupported, dashboardUrl } = require('../install/sign-in-open.js');
const { readSeen, writeSeen, MAX_ID_LENGTH } = require('../install/sign-in-seen.js');
const { openExternalPath } = require('../deck/open-external-path.js');
const { DECK_ACTIONS_SCRIPT } = require('../deck/script-paths.js');

const INSTALLED = { port: 3030 };

/** A computer where everything says yes, with a record of what was asked of it. */
function computer(changed = {}) {
  const did = [];
  const state = { seen: '', ...changed.state };
  const backend = {
    signIn: async () => { did.push('signIn'); return { id: 'sign-in-1', ageMs: 60_000 }; },
    appAtSignIn: async () => { did.push('appAtSignIn'); return false; },
    canOpen: () => true,
    ...changed.backend,
  };
  const deps = {
    startedAtMs: 1_800_000_000_000,
    backend,
    readSettings: async () => { did.push('readSettings'); return { autoOpenArmed: true, autoOpenBrowser: true }; },
    readSeen: async () => { did.push('readSeen'); return state.seen; },
    writeSeen: async (id) => { did.push('writeSeen ' + id); state.seen = id; },
    open: async (url) => { did.push('open ' + url); return { ok: true }; },
    log: (line) => { did.push('log ' + line); },
    ...changed.deps,
  };
  const opened = () => did.filter((step) => step.startsWith('open '));
  const said = () => did.filter((step) => step.startsWith('log ')).map((step) => step.slice(4));
  return { deps, did, state, opened, said };
}

test('the start of a sign-in opens the engine own address, once, after writing the sign-in down', async () => {
  const pc = computer();
  const verdict = await openDashboardAtSignIn(INSTALLED, pc.deps);
  assert.deepEqual(verdict, { open: true, why: 'sign_in', remember: true });
  assert.deepEqual(pc.did, [
    'signIn', 'readSeen', 'readSettings', 'writeSeen sign-in-1', 'appAtSignIn',
    'open http://127.0.0.1:3030/',
    'log [startup] dashboard in the browser at sign-in: opened',
  ]);
});

test('the engine restarts three times in the same session: still one tab', async () => {
  const pc = computer();
  for (let start = 0; start < 4; start += 1) await openDashboardAtSignIn(INSTALLED, pc.deps);
  assert.deepEqual(pc.opened(), ['open http://127.0.0.1:3030/']);
  assert.equal(pc.said().at(-1), '[startup] dashboard in the browser at sign-in: not opened (sign_in_seen)');
});

test('an engine kept from starting at sign-in opens no tab when the app brings it up', async () => {
  const pc = computer({ backend: { startsAtSignIn: async () => false } });
  assert.deepEqual(await openDashboardAtSignIn(INSTALLED, pc.deps), { open: false, why: 'nothing_at_sign_in', remember: true });
  assert.deepEqual(pc.opened(), []);
  assert.equal(await signInOpenSupported(INSTALLED, pc.deps), false, 'and the switch for the tab has nothing to do');
  // The app opens for its widgets and starts the engine: the browser is still the dashboard.
  const widgets = { autoOpenArmed: true, autoOpenBrowser: true, browserDashboard: true, usageMode: 'widgets' };
  const app = computer({ backend: { startsAtSignIn: async () => false, appAtSignIn: async () => true }, deps: { readSettings: async () => widgets } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, app.deps)).open, true);
  assert.equal(await signInOpenSupported(INSTALLED, app.deps), true);
  const unknown = computer({ backend: { startsAtSignIn: async () => { throw new Error('no answer'); } } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, unknown.deps)).open, false);
  assert.equal((await openDashboardAtSignIn(INSTALLED, computer({ backend: { startsAtSignIn: async () => true } }).deps)).open, true);
});

test('Windows reads the trigger of the engine task, Linux the word systemd says', async () => {
  const win = require('../install/sign-in-windows.js');
  const linux = require('../install/sign-in-linux.js');
  const task = (inside) => async () => `<Task><Triggers><LogonTrigger>${inside}<UserId>PC</UserId></LogonTrigger></Triggers><Settings><Enabled>true</Enabled></Settings></Task>`;
  assert.equal(await win.startsAtSignIn({ readTask: task('<Enabled>true</Enabled>') }), true);
  assert.equal(await win.startsAtSignIn({ readTask: task('') }), true, 'left out means on');
  assert.equal(await win.startsAtSignIn({ readTask: task('<Enabled>false</Enabled>') }), false);
  for (const [word, on] of [['enabled', true], ['static', true], ['disabled', false]]) {
    assert.equal(await linux.startsAtSignIn({ state: async () => word }), on, word);
  }
});

test('a copy on another port asks the system nothing, opens nothing and says nothing', async () => {
  for (const port of [3031, 3039, 3043, 3050, 8080]) {
    const pc = computer();
    const verdict = await openDashboardAtSignIn({ port }, pc.deps);
    assert.deepEqual(verdict, { open: false, why: 'side_copy', remember: false });
    assert.deepEqual(pc.did, [], 'port ' + port);
  }
});

test('a start the system cannot place reads no settings and writes nothing', async () => {
  const pc = computer({ backend: { signIn: async () => null } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).why, 'start_unknown');
  assert.deepEqual(pc.did, ['log [startup] dashboard in the browser at sign-in: not opened (start_unknown)']);
  const none = computer({ deps: { backend: null } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, none.deps)).why, 'start_unknown');
  assert.deepEqual(none.opened(), []);
});

test('the engine is told when its process started, to measure the sign-in against', async () => {
  let asked = null;
  const pc = computer({ backend: { signIn: async (when) => { asked = when; return null; } } });
  await openDashboardAtSignIn(INSTALLED, pc.deps);
  assert.deepEqual(asked, { startedAtMs: 1_800_000_000_000 });
});

test('nobody asked for the tab: nothing opens, and the app is not even looked for', async () => {
  const never = computer({ deps: { readSettings: async () => ({ autoOpenBrowser: true }) } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, never.deps)).why, 'never_asked');
  assert.deepEqual(never.opened(), []);
  assert.ok(!never.did.includes('appAtSignIn'), 'no task and no registry read for someone who gets no tab');
  assert.equal(never.state.seen, 'sign-in-1', 'the sign-in is used up all the same');

  const off = computer({ deps: { readSettings: async () => ({ autoOpenArmed: true, autoOpenBrowser: false }) } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, off.deps)).why, 'switched_off');
  assert.deepEqual(off.opened(), []);

  const empty = computer({ deps: { readSettings: async () => null } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, empty.deps)).why, 'never_asked');
});

test('only a stored true counts as asked', async () => {
  for (const autoOpenArmed of ['true', 1, {}, null, undefined]) {
    const pc = computer({ deps: { readSettings: async () => ({ autoOpenArmed, autoOpenBrowser: true }) } });
    assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).open, false, String(autoOpenArmed));
  }
});

test('the Xenon app opens at sign-in: no tab beside it, and the sign-in is used up', async () => {
  const pc = computer({ backend: { appAtSignIn: async () => true } });
  assert.deepEqual(await openDashboardAtSignIn(INSTALLED, pc.deps), { open: false, why: 'app_shows_it', remember: true });
  assert.deepEqual(pc.opened(), []);
  assert.equal(pc.state.seen, 'sign-in-1');
});

test('a system with no display to open a browser on: no tab', async () => {
  const pc = computer({ backend: { canOpen: () => false } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).why, 'cannot_open');
  assert.deepEqual(pc.opened(), []);
});

test('a marker that cannot be read means no tab, and it is left as it is', async () => {
  const pc = computer({ deps: { readSeen: async () => null } });
  assert.deepEqual(await openDashboardAtSignIn(INSTALLED, pc.deps), { open: false, why: 'seen_unreadable', remember: false });
  assert.deepEqual(pc.did.filter((step) => step.startsWith('writeSeen') || step.startsWith('open')), []);
});

test('a sign-in that cannot be written down gets no tab: the next start could not know', async () => {
  const pc = computer({ deps: { writeSeen: async () => { throw new Error('disk full'); } } });
  const verdict = await openDashboardAtSignIn(INSTALLED, pc.deps);
  assert.equal(verdict.open, false);
  assert.equal(verdict.why, 'failed');
  assert.deepEqual(pc.opened(), []);
  assert.deepEqual(pc.said(), ['[startup] dashboard in the browser at sign-in: failed (disk full)']);
});

test('a browser that does not start is said, not thrown, and not tried again', async () => {
  const pc = computer({ deps: { open: async () => { throw new Error('no handler for http'); } } });
  const verdict = await openDashboardAtSignIn(INSTALLED, pc.deps);
  assert.deepEqual(verdict, { open: false, why: 'open_failed', remember: true });
  assert.deepEqual(pc.said(), ['[startup] dashboard in the browser at sign-in: open_failed (no handler for http)']);
  pc.deps.open = async (url) => { pc.did.push('open ' + url); };
  assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).why, 'sign_in_seen', 'the sign-in was used up by the try');
});

test('whatever breaks, the start-up is not broken with it', async () => {
  const boom = () => { throw new Error('broken'); };
  const breaks = [
    { backend: { signIn: boom } },
    { backend: { appAtSignIn: boom } },
    { backend: { canOpen: boom } },
    { deps: { readSettings: boom } },
    { deps: { readSeen: boom } },
    { deps: { log: boom, backend: null } },
  ];
  for (const broken of breaks) {
    const pc = computer(broken);
    const verdict = await openDashboardAtSignIn(INSTALLED, pc.deps);
    assert.equal(verdict.open, false);
    assert.deepEqual(pc.opened(), []);
  }
  assert.equal((await openDashboardAtSignIn({}, computer().deps)).open, false, 'no port');
  assert.equal((await openDashboardAtSignIn({ port: '3030' }, computer().deps)).why, 'side_copy', 'a port that is not a number is not the installed one');
});

// ── The address ──────────────────────────────────────────────────────────────

test('the address is this computer and the engine port, and nothing else can get into it', () => {
  assert.equal(dashboardUrl(3030), 'http://127.0.0.1:3030/');
  for (const port of [0, -1, 65536, 3030.5, '3030', '3030/../x', null, undefined, Number.NaN]) {
    assert.throws(() => dashboardUrl(port), /no port/, String(port));
  }
});

// ── What would be run ────────────────────────────────────────────────────────

/** Stand-ins for the two ways a program is started, recording instead of starting. */
function recorder() {
  const ran = [];
  return {
    ran,
    run: (file, args, options, done) => { ran.push({ file, args, options }); done(null); },
    runScript: async (script, args, timeout) => { ran.push({ script, args, timeout }); return { ok: true }; },
  };
}

test('opening the tab runs one program with the address as one argument, on every system', async () => {
  const url = dashboardUrl(3030);
  const windows = recorder();
  await openExternalPath(url, undefined, { platform: 'win32', ...windows });
  assert.deepEqual(windows.ran, [{ script: DECK_ACTIONS_SCRIPT, args: ['open', url], timeout: 8000 }]);

  const mac = recorder();
  await openExternalPath(url, undefined, { platform: 'darwin', ...mac });
  assert.deepEqual(mac.ran, [{ file: '/usr/bin/open', args: ['--', url], options: { timeout: 8000 } }]);

  const linux = recorder();
  await openExternalPath(url, undefined, { platform: 'linux', ...linux });
  assert.deepEqual(linux.ran, [{ file: 'xdg-open', args: [url], options: { timeout: 8000 } }]);
});

test('a program that fails to start rejects, so the engine can say the tab did not open', async () => {
  const run = (_file, _args, _options, done) => done(new Error('spawn xdg-open ENOENT'));
  await assert.rejects(openExternalPath('http://127.0.0.1:3030/', undefined, { platform: 'linux', run }), /ENOENT/);
});

test('from sign-in to the program that opens the tab, on each system', async () => {
  for (const [platform, program] of [['win32', 'open'], ['darwin', '/usr/bin/open'], ['linux', 'xdg-open']]) {
    const started = recorder();
    const pc = computer({ deps: { open: (url) => openExternalPath(url, undefined, { platform, ...started }) } });
    assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).open, true, platform);
    assert.equal(started.ran.length, 1, platform);
    const { file, args } = started.ran[0];
    assert.equal(file ?? args[0], program);
    assert.equal(args.at(-1), 'http://127.0.0.1:3030/');
  }
});

// ── Whether the switch means anything here ───────────────────────────────────

test('the switch is offered where the engine can tell a sign-in, open a browser, and the app does not start by itself', async () => {
  assert.equal(await signInOpenSupported(INSTALLED, computer().deps), true);
  assert.equal(await signInOpenSupported({ port: 3043 }, computer().deps), false, 'a copy beside the installed engine');
  assert.equal(await signInOpenSupported(INSTALLED, computer({ deps: { backend: null } }).deps), false, 'a system nobody wrote this for');
  assert.equal(await signInOpenSupported(INSTALLED, computer({ backend: { canOpen: () => false } }).deps), false);
  assert.equal(await signInOpenSupported(INSTALLED, computer({ backend: { signIn: async () => null } }).deps), false, 'started by hand');
  assert.equal(await signInOpenSupported(INSTALLED, computer({ backend: { appAtSignIn: async () => true } }).deps), false);
  const broken = computer({ backend: { appAtSignIn: async () => { throw new Error('broken'); } } });
  assert.equal(await signInOpenSupported(INSTALLED, broken.deps), false);
});

test('asking whether the switch is offered changes nothing and opens nothing', async () => {
  const pc = computer();
  await signInOpenSupported(INSTALLED, pc.deps);
  assert.deepEqual(pc.did, ['signIn', 'readSettings', 'appAtSignIn']);
});

// ── The marker on disk ───────────────────────────────────────────────────────

test('the sign-in written down is read back, in a folder that may not exist yet', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'sign-in-seen-'));
  try {
    const file = path.join(folder, 'data', 'sign-in-seen.json');
    assert.equal(await readSeen(file), '', 'a new install');
    await writeSeen('sign-in-1', file);
    assert.equal(await readSeen(file), 'sign-in-1');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { id: 'sign-in-1' }, 'the id and nothing about the person');
    await writeSeen('sign-in-2', file);
    assert.equal(await readSeen(file), 'sign-in-2');
    await writeSeen('x'.repeat(MAX_ID_LENGTH + 50), file);
    assert.equal((await readSeen(file)).length, MAX_ID_LENGTH);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a marker that holds something else reads as no sign-in; one that cannot be read at all as unknown', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'sign-in-seen-'));
  try {
    const file = path.join(folder, 'sign-in-seen.json');
    for (const text of ['', 'not json', '[]', 'null', '{"id":7}', '{"other":"x"}']) {
      writeFileSync(file, text);
      assert.equal(await readSeen(file), '', JSON.stringify(text));
    }
    // A folder where the file should be: the read fails with something other than "not there".
    assert.equal(await readSeen(folder), null);
    await assert.rejects(writeSeen('sign-in-1', path.join(file, 'below-a-file.json')), 'a write that cannot happen rejects');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the dashboard chosen in the browser: the tab opens though the app starts for the widgets', async () => {
  const chose = { autoOpenArmed: true, autoOpenBrowser: true, browserDashboard: true, usageMode: 'widgets' };
  const pc = computer({ backend: { appAtSignIn: async () => true }, deps: { readSettings: async () => chose } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, pc.deps)).open, true);
  assert.deepEqual(pc.opened(), ['open http://127.0.0.1:3030/']);
  assert.equal(await signInOpenSupported(INSTALLED, pc.deps), true, 'the switch is offered in that browser');
  // The dashboard taken back into the app: the app shows it at sign-in, no tab beside it.
  const back = computer({ backend: { appAtSignIn: async () => true }, deps: { readSettings: async () => ({ ...chose, usageMode: 'dashboard' }) } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, back.deps)).why, 'app_shows_it');
  // An update never gets the key: armed long ago and widgets only, the app still keeps the tab closed.
  const old = computer({ backend: { appAtSignIn: async () => true }, deps: { readSettings: async () => ({ ...chose, browserDashboard: undefined }) } });
  assert.equal((await openDashboardAtSignIn(INSTALLED, old.deps)).why, 'app_shows_it');
});

test('opening now: the own address, at once, with the display when the system needs one', async () => {
  const { openDashboardNow } = require('../install/sign-in-open.js');
  const pc = computer();
  assert.deepEqual(await openDashboardNow({ port: 3062 }, pc.deps), { opened: true });
  assert.deepEqual(pc.did, ['open http://127.0.0.1:3062/'], 'no sign-in rule and no settings: it is a click');
  const linux = computer({ backend: { canOpen: () => false, display: async () => ({ DISPLAY: ':0' }) } });
  const seen = [];
  linux.deps.open = async (url, env) => { seen.push([url, env]); };
  assert.deepEqual(await openDashboardNow(INSTALLED, linux.deps), { opened: true });
  assert.deepEqual(seen, [['http://127.0.0.1:3030/', { DISPLAY: ':0' }]]);
  const none = computer({ backend: { canOpen: () => false, display: async () => null } });
  assert.deepEqual(await openDashboardNow(INSTALLED, none.deps), { opened: false, why: 'cannot_open' });
  assert.deepEqual(none.opened(), []);
});
