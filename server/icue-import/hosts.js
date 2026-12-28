'use strict';
// The addresses an iCUE widget may reach, as Xenon's fetch proxy takes them (manifest `hosts`, exact
// names). iCUE grants a domain (`{ "type": "url", "domain": "open-meteo.com" }`) and the widget then
// calls its subdomains (api.open-meteo.com, geocoding-api.open-meteo.com); a domain it does not grant,
// iCUE asks the person about at the first call (permissions.md, "Runtime permission requests"). So the
// names come from the widget's own scripts, and Xenon asks about all of them before the widget starts.
// A grant of any address, a port or a private address is left out and reported: the proxy cannot offer it.
// A grant of this PC with a port (`{ "type": "url", "domain": "localhost", "port": 8111 }`) is a program
// on this PC: it becomes `localPorts`, unless the port is one Xenon refuses.

const { normalizeProxyHost } = require('../widget-sdk/proxy-request.js');
const { localPortRefusal, MAX_LOCAL_PORTS } = require('../widget-sdk/local-ports.js');

const MAX_HOSTS = 8;   // widget-sdk/manifest-limits.js
const TEXT_RE = /\.(m?js|html?|json)$/i;
const URL_HOST_RE = /https?:\/\/([a-z0-9][a-z0-9.-]*[a-z0-9])(?=[/:?#'"`\s)]|$)/gi;
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const THIS_PC = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const domainOf = (p) => (typeof p.domain === 'string' ? p.domain.trim().toLowerCase() : '');

/** @param {unknown} permissions iCUE manifest `permissions` */
function grantedDomains(permissions, report) {
  const out = [];
  for (const p of Array.isArray(permissions) ? permissions : []) {
    if (p?.type !== 'url') continue;
    const domain = domainOf(p);
    if (THIS_PC.has(domain)) continue;   // localPortsOf
    if (DOMAIN_RE.test(domain) && normalizeProxyHost(domain) === domain) out.push(domain);
    else report.network.push(domain || 'any');
  }
  return out;
}

const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);
// Names in code that are never called: the SVG and XHTML namespaces.
const NOT_NETWORK = new Set(['www.w3.org']);
// A page's scripts only: its links and markup name sites the widget opens, not ones it calls.
const SCRIPT_RE = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
const codeOf = (f) => {
  const text = f.bytes.toString('utf8');
  return /\.html?$/i.test(f.path) ? [...text.matchAll(SCRIPT_RE)].map((m) => m[1]).join('\n') : text;
};

/**
 * @param {unknown} permissions
 * @param {Array<{ path: string, bytes: Buffer }>} files the widget's own files
 * @param {{ network: string[] }} report what could not be granted
 * @returns {string[]}
 */
function hostsOf(permissions, files, report) {
  const domains = grantedDomains(permissions, report);
  const found = new Set();
  for (const f of files) {
    if (!TEXT_RE.test(f.path)) continue;
    for (const m of codeOf(f).matchAll(URL_HOST_RE)) {
      const host = m[1].toLowerCase();
      // A name the proxy would refuse is left out, not a reason to refuse the whole widget.
      if (!NOT_NETWORK.has(host) && normalizeProxyHost(host) === host) found.add(host);
    }
  }
  // A granted domain the code never names is still the one the widget asked for.
  for (const d of domains) if (![...found].some((h) => under(h, d))) found.add(d);
  const hosts = [...found].sort();
  if (hosts.length > MAX_HOSTS) report.network.push(...hosts.slice(MAX_HOSTS));
  return hosts.slice(0, MAX_HOSTS);
}

/** @param {unknown} permissions iCUE manifest `permissions` @returns {number[]} */
function localPortsOf(permissions, report) {
  const out = [];
  for (const p of Array.isArray(permissions) ? permissions : []) {
    if (p?.type !== 'url' || !THIS_PC.has(domainOf(p))) continue;
    const port = typeof p.port === 'string' ? Number(p.port) : p.port;
    if (localPortRefusal(port) === '' && out.length < MAX_LOCAL_PORTS) { if (!out.includes(port)) out.push(port); }
    else report.network.push(Number.isInteger(port) ? `localhost:${port}` : 'localhost');
  }
  return out;
}

// Whether its own code opens a socket. iCUE let it reach that program its own way, and a program that
// turns web pages away would turn away its Xenon copy too: the import then asks to connect as an app.
function opensSocket(files) {
  return files.some((f) => TEXT_RE.test(f.path) && /\bnew\s+(?:(?:window|self|globalThis)\.)?WebSocket\b/.test(codeOf(f)));
}

module.exports = { opensSocket, hostsOf, localPortsOf };
