// The on-screen alerts window of "widgets only" (js/alerts/screen-alerts.js): which
// alerts it shows under which settings, the chime it asks the server for, and
// the card rectangles it hands the shell so every other click goes through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partsOf, readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const AlertToasts = require('../js/alerts/alert-toasts.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('../js/alerts/screen-alerts.js');

const tick = () => new Promise((r) => setImmediate(r));

// `widgetsOnly`: the use the window was made for. With the dashboard up it opens
// for Bit's vitals popup alone (js/layers-shell/layers-shell.js).
async function boot({ settings = {}, shell = true, dpr = 2, sounds = true, update = {}, store = {}, widgetsOnly = true } = {}) {
  const shown = [];
  const dismissed = [];
  const posts = [];
  const signals = [];
  const captures = [];
  const listeners = {};
  const timers = [];
  const frames = [];
  const cards = [];
  const callLists = [];
  let seeds = 0;
  const intervals = [];
  const classes = new Set();
  let afterLoad = null;
  let release = null;
  let releaseChecks = 0;
  let messages = null;
  let messageChecks = 0;
  const sheets = [];
  const docListeners = {};
  let observed = null;
  const location = { reload() {} };
  Object.defineProperty(location, 'href', { set: (v) => signals.push(v), get: () => '' });
  const window = {
    ScreenRelease: { start(deps) { release = deps; }, check() { releaseChecks += 1; } },
    BitMessages: { start(deps) { messages = deps; }, check() { messageChecks += 1; }, openSheet: (req) => sheets.push(req) },
    location,
    devicePixelRatio: dpr,
    __XENON_LAYER_SHELL__: shell,
    AlertToasts,
    UsageMode: { widgetsOnly: () => widgetsOnly },
    XenonToast: { show: (o) => shown.push(o), dismiss: (id) => dismissed.push(id) },
    XenonSound: { play: () => { throw new Error('the page cue would be silent'); } },
    XenonNative: { afterLoad: (fn) => { afterLoad = fn; } },
    CallModal: { onCalls: (d) => callLists.push(d.calls.length), seed: () => { seeds += 1; } },
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
  };
  const document = {
    documentElement: { lang: 'en' },
    body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) } },
    querySelectorAll: (sel) => (sel.startsWith('.xtoast-stack > .xtoast:not(.xtoast-out, .xtoast-leaving), .call-overlay > .call-card') ? cards : []),
    addEventListener(type, fn) { docListeners[type] = fn; },
    hidden: false,
  };
  class EventSource {
    constructor(url) { this.url = url; }
    addEventListener(type, fn) { listeners[type] = fn; }
  }
  const ctx = {
    window,
    document,
    lang: 'en',
    i18n: { en: {} },
    t: (k) => ({ guardian_alert_mem: 'RAM {v}%', airflow_rise_title: 'The fans are speeding up', airflow_why_heat_gpu: 'The graphics card is working: the fans follow it.' })[k] || k,
    normalizeLangCode: (v) => v || '',
    notifSoundsOn: () => sounds,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    timeParts: (extra) => ({ ...extra, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }),
    SERVER: 'http://127.0.0.1:3030',
    ThemeTokens: { applySkin() {}, derivePalette() { return {}; }, applyPalette() {}, applyMaterial() {}, applyFont() {} },
    DeckErrorText: require('../js/deck/deck-error-text.js'),
    CaptureToast: { onCapture: (d) => captures.push(d), onRecording() {}, onReplay() {} },
    AlertToasts,
    EventSource,
    MutationObserver: class { constructor(fn) { observed = fn; } observe() {} },
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    clearInterval: (id) => { intervals[id - 1] = null; },
    fetch: async (url, opts = {}) => {
      if (url.endsWith('/settings')) return { ok: true, json: async () => ({ settings }) };
      if (url.endsWith('/update/check')) return { ok: true, json: async () => update };
      if (opts.method === 'POST') posts.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, json: async () => ({}) };
    },
  };
  ctx.window.document = document;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  await tick(); await tick(); await tick();
  const emit = (type, data) => listeners[type]({ data: JSON.stringify(data) });
  const load = () => afterLoad && afterLoad();
  const settle = () => { while (frames.length) frames.shift()(); while (timers.length) timers.shift()(); };
  const addCard = (r, rolling = false) => cards.push({ getBoundingClientRect: () => r, closest: () => (rolling ? {} : null) });
  return { doc: document, win: window, frames, docEvent: (type) => docListeners[type](), mutate: () => observed(), release: () => release, releaseChecks: () => releaseChecks, messages: () => messages, messageChecks: () => messageChecks, shown, dismissed, store, posts, signals, sheets, captures, classes, emit, load, settle, addCard, cards, listeners, window, callLists, intervals, seeds: () => seeds };
}

