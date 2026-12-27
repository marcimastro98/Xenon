// GitHub #158: under the interface scale (CSS zoom on <html>, native-bridge.js)
// a rect and a pointer read in screen px, while layout px (clientHeight, inline
// lengths) are smaller by the zoom. Code that mixed the two zoomed things twice:
// GridStack's resize auto-scroll scrolled with the pointer far from the edge, and
// the top bar's cutouts and clearance came out too big.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const { readFileSync } = await import('./browser-source.mjs');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// The page as the engine reports it: <html> 1000 layout px wide, its rect `rectZoom` times that.
const page = (rectZoom) => ({ head: {}, documentElement: { offsetWidth: 1000, getBoundingClientRect: () => ({ width: 1000 * rectZoom }) } });

// js/grid/page-zoom.js wraps GridStack.Utils as it loads; in the app shell it stops right after.
function wrappedUtils(original) {
  const scroller = { clientHeight: 800, scrolls: [], scrollBy(o) { this.scrolls.push(o.top); }, getBoundingClientRect: () => ({ top: 0 }) };
  const Utils = { updateScrollResize: original, getScrollElement: (el) => (el ? scroller : null) };
  const ctx = vm.createContext({ MutationObserver: class { observe() {} }, document: page(1), window: { __XENON_NATIVE__: true, GridStack: { Utils }, addEventListener() {} } });
  vm.runInContext(read('../js/grid/page-zoom.js'), ctx);
  return { scroller, Utils, zoom: (z) => { ctx.document = page(z); } };
}

test('at 130% a resize with the pointer mid-screen does not scroll the page', () => {
  const { scroller, Utils, zoom } = wrappedUtils(() => { throw new Error('the zoom-blind rule ran'); });
  zoom(1.3);
  // 800 layout px = 1040 screen px tall; a pointer at 900 screen px is 140 px from the bottom.
  Utils.updateScrollResize({ clientY: 900 }, {}, 20);
  assert.deepEqual(scroller.scrolls, []);
});

test('at 130% the pointer at the real bottom edge still scrolls, by layout px', () => {
  const { scroller, Utils, zoom } = wrappedUtils(() => { throw new Error('the zoom-blind rule ran'); });
  zoom(1.3);
  Utils.updateScrollResize({ clientY: 1033 }, {}, 20); // 7 screen px from the bottom
  assert.equal(scroller.scrolls.length, 1);
  assert.ok(Math.abs(scroller.scrolls[0] - 13 / 1.3) < 1e-9);
  Utils.updateScrollResize({ clientY: 5 }, {}, 20); // near the top
  assert.ok(Math.abs(scroller.scrolls[1] - (5 - 20) / 1.3) < 1e-9);
});

test('at 100%, or with rects already in layout px, GridStack keeps its own rule', () => {
  const calls = [];
  const { Utils } = wrappedUtils((e, el, d) => calls.push([e.clientY, d]));
  Utils.updateScrollResize({ clientY: 900 }, {}, 20);
  assert.deepEqual(calls, [[900, 20]]);
});

// notch-motion.js, run as the page runs it.
function layoutRectAt(rectZoom) {
  const ctx = vm.createContext({ document: page(rectZoom), window: { __pageZoom: 1.3 } });
  vm.runInContext(read('../js/topbar/topbar-minimal/notch-motion.js'), ctx);
  return ctx.window.TopbarMinimalNotchMotion.layoutRect;
}

test('the top bar turns screen rects into layout px under the interface scale', () => {
  const rect = { left: 130, right: 650, top: 26, bottom: 78, width: 520, height: 52 };
  assert.deepEqual({ ...layoutRectAt(1.3)(rect) }, { left: 100, right: 500, top: 20, bottom: 60, width: 400, height: 40 });
  // Browser, phone, macOS shell, or an engine that already gives rects in layout px: no change.
  assert.deepEqual({ ...layoutRectAt(1)(rect) }, rect);
});

// The preview draws the 2560 x 720 stage at the window's size: the cut under the clock, measured in
// screen px, took away half of the tile (seen in Chromium and WebKit).
test('in the Edge preview a rect is read on the stage: its scale and its origin', () => {
  const document = {
    documentElement: { offsetWidth: 1280, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280 }), classList: { contains: (c) => c === 'edge-preview' } },
    body: { offsetWidth: 2560, getBoundingClientRect: () => ({ left: 0, top: 180, width: 1280 }) },
  };
  const ctx = vm.createContext({ window: {}, document });
  vm.runInContext(read('../js/topbar/topbar-minimal/notch-motion.js'), ctx);
  const rect = ctx.window.TopbarMinimalNotchMotion.layoutRect({ left: 500, right: 780, top: 186, bottom: 210, width: 280, height: 24 });
  assert.deepEqual({ ...rect }, { left: 1000, right: 1560, top: 12, bottom: 60, width: 560, height: 48 });
});

