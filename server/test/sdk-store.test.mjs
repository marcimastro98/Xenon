import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const store = require('../store-catalog/sdk-store.js');
const { storeSaveIsNews } = require('../widget-sdk/store-news.js');

// ── Key/value store: caps + purity ──────────────────────────────────────────

test('store: set then get round-trips a JSON value without mutating the input', () => {
  const cur = {};
  const set = store.applyStoreOp(cur, { op: 'set', key: 'teams', value: [1, 2, 3] });
  assert.equal(set.ok, true);
  assert.equal(set.changed, true);
  assert.deepEqual(cur, {});                       // pure — original untouched
  const get = store.applyStoreOp(set.store, { op: 'get', key: 'teams' });
  assert.deepEqual(get.value, [1, 2, 3]);
  assert.equal(get.changed, false);
});

test('store: get of a missing key is null, delete of a missing key is a no-op', () => {
  assert.equal(store.applyStoreOp({}, { op: 'get', key: 'nope' }).value, null);
  const d = store.applyStoreOp({}, { op: 'delete', key: 'nope' });
  assert.equal(d.ok, true);
  assert.equal(d.changed, false);
});

test('setting a value the store already holds changes nothing', () => {
  const held = { title: 'Song', teams: [1, { a: 2 }], off: null };
  for (const [key, value] of [['title', 'Song'], ['teams', [1, { a: 2 }]], ['off', null]]) {
    const r = store.applyStoreOp(held, { op: 'set', key, value });
    assert.equal(r.ok, true);
    assert.equal(r.changed, false, `${key}: the same value is not a change`);
    assert.equal(r.store, held);
  }
  // A missing key is not a stored null, and 1 is not '1'.
  assert.equal(store.applyStoreOp({}, { op: 'set', key: 'off', value: null }).changed, true);
  assert.equal(store.applyStoreOp({ n: 1 }, { op: 'set', key: 'n', value: '1' }).changed, true);
  assert.equal(store.applyStoreOp(held, { op: 'set', key: 'teams', value: [1, { a: 3 }] }).changed, true);
});

test('store: keys lists, clear empties', () => {
  const s = { a: 1, b: 2 };
  assert.deepEqual(store.applyStoreOp(s, { op: 'keys' }).keys.sort(), ['a', 'b']);
  const c = store.applyStoreOp(s, { op: 'clear' });
  assert.deepEqual(c.store, {});
  assert.equal(c.changed, true);
  assert.equal(store.applyStoreOp({}, { op: 'clear' }).changed, false);   // already empty
});

test('store: bad op / bad key / non-JSON value are rejected', () => {
  assert.equal(store.applyStoreOp({}, { op: 'nuke' }).error, 'bad_op');
  assert.equal(store.applyStoreOp({}, { op: 'set', key: '../x', value: 1 }).error, 'bad_key');
  assert.equal(store.applyStoreOp({}, { op: 'set', key: 'k', value: undefined }).error, 'bad_value');
  const cyc = {}; cyc.self = cyc;
  assert.equal(store.applyStoreOp({}, { op: 'set', key: 'k', value: cyc }).error, 'bad_value');
});

test('store: value size, key count and total size caps hold', () => {
  const big = 'x'.repeat(store.STORE_MAX_VALUE_BYTES + 1);
  assert.equal(store.applyStoreOp({}, { op: 'set', key: 'k', value: big }).error, 'value_too_large');

  let s = {};
  for (let i = 0; i < store.STORE_MAX_KEYS; i++) s['k' + i] = 1;
  assert.equal(store.applyStoreOp(s, { op: 'set', key: 'overflow', value: 1 }).error, 'too_many_keys');
  // Overwriting an existing key at the cap is still allowed (no new key).
  assert.equal(store.applyStoreOp(s, { op: 'set', key: 'k0', value: 2 }).ok, true);
});

// ── Secret vault: write-only, never leaks a value ───────────────────────────

