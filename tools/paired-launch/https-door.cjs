// Loaded before a side copy of the engine (`node --require`) by check.mjs: it brings up the
// paired-device HTTPS door on this computer without Tailscale. It stands in for the Tailscale
// command (a name, an address and a certificate made for the check; no real `tailscale` is ever
// started), moves the door off port 3443 so a real one can keep it, and writes one line per
// request the door answers, so the check can see what the browser sent and what it got.
//
// Only the check asks for it (XENON_RIG_HTTPS_DOOR=1), so a test can load this file and nothing changes.

const fs = require('node:fs');
const https = require('node:https');
const Module = require('node:module');
const path = require('node:path');

const REAL_DOOR_PORT = 3443;
const TAILSCALE_FILE = path.join('remote-control', 'tailscale.js');

/** @param {string} file a resolved module path @returns {boolean} whether it is the engine's Tailscale module */
function isTailscaleModule(file) {
  return typeof file === 'string' && path.normalize(file).endsWith(path.sep + TAILSCALE_FILE);
}

/** @param {unknown} asked the port the engine listens on @param {Record<string, string | undefined>} env @returns {unknown} */
function doorPort(asked, env) {
  return Number(asked) === REAL_DOOR_PORT && Number(env.XENON_RIG_HTTPS_PORT) > 0 ? Number(env.XENON_RIG_HTTPS_PORT) : asked;
}

/** One line of the request log. Pure, so it is tested. */
function logLine(req, status) {
  const h = req.headers || {};
  return JSON.stringify({
    method: req.method, url: req.url, status,
    site: h['sec-fetch-site'] || '', mode: h['sec-fetch-mode'] || '', dest: h['sec-fetch-dest'] || '',
    origin: h.origin || '', referer: h.referer || '', cookie: /(?:^|;\s*)xenon_device=/.test(String(h.cookie || '')),
  });
}

/** The engine's Tailscale module, answering for an invented tailnet. */
function standIn(real, env) {
  const status = {
    installed: true, running: true, connected: true, backendState: 'Running', ip: '127.0.0.1',
    dnsName: env.XENON_RIG_TLS_NAME, certsEnabled: true, needsOperator: false, authUrl: '',
  };
  const createTailscale = (options = {}) => {
    // An explicit program and a runner that starts nothing: every other call fails as "not there".
    const made = real.createTailscale({ ...options, exe: 'rig-tailscale', runner: { run: async () => ({ code: 1, stdout: '', stderr: 'rig' }) } });
    return {
      ...made,
      getStatus: async () => ({ ...status }),
      cert: async (_name, { certFile, keyFile }) => {
        fs.copyFileSync(env.XENON_RIG_TLS_CERT, certFile);
        fs.copyFileSync(env.XENON_RIG_TLS_KEY, keyFile);
        return { ok: true, reason: '', error: '' };
      },
    };
  };
  return { ...real, createTailscale };
}

/**
 * Runs `answer` now, or, while the file `silent` is there, once it is gone. A PC that is off, or
 * a firewall that drops instead of refusing, answers nothing: the check makes the door hold its
 * requests that way (offline.mjs), then lets them through, as a PC coming back would.
 * @param {string | undefined} silent @param {() => void} answer @param {number} [pollMs]
 */
function whenHeard(silent, answer, pollMs = 200) {
  if (!silent || !fs.existsSync(silent)) return answer();
  const timer = setInterval(() => { if (!fs.existsSync(silent)) { clearInterval(timer); answer(); } }, pollMs);
  return undefined;
}

function install(env) {
  const load = Module._load;
  let wrapped = null;
  Module._load = function loadWithStandIn(request, parent, isMain) {
    const got = load.call(this, request, parent, isMain);
    let file = '';
    try { file = Module._resolveFilename(request, parent, isMain); } catch { return got; }
    if (!isTailscaleModule(file)) return got;
    wrapped = wrapped || standIn(got, env);
    return wrapped;
  };
  const createServer = https.createServer;
  https.createServer = function createLoggedServer(options, handler) {
    const logged = (req, res) => {
      res.once('finish', () => { try { fs.appendFileSync(env.XENON_RIG_HTTPS_LOG, logLine(req, res.statusCode) + '\n'); } catch { /* the check reads what it can */ } });
      return whenHeard(env.XENON_RIG_SILENT_FILE, () => handler(req, res));
    };
    const server = createServer.call(this, options, logged);
    const listen = server.listen;
    server.listen = function listenOnRigPort(port, ...rest) { return listen.call(this, doorPort(port, env), ...rest); };
    return server;
  };
}

if (process.env.XENON_RIG_HTTPS_DOOR === '1') install(process.env);

module.exports = { isTailscaleModule, doorPort, logLine, standIn, whenHeard, REAL_DOOR_PORT };
