'use strict';
// SDK fetch proxy executor — the hardened outbound HTTP client behind
// POST /sdk/fetch. The request has already been validated against the package
// manifest by sdk-widgets.validateProxyRequest(); this module's job is the
// wire-level half: even a hostname that PASSED the allowlist must not be
// allowed to RESOLVE to loopback/link-local (DNS rebinding would otherwise
// tunnel a widget back to the local API the CSP kill-switch exists to block).
// Mirrors the hardened-fetch shape of news.js/stocks.js: timeout, streaming
// size cap, no redirect following (the status + location header are returned
// so the widget can decide).

const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const { embeddedIPv4 } = require('./http/net-guard');
const { localPortRefusal, answersAsXenon } = require('./widget-sdk/local-ports.js');

const PROXY_TIMEOUT_MS = 10000;
const PROXY_DEADLINE_MS = 20000;   // whole request, headers to last byte
// Images (map tiles, cached artwork) keep the 1 MB cap the asset cache's disk
// budget is sized around. Widget API calls get more room: a full scoreboard or
// feed from a public API routinely passes 1 MB, and the fetch gate already caps
// a package at two requests in flight.
const PROXY_MAX_RESPONSE_BYTES = 1024 * 1024;
const PROXY_MAX_FETCH_BYTES = 4 * 1024 * 1024;

// Addresses a proxied request may never CONNECT to, whatever name resolved to
// them: loopback, unspecified, link-local — including their IPv4-mapped-IPv6
// spellings. Private LAN ranges stay reachable (the user approved the host).
function isBlockedAddress(ip) {
  const addr = String(ip == null ? '' : ip).toLowerCase();
  if (addr.startsWith('::ffff:')) {
    // IPv4-mapped IPv6. Node's resolver emits these in dotted form
    // (::ffff:127.0.0.1) while the URL parser rewrites a literal to hex
    // (::ffff:7f00:1); decode either spelling and classify it as IPv4.
    const mapped = net.isIPv6(addr) ? embeddedIPv4(addr) : null;
    if (mapped) return isBlockedV4(mapped);
    return true;
  }
  if (net.isIPv4(addr)) return isBlockedV4(addr);
  if (net.isIPv6(addr)) return addr === '::1' || addr === '::' || /^fe[89ab]/.test(addr);
  return true;   // unparseable → block
}

function isBlockedV4(v4) {
  return /^127\./.test(v4) || /^169\.254\./.test(v4) || v4 === '0.0.0.0';
}

// dns.lookup replacement handed to http(s).request: resolves, then drops every
// blocked address. A name that only resolves to blocked space fails the request.
function guardedLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, { ...options, all: true }, (err, /** @type {import('node:dns').LookupAddress[]} */ addresses) => {
    if (err) return callback(err);
    const safe = (addresses || []).filter(a => !isBlockedAddress(a.address));
    if (!safe.length) {
      const blocked = /** @type {NodeJS.ErrnoException} */ (new Error('blocked_address'));
      blocked.code = 'EBLOCKED';
      return callback(blocked);
    }
    if (options && options.all) return callback(null, safe);
    callback(null, safe[0].address, safe[0].family);
  });
}

// Execute a validated proxy request. Resolves
// { status, contentType, location, buffer } and rejects with Error whose
// .code/.message maps to a client-safe error string in the route handler.
// maxBytes defaults to the image cap; /sdk/fetch passes PROXY_MAX_FETCH_BYTES.
// Node skips the `lookup` hook entirely when the host is an IP literal, so
// http://127.0.0.1/ or http://[::ffff:7f00:1]/ would connect without ever
// meeting guardedLookup. Apply the same rule to the literal here.
function literalHostBlocked(url) {
  let host;
  try { host = new URL(url).hostname; } catch { return true; }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  return net.isIP(host) ? isBlockedAddress(host) : false;
}

function isLocalPortUrl(url, port) {
  let parsed;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(parsed.hostname) && Number(parsed.port) === port
    && localPortRefusal(port) === '';
}

// `localPort` (a program on this PC, widget-sdk/local-ports.js) is the one way past the loopback
// block, and only to that exact port on 127.0.0.1 or ::1; a Xenon engine answering there is refused.
function proxyFetch({ url, method, headers, body, maxBytes = PROXY_MAX_RESPONSE_BYTES, localPort = 0 }) {
  return new Promise((resolve, reject) => {
    let done = false;
    let deadline = null;
    const finish = (fn, arg) => { if (!done) { done = true; clearTimeout(deadline); fn(arg); } };
    if (localPort ? !isLocalPortUrl(url, localPort) : literalHostBlocked(url)) {
      const e = /** @type {NodeJS.ErrnoException} */ (new Error('blocked_address'));
      e.code = 'EBLOCKED';
      return finish(reject, e);
    }
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.request(url, {
      method,
      headers: { 'User-Agent': 'Mozilla/5.0 (Xenon Widget SDK)', ...headers },
      timeout: PROXY_TIMEOUT_MS,
      lookup: guardedLookup,
    }, res => {
      if (localPort && answersAsXenon(res.headers)) { req.destroy(new Error('blocked_address')); return; }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { req.destroy(new Error('response_too_large')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => finish(resolve, {
        status: res.statusCode || 0,
        contentType: String(res.headers['content-type'] || ''),
        location: String(res.headers.location || ''),
        buffer: Buffer.concat(chunks),
      }));
      res.on('error', e => finish(reject, e));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', e => finish(reject, e));
    // `timeout` above only fires after a quiet socket; a server trickling one
    // byte at a time would hold the request (and a fetch-gate slot) forever.
    // This caps the whole exchange.
    deadline = setTimeout(() => req.destroy(new Error('timeout')), PROXY_DEADLINE_MS);
    if (body) req.write(body);
    req.end();
  });
}

// Response bodies with a textual content-type come back as a UTF-8 string;
// everything else is base64 (the widget can build a data: URI from it).
function isTextualContentType(ct) {
  const v = String(ct || '').toLowerCase();
  return v.startsWith('text/')
    || /^application\/(json|xml|javascript|x-www-form-urlencoded)\b/.test(v)
    || v.includes('+json') || v.includes('+xml')
    || v.startsWith('image/svg');
}

module.exports = { proxyFetch, isBlockedAddress, literalHostBlocked, isTextualContentType, guardedLookup, PROXY_MAX_RESPONSE_BYTES, PROXY_MAX_FETCH_BYTES, PROXY_DEADLINE_MS };