test('the fans climbing: why, as a pop-up, unless pop-ups are off', async () => {
  const on = await boot();
  on.emit('airflow_rise', { reason: 'heat-gpu', from: 25, to: 45, at: 1 });
  assert.equal(on.shown.length, 1);
  assert.equal(on.shown[0].title, 'The fans are speeding up');
  assert.equal(on.shown[0].message, 'The graphics card is working: the fans follow it.');
  on.shown[0].actions[0].onClick();
  await tick();
  assert.ok(on.posts.at(-1).url.endsWith('/screen-menu'));
  assert.deepEqual(on.posts.at(-1).body, { open: true, section: 'airflow' }, 'a tap opens Fans in the menu');
  on.emit('airflow_rise', { reason: 'idle' });
  assert.equal(on.shown.length, 1, 'a reason that does not raise the fans says nothing');
  const off = await boot({ settings: { notifications: { popups: false } } });
  off.emit('airflow_rise', { reason: 'heat-gpu', from: 25, to: 45, at: 1 });
  assert.equal(off.shown.length, 0);
});

test('routine alerts follow the Notifiche switches, the alerts switch covers everything', async () => {
  const on = await boot();
  on.emit('stocks_alert', { symbol: 'AAPL', dir: 'up', changePct: 5 });
  assert.equal(on.shown.length, 1);

  const popupsOff = await boot({ settings: { notifications: { popups: false } } });
  popupsOff.emit('stocks_alert', { symbol: 'AAPL', dir: 'up', changePct: 5 });
  popupsOff.emit('timer_done', { label: 'Pasta' });
  assert.deepEqual(popupsOff.shown.map((s) => s.type), ['timer']);

  const off = await boot({ settings: { notifications: { onScreen: false } } });
  off.emit('stocks_alert', { symbol: 'AAPL', dir: 'up', changePct: 5 });
  off.emit('timer_done', { label: 'Pasta' });
  off.emit('capture', { kind: 'screenshot' });
  assert.equal(off.shown.length, 0);
  assert.equal(off.captures.length, 0);
  assert.equal(off.posts.length, 0);
});

test('a timer asks the server for the chime; Guardian needs Guardian on', async () => {
  const b = await boot();
  b.emit('timer_chime', { label: '', every: 60 });
  assert.deepEqual(b.posts.map((p) => [p.url, p.body.kind]), [['http://127.0.0.1:3030/api/chime', 'wake']]);
  b.emit('guardian_alert', { type: 'cpu', value: 95 });
  assert.equal(b.shown.length, 1);

  const g = await boot({ settings: { aiFeatures: { enabled: true, guardian: true } } });
  g.emit('guardian_alert', { type: 'mem', value: 93 });
  assert.equal(g.shown.length, 1);
  assert.deepEqual([g.shown[0].type, g.shown[0].title], ['warning', 'RAM 93%']);
});

test('a card cue is played by the server: the page never gets the click audio needs', async () => {
  const b = await boot();
  for (const type of ['warning', 'error', 'notification', 'update', 'timer', 'info', 'success']) b.window.XenonSound.play(type);
  assert.deepEqual(b.posts.map((p) => p.body.kind), ['warning', 'error', 'notification', 'update'],
    'timer has its own chime, info/success are silent');
  const quiet = await boot({ sounds: false });
  quiet.window.XenonSound.play('warning');
  assert.equal(quiet.posts.length, 0, 'the Notifiche sounds switch still rules');
});

