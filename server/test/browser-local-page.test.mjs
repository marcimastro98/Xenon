import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createRequire } from 'node:module';
import './keep-loop-alive.mjs';
const require = createRequire(import.meta.url);
const { makeLocalPage, localTarget } = require('../windows-tiles/browser-local-page.js');

const REFUSED = 'net::ERR_CONNECTION_REFUSED';
const RETRY_MS = 15;
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await delay(5);
}
const listen = (port) => new Promise((done) => { const s = net.createServer((c) => c.destroy()); s.listen(port, '127.0.0.1', () => done(s)); });
async function freePort() {
  const s = await listen(0);
  const { port } = s.address();
  await new Promise((done) => s.close(done));
  return port;
}

// A page of the hidden browser: `up` says whether its program answers, `at` where the page is.
function setup(up = () => false) {
  const page = { opened: [], at: 'about:' };
  const tile = { streaming: true };
  const tiles = new Map([['t', tile]]);
  const send = async (method, params) => {
    if (method === 'Runtime.evaluate') return { result: { value: page.at } };
    page.opened.push(params.url);
    page.at = up() ? 'http:' : 'chrome-error:';
    return up() ? {} : { errorText: REFUSED };
  };
  return { page, tile, tiles, ...makeLocalPage({ tiles, send, retryMs: RETRY_MS }) };
}

test('a program that starts later gets its page, once, without anybody reloading the tile', async () => {
  const port = await freePort();
  let server = null;
  const { page, tile, goTo } = setup(() => !!server);
  const url = `http://127.0.0.1:${port}/`;
  await goTo('t', tile, 's', url);
  await delay(RETRY_MS * 5);
  assert.deepEqual(page.opened, [url], 'while it is off the page is not loaded over and over');
  server = await listen(port);
  await until(() => page.opened.length > 1);
  await delay(RETRY_MS * 5);
  server.close();
  assert.deepEqual(page.opened, [url, url]);
  assert.equal(tile.localTimer, null, 'and the wait is over');
});

test('nothing is brought back once the person went elsewhere, or the tile is hidden or closed', async () => {
  const server = await listen(0);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const moved = setup();
  await moved.goTo('t', moved.tile, 's', url);
  moved.page.at = 'https:';
  const hidden = setup();
  hidden.tile.streaming = false;
  await hidden.goTo('t', hidden.tile, 's', url);
  const closed = setup();
  await closed.goTo('t', closed.tile, 's', url);
  closed.tiles.delete('t');
  closed.stopWaiting(closed.tile);
  await delay(RETRY_MS * 8);
  for (const one of [moved, hidden, closed]) assert.deepEqual(one.page.opened, [url]);
  hidden.tile.streaming = true;
  await until(() => hidden.page.opened.length > 1);
  assert.ok(hidden.page.opened.length > 1, 'a hidden tile goes on when it is shown again');
  hidden.stopWaiting(hidden.tile);
  server.close();
});

test('only a program of this PC is waited for', async () => {
  assert.deepEqual(localTarget('http://localhost:4790/deck'), { host: 'localhost', port: 4790 });
  assert.deepEqual(localTarget('http://[::1]:81/'), { host: '::1', port: 81 });
  assert.equal(localTarget('https://localhost/').port, 443);
  for (const url of ['http://192.168.1.10:8123/', 'https://example.com/', 'http://localhost.example.com/', '']) assert.equal(localTarget(url), null);
  const { tile, goTo } = setup();
  await goTo('t', tile, 's', 'http://192.168.1.10:8123/');
  assert.equal(tile.localTimer, null);
});
