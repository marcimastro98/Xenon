// tools/paired-launch: the browser check of the installed app's launch (GitHub #164). What can be
// tested without starting an engine or a browser: its flags, the ports it refuses, the stand-in
// for Tailscale (never starts a program), the cut it takes back, and the other site's pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from '../../tools/paired-launch/check.mjs';
import { TLS_NAME, doorEnvironment, reopenDoor, rigPorts } from '../../tools/paired-launch/rig.mjs';
import { launcherHtml } from '../../tools/paired-launch/scenarios.mjs';

const require = createRequire(import.meta.url);
const door = require('../../tools/paired-launch/https-door.cjs');

test('flags: two ports, a base commit, keep', () => {
  assert.deepEqual(parseArgs([]).ports, { plain: 3058, door: 3544 });
  const o = parseArgs(['--port', '3061', '--door-port', '3562', '--base', 'HEAD', '--keep']);
  assert.deepEqual(o.ports, { plain: 3061, door: 3562 });
  assert.equal(o.base, 'HEAD');
  assert.equal(o.keep, true);
  assert.throws(() => parseArgs(['--what']), /usage/);
});

test('the installed app\'s ports are never used, and the two ports differ', () => {
  assert.throws(() => rigPorts(3030, 3544), /3030/);
  assert.throws(() => rigPorts(3058, 3443), /3443/);
  assert.throws(() => rigPorts(3443, 3544), /3443/);
  assert.throws(() => rigPorts(3058, 3058), /different/);
  assert.throws(() => rigPorts('x', 3544));
});

