// Under the interface scale (CSS zoom on <html>, native-bridge.js) a pointer and a rect read in
// screen px, while a length written back to a style renders times the zoom. Each gesture here
// wrote screen px as layout px: at 150% the thing dragged ran 1.5 times the finger, a dropdown
// opened far below its button, and a screenshot's marks landed away from the point drawn on.
// Every case runs the browser code at 150% against the layout px it must write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const { readFileSync } = await import('./browser-source.mjs');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const Z = 1.5;
const XenonPageZoom = { screenPerLayoutPx: () => Z };
const handlers = (node, type) => node._handlers[type] || [];
const fire = (node, type, ev) => handlers(node, type).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {}, ...ev }));

test('at 150% a toast follows the finger and is let go by its own width, not 1.5 times it', () => {
  const { document, MutationObserver } = makeDom();
  const window = { XenonPageZoom, matchMedia: () => ({ matches: true }), addEventListener() {} };
  vm.runInNewContext(read('../js/alerts/toast.js'), {
    window, document, MutationObserver, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: () => 0, setTimeout: () => 0, clearTimeout() {},
  });
  const swipe = (toX) => {
    window.XenonToast.show({ type: 'info', message: 'm', duration: 0 });
    const card = document.querySelector('.xtoast-stack').children[0];
    fire(card, 'pointerdown', { button: 0, clientX: 100, clientY: 50, pointerId: 1, target: { closest: () => null } });
    fire(card, 'pointermove', { clientX: toX, clientY: 50 });
    const moving = card.style.transform;
    fire(card, 'pointerup', {});
    return { moving, after: card.style.transform };
  };
  // 90 screen px of finger are 60 layout px of card.
  assert.equal(swipe(190).moving, 'translateX(60px) rotate(1.2deg)');
  // 150 screen px = 100 layout px, under a third of the 360 px card: it snaps back.
  assert.equal(swipe(250).after, '');
});

test('at 150% the time picker opens just under its button, in layout px', () => {
  const src = read('../js/calendar/calendar.js');
  const picker = src.slice(src.indexOf('(function initTimePicker'), src.indexOf('/* ── End custom time picker'))
    .replace("col.innerHTML = '';", 'col.children.length = 0;');
  const { document, mkEl } = makeDom();
  const node = (tag, id, parent) => { const n = mkEl(tag); n.id = id; parent.appendChild(n); return n; };
  const wrap = node('div', 'time-picker-wrap', document.body);
  const btn = node('button', 'time-picker-btn', wrap);
  node('span', 'time-picker-label', btn);
  node('input', 'event-time', wrap).value = '09:30';
  const dd = node('div', 'time-picker-dropdown', wrap);
  for (const id of ['tp-hours', 'tp-minutes']) node('div', id, dd);
  // A 1000 x 600 page in a 1500 x 900 window; the button at 300, 280-320 layout px.
  btn.getBoundingClientRect = () => ({ left: 450, top: 420, bottom: 480 });
  Object.assign(dd, { offsetWidth: 146, offsetHeight: 218 });
  const window = { innerWidth: 1500, innerHeight: 900, XenonPageZoom, addEventListener() {} };
  vm.runInNewContext(picker, { window, document, $: (id) => document.getElementById(id), t: (k) => k });
  window.toggleTimePicker();
  assert.deepEqual([dd.style.left, dd.style.top], ['300px', '326px']);
});

function annotator() {
  const { document, mkEl, ResizeObserver } = makeDom();
  const ctx2d = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}) });
  document.createElement = (tag) => { const n = mkEl(tag); if (tag === 'canvas') n.getContext = () => ctx2d; return n; };
  const images = [];
  class Image { constructor() { this.on = {}; images.push(this); } addEventListener(t, fn) { this.on[t] = fn; } removeAttribute() {} }
  const drawn = [];
  const model = {
    TOOLS: ['arrow', 'text'], COLORS: ['#f33', '#fd3', '#fff'], TAP_PX: 6, MAX_TEXT: 80,
    createHistory: () => ({ shapes: [], canUndo: false, add: () => true }),
    shapeFrom: (tool, a, b) => { drawn.push([a, b]); return { tool }; },
    paint() {}, hitTest: () => -1, textShape: () => null,
  };
  const window = { XenonPageZoom, devicePixelRatio: 2, CaptureAnnotateModel: model, DialogFocus: { hold: () => () => {} } };
  const makeEl = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  vm.runInNewContext(read('../js/capture/capture-annotate.js'), { window, document, Image, ResizeObserver, makeEl, setTimeout: () => 0, clearTimeout() {} });
  const host = mkEl('div');
  document.body.appendChild(host);
  window.CaptureAnnotate.open({ host, entry: { id: 'a' }, url: (p) => p, tr: (k, fb) => fb, errorText: () => ['x', 'x'], canFind: false, onSaved() {}, onClose() {} });
  // The stage is 600 x 400 layout px at screen 30, 132; the canvas is drawn as big as its style says, zoomed.
  const stage = host.querySelector('.cann-stage');
  const canvas = host.querySelector('.cann-canvas');
  stage.getBoundingClientRect = () => ({ left: 30, top: 132, width: 900, height: 600 });
  canvas.getBoundingClientRect = () => ({ left: 30, top: 132, width: parseFloat(canvas.style.width) * Z, height: parseFloat(canvas.style.height) * Z });
  canvas.setPointerCapture = () => {};
  Object.assign(images[0], { naturalWidth: 1200, naturalHeight: 800 });
  images[0].on.load();
  const press = (x, y) => {
    fire(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: x, clientY: y });
    fire(canvas, 'pointerup', { pointerId: 1, clientX: x, clientY: y });
  };
  return { host, stage, canvas, drawn, press };
}

