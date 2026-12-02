// The side copy check.mjs opens in a browser: this checkout's engine, built by
// tools/restructure/side-copy.mjs with everything that would act on the PC cut out, then with
// the paired-device HTTPS door put back. The door comes up on 127.0.0.1 under an invented name
// (https-door.cjs stands in for Tailscale), the engine cannot reach the network (no-network.cjs),
// and paired access starts switched on. Nothing of the installed app is touched.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createConnection } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { endWithProcess } from '../ci/engine-rig.mjs';
import { ownFolders } from '../ci/own-folders.mjs';
import { engineFiles } from '../restructure/side-copy-cuts.mjs';
import { build, sidePort } from '../restructure/side-copy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
export const TLS_NAME = 'xenon-rig.test';
const REAL_DOOR_PORT = 3443;
// side-copy.mjs cuts the door out, since a copy would ask the real Tailscale for a certificate.
// Here https-door.cjs answers for Tailscale, so the cut is taken back, in the one file that holds it.
const DOOR_CUT = { cut: 'async function _syncRemoteHttps() { return;', whole: 'async function _syncRemoteHttps() {' };
const BOOT_LIMIT_MS = 90_000;
const POLL_MS = 400;

/** @returns {{ plain: number, door: number }} two different ports, neither the installed app's */
export function rigPorts(plain, door) {
  const ports = { plain: sidePort(plain), door: sidePort(door) };
  if (ports.door === REAL_DOOR_PORT || ports.plain === REAL_DOOR_PORT) throw new Error(`port ${REAL_DOOR_PORT} is the installed app's HTTPS door: pick another`);
  if (ports.plain === ports.door) throw new Error('the copy and its HTTPS door need two different ports');
  return ports;
}

/** Takes the door's cut back in a built copy. @param {string} serverDir @returns {string} the file changed */
export function reopenDoor(serverDir) {
  const holders = engineFiles(serverDir).filter((file) => readFileSync(file, 'utf8').includes(DOOR_CUT.cut));
  if (holders.length !== 1) throw new Error(`the HTTPS door's cut is in ${holders.length} files of the copy, it must be in one`);
  const text = readFileSync(holders[0], 'utf8');
  if (text.split(DOOR_CUT.cut).length !== 2) throw new Error('the HTTPS door\'s cut is there more than once');
  writeFileSync(holders[0], text.replace(DOOR_CUT.cut, () => DOOR_CUT.whole));
  return holders[0];
}

/** A two-day certificate for the invented name, and the hash Chromium is told to trust. */
export function makeCert(dir, name = TLS_NAME) {
  const key = path.join(dir, 'door-key.pem');
  const cert = path.join(dir, 'door-cert.pem');
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', cert,
    '-subj', `/CN=${name}`, '-addext', `subjectAltName=DNS:${name}`], { windowsHide: true, encoding: 'utf8' });
  if (made.error || made.status !== 0) throw new Error(`openssl could not make the door's certificate (on Windows run this from Git Bash): ${made.error?.message || made.stderr}`);
  const der = new crypto.X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' });
  return { key, cert, spki: crypto.createHash('sha256').update(der).digest('base64') };
}

/** The environment the copy runs in. Pure, so it is tested. */
export function doorEnvironment(base, folder, ports, cert, log) {
  const preloads = [path.join(REPO, 'tools', 'ci', 'no-network.cjs'), path.join(HERE, 'https-door.cjs')]
    .map((file) => `--require "${file.replaceAll('\\', '/')}"`);
  return {
    ...base, ...ownFolders(folder),
    XENON_PORT: String(ports.plain), XENON_BIND_HOST: '127.0.0.1', NODE_PATH: path.join(REPO, 'node_modules'),
    XENON_RIG_NO_NETWORK: '1', XENON_RIG_HTTPS_DOOR: '1', XENON_RIG_TLS_NAME: TLS_NAME,
    XENON_RIG_TLS_CERT: cert.cert, XENON_RIG_TLS_KEY: cert.key, XENON_RIG_HTTPS_PORT: String(ports.door), XENON_RIG_HTTPS_LOG: log,
    XENON_RIG_SILENT_FILE: path.join(folder, 'door-silent'),
    NODE_OPTIONS: [base.NODE_OPTIONS, ...preloads].filter(Boolean).join(' '),
  };
}

