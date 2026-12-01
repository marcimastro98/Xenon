// The installed app's launch on Android (GitHub #164): server/paired/app-launch.js.
// The gate lets exactly one cross-site shape through on the HTTPS door, and never to
// the dashboard: to a refusal page that sends ONLY the installed app on to `/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const ra = require('../paired/remote-access.js');
const launch = require('../paired/app-launch.js');

const FQDN = 'desk.tail0000.ts.net';
// What Chrome on Android sends when the home-screen icon opens the installed app.
const LAUNCH = {
  enabled: true, method: 'GET', pathname: '/', hasDevice: true,
  addresses: ['192.168.1.5'], tlsHost: FQDN, secure: true, port: 3443, host: `${FQDN}:3443`,
  fetchSite: 'cross-site', fetchMode: 'navigate', fetchDest: 'document',
};
const gate = (over = {}) => ra.gateDecision({ ...LAUNCH, ...over });

// The refusal page exactly as server.js builds it.
function denyHtml() {
  const src = engineSource();
  const m = src.match(/const _REMOTE_DENY_HTML = (\[[\s\S]*?\n\]\.join\(''\));/);
  assert.ok(m, '_REMOTE_DENY_HTML not found');
  return vm.runInNewContext(m[1]);
}

function fakeRes() {
  const r = { status: 0, headers: {}, body: '' };
  r.writeHead = (status, headers) => { r.status = status; r.headers = headers; };
  r.end = (body) => { r.body = String(body); };
  return r;
}

const hashOf = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const blocks = (html, tag) => [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);

test('the launch of the installed app, and only that, gets the launch page', () => {
  assert.equal(gate(), 'app_launch');
  // Once the service worker is in, it sends the same navigation itself.
  assert.equal(gate({ fetchDest: 'empty' }), 'app_launch');
  // Never the dashboard on that request, paired or not: the forward decides that.
  assert.equal(gate({ hasDevice: false }), 'app_launch');
  assert.equal(gate({ fetchSite: 'CROSS-SITE', fetchMode: 'Navigate', fetchDest: 'Document' }), 'app_launch');
});

test('any other cross-site request keeps the plain refusal', () => {
  const refused = {
    'another path': { pathname: '/settings' },
    'the pairing page': { pathname: '/pair' },
    'the page by its file name': { pathname: '/index.html' },
    'a POST': { method: 'POST' },
    'a HEAD': { method: 'HEAD' },
    'a Referer': { referer: 'https://evil.example/' },
    'a same-origin Referer': { referer: `https://${FQDN}:3443/` },
    'a same-origin Origin': { origin: `https://${FQDN}:3443` },
    'a frame': { fetchDest: 'iframe' },
    'an object': { fetchDest: 'object' },
    'a script': { fetchDest: 'script', fetchMode: 'no-cors' },
    'a fetch': { fetchMode: 'cors', fetchDest: 'empty' },
    'no dest': { fetchDest: undefined },
    'same-site': { fetchSite: 'same-site' },
  };
  for (const [what, over] of Object.entries(refused)) {
    assert.equal(gate(over), 'bad_fetch_site', what);
  }
});

test('the earlier layers still answer first', () => {
  assert.equal(gate({ origin: 'https://evil.example' }), 'bad_origin');
  assert.equal(gate({ origin: 'null' }), 'bad_origin');
  assert.equal(gate({ host: 'evil.example:3443' }), 'forbidden');
  assert.equal(gate({ tlsHost: '' }), 'forbidden');
  assert.notEqual(gate({ enabled: false }), 'app_launch');
});

test('the plain-HTTP door has no launch shape', () => {
  // A secure origin is the only one that can be installed and the only one that
  // carries Fetch Metadata: on the LAN door the same headers stay refused.
  const lan = { secure: false, port: 3030, host: '192.168.1.5:3030' };
  assert.equal(gate(lan), 'bad_fetch_site');
  assert.equal(gate({ ...lan, secure: undefined }), 'bad_fetch_site');
  assert.equal(launch.isAppLaunch({ ...LAUNCH, secure: 'true' }), false);
});

test('ordinary navigations are untouched', () => {
  assert.equal(gate({ fetchSite: 'same-origin', referer: `https://${FQDN}:3443/` }), 'ok');
  assert.equal(gate({ fetchSite: 'none' }), 'ok');
  assert.equal(gate({ fetchSite: 'none', hasDevice: false }), 'redirect_pair');
  assert.equal(gate({ fetchSite: 'same-origin', hasDevice: false }), 'redirect_pair');
});

test('gateHeaders reads what the gate needs and nothing else', () => {
  const got = launch.gateHeaders({
    origin: 'o', referer: 'r', 'sec-fetch-site': 's', 'sec-fetch-mode': 'm', 'sec-fetch-dest': 'd', cookie: 'x',
  });
  assert.deepEqual(got, { origin: 'o', referer: 'r', fetchSite: 's', fetchMode: 'm', fetchDest: 'd' });
  assert.deepEqual(launch.gateHeaders(undefined), {
    origin: undefined, referer: undefined, fetchSite: undefined, fetchMode: undefined, fetchDest: undefined,
  });
});

