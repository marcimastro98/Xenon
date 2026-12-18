// Settings → Performance, the PresentMon row. Installing PresentMon is half of
// the FPS on Windows: until Windows lets Xenon trace (fps-access.js), the counter
// stays empty. The row used to vanish on install, which read as "done"; a user
// on Discord installed it, saw no FPS and had no idea a permission was missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SOURCE = readFileSync(new URL('../js/settings/game-mode.js', import.meta.url), 'utf8');

function el() {
  return {
    hidden: true, disabled: false, textContent: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
  };
}

// status: /api/gamemode/status; access: /api/sensor-service fpsAccess (or 'fail').
function rig({ status, access = null }) {
  const els = { 'settings-gamemode-install-row': el(), 'settings-gamemode-note': el(), 'settings-gamemode-install': el() };
  const calls = { sensorCards: 0, status: [] };
  const reply = (body) => ({ ok: true, json: async () => body });
  const ctx = {
    SERVER: '',
    $: (id) => els[id] || null,
    t: (k) => `[${k}]`,
    setSettingsStatus: (k) => calls.status.push(k),
    fetch: async (url) => {
      if (url === '/api/gamemode/status') return reply(status);
      if (url === '/api/sensor-service') {
        if (access === 'fail') throw new Error('offline');
        return reply({ ok: true, fpsAccess: access });
      }
      if (url === '/api/gamemode/install-presentmon') { status = { ...status, presentMonAvailable: true }; return reply({ ok: true }); }
      throw new Error('unexpected ' + url);
    },
    window: { SensorAccess: { initSettings: () => { calls.sensorCards++; } } },
  };
  // The dashboard's own helper (js/utils/page-and-text.js): null on any failure.
  ctx.apiJson = async (path, opts) => {
    try { return await (await ctx.fetch(path, opts)).json(); } catch { return null; }
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  return { ctx, els, calls, row: els['settings-gamemode-install-row'], note: els['settings-gamemode-note'], btn: els['settings-gamemode-install'] };
}

const WIN = { fpsBackend: 'presentmon', fpsAvailable: false, presentMonAvailable: false };
const INSTALLED = { ...WIN, fpsAvailable: true, presentMonAvailable: true };

test('not installed: the row offers the install', async () => {
  const r = rig({ status: WIN });
  await r.ctx.refreshGameModeStatus();
  assert.equal(r.row.hidden, false);
  assert.equal(r.btn.hidden, false);
  assert.equal(r.note.attrs['data-i18n'], 'settings_gamemode_need_tool');
});

test('installed but Windows has not allowed it: the row stays and says so, without the install button', async () => {
  const r = rig({ status: INSTALLED, access: 'rights' });
  await r.ctx.refreshGameModeStatus();
  assert.equal(r.row.hidden, false);
  assert.equal(r.btn.hidden, true);
  assert.equal(r.note.attrs['data-i18n'], 'settings_gamemode_need_access');
  assert.equal(r.note.textContent, '[settings_gamemode_need_access]');
});

test('installed and allowed from the next sign-in: the row says to sign out and back in', async () => {
  const r = rig({ status: INSTALLED, access: 'signin' });
  await r.ctx.refreshGameModeStatus();
  assert.equal(r.row.hidden, false);
  assert.equal(r.btn.hidden, true);
  assert.equal(r.note.attrs['data-i18n'], 'settings_gamemode_need_signin');
});

test('installed and readable, or the state unknown: nothing to say', async () => {
  for (const access of [null, 'fail']) {
    const r = rig({ status: INSTALLED, access });
    r.row.hidden = false;
    await r.ctx.refreshGameModeStatus();
    assert.equal(r.row.hidden, true, String(access));
  }
});

test('an install that succeeds shows what is left and rebuilds the permission card', async () => {
  const r = rig({ status: WIN, access: 'rights' });
  await r.ctx.installPresentMon(r.btn);
  assert.deepEqual(r.calls.status, ['settings_gamemode_installing', 'settings_gamemode_installed']);
  assert.equal(r.note.attrs['data-i18n'], 'settings_gamemode_need_access');
  assert.equal(r.row.hidden, false);
  assert.equal(r.calls.sensorCards, 1);
});

test('the sensors card names the FPS when the same prompt would grant them', () => {
  const src = readFileSync(new URL('../js/system/sensor-access.js', import.meta.url), 'utf8');
  assert.match(src, /fpsAccess === 'rights'/);
  assert.match(src, /t\('sensors_fps_too'/);
});

test('the new lines exist, translated, in all 11 languages', () => {
  for (const k of ['settings_gamemode_need_access', 'settings_gamemode_need_signin', 'sensors_fps_too']) {
    const values = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pt', 'ru', 'zh'].map((code) => {
      const src = readFileSync(new URL(`../js/i18n/${code}.js`, import.meta.url), 'utf8');
      const m = src.match(new RegExp(`^\\s+${k}: '((?:[^'\\\\]|\\\\.)+)',$`, 'm'));
      assert.ok(m, `${k} in ${code}`);
      return m[1];
    });
    assert.equal(new Set(values).size, 11, `${k} translated`);
  }
});
