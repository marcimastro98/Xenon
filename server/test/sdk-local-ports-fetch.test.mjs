// A widget reading a program on this PC (manifest `localPorts`, POST /sdk/fetch): only a declared,
// granted port, read only, never Xenon, never a port on the refused list.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sdk = require('../sdk-widgets.js');
const sdkProxy = require('../sdk-proxy.js');
const { fetchLocalPort } = require('../widget-sdk/local-port-fetch.js');
const { XENON_FRAME_ANCESTORS } = require('../widget-sdk/local-ports.js');
const { branches } = require('../widget-sdk/routes-calls.js');
const { hub } = require('../settings/current.js');

// A program on this PC: records every path it is asked for; `xenon` makes it answer as Xenon does,
// `version` is what it answers on /json/version (a debugger's, to play one).
function program({ xenon = false, host = '127.0.0.1', version = null } = {}) {
  const asked = [];
  const server = http.createServer((req, res) => {
    asked.push(req.method + ' ' + req.url);
    const headers = { 'Content-Type': 'application/json' };
    if (xenon) headers['Content-Security-Policy'] = XENON_FRAME_ANCESTORS + "; object-src 'none'";
    res.writeHead(200, headers);
    res.end(version && req.url === '/json/version' ? JSON.stringify(version) : '{"speed":42}');
  });
  return new Promise((resolve) => server.listen(0, host, () => resolve({ port: server.address().port, asked, close: () => server.close() })));
}

function manifestWith(localPorts, id = 'wt0') {
  const r = sdk.normalizeManifest({ api: 1, name: 'WT', localPorts }, id);
  assert.equal(r.ok, true, r.reason);
  return r.manifest;
}

test('manifest: localPorts is kept, refused ports refuse the package', () => {
  assert.deepEqual(manifestWith([8111]).localPorts, [8111]);
  assert.deepEqual(manifestWith(undefined).localPorts, []);
  const asApp = (localPorts, localAsApp) => sdk.normalizeManifest({ api: 1, name: 'WT', localPorts, localAsApp }, 'wt0').manifest.localAsApp;
  assert.deepEqual([asApp([8111], true), asApp([8111], 'yes'), asApp([], true)], [true, false, false], 'only with a port to use it on');
  assert.equal(sdk.normalizeManifest({ api: 1, name: 'X', localPorts: [9222] }, 'x0').reason, 'refused_local_port');
  assert.equal(sdk.normalizeManifest({ api: 1, name: 'X', localPorts: ['8111'] }, 'x0').reason, 'bad_local_ports');
});

test('request: a declared port is read only and rebuilt on 127.0.0.1', () => {
  const m = manifestWith([8111]);
  for (const url of ['http://localhost:8111/state?x=1', 'http://127.0.0.1:8111/state?x=1', 'http://[::1]:8111/state?x=1', 'http://127.1:8111/state?x=1']) {
    const r = sdk.validateProxyRequest(m, { url, headers: { Accept: 'application/json' } });
    assert.equal(r.ok, true, url);
    assert.equal(r.url, 'http://127.0.0.1:8111/state?x=1');
    assert.equal(r.localPort, 8111);
    assert.deepEqual(r.headers, { accept: 'application/json' });
  }
  const refused = {
    'http://localhost:8112/': 'host_not_allowed',
    'https://localhost:8111/': 'host_not_allowed',
    'http://localhost/': 'host_not_allowed',
    'http://127.0.0.2:8111/': 'host_not_allowed',
    'http://[::ffff:127.0.0.1]:8111/': 'host_not_allowed',
    'http://0.0.0.0:8111/': 'host_not_allowed',
  };
  for (const [url, error] of Object.entries(refused)) assert.equal(sdk.validateProxyRequest(m, { url }).error, error, url);
  assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111/', method: 'POST' }).error, 'local_read_only');
  assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111/', body: 'x' }).error, 'local_read_only');
  assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111/', headers: { Authorization: 'x' } }).error, 'bad_headers');
  assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111/', headers: { Cookie: 'x' } }).error, 'bad_headers');
  assert.equal(sdk.validateProxyRequest(manifestWith([]), { url: 'http://localhost:8111/' }).error, 'host_not_allowed');
  for (const path of ['/json', '/json/version', '/JSON/list', '/devtools/page/x', '/devtools'])
    assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111' + path }).error, 'host_not_allowed', path);
  assert.equal(sdk.validateProxyRequest(m, { url: 'http://localhost:8111/jsonfeed' }).ok, true, 'only the debugger paths');
});