test('secret: set/has/names never expose a value; delete works', () => {
  const set = store.applySecretOp({}, { op: 'set', name: 'apikey', value: 'super-secret' });
  assert.equal(set.ok, true);
  assert.equal(set.secrets.apikey, 'super-secret');
  // `has` and `names` are the ONLY reads, and neither returns the value.
  const has = store.applySecretOp(set.secrets, { op: 'has', name: 'apikey' });
  assert.equal(has.has, true);
  assert.equal('value' in has, false);
  const names = store.applySecretOp(set.secrets, { op: 'names' });
  assert.deepEqual(names.names, ['apikey']);
  assert.equal('value' in names, false);
  // There is deliberately no 'get' op.
  assert.equal(store.applySecretOp(set.secrets, { op: 'get', name: 'apikey' }).error, 'bad_op');
  const del = store.applySecretOp(set.secrets, { op: 'delete', name: 'apikey' });
  assert.deepEqual(del.secrets, {});
});

test('secret: rejects CRLF-bearing values, oversize values and too many secrets', () => {
  assert.equal(store.applySecretOp({}, { op: 'set', name: 'k', value: 'a\r\nb' }).error, 'bad_value');
  assert.equal(store.applySecretOp({}, { op: 'set', name: 'k', value: 123 }).error, 'bad_value');
  const big = 'x'.repeat(store.SECRET_MAX_VALUE_BYTES + 1);
  assert.equal(store.applySecretOp({}, { op: 'set', name: 'k', value: big }).error, 'value_too_large');
  let s = {};
  for (let i = 0; i < store.SECRET_MAX_COUNT; i++) s['s' + i] = 'v';
  assert.equal(store.applySecretOp(s, { op: 'set', name: 'more', value: 'v' }).error, 'too_many_secrets');
});

// ── Secret placeholder resolution in proxy requests ─────────────────────────

test('resolveSecretsInText: substitutes known, hard-errors unknown', () => {
  const secrets = { apikey: 'K1', token: 'T2' };
  assert.deepEqual(store.resolveSecretsInText('key={{secret:apikey}}&t={{ secret:token }}', secrets),
    { ok: true, text: 'key=K1&t=T2' });
  assert.deepEqual(store.resolveSecretsInText('plain text, no tokens', secrets), { ok: true, text: 'plain text, no tokens' });
  const bad = store.resolveSecretsInText('{{secret:missing}}', secrets);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'unknown_secret');
});

test('resolveProxySecrets: fills url/headers/body, pins the host', () => {
  const secrets = { apikey: 'K1' };
  const hosts = ['api.football-data.org'];
  const req = {
    url: 'https://api.football-data.org/v4/matches',
    method: 'GET',
    headers: { 'x-auth-token': '{{secret:apikey}}', accept: 'application/json' },
    body: '',
  };
  const r = store.resolveProxySecrets(req, secrets, hosts);
  assert.equal(r.ok, true);
  assert.equal(r.req.headers['x-auth-token'], 'K1');
  assert.equal(r.req.headers.accept, 'application/json');
});

test('resolveProxySecrets: a secret can never move the request to a new host', () => {
  // Even if a stored secret were a full URL, substitution in the URL is re-parsed
  // and the host must stay the original, allowlisted one.
  const secrets = { evil: 'evil.example.com/x?a=' };
  const hosts = ['api.football-data.org'];
  const req = {
    url: 'https://api.football-data.org/v4/{{secret:evil}}',   // host unchanged by design
    method: 'GET', headers: {}, body: '',
  };
  const ok = store.resolveProxySecrets(req, secrets, hosts);
  assert.equal(ok.ok, true);                       // path grows but host is pinned
  assert.equal(new URL(ok.req.url).hostname, 'api.football-data.org');

  // A placeholder that references an unknown secret is a hard error, never a
  // silently-dropped credential.
  const bad = store.resolveProxySecrets(
    { url: 'https://api.football-data.org/{{secret:nope}}', method: 'GET', headers: {}, body: '' },
    secrets, hosts);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'unknown_secret');
});

