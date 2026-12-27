// Settings, Phone on the PC (js/remote-access-page/): one key brings a phone in, through the same step as
// the first run (js/usage-ask/phone-step.js), and under it the switch, the devices and what they can do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FILES = ['js/remote-access-page/setup-words.js', 'js/remote-access-page/rows.js', 'js/remote-access-page/remote-access-page.js'];
const OPEN = { ok: true, enabled: true, addresses: ['192.0.2.7', '192.0.2.8'], port: 3030, devices: [], maxDevices: 3, httpsSupported: true };
const device = (n, more = {}) => ({ id: 'd-' + n, name: 'Phone ' + n, lastSeenAt: Date.now() - n * 60000, lastIp: '192.0.2.' + n, ...more });

async function panel(status, { remote = false } = {}) {
  const { document } = makeDom();
  document.documentElement.lang = 'en';
  document.createTextNode = (text) => Object.assign(document.createElement('span'), { textContent: text });
  const mount = Object.assign(document.createElement('div'), { id: 'settings-remote-access' });
  document.body.append(mount);
  const asked = [];
  const opened = [];
  const ctx = {
    document, console, Intl, SERVER: '', t: (key) => key, __xenonRemote: remote,
    UsageAskWalk: { openPhone: () => opened.push('phone') },
    Pwa: { pushState: async () => ({ supported: true, secure: true, subscribed: false }) },
    setInterval: () => 1, clearInterval() {},
    fetch: async (url, init) => {
      if (init?.body) asked.push([url, JSON.parse(init.body)]);
      return { ok: true, status: 200, json: async () => status };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  FILES.forEach((file) => vm.runInContext(src(file), ctx, { filename: file }));
  await ctx.RemoteAccessPage.refresh();
  await settle();
  const key = (text) => mount.querySelectorAll('button').find((b) => b.textContent === text);
  return { mount, asked, opened, key, text: () => mount.textContent };
}

test('off: what it is, one green key, the switch, and what turning it on means', async () => {
  const p = await panel({ ok: true, enabled: false, devices: [] });
  const add = p.key('usage_phone_title');
  assert.ok(add.classList.contains('primary'));
  assert.equal(p.mount.querySelectorAll('.primary').length, 1, 'one thing to press');
  assert.equal(p.mount.querySelector('.settings-check').checked, false);
  assert.match(p.text(), /ra_limits_title/);
  assert.doesNotMatch(p.text(), /ra_devices|ra_guide_group_away|ra_notif_title/, 'nothing that needs it on');
  add.click();
  assert.deepEqual(p.opened, ['phone'], 'the step of the first run, which opens the door on its own key');
  assert.deepEqual(p.asked, [], 'the key by itself opens nothing to the network');
});

test('on, with nobody in: the key is still the thing to press, and no address stands there to be read', async () => {
  const p = await panel(OPEN);
  assert.ok(p.key('usage_phone_title').classList.contains('primary'));
  assert.match(p.text(), /ra_devices \(0\/3\)ra_no_devices/);
  assert.equal(p.mount.querySelector('.ra-address'), null);
});

test('with devices: their names and when they were seen, the address to come back to, and a quiet key', async () => {
  const p = await panel({ ...OPEN, devices: [device(5), device(1440 * 2)] });
  assert.equal(p.key('usage_phone_title').classList.contains('primary'), false);
  assert.deepEqual(p.mount.querySelectorAll('.ra-device-name').map((n) => n.value), ['Phone 5', 'Phone 2880']);
  assert.deepEqual(p.mount.querySelectorAll('.ra-device-meta').map((n) => n.children[0].textContent), ['ra_last_seen 5 min. ago', 'ra_last_seen 2 days ago']);
  assert.equal(p.mount.querySelector('.ra-address code').textContent, 'http://192.0.2.7:3030');
  assert.match(p.mount.querySelector('.ra-address').textContent, /ra_address_alt 192\.0\.2\.8/);
  assert.ok(p.key('ra_revoke_all'));
  const one = await panel({ ...OPEN, devices: [device(5)] });
  assert.equal(one.key('ra_revoke_all'), undefined, 'one device has its own Remove');
  p.mount.querySelectorAll('.ra-device button')[0].click();
  await settle();
  assert.deepEqual(p.asked, [['/api/remote-access/revoke', { id: 'd-5' }]]);
});

test('with the secure door up its one name is the address, and the others are not offered', async () => {
  const p = await panel({ ...OPEN, devices: [device(1)], httpsEnabled: true, https: { running: true, url: 'https://pc.tail0.ts.net' } });
  assert.equal(p.mount.querySelector('.ra-address code').textContent, 'https://pc.tail0.ts.net');
  assert.doesNotMatch(p.text(), /ra_address_alt/);
});

test('as many devices as it takes: no more can be asked in', async () => {
  const p = await panel({ ...OPEN, devices: [device(1), device(2), device(3)] });
  assert.equal(p.key('usage_phone_title').disabled, true);
});

test('on a paired phone there is no key: a device never brings another one in', async () => {
  const p = await panel(OPEN, { remote: true });
  assert.equal(p.key('usage_phone_title'), undefined);
  assert.match(p.text(), /ra_pc_only/);
  assert.match(p.text(), /ra_notif_title/, 'its own notifications are here');
});

test('the seven-step guide is gone: one step, the same wherever a phone is brought in', () => {
  assert.doesNotMatch(src('index.html'), /remote-access-guide/);
  for (const file of FILES) assert.doesNotMatch(src(file), /RemoteAccessGuide|pairingSheet/, file);
  assert.match(src('js/paired/surface-picker.js'), /openSettings\('phone'\)/);
});
