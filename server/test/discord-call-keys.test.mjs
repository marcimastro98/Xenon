// The camera and screen keys of the Discord tile (js/discord-widget/call-keys.js): Discord only knows how
// to switch, so each press is asked once, and the permission it may lack is asked for on the way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/discord-widget/call-keys.js', import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

function element() {
  const classes = new Set();
  return {
    kids: {}, dataset: {}, textContent: '', classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), has: (name) => classes.has(name) },
    append() {}, after() {}, setAttribute() {}, addEventListener(name, fn) { this[name] = fn; }, closest: () => 'the tile',
    querySelector(sel) { return (this.kids[sel] ??= element()); }, insertBefore(btn) { this.keys = [...(this.keys || []), btn]; },
  };
}

function tile({ answers, granted = true }) {
  const window = {};
  const asked = [];
  const opened = [];
  const state = { scopes: {}, voice: { ok: true, channel: { id: '1' }, camera: false, screen: false } };
  window.DiscordWidgetCameraView = () => ({ open: (mount, confirm) => opened.push({ mount, confirm }), paintCamera() {} });
  vm.runInNewContext(CODE, { window, setTimeout: () => 0, clearTimeout() {}, String, Set });
  const permission = { allowed: () => state.scopes.call !== 'missing', request: async () => { if (granted) state.scopes.call = 'ok'; return granted; }, askOf: () => null, askWords: () => 'why', isRemote: () => false };
  const keys = window.DiscordWidgetCallKeys({ el: element, t: (key, words) => words, ICONS: {}, discordState: state, paint() {}, permission, runAction: async (btn, action) => { asked.push(action.type); return answers.shift(); } });
  const row = element();
  row.querySelector = ((was) => (sel) => (sel === '.dc-cam' && !row.keys ? null : was.call(row, sel)))(row.querySelector);
  const line = element();
  const mount = { querySelector: (sel) => (sel === '.dc-btn-row' ? row : line) };
  keys.paintCallKeys(mount);
  const [camera, screen] = row.keys;
  return { camera, screen, asked, opened, state, says: () => { keys.paintCallKeys(mount); return line.textContent; } };
}

test('the camera is asked once while Discord has not answered', async () => {
  let answer;
  const p = tile({ answers: [new Promise((resolve) => { answer = resolve; }), { ok: true }] });
  p.camera.click();
  await settle();
  const first = p.opened[0].confirm({});
  p.camera.click();
  await settle();
  assert.equal(p.opened.length, 1, 'the key waits for the first answer');
  assert.equal(await p.opened[0].confirm({}), false);
  answer({ ok: true });
  assert.equal(await first, true);
  assert.deepEqual(p.asked, ['discordCamera']);
});

test('a missing permission is asked for, then the same switch, without a second preview', async () => {
  const p = tile({ answers: [{ ok: false, error: 'scope_missing' }, { ok: true }] });
  p.camera.click();
  await settle();
  assert.equal(await p.opened[0].confirm({}), true);
  assert.deepEqual([p.asked, p.opened.length], [['discordCamera', 'discordCamera'], 1]);
});

test('refused, or the call over meanwhile: nothing is switched', async () => {
  const no = tile({ answers: [{ ok: false, error: 'scope_missing' }], granted: false });
  no.screen.click();
  await settle();
  assert.deepEqual(no.asked, ['discordScreen']);
  const left = tile({ answers: [{ ok: false, error: 'scope_missing' }] });
  left.camera.click();
  await settle();
  left.state.voice.channel = null;
  assert.equal(await left.opened[0].confirm({}), false);
  assert.deepEqual(left.asked, ['discordCamera']);
});

test('sharing the screen says where to choose, or that the open game is what is shared', async () => {
  for (const [screen, words] of [['choose', /Choose what to share/], ['game', /sharing the open game/]]) {
    const p = tile({ answers: [{ ok: true, screen }] });
    p.screen.click();
    await settle();
    assert.match(p.says(), words);
  }
});
