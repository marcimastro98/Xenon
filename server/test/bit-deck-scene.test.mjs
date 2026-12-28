// Where else the person's own Bit lives: the strip under a Deck's keys (js/deck/strip-bit.js), with its
// switch, and the Ambient scene of its room (js/ambient/bit-scene*.js). Every seed here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const BIT_ENGINE = require('./fixtures/bit-engine.json');
const { resolveAmbientScene } = require('../js/ambient/ambient-resolve.js');
const Prefs = require('../bit/prefs.js');
const src = (p) => readFileSync(join(SERVER, p), 'utf8').replace(/\r\n/g, '\n');
const born = (more = {}) => ({
  ok: true, hatched: true, stage: 'young', prefs: { place: 'corner', reactions: 'normal', sounds: false, classic: false, deck: true },
  seed: '0123456789abcdef', number: 12, name: 'Pixel', worn: ['cap'], owned: ['cap', 'book', 'headset', 'camera', 'guitar'], days: 12, traits: [], items: [], ...more,
});

function rig(files, { reduced = false } = {}) {
  const { document } = makeDom();
  const timers = [];
  const heard = {};
  const media = { playbackStatus: 'Paused' };
  const later = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const drop = (id) => { if (timers[id - 1]) timers[id - 1].gone = true; };
  const ctx = {
    console, Math, Promise, queueMicrotask, Object, Array, String, Number, Set, Map, JSON, RegExp, Date, AbortController, Intl, document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: (q) => ({ matches: reduced && /reduced-motion/.test(q), addEventListener() {} }),
    setTimeout: later, clearTimeout: drop, setInterval: later, clearInterval: drop, requestAnimationFrame: () => 0, ResizeObserver: class { observe() {} unobserve() {} }, cancelAnimationFrame() {},
    addEventListener: (type, fn, opts) => {
      (heard[type] ||= []).push(fn);
      opts?.signal?.addEventListener?.('abort', () => { heard[type] = heard[type].filter((f) => f !== fn); });
    },
    removeEventListener() {},
    dispatchEvent: (e) => { (heard[e.type] || []).forEach((fn) => fn(e)); return true; },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    t: (key) => (key === 'locale' ? 'en-US' : key), lang: 'en', SERVER: '', clockUses12h: () => false, mediaData: media,
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    fetch: async () => ({ json: async () => ({ ok: false }) }),
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of [...BIT_ENGINE, 'js/ai/bit-app.js', ...files]) vm.runInContext(src(f), ctx, { filename: f });
  return { ctx, document, timers, media, tell: (bit) => ctx.BitApp.heard(bit) };
}

function deck(r, empty = 2) {
  const box = (cls, ...kids) => { const n = r.document.createElement('div'); n.className = cls; n.append(...kids); return n; };
  const keys = Array.from({ length: empty }, () => box('deck-key is-empty'));
  const strip = box('deck-np is-idle', box('deck-np-info'), box('deck-np-actions'));
  const device = box('deck-device', box('deck-grid', box('deck-key'), ...keys), strip);
  r.document.body.append(device);
  return { strip, device, bit: () => strip.querySelector('.deck-np-bit'), guest: () => device.querySelector('.deck-key-bit') };
}
const STRIP = ['js/deck/strip-bit.js'];

test('the Deck: a hatched Bit stands before the song buttons, an egg does not, and one switch takes it off', () => {
  const r = rig(STRIP);
  const d = deck(r);
  r.tell({ ok: true, hatched: false });
  assert.equal(d.bit(), null, 'an egg stays where it hatches');
  r.tell(born());
  assert.ok(d.bit(), 'it hatched: it is there');
  assert.deepEqual(d.strip.children.map((c) => c.className), ['deck-np-info', 'deck-np-seat', 'deck-np-actions']);
  r.tell(born());
  assert.equal(d.strip.querySelectorAll('.deck-np-bit').length, 1, 'once, however often it is told');
  r.tell(born({ prefs: { ...born().prefs, deck: false } }));
  assert.equal(d.bit(), null);
  assert.equal(d.strip.children.length, 2, 'its seat goes too');
  assert.equal(d.strip.classList.contains('has-bit'), false);
  r.tell(born());
  assert.ok(d.bit(), 'and back on');
});

test('the Deck: switched off while it sits on an empty key, it leaves the key too', () => {
  const r = rig(STRIP);
  const d = deck(r);
  r.tell(born());
  r.ctx.BitApp = { ...r.ctx.BitApp, playerFor: () => ({ running: true, pace: 'live', mood: 'idle', refresh() {}, play() {} }) };
  r.ctx.DeckStripBit.goSit();
  assert.ok(d.guest(), 'on one of the empty keys');
  assert.ok(d.guest().parentNode.classList.contains('is-empty'), 'never on a key with something to press');
  assert.equal(d.strip.classList.contains('is-away'), true, 'one Bit, not two');
  r.tell(born({ prefs: { ...born().prefs, deck: false } }));
  assert.equal(d.guest(), null);
  assert.equal(d.bit(), null);
});

