// Under the interface scale (CSS zoom on <html>, native-bridge.js) a rect and a pointer
// read in screen px, while a length written back to a style renders ×zoom. Widgets that
// wrote a measured rect or a pointer distance straight back drew it 1.5 times too big at
// 150%: the Media wave, a dragged Stocks row and its chart tooltip, the phone dock's
// clearance, the transfer sheet's pull, the Deck profile menu's room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const { readFileSync } = await import('./browser-source.mjs');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (src, start, end) => {
  const at = src.indexOf(start);
  assert.ok(at >= 0, 'missing: ' + start);
  const stop = src.indexOf(end, at);
  assert.ok(stop > at, 'missing: ' + end);
  return src.slice(at, stop);
};
const pageZoom = (z) => ({ screenPerLayoutPx: () => z, media: () => ({ matches: true }) });
const noop = () => {};
const classList = () => { const s = new Set(); return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c), toggle: noop }; };

// ── Media wave ───────────────────────────────────────────────────────────────
function mediaWave(z, tileRect) {
  const transforms = [];
  const canvas = {
    parentNode: null, style: {}, width: 0, height: 0, className: '', classList: classList(), setAttribute: noop,
    getContext: () => ({ setTransform: (a) => transforms.push(a), clearRect: noop, save: noop, restore: noop, beginPath: noop, roundRect: noop, fill: noop, createLinearGradient: () => ({ addColorStop: noop }) }),
  };
  const tile = {
    id: 'media-panel', dataset: {}, classList: classList(),
    getBoundingClientRect: () => ({ left: 0, top: 0, right: tileRect.width, bottom: tileRect.height, ...tileRect }),
    appendChild(kid) { kid.parentNode = tile; return kid; },
  };
  const ctx = {
    console, performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
    getComputedStyle: () => ({ getPropertyValue: () => '#1ed760' }),
    innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, addEventListener: noop,
    XenonPageZoom: pageZoom(z),
    document: {
      hidden: false, body: { classList: classList() }, documentElement: {}, addEventListener: noop,
      getElementById: () => tile, querySelectorAll: () => [tile], createElement: () => canvas,
    },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('../js/media/media-viz.js'), ctx);
  ctx.MediaViz.setStyle('wave');
  return { canvas, transforms };
}

test('at 150% the Media wave is as tall as at 100%, drawn at the screen\'s own sharpness', () => {
  // A 480x240 tile: 720x360 on screen at 150%. The wave takes 16% of the tile's height.
  const zoomed = mediaWave(1.5, { width: 720, height: 360 });
  assert.equal(zoomed.canvas.style.height, '38px');
  assert.deepEqual([zoomed.canvas.width, zoomed.canvas.height], [720, 57]);
  assert.equal(zoomed.transforms.at(-1), 1.5);
  // At 100% nothing changes.
  const plain = mediaWave(1, { width: 480, height: 240 });
  assert.equal(plain.canvas.style.height, '38px');
  assert.deepEqual([plain.canvas.width, plain.canvas.height], [480, 38]);
  assert.equal(plain.transforms.at(-1), 1);
});

// ── Stocks: dragging a row ───────────────────────────────────────────────────
// The list as the engine draws it: rows 50 layout px apart, each moved by its own
// translateY, every rect read in screen px.
function stockList(z) {
  const PITCH = 50;
  const handlers = {};
  const rows = [];
  const list = {
    dataset: {}, classList: classList(), contains: () => true,
    addEventListener: (type, fn) => { handlers[type] = fn; },
    insertBefore(a, b) { rows.splice(rows.indexOf(a), 1); rows.splice(rows.indexOf(b), 0, a); },
  };
  const shift = (row) => Number((/translateY\((-?[\d.]+)px\)/.exec(row.style.transform) || [0, 0])[1]);
  for (const sym of ['A', 'B', 'C']) {
    const row = {
      sym, style: { transform: '' }, classList: { ...classList(), contains: (c) => c === 'sw-row' },
      getBoundingClientRect: () => ({ top: (rows.indexOf(row) * PITCH + shift(row)) * z }),
      get previousElementSibling() { return rows[rows.indexOf(row) - 1] || null; },
      get nextElementSibling() { return rows[rows.indexOf(row) + 1] || null; },
    };
    rows.push(row);
  }
  const grip = (row) => ({ closest: (sel) => (sel === '.sw-row' ? row : grip(row)), setPointerCapture: noop });
  const src = read('../js/ticker/stock-widget.js');
  const fn = between(src, '  function initListDrag(list) {', '\n  // The DOM is the order the user just made');
  const run = vm.runInNewContext('let dragging = null, swallowClick = false, repaintPending = false;\n'
    + 'function saveOrder() {} function paint() {}\n' + fn + '\ninitListDrag', { window: { XenonPageZoom: pageZoom(z) } });
  run(list);
  const at = (y) => ({ pointerId: 1, button: 0, clientY: y * z, target: grip(rows[0]), preventDefault: noop });
  return { rows, handlers, at };
}

