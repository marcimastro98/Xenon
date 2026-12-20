'use strict';
// Sends a widget's validated request to a program on this PC (localPorts): first 127.0.0.1, then ::1
// when nothing listens there. Before the request, the listener is asked for Xenon's page, because
// some of Xenon's own GETs change things and a Xenon engine moved to another port (XENON_PORT) is
// not on the refused list: an answer carrying Xenon's page policy stops the request before it is
// sent. The answer is kept for a short while per address.

const http = require('http');
const sdkProxy = require('../sdk-proxy.js');
const { answersAsXenon } = require('./local-ports.js');

const PROBE_TIMEOUT_MS = 3000;
const PROBE_TTL_MS = 30000;
const LOCAL_HOSTS = Object.freeze(['127.0.0.1', '[::1]']);

/** @type {Map<string, { xenon: boolean, at: number }>} */
const probed = new Map();

function blockedError() {
  const e = /** @type {NodeJS.ErrnoException} */ (new Error('blocked_address'));
  e.code = 'EBLOCKED';
  return e;
}

// Whether the listener on host:port is a Xenon engine. A refused connection rejects (so the caller
// can try ::1); a listener that does not speak HTTP is not Xenon; one that never answers fails closed.
// `fresh` skips the kept answer: a socket stays open, so it is asked right before connecting.
function probeIsXenon(host, port, fresh = false) {
  const key = host + ':' + port;
  const known = probed.get(key);
  if (!fresh && known && Date.now() - known.at < PROBE_TTL_MS) return Promise.resolve(known.xenon);
  return new Promise((resolve, reject) => {
    const remember = (xenon) => { probed.set(key, { xenon, at: Date.now() }); resolve(xenon); };
    const req = http.get({ host: host.replace(/^\[|\]$/g, ''), port, path: '/', timeout: PROBE_TIMEOUT_MS }, (res) => {
      remember(answersAsXenon(res.headers));
      res.destroy();
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => {
      const code = /** @type {NodeJS.ErrnoException} */ (e).code;
      if (code === 'ECONNREFUSED' || e.message === 'timeout') reject(e);
      else remember(false);
    });
  });
}

/** @param {import('./proxy-request.js').ProxyRequest} request */
async function fetchLocalPort(request, maxBytes) {
  const port = Number(request.localPort);
  for (const host of LOCAL_HOSTS) {
    const url = request.url.replace(/^http:\/\/127\.0\.0\.1:/, `http://${host}:`);
    try {
      if (await probeIsXenon(host, port)) throw blockedError();
      return await sdkProxy.proxyFetch({ ...request, url, maxBytes, localPort: port });
    } catch (e) {
      const last = host === LOCAL_HOSTS[LOCAL_HOSTS.length - 1];
      if (last || /** @type {NodeJS.ErrnoException} */ (e).code !== 'ECONNREFUSED') throw e;
    }
  }
  throw blockedError();
}

module.exports = { fetchLocalPort, probeIsXenon, PROBE_TTL_MS };