test('the launch page is the refusal page with the forward first in <head>', () => {
  const deny = denyHtml();
  const page = launch.launchPage(deny);
  assert.ok(page);
  assert.ok(page.html.startsWith(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><script>${launch.FORWARD}</script>`));
  assert.ok(!page.html.includes('__REASON__'));
  assert.match(page.html, /<code>bad_fetch_site<\/code>/);
  assert.match(page.html, /var R="bad_fetch_site"/);
  // The same page on every request: nothing from the request reaches it.
  assert.equal(launch.launchPage(deny), page);
});

test('its CSP allows exactly the page\'s own inline code and nothing else', () => {
  const page = launch.launchPage(denyHtml());
  const scripts = blocks(page.html, 'script');
  const styles = blocks(page.html, 'style');
  assert.equal(scripts.length, 2, 'the forward and the refusal text');
  assert.equal(styles.length, 1);
  const dir = Object.fromEntries(page.csp.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(dir['default-src'], ["'none'"]);
  assert.deepEqual(dir['script-src'], scripts.map(hashOf));
  assert.deepEqual(dir['style-src'], styles.map(hashOf));
  assert.deepEqual(dir['frame-ancestors'], ["'none'"]);
  assert.deepEqual(dir['base-uri'], ["'none'"]);
  assert.deepEqual(dir['form-action'], ["'none'"]);
  assert.ok(!/unsafe-|\*|https?:|data:/.test(page.csp), page.csp);
  // No attribute handlers or inline styles the hashes would not cover.
  assert.ok(!/\son[a-z]+=|\sstyle=/i.test(page.html));
});

test('the forward goes to the bare start page and reads nothing it could be steered by', () => {
  const f = launch.FORWARD;
  assert.equal(f.match(/location\.replace\("\/"\)/g)?.length, 1);
  for (const bad of ['location.href', 'location.assign', 'location.search', 'location.hash', 'location=',
    'referrer', 'window.name', 'opener', 'postMessage', 'URLSearchParams', 'innerHTML', 'eval', 'Function']) {
    assert.ok(!f.includes(bad), bad);
  }
});

test('sendAppLaunch answers 403, uncached, isolated and unframeable', () => {
  const deny = denyHtml();
  const res = fakeRes();
  assert.equal(launch.sendAppLaunch(res, deny), null);
  assert.equal(res.status, 403, 'not a 2xx: sw.js keeps only a 200 as the offline dashboard');
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.equal(res.headers['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(res.headers['Referrer-Policy'], 'same-origin');
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['Content-Security-Policy'], launch.launchPage(deny).csp);
  assert.equal(res.body, launch.launchPage(deny).html);
});

test('a refusal page of another shape falls back to the plain refusal, never to no answer', () => {
  for (const odd of ['<html><body>__REASON__</body></html>', '<meta charset="utf-8"><meta charset="utf-8">__REASON__', '']) {
    assert.equal(launch.launchPage(odd), null);
    const res = fakeRes();
    launch.sendAppLaunch(res, odd);
    assert.equal(res.status, 403);
    assert.ok(!res.body.includes('<script>(function(){try{'));
    assert.ok(!res.body.includes('__REASON__'));
  }
});

// The forward, run against stand-ins for the browser.
function runForward({ mode = 'browser', stamp = null, now = 1_000_000, storageThrows = false } = {}) {
  const store = new Map(stamp === null ? [] : [[launch.STAMP_KEY, String(stamp)]]);
  const went = [];
  const root = { style: {} };
  const sessionStorage = {
    getItem: (k) => { if (storageThrows) throw new Error('denied'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { store.set(k, v); },
  };
  vm.runInNewContext(launch.FORWARD, {
    matchMedia: (q) => ({ matches: q === `(display-mode: ${mode})` }),
    sessionStorage,
    Date: { now: () => now },
    Number, String,
    document: { documentElement: root },
    location: { replace: (u) => went.push(u) },
  });
  return { went, stamp: store.get(launch.STAMP_KEY), hidden: root.style.visibility === 'hidden' };
}

test('a browser tab stays on the refusal', () => {
  assert.deepEqual(runForward({ mode: 'browser' }), { went: [], stamp: undefined, hidden: false });
});

test('the installed app goes on to the start page once', () => {
  for (const mode of ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay']) {
    const r = runForward({ mode });
    assert.deepEqual(r.went, ['/'], mode);
    assert.equal(r.stamp, '1000000');
    assert.equal(r.hidden, true);
  }
});

test('a forward that comes back stops, and a later launch goes again', () => {
  assert.deepEqual(runForward({ mode: 'standalone', stamp: 1_000_000 - 1 }).went, []);
  assert.deepEqual(runForward({ mode: 'standalone', stamp: 1_000_000 - launch.LOOP_MS + 1 }).went, []);
  assert.deepEqual(runForward({ mode: 'standalone', stamp: 1_000_000 - launch.LOOP_MS }).went, ['/']);
  assert.deepEqual(runForward({ mode: 'standalone', stamp: 'junk' }).went, ['/']);
});

test('storage that refuses leaves the refusal on screen, without an error', () => {
  assert.deepEqual(runForward({ mode: 'standalone', storageThrows: true }), { went: [], stamp: undefined, hidden: false });
});

test('the dashboard clears the stamp, so the next launch is not taken for a loop', () => {
  const pwa = readFileSync('server/js/paired/pwa.js', 'utf8');
  assert.ok(pwa.includes(`sessionStorage.removeItem('${launch.STAMP_KEY}')`));
});

test('server.js hands the gate every header it reads and answers app_launch with the launch page', () => {
  const src = engineSource();
  assert.match(src, /\.\.\.remoteAccessLib\.gateHeaders\(req\.headers\)/);
  assert.match(src, /case 'app_launch': return remoteAccessLib\.sendAppLaunch\(res, _REMOTE_DENY_HTML\);/);
  assert.equal(ra.gateHeaders, launch.gateHeaders);
  assert.equal(ra.sendAppLaunch, launch.sendAppLaunch);
});