test('at 150% a dragged Stocks row follows the finger and stays under it after a swap', () => {
  for (const z of [1.5, 1]) {
    const { rows, handlers, at } = stockList(z);
    const row = rows[0];
    handlers.pointerdown(at(25));
    handlers.pointermove(at(28));
    assert.equal(row.style.transform, '', `zoom ${z}: a 3 px wobble is a tap`);
    handlers.pointermove(at(35));
    assert.equal(row.style.transform, 'translateY(10px)', `zoom ${z}: the row moves as far as the finger`);
    handlers.pointermove(at(55)); // 30 px down: past half of the next row
    assert.deepEqual(rows.map((r) => r.sym), ['B', 'A', 'C'], `zoom ${z}: one swap`);
    assert.equal(row.style.transform, 'translateY(-20px)', `zoom ${z}: still under the finger after the swap`);
  }
});

// ── Stocks: the chart's tooltip ──────────────────────────────────────────────
function chartTip(z, boxRect) {
  const make = (tag) => {
    const handlers = {};
    const n = {
      tag, style: {}, children: [], handlers,
      setAttribute: noop, append(...k) { n.children.push(...k); }, appendChild(k) { n.children.push(k); return k; },
      replaceChildren: noop, addEventListener: (type, fn) => { handlers[type] = fn; },
      getBoundingClientRect: () => boxRect,
    };
    return n;
  };
  const src = read('../js/ticker/stock-widget.js');
  const fn = between(src, '  function areaChart(data, q) {', '\n  async function loadChart');
  const made = [];
  const ctx = {
    window: { XenonPageZoom: pageZoom(z) }, view: { range: '1d' }, gradSeq: 0,
    el: (tag, cls) => { const n = make(tag); n.className = cls; made.push(n); return n; },
    svg: (tag, attrs) => { const n = make(tag); n.className = attrs && attrs.class; return n; },
    t: (k, f) => f, fmtPrice: String, fmtTime: () => '',
  };
  const areaChart = vm.runInNewContext('let gradSeq = 0;\n' + fn + '\nareaChart', ctx);
  const points = Array.from({ length: 5 }, (_, i) => ({ t: i, c: 10 + i }));
  const host = areaChart({ points, prevClose: 10 }, { currency: 'USD' });
  host.handlers.pointermove({ clientX: boxRect.left + boxRect.width / 4 });
  return made.find((n) => n.className === 'sw-chart-tip');
}

test('at 150% the chart tooltip sits over the hovered point', () => {
  // A 400 px chart, 600 px on screen; the pointer a quarter of the way in.
  assert.equal(chartTip(1.5, { left: 150, width: 600 }).style.left, '100px');
  assert.equal(chartTip(1, { left: 100, width: 400 }).style.left, '100px');
});

// ── Phone view: the dock's height ────────────────────────────────────────────
function dockHeight(z, rectHeight) {
  const props = {};
  const src = read('../js/phone/phone-view.js');
  const fn = between(src, '  function writeDockHeight() {', '\n  function stopDockMeasure');
  const ctx = {
    window: { XenonPageZoom: pageZoom(z) },
    dock: { getBoundingClientRect: () => ({ height: rectHeight }) },
    document: { documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } } },
  };
  vm.runInNewContext(fn + '\nwriteDockHeight();', ctx);
  return props['--ph-dock-h'];
}

test('at 150% the phone dock reports its layout height, so floaters clear it and no more', () => {
  assert.equal(dockHeight(1.5, 97.5), '65px');
  assert.equal(dockHeight(1, 65), '65px');
});