test('the Deck: with no empty key it never leaves the strip', () => {
  const r = rig(STRIP);
  const d = deck(r, 0);
  r.tell(born());
  r.ctx.BitApp = { ...r.ctx.BitApp, playerFor: () => ({ running: true, pace: 'live', mood: 'idle', refresh() {} }) };
  r.ctx.DeckStripBit.goSit();
  assert.equal(d.guest(), null);
  assert.equal(d.strip.classList.contains('is-away'), false);
});

test('the Deck: it dances only while music plays, and takes the thing for a call or a recording', () => {
  const r = rig(STRIP);
  const d = deck(r);
  r.tell(born());
  assert.ok(!d.bit().moves.includes('dance'));
  r.media.playbackStatus = 'Playing';
  r.ctx.DeckStripBit.heard(d.strip);
  assert.ok(d.bit().moves.includes('dance'));
  r.ctx.DeckStripBit.heard(d.strip, ['timer', 'call']);
  assert.equal(d.strip.dataset.bitWears, 'headset');
  r.ctx.DeckStripBit.heard(d.strip, ['rec']);
  assert.equal(d.strip.dataset.bitWears, 'camera');
  r.ctx.DeckStripBit.heard(d.strip, []);
  assert.equal(d.strip.dataset.bitWears, '');
});

test('the Deck: a chip with no room steps out of the row, and comes back when there is room again', () => {
  const r = rig(STRIP);
  const d = deck(r);
  r.tell(born());
  const chips = ['live', 'timer'].map((id, i) => {
    const c = r.document.createElement('span');
    c.className = 'deck-now-chip';
    c.dataset.now = id;
    Object.defineProperty(c, 'offsetTop', { get: () => (d.narrow && i ? 40 : 0) });
    return c;
  });
  d.strip.append(...chips);
  const out = () => chips.map((c) => c.classList.contains('is-out'));
  d.narrow = true;
  r.ctx.DeckStripBit.fit(d.strip);
  assert.deepEqual(out(), [false, true]);
  d.narrow = false;
  r.ctx.DeckStripBit.fit(d.strip);
  assert.deepEqual(out(), [false, true], 'the same words: not measured at every tick');
  r.ctx.DeckStripBit.fit(d.strip, true);
  assert.deepEqual(out(), [false, false]);
});

test('the Deck: a title that needs the room of the Bit has it', () => {
  const r = rig(STRIP);
  const d = deck(r);
  r.tell(born());
  const title = r.document.createElement('div');
  title.className = 'deck-np-title';
  Object.defineProperty(title, 'scrollWidth', { get: () => title.textContent.length * 8 });
  Object.defineProperty(title, 'clientWidth', { get: () => 170 });
  d.strip.querySelector('.deck-np-info').append(title);
  const full = (text) => { title.textContent = text; r.ctx.DeckStripBit.fit(d.strip); return d.strip.classList.contains('is-full'); };
  assert.equal(full('Long Way Home'), false);
  assert.equal(full('Everything In Its Right Place (Live)'), true);
  assert.equal(full('Long Way Home'), false, 'and back with the next song');
});

test('the Deck switch is a pref: on for everyone, kept when off', () => {
  assert.equal(Prefs.normalizePrefs({}).deck, true);
  assert.equal(Prefs.normalizePrefs({ deck: false }).deck, false);
  assert.equal(Prefs.normalizePrefs({ deck: 'no' }).deck, true);
  const room = src('js/bit-companion/room-panels.js');
  assert.match(room, /tick\('mybit_deck', 'deck', p\.deck !== false, h\)/);
});

test('Ambient: "bit" is the Bit in its room, before any package of that id', () => {
  const fake = { id: 'bit', surface: 'ambient' };
  assert.deepEqual(resolveAmbientScene({ sceneId: 'bit' }, [fake], true), { builtin: false, bit: true });
  assert.deepEqual(resolveAmbientScene({ sceneId: 'bit' }, [], false), { builtin: false, bit: true }, 'with the SDK off too');
});

