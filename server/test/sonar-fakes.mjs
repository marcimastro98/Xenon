// A fake SteelSeries GG and a fake Sonar on loopback, for the Sonar tests. They answer as GG 125
// and its Sonar did when measured (.claude/plans/2026-12-15-sonar.md): GG over HTTPS with a
// certificate it made itself, Sonar over plain HTTP on a port that changes at every start, each
// volume route live only in its own mode, a write in the wrong mode a 500, a write Sonar did not
// apply a 200 with `devices: {}`, a volume outside 0..1 ignored, a chat mix outside -1..1 a 400,
// and the classic master scaling the channels it reports.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

// ── a self-signed certificate, made here (no openssl, no key committed) ────────────────────────

function der(tag, body) {
  const len = body.length;
  const head = len < 0x80 ? [len] : len < 0x100 ? [0x81, len] : [0x82, len >> 8, len & 0xff];
  return Buffer.concat([Buffer.from([tag, ...head]), body]);
}
const seq = (...parts) => der(0x30, Buffer.concat(parts));
const oid = (bytes) => der(0x06, Buffer.from(bytes));
const ECDSA_SHA256 = seq(oid([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]));
const name = (cn) => seq(der(0x31, seq(oid([0x55, 0x04, 0x03]), der(0x0c, Buffer.from(cn)))));
const utcTime = (date) => der(0x17, Buffer.from(date.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const pem = (label, buf) => `-----BEGIN ${label}-----\n${buf.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

// An X.509 v1 certificate for CN=localhost on a fresh P-256 key, signed by itself, as GG's is.
export function selfSignedCert() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const now = Date.now();
  const tbs = seq(
    der(0x02, Buffer.from([0x01])),
    ECDSA_SHA256,
    name('localhost'),
    seq(utcTime(new Date(now - 86400000)), utcTime(new Date(now + 86400000))),
    name('localhost'),
    publicKey.export({ type: 'spki', format: 'der' }),
  );
  const signature = crypto.sign('sha256', tbs, privateKey);
  const cert = seq(tbs, ECDSA_SHA256, der(0x03, Buffer.concat([Buffer.from([0]), signature])));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: pem('CERTIFICATE', cert) };
}

// ── fake Sonar ────────────────────────────────────────────────────────────────────────────────

const ROLES = ['game', 'chatRender', 'media', 'aux', 'chatCapture'];
const RENDER = new Set(['game', 'chatRender', 'media', 'aux']);
const pair = (volume) => ({ volume, muted: false });

function freshMixer() {
  return {
    mode: 'classic',
    // classic: what Sonar keeps per channel BEFORE the master; it reports raw × master.
    classic: { master: pair(1), ...Object.fromEntries(ROLES.map((r) => [r, pair(0.5)])) },
    stream: Object.fromEntries(['monitoring', 'streaming'].map((mix) => [mix, { master: pair(1), ...Object.fromEntries(ROLES.map((r) => [r, pair(0.5)])) }])),
    chatMix: { balance: 0, state: 'enabled', id: 'chatMix' },
    devicesOff: false, // Sonar's virtual devices disabled (e.g. started inside Remote Desktop)
    modeLies: false,   // GET /mode answers the other mode (a switch between two reads)
  };
}

function classicReported(m, role) {
  const master = m.classic.master;
  const raw = m.classic[role];
  return { volume: Math.min(1, raw.volume * master.volume), muted: raw.muted || (master.muted && RENDER.has(role)) };
}

function classicVolumes(m) {
  return {
    masters: { classic: { ...m.classic.master } },
    devices: Object.fromEntries(ROLES.map((r) => [r, { classic: classicReported(m, r) }])),
  };
}

function streamVolumes(m) {
  const of = (key) => ({ streaming: { ...m.stream.streaming[key] }, monitoring: { ...m.stream.monitoring[key] } });
  return { masters: { stream: of('master') }, devices: Object.fromEntries(ROLES.map((r) => [r, { stream: of(r) }])) };
}

function classicWrite(m, role, what, raw) {
  const key = role.toLowerCase() === 'master' ? 'master' : role;
  if (key !== 'master' && !ROLES.includes(key)) return [400, { error: 'Request validation error: role' }];
  if (m.devicesOff && key !== 'master') return [200, { masters: { classic: { ...m.classic.master } }, devices: {} }];
  const target = m.classic[key];
  if (what === 'Volume') {
    const v = Number(raw);
    if (v >= 0 && v <= 1) {
      if (key === 'master') target.volume = v;
      else target.volume = m.classic.master.volume > 0 ? Math.min(1, v / m.classic.master.volume) : v;
    }
  } else {
    target.muted = raw === 'true';
    if (key !== 'master' && raw === 'false') m.classic.master.muted = false;
  }
  const devices = key === 'master' ? Object.fromEntries(ROLES.map((r) => [r, { classic: classicReported(m, r) }])) : { [key]: { classic: classicReported(m, key) } };
  return [200, { masters: { classic: { ...m.classic.master } }, devices }];
}

function streamWrite(m, mix, role, what, raw) {
  if (!m.stream[mix] || (role !== 'master' && !ROLES.includes(role))) return [400, { error: 'Request validation error: role' }];
  if (m.devicesOff && role !== 'master') return [200, { masters: {}, devices: {} }];
  const target = m.stream[mix][role];
  if (what === 'volume') { const v = Number(raw); if (v >= 0 && v <= 1) target.volume = v; } else target.muted = raw === 'true';
  return [200, role === 'master' ? { masters: { stream: { [mix]: { ...target } } }, devices: {} } : { masters: {}, devices: { [role]: { stream: { [mix]: { ...target } } } } }];
}

function route(m, method, url) {
  const u = new URL(url, 'http://x');
  const p = u.pathname;
  const wrongMode = [500, { error: 'Cannot be called in current mode' }];
  if (method === 'GET' && p === '/mode') return [200, m.modeLies ? (m.mode === 'stream' ? 'classic' : 'stream') : m.mode];
  if (method === 'PUT' && /^\/mode\/(classic|stream)$/.test(p)) { m.mode = p.split('/')[2]; return [200, m.mode]; }
  if (method === 'GET' && p === '/volumeSettings/classic') return m.mode === 'classic' ? [200, classicVolumes(m)] : wrongMode;
  if (method === 'GET' && p === '/volumeSettings/streamer') return m.mode === 'stream' ? [200, streamVolumes(m)] : wrongMode;
  let hit = /^\/volumeSettings\/classic\/([A-Za-z]+)\/(Volume|Mute)\/([^/]+)$/.exec(p);
  if (method === 'PUT' && hit) return m.mode === 'classic' ? classicWrite(m, hit[1], hit[2], hit[3]) : wrongMode;
  hit = /^\/volumeSettings\/streamer\/([a-z]+)\/([A-Za-z]+)\/(volume|isMuted)\/([^/]+)$/.exec(p);
  if (method === 'PUT' && hit) return m.mode === 'stream' ? streamWrite(m, hit[1], hit[2], hit[3], hit[4]) : wrongMode;
  if (method === 'GET' && p === '/v1/chatMix') return [200, { ...m.chatMix }];
  if (method === 'PUT' && p === '/v1/chatMix') {
    const b = Number(u.searchParams.get('balance'));
    if (!(b >= -1 && b <= 1)) return [400, { error: 'Request validation error: balance' }];
    m.chatMix.balance = b;
    return [200, { ...m.chatMix }];
  }
  return [404, { error: 'not found' }];
}

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const shut = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); });

// Sonar's web server. `restart()` comes back on a new port, as Sonar does.
export async function startFakeSonar() {
  const mixer = freshMixer();
  const calls = [];
  const make = () => http.createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const [status, body] = route(mixer, req.method, req.url);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  let server = make();
  const sonar = { mixer, calls, port: await listen(server) };
  sonar.restart = async () => { await shut(server); server = make(); sonar.port = await listen(server); };
  sonar.stop = () => shut(server);
  return sonar;
}

// GG's HTTPS server, answering /subApps with Sonar's state and address.
export async function startFakeGg(sonarInfo) {
  const { key, cert } = selfSignedCert();
  const seen = [];
  const server = https.createServer({ key, cert }, (req, res) => {
    seen.push(req.url);
    if (req.url !== '/subApps') { res.writeHead(404).end(); return; }
    const s = sonarInfo();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ subApps: { sonar: s } }));
  });
  const port = await listen(server);
  return { port, seen, stop: () => shut(server) };
}

// What GG says about a running Sonar on `port`, or a stopped one.
export const sonarRunning = (port, host = '127.0.0.1') => ({ isEnabled: true, isReady: true, isRunning: true, metadata: { webServerAddress: `http://${host}:${port}` } });
export const sonarStopped = () => ({ isEnabled: true, isReady: false, isRunning: false, metadata: null });

// coreProps.json in a folder of its own, naming GG's address.
export function writeCoreProps(address) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-sonar-'));
  const file = path.join(dir, 'coreProps.json');
  fs.writeFileSync(file, JSON.stringify({ ggEncryptedAddress: address, encryptedAddress: '127.0.0.1:1' }));
  return { file, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// A port nothing listens on: listen, read the port, close.
export async function deadPort() {
  const server = http.createServer();
  const port = await listen(server);
  await shut(server);
  return port;
}

// The fake GG, the fake Sonar and the coreProps that point at them, started together.
export async function startRig() {
  const sonar = await startFakeSonar();
  const ggState = { info: () => sonarRunning(sonar.port) };
  const gg = await startFakeGg(() => ggState.info());
  const props = writeCoreProps(`127.0.0.1:${gg.port}`);
  return {
    sonar, gg, ggState, file: props.file,
    async stop() { await sonar.stop(); await gg.stop(); props.remove(); },
  };
}