test('an incoming call shows the call card and rings through the server', async () => {
  const b = await boot();
  assert.equal(b.seeds(), 1, 'a call already ringing when the window opened is asked for');
  b.emit('calls', { calls: [{ id: 'c1' }] });
  assert.deepEqual(b.callLists, [1]);
  b.window.XenonSound.ring(true);
  b.window.XenonSound.ring(true);
  const rings = () => b.posts.filter((p) => p.body.kind === 'ring').length;
  assert.equal(rings(), 1, 'asked on every paint, rings once per cycle');
  const tick = b.intervals.filter(Boolean).at(-1);
  tick();
  assert.equal(rings(), 2);
  b.window.XenonSound.ring(false);
  assert.equal(b.intervals.filter(Boolean).includes(tick), false, 'the ring stops with the card');

  const off = await boot({ settings: { notifications: { onScreen: false } } });
  assert.equal(off.seeds(), 0);
  off.emit('calls', { calls: [{ id: 'c1' }] });
  assert.deepEqual(off.callLists, [0], 'alerts off: the card stays closed');
  const quiet = await boot({ sounds: false });
  quiet.window.XenonSound.ring(true);
  assert.equal(quiet.posts.length, 0);
});

test('a calendar reminder shows its card and its alarm, whatever the pop-up switches say', async () => {
  const b = await boot({ settings: { notifications: { popups: false } } });
  b.emit('calendar_reminder', { id: 'a', title: 'Dentist', startsAt: '2026-10-27T11:05:00Z', feed: false });
  assert.equal(b.shown.length, 1);
  assert.equal(b.shown[0].type, 'reminder');
  assert.equal(b.shown[0].title, 'Dentist');
  assert.match(b.shown[0].message, /11:05/);
  assert.deepEqual(b.posts.map((p) => p.body.kind), ['reminder']);
  const quiet = await boot({ sounds: false });
  quiet.emit('calendar_reminder', { id: 'a', title: 'Dentist', startsAt: '2026-10-27T11:05:00Z' });
  assert.equal(quiet.shown.length, 1);
  assert.equal(quiet.posts.length, 0, 'the Notifiche sounds switch silences the alarm');
  const off = await boot({ settings: { notifications: { onScreen: false } } });
  off.emit('calendar_reminder', { id: 'a', title: 'Dentist', startsAt: '2026-10-27T11:05:00Z' });
  assert.deepEqual([off.shown.length, off.posts.length], [0, 0]);
});

test('a benchmark card can show its file; captures go to the shared capture toasts', async () => {
  const b = await boot();
  b.emit('benchmark', { result: { ok: true, avgFps: 100, low1Fps: 60 } });
  b.shown[0].actions[0].onClick();
  assert.deepEqual(b.posts.at(-1).body, { type: 'benchmark', mode: 'reveal' });
  b.emit('capture', { kind: 'screenshot', id: 'c1' });
  assert.equal(b.captures.length, 1);
  // A broken payload never stops the stream.
  assert.doesNotThrow(() => b.listeners.stocks_alert({ data: '{' }));
});

test('game mode holds routine cards back like on the dashboard', async () => {
  const b = await boot();
  b.emit('status', { gaming: true });
  assert.ok(b.classes.has('game-mode'));
  // A light status update says nothing about the game.
  b.emit('status', { cpu: 3 });
  assert.ok(b.classes.has('game-mode'));
  b.emit('status', { gaming: false });
  assert.ok(!b.classes.has('game-mode'));
  const off = await boot({ settings: { gameMode: false } });
  off.emit('status', { gaming: true });
  assert.ok(!off.classes.has('game-mode'));
});