// A key carried in a PATH segment (TheSportsDB V1: /api/v1/json/<key>/...) is
// the case that used to ship the literal token to the provider: validateProxyRequest
// serialises the URL, and `{`/`}` are in the WHATWG path percent-encode set, so the
// placeholder reached substitution as `%7B%7B...%7D%7D` and no longer matched.
test('resolveProxySecrets: resolves a placeholder that URL serialisation encoded in the path', () => {
  const secrets = { THESPORTSDB_API_KEY: 'K9' };
  const hosts = ['www.thesportsdb.com'];
  const req = {
    url: 'https://www.thesportsdb.com/api/v1/json/%7B%7Bsecret:THESPORTSDB_API_KEY%7D%7D/all_leagues.php',
    method: 'GET', headers: {}, body: '',
  };
  const r = store.resolveProxySecrets(req, secrets, hosts);
  assert.equal(r.ok, true);
  assert.equal(r.req.url, 'https://www.thesportsdb.com/api/v1/json/K9/all_leagues.php');

  // Lowercase hex and the raw form both resolve; an unknown name stays a hard error.
  const lower = store.resolveProxySecrets(
    { ...req, url: 'https://www.thesportsdb.com/api/v1/json/%7b%7bsecret:THESPORTSDB_API_KEY%7d%7d/x.php' },
    secrets, hosts);
  assert.equal(lower.ok, true);
  assert.equal(new URL(lower.req.url).pathname, '/api/v1/json/K9/x.php');

  const bad = store.resolveProxySecrets(
    { ...req, url: 'https://www.thesportsdb.com/api/v1/json/%7B%7Bsecret:NOPE%7D%7D/x.php' },
    secrets, hosts);
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'unknown_secret');
});

test('restoreEncodedPlaceholders: only rewrites well-formed placeholders', () => {
  const keep = 'https://h/x?q=%7B%22a%22%3A1%7D';          // an encoded JSON object, not a placeholder
  assert.equal(store.restoreEncodedPlaceholders(keep), keep);
  const none = 'https://h/plain/path';
  assert.equal(store.restoreEncodedPlaceholders(none), none);
  assert.equal(
    store.restoreEncodedPlaceholders('https://h/%7B%7B%20secret:A%20%7D%7D/b'),
    'https://h/{{secret:A}}/b');
});

// The end-to-end shape the widget actually hits: validateProxyRequest first
// (which is what encodes the braces), then secret substitution.
test('proxy pipeline: a path placeholder survives validateProxyRequest into substitution', () => {
  const widgets = require('../sdk-widgets.js');
  const manifest = { id: 'dgm-results', hosts: ['www.thesportsdb.com'], secrets: true };
  const v = widgets.validateProxyRequest(manifest, {
    url: 'https://www.thesportsdb.com/api/v1/json/{{secret:K}}/all_leagues.php',
    method: 'GET',
  });
  assert.equal(v.ok, true);
  assert.match(v.url, /%7B%7Bsecret:K%7D%7D/);   // pins WHY the recovery pass exists
  const r = store.resolveProxySecrets(v, { K: 'abc' }, manifest.hosts);
  assert.equal(r.ok, true);
  assert.equal(r.req.url, 'https://www.thesportsdb.com/api/v1/json/abc/all_leagues.php');
});

// ── Namespace selection (shared groups) ─────────────────────────────────────

test('storeNamespace: package id by default, shared group when declared', () => {
  assert.equal(store.storeNamespace({ id: 'weather-radar' }), 'weather-radar');
  assert.equal(store.storeNamespace({ id: 'weather-radar', storageGroup: 'dgm' }), 'g:dgm');
});

// The `sdk_store` cross-surface broadcast (GitHub #109) re-mounts frames of every
// package that SHARES the written namespace, so sibling widgets in a storageGroup
// stay 1:1 too — not only the one that wrote. This locks the exact fanout the
// server sends: packages.filter(p => storeNamespace(p) === ns).map(p => p.id).
test('storeNamespace fanout: a group write targets every sibling, a solo write only itself', () => {
  const packages = [
    { id: 'radar-a', storageGroup: 'dgm' },
    { id: 'radar-b', storageGroup: 'dgm' },
    { id: 'teleprompter' },                    // no group → its own namespace
    { id: 'clock' },
  ];
  const affected = (writerId) => {
    const ns = store.storeNamespace(packages.find(p => p.id === writerId));
    return packages.filter(p => store.storeNamespace(p) === ns).map(p => p.id).sort();
  };
  // A write by one group member re-mounts BOTH members of the group.
  assert.deepEqual(affected('radar-a'), ['radar-a', 'radar-b']);
  assert.deepEqual(affected('radar-b'), ['radar-a', 'radar-b']);
  // A standalone widget's write re-mounts only itself — never an unrelated package.
  assert.deepEqual(affected('teleprompter'), ['teleprompter']);
  assert.deepEqual(affected('clock'), ['clock']);
});

