'use strict';
// Sends a widget's validated request to a program on this PC (localPorts): first 127.0.0.1, then ::1
// when nothing listens there. Before the request, the listener is asked two things: for Xenon's page,
// because some of Xenon's own GETs change things and a Xenon engine moved to another port
// (XENON_PORT) is not on the refused list; and for a debugger's version answer, because a debugger
// on a port of its own takes commands (local-ports.js). Either stops the request before it is sent.
// The answer is kept for a short while per address.

const http = require('http');
const sdkProxy = require('../sdk-proxy.js');
const { answersAsXenon, answersAsDebugger, DEBUGGER_VERSION_PATH } = require('./local-ports.js');

const PROBE_TIMEOUT_MS = 3000;
const PROBE_TTL_MS = 30000;
const PROBE_BODY_MAX_BYTES = 4096;
const LOCAL_HOSTS = Object.freeze(['127.0.0.1', '[::1]']);

/** @type {Map<string, { refused: boolean, at: number }>} */
const probed = new Map();

function blockedError() {
  const e = /** @type {NodeJS.ErrnoException} */ (new Error('blocked_address'));
  e.code = 'EBLOCKED';
  return e;
}

// One GET on host:port. `judge` reads the answer's headers and the start of its body. A refused
// connection rejects (so the caller can try ::1); a listener that does not speak HTTP is judged on
// nothing (false); one that never answers fails closed.
function ask(host, port, path, judge) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: host.replace(/^\[|\]$/g, ''), port, path, timeout: PROBE_TIMEOUT_MS }, (res) => {
      let body = '';
      const done = () => { res.destroy(); resolve(judge(res.headers, body)); };
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; if (body.length >= PROBE_BODY_MAX_BYTES) done(); });
      res.on('end', done);
      res.on('error', () => resolve(false));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => {
      const code = /** @type {NodeJS.ErrnoException} */ (e).code;
      if (code === 'ECONNREFUSED' || e.message === 'timeout') reject(e);
      else resolve(false);
    });
  });
}

// Whether the listener on host:port must never get a widget's request: a Xenon engine or a debugger.
// `fresh` skips the kept answer: a socket stays open, so it is asked right before connecting.
async function probeRefused(host, port, fresh = false) {
  const key = host + ':' + port;
  const known = probed.get(key);
  if (!fresh && known && Date.now() - known.at < PROBE_TTL_MS) return known.refused;
  const refused = await ask(host, port, '/', (headers) => answersAsXenon(headers))
    || await ask(host, port, DEBUGGER_VERSION_PATH, (_headers, body) => answersAsDebugger(body));
  probed.set(key, { refused, at: Date.now() });
  return refused;
}

/** @param {import('./proxy-request.js').ProxyRequest} request */
async function fetchLocalPort(request, maxBytes) {
  const port = Number(request.localPort);
  for (const host of LOCAL_HOSTS) {
    const url = request.url.replace(/^http:\/\/127\.0\.0\.1:/, `http://${host}:`);
    try {
      if (await probeRefused(host, port)) throw blockedError();
      return await sdkProxy.proxyFetch({ ...request, url, maxBytes, localPort: port });
    } catch (e) {
      const last = host === LOCAL_HOSTS[LOCAL_HOSTS.length - 1];
      if (last || /** @type {NodeJS.ErrnoException} */ (e).code !== 'ECONNREFUSED') throw e;
    }
  }
  throw blockedError();
}

module.exports = { fetchLocalPort, probeRefused, PROBE_TTL_MS };