test('the window is cut to the cards, in device pixels, only once loaded and once per change', async () => {
  const b = await boot({ dpr: 2 });
  b.addCard({ left: 100, top: 16, width: 300, height: 80 });
  b.settle();
  assert.equal(b.signals.length, 0, 'nothing before the page has loaded');
  b.load();
  b.settle();
  assert.deepEqual(b.signals, ['xenon-app:alert-rects?d=' + encodeURIComponent('180,12,640,200')]);
  b.settle();
  assert.equal(b.signals.length, 1, 'the same cards are not sent twice');
  b.cards.length = 0;
  b.settle();
  // A load sends again; the settle after it is deduplicated.
  b.load();
  b.settle();
  assert.equal(b.signals.at(-1), 'xenon-app:alert-rects?d=');
});

test('in a browser tab there is no shell to signal', async () => {
  const b = await boot({ shell: false });
  b.addCard({ left: 0, top: 0, width: 10, height: 10 });
  b.load();
  b.settle();
  assert.equal(b.signals.length, 0);
});

test('the page loads what it uses, in order', () => {
  const html = read('../screen-alerts.html');
  const order = ['js/utils.js', 'js/state.js', 'layer-i18n.js', 'js/look/theme-tokens.js', ...partsOf('server/js/native-bridge.js').map((file) => file.slice('server/'.length)), 'js/alerts/toast.js',
    'js/alerts/alert-toasts.js', 'js/deck/deck-error-text.js', 'js/capture-toast/capture-toast.js', ...partsOf('server/js/call-modal/call-modal.js').map((file) => file.slice('server/'.length)), 'js/ai/screen-bit.js', 'js/alerts/screen-alerts.js'];
  const at = order.map((f) => html.indexOf(`src="${f}"`));
  assert.ok(at.every((i) => i > 0), JSON.stringify(at));
  assert.deepEqual(at.slice().sort((a, b) => a - b), at);
  assert.doesNotMatch(html, /src="js\/main\.js"/);
  assert.doesNotMatch(html, /src="js\/ai\/ai\.js"/, 'Bit loads only when called');
  assert.match(html, /<template id="screen-bit-markup"><!-- bit markup --><\/template>/);
});

test('the automatic update last minute: one card, "In an hour" postpones, any other phase closes it', async () => {
  const b = await boot();
  b.emit('update_auto', { phase: 'countdown', version: 'v4.12.0', seconds: 60, endsAt: 1 });
  assert.equal(b.shown.length, 1);
  const card = b.shown[0];
  assert.deepEqual([card.type, card.title, card.duration, card.important], ['update', 'Update in a minute', 60000, true]);
  assert.equal(card.message, 'Version 4.12.0. The app restarts on its own.');
  card.actions[0].onClick();
  await tick();
  assert.deepEqual(b.posts.map((p) => p.url), ['http://127.0.0.1:3030/update/auto/postpone']);
  b.emit('update_auto', { phase: 'countdown', version: '4.12.0', seconds: 60 });
  assert.deepEqual(b.dismissed, [1], 'a new countdown replaces the old card');
  b.emit('update_auto', { phase: 'cancelled', version: '4.12.0', reason: 'postponed' });
  assert.deepEqual(b.dismissed, [1, 2]);
  assert.equal(b.shown.length, 2, 'cancelled, applying and failed show nothing of their own');

  const off = await boot({ settings: { notifications: { onScreen: false } } });
  off.emit('update_auto', { phase: 'countdown', version: '4.12.0', seconds: 60 });
  assert.equal(off.shown.length, 0);
});

test('the Sparks shop is not in this window: Recharge opens it in the menu\'s window', async () => {
  const b = await boot();
  b.window.CommunityGallery.openSparks();
  assert.equal(JSON.stringify(b.sheets), '[{"open":"sparks"}]');
});