// ── The sync feedback loop, and the guards that close it ────────────────────
// v4.6.1 broadcast EVERY store write and re-mounted the package's frames on
// every other surface. A widget that saves its own start-up state (a cache, a
// "last updated" stamp) then wrote again the moment it was re-mounted, that
// write broadcast back, and two surfaces re-mounted each other without end —
// the widget visibly reloaded over and over on both screens. Two guards close
// it: the quiet window and the cooldown, both in js/custom-widget/store-sync.js.
// Neither may lose a change, only delay it. Treat a failure as "the loop
// protection was removed" or as "an edit no longer reaches the other screen".

// One screen with the page's own module, run as the browser runs it, on a mocked clock.
function screen(t, { stored = {}, mounted = ['w'], held } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const window = {};
  new Function('window', readFileSync(new URL('../js/custom-widget/store-sync.js', import.meta.url), 'utf8'))(window);
  const restarts = [];
  const sync = window.CustomWidgetStoreSync.create({
    surfaceId: 'here',
    isMounted: (pkgId) => mounted.includes(pkgId),
    held: held || (async (_pkgId, key) => (key in stored ? stored[key] : null)),
    remount: (pkgId) => restarts.push(pkgId),
  });
  return {
    sync, stored, restarts, mounted,
    // The other screen saves: the engine holds the value, then says so.
    other(key, value, pkgs = ['w']) { stored[key] = value; sync.onChanged({ pkgs, key, origin: 'there' }); },
    // This screen's own copy saves, and the engine takes it (or not).
    own(key, value, taken = true, copy = 'tile') {
      const op = { op: 'set', key, value };
      sync.saved('w', op, copy);
      if (!taken) return;
      if (JSON.stringify(stored[key]) !== JSON.stringify(value)) sync.changed('w', op);
      stored[key] = value;
    },
    async wait(ms) {
      for (let left = ms; left > 0; left -= 100) {
        t.mock.timers.tick(100);
        for (let i = 0; i < 5; i++) await Promise.resolve();
      }
    },
  };
}

test('store sync: an edit from another screen restarts the widget once, a burst too', async (t) => {
  const s = screen(t);
  s.other('teams', [1]); s.other('teams', [1, 2]); s.other('color', 'red');
  assert.equal(s.sync.isQuiet('w'), false);
  await s.wait(500);
  assert.deepEqual(s.restarts, ['w']);
  assert.equal(s.sync.isQuiet('w'), true, 'what it saves as it starts stays silent');
  await s.wait(4000);
  assert.equal(s.sync.isQuiet('w'), false);
  await s.wait(30000);
  assert.deepEqual(s.restarts, ['w']);
});

test('store sync: our own save, an absent widget and junk restart nothing', async (t) => {
  const s = screen(t);
  s.sync.onChanged({ pkgs: ['w'], key: 'teams', origin: 'here' });
  s.sync.onChanged({ pkgs: ['absent', null, ''], key: 'teams', origin: 'there' });
  for (const junk of [null, 'x', {}, { pkgs: null }, { key: {} }]) s.sync.onChanged(junk);
  await s.wait(20000);
  assert.deepEqual(s.restarts, []);
});

test('store sync: a change during the cooldown waits for its end, it is not lost', async (t) => {
  const s = screen(t);
  s.other('teams', 'a'); await s.wait(1000);
  s.other('teams', 'b'); await s.wait(13000);
  assert.equal(s.restarts.length, 1, 'never two restarts inside 15 s');
  await s.wait(2000);
  assert.equal(s.restarts.length, 2);
});

test('store sync: a player open on two screens never restarts', async (t) => {
  const s = screen(t);
  s.own('progress', 0);
  for (let second = 1; second <= 60; second++) {
    s.other('progress', second); await s.wait(300);
    s.own('progress', second); await s.wait(700);
  }
  // Paused: both copies hold the same second.
  for (let second = 0; second < 20; second++) { s.own('progress', 60); await s.wait(1000); }
  assert.deepEqual(s.restarts, []);
});

test('store sync: two screens that end on different values are brought together', async (t) => {
  const s = screen(t);
  s.own('progress', 60); await s.wait(300);
  s.other('progress', 61); await s.wait(2000);
  assert.equal(s.restarts.length, 0, 'still moving here');
  await s.wait(3000);
  assert.equal(s.restarts.length, 1);
});

