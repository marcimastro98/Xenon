// The network of a converted iCUE widget (server/sdk-example/icue-net.js): fetch and XMLHttpRequest
// carried over the host's fetch proxy, one call at a time, a call refused as too soon sent again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const NET = fs.readFileSync(path.join(here, '..', 'sdk-example', 'icue-net.js'), 'utf8');

function frame() {
  const posted = [];
  const listeners = [];
  const parent = { postMessage: (m) => posted.push(m) };
  const sandbox = {
    setTimeout, clearTimeout, Promise, URL, Response, Event, EventTarget, DOMException, atob, TypeError, Date, Math, Object, Array, String, Number, JSON, Uint8Array,
    location: { href: 'http://127.0.0.1:3030/sdk/widget/w/index.html' },
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    parent,
  };
  sandbox.window = sandbox;
  vm.runInContext(NET, vm.createContext(sandbox));
  const reply = (m) => listeners.forEach((fn) => fn({ source: parent, data: { xenonSdk: 1, type: 'fetch_result', ...m } }));
  return { win: sandbox, posted, reply };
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
