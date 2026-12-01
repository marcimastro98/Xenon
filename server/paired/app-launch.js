'use strict';
// The installed app's launch on Android (GitHub #164).
//
// Chrome on Android opens an installed web app (a WebAPK) from its home-screen icon as a
// navigation that came from ANOTHER site: `GET /` with `Sec-Fetch-Site: cross-site`,
// `Sec-Fetch-Mode: navigate`, no Origin and no Referer. Once the service worker is in, it
// re-sends that navigation itself, with `Sec-Fetch-Dest: empty`. The gate refuses anything
// cross-site on the HTTPS door, and the pairing cookie is `SameSite=Strict`, so the launch
// carries no cookie anyway: the installed app could only ever show "Opened from somewhere else".
//
// That shape is also what any website can produce, by sending its own tab or a popup to the
// dashboard. So the gate never answers it with the dashboard, cookie or not. It answers with
// the usual refusal page, plus a script that sends the page on to `/` only when it is running
// as the installed app (`display-mode` is anything but `browser`). A website's navigation
// lands in a browser tab, where the refusal stays exactly as before. The forward starts on our
// own page, so it is same-origin, carries the cookie, and goes through the whole gate again.
// The target is always the bare `/`: no query, no fragment, nothing from the request.
//
// What this still allows: something that can open the installed app (a link the system hands
// to it) opens it at its start page, which tapping the icon does too.
const crypto = require('node:crypto');

// Where the launch shape is honoured. Fetch Metadata only reaches a secure origin, and only a
// secure origin can be installed, so the plain-HTTP door never sees this.
const LAUNCH_DESTS = ['document', 'empty'];
const STAMP_KEY = 'xenon-app-launch';
// Two passes through this page in this long, with no dashboard in between, means the forward
// came back here: it stops, rather than reload for ever (pwa.js clears the stamp).
const LOOP_MS = 10000;

// The headers the gate reads, named the way gateDecision() takes them.
function gateHeaders(headers) {
  const h = headers || {};
  return {
    origin: h.origin,
    referer: h.referer,
    fetchSite: h['sec-fetch-site'],
    fetchMode: h['sec-fetch-mode'],
    fetchDest: h['sec-fetch-dest'],
  };
}

const lower = (v) => String(v || '').trim().toLowerCase();

/** True for exactly the launch of the installed app, as described above. */
function isAppLaunch(o) {
  const i = o || {};
  return i.secure === true
    && String(i.method || '').toUpperCase() === 'GET'
    && i.pathname === '/'
    && lower(i.fetchSite) === 'cross-site'
    && lower(i.fetchMode) === 'navigate'
    && LAUNCH_DESTS.includes(lower(i.fetchDest))
    && !i.origin
    && !i.referer;
}

// Runs first in <head>. Any failure leaves the refusal on screen.
const FORWARD = '(function(){try{'
  + 'if(matchMedia("(display-mode: browser)").matches)return;'
  + `var k=${JSON.stringify(STAMP_KEY)},n=Date.now(),s=sessionStorage;`
  + `if(n-Number(s.getItem(k)||0)<${LOOP_MS})return;`
  + 's.setItem(k,String(n));'
  + 'document.documentElement.style.visibility="hidden";'
  + 'location.replace("/");'
  + '}catch(e){}})();';

const MARK = '<meta charset="utf-8">';
const REASON = 'bad_fetch_site';
const hashOf = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const inlineHashes = (html, tag) => [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => hashOf(m[1]));

let built = null;

/** The launch page built from the refusal page, or null if that page no longer has the
 *  shape this expects (then the caller sends the plain refusal). */
function launchPage(denyHtml) {
  if (built && built.from === denyHtml) return built;
  const deny = String(denyHtml || '');
  if (deny.split(MARK).length !== 2 || !deny.includes('__REASON__')) return null;
  const html = deny.replace(MARK, `${MARK}<script>${FORWARD}</script>`).replace(/__REASON__/g, REASON);
  const csp = [
    "default-src 'none'",
    `script-src ${inlineHashes(html, 'script').join(' ')}`,
    `style-src ${inlineHashes(html, 'style').join(' ')}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  built = { from: denyHtml, html, csp };
  return built;
}

/** Answers the launch. Always null, like the gate's other answers. */
function sendAppLaunch(res, denyHtml) {
  const page = launchPage(denyHtml);
  if (!page) {
    res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(String(denyHtml || '').replace(/__REASON__/g, REASON));
    return null;
  }
  // The refusal's own status. Never a 2xx, which sw.js would keep as the offline dashboard.
  res.writeHead(403, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': page.csp,
    // A website that opened this page in a popup keeps no handle on it.
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(page.html);
  return null;
}

module.exports = { gateHeaders, isAppLaunch, launchPage, sendAppLaunch, FORWARD, STAMP_KEY, LOOP_MS };
