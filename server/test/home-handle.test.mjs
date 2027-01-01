// The way to the desktop from the app: the handle at the bottom (js/native-bridge/home-handle.js), the
// swipe reported by a widget's frame (widget-sdk/frame-swipe.js) and the Deck's "Show the desktop".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { reportUpSwipes } = require('../widget-sdk/frame-swipe.js');
const { FRAME_GUARD_SOURCE } = require('../widget-sdk/frame-scripts.js');
const { createRegistry } = require('../actions/registry.js');
const { remoteMayRun } = require('../paired/remote-actions.js');
const aiDeckRun = require('../ai/ai-deck-run.js');
const sdk = require('../sdk-widgets.js');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const HANDLE = read('../js/native-bridge/home-handle.js');
const BRIDGE = read('../js/native-bridge.js');

// ── inside a widget ─────────────────────────────────────────────────────────
const plain = { nodeType: 1, scrollHeight: 100, clientHeight: 100, scrollTop: 0, parentElement: null };

function widget() {
  const on = {};
  const said = [];
  let due = [];
  const page = { ...plain, style: { overflowY: 'visible' } };
  const handed = [];
  const win = {
    MessageChannel: class { port1 = { postMessage: (m) => said.push(m) }; port2 = {}; },
    crypto: { getRandomValues: (a) => a.fill(7) },
    parent: { postMessage: (m, _to, ports = []) => handed.push([m.type, m.key, ports.length]) }, innerHeight: 400, document: { scrollingElement: page },
    getComputedStyle: (el) => ({ touchAction: 'auto', overflowY: 'visible', ...el.style }),
    setTimeout: (fn) => due.push(fn), addEventListener: (name, fn) => { on[name] = fn; },
  };
  reportUpSwipes(win);
  const finger = (name, x, y, timeStamp, more = {}) => {
    const e = { isTrusted: true, touches: [{ clientX: x, clientY: y }], timeStamp, target: page, defaultPrevented: false, ...more };
    on[name](e);
    return e;
  };
  return {
    said, page, finger, win, handed,
    swipe({ y = 380, up = 80, dx = 0, ms = 150, start = {}, move = {} } = {}) {
      finger('touchstart', 50, y, 0, start);
      finger('touchmove', 50 + dx, y - up, ms, move);
      for (const fn of due.splice(0)) fn();
      return said.length;
    },
  };
}

test('a quick swipe up in a widget is reported once, with how far from its bottom it began', () => {
  const w = widget();
  assert.equal(w.swipe(), 1);
  w.finger('touchmove', 50, 100, 200);
  assert.deepEqual(w.said, [20]);
  assert.deepEqual(w.handed, [['swipe_port', '7-7-7-7', 1]], 'the window itself carries the port once, never a swipe');
});

test('the page says goodbye with its key, and only when it really goes', () => {
  const w = widget();
  w.finger('pagehide', 0, 0, 0, { isTrusted: false });
  assert.equal(w.handed.length, 1);
  w.finger('pagehide', 0, 0, 0);
  assert.deepEqual(w.handed[1], ['swipe_bye', '7-7-7-7', 0]);
});

test('a widget that replaces the timer or the channel afterwards is not handed the report', () => {
  const w = widget();
  const stolen = [];
  w.win.setTimeout = (fn) => stolen.push(fn);
  w.win.MessageChannel = null;
  assert.equal(w.swipe(), 1);
  assert.equal(stolen.length, 0);
});

test('a short, slow, sideways or two-finger move in a widget is not a swipe up', () => {
  const two = { touches: [{ clientX: 1, clientY: 1 }, { clientX: 2, clientY: 2 }] };
  for (const how of [{ up: 40 }, { ms: 900 }, { dx: 120 }, { up: -80 }, { start: two }, { move: two }, { start: { isTrusted: false } }, { move: { isTrusted: false } }]) {
    assert.equal(widget().swipe(how), 0, JSON.stringify(how));
  }
});