test('every rect the cutouts are built from goes through layoutRect', () => {
  const src = read('../js/topbar/topbar-minimal.js');
  const at = src.indexOf('  function reflowIsland() {');
  const raw = src.slice(at, at + 4000).split('\n').filter((l) => /getBoundingClientRect\(\)/.test(l) && !/layoutRect\(/.test(l));
  assert.deepEqual(raw, []);
  assert.match(src, /boxOf\(layoutRect\(ui\.pill\.getBoundingClientRect\(\)\)/);
  const bars = read('../js/topbar/topbar-minimal/bar-room.js');
  assert.deepEqual(bars.split('\n').filter((l) => /getBoundingClientRect\(\)/.test(l) && !/layoutRect\(/.test(l)), []);
  assert.match(bars, /under: layoutRect\(body\.getBoundingClientRect\(\)\)\.top/);
  assert.match(src, /const \{ motionOk, SOFT_PROPS, boxOf, layoutRect \} = window\.TopbarMinimalNotchMotion;/);
});

test('at 150% Settings spans each card by its layout height, not its zoomed rect', () => {
  const src = read('../js/settings/modal.js');
  const body = src.slice(src.indexOf('const PACK_GAP'), src.indexOf('// The Settings overlay is'));
  const spans = (zoom, heights) => {
    const cards = heights.map((h) => ({ hidden: false, getBoundingClientRect: () => ({ height: h * zoom }), style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty() {} } }));
    const content = { children: cards, classList: { add() {}, remove() {} } };
    vm.runInNewContext(body + '\npackSettingsColumns();', {
      $: () => content, getComputedStyle: () => ({ gridTemplateColumns: '1fr 1fr' }), window: { addEventListener() {}, XenonPageZoom: { screenPerLayoutPx: () => zoom } },
    });
    return cards.map((c) => c.style.props['grid-row-end']);
  };
  assert.deepEqual(spans(1.5, [40, 300, 267.17]), ['span 68', 'span 328', 'span 296']);
  // At 100% a fraction still rounds up, as before: rounding it down moved a card on the Edge.
  assert.deepEqual(spans(1, [40, 267.17]), ['span 68', 'span 296']);
});

test('at 150% the search pull works in layout px: the drop lands under the finger and rests where the bar does', () => {
  const listeners = {};
  const made = [];
  const document = {
    documentElement: { offsetWidth: 1000, getBoundingClientRect: () => ({ width: 1500 }) },
    body: { appendChild() {} },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    createElement: () => { const d = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } }; made.push(d); return d; },
  };
  const zone = { classList: { add() {}, remove() {} }, style: { setProperty() {} }, getBoundingClientRect: () => ({ left: 600, right: 900, bottom: 90 }) };
  const window = {
    innerWidth: 1500, innerHeight: 900,
    XenonPageZoom: { viewport: () => ({ width: 1000, height: 600 }), screenPerLayoutPx: () => 1.5 },
    addEventListener: (type, fn) => { listeners[type] = fn; },
  };
  const spotState = {};
  let opened = false;
  const src = read('../js/spotlight/pull-gesture.js');
  const make = vm.runInNewContext(src + '\nwindow.SpotlightPullGesture', { window, document, setTimeout: (fn) => fn() });
  const gesture = make({ PULL_OPEN_PX: 80, PULL_START_PX: 6, spotState, reducedMotion: () => false, open: () => { opened = true; } });
  gesture.attachGesture();
  const target = { closest: () => zone };
  listeners.pointerdown({ pointerType: 'touch', button: 0, target, clientX: 750, clientY: 60, pointerId: 1 });
  listeners.pointermove({ pointerId: 1, clientX: 750, clientY: 75, preventDefault() {} });
  listeners.pointermove({ pointerId: 1, clientX: 750, clientY: 240, preventDefault() {} });
  const drop = made[0];
  // The finger at 750 screen px is at 500 layout px: the 66 px drop is centred on it.
  assert.equal(drop.style.left, '467px');
  listeners.pointerup({ pointerId: 1, clientX: 750, clientY: 240 });
  assert.equal(opened, true);
  // The bar's rest in a 1000 x 600 page: 9% from the top (a short window), 620 wide, centred.
  assert.deepEqual([drop.style.left, drop.style.top, drop.style.width], ['190px', '54px', '620px']);
});

test('at 150% Settings → Top bar steps back from the bar by its layout size, not its zoomed rect', () => {
  const el = (r) => ({ isConnected: true, getBoundingClientRect: () => r, addEventListener() {}, removeEventListener() {} });
  // The Full bar 60 layout px tall and the rails 40 wide, read in screen px at 150% in a 1500 px window.
  const bars = { '.topbar': el({ top: 15, bottom: 90, left: 0, right: 1500, width: 1500, height: 75 }), '.edge-rail-left': el({ left: 0, right: 60, width: 60, height: 300, top: 200 }), '.edge-rail-right': el({ left: 1440, right: 1500, width: 60, height: 300, top: 200 }) };
  const props = {};
  const overlay = { hidden: false, style: { setProperty: (k, v) => { props[k] = v; }, removeProperty() {} } };
  const document = {
    getElementById: () => overlay, querySelector: (sel) => bars[sel] || null, documentElement: { clientWidth: 1500 },
    body: { classList: { toggle() {} } },
  };
  const window = { innerWidth: 1500, addEventListener() {}, removeEventListener() {}, XenonPageZoom: { screenPerLayoutPx: () => 1.5 } };
  vm.runInNewContext(read('../js/settings/settings-bar-preview.js'), { window, document, getComputedStyle: () => ({ display: 'block', visibility: 'visible' }), requestAnimationFrame: () => 1 });
  window.SettingsBarPreview.page('island');
  assert.deepEqual(props, { '--sbp-top': '70px', '--sbp-left': '50px', '--sbp-right': '50px' });
});

