// A code background's front layer: drawFront() over the widgets (Discord, Nov 2026:
// a creator wanted rain and bats in front of the tiles, the city behind them).
// The frame paints the right function, both layers paint on the same vsyncs and
// show the same moment, the host mounts the front only when it should, and the CSS
// hides it on every state that pauses the background.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const { buildSrcdoc, hasFront } = require('../js/custom-bg.js');
const { normalizeBgFront, OPACITY_MIN, OPACITY_MAX } = require('../js/look/bg-front.js');
const { normalizeHubInstall } = require('../settings/normalize-install.js');

const CODE = 'function draw(c, t) { __drawn("back", t); }\nfunction drawFront(c, t) { __drawn("front", t); }';

function frameScript(html) {
  const start = html.indexOf('<script>') + '<script>'.length;
  return html.slice(start, html.indexOf('</scr' + 'ipt>', start));
}

// One frame document on a fake clock. `origin` is its timeOrigin (ms, absolute):
// two documents of one page have different ones, and rAF times are relative to it.
function makeFrame(html, origin, onDraw) {
  let rafs = [], timers = [];
  const messages = [];
  const extra = [];
  const makeCanvas = () => {
    const cv = { width: 0, height: 0, style: {}, addEventListener() {} };
    cv.getContext = () => ({ canvas: cv, setTransform() {}, getTransform: () => 'm', save() {}, restore() {} });
    return cv;
  };
  const canvas = makeCanvas();
  const ctx = {
    innerWidth: 2560, innerHeight: 720, devicePixelRatio: 1,
    document: {
      getElementById: () => canvas, addEventListener() {}, hidden: false,
      createElement: () => makeCanvas(), body: { appendChild: (n) => extra.push(n) },
    },
    addEventListener() {},
    requestAnimationFrame: (cb) => { rafs.push(cb); return rafs.length; },
    cancelAnimationFrame: () => { rafs = []; },
    setTimeout: (fn, ms) => { timers.push({ at: ctx.__abs + ms, fn }); return timers.length; },
    clearTimeout: () => { timers = []; },
    performance: { timeOrigin: origin, now: () => ctx.__abs - origin },
    parent: { postMessage: (m) => messages.push(m) },
    __abs: origin,
    __drawn: (which, t) => onDraw(which, t, ctx.__abs),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(frameScript(html), ctx);
  return {
    messages, extra,
    // A vsync at absolute time `abs`: due timers, then rAF with the document's own time.
    tick(abs) {
      ctx.__abs = abs;
      const due = timers.filter((x) => x.at <= abs);
      timers = timers.filter((x) => x.at > abs);
      due.forEach((x) => x.fn());
      const cbs = rafs; rafs = [];
      cbs.forEach((cb) => cb(abs - origin));
    },
  };
}

function runLayers({ fps = 30, lateMs = 25, seconds = 4, hz = 60 } = {}) {
  const BASE = 1_700_000_000_000;
  const epoch = BASE + 3;
  const paints = { back: [], front: [] };
  const record = (which, t, abs) => paints[which].push({ abs, t });
  const back = makeFrame(buildSrcdoc(CODE, null, fps, false, { layer: 'back', epoch }), BASE, record);
  let front = null;
  const vsync = 1000 / hz;
  for (let abs = BASE + 8; abs < BASE + seconds * 1000; abs += vsync) {
    if (!front && abs >= BASE + lateMs) {
      front = makeFrame(buildSrcdoc(CODE, null, fps, false, { layer: 'front', epoch }), BASE + lateMs - 4.2, record);
    }
    back.tick(abs);
    if (front) front.tick(abs);
  }
  return paints;
}

test('each layer paints its own function, and "both" paints draw() then drawFront()', () => {
  const calls = [];
  const on = (which) => calls.push(which);
  for (const [layer, want] of [['back', ['back']], ['front', ['front']], ['both', ['back', 'front']]]) {
    calls.length = 0;
    const f = makeFrame(buildSrcdoc(CODE, null, 30, false, { layer }), 1000, on);
    f.tick(1010);
    assert.deepEqual(calls, want, layer);
    assert.equal(f.extra.length, layer === 'both' ? 1 : 0, layer + ': a second canvas only for "both"');
  }
});

test('in "both", drawFront paints on its own canvas the size of the first, so its clearRect keeps the scene', () => {
  const seen = [];
  const code = 'function draw(c) { __drawn("back", c.canvas); }\nfunction drawFront(c) { __drawn("front", c.canvas); }';
  const f = makeFrame(buildSrcdoc(code, null, 30, false, { layer: 'both' }), 1000, (which, cv) => seen.push([which, cv]));
  f.tick(1010);
  const [[, back], [, front]] = seen;
  assert.notEqual(front, back);
  assert.equal(front, f.extra[0]);
  assert.equal(front.width, back.width);
  assert.equal(front.height, back.height);
  assert.match(front.style.cssText, /position:fixed;inset:0/);
  const plain = makeFrame(buildSrcdoc('function draw(c) { __drawn("back", c); }', null, 30, false, { layer: 'both' }), 1000, () => {});
  plain.tick(1010);
  assert.equal(plain.extra.length, 0, 'no drawFront: one canvas, as before');
});

test('an unknown layer is the back one; a code with no drawFront tells the host "nodraw"', () => {
  assert.ok(buildSrcdoc(CODE, null, 30, true, { layer: '"+alert(1)+"' }).includes('__layer="back"'));
  const f = makeFrame(buildSrcdoc('function draw(){}', null, 30, false, { layer: 'front' }), 0, () => {});
  assert.deepEqual(f.messages.find((m) => '__xbgError' in m).__xbgError.k, 'nodraw');
});

test('the epoch reaches the frame only as a number', () => {
  assert.ok(buildSrcdoc(CODE, null, 30, true, { epoch: 1234.5 }).includes(',__epoch=1234.5;'));
  assert.ok(buildSrcdoc(CODE, null, 30, true, { epoch: '1;alert(1)' }).includes(',__epoch=null;'));
  assert.ok(buildSrcdoc(CODE, null, 30, true).includes(',__epoch=null;'));
});

test('the two layers paint on the same vsyncs, so the compositor makes one frame for both', () => {
  for (const hz of [60, 144, 240]) {
    for (const lateMs of [25, 41, 58]) {
      const { back, front } = runLayers({ hz, lateMs });
      const backAt = new Set(back.map((p) => p.abs.toFixed(3)));
      const late = front.filter((p) => !backAt.has(p.abs.toFixed(3)));
      // Before its 3 s warm-up a frame is not aligned yet only if it booted between
      // two of the back's paints: allow the very first paint.
      assert.ok(late.length <= 1, `${hz} Hz, front ${lateMs} ms late: ${late.length} paints off the back's vsyncs`);
      assert.ok(Math.abs(back.length - front.length) <= 2, `${hz} Hz: ${back.length} vs ${front.length} paints`);
    }
  }
});

test('the frame rate cap still holds with the aligned pacing', () => {
  const { back } = runLayers({ fps: 30, hz: 240, seconds: 5 });
  const perSecond = back.length / 5;
  assert.ok(perSecond > 28 && perSecond <= 31, 'about 30 a second, got ' + perSecond);
});

test('both layers show the same moment of the animation (shared epoch)', () => {
  const { back, front } = runLayers({ lateMs: 41 });
  const byAbs = new Map(back.map((p) => [p.abs.toFixed(3), p.t]));
  const shared = front.filter((p) => byAbs.has(p.abs.toFixed(3)));
  assert.ok(shared.length > 50);
  for (const p of shared) assert.ok(Math.abs(p.t - byAbs.get(p.abs.toFixed(3))) < 0.002, 'same t');
});

test('hasFront finds drawFront by name', () => {
  assert.equal(hasFront(CODE), true);
  assert.equal(hasFront('function draw(){}'), false);
  assert.equal(hasFront('function drawFrontier(){}'), false);
  assert.equal(hasFront(null), false);
});

test('the setting: on by default, opacity bounded, client and server read the same rule', () => {
  assert.deepEqual(normalizeBgFront(undefined), { on: true, opacity: OPACITY_MAX });
  assert.deepEqual(normalizeBgFront({ on: false, opacity: 1 }), { on: false, opacity: OPACITY_MIN });
  assert.deepEqual(normalizeBgFront({ opacity: '' }), { on: true, opacity: OPACITY_MAX });
  assert.deepEqual(normalizeBgFront([1, 2]), { on: true, opacity: OPACITY_MAX });
  assert.deepEqual(normalizeHubInstall({ bgFront: { on: false, opacity: 63 } }).bgFront, { on: false, opacity: 63 });
  assert.deepEqual(normalizeHubInstall({}).bgFront, { on: true, opacity: OPACITY_MAX });
});

test('the CSS hides the front on every state that pauses the background, and on layout editing', () => {
  const src = read('../js/custom-bg.js');
  const paused = src.slice(src.indexOf('function hostPaused()'), src.indexOf('function syncPause('));
  const classes = [...paused.matchAll(/contains\('([a-z-]+)'\)/g)].map((m) => m[1]);
  assert.ok(classes.length >= 5);
  const css = read('../styles/backgroundfx-front.css');
  const shown = css.split('\n').find((line) => line.startsWith('body.bg-front-on'));
  for (const name of [...classes, 'layout-editing']) assert.ok(shown.includes(`:not(.${name})`), name);
  // Hidden by default: visibility, not only opacity (a full-screen layer at opacity 0 keeps its tiles).
  const base = css.slice(css.indexOf('#custom-bg-front {'), css.indexOf('}', css.indexOf('#custom-bg-front {')));
  assert.match(base, /visibility: hidden;/);
  assert.match(base, /pointer-events: none;/);
  assert.match(base, /z-index: 1;/);
});

// ── the host (js/look/bg-front.js) on a small fake page ──────────────────────

function fakePage({ reduced = false } = {}) {
  const posts = [], statuses = [], built = [];
  const classes = new Set();
  const byId = new Map();
  let listener = null, observer = null;
  const el = (tag) => {
    const node = {
      tag, children: [], style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
      setAttribute() {},
      replaceChildren(...kids) { this.children = kids; },
      after(n) { byId.set(n.id, n); },
      append(n) { byId.set(n.id, n); },
      appendChild(n) { byId.set(n.id, n); },
    };
    return node;
  };
  const body = Object.assign(el('body'), {
    classList: { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
  });
  const shell = el('div');
  const window = {
    matchMedia: () => ({ matches: reduced }),
    addEventListener: (type, fn) => { if (type === 'message') listener = fn; },
    CustomBg: {
      hasFront, sanitizeBgFps: (f) => f || 30, epoch: () => 42,
      hostPaused: () => ['perf-mode', 'game-mode', 'ambient-idle', 'low-power-gpu', 'overlay-frozen'].some((c) => classes.has(c)),
      relayStatus: (err, where) => statuses.push({ err, where }),
      makeFrame(_code, _assets, _fps, _guard, opts, onLoad) {
        const frame = { contentWindow: { postMessage: (m) => posts.push(m.__xbg) }, opts };
        built.push(frame);
        frame.load = () => onLoad(frame);
        return frame;
      },
    },
  };
  const document = {
    body,
    getElementById: (id) => byId.get(id) || null,
    createElement: () => el('div'),
    querySelector: (sel) => (sel === 'body > .shell' ? shell : null),
  };
  const ctx = {
    window, document,
    MutationObserver: class { constructor(fn) { observer = fn; } observe() {} },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('../js/look/bg-front.js'), ctx);
  return {
    api: window.BgFront, built, posts, statuses, classes, byId,
    send: (source, data) => listener({ source, data }),
    flipClass(name, on) { if (on) classes.add(name); else classes.delete(name); observer(); },
  };
}

test('the host mounts the front only for a code with drawFront, with the switch on', () => {
  const p = fakePage();
  p.api.apply('function draw(){}', {}, 30, true, {});
  assert.equal(p.built.length, 0, 'no drawFront: no frame');
  p.api.apply(CODE, {}, 30, true, { on: false });
  assert.equal(p.built.length, 0, 'switch off: no frame');
  p.api.apply(CODE, {}, 30, true, { on: true, opacity: 60 });
  assert.equal(p.built.length, 1);
  assert.equal(p.built[0].opts.layer, 'front');
  assert.equal(p.built[0].opts.epoch, 42, 'the back frame\'s time zero');
  assert.equal(p.byId.get('custom-bg-front').style.props['--bg-front-opacity'], '0.6');
  assert.ok(p.classes.has('bg-front-on'));
  p.api.apply(CODE, {}, 30, true, { on: true, opacity: 80 });
  assert.equal(p.built.length, 1, 'an opacity change never remounts');
  p.api.apply(CODE, {}, 30, true, { on: false });
  assert.ok(!p.classes.has('bg-front-on'));
});

test('the host pauses the front whenever it is hidden, layout editing included', () => {
  const p = fakePage();
  p.api.apply(CODE, {}, 30, true, {});
  p.built[0].load();
  assert.deepEqual(p.posts, ['play']);
  p.flipClass('layout-editing', true);
  p.flipClass('layout-editing', false);
  p.flipClass('ambient-idle', true);
  assert.deepEqual(p.posts, ['play', 'pause', 'play', 'pause']);
});

test('a front the guard stops is removed for the session; a misread drawFront goes quietly', () => {
  const p = fakePage();
  p.api.apply(CODE, {}, 30, true, {});
  const frame = p.built[0];
  p.send({}, { __xbgSlow: 3 });
  assert.ok(p.classes.has('bg-front-on'), 'a message from another window is ignored');
  p.send(frame.contentWindow, { __xbgSlow: 3 });
  assert.ok(!p.classes.has('bg-front-on'));
  p.api.apply(CODE, {}, 30, true, {});
  assert.equal(p.built.length, 1, 'not mounted again in this session');

  const q = fakePage();
  q.api.apply('// drawFront later\nfunction draw(){}', {}, 30, true, {});
  q.send(q.built[0].contentWindow, { __xbgError: { k: 'nodraw', m: '' } });
  assert.ok(!q.classes.has('bg-front-on'));
  assert.equal(q.statuses.length, 0, 'no error shown for it');
  q.api.apply(CODE + ' ', {}, 30, true, {});
  q.send(q.built[1].contentWindow, { __xbgError: { k: 'runtime', m: 'x is not defined' } });
  assert.deepEqual(q.statuses.map((s) => s.where), ['front']);
});

test('under reduced motion nothing falls over the content', () => {
  const p = fakePage({ reduced: true });
  p.api.apply(CODE, {}, 30, true, {});
  assert.equal(p.built.length, 0);
});

test('the front sits right after .shell, and the dashboard and its previews use the right layer', () => {
  assert.match(read('../js/look/bg-front.js'), /if \(shell\) shell\.after\(el\);/);
  assert.match(read('../js/settings/apply.js'), /window\.BgFront\.apply\(customOn \? bgCustom\.code : null,/);
  assert.match(read('../js/ambient/screen-scene.js'), /hubSettings\.bgGuard !== false, 'both'\);/);
  assert.match(read('../js/presets/preset-share.js'), /buildSrcdoc\(code, assets, d\.fps, true, \{ layer: 'both' \}\)/);
  assert.equal((read('../js/community-gallery/community-gallery.js').match(/\{ layer: 'both' \}/g) || []).length, 2);
});

test('Bit knows drawFront: its reference, its tool, and its critique read the front layer too', () => {
  const { critiqueBgCode } = require('../ai/ai-preset-critique.js');
  const { frameHits } = require('../ai/ai-preset-critique-perf.js');
  const never = critiqueBgCode('function draw(){}\nfunction drawFront(ctx){ ctx.fillRect(0, 0, 9, 9); }', 'code');
  assert.ok(never.some((f) => f.severity === 'fix' && /never clears/.test(f.problem)));
  const clean = critiqueBgCode('function draw(){}\nfunction drawFront(ctx, t, w, h){ ctx.clearRect(0, 0, w, h); }', 'code');
  assert.deepEqual(clean, []);
  const hits = [...frameHits('function draw(){}\nfunction drawFront(ctx){ ctx.shadowBlur = 4; }', 'bg').values()].map((h) => h.id);
  assert.deepEqual(hits, ['shadow-blur-per-frame']);
  assert.match(read('../ai/ai-preset-reference.js'), /Optional function drawFront\(ctx, t, w, h, assets\)/);
  assert.match(read('../ai/core-tools-appearance.js'), /also define function drawFront\(ctx, t, w, h\)/);
});
