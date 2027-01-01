// The way to the desktop and back: the dashboard is a card that follows the finger, goes into the round
// button or falls back when let go, and tells the Windows app at every frame where it has to be cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../js/native-bridge/home-motion.js', import.meta.url), 'utf8');
const WIDTH = 2560, HEIGHT = 720;

function dashboard({ clicks = [], still = false, height = HEIGHT, scale = 1, caps = { homeMotion: true, returnButton: true } } = {}) {
  const on = {};
  const calls = [];
  const cuts = [];
  const faces = [];
  let now = 0, timers = [], frames = [];
  const listen = (type, fn) => { (on[type] ||= []).push(fn); };
  const style = () => ({ props: {}, setProperty(k, v) { this.props[k] = v; } });
  const body = { style: style(), offsetWidth: WIDTH, offsetHeight: HEIGHT };
  const window = {
    innerWidth: WIDTH,
    innerHeight: height,
    devicePixelRatio: scale,
    __XENON_NATIVE_CAPS__: caps,
    chrome: { webview: { postMessage: (m) => cuts.push(m.xenonCut) } },
    matchMedia: () => ({ matches: still }),
    addEventListener: listen,
  };
  const timer = (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; };
  const ctx = {
    window,
    document: {
      body,
      documentElement: { appendChild: () => {} },
      addEventListener: (type, fn) => { if (type === 'click') clicks.push(fn); else listen(type, fn); },
      removeEventListener: () => {},
    },
    performance: { now: () => now },
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame: (id) => { frames[id - 1] = null; },
    setTimeout: timer,
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
  };
  vm.runInNewContext(SRC, ctx);
  const emit = (type, event) => { for (const fn of on[type] || []) fn(event); };
  let goHome = () => {};
  const motion = window.NativeBridgeHomeMotion({
    EDGE_ZONE: 96,
    canStart: () => true,
    goHome: () => goHome(),
    face: () => { const f = { style: style(), remove() { this.gone = true; } }; faces.push(f); return f; },
    zoom: () => 1,
  });
  const out = () => motion.out(() => calls.push('send'), () => calls.push('rest'));
  goHome = () => { calls.push('go'); out(); };
  const finger = (name, y, x = 1280) => emit(name, { touches: [{ clientX: x, clientY: y }], target: {} });
  // Time passes a frame at a time: frames are drawn and due timers fire.
  function pass(ms, { drawn = true } = {}) {
    for (const end = now + ms; now < end;) {
      now += 16;
      if (drawn) for (const fn of frames.splice(0)) fn?.();
      for (const t of timers) if (t.at <= now && t.fn) { const { fn } = t; t.fn = null; fn(); }
    }
  }
  return {
    motion, body, window, calls, cuts, faces, clicks, finger, out, pass,
    cover: () => faces.at(-1),
    // The last cut asked for, in pixels.
    cut() {
      const c = cuts.at(-1);
      return c && { left: c[0] * WIDTH, top: c[1] * HEIGHT, right: c[2] * WIDTH, bottom: c[3] * HEIGHT, corner: c[4] * HEIGHT };
    },
    // A swipe from the bottom edge up to `rise`, held there unless `ms` is short.
    drag(rise, { x = 1280, ms = 300, lift = true } = {}) {
      finger('touchstart', 700, x);
      const steps = Math.max(1, Math.round(ms / 16));
      for (let i = 1; i <= steps; i++) { pass(16); finger('touchmove', 700 - (rise * i) / steps, x); }
      if (lift) emit('touchend', {});
    },
    release: () => emit('touchend', {}),
    resize: (h) => { window.innerHeight = h; emit('resize'); },
  };
}

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.6, `${message}: ${actual} instead of ${expected}`);