test('at 150% a dropdown is as wide as its trigger and stays inside the window, in layout px', () => {
  const src = read('../js/custom-select.js');
  const body = src.slice(src.indexOf('  function positionPanel('), src.indexOf('\n  function open()'));
  const zoom = 1.5;
  const px = (v) => parseFloat(v) || 0;
  const panel = {
    style: {}, offsetHeight: 400, offsetWidth: 280, scrollHeight: 400, clientHeight: 400,
    getBoundingClientRect() { return { height: 400 * zoom, left: px(this.style.left) * zoom, top: px(this.style.top) * zoom }; },
  };
  const trigger = { getBoundingClientRect: () => ({ left: 1008, top: 132, bottom: 192, width: 420 }) };
  vm.runInNewContext(`${body}\npositionPanel();`, {
    useFixed: true, collapsible: false, openedBelow: true, openedH: 0, panel, trigger,
    bounds: () => ({ left: 0, top: 0, width: 1500, height: 900 }),
  });
  assert.equal(panel.style.minWidth, '280px', 'the trigger is 280 layout px');
  assert.equal(px(panel.style.maxWidth), 1000 - 16, 'the 1000 px page less its 8 px margins, as at 100%');
});

test('at 150% the colour picker opens under its swatch, inside the window', () => {
  const src = read('../js/color-picker.js');
  const from = src.indexOf('    const place = () => {');
  const body = src.slice(from, src.indexOf('\n    };', from) + 7);
  const pop = { style: {}, offsetWidth: 264, offsetHeight: 318 };
  const anchor = { isConnected: true, getBoundingClientRect: () => ({ left: 1116, top: 193, bottom: 324.5 }) };
  vm.runInNewContext(`${body}\nplace();`, {
    pop, anchor, window: { innerWidth: 1500, innerHeight: 900, XenonPageZoom: { screenPerLayoutPx: () => 1.5 } },
  });
  // In a 1000 x 600 page the swatch is at 744, 128 to 216: the popover goes under it, moved
  // left to end 8 px inside the page's right edge (as measured at 100% in a 1000 px window).
  assert.deepEqual([pop.style.left, pop.style.top, pop.style.maxHeight], ['728px', '222.33333333333334px', '584px']);
});

test('at 150% a widget is told the size and pixel ratio it reads from its own window', () => {
  // Measured in Chromium: a frame 300 layout px wide under zoom 1.5 has a 450 px rect, and its
  // content reads innerWidth 300 and devicePixelRatio 1.5. The documented fit (width / REF)
  // came out 1.5 times too big and cut off when it was sent the rect.
  const posted = [];
  const frame = { getBoundingClientRect: () => ({ width: 450, height: 300 }), contentWindow: { postMessage: (m) => posted.push(m) } };
  const window = { devicePixelRatio: 1, XenonPageZoom: { screenPerLayoutPx: () => 1.5 } };
  vm.runInNewContext(read('../js/custom-widget/frame-messages.js'), { window });
  window.CustomWidgetFrameMessages.postSize({ ready: true, frame });
  assert.deepEqual(posted.map(({ width, height, dpr }) => [width, height, dpr]), [[300, 200, 1.5]]);
});

test('at 150% the island asks what covers its pill at the pill, not 1.5 times closer to the corner', () => {
  const src = read('../js/alerts/toast-island.js');
  const from = src.indexOf('    function homeOnScreen(home) {');
  const body = src.slice(from, src.indexOf('\n    }\n', from) + 6);
  const asked = [];
  const document = { elementsFromPoint: (x, y) => { asked.push([x, y]); return []; }, body: {} };
  const homeOnScreen = vm.runInNewContext(`${body}\nhomeOnScreen`, {
    document, window: { XenonPageZoom: { screenPerLayoutPx: () => 1.5 } }, root: { contains: () => false }, HOME_Z: 10,
  });
  assert.equal(homeOnScreen({ left: 400, top: 10, width: 200, height: 40 }), true);
  assert.deepEqual(asked, [[750, 45]], 'the pill’s centre (500, 30) in layout px is (750, 45) on screen');
});

test('the ticker runs at its speed in layout px, as the page does under the interface scale', () => {
  const src = read('../js/ticker/ticker.js');
  assert.match(src, /const z = window\.XenonPageZoom \? window\.XenonPageZoom\.screenPerLayoutPx\(\) : 1;\s*const dur = Math\.max\(12, Math\.round\(\(oneWidth \/ z \* reps\) \/ pxPerSec\)\);/);
});
