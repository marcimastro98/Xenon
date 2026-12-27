// js/system/sensor-setup.js: what the one key of Settings, Performance does. The frame reader is
// downloaded first, Windows is asked once and only when it has to be, and "done" is said only
// after the readings are really there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SOURCE = readFileSync(new URL('../js/system/sensor-setup.js', import.meta.url), 'utf8');

// The PC: what is missing, and what the two routes do to it.
function pc({ sensorAccess = 'ok', fpsReader = true, fpsAccess = null, download = true, prompt = 'service', after = {}, afterDownload = {}, looks = true } = {}) {
  const now = { sensorAccess, fpsReader, fpsAccess };
  const did = [];
  const said = [];
  const answer = (body) => ({ ok: true, json: async () => body });
  const window = {};
  const ctx = {
    window,
    setTimeout: (fn) => setTimeout(fn, 0),
    apiJson: async (url) => {
      if (url === '/system') return { sensorAccess: now.sensorAccess };
      // `looks: false`: from the press on, the engine cannot look at the service.
      if (!looks && did.length) return { ok: false, service: null, fpsReader: null, fpsAccess: null };
      return { ok: true, service: null, fpsReader: now.fpsReader, fpsAccess: now.fpsAccess };
    },
    fetch: async (url) => {
      if (url === '/version') { did.push('version'); return answer({}); }
      did.push(url);
      if (url === '/api/gamemode/install-presentmon') {
        if (download === 'offline') throw new Error('offline');
        if (download) Object.assign(now, { fpsReader: true }, afterDownload);
        return answer({ ok: !!download });
      }
      if (prompt === 'dead') throw new Error('socket closed');
      if (prompt === 'service') Object.assign(now, { sensorAccess: 'ok', fpsAccess: null }, after);
      return answer({ ok: true, status: prompt });
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  const press = async () => {
    const need = window.SensorSetup.needOf(...(await window.SensorSetup.state()));
    return window.SensorSetup.turnOn(need, (text) => said.push(text));
  };
  return { press, did, said, now, needOf: window.SensorSetup.needOf };
}

const DOWNLOAD = '/api/gamemode/install-presentmon';
const ASK = '/system/enable-sensors';

test('on a new PC one press downloads the reader, then asks Windows once, and all of it reads', async () => {
  const p = pc({ sensorAccess: 'missing', fpsReader: false, afterDownload: { fpsAccess: 'rights' } });
  const out = await p.press();
  assert.deepEqual(p.did, [DOWNLOAD, ASK], 'in this order: the service takes the reader only when it is there');
  assert.equal(out.ok, true);
  assert.match(out.text, /^Done! FPS in games, CPU temperature/);
  assert.match(p.said[0], /^Downloading the FPS reader/);
  assert.match(p.said[1], /choose Yes.*a few minutes.*blinking shield/, 'the sensor reader is installed too: it takes longer');
});

test('Windows is not asked when nothing needs it', async () => {
  const p = pc({ fpsReader: false });
  const out = await p.press();
  assert.deepEqual(p.did, [DOWNLOAD]);
  assert.deepEqual([out.ok, out.text], [true, 'Done! Start a game and its FPS appear.']);
});

test('a reader Windows then does not let read asks Windows in the same press', async () => {
  const p = pc({ fpsReader: false, afterDownload: { fpsAccess: 'rights' } });
  assert.equal((await p.press()).ok, true);
  assert.deepEqual(p.did, [DOWNLOAD, ASK]);
});

test('only the sensors: no download', async () => {
  const p = pc({ sensorAccess: 'needs_admin' });
  const out = await p.press();
  assert.deepEqual(p.did, [ASK]);
  assert.match(out.text, /^Done! Fan speeds/);
  assert.doesNotMatch(p.said[0], /minutes/);
});

test('a download that fails stops there and can be tried again', async () => {
  for (const download of [false, 'offline']) {
    const p = pc({ sensorAccess: 'missing', fpsReader: false, download });
    const out = await p.press();
    assert.equal(out.ok, false);
    assert.match(out.text, /could not be downloaded/);
    assert.deepEqual(p.did, [DOWNLOAD], 'Windows is not asked for half of it');
  }
});

test('"No" in Windows changes nothing and says so', async () => {
  const p = pc({ sensorAccess: 'needs_admin', prompt: 'declined' });
  const out = await p.press();
  assert.equal(out.ok, false);
  assert.match(out.text, /You cancelled/);
});

test('an answer this page does not know is a failure, never a "done"', async () => {
  for (const prompt of ['weird', undefined]) assert.equal((await pc({ sensorAccess: 'needs_admin', prompt: prompt ?? null }).press()).ok, false);
});

test('"done" waits for the readings, not for the answer', async () => {
  // The setup answered, but the sensors still do not read: a restart of the PC, not "they read now".
  // The key stays, to try again if the restart was not enough.
  for (const sensorAccess of ['needs_admin', null]) {
    const out = await pc({ sensorAccess: 'needs_admin', after: { sensorAccess } }).press();
    assert.equal(out.ok, false, String(sensorAccess));
    assert.match(out.text, /^Permission granted! .*restart your computer/);
  }
});

test('an engine that could not look is not "nothing is missing"', async () => {
  const asked = await pc({ fpsAccess: 'rights', looks: false }).press();
  assert.equal(asked.ok, false);
  assert.doesNotMatch(asked.text, /^Done/);
  const downloaded = await pc({ fpsReader: false, looks: false }).press();
  assert.equal(downloaded.ok, false);
  assert.match(downloaded.text, /did.{1,3}t work/, 'Windows was not asked: no permission to speak of');
});

test('FPS allowed only from the next sign-in: it says to restart, once the rest reads', async () => {
  const p = pc({ sensorAccess: 'needs_admin', fpsAccess: 'rights', after: { fpsAccess: 'signin' } });
  const out = await p.press();
  assert.equal(out.ok, true);
  assert.match(out.text, /restart the PC, and the FPS counter starts/);
});

test('a phone or an older engine that says nothing needs nothing', () => {
  const { needOf } = pc();
  for (const args of [[null, null], [{}, { ok: true }], [{ sensorAccess: 'ok' }, { ok: true, fpsReader: null, fpsAccess: null }]]) {
    const need = needOf(...args);
    assert.deepEqual([need.reader, need.sensors, need.fps, need.prompt, need.outdated], [false, false, false, false, false]);
  }
});