test('store sync: both edit the same setting at once, the refused or older one follows', async (t) => {
  const refused = screen(t);
  refused.own('teams', 'mine', false);
  refused.other('teams', 'theirs'); await refused.wait(5000);
  assert.equal(refused.restarts.length, 1);
});

test('store sync: a setting saved again on a timer still follows an edit made elsewhere', async (t) => {
  const s = screen(t);
  for (let i = 0; i < 6; i++) { s.own('teams', 'old'); await s.wait(1000); }
  s.other('teams', 'new'); await s.wait(500);
  assert.equal(s.restarts.length, 1);
});

test('store sync: two copies on one screen that disagree are brought together', async (t) => {
  const s = screen(t);
  for (let i = 0; i < 6; i++) {
    s.own('teams', 'new', true, 'left'); await s.wait(500);
    s.own('teams', 'old', true, 'right'); await s.wait(500);
  }
  assert.deepEqual(s.restarts, [], 'nothing was heard from the other screen yet');
  s.other('teams', 'new'); await s.wait(500);
  assert.equal(s.restarts.length, 1);
});

test('store sync: a widget that stamps the time after each start does not restart the screens for ever', async (t) => {
  const s = screen(t);
  s.other('teams', 1); await s.wait(500);
  // Every restart here is answered by the other screen's own stamp, inside the cooldown.
  for (let round = 0, seen = 0; round < 20; round++) {
    const again = s.restarts.length > seen;
    seen = s.restarts.length;
    await s.wait(5000);
    if (again) { s.own('stamp', `here ${round}`); await s.wait(3000); s.other('stamp', `there ${round}`); }
    await s.wait(12000);
  }
  assert.ok(s.restarts.length <= 3, `${s.restarts.length} restarts`);
});

test('store sync: going back and forth on one setting reaches the screen that just restarted', async (t) => {
  const s = screen(t);
  s.other('teams', 'a'); await s.wait(4500);
  s.own('teams', 'b'); await s.wait(3000);
  s.other('teams', 'c'); await s.wait(15000);
  assert.equal(s.restarts.length, 2);
});

test('store sync: a store that never answers does not stop the next changes', async (t) => {
  const s = screen(t, { held: () => new Promise(() => {}) });
  s.own('teams', 'x'); await s.wait(3500);
  s.other('teams', 'y'); await s.wait(6000);
  assert.equal(s.restarts.length, 1);
  await s.wait(20000);
  s.other('color', 'red'); await s.wait(500);
  assert.equal(s.restarts.length, 2);
});

test('store sync: after its own clear a screen follows the old value coming back', async (t) => {
  const s = screen(t);
  s.own('teams', 3); s.sync.saved('w', { op: 'clear' }, 'tile'); delete s.stored.teams;
  await s.wait(3500);
  s.other('teams', 3); await s.wait(500);
  assert.equal(s.restarts.length, 1);
});

test('store sync: a clear and an engine that names no key always restart', async (t) => {
  const s = screen(t);
  s.own('teams', 'x');
  s.sync.onChanged({ pkgs: ['w'], key: '', origin: 'there' }); await s.wait(500);
  assert.equal(s.restarts.length, 1);
  await s.wait(20000);
  s.sync.onChanged({ pkg: 'w', origin: 'there' }); await s.wait(500);
  assert.equal(s.restarts.length, 2, 'the older shape');
});

test('store sync: a delete on both screens is the same change, padded keys too', async (t) => {
  const s = screen(t, { stored: {} });
  s.sync.saved('w', { op: 'delete', key: ' teams ' });
  s.sync.onChanged({ pkgs: ['w'], key: 'teams', origin: 'there' }); await s.wait(5000);
  assert.deepEqual(s.restarts, []);
  s.other('teams', 'back'); await s.wait(5000);
  assert.deepEqual(s.restarts, ['w']);
});

test('store sync: a change that lands while the store is being asked is asked again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const window = {};
  new Function('window', readFileSync(new URL('../js/custom-widget/store-sync.js', import.meta.url), 'utf8'))(window);
  const answers = [];
  const restarts = [];
  const sync = window.CustomWidgetStoreSync.create({
    surfaceId: 'here', isMounted: () => true, remount: (id) => restarts.push(id),
    held: () => new Promise((resolve) => answers.push(resolve)),
  });
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  sync.saved('w', { op: 'set', key: 'teams', value: 1 });
  t.mock.timers.tick(3000);
  sync.onChanged({ pkgs: ['w'], key: 'teams', origin: 'there' });
  t.mock.timers.tick(400); await flush();
  sync.onChanged({ pkgs: ['w'], key: 'teams', origin: 'there' });
  answers[0](1); await flush();
  assert.deepEqual(restarts, []);
  t.mock.timers.tick(3000); await flush();
  answers[1](2); await flush();
  assert.deepEqual(restarts, ['w']);
});

