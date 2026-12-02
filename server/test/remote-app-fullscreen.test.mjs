// #181: the installed app in full screen, for a tablet that is a desk screen. One stored
// boolean (remoteAccess.fullscreen, off by default), one switch on the PC (POST
// /api/remote-access/fullscreen) and the manifest that reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';

const require = createRequire(import.meta.url);
const { hub } = require('../settings/current.js');
const { branches: appRoutes } = require('../paired/routes.js');
const { normalizeHubConnections } = require('../settings/normalize-connections.js');
const { HUB_DEFAULTS_CONNECTIONS } = require('../settings/defaults-connections.js');

async function manifest() {
  let body = '';
  await appRoutes['GET /manifest.webmanifest']({}, { writeHead() {}, end: (b) => { body = b; } });
  return JSON.parse(body);
}

test('the manifest says standalone, and full screen only when it was chosen', async () => {
  const before = hub.settings;
  try {
    hub.settings = {};
    assert.equal((await manifest()).display, 'standalone', 'nothing chosen: as it always was');
    hub.settings = { remoteAccess: { enabled: true, https: true, fullscreen: true } };
    assert.equal((await manifest()).display, 'fullscreen');
    hub.settings = { remoteAccess: { fullscreen: 'yes' } };
    assert.equal((await manifest()).display, 'standalone', 'only a real true turns it on');
  } finally { hub.settings = before; }
});

test('the choice is stored as a boolean beside the doors, off by default', () => {
  assert.equal(HUB_DEFAULTS_CONNECTIONS.remoteAccess.fullscreen, false);
  assert.equal(normalizeHubConnections({}).remoteAccess.fullscreen, false);
  assert.equal(normalizeHubConnections({ remoteAccess: { fullscreen: true } }).remoteAccess.fullscreen, true);
  assert.equal(normalizeHubConnections({ remoteAccess: { fullscreen: 1 } }).remoteAccess.fullscreen, false);
  const both = normalizeHubConnections({ remoteAccess: { enabled: true, https: true, fullscreen: true } }).remoteAccess;
  assert.deepEqual(both, { enabled: true, https: true, fullscreen: true });
});

test('the switch changes full screen alone and leaves the doors as they were', async () => {
  const before = hub.settings;
  let stored = { rev: 4, remoteAccess: { enabled: true, https: true } };
  // The settings file is never touched: read and write answer from memory here.
  const stub = (file, exports) => { const id = require.resolve(file); require.cache[id] = { id, filename: id, loaded: true, exports }; };
  delete require.cache[require.resolve('../paired/routes-installed-app.js')];
  stub('../settings/read.js', { readHubSettingsForUpdate: async () => stored, readHubSettings: async () => stored });
  stub('../settings/write.js', { writeHubSettings: async (next) => { stored = next; return next; } });
  const { routes } = require('../paired/routes-installed-app.js');
  const { readBody } = require('../http/read-body.js');
  const post = async (value) => {
    let answer = null;
    const req = Readable.from([Buffer.from(JSON.stringify({ value }))]);
    await routes['POST /api/remote-access/fullscreen'](req, {}, { json: (o) => { answer = o; }, err500: (m) => { throw new Error(m); }, readBody });
    return answer;
  };
  try {
    assert.deepEqual(await post(true), { ok: true, fullscreen: true });
    assert.deepEqual(stored.remoteAccess, { enabled: true, https: true, fullscreen: true });
    assert.ok(stored.rev > 4, 'a new rev, so every open dashboard reads it');
    await post('true');
    assert.equal(stored.remoteAccess.fullscreen, false, 'anything but true is off');
    assert.equal(stored.remoteAccess.https, true);
  } finally {
    hub.settings = before;
    for (const f of ['../settings/read.js', '../settings/write.js', '../paired/routes-installed-app.js']) delete require.cache[require.resolve(f)];
  }
});

test('the route is a feature route, never a branch of server.js', () => {
  const fr = require('node:fs').readFileSync(new URL('../feature-routes.js', import.meta.url), 'utf8');
  assert.match(fr, /require\('\.\/paired\/routes-installed-app\.js'\)/);
});

test('the status says what was chosen, so the switch shows it', () => {
  const src = require('node:fs').readFileSync(new URL('../paired/routes-access.js', import.meta.url), 'utf8');
  assert.match(src, /fullscreen: hub\.settings\?\.remoteAccess\?\.fullscreen === true,/);
});

// The switch on the PC's phone page (js/remote-access-page/rows.js): there once the secure
// door was asked for, showing what was chosen, and posting the new choice.
test('the page offers the switch where an app can be installed, and posts the choice', async () => {
  const { makeDom } = await import('./mini-dom.mjs');
  const { readFileSync } = await import('./browser-source.mjs');
  const vm = await import('node:vm');
  const { document } = makeDom();
  const window = {};
  vm.runInNewContext(readFileSync(new URL('../js/remote-access-page/rows.js', import.meta.url), 'utf8'),
    { window, document, t: (k) => k });
  const { appendInstalledApp } = window.RemoteAccessPageRows;
  const page = document.createElement('div');
  const posts = [];
  const act = (p, body) => posts.push([p, body]);
  appendInstalledApp(page, { httpsEnabled: false, fullscreen: true }, act);
  assert.equal(page.children.length, 0, 'no secure door: no app to install, no switch');
  appendInstalledApp(page, { httpsEnabled: true, fullscreen: true }, act);
  const input = page.querySelector('input');
  assert.equal(input.checked, true, 'it shows what was chosen');
  input.checked = false;
  input.dispatchEvent({ type: 'change' });
  assert.equal(JSON.stringify(posts), JSON.stringify([['/api/remote-access/fullscreen', { value: false }]]), 'the body comes from the page context');
  assert.equal(input.disabled, true, 'one change at a time, until the page reads the state again');
});
