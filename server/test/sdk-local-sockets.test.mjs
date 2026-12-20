// A widget's WebSocket to a program on this PC (local-sockets.js, POST /sdk/socket): only a declared,
// granted port, short text out at a slow pace, closed when its grant goes or nobody keeps it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');
const sockets = require('../widget-sdk/local-sockets.js');
const { hub } = require('../settings/current.js');
const { sseClients } = require('../http/sse-clients.js');

// SSE frames the engine sends, read back as events.
function listen() {
  const events = [];
  const res = { writableLength: 0, write: (chunk) => {
    const m = /^event: (\S+)\ndata: (.*)\n\n$/s.exec(chunk);
    if (m && m[1] === 'sdk_socket') events.push(JSON.parse(m[2]));
  } };
  sseClients.add(res);
  return { events, stop: () => sseClients.delete(res) };
}

function program() {
  const got = [];
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  wss.on('connection', (ws, req) => {
    got.push('open ' + req.url);
    ws.on('message', (d) => got.push('msg ' + d.toString()));
    ws.send('hello');
  });
  return new Promise((resolve) => wss.on('listening', () => resolve({ port: wss.address().port, got, close: () => wss.close() })));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function grant(pkg, localPorts) {
  hub.settings = { sdkWidgets: { enabled: true, grants: { [pkg]: { localPorts } } } };
}

test('a granted port opens, passes on what the program says from its first word, and takes one short message a second', async () => {
  const was = hub.settings;
  const p = await program();
  const sse = listen();
  try {
    grant('vis', [p.port]);
    const r = await sockets.open({ pkg: 'vis', port: p.port, path: '/live?x=1' });
    assert.equal(r.ok, true, r.error);
    await wait(100);
    assert.deepEqual(p.got, ['open /live?x=1']);
    // The program spoke as it accepted, before the page could know the socket: held until it confirms.
    assert.deepEqual(sse.events, []);
    assert.deepEqual(sockets.keep('vis', [r.socket]), { ok: true, gone: [] });
    assert.deepEqual(sse.events.map((e) => [e.pkg, e.event, e.data]), [['vis', 'message', 'hello']]);
    assert.deepEqual(sockets.send('vis', r.socket, '{"subscribe":true}'), { ok: true });
    assert.equal(sockets.send('vis', r.socket, 'again').error, 'rate_limited');
    assert.equal(sockets.send('other', r.socket, 'x').error, 'unknown_socket', 'only its own sockets');
    await wait(1050);
    assert.equal(sockets.send('vis', r.socket, 'x'.repeat(sockets.SEND_MAX_BYTES + 1)).error, 'bad_message');
    assert.equal(sockets.send('vis', r.socket, 42).error, 'bad_message');
    await wait(50);
    assert.deepEqual(p.got, ['open /live?x=1', 'msg {"subscribe":true}']);
    sockets.close('vis', r.socket);
    assert.equal(sse.events.at(-1).event, 'close');
  } finally { sse.stop(); p.close(); hub.settings = was; }
});

test('no grant, a refused port or a revoked grant: no socket', async () => {
  const was = hub.settings;
  const p = await program();
  try {
    grant('vis', []);
    assert.equal((await sockets.open({ pkg: 'vis', port: p.port, path: '/' })).error, 'port_not_granted');
    grant('vis', [9222]);
    assert.equal((await sockets.open({ pkg: 'vis', port: 9222, path: '/' })).error, 'port_not_granted');
    grant('vis', [p.port]);
    assert.equal((await sockets.open({ pkg: 'vis', port: p.port, path: 'nope' })).error, 'bad_url');
    const r = await sockets.open({ pkg: 'vis', port: p.port, path: '/' });
    assert.equal(r.ok, true);
    grant('vis', []);
    sockets.sweep();
    assert.equal(sockets.send('vis', r.socket, 'x').error, 'unknown_socket', 'closed when the grant went');
  } finally { p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a socket nobody keeps closes, and the engine closes every socket when it stops', async () => {
  const was = hub.settings;
  const p = await program();
  try {
    grant('vis', [p.port]);
    const a = await sockets.open({ pkg: 'vis', port: p.port, path: '/' });
    const b = await sockets.open({ pkg: 'vis', port: p.port, path: '/' });
    const realNow = Date.now;
    Date.now = () => realNow() + sockets.KEEP_MS + 1;
    try { sockets.keep('vis', [b.socket]); sockets.sweep(); } finally { Date.now = realNow; }
    assert.equal(sockets.send('vis', a.socket, 'x').error, 'unknown_socket');
    sockets.closeAll();
    assert.equal(sockets.send('vis', b.socket, 'x').error, 'unknown_socket');
  } finally { p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a socket the program closed before the page confirmed it is named gone', async () => {
  const was = hub.settings;
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  wss.on('connection', (ws) => { ws.send('bye'); ws.close(); });
  await new Promise((resolve) => wss.on('listening', resolve));
  try {
    grant('vis', [wss.address().port]);
    const r = await sockets.open({ pkg: 'vis', port: wss.address().port, path: '/' });
    assert.equal(r.ok, true, r.error);
    await wait(100);
    assert.deepEqual(sockets.keep('vis', [r.socket]), { ok: true, gone: [r.socket] });
  } finally { wss.close(); hub.settings = was; sockets.closeAll(); }
});

test('a burst of opens still gets at most 4 sockets per package', async () => {
  const was = hub.settings;
  const p = await program();
  try {
    grant('vis', [p.port]);
    const all = await Promise.all(Array.from({ length: 12 }, () => sockets.open({ pkg: 'vis', port: p.port, path: '/' })));
    assert.equal(all.filter((r) => r.ok).length, sockets.MAX_SOCKETS_PER_PACKAGE);
    assert.ok(all.filter((r) => !r.ok).every((r) => r.error === 'too_many_sockets'));
    sockets.closeAll();
    assert.equal((await sockets.open({ pkg: 'vis', port: p.port, path: '/' })).ok, true, 'room again once they close');
  } finally { p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a socket is opened only after asking afresh whether the port is Xenon', async () => {
  const was = hub.settings;
  const { XENON_FRAME_ANCESTORS } = require('../widget-sdk/local-ports.js');
  let looksLikeXenon = false;
  const server = require('node:http').createServer((req, res) => {
    res.writeHead(200, looksLikeXenon ? { 'content-security-policy': XENON_FRAME_ANCESTORS } : {});
    res.end('ok');
  });
  const wss = new WebSocketServer({ server });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    grant('vis', [port]);
    assert.equal((await sockets.open({ pkg: 'vis', port, path: '/' })).ok, true);
    looksLikeXenon = true;   // within the 30 s a fetch keeps the answer
    assert.equal((await sockets.open({ pkg: 'vis', port, path: '/' })).error, 'blocked_address');
  } finally { sockets.closeAll(); wss.close(); server.close(); hub.settings = was; }
});

test('a debugger on a port of its own is never connected to, and the socket carries the frame origin', async () => {
  const was = hub.settings;
  const kinds = {
    devtools: { Browser: 'Chrome/140.0.0.0', 'Protocol-Version': '1.3', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/browser/x' },
    inspector: { Browser: 'node.js/v24.0.0', 'Protocol-Version': '1.1' },
    program: { name: 'game', version: '1.2' },
  };
  let kind = 'program';
  const origins = [];
  const server = require('node:http').createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(req.url === '/json/version' ? JSON.stringify(kinds[kind]) : '{}');
  });
  const wss = new WebSocketServer({ server });
  wss.on('connection', (_ws, req) => origins.push(req.headers.origin));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    grant('vis', [port]);
    assert.equal((await sockets.open({ pkg: 'vis', port, path: '/live' })).ok, true, 'a program that is no debugger');
    assert.deepEqual(origins, ['null']);
    for (const path of ['/devtools/browser/x', '/json', '/JSON/list?x', '/devtools', '//devtools/x', '/%64evtools/x', '/%2Fjson', '/a/%2e%2e/json', '/%E0%A4%A'])
      assert.equal((await sockets.open({ pkg: 'vis', port, path })).error, 'blocked_address', path);
    for (kind of ['devtools', 'inspector'])
      assert.equal((await sockets.open({ pkg: 'vis', port, path: '/live' })).error, 'blocked_address', kind);
    assert.equal(origins.length, 1, 'nothing more reached the listener as a socket');
  } finally { sockets.closeAll(); wss.close(); server.close(); hub.settings = was; }
});

test('POST /sdk/socket is a feature route: only a ws: address on this PC on a declared port, closed at shutdown', async () => {
  const features = require('../feature-routes.js');
  assert.ok(features.keys().includes('POST /sdk/socket'));
  const route = require('../widget-sdk/routes-sockets.js');
  assert.equal(route.stop, sockets.closeAll, 'the engine closes every socket when it stops');
  const { Readable } = require('node:stream');
  const was = hub.settings;
  hub.settings = { sdkWidgets: { enabled: true, grants: {} } };
  const pkg = { id: 'vis', localPorts: [18111] };
  const ask = async (body) => {
    let answer = null;
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ pkg: 'vis', ...body }))]), { headers: {} });
    await route.routes['POST /sdk/socket'](req, null, { json: (v) => { answer = v; } }, { sdkPackagesCached: async () => ({ packages: [pkg] }) });
    return answer;
  };
  try {
    for (const url of ['ws://localhost:3030/', 'wss://localhost:18111/', 'ws://example.com:18111/', 'ws://u:p@localhost:18111/', 'ws://localhost/', 'nope'])
      assert.equal((await ask({ op: 'open', url })).error, url === 'ws://localhost:3030/' ? 'host_not_allowed' : 'bad_url', url);
    assert.equal((await ask({ op: 'open', url: 'ws://localhost:18111/' })).error, 'port_not_granted', 'declared, not granted');
    assert.equal((await ask({ op: 'jump' })).error, 'bad_request');
    assert.deepEqual(await ask({ op: 'keep', sockets: ['ls_nope'] }), { ok: true, gone: ['ls_nope'] });
  } finally { hub.settings = was; }
});
