// A widget's WebSocket to a program on this PC (local-sockets.js, POST /sdk/socket): only a declared,
// granted port, short text out a few at a time, a large message taken only by its page, closed when its
// grant goes or nobody keeps it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');
const sockets = require('../widget-sdk/local-sockets.js');
const limits = require('../widget-sdk/socket-limits.js');
const parking = require('../widget-sdk/socket-parking.js');
const { SSE_MAX_BUFFERED } = require('../http/sse-limits.js');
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

test('a granted port opens, passes on what the program says from its first word, and takes short messages', async () => {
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
    assert.equal(sockets.send('other', r.socket, 'x').error, 'unknown_socket', 'only its own sockets');
    assert.equal(sockets.send('vis', r.socket, 'x'.repeat(limits.SEND_MAX_BYTES + 1)).error, 'bad_message');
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

// A program that says what each test tells it to, once the socket is open and confirmed.
async function opened(pkg = 'vis') {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const said = new Promise((resolve) => wss.on('connection', resolve));
  await new Promise((resolve) => wss.on('listening', resolve));
  grant(pkg, [wss.address().port]);
  const r = await sockets.open({ pkg, port: wss.address().port, path: '/' });
  assert.equal(r.ok, true, r.error);
  sockets.keep(pkg, [r.socket]);
  return { id: r.socket, ws: await said, close: () => wss.close() };
}

test('a burst of short messages goes out at once and in order, then the pace holds', async () => {
  const was = hub.settings;
  const p = await opened();
  const got = [];
  p.ws.on('message', (d) => got.push(d.toString()));
  const realNow = performance.now;
  try {
    const answers = Array.from({ length: limits.SENDS_PER_WINDOW + 1 }, (_, i) => sockets.send('vis', p.id, String(i)));
    assert.ok(answers.slice(0, -1).every((a) => a.ok));
    assert.equal(answers.at(-1).error, 'rate_limited');
    performance.now = () => realNow.call(performance) + limits.SEND_WINDOW_MS;
    assert.equal(sockets.send('vis', p.id, 'later').ok, true);
    await wait(100);
    assert.deepEqual(got, [...Array.from({ length: limits.SENDS_PER_WINDOW }, (_, i) => String(i)), 'later']);
  } finally { performance.now = realNow; p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a large message stays out of the live stream: its page takes it, once, and no other widget can', async () => {
  const was = hub.settings;
  const p = await opened();
  const sse = listen();
  try {
    const text = 'è'.repeat(103000);                       // 206 KB, what a chat list really weighs
    const bytes = Buffer.alloc(limits.INLINE_MAX_BYTES + 1, 7);
    p.ws.send(text);
    p.ws.send('small');
    p.ws.send(bytes);
    await wait(150);
    const [first, , second] = sse.events.map((e) => e.ref);
    assert.ok(first < second);
    assert.deepEqual(sse.events.map((e) => [e.event, e.ref, e.data]), [['message', first, undefined], ['message', undefined, 'small'], ['message', second, undefined]]);
    assert.deepEqual(sockets.take('other', p.id), { ok: true, messages: [] });
    assert.deepEqual(sockets.take('vis', p.id), { ok: true, messages: [{ ref: first, data: text }, { ref: second, data: bytes.toString('base64'), binary: true }] });
    assert.deepEqual(sockets.take('vis', p.id).messages, [], 'given once');
  } finally { sse.stop(); p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a page that never comes for its large messages costs a bounded amount per widget, closed sockets included', () => {
  const big = Buffer.alloc(limits.MESSAGE_MAX_BYTES);
  const most = parking.PARKED_MAX_BYTES / big.length;
  const ids = Array.from({ length: most * 3 }, (_, i) => 'ls_full' + i);
  parking.park('ls_other', { pkg: 'other', port: 18111 }, big, true);
  for (const id of ids) {   // a program that says one large thing and closes, over and over
    parking.park(id, { pkg: 'vis', port: 18111 }, big, true);
    parking.linger(id);
  }
  const kept = ids.filter((id) => parking.take(id).length);
  assert.deepEqual(kept, ids.slice(-most), 'the newest stay');
  assert.equal(parking.take('ls_other').length, 1, 'another widget loses nothing');
  for (const id of [...ids, 'ls_other']) parking.forget(id);
});

test('one widget at full pace cannot fill the live stream of a page, whatever its messages are made of', async () => {
  const was = hub.settings;
  const p = await opened();
  const written = [];
  const res = { writableLength: 0, write: (chunk) => written.push(Buffer.byteLength(chunk)) };
  sseClients.add(res);
  try {
    const n = limits.INLINE_MAX_BYTES;
    for (const said of ['x'.repeat(n - 11), 'x'.repeat(n), '\u0001'.repeat(n), 'è'.repeat(n / 2), Buffer.alloc(n, 7), Buffer.alloc(6000, 7)]) p.ws.send(said);
    await wait(150);
    assert.equal(written.length, 6);
    const most = Math.max(...written);
    assert.ok(most > n, 'the first fits exactly');
    assert.ok(most * sockets.MAX_SOCKETS_PER_PACKAGE * sockets.MESSAGES_PER_SECOND < SSE_MAX_BUFFERED, `${most} bytes a message`);
  } finally { sseClients.delete(res); p.close(); hub.settings = was; sockets.closeAll(); }
});

test('last words before the program closes can still be taken; a revoked grant or a closing widget leaves nothing', async () => {
  const was = hub.settings;
  const text = 'x'.repeat(limits.INLINE_MAX_BYTES + 1);
  const sent = async (then) => {
    const p = await opened();
    p.ws.send(text);
    if (then) p.ws.close();
    await wait(100);
    return p;
  };
  try {
    const ended = await sent(true);
    assert.equal(sockets.take('vis', ended.id).messages.length, 1);
    ended.close();
    const left = await sent(false);
    sockets.close('vis', left.id);
    assert.deepEqual(sockets.take('vis', left.id).messages, []);
    left.close();
    const revoked = await sent(false);
    grant('vis', []);
    assert.deepEqual(sockets.take('vis', revoked.id), { ok: false, error: 'port_not_granted' });
    revoked.close();
  } finally { hub.settings = was; sockets.closeAll(); }
});

test('a message past the limit closes the socket and says why', async () => {
  const was = hub.settings;
  const p = await opened();
  const sse = listen();
  try {
    p.ws.send(Buffer.alloc(limits.MESSAGE_MAX_BYTES + 1));
    await wait(150);
    assert.deepEqual(sse.events.map((e) => [e.event, e.reason]), [['close', 'message_too_big']]);
  } finally { sse.stop(); p.close(); hub.settings = was; sockets.closeAll(); }
});

test('a program that answers no is told apart from one that is not there', async () => {
  const was = hub.settings;
  const server = require('node:http').createServer((_req, res) => { res.end('ok'); });
  server.on('upgrade', (_req, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    grant('vis', [port]);
    assert.deepEqual(await sockets.open({ pkg: 'vis', port, path: '/' }), { ok: false, error: 'program_refused', status: 403 });
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    assert.deepEqual(await sockets.open({ pkg: 'vis', port, path: '/' }), { ok: false, error: 'connect_failed' });
  } finally { server.close(); hub.settings = was; }
});

// FlowKits Companion (Discord, 28 Dec 2026) answers 403 to `Origin: null` and lets in a client with none.
test('a program that turns web pages away lets in a widget allowed to connect as an app, and only that one', async () => {
  const was = hub.settings;
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient: ({ req }, done) => done(req.headers.origin === undefined, 403) });
  await new Promise((resolve) => wss.on('listening', resolve));
  const port = wss.address().port;
  const as = (localAsApp) => { hub.settings = { sdkWidgets: { enabled: true, grants: { vis: { localPorts: [port], localAsApp } } } }; };
  const refused = { ok: false, error: 'program_refused', status: 403 };
  try {
    as(false);
    assert.deepEqual(await sockets.open({ pkg: 'vis', port, path: '/', asApp: true }), refused, 'asked for, not allowed');
    as(true);
    assert.deepEqual(await sockets.open({ pkg: 'vis', port, path: '/' }), refused, 'allowed once, no longer asked for');
    assert.equal((await sockets.open({ pkg: 'vis', port, path: '/', asApp: true })).ok, true);
    for (const path of ['/session', '/session/abc', '//session', '/%73ession', '/wd/hub/session/abc', '/json/list'])
      assert.equal((await sockets.open({ pkg: 'vis', port, path, asApp: true })).error, 'blocked_address', path);
    assert.equal((await sockets.open({ pkg: 'vis', port, path: '/sessions', asApp: true })).ok, true);
  } finally { sockets.closeAll(); wss.close(); hub.settings = was; }
});
