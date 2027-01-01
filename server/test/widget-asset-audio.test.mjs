import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { sendTrialAsset, sendWidgetAsset } = require('../widget-sdk/send-asset.js');

// A widget's bundled sound: WebKit asks for a byte range before it plays anything.
let dir; let server; let base;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-asset-'));
  fs.writeFileSync(path.join(dir, 'click.mp3'), Buffer.from('0123456789'));
  server = http.createServer((req, res) => req.url === '/trial'
    ? sendTrialAsset(req, res, { mime: 'audio/mpeg', bytes: Buffer.from('0123456789') }, { csp: "default-src 'none'", assetRoot: '' })
    : sendWidgetAsset(req, res, path.join(dir, 'click.mp3'), { csp: "default-src 'none'", assetRoot: '' }));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
});

after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('audio asset: the whole clip, with its type, the sandbox policy and ranges announced', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'audio/mpeg');
  assert.equal(res.headers.get('content-security-policy'), "default-src 'none'");
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('accept-ranges'), 'bytes');
  assert.equal(await res.text(), '0123456789');
});

test('audio asset: a range request gets that part only', async () => {
  const res = await fetch(base, { headers: { Range: 'bytes=2-4' } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(await res.text(), '234');
});

test('audio asset of a package being tried: ranges too, from memory, never stored', async () => {
  const part = await fetch(`${base}trial`, { headers: { Range: 'bytes=8-99' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 8-9/10');
  assert.equal(part.headers.get('cache-control'), 'no-store');
  assert.equal(await part.text(), '89');
  assert.equal(await (await fetch(`${base}trial`)).text(), '0123456789');
  assert.equal((await fetch(`${base}trial`, { headers: { Range: 'bytes=10-' } })).status, 416);
});