// ── Transfer sheet: the pull that closes it ──────────────────────────────────
function sheetPull(z) {
  const src = read('../js/transfer-widget/phone-sheet.js');
  const fn = between(src, '  function armPull(panel, bar) {', '\n  return { openSheet };');
  const props = {};
  let closed = 0;
  let now = 0;
  const handlers = {};
  const panel = {
    classList: classList(),
    style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } },
    getBoundingClientRect: () => ({ height: 400 * z }),
  };
  const bar = { addEventListener: (type, fn2) => { handlers[type] = fn2; }, setPointerCapture: noop };
  const ctx = {
    window: { XenonPageZoom: pageZoom(z), matchMedia: () => ({ matches: true }) },
    Date: { now: () => now }, PHONE_WIDTH: '(max-width: 699.98px)',
    PULL_CLOSE_SHARE: 0.25, PULL_FLICK: 0.5, PULL_FLICK_MIN: 24, PULL_FLICK_FRESH: 100,
    closeSheet: () => { closed++; },
  };
  vm.runInNewContext(fn + '\narmPull(panel, bar);', { ...ctx, panel, bar });
  const target = { closest: () => null };
  return {
    props, closed: () => closed,
    down: (y) => handlers.pointerdown({ button: 0, target, clientY: y * z, pointerId: 1 }),
    move: (y, ms) => { now += ms; handlers.pointermove({ clientY: y * z }); },
    up: () => handlers.pointerup(),
  };
}

test('at 150% the transfer sheet follows the finger and closes on the same pull as at 100%', () => {
  for (const z of [1.5, 1]) {
    const s = sheetPull(z);
    s.down(100);
    s.move(140, 500);
    assert.equal(s.props['--xfer-pull'], '40px', `zoom ${z}: the sheet moves as far as the finger`);
    s.move(130, 80); // 30 px from the start in 80 ms: too slow for a flick
    s.up();
    assert.equal(s.closed(), 0, `zoom ${z}: a slow short pull leaves it open`);
    s.down(100);
    s.move(205, 500); // past a quarter of the 400 px sheet
    s.up();
    assert.equal(s.closed(), 1, `zoom ${z}: a long pull closes it`);
  }
});

// ── Deck: the profile menu ───────────────────────────────────────────────────
function profileMenu(z, win, anchor) {
  const menu = { style: {}, offsetWidth: 184, offsetHeight: 114 };
  const ctx = {
    getComputedStyle: () => ({}),
    document: { documentElement: { classList: { contains: () => false } } },
  };
  ctx.window = { __pageZoom: z, innerWidth: win.width, innerHeight: win.height };
  vm.runInNewContext(read('../js/deck/grid-fit.js'), ctx);
  ctx.window.DeckGridFit.positionProfileMenu(menu, { getBoundingClientRect: () => anchor });
  return [menu.style.left, menu.style.top];
}

test('at 150% the Deck profile menu stays inside the window: flips above, pulls in from the edge', () => {
  // A 1000x560 page on a 1500x840 window; the crumb near the bottom right corner.
  const s = 1.5;
  const crumb = { left: 940 * s, top: 452 * s, bottom: 472 * s };
  assert.deepEqual(profileMenu(s, { width: 1000 * s, height: 560 * s }, crumb), ['808px', '332px']);
  assert.deepEqual(profileMenu(1, { width: 1000, height: 560 }, { left: 940, top: 452, bottom: 472 }), ['808px', '332px']);
});

// ── Cameras: dragging a zoomed-in picture ────────────────────────────────────
function cameraPan(z) {
  const src = read('../js/unifi-widget/unifi-widget.js');
  const block = between(src, '    let drag = null;\n    frame.addEventListener(\'pointerdown\'', '    const endDrag');
  const handlers = {};
  const shown = [];
  const frame = {
    clientWidth: 400, clientHeight: 225, classList: classList(), setPointerCapture: noop,
    addEventListener: (type, fn) => { handlers[type] = fn; },
  };
  vm.runInNewContext(block, {
    window: { XenonPageZoom: pageZoom(z) }, frame, img: {}, cam: {},
    angleOf: () => ({ zoom: 2, panX: 0, panY: 0 }), applyCamAngle: (img, a) => shown.push(a),
  });
  handlers.pointerdown({ clientX: 100 * z, clientY: 100 * z, pointerId: 1, preventDefault: noop });
  handlers.pointermove({ clientX: 140 * z, clientY: 100 * z });
  return shown.at(-1).panX;
}

test('at 150% a zoomed-in camera picture moves with the finger, not 1.5 times as far', () => {
  // 40 px across a 400 px frame at 2x: the picture moves 40 px, a pan of 20%.
  assert.equal(cameraPan(1.5), 20);
  assert.equal(cameraPan(1), 20);
});
