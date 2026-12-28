// The own Bit on the desktop in "widgets only" (js/bit-companion/desk-driver.js): the hidden page that stands
// in for the dashboard loads the same files the dashboard runs it with, in their order, only where the
// shell can draw it, and hands them the live stream once they are in. The last test boots those very files
// on a page with no dashboard and checks Bit goes out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const DriverBitDesk = require('../js/bit-companion/desk-driver.js');
const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(SERVER, p), 'utf8').replace(/\r\n/g, '\n');

function page({ native = true, caps = { bitDesk: true } } = {}) {
  const tags = [];
  const heard = [];
  const listeners = {};
  const win = {
    __XENON_NATIVE__: native,
    __XENON_NATIVE_CAPS__: caps,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    BitApp: { listen: (es) => heard.push(['app', es]) },
    BitMoments: { listen: (es) => heard.push(['moments', es]), react: (name) => heard.push(['react', name]) },
  };
  const doc = { createElement: (tag) => ({ tag }), head: { append: (node) => tags.push(node) } };
  return { tags, heard, win, fire: (type) => listeners[type]?.(), driver: DriverBitDesk.create({ window: win, document: doc }) };
}

test('its files are the dashboard\'s own, there on disk, in the order the dashboard loads them', () => {
  assert.ok(Object.isFrozen(DriverBitDesk.SCRIPTS));
  for (const src of DriverBitDesk.SCRIPTS) assert.ok(existsSync(join(SERVER, src)), src);
  const html = read('index.html');
  const inIndex = DriverBitDesk.SCRIPTS.filter((src) => html.includes(`<script src="${src}">`));
  const at = inIndex.map((src) => html.indexOf(`<script src="${src}">`));
  assert.deepEqual(at, [...at].sort((a, b) => a - b), 'the engine and BitApp come in the dashboard\'s order');
  // companion.js loads the desk files in this order on the dashboard.
  const companion = read('js/bit-companion/companion.js');
  const deskList = companion.match(/load\(\['shared\/src\/bit-cells\.js'[^\]]*\]\)/)[0].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(DriverBitDesk.SCRIPTS.slice(-deskList.length), deskList, 'desk.js and its pieces last, as companion.js loads them');
  const index = (f) => DriverBitDesk.SCRIPTS.indexOf(f);
  assert.ok(index('js/ai/bit-app.js') < index('js/bit-companion/moments.js'));
  assert.ok(index('js/bit-companion/signs.js') < index('js/bit-companion/desk-frames.js'));
});

test('the hidden page loads it', () => {
  const html = read('shell-driver.html');
  const tag = (src) => html.indexOf(`<script src="${src}">`);
  assert.ok(tag('js/bit-companion/desk-driver.js') !== -1 && tag('js/bit-companion/desk-driver.js') < tag('js/widget-sdk/shell-driver.js'));
  assert.match(read('js/widget-sdk/shell-driver.js'), /if \(bitDesk\) bitDesk\.listen\(es\);/);
});

test('nothing is fetched or heard in a browser, or in a shell that cannot draw it', () => {
  for (const p of [page({ native: false }), page({ caps: {} })]) {
    p.driver.listen({});
    assert.equal(p.tags.length, 0);
    assert.equal(p.heard.length, 0);
  }
});

test('in the app its files load one after the other, and the stream is handed over once they are in', () => {
  const p = page();
  assert.deepEqual(p.tags.map((t) => t.src), [...DriverBitDesk.SCRIPTS]);
  assert.ok(p.tags.every((t) => t.async === false));
  const es = {};
  p.driver.listen(es);
  assert.equal(p.heard.length, 0, 'not before BitApp is there');
  p.tags.at(-1).onload();
  assert.deepEqual(p.heard, [['app', es], ['moments', es]]);
});

test('the day\'s thing has no line of text there: Bit waves under its sign, until it is read', () => {
  const p = page();
  p.win.BitDay = { now: () => ({ open: false }) };
  p.fire('xenon-bit-day');
  assert.deepEqual(p.heard, [['react', 'dayNote']]);
  for (const read of [{ open: true }, null]) { p.win.BitDay = { now: () => read }; p.fire('xenon-bit-day'); }
  assert.equal(p.heard.length, 1);
});

test('a file that fails to load still lets the rest run: the stream is handed over', () => {
  const p = page();
  p.tags.at(-1).onerror();
  const es = {};
  p.driver.listen(es);
  assert.deepEqual(p.heard.map(([who]) => who), ['app', 'moments']);
});

// The real files on a page with no dashboard: Bit's own state comes from the server, and the shell is sent
// its frames.
test('booted on the hidden page, a hatched Bit goes out on the desktop', async () => {
  const signals = [];
  const handlers = {};
  const timers = [];
  let now = 0;
  const bit = { ok: true, hatched: true, seed: '0123456789abcdef', prefs: { desk: 'main', roam: 'stay', warp: 'crumble' } };
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, setAttribute() {}, append() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const ctx = {
    console: { ...console, warn() {}, info() {} },
    __XENON_NATIVE__: true,
    __XENON_NATIVE_CAPS__: { bitDesk: true },
    __xenonSignal: (url) => url,
    location: { set href(v) { signals.push(v); }, search: '' },
    XenonNative: { afterLoad: (fn) => fn(), displayState: () => ({ displays: [{ id: '1', primary: true, x: 0, y: 0, width: 1920, height: 1080, scale: 1 }], active: '1' }) },
    document: { documentElement: { ...el(), hasAttribute: (n) => n === 'data-shell-driver' }, body: el(), head: el(), createElement: el, createElementNS: el, readyState: 'complete' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); },
    removeEventListener() {},
    dispatchEvent: (e) => { (handlers[e.type] || []).forEach((fn) => fn(e)); return true; },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o?.detail; } },
    // Its own clock: nothing here may keep the test alive. Timers run only when the test says.
    setTimeout: (fn, ms = 0) => { timers.push({ fn, at: now + ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
    setInterval: () => 0,
    clearInterval() {},
    requestAnimationFrame: () => 0,
    SERVER: '',
    fetch: async (url) => ({ ok: true, status: 200, json: async () => (String(url).endsWith('/api/bit') ? { bit } : { ok: true }) }),
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const src of DriverBitDesk.SCRIPTS) vm.runInContext(read(src), ctx, { filename: src });
  // A second of its time, in small steps, with the server's answers in between.
  for (let step = 0; step < 100 && !signals.length; step++) {
    await new Promise((r) => setImmediate(r));
    now += 10;
    for (const t of timers.filter((x) => x.fn && x.at <= now)) { const fn = t.fn; t.fn = null; fn(); }
  }
  const sent = signals.filter((s) => s.startsWith('xenon-app:bit-desk?d='));
  assert.ok(sent.length >= 1, 'the shell is sent its frames');
  const msg = JSON.parse(decodeURIComponent(sent.at(-1).slice('xenon-app:bit-desk?d='.length)));
  assert.equal(msg.on, true);
  assert.ok(msg.loop.length >= 1);
});