test('at 150% the screenshot editor fits the picture in its stage, sharp, and draws where the finger is', () => {
  const { canvas, drawn } = annotator();
  assert.deepEqual([canvas.style.width, canvas.style.height], ['600px', '400px']);
  assert.deepEqual([canvas.width, canvas.height], [1800, 1200]); // 900 x 600 screen px at devicePixelRatio 2
  const r = canvas.getBoundingClientRect();
  fire(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: r.left + r.width / 4, clientY: r.top + r.height / 4 });
  fire(canvas, 'pointerup', { pointerId: 1, clientX: r.left + r.width * 3 / 4, clientY: r.top + r.height * 3 / 4 });
  assert.deepEqual(JSON.parse(JSON.stringify(drawn.at(-1))), [{ x: 300, y: 200 }, { x: 900, y: 600 }]);
});

test('at 150% a text label opens where the picture was tapped', () => {
  const { host, stage, press } = annotator();
  host.querySelector('[data-tool="text"]').click();
  press(30 + 300, 132 + 240);
  const input = stage.querySelector('.cann-input');
  assert.deepEqual([input.style.left, input.style.top], ['200px', '160px']);
});

// The second bar is in a widget whose own text is at 200% (text-size.js) on the same page.
for (const [name, zoom] of [['at 150%', Z], ['at 150% in a widget at 200%', Z * 2]]) test(`${name} a dragged tab stays under the finger`, () => {
  const { document, mkEl } = makeDom();
  const box = { window: { XenonPageZoom }, document };
  vm.runInNewContext(read('../js/dashboard-tabgroups/tab-labels-and-reorder.js'), box);
  document.body.classList.add('layout-editing');
  const bar = mkEl('div');
  bar.offsetWidth = 400;
  bar.getBoundingClientRect = () => ({ left: 0, width: 400 * zoom });
  const tabs = [0, 1, 2].map((i) => {
    const tab = mkEl('button');
    tab.className = 'tabgroup-tab';
    // Slots 120 layout px wide from 100; a transform moves the drawn box, zoomed like the rest.
    tab.getBoundingClientRect = () => {
      const shift = Number((/translateX\((-?[\d.]+)px\)/.exec(tab.style.transform || '') || [0, 0])[1]);
      const left = (100 + bar.children.indexOf(tab) * 124 + shift) * zoom;
      return { left, width: 120 * zoom };
    };
    Object.defineProperty(tab, 'nextElementSibling', { get: () => bar.children[bar.children.indexOf(tab) + 1] || null });
    bar.appendChild(tab);
    return tab;
  });
  document.body.appendChild(bar);
  box._bindTabReorder(bar);
  fire(bar, 'pointerdown', { button: 0, pointerId: 1, clientX: 100 * zoom + 45, target: tabs[0] });
  fire(document, 'pointermove', { pointerId: 1, clientX: 100 * zoom + 45 + 50 * zoom });
  assert.equal(tabs[0].style.transform, 'translateX(50px)');
});

test('at 150% the widget style window stays put on grab and moves with the finger', () => {
  const src = read('../js/look/tile-style-editor.js');
  const body = src.slice(src.indexOf('  function makeDraggable('), src.indexOf('  function footer('));
  const { mkEl } = makeDom();
  const window = { innerWidth: 1500, innerHeight: 900, XenonPageZoom };
  const makeDraggable = vm.runInNewContext(body + '\nmakeDraggable', { window });
  const pop = mkEl('div');
  const head = mkEl('div');
  pop.getBoundingClientRect = () => ({ left: 840, top: 30 });
  Object.assign(pop, { offsetWidth: 420, offsetHeight: 560 });
  makeDraggable(pop, head, mkEl('div'));
  fire(head, 'pointerdown', { button: 0, pointerId: 1, clientX: 900, clientY: 45 });
  assert.deepEqual([pop.style.left, pop.style.top], ['560px', '20px']);
  fire(head, 'pointermove', { clientX: 900 - 90, clientY: 45 + 45 });
  // 60 layout px left; down until the 560 px window meets the 600 px page's bottom margin.
  assert.deepEqual([pop.style.left, pop.style.top], ['500px', '34px']);
});

test('at 150% dragging the lyrics moves them as far as the finger', () => {
  const { document, ResizeObserver } = makeDom();
  const window = {
    XenonPageZoom, matchMedia: () => ({ matches: true }),
    LyricsCore: { GAP_MIN_MS: 3000, GAP_STEPS: 3, clockEpoch: () => 0, positionMs: () => 0, wordStarts: () => [] },
  };
  vm.runInNewContext(read('../js/media/lyrics-view.js'), { window, document, ResizeObserver, setTimeout: () => 0, clearTimeout() {} });
  const view = window.LyricsView.create(document.body, {});
  const viewport = view.root.children[0];
  const track = viewport.children[0];
  Object.assign(viewport, { clientHeight: 400 });
  Object.assign(track, { scrollHeight: 2000 });
  view.render({ state: 'synced', key: 'k', lines: [], index: 0, playing: false, gapStep: 0 });
  fire(viewport, 'pointerdown', { button: 0, pointerId: 1, clientY: 100 });
  fire(viewport, 'pointermove', { pointerId: 1, clientY: 190 });
  assert.equal(track.style.getPropertyValue('--lyv-y'), '60px');
});