test('the card shrinks under the finger, keeping the point it was taken by', () => {
  const d = dashboard();
  d.finger('touchstart', 700, 2000);
  for (const [y, x] of [[640, 2000], [500, 1900], [300, 1500]]) {
    d.finger('touchmove', y, x);
    const c = d.cut();
    const scale = (c.right - c.left) / WIDTH;
    assert.ok(scale < 1);
    near(c.left + 2000 * scale, x, 'across');
    near(c.top + 700 * scale, y, 'down');
  }
  assert.match(d.body.style.transform, /scale\(0\./);
});

test('Bit comes up on the card at once and the ground follows, until nothing of the dashboard shows', () => {
  const d = dashboard();
  d.finger('touchstart', 700);
  d.finger('touchmove', 640);
  assert.ok(Number(d.cover().style.props['--mark']) > 0.5, 'Bit is there from the first centimetre');
  assert.ok(Number(d.cover().style.props['--veil']) < 0.2);
  d.finger('touchmove', 300);
  assert.ok(Number(d.cover().style.props['--veil']) > 0.9);
});

test('let go high, the card closes into the button and the app is told once, at the end', () => {
  const d = dashboard();
  d.drag(300);
  assert.deepEqual(d.calls, ['go']);
  d.pass(500);
  assert.deepEqual(d.calls, ['go', 'rest', 'send']);
  const c = d.cut();
  near(c.left, 1238, 'left');
  near(c.top, 8, 'top');
  near(c.right, 1322, 'right');
  near(c.bottom, 92, 'bottom');
  near(c.corner, 42, 'corner');
  assert.equal(d.body.style.opacity, '0');
  assert.equal(d.cover().style.props['--veil'], '1');
});

test('let go low, it grows back whole and nothing is sent', () => {
  const d = dashboard();
  d.drag(70);
  d.pass(500);
  assert.deepEqual(d.calls, []);
  assert.equal(d.cuts.at(-1), null);
  assert.equal(d.body.style.transform, '');
  assert.equal(d.cover().gone, true);
});

test('a quick flick goes from lower down, and dragging back down stays', () => {
  const flick = dashboard();
  flick.drag(90, { ms: 80 });
  assert.deepEqual(flick.calls, ['go']);

  const back = dashboard();
  back.drag(400, { lift: false });
  for (let y = 300; y <= 700; y += 40) { back.pass(16); back.finger('touchmove', y); }
  back.release();
  back.pass(500);
  assert.deepEqual(back.calls, []);
  assert.equal(back.body.style.transform, '');
});

test('a sideways swipe never takes the dashboard with it', () => {
  const d = dashboard();
  d.finger('touchstart', 690, 900);
  d.finger('touchmove', 664, 300);
  assert.deepEqual(d.cuts, []);
  assert.equal(d.body.style.transform, undefined);
});

test('a tap on the handle goes by itself, from the whole dashboard', () => {
  const d = dashboard();
  d.out();
  assert.equal(d.motion.leaving(), true);
  d.pass(600);
  assert.deepEqual(d.calls, ['rest', 'send']);
  assert.equal(d.motion.leaving(), false);
});

test('a page that is not drawn still sends the dashboard to the desktop', () => {
  const d = dashboard();
  d.out();
  d.pass(700, { drawn: false });
  assert.deepEqual(d.calls, ['rest', 'send']);
});

test('the app taking its window back on the way out leaves the dashboard', () => {
  const d = dashboard();
  d.out();
  d.pass(100);
  d.motion.cancel();
  d.pass(2000);
  assert.deepEqual(d.calls, []);
  assert.equal(d.body.style.transform, '');
});

test('an app that stays where it is gets its dashboard back', () => {
  const d = dashboard();
  d.out();
  d.pass(1600);
  assert.equal(d.body.style.transform, '');
  assert.equal(d.cuts.at(-1), null);
});

test('back from the desktop it opens from the button and ends whole, also on a page loaded as the button', () => {
  for (const loadedSmall of [false, true]) {
    const d = dashboard({ height: loadedSmall ? 55 : HEIGHT });
    if (!loadedSmall) d.resize(55);
    d.resize(HEIGHT);
    near(d.cut().right - d.cut().left, 84, 'starts as the button');
    d.pass(700);
    assert.equal(d.cuts.at(-1), null);
    assert.equal(d.body.style.transform, '');
    assert.equal(d.cover().gone, true);
  }
});

test('with animations off it goes at once and comes back whole', () => {
  const d = dashboard({ still: true });
  d.drag(100);
  assert.deepEqual(d.calls, ['go', 'rest', 'send']);
  assert.equal(d.body.style.transform, undefined);
  d.resize(55);
  d.resize(HEIGHT);
  assert.deepEqual(d.cuts, [null]);
});

test('an app that cannot cut its window is not told where the card is', () => {
  const d = dashboard({ caps: { returnButton: true } });
  d.drag(300);
  d.pass(500);
  assert.deepEqual(d.cuts, []);
  assert.deepEqual(d.calls, ['go', 'rest', 'send']);
});

test('the card ends the size of the button the app draws, or of its window where it draws none', () => {
  const width = (caps) => { const d = dashboard({ scale: 1.5, caps }); d.out(); d.pass(600, {}); return d.faces[0].style.width; };
  assert.equal(width({ returnButton: true }), '84px');
  assert.equal(width({}), '56px');
});

test('a swipe across the pages that started upwards never goes to the desktop', () => {
  for (const [across, up, frames] of [[290, 60, 4], [900, 140, 30]]) {
    const d = dashboard();
    d.finger('touchstart', 680, 1810);
    d.finger('touchmove', 660, 1806);
    for (let i = 1; i <= frames; i++) {
      d.pass(16);
      d.finger('touchmove', 660 - ((up - 20) * i) / frames, 1806 - (across * i) / frames);
    }
    d.release();
    d.pass(600);
    assert.deepEqual(d.calls, [], `${across} across, ${up} up`);
  }
});

test('a window that comes back in two steps still opens from the button', () => {
  const d = dashboard({ height: 55 });
  d.window.innerWidth = 640;
  d.resize(240);
  d.window.innerWidth = WIDTH;
  d.pass(20);
  d.resize(HEIGHT);
  near(d.cut().left, 1238, 'left');
  near(d.cut().right, 1322, 'right');
  d.pass(700);
  assert.equal(d.cuts.at(-1), null);
  assert.equal(d.body.style.transform, '');
});

test('a press that drifted a little keeps its click, a drag does not click', () => {
  const press = dashboard();
  press.drag(12);
  assert.equal(press.clicks.length, 0);

  const drag = dashboard();
  drag.drag(70);
  assert.equal(drag.clicks.length, 1);
});

test('with animations off a held press that slides up is not a swipe', () => {
  const d = dashboard({ still: true });
  d.finger('touchstart', 700);
  d.pass(900);
  d.finger('touchmove', 630);
  assert.deepEqual(d.calls, []);
});

test('sent off by the Deck under a finger still dragging, the finger is let go', () => {
  const d = dashboard();
  d.finger('touchstart', 700);
  d.finger('touchmove', 500);
  d.out();
  d.pass(600);
  const asked = d.cuts.length;
  d.finger('touchmove', 300);
  d.release();
  assert.equal(d.cuts.length, asked);
  assert.deepEqual(d.calls, ['rest', 'send']);
});

test('sent off while it is still opening, a later resize does not bring it back', () => {
  const d = dashboard({ height: 55 });
  d.resize(HEIGHT);
  d.pass(150);
  d.out();
  d.pass(100);
  d.resize(HEIGHT);
  d.pass(600);
  assert.deepEqual(d.calls, ['rest', 'send']);
});