test('Ambient: the scene loads every file of the engine, in the order of the dashboard', () => {
  const load = src('js/ambient/bit-scene-load.js');
  const listed = [...load.matchAll(/'(shared\/src\/[\w-]+\.js)'/g)].map((m) => m[1]);
  const page = src('index.html');
  const at = listed.map((f) => page.indexOf(`src="${f}"`));
  assert.ok(at.every((n, i) => n > 0 && (!i || n > at[i - 1])), 'the order of index.html');
  // The icon draws the still marks of the dashboard's chrome: this scene has none (bit-app.js does without).
  assert.deepEqual(BIT_ENGINE.filter((f) => !listed.includes(f)), ['shared/src/bit-icon.js'], 'none else missing');
  for (const [, f] of load.matchAll(/'((?:js|components)\/[\w/-]+\.(?:js|css))'/g)) assert.ok(src(f).length, f);
  for (const name of ['index.html', 'scene.html']) assert.match(src(name), /js\/ambient\/bit-scene-load\.js/, name);
});

const SCENE = ['js/bit-companion/card-dna.js', 'js/bit-companion/room-scenery.js', 'js/ambient/bit-scene-art.js', 'js/ambient/bit-scene-walk.js', 'js/ambient/bit-scene.js'];

test('Ambient: its stage, the time and the things it owns and does not wear; leaving takes everything away', async () => {
  const r = rig(SCENE);
  r.tell(born());
  let closed = 0;
  r.ctx.BitScene.mount({ onClose: () => { closed += 1; } });
  const root = r.document.body.querySelector('.abit');
  assert.ok(root.querySelector('.abit-bit'));
  assert.match(root.querySelector('.abit-time').dataset.time, /^\d\d:\d\d$/);
  assert.deepEqual(root.querySelectorAll('.abit-place').map((p) => p.dataset.item), ['guitar', 'camera', 'headset', 'book'], 'newest first, the cap is on its head');
  root.querySelector('.abit-exit').click();
  assert.equal(closed, 1);
  const before = r.timers.length;
  r.ctx.BitScene.unmount();
  await settle();
  assert.equal(r.document.body.querySelector('.abit'), null);
  assert.equal(r.document.body.classList.contains('ambient-scene-open'), false);
  assert.equal(r.ctx.BitScene.isOpen(), false);
  assert.equal(r.timers.length, before, 'nothing new is timed');
});

test('Ambient: an egg and the classic Bit stand there too, with no shelf and no walk', () => {
  for (const bit of [{ ok: true, hatched: false }, { ok: false }]) {
    const r = rig(SCENE);
    r.tell(bit);
    r.ctx.BitScene.mount();
    const root = r.document.body.querySelector('.abit');
    assert.ok(root.querySelector('.abit-bit'), JSON.stringify(bit));
    assert.equal(root.querySelector('.abit-shelf').hidden, true);
    assert.equal(root.querySelector('.abit-exit'), null, 'a wallpaper has no button to leave');
  }
});

test('Ambient: it walks to its shelves, stops with the scene, and with reduced motion never starts', () => {
  for (const reduced of [false, true]) {
    const r = rig(SCENE, { reduced });
    const walks = { made: 0, stopped: 0 };
    r.ctx.BitSceneWalk = { create: () => { walks.made += 1; return { stop: () => { walks.stopped += 1; } }; } };
    r.tell(born());
    r.ctx.BitScene.mount();
    assert.equal(walks.made, reduced ? 0 : 1);
    r.ctx.BitScene.unmount();
    assert.equal(walks.stopped, walks.made);
  }
});

test('Ambient: the thing it takes leaves its place empty, and the next trip puts it back', () => {
  const r = rig(SCENE);
  let room;
  r.ctx.BitSceneWalk = { create: (o) => { room = o; return { stop() {} }; } };
  r.tell(born());
  r.ctx.BitScene.mount();
  const places = () => r.document.body.querySelectorAll('.abit-place');
  for (const p of places()) Object.defineProperty(p, 'offsetTop', { get: () => 0 });
  Object.defineProperty(r.document.body.querySelector('.abit-shelf'), 'clientHeight', { get: () => 10 });
  assert.ok(room.dress(), 'the act of what it took');
  assert.equal(places().length, 4, 'nothing else moves up');
  assert.equal(places().filter((p) => !p.children.length).length, 1);
  room.dress();
  assert.equal(places().filter((p) => !p.children.length).length, 0);
});

test('everywhere Bit can live it starts switched on, and only the person switches it off', () => {
  const shows = (raw) => { const { place, desk, deskNotch, deck, classic } = Prefs.normalizePrefs(raw); return { place, desk, deskNotch, deck, classic }; };
  const on = { place: 'topbar', desk: 'all', deskNotch: true, deck: true, classic: false };
  assert.deepEqual(shows(undefined), on, 'a new Bit');
  assert.deepEqual(shows({ place: 'corner', met: true, setup: true }), on, 'a file from before these places');
  const off = { place: 'off', desk: 'off', deskNotch: false, deck: false, classic: true };
  assert.deepEqual(shows(off), off, 'switched off stays off');
});