test('a widget keeps the finger for its own list, slider or drag', () => {
  const list = { ...plain, scrollHeight: 900, style: { overflowY: 'auto' } };
  const cases = {
    'a list with more below': [{ start: { target: list } }, 0],
    'the same list at its end': [{ start: { target: { ...list, scrollTop: 800 } } }, 1],
    'a control that takes every drag': [{ start: { target: { ...plain, style: { touchAction: 'none' } } } }, 0],
    'a strip that scrolls sideways only': [{ start: { target: { ...plain, style: { touchAction: 'pan-x' } } } }, 0],
    'a move the widget used': [{ move: { defaultPrevented: true } }, 0],
  };
  for (const [name, [how, told]] of Object.entries(cases)) assert.equal(widget().swipe(how), told, name);
  const tall = widget();
  Object.assign(tall.page, { scrollHeight: 900, clientHeight: 400 });
  assert.equal(tall.swipe(), 0, 'a widget page taller than its tile scrolls');
});

test('the report is in the first script of every widget page', () => {
  assert.ok(FRAME_GUARD_SOURCE.includes(String(reportUpSwipes)));
  assert.ok(!FRAME_GUARD_SOURCE.includes('</script'));
  assert.doesNotThrow(() => new vm.Script(FRAME_GUARD_SOURCE));
});

// ── the dashboard's side ────────────────────────────────────────────────────
function dashboard({ usageMode = 'both', canSwipe = true } = {}) {
  const win = {};
  const button = { dataset: {}, hidden: false, setAttribute() {}, addEventListener(name, fn) { this[name] = fn; }, contains(t) { return t === this; } };
  const frame = (more = {}) => ({
    src: 'http://127.0.0.1:3030/sdk/widget/clock/index.html', contentWindow: {}, clientHeight: 300, getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: 10, right: 400, bottom: 700, height: 300 }), ...more,
  });
  const frames = {
    tile: frame(),
    embed: frame({ src: 'https://example.com/embed' }),
    parked: frame({ getClientRects: () => [] }),
    offPage: frame({ getBoundingClientRect: () => ({ left: 2570, right: 2900, bottom: 700, height: 300 }) }),
    halfSize: frame({ clientHeight: 600 }),
  };
  const window = {
    innerHeight: 720, innerWidth: 2560, location: { href: 'http://127.0.0.1:3030/' }, addEventListener: (name, fn) => { win[name] = fn; },
    UsageMode: { widgetsOnly: (mode) => mode === 'widgets' },
  };
  let gone = 0;
  const page = new Set();
  vm.runInNewContext(HANDLE, {
    window, URL, hubSettings: { usageMode },
    document: { createElement: () => button, body: { appendChild() {}, classList: { toggle: (name, on) => { if (on) page.add(name); else page.delete(name); } } }, querySelectorAll: () => Object.values(frames) },
  });
  const ports = {};
  const post = (name, type, key, ports = []) => win.message({ source: frames[name].contentWindow, ports, data: { xenonSdk: 1, type, key } });
  const hand = (name, key = 'first') => {
    const port = { close() { this.onmessage = null; } };
    post(name, 'swipe_port', key, [port]);
    return port;
  };
  const handle = window.NativeBridgeHomeHandle({ EDGE_ZONE: 96, goHome: () => { gone += 1; }, canSwipe: () => canSwipe, frameSwipes: window.NativeBridgeFrameSwipes(), tr: (_key, en) => en });
  return {
    button, handle, page, gone: () => gone,
    say: (name, from = 20) => (ports[name] ??= hand(name)).onmessage?.({ data: from }),
    hand,
    handGone: () => { const port = {}; win.message({ source: null, ports: [port], data: { xenonSdk: 1, type: 'swipe_port', key: 'parting' } }); return port; },
    bye: (key) => win.message({ source: null, ports: [], data: { xenonSdk: 1, type: 'swipe_bye', key } }),
  };
}

test('a tap on the handle shows the desktop, and the handle can be hidden', () => {
  const d = dashboard();
  d.button.click();
  assert.equal(d.gone(), 1);
  d.handle.show(false);
  assert.equal(d.button.hidden, true);
  assert.equal(d.page.has('has-home-handle'), false, 'the page keeps no room for a line that is not there');
  d.handle.show(true);
  assert.equal(d.button.hidden, false);
  assert.equal(d.page.has('has-home-handle'), true);
  const visit = dashboard({ usageMode: 'widgets' });
  visit.handle.show(true);
  assert.equal(visit.button.hidden, true, 'a window with its own title bar needs no handle');
});