test('a newer Xenon: one card per version, it opens the dashboard on the update screen, a skip holds', async () => {
  const b = await boot({ update: { updateAvailable: true, latest: 'v4.12.0', current: '4.11.13' } });
  assert.equal(b.shown.length, 1, 'checked at boot');
  const card = b.shown[0];
  assert.equal(card.duration, 0, 'it stays until tapped or closed');
  assert.match(card.message, /\(v4\.12\.0\)$/);
  card.onClick();
  assert.deepEqual(b.signals.filter((s) => s.startsWith('xenon-app:open')), ['xenon-app:open-dashboard?open=update']);
  assert.equal(b.intervals.length >= 1, true);
  await b.intervals.at(-1)();
  assert.equal(b.shown.length, 1, 'the six-hourly look does not repeat it');
  card.actions[0].onClick();
  assert.equal(b.store['xenon.update.dismissed'], '4.12.0', 'the same key js/update/update.js reads');

  const skipped = await boot({ update: { updateAvailable: true, latest: '4.12.0' }, store: { 'xenon.update.dismissed': 'v4.12.0' } });
  assert.equal(skipped.shown.length, 0);
  const current = await boot({ update: { updateAvailable: false, latest: '4.11.13' } });
  assert.equal(current.shown.length, 0);
  const off = await boot({ settings: { notifications: { onScreen: false } }, update: { updateAvailable: true, latest: '4.12.0' } });
  assert.equal(off.shown.length, 0);
});

test('"Hey Xenon" wakes Bit here only with the alerts on; the voice signals reach ai.js once it is in', async () => {
  const off = await boot({ settings: { usageMode: 'widgets', notifications: { onScreen: false } } });
  let woke = 0;
  off.window.ScreenBit = { wake: () => { woke += 1; } };
  off.emit('wake', { at: 1 });
  assert.equal(woke, 0);

  const b = await boot({ settings: { usageMode: 'widgets' } });
  b.window.ScreenBit = { wake: () => { woke += 1; } };
  b.emit('stt_silence', { id: 'x' });
  b.emit('speak_start', {});
  b.emit('wake', { at: 1 });
  assert.equal(woke, 1);
  const heard = [];
  b.window._aiOnSttSilence = (id) => heard.push('silence:' + id);
  b.window._aiOnSpeakStart = () => heard.push('speak');
  b.emit('stt_silence', { id: 'x' });
  b.emit('speak_start', {});
  assert.deepEqual(heard, ['silence:x', 'speak']);
});

