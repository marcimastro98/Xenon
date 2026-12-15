'use strict';
// Talking to SteelSeries GG and Sonar on this PC: the only addresses Xenon accepts for them
// (loopback, with a port) and one small, bounded request.

const http = require('node:http');
const https = require('node:https');
const { armDeadline } = require('../http/net-guard.js');

const REQ_TIMEOUT_MS = 1500;
const MAX_BODY_BYTES = 64 * 1024;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1']);

const failure = (code) => Object.assign(new Error(code), { code });

function validPort(text) {
  const port = Number(text);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 0;
}

// GG's own address from coreProps.json, "127.0.0.1:6327" or "[::1]:6327". A name (localhost)
// or any other host is refused: that file could be written by something else, and Xenon must
// never accept a certificate it cannot check for a machine other than this one.
function parseGgAddress(text) {
  const m = /^(?:(127\.0\.0\.1)|\[(::1)\]):(\d{1,5})$/.exec(typeof text === 'string' ? text.trim() : '');
  const port = m ? validPort(m[3]) : 0;
  return port ? { host: m[1] || m[2], port } : null;
}

// Sonar's web server as GG reports it, "http://127.0.0.1:51560". Plain HTTP on loopback with an
// explicit port, no path, no credentials; anything else is not followed.
function parseSonarAddress(text) {
  if (typeof text !== 'string' || text.length > 64) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (u.protocol !== 'http:' || u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== '/')) return null;
  const host = u.hostname === '[::1]' ? '::1' : u.hostname;
  const port = validPort(u.port);
  return LOOPBACK_HOSTS.has(host) && port ? { host, port } : null;
}

function readBody(res, resolve, reject) {
  const chunks = [];
  let size = 0;
  res.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) { res.destroy(); reject(failure('failed')); return; }
    chunks.push(chunk);
  });
  res.on('end', () => {
    let body = null;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON: null */ }
    resolve({ status: res.statusCode || 0, body });
  });
  res.on('error', () => reject(failure('failed')));
}

/**
 * One request to GG or Sonar. Rejects with an Error whose `code` is 'refused' (nothing listens:
 * the app is not running), 'timeout' or 'failed'. Never follows a redirect.
 * @param {{ host: string, port: number }} target an address from parseGgAddress / parseSonarAddress
 * @param {{ tls?: boolean, method?: string, path: string }} what
 * @returns {Promise<{ status: number, body: any }>}
 */
function loopbackRequest(target, { tls = false, method = 'GET', path }) {
  return new Promise((resolve, reject) => {
    if (!target || !LOOPBACK_HOSTS.has(target.host) || !validPort(target.port)) { reject(failure('failed')); return; }
    /** @type {import('node:https').RequestOptions} */
    const options = { host: target.host, port: target.port, method, path, agent: false, headers: { Accept: 'application/json' } };
    if (method !== 'GET') options.headers = { ...options.headers, 'Content-Length': '0' };
    // GG answers over HTTPS with a certificate it made itself. Accepting it is safe only because
    // the host was just checked to be loopback: nothing leaves this PC.
    if (tls) options.rejectUnauthorized = false;
    const onResponse = (res) => readBody(res, resolve, reject);
    const req = tls ? https.request(options, onResponse) : http.request(options, onResponse);
    armDeadline(req, REQ_TIMEOUT_MS);
    req.on('error', (e) => {
      const code = /** @type {any} */ (e).code;
      reject(failure(code === 'ECONNREFUSED' ? 'refused' : (e.message === 'timeout' ? 'timeout' : 'failed')));
    });
    req.end();
  });
}

module.exports = { parseGgAddress, parseSonarAddress, loopbackRequest, REQ_TIMEOUT_MS, MAX_BODY_BYTES };
