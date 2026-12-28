// The network of a converted iCUE widget (server/sdk-example/icue-net.js): fetch and XMLHttpRequest
// carried over the host's fetch proxy, one call at a time, a call refused as too soon sent again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { SENDS_PER_WINDOW } = createRequire(import.meta.url)('../widget-sdk/socket-limits.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const NET = fs.readFileSync(path.join(here, '..', 'sdk-example', 'icue-net.js'), 'utf8');

function frame() {
  const posted = [];
  const listeners = [];
  const parent = { postMessage: (m) => posted.push(m) };
  const sandbox = {
    setTimeout, clearTimeout, Promise, URL, Response, Event, EventTarget, DOMException, atob, TypeError, Date, Math, Object, Array, String, Number, JSON, Uint8Array,
    MessageEvent, Blob, CloseEvent: class extends Event { constructor(type, init = {}) { super(type); Object.assign(this, { code: init.code, reason: init.reason, wasClean: init.wasClean }); } },
    location: { href: 'http://127.0.0.1:3030/sdk/widget/w/index.html' },
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    parent,
  };
  sandbox.window = sandbox;
  vm.runInContext(NET, vm.createContext(sandbox));
  const reply = (m) => listeners.forEach((fn) => fn({ source: parent, data: { xenonSdk: 1, type: 'fetch_result', ...m } }));
  const host = (m) => listeners.forEach((fn) => fn({ source: parent, data: { xenonSdk: 1, ...m } }));
  return { win: sandbox, posted, reply, host };
}

const until = async (cond) => { for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); };

test('fetch: the widget\'s call goes to the host and comes back as a Response', async () => {
  const f = frame();
  const answer = f.win.fetch('https://api.example.com/x?q=1', { headers: { Accept: 'application/json', Cookie: 'no' } });
  await until(() => f.posted.length === 1);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...f.posted[0], id: 0 })), { xenonSdk: 1, type: 'fetch', id: 0, url: 'https://api.example.com/x?q=1', method: 'GET', headers: { accept: 'application/json' } });
  f.reply({ id: f.posted[0].id, ok: true, status: 200, contentType: 'application/json', encoding: 'utf8', body: '{"t":21}' });
  const res = await answer;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { t: 21 });
});

test('fetch: a refused call fails as a network error; one refused as too soon is sent again', async () => {
  const f = frame();
  const answer = f.win.fetch('https://api.example.com/a');
  await until(() => f.posted.length === 1);
  f.reply({ id: f.posted[0].id, ok: false, error: 'rate_limited' });
  await until(() => f.posted.length === 2);
  assert.equal(f.posted[1].url, 'https://api.example.com/a');
  f.reply({ id: f.posted[1].id, ok: false, error: 'host_not_allowed' });
  await assert.rejects(answer, (e) => e instanceof TypeError && e.message === 'Failed to fetch' && e.cause === 'host_not_allowed');
});

test('fetch: two calls go one after the other, a second apart', async () => {
  const f = frame();
  f.win.fetch('https://api.example.com/1');
  f.win.fetch('https://api.example.com/2');
  await until(() => f.posted.length === 1);
  const first = Date.now();
  await until(() => f.posted.length === 2);
  assert.ok(Date.now() - first >= 900, 'the host takes one call a second');
});

test('XMLHttpRequest: the ready state, the load event and a JSON answer', async () => {
  const f = frame();
  const xhr = new f.win.XMLHttpRequest();
  const states = [];
  xhr.onreadystatechange = () => states.push(xhr.readyState);
  let loaded = false;
  xhr.addEventListener('load', () => { loaded = true; });
  xhr.responseType = 'json';
  xhr.open('GET', 'https://api.example.com/j');
  xhr.send();
  await until(() => f.posted.length === 1);
  f.reply({ id: f.posted[0].id, ok: true, status: 200, contentType: 'application/json', encoding: 'utf8', body: '{"a":1}' });
  await until(() => loaded);
  assert.deepEqual(states, [1, 4]);
  assert.equal(xhr.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(xhr.response)), { a: 1 });
});

test('fetch to a program on this PC carries only Accept', async () => {
  const f = frame();
  f.win.fetch('http://localhost:8111/state', { headers: { Accept: 'application/json', 'Content-Type': 'text/plain', 'X-Key': 'k' } });
  await until(() => f.posted.length === 1);
  assert.deepEqual({ ...f.posted[0].headers }, { accept: 'application/json' });
});

test('WebSocket to a program on this PC: opened by the host, messages in, text out, closed', async () => {
  const f = frame();
  const ws = new f.win.WebSocket('ws://localhost:16329/');
  const seen = [];
  ws.onopen = () => seen.push('open');
  ws.onmessage = (e) => seen.push('msg ' + e.data);
  ws.onclose = (e) => seen.push('close ' + e.code);
  const open = f.posted.find((m) => m.type === 'socket');
  assert.deepEqual([open.op, open.url], ['open', 'ws://localhost:16329/']);
  assert.throws(() => ws.send('early'), /not open/);
  f.host({ type: 'socket_result', id: open.id, ok: true, socket: 'ls_1' });
  assert.equal(ws.readyState, 1);
  f.host({ type: 'socket_event', socket: 'ls_1', event: 'message', data: '{"bars":[3]}' });
  f.host({ type: 'socket_event', socket: 'ls_2', event: 'message', data: 'not mine' });
  for (let i = 0; i < SENDS_PER_WINDOW + 1; i++) ws.send(String(i));
  const sent = () => f.posted.filter((m) => m.op === 'send').map((m) => m.data);
  await until(() => sent().length === SENDS_PER_WINDOW);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(sent(), Array.from({ length: SENDS_PER_WINDOW }, (_, i) => String(i)), 'in order, and one more waits for the host');
  f.host({ type: 'socket_event', socket: 'ls_1', event: 'close', reason: 'closed' });
  assert.deepEqual(seen, ['open', 'msg {"bars":[3]}', 'close 1000']);
  assert.equal(ws.readyState, 3);
});

test('WebSocket anywhere but this PC, or refused by the host, fails like a browser one', async () => {
  const f = frame();
  const far = new f.win.WebSocket('wss://example.com/live');
  const events = [];
  far.onerror = () => events.push('error');
  far.onclose = (e) => events.push('close ' + e.code);
  const near = new f.win.WebSocket('ws://localhost:8111/');
  near.onclose = (e) => events.push('near ' + e.code + ' ' + e.reason);
  const open = f.posted.find((m) => m.type === 'socket');
  assert.equal(open.url, 'ws://localhost:8111/', 'nothing is posted for the far one');
  f.host({ type: 'socket_result', id: open.id, ok: false, error: 'port_not_granted' });
  await until(() => events.length === 3);
  assert.deepEqual(events.sort(), ['close 1006', 'error', 'near 1006 port_not_granted']);
});