const busy = (port) => new Promise((done) => {
  const probe = createConnection({ host: '127.0.0.1', port });
  probe.once('connect', () => { probe.destroy(); done(true); });
  probe.once('error', () => done(false));
});

/** One request; `tls` sends it to the door under its name. Resolves null when nothing answers. */
export function ask({ port, tls = null, method = 'GET', pathname = '/', headers = {}, body }) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const sent = { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(data)) } : {}), ...headers };
    const options = { host: '127.0.0.1', port, method, path: pathname, headers: sent };
    const lib = tls ? https : http;
    const req = lib.request(tls ? { ...options, servername: TLS_NAME, ca: readFileSync(tls) } : options, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on('error', () => resolve(null));
    req.end(data ?? undefined);
  });
}

// Only the process started here and what it started itself.
function stopTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }
}

async function until(check, child, what) {
  const end = Date.now() + BOOT_LIMIT_MS;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`the copy ended while waiting for ${what}`);
    if (await check()) return;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  throw new Error(`no ${what} after ${BOOT_LIMIT_MS / 1000} s`);
}

/** Builds, starts and waits for the copy and its door. @returns {Promise<object>} the running rig; always call stop() */
/** @param {{ ports: { plain: number, door: number }, keep?: boolean, base?: string }} o `base`: server/ as at that commit */
export async function startCopy({ ports, keep = false, base }) {
  for (const port of [ports.plain, ports.door]) if (await busy(port)) throw new Error(`port ${port} is in use: pick another one, and leave that server alone`);
  const folder = mkdtempSync(path.join(os.tmpdir(), 'xenon-paired-launch-'));
  const serverDir = path.join(folder, 'server');
  let child = null;
  let unwatch = () => {};
  const stop = async () => {
    stopTree(child);
    unwatch();
    await new Promise((done) => setTimeout(done, 800));
    if (!keep) { try { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ } }
  };
  try {
    await build(folder, ports.plain, base);
    reopenDoor(serverDir);
    writeFileSync(path.join(serverDir, 'data', 'settings.json'), JSON.stringify({ remoteAccess: { enabled: true, https: true } }));
    const cert = makeCert(folder);
    const log = path.join(folder, 'door.log');
    writeFileSync(log, '');
    const out = openSync(path.join(folder, 'server.log'), 'a');
    child = spawn(process.execPath, [path.join(serverDir, 'server.js')], {
      cwd: serverDir, env: doorEnvironment(process.env, folder, ports, cert, log), stdio: ['ignore', out, out],
      windowsHide: true, detached: process.platform !== 'win32',
    });
    closeSync(out);
    unwatch = endWithProcess(() => child);
    await until(async () => !!(await ask({ port: ports.plain, pathname: '/version' })), child, 'answer from the copy');
    await until(async () => !!(await ask({ port: ports.door, tls: cert.cert, pathname: '/manifest.webmanifest', headers: { Host: `${TLS_NAME}:${ports.door}` } })), child, 'HTTPS door');
    const lines = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    return {
      folder, ports, cert, origin: `https://${TLS_NAME}:${ports.door}`, stop,
      /** Requests the door answered, from `from` on. */
      requests: (from = 0) => lines().slice(from),
      mark: () => lines().length,
      plain: (o) => ask({ port: ports.plain, ...o }),
      door: (o) => ask({ port: ports.door, tls: cert.cert, ...o, headers: { Host: `${TLS_NAME}:${ports.door}`, ...(o.headers || {}) } }),
      serverLog: () => { try { return readFileSync(path.join(folder, 'server.log'), 'utf8'); } catch { return ''; } },
      /** The door answers nothing while `on`, like a PC that is off; its held requests go through after. */
      silence: (on) => { const file = path.join(folder, 'door-silent'); if (on) writeFileSync(file, ''); else rmSync(file, { force: true }); },
    };
  } catch (e) {
    let said = '';
    try { said = readFileSync(path.join(folder, 'server.log'), 'utf8').split('\n').slice(-15).join('\n'); } catch { /* not started */ }
    await stop();
    throw new Error(`${e.message}${said ? `\nthe copy said:\n${said}` : ''}`);
  }
}
