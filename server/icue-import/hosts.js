'use strict';
// The addresses an iCUE widget may reach, as Xenon's fetch proxy takes them (manifest `hosts`, exact
// names). iCUE grants a domain (`{ "type": "url", "domain": "open-meteo.com" }`) and the widget then
// calls its subdomains (api.open-meteo.com, geocoding-api.open-meteo.com), so the names come from the
// widget's own code, kept only when they fall under a granted domain. A grant of any address, a port
// or a private address is left out and reported: the proxy cannot offer it.

const { normalizeProxyHost } = require('../widget-sdk/proxy-request.js');

const MAX_HOSTS = 8;   // widget-sdk/manifest-limits.js
const TEXT_RE = /\.(m?js|html?|json)$/i;
const URL_HOST_RE = /https?:\/\/([a-z0-9][a-z0-9.-]*[a-z0-9])(?=[/:?#'"`\s)]|$)/gi;
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** @param {unknown} permissions iCUE manifest `permissions` */
function grantedDomains(permissions, report) {
  const out = [];
  for (const p of Array.isArray(permissions) ? permissions : []) {
    if (p?.type !== 'url') continue;
    const domain = typeof p.domain === 'string' ? p.domain.trim().toLowerCase() : '';
    if (DOMAIN_RE.test(domain) && normalizeProxyHost(domain) === domain) out.push(domain);
    else report.network.push(domain || 'any');
  }
  return out;
}

const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);

/**
 * @param {unknown} permissions
 * @param {Array<{ path: string, bytes: Buffer }>} files the widget's own files
 * @param {{ network: string[] }} report what could not be granted
 * @returns {string[]}
 */
function hostsOf(permissions, files, report) {
  const domains = grantedDomains(permissions, report);
  if (!domains.length) return [];
  const found = new Set();
  for (const f of files) {
    if (!TEXT_RE.test(f.path)) continue;
    for (const m of f.bytes.toString('utf8').matchAll(URL_HOST_RE)) {
      const host = m[1].toLowerCase();
      // A name the proxy would refuse is left out, not a reason to refuse the whole widget.
      if (domains.some((d) => under(host, d)) && normalizeProxyHost(host) === host) found.add(host);
    }
  }
  // A granted domain the code never names is still the one the widget asked for.
  for (const d of domains) if (![...found].some((h) => under(h, d))) found.add(d);
  const hosts = [...found].sort();
  if (hosts.length > MAX_HOSTS) report.network.push(...hosts.slice(MAX_HOSTS));
  return hosts.slice(0, MAX_HOSTS);
}

module.exports = { hostsOf };
