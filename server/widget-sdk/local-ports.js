'use strict';
// localPorts: the ports of a program on this PC a widget may read through the host (War Thunder's
// telemetry on 8111, a music server a widget's author ships). Only a number: the host is always this
// PC, never a name, so nothing here can be pointed at the LAN or rebound by DNS. Checked at install
// and again before every request.

const { PORT } = require('../engine/port.js');

const MAX_LOCAL_PORTS = 4;
const MIN_LOCAL_PORT = 1024;
const MAX_PORT = 65535;

// Listeners where one plain request can take over the machine: Docker's API (2375/2376), adb
// (5037), WinRM (5985/5986), Chrome/Edge DevTools (9222) and the Node inspector (9229).
const DANGEROUS_LOCAL_PORTS = Object.freeze([2375, 2376, 5037, 5985, 5986, 9222, 9229]);
// Xenon's own doors: the port this engine listens on, and the usual engine and HTTPS ports even when
// this copy runs elsewhere (XENON_PORT), since the installed engine may still be listening there.
const XENON_PORTS = Object.freeze([...new Set([PORT, 3030, 3443])]);

// A listener that answers with Xenon's own page policy is a Xenon engine, on whatever port it was
// moved to: server.js sends this directive on every answer (pinned by sdk-local-ports.test.mjs).
const XENON_FRAME_ANCESTORS = "frame-ancestors 'self' file: qrc:";

// A debugger (Chrome/Edge DevTools, the Node inspector, Firefox's remote agent) on a port of its own
// choosing would take commands over a socket, so the port list alone cannot keep it out. Its paths
// are refused, and a listener that answers /json/version the way they do is refused whole.
const DEBUGGER_PATH_RE = /^\/(?:json|devtools)(?:\/|$)/i;
const DEBUGGER_VERSION_PATH = '/json/version';
const DEBUGGER_FIELDS = Object.freeze(['Protocol-Version', 'webSocketDebuggerUrl', 'V8-Version']);

function isPortNumber(value) {
  return Number.isInteger(value) && value >= MIN_LOCAL_PORT && value <= MAX_PORT;
}

// Why a port may not be read, or '' when it may.
function localPortRefusal(port) {
  if (!isPortNumber(port)) return 'bad_port';
  if (XENON_PORTS.includes(port)) return 'xenon_port';
  if (DANGEROUS_LOCAL_PORTS.includes(port)) return 'dangerous_port';
  return '';
}

// The manifest's `localPorts`. Any bad or refused entry rejects the whole manifest, as `hosts` does:
// a widget that silently loses its data source is worse than one its author is told to fix.
function normalizeLocalPorts(raw) {
  if (raw == null) return { ok: true, ports: [] };
  if (!Array.isArray(raw) || raw.length > MAX_LOCAL_PORTS) return { ok: false, reason: 'bad_local_ports' };
  const ports = [];
  for (const item of raw) {
    const refusal = localPortRefusal(item);
    if (refusal === 'bad_port') return { ok: false, reason: 'bad_local_ports' };
    if (refusal) return { ok: false, reason: 'refused_local_port' };
    if (!ports.includes(item)) ports.push(item);
  }
  return { ok: true, ports };
}

// A path as a listener may read it: percent-decoded, `\` and repeated slashes as one `/`; null when it
// does not decode.
function plainPath(path) {
  try { return decodeURIComponent(String(path || '').split(/[?#]/)[0]).replace(/[\\/]+/g, '/'); } catch { return null; }
}

// A path that does not decode, or climbs with `.` or `..`, is refused too: no program needs one.
/** @param {string} path the request's path and query */
function debuggerPath(path) {
  const plain = plainPath(path);
  if (plain === null) return true;
  return DEBUGGER_PATH_RE.test(plain) || /\/\.{1,2}(?:\/|$)/.test(plain);
}

// Where a browser under test takes commands over a socket (WebDriver BiDi, Firefox's remote agent). It
// turns away an unknown web origin by itself, so it is refused here only to a socket that carries none.
// `/wd/hub` is where Selenium's older servers put the same paths.
const BROWSER_CONTROL_PATH_RE = /^(?:\/wd\/hub)?\/session(?:\/|$)/i;

/** @param {string} path the request's path and query */
function browserControlPath(path) {
  return BROWSER_CONTROL_PATH_RE.test(plainPath(path) ?? '/session');
}

/** @param {string} body what the listener answered on DEBUGGER_VERSION_PATH */
function answersAsDebugger(body) {
  let parsed;
  try { parsed = JSON.parse(body); } catch { return false; }
  return !!parsed && typeof parsed === 'object' && DEBUGGER_FIELDS.some((f) => f in parsed);
}

/** @param {import('http').IncomingHttpHeaders} headers */
function answersAsXenon(headers) {
  const csp = headers?.['content-security-policy'];
  return String(csp || '').includes(XENON_FRAME_ANCESTORS);
}

module.exports = {
  MAX_LOCAL_PORTS, MIN_LOCAL_PORT, DANGEROUS_LOCAL_PORTS, XENON_PORTS, XENON_FRAME_ANCESTORS,
  DEBUGGER_VERSION_PATH, localPortRefusal, normalizeLocalPorts, answersAsXenon, answersAsDebugger, debuggerPath, browserControlPath,
};
