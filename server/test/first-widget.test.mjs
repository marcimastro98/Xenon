// Bit's guide to a new install's first widget (js/first-run/first-widget.js): one line beside each
// real button, moving on as the person presses them, and never in anybody's way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { appStrings } from './i18n-source.mjs';
import { makeDom } from './mini-dom.mjs';

const CODE = readFileSync(new URL('../js/first-run/first-widget.js', import.meta.url), 'utf8');
const hints = [];
const makes = [];
// The lines that name a button, the others as their keys.
const LINES = { first_widget_start_line: 'Press {edit} to add one.' };

function page({ available = true, guiding = true, seen = false, made = true, bitOff = false } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  const timers = new Set();
  const idle = [];
  const overlays = [];
  let now = 1000;
  const heard = {};
  const due = [];
  const box = (node, left, top, width, height) => {
    node.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height });
    return node;
  };
  const add = (parent, tag, set, rect) => {
    const node = Object.assign(document.createElement(tag), set);
    if (rect) box(node, ...rect);
    parent.append(node);
    return node;
  };
  const edit = add(document.body, 'button', { id: 'layout-edit-toggle' }, [1180, 300, 90, 40]);
  const pager = add(document.body, 'div', { id: 'dashboard-pager' });
  const newPage = () => add(pager, 'section', { className: 'pager-page' });
  const tile = (on, id = '') => { const node = add(on, 'div', { className: 'grid-stack-item' }, [40, 100, 400, 560]); if (id) node.setAttribute('gs-id', id); return node; };
  const first = newPage();
  tile(first);
  tile(first);
  const dock = add(document.body, 'div', { className: 'layout-dock-bar' });
  const addChip = add(dock, 'button', { className: 'layout-chip layout-dock-add' }, [500, 660, 100, 40]);
  const done = add(dock, 'button', { className: 'layout-chip primary' }, [700, 660, 80, 40]);
  const state = { guiding, available, busy: false, idle: false };
  const ctx = {
    document, console, innerWidth: 1280, innerHeight: 720, t: (key) => (LINES[key] || key),
    Date: { now: () => now },
    AbortController,
    setInterval: (fn) => { timers.add(fn); return fn; },
    clearInterval: (fn) => timers.delete(fn),
    requestAnimationFrame: (fn) => fn(),
    addEventListener: (type, fn) => { (heard[type] ||= []).push(fn); },
    makeEl: (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '' }, text === undefined ? {} : { textContent: text }),
    EditDashboard: { available: () => state.available, guiding: () => state.guiding },
    BitAiSwitch: { isOn: () => !bitOff },
    BitApp: { mount: (host) => { host.mounted = true; }, playerFor: () => ({ play() {} }), personal: () => null, sweep() {} },
    XenonInterrupts: { registerOverlay: (sel) => overlays.push(sel), whenIdle: (fn, opts) => idle.push({ fn, opts }), busy: (opts) => state.busy || (state.idle && !opts?.away) || overlays.some((sel) => document.querySelector(sel)) },
    // `made`: the first widget of one's own was offered already, the guide is what is left.
    XenonHints: { once: async (id, show) => { if (id === 'make') return !made && show(); hints.push(id); return !seen && show(); } },
    XenonFirstMake: { open: async (how) => { makes.push(how); return true; }, expect: (opening) => due.push(opening) },
  };
  ctx.window = ctx;
  vm.runInNewContext(CODE, ctx);
  const root = () => document.querySelector('.fw-coach');
  return {
    ctx, due, born: () => (heard['xenon-bit-birth'] || []).forEach((fn) => fn()), document, state, edit, addChip, done, first, newPage, tile, timers, idle, root,
    look: (ms = 300) => { now += ms; [...timers].forEach((fn) => fn()); },
    edits(on) { document.body.classList.toggle('layout-editing', on); if (!on) state.guiding = false; this.look(); },
    title: () => root()?.querySelector('.bm-title').textContent,
    line: () => root()?.querySelector('.bm-line').textContent,
    up: () => !!root()?.classList.contains('is-up'),
    lit: () => document.querySelectorAll('.is-coached'),
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const started = async (more) => { const p = page(more); p.idle[0].fn(); await settle(); return p; };

test('by itself once, when nothing else is on screen, and only while the guide is on', async () => {
  hints.length = 0;
  const p = page();
  assert.equal(p.root(), null, 'nothing at load: the questions and the birth come first');
  assert.equal(p.idle[0].opts.maxTries, Infinity);
  p.idle[0].fn();
  await settle();
  assert.deepEqual([p.up(), p.title(), hints], [true, 'first_widget_start', ['edit']]);
  assert.equal((await started({ seen: true })).root(), null);
  assert.equal((await started({ guiding: false })).root(), null);
  assert.equal(page({ available: false }).ctx.FirstWidget.show(), false, 'no dashboard to edit here');
});

test('Bit born: the widget step takes the stage\'s place at once, and says so before anything is awaited', async () => {
  makes.length = 0;
  const p = page({ made: false });
  let meeting = true;
  p.ctx.BitCompanion = { meeting: () => meeting };
  p.born();
  await settle();
  assert.deepEqual([makes.length, p.due.length], [0, 0], 'its stage is still up');
  meeting = false;
  p.born();
  assert.equal(p.due.length, 1, 'said at once: the stage asks in the same breath');
  await settle();
  assert.equal(makes.length, 1);
  p.idle[0].fn();
  p.born();
  await settle();
  assert.deepEqual([makes.length, p.due.length], [1, 1], 'once');
});

test('a widget of their own comes first; the guide after it, and only if they went to the end', async () => {
  makes.length = 0;
  const left = await started({ made: false });
  assert.equal(left.root(), null, 'the guide waits');
  makes[0].onClose(false);
  await settle();
  assert.equal(left.root(), null, 'left halfway: nothing else now');
  const done = await started({ made: false });
  makes[1].onClose(true);
  await settle();
  assert.equal(done.title(), 'first_widget_start');
});

test('it follows what the person does: Edit dashboard, Add widget, Done, and a word at the end', async () => {
  const p = await started();
  assert.deepEqual([...p.lit()], [p.edit]);
  p.edits(true);
  assert.deepEqual([p.title(), ...p.lit()], ['first_widget_add', p.addChip]);
  p.tile(p.first);
  p.look();
  assert.deepEqual([p.title(), p.line(), ...p.lit()], ['first_widget_done', 'first_widget_done_line', p.done]);
  p.edits(false);
  assert.deepEqual([p.title(), ...p.lit()], ['first_widget_end', p.edit]);
  p.look(9000);
  assert.deepEqual([p.root(), p.lit().length, p.timers.size], [null, 0, 0], 'gone, with its light and its clock');
});

test('the first time the editor shows only what the guide speaks of, and all of it once Bit is gone', async () => {
  const p = await started();
  const calm = () => p.document.body.classList.contains('is-first-edit');
  assert.equal(calm(), false, 'nothing to quieten before the editor is open');
  p.edits(true);
  assert.equal(calm(), true);
  p.root().querySelector('.bm-quiet').click();
  assert.equal(calm(), false, 'closed by hand: every tool is back');
  const q = await started();
  q.edits(true);
  q.edits(false);
  assert.equal(calm() || q.document.body.classList.contains('is-first-edit'), false, 'out of the editor');
});

test('a page that was full: the widget is on a new one, and it says so', async () => {
  const p = await started();
  p.edits(true);
  p.tile(p.newPage());
  p.look();
  assert.equal(p.line(), 'first_widget_page_line');
});

test('a tile taken away first, or put in a tab, does not hide the one that is added', async () => {
  const p = await started();
  const weather = p.tile(p.first, 'weather');
  p.edits(true);
  weather.remove();
  p.look();
  assert.equal(p.title(), 'first_widget_add');
  p.tile(p.first, 'weather');
  p.look();
  assert.equal(p.title(), 'first_widget_done', 'the same one, added again');
});

test('a page whose tiles cannot be dragged: it does not say to drag', async () => {
  const p = await started();
  p.first.classList.add('grid-stack', 'grid-stack-static');
  p.edits(true);
  p.tile(p.first);
  p.look();
  assert.equal(p.line(), 'first_widget_placed_line');
});

test('the button it names is set apart, in the language of now', async () => {
  const p = await started();
  assert.equal(p.root().querySelector('.bm-line strong').textContent, 'layout_customize');
  assert.ok(p.line().includes('Press ') && !p.line().includes('{'), p.line());
  p.document.documentElement.lang = 'it';
  LINES.first_widget_start = 'Questa è la tua dashboard';
  p.look();
  delete LINES.first_widget_start;
  assert.deepEqual([p.title(), p.root().getAttribute('aria-label')], ['Questa è la tua dashboard', 'Questa è la tua dashboard']);
});

test('it steps aside for a window over the dashboard and comes back after it', async () => {
  const p = await started();
  p.edits(true);
  p.state.busy = true;
  p.look();
  assert.deepEqual([p.up(), p.lit().length], [false, 0]);
  p.look(500000);
  p.state.busy = false;
  p.look();
  assert.equal(p.up(), true, 'the time under a window does not count');
  const settings = Object.assign(p.document.createElement('div'), { id: 'settings-overlay' });
  p.document.body.append(settings);
  p.look();
  assert.equal(p.up(), false, 'Settings is a window too');
});

test('while it is up the other cards wait, and it never waits for itself', async () => {
  const p = await started();
  assert.equal(p.ctx.XenonInterrupts.busy(), true);
  p.look();
  assert.equal(p.up(), true);
});

test('Not now closes it, and pressing Edit dashboard later takes it up from there', async () => {
  const p = await started();
  p.root().querySelector('.bm-quiet').click();
  assert.deepEqual([p.root(), p.timers.size], [null, 0]);
  p.document.body.classList.add('layout-editing');
  p.ctx.FirstWidget.show();
  assert.equal(p.title(), 'first_widget_add');
});

test('nobody at the screen: it goes by itself; the way in found elsewhere: nothing left to say', async () => {
  const p = await started();
  p.look(121000);
  assert.equal(p.root(), null);
  const away = await started();
  away.state.idle = true;
  away.look(121000);
  assert.equal(away.root(), null, 'a screen gone idle is not a window: it does not wait there for hours');
  const q = await started();
  q.state.guiding = false; // the rail's own handle closed it
  q.look();
  assert.equal(q.root(), null);
});

test('a keyboard on it goes to the button it spoke of; with Bit off there is no face', async () => {
  const p = await started();
  p.root().querySelector('.bm-quiet').focus();
  let stopped = false;
  p.root().dispatchEvent({ type: 'keydown', key: 'Escape', stopPropagation: () => { stopped = true; } });
  assert.deepEqual([p.root(), p.document.activeElement, stopped], [null, p.edit, true], 'and edit mode does not end with it');
  assert.ok((await started()).root().querySelector('.bm-bit').mounted);
  assert.equal((await started({ bitOff: true })).root().querySelector('.bm-bit'), null);
});

test('its place: beside a rail, over or under a bar, never on the button nor off the screen', () => {
  const { placeBy } = page().ctx.FirstWidget;
  const [W, H, w, h] = [1280, 720, 380, 160];
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  for (const [name, r, side] of [
    ['a button of the right rail', rect(1180, 300, 90, 40), 'left'],
    ['a button of the left rail', rect(10, 300, 90, 40), 'right'],
    ['the top bar', rect(1000, 10, 150, 40), 'below'],
    ['the dock at the bottom', rect(500, 660, 100, 40), 'above'],
  ]) {
    const at = placeBy(r, w, h, W, H);
    assert.equal(at.side, side, name);
    assert.ok(at.x >= 12 && at.y >= 12 && at.x + w <= W - 12 && at.y + h <= H - 12, name + ': whole on screen');
    assert.ok(at.x >= r.right || at.x + w <= r.left || at.y >= r.bottom || at.y + h <= r.top, name + ': off the button');
  }
  const dock = rect(400, 560, 420, 140);
  const over = placeBy(rect(700, 650, 80, 40), w, h, W, H, dock);
  assert.equal(over.y + h + 14, dock.top, 'over the whole dock, never on its other buttons');
  const tile = rect(440, 60, 400, 600);
  const free = placeBy(rect(700, 650, 80, 40), w, h, W, H, dock, tile);
  assert.ok(free.x > over.x && free.x < 780, 'pushed off the new widget, still over its button');
  assert.equal(placeBy(rect(0, 0, 320, 180), 300, 160, 320, 180).side, 'over', 'no side has room: over it, still on screen');
});

test('its lines name the buttons as the buttons are named, in every language', () => {
  for (const [code, own] of Object.entries(appStrings())) {
    for (const [key, name] of [['first_widget_start_line', '{edit}'], ['first_widget_add', '{add}'], ['first_widget_done_line', '{done}'], ['first_widget_page_line', '{done}'], ['first_widget_placed_line', '{done}']]) {
      assert.ok(own[key]?.includes(name), `${code} ${key}`);
    }
    assert.ok(own.layout_customize && own.palette_title && own.layout_exit, code);
  }
});