test('the copy runs off the network, under its own folders, with the stand-in loaded', () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'paired-launch-env-'));
  try {
    const env = doorEnvironment({ NODE_OPTIONS: '--max-old-space-size=4096', PATH: 'p' }, folder,
      { plain: 3058, door: 3544 }, { cert: 'c.pem', key: 'k.pem' }, 'door.log');
    assert.equal(env.XENON_PORT, '3058');
    assert.equal(env.XENON_BIND_HOST, '127.0.0.1');
    assert.equal(env.XENON_RIG_NO_NETWORK, '1');
    assert.equal(env.XENON_RIG_HTTPS_DOOR, '1');
    assert.equal(env.XENON_RIG_HTTPS_PORT, '3544');
    assert.equal(env.XENON_RIG_TLS_NAME, TLS_NAME);
    assert.match(env.NODE_OPTIONS, /^--max-old-space-size=4096 --require ".*no-network\.cjs" --require ".*https-door\.cjs"$/);
    assert.ok(env.LOCALAPPDATA.startsWith(folder) && env.TEMP.startsWith(folder) && env.HOME.startsWith(folder));
    assert.ok(env.XENON_RIG_SILENT_FILE.startsWith(folder), 'the switch that silences the door is the copy\'s own file');
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('the HTTPS door\'s cut is taken back in the one file that holds it, or nothing starts', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'paired-launch-cut-'));
  try {
    mkdirSync(path.join(dir, 'paired'));
    const engine = path.join(dir, 'server.js');
    writeFileSync(engine, 'a();\nasync function _syncRemoteHttps() { return;\n  run();\n}\n');
    writeFileSync(path.join(dir, 'paired', 'x.js'), 'b();\n');
    assert.equal(reopenDoor(dir), engine);
    assert.equal(readFileSync(engine, 'utf8'), 'a();\nasync function _syncRemoteHttps() {\n  run();\n}\n');
    assert.throws(() => reopenDoor(dir), /in 0 files/);
    writeFileSync(path.join(dir, 'paired', 'x.js'), 'async function _syncRemoteHttps() { return;\n');
    writeFileSync(engine, 'async function _syncRemoteHttps() { return;\n');
    assert.throws(() => reopenDoor(dir), /in 2 files/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the stand-in answers for Tailscale and never starts the real program', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'paired-launch-ts-'));
  try {
    writeFileSync(path.join(dir, 'c.pem'), 'CERT');
    writeFileSync(path.join(dir, 'k.pem'), 'KEY');
    const env = { XENON_RIG_TLS_NAME: TLS_NAME, XENON_RIG_TLS_CERT: path.join(dir, 'c.pem'), XENON_RIG_TLS_KEY: path.join(dir, 'k.pem') };
    const real = require('../remote-control/tailscale.js');
    const ts = door.standIn(real, env).createTailscale({});
    const status = await ts.getStatus();
    assert.equal(status.dnsName, TLS_NAME);
    assert.equal(status.ip, '127.0.0.1');
    assert.equal(require('../paired/https-readiness.js').readiness(status), 'ready');
    const got = await ts.cert(TLS_NAME, { certFile: path.join(dir, 'out.crt'), keyFile: path.join(dir, 'out.key') });
    assert.equal(got.ok, true);
    assert.equal(readFileSync(path.join(dir, 'out.crt'), 'utf8'), 'CERT');
    assert.equal(readFileSync(path.join(dir, 'out.key'), 'utf8'), 'KEY');
    // Everything else goes to a runner that starts nothing.
    const login = await ts.startLogin().catch((e) => ({ threw: e.message }));
    assert.notEqual(login && login.ok, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the stand-in finds the engine\'s Tailscale module and only that, and moves only port 3443', () => {
  assert.equal(door.isTailscaleModule(path.join('C:', 'copy', 'server', 'remote-control', 'tailscale.js')), true);
  assert.equal(door.isTailscaleModule(path.join('C:', 'copy', 'server', 'remote-control', 'tailscale-exe.js')), false);
  assert.equal(door.isTailscaleModule(path.join('C:', 'copy', 'server', 'tailscale.js')), false);
  assert.equal(door.isTailscaleModule(undefined), false);
  assert.equal(door.doorPort(3443, { XENON_RIG_HTTPS_PORT: '3544' }), 3544);
  assert.equal(door.doorPort(3058, { XENON_RIG_HTTPS_PORT: '3544' }), 3058);
  assert.equal(door.doorPort(3443, {}), 3443);
});

test('a silenced door holds a request unanswered, and answers it once the silence ends', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'paired-launch-silent-'));
  try {
    const silent = path.join(folder, 'door-silent');
    let answered = 0;
    door.whenHeard(silent, () => { answered++; }, 20);
    assert.equal(answered, 1, 'no silence: answered at once');
    writeFileSync(silent, '');
    door.whenHeard(silent, () => { answered++; }, 20);
    await new Promise((done) => setTimeout(done, 120));
    assert.equal(answered, 1, 'held while the PC is silent');
    rmSync(silent);
    await new Promise((done) => setTimeout(done, 120));
    assert.equal(answered, 2, 'answered once it is back');
    door.whenHeard(undefined, () => { answered++; });
    assert.equal(answered, 3, 'a door with no switch always answers');
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('one log line per request: the fetch headers, the status, and whether the cookie came, never its value', () => {
  const line = JSON.parse(door.logLine({
    method: 'GET', url: '/',
    headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', cookie: 'a=1; xenon_device=secret' },
  }, 403));
  assert.deepEqual(line, { method: 'GET', url: '/', status: 403, site: 'cross-site', mode: 'navigate', dest: 'document', origin: '', referer: '', cookie: true });
  assert.ok(!JSON.stringify(line).includes('secret'));
});

test('the other site\'s pages: each way of sending the browser over, the target escaped', () => {
  const to = 'https://xenon-rig.test:3544/?a=1&b="x"<';
  assert.match(launcherHtml('link', to), /<a id="go" href="https:\/\/xenon-rig\.test:3544\/\?a=1&amp;b=&quot;x&quot;&lt;" rel="noreferrer">/);
  assert.match(launcherHtml('link', to), /content="no-referrer"/);
  assert.match(launcherHtml('link-ref', to), /content="unsafe-url"/);
  assert.ok(!launcherHtml('link-ref', to).includes('noreferrer"'));
  assert.match(launcherHtml('frame', to), /<iframe id="go" src="/);
  assert.match(launcherHtml('post', to), /<form method="post" action="/);
  assert.match(launcherHtml('popup', to), /window\.open\("https:\/\/xenon-rig\.test:3544\/\?a=1&b=\\"x\\"</);
  assert.throws(() => launcherHtml('nope', to), /no launcher page/);
});
