import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { engineSource } from './engine-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.join(HERE, '..');
const read = (f) => fs.readFileSync(path.join(SERVER_DIR, f), 'utf8');

// A service worker fails SILENTLY and PERSISTENTLY: a wrong cache name serves a
// previous version of the app forever, a missing credentials flag makes the
// browser refuse to install with no error anywhere, and a user cannot undo
// either without DevTools. Everything asserted here is one of those.

test('the shell cache is stamped with the app version and swept on activate', () => {
  const sw = read('sw.js');
  const server = engineSource();
  // The route substitutes this token. Rename it on one side only and the cache
  // name becomes a literal string: it never changes between versions, so an
  // updated Xenon keeps serving the previous shell out of cache — the one
  // failure a reload cannot clear.
  assert.match(sw, /__XENON_VERSION__/, 'sw.js must carry the substitution token');
  assert.match(server, /sw\.js[\s\S]{0,900}?replace\('__XENON_VERSION__', APP_VERSION\)/,
    'the /sw.js route must stamp the version in');
  // And the sweep that makes the stamp mean something.
  assert.match(sw, /caches\.delete/, 'old caches must be deleted');
  assert.match(sw, /n !== CACHE/, 'the sweep must keep the CURRENT cache and drop the rest');
});

test('the worker caches the shell and never anything that describes the PC', () => {
  const sw = read('sw.js');
  const never = /const NEVER = \[([\s\S]*?)\];/.exec(sw);
  assert.ok(never, 'the NEVER list must be findable');
  const listed = [...never[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  // A cached answer on any of these is a lie about the machine — a stale sensor
  // reading, a settings blob that no longer matches disk, an action that looks
  // to have run. They are the reason this worker is network-first everywhere.
  for (const p of ['/api/', '/sse', '/settings', '/actions/', '/sdk/', '/status', '/system', '/media', '/audio']) {
    assert.ok(listed.includes(p), p + ' must never be cached');
  }
  // Network first, always: an answer the network gives in time is what the page gets, and the
  // cache is reached in one place only, once the network failed or stayed silent (#164).
  assert.ok(!/caches\.match\([^)]*\)\s*\|\|\s*fetch/.test(sw), 'cache-first would serve stale code after an update');
  assert.match(sw, /const fresh = await Promise\.race\(\[network, late\]\);\s*if \(fresh\) return fresh;/);
  assert.equal(sw.match(/caches\.match\(/g).length, 1, 'one way to the cache');
  assert.match(sw, /networkOrCopy\(network, \(\) => caches\.match\(/);
  // Mutations are not the worker's business at all.
  assert.match(sw, /req\.method !== 'GET'/);
});

// sw.js against a fake cache and network. The network is up, down (refuses at once, like a
// closed port that answers) or silent (answers nothing until it is let through, like a PC that
// is off). Timers run 1000 times faster, and the waits the worker asked for are kept.
function worker() {
  const entries = new Map();
  const puts = [];
  const waits = [];
  const held = [];
  const cache = {
    keys: async () => [...entries.keys()].map((url) => ({ url })),
    put: async (req, res) => { const key = typeof req === 'string' ? `http://pc${req}` : req.url; puts.push(key); entries.set(key, res); },
  };
  const listeners = {};
  const net = { mode: 'up', page: { url: 'http://pc/', redirected: false } };
  const response = (extra = {}) => ({ ok: true, type: 'basic', redirected: false, clone() { return this; }, ...extra });
  const sandbox = {
    URL,
    setTimeout: (run, ms) => { waits.push(ms); return setTimeout(run, ms / 1000); },
    clearTimeout,
    self: { location: { origin: 'http://pc' }, addEventListener: (type, run) => { listeners[type] = run; }, clients: {} },
    caches: { open: async () => cache, match: async (req) => entries.get(typeof req === 'string' ? `http://pc${req}` : req.url) },
    fetch: async (req) => {
      if (net.mode === 'down') throw new Error('offline');
      const answer = response(req.mode === 'navigate' ? net.page : { url: req.url });
      if (net.mode === 'silent') return new Promise((done) => held.push(() => done(answer)));
      return answer;
    },
  };
  vm.runInNewContext(read('sw.js'), sandbox);
  const ask = (url, mode = 'no-cors') => {
    let answer;
    const kept = [];
    listeners.fetch({ request: { method: 'GET', url, mode }, respondWith: (p) => { answer = p; }, waitUntil: (p) => kept.push(p) });
    return { answer, kept: Promise.all(kept) };
  };
  const load = async (url, mode) => {
    const { answer, kept } = ask(url, mode);
    const out = await answer;
    if (net.mode !== 'silent') await kept;
    return out;
  };
  const release = () => held.splice(0).forEach((done) => done());
  return { ask, load, puts, net, entries, waits, release };
}

test('a file with a version is stored once, a file without one at every load', async () => {
  const w = worker();
  await w.load('http://pc/js/a.js?v=5.0.0-1-2');
  await w.load('http://pc/js/a.js?v=5.0.0-1-2');
  await w.load('http://pc/js/a.js?v=5.0.0-1-2');
  assert.deepEqual(w.puts, ['http://pc/js/a.js?v=5.0.0-1-2'], 'the same bytes are not written again');
  await w.load('http://pc/js/a.js?v=5.0.0-1-3');
  assert.equal(w.puts.length, 2, 'a new version is a new file');
  await w.load('http://pc/js/plain.js');
  await w.load('http://pc/js/plain.js');
  assert.equal(w.puts.filter((u) => u.endsWith('plain.js')).length, 2, 'without a version it may have changed');
});

test('with the PC off, what was stored is what the page gets', async () => {
  const w = worker();
  const first = await w.load('http://pc/js/a.js?v=5.0.0-1-2');
  w.net.mode = 'down';
  assert.equal(await w.load('http://pc/js/a.js?v=5.0.0-1-2'), first);
  await assert.rejects(w.load('http://pc/js/never-seen.js?v=1'), /offline/);
});

test('a PC that answers nothing: the last copy after the wait, no wait for what follows, and a late answer refreshes the copy', async () => {
  const w = worker();
  const page = await w.load('http://pc/', 'navigate');
  const script = await w.load('http://pc/js/a.js?v=5.0.0-1-2');
  assert.deepEqual(w.puts, ['http://pc/', 'http://pc/js/a.js?v=5.0.0-1-2']);
  w.net.mode = 'silent';
  const launch = w.ask('http://pc/', 'navigate');
  assert.equal(await launch.answer, page, 'the dashboard the app kept, instead of the splash for minutes');
  assert.equal(w.waits.at(-1), 4000);
  assert.equal(await w.ask('http://pc/js/a.js?v=5.0.0-1-2').answer, script);
  assert.equal(w.waits.at(-1), 0, 'once the PC is silent the page\'s files do not wait one by one');
  w.release();
  await launch.kept;
  assert.equal(w.puts.filter((u) => u === 'http://pc/').length, 2, 'the answer that came late still refreshed the copy');
  w.net.mode = 'up';
  await w.load('http://pc/js/b.js');
  assert.equal(w.waits.at(-1), 4000, 'an answer ends the silence');
});

test('a silent PC with no copy is waited for, as before', async () => {
  const w = worker();
  w.net.mode = 'silent';
  const launch = w.ask('http://pc/', 'navigate');
  let done = false;
  launch.answer.then(() => { done = true; });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(done, false, 'nothing to show: the request goes on');
  w.release();
  assert.equal((await launch.answer).url, 'http://pc/');
});

test('the copy of the page is the dashboard itself, never a page the navigation was sent on to', async () => {
  const w = worker();
  w.net.page = { url: 'http://pc/pair', redirected: true };
  await w.load('http://pc/', 'navigate');
  w.net.page = { url: 'http://pc/settings', redirected: false };
  await w.load('http://pc/settings', 'navigate');
  w.net.page = { url: 'http://pc/', redirected: false, ok: false };
  await w.load('http://pc/', 'navigate');
  assert.deepEqual(w.puts, [], 'the pairing page, another page or a refusal is never kept as the dashboard');
  w.net.page = { url: 'http://pc/', redirected: false };
  await w.load('http://pc/', 'navigate');
  assert.deepEqual(w.puts, ['http://pc/']);
});

test('what the worker may cache matches what the server actually serves', () => {
  const sw = read('sw.js');
  const server = engineSource();
  const swPrefixes = /const SHELL_PREFIXES = \[([\s\S]*?)\];/.exec(sw);
  assert.ok(swPrefixes, 'SHELL_PREFIXES must be findable');
  const inSw = [...swPrefixes[1].matchAll(/'\/([a-z]+)\//g)].map((m) => m[1]).sort();
  // The static route's own directory list, read out of server.js rather than
  // restated here — the same drift guard the demo build uses. A directory added
  // to the server and not here is not a bug, it is only unavailable offline; a
  // directory here that the server does NOT serve is a cache entry for a 404.
  const routeRe = /\/\^\\\/\(([a-z|]+)\)\(\\\/\|\$\)\//.exec(server);
  assert.ok(routeRe, 'the static route regex must be findable in server.js');
  const inServer = routeRe[1].split('|').sort();
  const strays = inSw.filter((d) => !inServer.includes(d));
  assert.deepEqual(strays, [], 'these are cached but not served: ' + strays.join(', '));
});

test('the manifest link asks for credentials, or the app is silently uninstallable', () => {
  const html = read('index.html');
  const link = /<link[^>]+rel="manifest"[^>]*>/.exec(html);
  assert.ok(link, 'index.html must link a manifest');
  // THE one that has no symptom. A same-origin manifest is fetched with
  // credentials omitted by default; on a paired device that request arrives
  // without the pairing cookie, comes back 401, and the browser just never
  // offers to install — nothing in any console, exactly like the widget
  // stylesheet that came back 403 and was swallowed by CORB.
  assert.match(link[0], /crossorigin="use-credentials"/,
    'without this the manifest is fetched anonymously and refused on a paired device');
  assert.match(link[0], /href="\/manifest\.webmanifest"/, 'an absolute path: the scope is the whole app');
});

test('the worker is served from the root, uncached, with the scope header', () => {
  const server = engineSource();
  const route = /reqPath === '\/sw\.js'[\s\S]{0,1400}?err500/.exec(server);
  assert.ok(route, 'the /sw.js route must exist');
  // From the ROOT: a worker's default scope is its own directory, so one served
  // under /public/ could only ever control /public/.
  assert.match(route[0], /'Service-Worker-Allowed': '\/'/);
  // no-store on the worker itself: it decides what everything else caches, so a
  // stale copy of IT is the one state there is no way back from.
  assert.match(route[0], /'Cache-Control': 'no-store'/);
  assert.match(route[0], /text\/javascript/);
});

test('registration is skipped everywhere it would be wrong', () => {
  const pwa = read('js/paired/pwa.js');
  // An insecure context (the LAN door) — the browser would refuse anyway, and
  // asking produces a console error on every load of a perfectly fine page.
  assert.match(pwa, /window\.isSecureContext/);
  // The native app is already an app, with its own updater.
  assert.match(pwa, /__XENON_NATIVE__|isTauri/);
  // Any iframe: the iCUE widget, a ?panel= embed, the Edge preview stage. A
  // surface inside something else must never install anything.
  assert.match(pwa, /window\.top !== window\.self/);
  assert.match(pwa, /panel=/);
  // And the way out has to exist in code, not in a support answer.
  assert.match(pwa, /unregister/);
  assert.match(read('sw.js'), /xenon-unregister/, 'the worker must honour the removal message');
});