test('a debugger on a port of its own is never sent the request', async () => {
  for (const version of [
    { Browser: 'Chrome/140.0.0.0', 'Protocol-Version': '1.3', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/browser/x' },
    { Browser: 'node.js/v24.0.0', 'Protocol-Version': '1.1' },
  ]) {
    const p = await program({ version });
    try {
      const req = sdk.validateProxyRequest(manifestWith([p.port]), { url: `http://localhost:${p.port}/state` });
      await assert.rejects(fetchLocalPort(req, 1024), /blocked_address/, version.Browser);
      assert.deepEqual(p.asked, ['GET /', 'GET /json/version'], 'only the probes reached it');
    } finally { p.close(); }
  }
  const p = await program({ version: { name: 'game', version: '1.2' } });
  try {
    const req = sdk.validateProxyRequest(manifestWith([p.port]), { url: `http://localhost:${p.port}/state` });
    assert.equal((await fetchLocalPort(req, 1024)).status, 200, 'a version answer that is no debugger');
  } finally { p.close(); }
});

test('proxy: the loopback block opens only for the exact port, never for a refused one', async () => {
  const p = await program();
  try {
    const r = await sdkProxy.proxyFetch({ url: `http://127.0.0.1:${p.port}/state`, method: 'GET', headers: {}, localPort: p.port });
    assert.equal(r.status, 200);
    await assert.rejects(sdkProxy.proxyFetch({ url: `http://127.0.0.1:${p.port}/state`, method: 'GET', headers: {} }), /blocked_address/);
    await assert.rejects(sdkProxy.proxyFetch({ url: `http://127.0.0.1:${p.port}/state`, method: 'GET', headers: {}, localPort: p.port + 1 }), /blocked_address/);
    await assert.rejects(sdkProxy.proxyFetch({ url: 'http://127.0.0.1:9222/json', method: 'GET', headers: {}, localPort: 9222 }), /blocked_address/);
    await assert.rejects(sdkProxy.proxyFetch({ url: `http://10.0.0.1:${p.port}/`, method: 'GET', headers: {}, localPort: p.port }), /blocked_address/);
  } finally { p.close(); }
});

test('a listener that answers as Xenon is never sent the request', async () => {
  const p = await program({ xenon: true });
  try {
    const req = sdk.validateProxyRequest(manifestWith([p.port]), { url: `http://localhost:${p.port}/notes?text=x` });
    await assert.rejects(fetchLocalPort(req, 1024), /blocked_address/);
    assert.deepEqual(p.asked, ['GET /'], 'only the probe reached it');
  } finally { p.close(); }
});

test('a program listening only on ::1 is reached there', async (t) => {
  let p;
  try { p = await program({ host: '::1' }); } catch { t.skip('no IPv6 loopback here'); return; }
  try {
    const req = sdk.validateProxyRequest(manifestWith([p.port]), { url: `http://localhost:${p.port}/state` });
    const r = await fetchLocalPort(req, 1024);
    assert.equal(r.buffer.toString(), '{"speed":42}');
    assert.deepEqual(p.asked, ['GET /', 'GET /json/version', 'GET /state']);
  } finally { p.close(); }
});

async function callFetch(pkg, grants, body) {
  const was = hub.settings;
  hub.settings = { sdkWidgets: { enabled: true, grants: { [pkg.id]: grants } } };
  try {
    const sent = [];
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ pkg: pkg.id, ...body }))]), { headers: {} });
    await branches['POST /sdk/fetch'](req, null, { json: (v) => sent.push(v), err500: (m) => sent.push({ err500: m }) }, { sdkPackagesCached: async () => ({ packages: [pkg] }) });
    return sent[0];
  } finally { hub.settings = was; }
}

test('route: only a granted port is read', async () => {
  const p = await program();
  try {
    const ok = await callFetch(manifestWith([p.port], 'wt1'), { localPorts: [p.port] }, { url: `http://localhost:${p.port}/state` });
    assert.equal(ok.ok, true);
    assert.equal(ok.body, '{"speed":42}');
    const ungranted = await callFetch(manifestWith([p.port], 'wt2'), { localPorts: [] }, { url: `http://localhost:${p.port}/state` });
    assert.equal(ungranted.error, 'port_not_granted');
    const asHost = await callFetch(manifestWith([p.port], 'wt3'), { hosts: ['localhost', '127.0.0.1'] }, { url: `http://localhost:${p.port}/state` });
    assert.equal(asHost.error, 'port_not_granted', 'a host grant is not a port grant');
    const post = await callFetch(manifestWith([p.port], 'wt4'), { localPorts: [p.port] }, { url: `http://localhost:${p.port}/state`, method: 'POST', body: 'x' });
    assert.equal(post.error, 'local_read_only');
    assert.deepEqual(p.asked, ['GET /', 'GET /json/version', 'GET /state']);
  } finally { p.close(); }
});

test('a new port in an update waits for the person, a granted one does not', () => {
  const { exceedsGrants } = require('../store-catalog/widget-auto-update.js');
  const m = manifestWith([8111, 8112]);
  assert.equal(exceedsGrants(m, { localPorts: [8111] }), 'localPorts');
  assert.equal(exceedsGrants(m, { localPorts: [8111, 8112] }), '');
});

test('a grant pressed on a screen carries the declared ports and nothing else', () => {
  const { plan } = require('../widget-sdk/sdk-grant.js');
  const p = plan({ id: 'wt0', localPorts: [22] }, [manifestWith([8111])]);
  assert.deepEqual(p.grant.localPorts, [8111]);
});
