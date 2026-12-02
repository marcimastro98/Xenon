// A package's theme on the PC's lights (server/js/presets/theme-lights.js): each light keeps its
// effect in the theme's colours, the server takes what it is sent, Undo sends back exactly what was
// there, and the import window's row tells the truth (and turns Xenon's lights on from there).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const { normalizeLighting } = require('../lights/normalize-settings.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const SOURCE = readFileSync(new URL('../js/presets/theme-lights.js', import.meta.url), 'utf8');

// A fake page: a server answering GETs from `answers`, recording POSTs, a toast and a tiny DOM.
function load({ answers = {}, refuse = [] } = {}) {
  const posts = [];
  const toasts = [];
  const fetch = async (url, opts = {}) => {
    const path = String(url);
    if (opts.method === 'POST') {
      posts.push({ path, body: JSON.parse(opts.body) });
      const ok = !refuse.includes(path);
      return { ok, json: async () => (ok ? answers['POST ' + path] || { ok: true } : { ok: false }) };
    }
    const d = answers[path];
    return { ok: d !== undefined, json: async () => d };
  };
  const element = () => ({ type: '', className: '', textContent: '', disabled: false, listeners: {}, removed: false,
    addEventListener(name, fn) { this.listeners[name] = fn; }, remove() { this.removed = true; } });
  const document = { createElement: element };
  const ctx = { fetch, SERVER: '', console, document, XenonToast: { show: (o) => toasts.push(o) } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  return { TL: ctx.ThemeLights, posts, toasts };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

// The shape a real PC saves: a moving look for all lights, a board on its own effect, a hub with one
// look per LED (some a colour, some an effect), a light that follows, one switched off.
const SAVED = {
  animation: { style: 'lava', color: '#ff3d1f', speed: 80, palette: ['#ff3d1f', '#ff7a1a', '#ffb347'], size: 0.6, glow: 0.22, chain: true },
  manualColor: '#ffab35',
  deviceModes: {
    board: { mode: 'animation', color: '#0000ff', anim: { style: 'aurora', color: '#ff3d1f', speed: 72, palette: ['#ff3d1f', '#ffb347'] }, leds: { 65536: '#00e5ff' } },
    hub: { mode: 'custom', color: '#ff0000', leds: { 1: { style: 'candle', color: '#ff9329', speed: 45 }, 2: '#ff0000' } },
    strip: { mode: 'follow' },
    desk: { mode: 'off' },
  },
};

test('every light keeps its effect and takes the theme colours, and the server keeps all of it', () => {
  const { TL } = load();
  const out = plain(TL.themedLighting(SAVED, '#c3132e'));
  assert.deepEqual(out.animation.palette, ['#c3132e', '#6b0a19', '#d86677'], "the theme's accent, a deeper and a lighter one");
  assert.equal(out.animation.style, 'lava');
  assert.equal(out.animation.color, '#c3132e');
  assert.equal(out.animation.speed, 80, 'its speed and knobs stay');
  assert.equal(out.animation.glow, 0.22);
  assert.equal(out.manualColor, '#c3132e');
  assert.deepEqual(out.deviceModes.board.anim, { style: 'aurora', color: '#c3132e', speed: 72, palette: out.animation.palette });
  assert.deepEqual(out.deviceModes.board.leds, { 65536: '#c3132e' });
  assert.deepEqual(out.deviceModes.hub.leds, { 1: { style: 'candle', color: '#c3132e', speed: 45 }, 2: '#c3132e' }, 'a candle stays a candle');
  assert.deepEqual(out.deviceModes.strip, { mode: 'follow' }, 'a light that follows needs nothing: what it follows changed');
  assert.deepEqual(out.deviceModes.desk, { mode: 'off' }, 'a light switched off stays off');
  const kept = normalizeLighting({ enabled: true, ...out });
  assert.deepEqual(kept.deviceModes.hub.leds, out.deviceModes.hub.leds, 'what is sent survives the server');
  assert.equal(kept.animation.palette.length, 3);
  assert.equal(plain(TL.themedLighting({ ...SAVED, manualColor: '' }, '#c3132e')).manualColor, '', 'no colour of its own: none given');
});

test('only a real colour is a theme accent', () => {
  const { TL } = load();
  assert.equal(TL.accentOf({ accent: '#C3132E' }), '#c3132e');
  for (const theme of [null, 'x', {}, { accent: 'red' }, { accent: '#c3132e; x' }]) assert.equal(TL.accentOf(theme), null);
});

test('the row tells whether Xenon drives lights here', () => {
  const { TL } = load();
  assert.equal(TL.lightsState(null), 'cannot');
  assert.equal(TL.lightsState({ available: false, enabled: true }), 'cannot');
  assert.equal(TL.lightsState({ available: true, enabled: false, devices: [] }), 'off');
  assert.equal(TL.lightsState({ available: true, enabled: true, devices: [{ id: 'a', optedIn: false }] }), 'none');
  assert.equal(TL.lightsState({ available: true, enabled: true, devices: [{ id: 'a', optedIn: true }] }), 'ok');
});

test("with Xenon's lights off the row offers to turn them on, right there", async () => {
  const on = { available: true, enabled: true, devices: [{ id: 'hub', optedIn: true }] };
  const { TL, posts } = load({ answers: { 'POST /api/lighting/effects': on } });
  const appended = [];
  const classes = new Set();
  const r = { cb: {}, mt: {}, row: { classList: { toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)) }, querySelector: () => appended.find((b) => !b.removed) || null, appendChild: (b) => appended.push(b) } };
  TL.say(r, { available: true, enabled: false, devices: [] });
  assert.equal(r.cb.disabled, true);
  assert.equal(r.mt.textContent, 'Xenon does not drive your lights yet.');
  assert.ok(classes.has('is-offer'));
  assert.equal(appended[0].textContent, 'Turn on');
  await appended[0].listeners.click({ preventDefault() {} });
  await settle();
  assert.deepEqual(posts[0], { path: '/api/lighting/effects', body: { enabled: true } });
  assert.equal(r.cb.disabled, false, 'turned on, the choice opens');
  assert.equal(r.cb.checked, true);
  assert.ok(!classes.has('is-offer'));
  assert.ok(appended[0].removed, 'the button goes');
});

test('applied, the toast offers Undo, which sends back exactly what was there', async () => {
  const { TL, posts, toasts } = load({ answers: { '/settings': { settings: { lighting: { enabled: true, ...SAVED } } } } });
  assert.equal(await TL.apply('#c3132e'), true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.animation.color, '#c3132e');
  assert.match(toasts[0].title, /theme's colours/);
  toasts[0].actions[0].onClick();
  await settle();
  assert.deepEqual(posts[1].body, { animation: SAVED.animation, manualColor: SAVED.manualColor, deviceModes: SAVED.deviceModes });
});

test('a refused change says so, and nothing is sent without the saved lighting', async () => {
  const refused = load({ answers: { '/settings': { settings: { lighting: SAVED } } }, refuse: ['/api/lighting/effects'] });
  assert.equal(await refused.TL.apply('#c3132e'), false);
  assert.equal(refused.toasts[0].type, 'error');
  const blind = load();
  assert.equal(await blind.TL.apply('#c3132e'), false);
  assert.equal(blind.posts.length, 0);
});