test('Bit talking is a card too, and the voice runs in the transparent ambient look', () => {
  assert.match(SRC, /const CARDS = '[^']*body\.ai-voice-mode \.ai-voice-stage[,']/);
  assert.match(SRC, /hubSettings = \{ \.\.\.next, aiVoiceAmbient: true \};/);
});

test('a Deck shortcut\'s "talk to Xenon AI" step is claimed here and wakes Bit; the others are left alone', async () => {
  const ScreenBit = require('../js/ai/screen-bit.js');
  const b = await boot({ settings: { usageMode: 'widgets' } });
  let woke = 0;
  b.window.ScreenBit = { claims: ScreenBit.claims, wake: () => { woke += 1; } };
  b.emit('deck_shortcut', { nonce: 'n1', action: { type: 'ai', mode: 'prompt', prompt: 'hi' } });
  b.emit('deck_shortcut', { nonce: 'n2', action: { type: 'playSound', file: 'a.mp3' } });
  b.emit('deck_shortcut', { nonce: 'n3', action: { type: 'ai', mode: 'voice' } });
  await tick(); await tick(); await tick();
  assert.deepEqual(b.posts.filter((p) => p.url.endsWith('/deck/shortcut-claim')).map((p) => p.body), [{ nonce: 'n3' }]);
  assert.equal(woke, 0, 'the fake server answers {} = not ours');

  const off = await boot({ settings: { usageMode: 'widgets', notifications: { onScreen: false } } });
  off.window.ScreenBit = { claims: ScreenBit.claims, wake() {} };
  off.emit('deck_shortcut', { nonce: 'n4', action: { type: 'ai', mode: 'voice' } });
  await tick();
  assert.equal(off.posts.length, 0, 'alerts off: the dashboard, or nobody');
});

test('when Bit needs the dashboard the card leads to the menu, where the choice is', async () => {
  const b = await boot();
  b.emit('needs_dashboard', {});
  const card = b.shown.at(-1);
  assert.equal(card.title, 'Bit');
  await card.actions[0].onClick();
  assert.equal(b.signals.at(-1), undefined, 'never the dashboard itself');
  assert.deepEqual(b.posts.at(-1).body, { open: true, section: 'screens' });
});

test("with the dashboard up the window shows Bit's vitals popup and leaves every other alert to the dashboard", async () => {
  const up = await boot({ widgetsOnly: false });
  up.emit('stocks_alert', { symbol: 'AAPL', dir: 'up', changePct: 5 });
  up.emit('timer_done', { label: 'Pasta' });
  assert.equal(up.shown.length, 0, 'the dashboard shows these itself');
  up.emit('vitals_nag', { id: 'n1', text: 'Drink some water!', until: Date.now() + 8000 });
  assert.deepEqual(up.shown.map((s) => [s.kicker, s.title]), [['Bit', 'Drink some water!']]);
});

test('with the menu open its window says the result: no second card on the screen', async () => {
  const on = await boot();
  on.emit('screen_menu', { open: true, section: 'now' });
  on.emit('capture', { kind: 'screenshot', id: 'a' });
  on.emit('capture_marker', { at: 3 });
  on.emit('xenon_menu_failed', { error: 'failed' });
  on.emit('stutter_why', { verdict: 'smooth' });
  assert.equal(on.captures.length, 0);
  assert.equal(on.shown.length, 0);
  on.emit('screen_menu', { open: false, section: 'now' });
  on.emit('capture', { kind: 'screenshot', id: 'b' });
  assert.equal(on.captures.length, 1, 'closed, the screen says it again');
});

test('nothing about an update opens before the first status says whether a game runs', async () => {
  const page = await boot({ widgetsOnly: true });
  const before = page.releaseChecks();
  assert.equal(page.release().ready(), false, 'a game may already be running');
  page.emit('status', { gaming: true });
  assert.equal(page.releaseChecks(), before + 1, 'the first status asks, whatever it says');
  assert.equal(page.release().ready(), false, 'and a running game still holds it back');
  page.emit('status', { gaming: false });
  assert.equal(page.releaseChecks(), before + 2, 'a game that closed asks again');
  assert.equal(page.release().ready(), true);
  page.emit('status', { gaming: false });
  assert.equal(page.releaseChecks(), before + 2, 'an ordinary status asks nothing');
});

test("Bit's messages wait here for the same moment as the update cards, and a new one is looked at", async () => {
  const page = await boot();
  assert.equal(page.messages().ready(), false, 'no status yet: a game may be running');
  page.emit('status', { gaming: false });
  assert.equal(page.messages().ready(), true);
  const before = page.messageChecks();
  page.listeners['bit-messages']();
  assert.equal(page.messageChecks(), before + 1);
  page.emit('status', { gaming: true });
  assert.equal(page.messages().ready(), false, 'never over a game');
});

test('a card on the see-through window has no blur to fade out', () => {
  const css = readFileSync(new URL('../components/ScreenAlerts/ScreenAlerts.css', import.meta.url), 'utf8');
  const rule = css.slice(css.indexOf('html[data-screen-alerts] .xtoast-stack > .xtoast,'));
  assert.match(rule.slice(0, rule.indexOf('}')), /backdrop-filter: none;/);
});

test('on Liquid Glass the island and the cards over apps are dark glass: rim and sheen, dense fill, no blur', () => {
  const css = readFileSync(new URL('../components/ScreenAlerts/ScreenAlerts.css', import.meta.url), 'utf8');
  const at = css.indexOf(':root[data-style="liquid"][data-screen-alerts] :is(');
  assert.ok(at > 0);
  const head = css.slice(at, css.indexOf('{', at));
  for (const card of ['.xtoast-stack > .xtoast', '.xisland-skin--card', '.xisland-skin--pill', '.bm-card:not(.is-face)', '.wn-look']) {
    assert.ok(head.includes(card), card);
  }
  const body = css.slice(css.indexOf('{', at), css.indexOf('}', at));
  assert.match(body, /background: var\(--sheet-sheen\), linear-gradient\(var\(--alert-glass-fill\) 0 0\);/);
  assert.match(body, /box-shadow: var\(--sheet-rim\), var\(--alert-glass-lift\);/);
  assert.match(body, /\bbackdrop-filter: none;/);
  const fill = /--alert-glass-fill: rgba\(var\(--panel-rgb\), (0\.\d+)\);/.exec(css);
  assert.ok(fill && Number(fill[1]) >= 0.9, 'dense enough to read over any app');
  // The window is cut 10 px around a card: the lift must end inside it.
  for (const [, y, blur] of css.matchAll(/--alert-glass-lift: 0 (\d+)px (\d+)px/g)) assert.ok(Number(y) + Number(blur) <= 10);
});

test('a card closing under the shell is out of the cut the page reports', async () => {
  const b = await boot({ dpr: 1 });
  b.load();
  b.addCard({ left: 100, top: 16, width: 300, height: 80 }, true);
  b.settle();
  assert.ok(b.signals.every((s) => s === 'xenon-app:alert-rects?d='), 'the shell closes what is left of it');
});

// The Mac shell takes this page's web view out of its window while no card shows, to give back the
// picture of the screen it holds (apps/native layers/macos/park.rs). The page is then hidden: no
// frame ever comes, and what it wants to show must bring it back.
test('off screen the page says its cards at once, with no frame to wait for', async () => {
  const p = await boot();
  p.load();
  p.settle();
  p.signals.length = 0;
  p.doc.hidden = true;
  p.addCard({ left: 10, top: 10, width: 100, height: 40 });
  p.mutate();
  assert.equal(p.signals.length, 1, 'said before any frame or timer ran');
  assert.match(p.signals[0], /^xenon-app:alert-rects\?d=\d/);
  assert.equal(p.frames.length, 0, 'a hidden page asks for no frame');
});

test('back in view the page measures again and Bit looks at what waited', async () => {
  const p = await boot();
  p.load();
  p.settle();
  const before = p.messageChecks();
  p.doc.hidden = true;
  p.docEvent('visibilitychange');
  assert.equal(p.messageChecks(), before, 'nothing to look at while hidden');
  p.doc.hidden = false;
  p.docEvent('visibilitychange');
  assert.equal(p.messageChecks(), before + 1);
  assert.equal(p.frames.length, 1, 'the cut is measured again on the next frame');
});

test('something waiting on a hidden page asks the shell to be seen, and only then', async () => {
  const p = await boot();
  p.win.ScreenAlerts.wake();
  p.load();
  p.settle();
  p.signals.length = 0;
  p.win.ScreenAlerts.wake();
  assert.deepEqual(p.signals, [], 'not before the page loaded, not while it is in view');
  p.doc.hidden = true;
  p.win.ScreenAlerts.wake();
  assert.deepEqual(p.signals, ['xenon-app:alert-wake']);
  // Bit's messages hold back while hidden (js/ai/bit-messages.js `quiet`): here they ask first.
  const bit = read('../js/ai/bit-messages.js');
  assert.match(bit, /if \(document\.hidden\) window\.ScreenAlerts\?\.wake\(\);\n\s+return typing\(\) \|\| document\.hidden;/);
});

test('a parked alerts window can never take the keyboard', () => {
  // The web view library stops the app when a view with no window is given the focus (wry `focus`),
  // which is what a key window does to its web view.
  const park = read('../../apps/native/src-tauri/src/layers/macos/park.rs');
  const body = park.slice(park.indexOf('fn park('), park.indexOf('fn attach('));
  const order = ['w.isKeyWindow()', 'win.set_focusable(false)', 'view.removeFromSuperview()'].map((step) => body.indexOf(step));
  assert.ok(order.every((at) => at > 0), 'park checks the key window, refuses the keyboard, then takes the view out');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in that order');
  const attach = park.slice(park.indexOf('fn attach('));
  assert.ok(attach.indexOf('content.addSubview(&view)') < attach.indexOf('win.set_focusable(true)'), 'the keyboard comes back only with the view');
});