test('a swipe from a widget counts only from the bottom of the screen, with the handle hidden too', () => {
  const d = dashboard();
  d.handle.show(false);
  d.say('tile', 20);
  assert.equal(d.gone(), 1);
  const cases = [['tile', 200], ['embed', 20], ['parked', 20], ['offPage', 20], ['tile', NaN], ['tile', -50]];
  for (const [name, from] of cases) {
    const other = dashboard();
    other.say(name, from);
    assert.equal(other.gone(), 0, `${name} ${from}`);
  }
  const scaled = dashboard();
  scaled.say('halfSize', 120);
  assert.equal(scaled.gone(), 1, '120 of its pixels are 60 on the screen');
});

test('the swipe turned off or the layout being edited puts nothing away', () => {
  const off = dashboard({ canSwipe: false });
  off.say('tile');
  assert.equal(off.gone(), 0);
});

test('a widget cannot make a swipe up: only the port its page handed over first is heard', () => {
  const d = dashboard();
  const real = d.hand('tile');
  d.bye('a guess');
  d.hand('tile', 'forged').onmessage?.({ data: 20 });
  assert.equal(d.gone(), 0);
  real.onmessage({ data: 20 });
  assert.equal(d.gone(), 1);
});

test('a widget page that reloads is heard again, and still only on its first port', () => {
  const d = dashboard();
  const old = d.hand('tile');
  d.bye('first');
  assert.equal(old.onmessage, null);
  assert.equal(d.handGone().onmessage, undefined, 'a page that is going cannot hand one over');
  const fresh = d.hand('tile', 'second');
  d.hand('tile', 'forged').onmessage?.({ data: 20 });
  assert.equal(d.gone(), 0);
  fresh.onmessage({ data: 20 });
  assert.equal(d.gone(), 1);
});

test('the app brought the dashboard back by its own button: the page follows, and tells it nothing', () => {
  const start = BRIDGE.indexOf('leftHome = () => { motion');
  const classes = new Set(['xenon-home-mode']);
  const ctx = { leftHome: null, motion: null, HOME_CLASS: 'xenon-home-mode', document: { body: { classList: { remove: (c) => classes.delete(c) } } } };
  vm.runInNewContext(BRIDGE.slice(start, BRIDGE.indexOf('\n', start)), ctx);
  ctx.leftHome();
  assert.equal(classes.size, 0);
  assert.match(BRIDGE, /leftHome: \(\) => leftHome\(\)/);
});

test('the handle answers a swipe even with the swipe turned off', () => {
  assert.match(BRIDGE, /homeGestureEnabled \|\| homeHandle\?\.owns\(target\)/);
});

// ── the Deck, Bit and widgets ───────────────────────────────────────────────
test('"Show the desktop" goes to the app, and says so when the app is not there', async () => {
  const asked = [];
  const run = (answer) => createRegistry({ handToDashboard: async (a) => { asked.push(a.type); return answer; } }).run({ type: 'showDesktop' });
  assert.deepEqual(await run(true), { ok: true });
  assert.deepEqual(await run(false), { ok: false, error: 'xenon_closed' });
  assert.deepEqual(asked, ['showDesktop', 'showDesktop']);
});

test('only the app takes the step, never a browser tab', () => {
  const stream = read('../js/grid/data-stream.js');
  assert.match(stream, /'showDesktop' && !window\.XenonNative\?\.isNative\) return;/);
});

test('a paired phone and Bit may ask for it, a widget only with its own permission', () => {
  assert.deepEqual(remoteMayRun({ type: 'showDesktop' }, {}), { ok: true });
  assert.equal(aiDeckRun.plan({ type: 'showDesktop' }).mode, 'client');
  assert.deepEqual([...sdk.SDK_ACTION_CATEGORIES.desktop], ['showDesktop']);
  assert.ok(!sdk.SDK_ACTION_CATEGORIES.pages.includes('showDesktop'));
});
