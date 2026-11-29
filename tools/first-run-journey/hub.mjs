// The hub's stand-in for the first-run journey (run.mjs): https on this PC, hatches one invented
// Bit, takes the usage counts and refuses the rest. The engine only speaks https to its hub
// (server/store-supporters/hub-post.js), so the stand-in makes a certificate that lasts two days.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import https from 'node:https';
import path from 'node:path';

const MAX_BODY = 65536;

/** What the stand-in answers: [status, body]. */
export function answer(method, url) {
  if (method === 'POST' && url === '/bit/hatch') {
    return [200, { ok: true, seed: '0123456789abcdef', number: 1284, born: new Date().toISOString(), sig: '' }];
  }
  if (method === 'POST' && url === '/usage') return [200, { ok: true }];
  return [503, { ok: false }];
}

/** A self-signed certificate for 127.0.0.1 in `dir`. @returns {{ key: string, cert: string }} the two files */
export function makeCert(dir) {
  const key = path.join(dir, 'hub-key.pem');
  const cert = path.join(dir, 'hub-cert.pem');
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', cert,
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { windowsHide: true, encoding: 'utf8' });
  if (made.error || made.status !== 0) {
    throw new Error(`openssl could not make the stand-in hub's certificate (on Windows run this from Git Bash): ${made.error?.message || made.stderr}`);
  }
  return { key, cert };
}

/** @returns {Promise<{ port: number, calls: string[], stop: () => Promise<void> }>} on a free port */
export function startHub({ key, cert }) {
  const calls = [];
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    let size = 0;
    req.on('data', (chunk) => { size += chunk.length; if (size > MAX_BODY) req.destroy(); });
    req.on('end', () => {
      const url = String(req.url).split('?')[0];
      calls.push(`${req.method} ${url}`);
      const [status, body] = answer(req.method, url);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
      const stop = () => new Promise((done) => { server.closeAllConnections(); server.close(() => done()); });
      resolve({ port, calls, stop });
    });
  });
}