test('store news: a silent change is announced by the next save of that key, once', () => {
  const save = (key, changed, quiet = false, ns = 'news') => storeSaveIsNews({ ns, key, changed, quiet });
  assert.equal(save('teams', true, true), false, 'silent while the widget starts');
  assert.equal(save('teams', false, true), false);
  assert.equal(save('other', false), false, 'another key owes nothing');
  assert.equal(save('teams', false, false, 'elsewhere'), false, 'another store');
  assert.equal(save('teams', false), true, 'the same value saved again tells the others');
  assert.equal(save('teams', false), false, 'once');
  assert.equal(save('teams', true), true);
  save('teams', true, true);
  assert.equal(save('', true), true, 'a clear tells everything');
  assert.equal(save('teams', false), false);
});

test('store sync: host, engine and pages are wired to it', () => {
  const client = readFileSync(new URL('../js/custom-widget/custom-widget.js', import.meta.url), 'utf8');
  assert.match(client, /storeSync\.saved\(entry\.pkgId, msg\.op, entry\);\s*const d = await grantLanding/);
  assert.match(client, /if \(d\.changed\) storeSync\.changed\(entry\.pkgId, msg\.op\);/);
  assert.match(client, /quiet: storeSync\.isQuiet\(entry\.pkgId\)/, 'without it a re-mount echoes back');
  assert.match(client, /onStoreChanged: storeSync\.onChanged/);
  // paint() only recreates visible tiles; without the second call persistent badges and
  // Dynamic Island activities disappear on the orphan sweep.
  assert.match(client, /remount: \(pkgId\) => \{[\s\S]{0,300}?frames\.delete\(instId\);\s*\}\s*paint\(\);[\s\S]{0,400}?syncServiceFrames\(\);/);
  const route = readFileSync(new URL('../widget-sdk/routes-calls.js', import.meta.url), 'utf8');
  const from = route.indexOf("'POST /sdk/store'");
  const body = route.slice(from, route.indexOf("'POST /sdk/secret'", from));
  assert.ok(from > 0 && body.length > 500, 'the route was not found');
  assert.match(body, /const toDisk = r\.changed \|\| \(isWrite && sdkStoreIsUnsaved\(ns\)\)/, 'a quiet save is stored too');
  assert.match(body, /if \(toDisk && !sdkStoreGateOk\(pkgId\)\)[\s\S]*?if \(toDisk\) await sdkStoreSave\(/);
  assert.equal(body.match(/sdkStoreGateOk\(/g).length, 1, 'a repeated value does not use up the pace of the next real save');
  assert.match(body, /if \(isWrite && storeSaveIsNews\([^\n]*quiet: !!body\.quiet[^\n]*\{[\s\S]{0,400}?broadcastSSE\('sdk_store', \{[^\n]*key \}\)/);
  assert.match(body, /json\(\{ ok: true, [^\n]*changed: r\.changed \}\)/);
  for (const page of ['index', 'layer-lite', 'scene', 'pump-widget', 'sdk-service']) {
    const html = readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');
    const at = html.indexOf('js/custom-widget/store-sync.js');
    assert.ok(at > 0 && at < html.indexOf('js/custom-widget/custom-widget.js'), `${page}.html loads it before the host`);
  }
});

test('a store whose disk write failed is written by the next save, equal or not', async (t) => {
  const files = require('../widget-sdk/store-files.js');
  const fs = require('node:fs');
  const failing = t.mock.method(fs.promises, 'mkdir', async () => { throw new Error('disk full'); });
  await files.sdkStoreSave('unsaved-probe', { a: 1 });
  assert.equal(files.sdkStoreIsUnsaved('unsaved-probe'), true);
  assert.deepEqual(files.sdkStoreLoad('unsaved-probe'), { a: 1 }, 'the widget still reads what it saved');
  assert.equal(failing.mock.callCount(), 1);
});
