// "How do you want to use Xenon?" (js/usage-ask/usage-ask.js): the one question of a new install,
// asked in the app that draws widgets. The rules behind it are in usage-ask-plan.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looseScripts, readFileSync as readFileSyncRaw } from './browser-source.mjs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { makeDom, settle } from './mini-dom.mjs';
import { appStringsSource } from './i18n-source.mjs';

const readFileSync = (p) => readFileSyncRaw(p, 'utf8').replace(/\r\n/g, '\n');
const src = (p) => readFileSync(new URL('../' + p, import.meta.url));
const SRC = src('js/usage-ask/usage-ask.js');
const SCRIPTS = ['look/view-melt', 'first-run/usage-mode', 'alerts/screen-name', 'layers/layer-drag', 'menu/xenon-menu-map', 'first-run/usage-ask-plan', 'first-run/usage-ask-picture', 'usage-ask/bring-steps', 'usage-ask/usage-ask']
  .map((name) => src('js/' + name + '.js'));
const KEY_STEP = src('js/usage-ask/key-step.js');
const require = createRequire(import.meta.url);
const FRESH_LAYOUT = require('../grid/layout-normalize.js').normalizeDashboardLayout(structuredClone(require('../grid/layout-defaults.js').DEFAULT_DASHBOARD_LAYOUT));
// "What do you use it for?": its table and its step, which the page fetches when the question opens.
const PRESET_STEP = [src('../packages/core/src/starter-presets.js'), src('js/usage-ask/preset-step.js')];
const STEPS = src('js/usage-ask/steps.js');

const screen = (id, name, more = {}) => ({
  id, name, label: 'Display ' + id, width: 2560, height: 1440, x: 0, y: 0, primary: false, edge: false, ...more,
});
const MAIN = screen('A', 'DELL', { primary: true });
const SIDE = screen('B', 'LG', { x: 2560 });
const EDGE = screen('C', 'XENEON EDGE', { width: 2560, height: 720, y: 1440, edge: true });

// `key`: with the last step, "press the key" (js/usage-ask/key-step.js); without it the question
// ends on Continue, as where the shell cannot draw Xenon. `presets`: the step in between has
// arrived (js/usage-ask/preset-step.js), with what the server says of this PC (`can`, `found`).
function load({ native = true, caps = { layers: true, menu: true }, usageMode = '', remote = false, layerPage = false, displays = [MAIN], refuse = [], offline = [], search = '', key = false, menuKey = 'ctrl+alt+m', presets = false, can = {}, found = [], bit = null, hub = true, nativeCaps = caps, browserOpens = true, stepsLate = false } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  // steps.js, which the question asks for when it opens: without `presets` or `bit` it fails to load,
  // as on a page where it never comes; `stepsLate` holds it until the test calls `arrive()`.
  const asks = [];
  const append = document.head.append.bind(document.head);
  document.head.append = (...nodes) => {
    append(...nodes);
    for (const node of nodes.filter((n) => n.src === 'js/usage-ask/steps.js')) {
      if (stepsLate) asks.push(node);
      else queueMicrotask(() => node.onerror?.());
    }
  };
  const make = document.createElement;
  document.createElement = (t) => {
    const el = make(t);
    el.focus = () => { document.activeElement = el; };
    return el;
  };
  const keyHandlers = [];
  const upHandlers = [];
  const listFor = (type) => (type === 'keydown' ? keyHandlers : type === 'keyup' ? upHandlers : null);
  document.addEventListener = (type, fn) => listFor(type)?.push(fn);
  document.removeEventListener = (type, fn) => {
    const list = listFor(type);
    const i = list ? list.indexOf(fn) : -1;
    if (i >= 0) list.splice(i, 1);
  };
  const blurs = [];
  const log = [];
  const placed = [];
  const surfaces = [];
  const chosen = [];
  const freezes = [];
  const rails = [];
  const timers = [];
  const state = { displays, dismissed: 0, toasts: [] };
  const marks = [];
  const layouts = [];
  const bitPosts = [];
  const bitState = { now: bit, moods: [], played: [] };
  const asked = [];
  const ctx = {
    document, console: { ...console, warn() {} },
    hubSettings: { usageMode, layers: { menuKey } },
    t: (k) => k,
    SERVER: 'http://x',
    updateUsageMode: async (v) => { log.push('usage:' + v); },
    setSurfaceChoice: (patch) => surfaces.push(patch),
    fetch: async (url, init) => {
      if (!init || !init.body) {
        asked.push(url.slice('http://x'.length));
        const body = url.endsWith('/actions/catalog') ? { capabilities: can } : { ok: true, found };
        return { ok: true, json: async () => body };
      }
      if (url.includes('/api/bit/')) {
        const path = url.slice(url.indexOf('/api/bit/'));
        bitPosts.push([path, JSON.parse(init.body)]);
        if (path === '/api/bit/hatch' && !hub) return { ok: true, json: async () => ({ ok: false, error: 'waiting' }) };
        // The server's own copy: what it answers always includes what it was told before.
        const was = bitState.server || bitState.now;
        const next = path === '/api/bit/hatch' ? { ...was, hatched: true, name: 'Pixel' } : { ...was, prefs: { ...was.prefs, setup: true } };
        bitState.server = next;
        return { ok: true, json: async () => ({ ok: true, bit: next }) };
      }
      if (url.endsWith('/api/starter/browser')) {
        log.push('browser');
        return { ok: true, json: async () => ({ ok: true, opened: browserOpens }) };
      }
      if (url.endsWith('/screen-menu')) {
        log.push('menu');
        assert.equal(init.body, '{"open":true,"section":"keys"}', 'on the shortcuts, where another key is chosen');
        return { ok: true };
      }
      const action = JSON.parse(init.body);
      placed.push(action);
      log.push('place:' + action.widget);
      if (offline.includes(action.widget)) throw new Error('no server');
      return { ok: true, json: async () => ({ ok: !refuse.includes(action.widget), error: 'full' }) };
    },
    isLayerPage: () => layerPage,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
  };
  ctx.location = { search };
  ctx.URLSearchParams = URLSearchParams;
  ctx.window = ctx;
  ctx.addEventListener = (type, fn) => { if (type === 'blur') blurs.push(fn); };
  ctx.removeEventListener = (type, fn) => { if (type === 'blur') blurs.splice(blurs.indexOf(fn), 1); };
  ctx.navigator = { platform: 'Win32' };
  // What the page is told when the question melts away (Bit's birth opens on it, companion.js).
  const events = [];
  ctx.CustomEvent = class { constructor(type) { this.type = type; } };
  ctx.dispatchEvent = (e) => { events.push(e.type); return true; };
  ctx.self = ctx;
  ctx.top = ctx;
  ctx.__XENON_NATIVE__ = native;
  ctx.__XENON_NATIVE_CAPS__ = caps;
  ctx.__xenonRemote = remote;
  ctx.XenonNative = {
    displayState: () => ({ displays: state.displays, fullscreen: true }),
    chooseScreen: (id, full) => chosen.push([id, full]),
  };
  ctx.SurfacePicker = { setUpPhone: () => log.push('phone') };
  ctx.getDashboardLayout = () => structuredClone(FRESH_LAYOUT);
  ctx.saveDashboardLayout = (layout) => { layouts.push(layout); log.push('layout'); };
  ctx.applyDashboardLayout = () => log.push('redraw');
  ctx.XenonUsageMarks = { mark: (id) => marks.push(id) };
  ctx.__XENON_NATIVE_CAPS__ = nativeCaps;
  if (bit) {
    ctx.BitApp = {
      state: () => bitState.now, heard: (next) => { bitState.now = next; }, personal: () => null, sweep() {}, TILE_HOLD: [],
      // `look`: the person's own Bit, which only the step draws (the head keeps the classic one).
      mount: (_host, opts) => { if (opts.look) bitState.moods.push(opts.mood); return { play: (clip) => bitState.played.push(clip) }; },
    };
    ctx.Xenon = { ...ctx.Xenon, bit: { clip: () => ({ frames: [] }) } };
  }
  const filed = [];
  ctx.BitMessages = { file: async (list) => { filed.push(...list); return true; }, firstLine: (line) => line };
  ctx.EditDashboard = { startGuide: () => rails.push('guide') };
  ctx.XenonToast = { dismissAll: () => { state.dismissed += 1; }, show: (o) => state.toasts.push(o) };
  ctx.ambientFreeze = (who, on) => freezes.push([who, on]);
  ctx.DeckShortcuts = { formatShortcut: (c) => c.split('+').map((p) => p.toUpperCase()).join(' + '), normalizeShortcut: (c) => c };
  vm.createContext(ctx);
  (key ? [...SCRIPTS.slice(0, -1), KEY_STEP, SCRIPTS.at(-1)] : SCRIPTS).forEach((code) => vm.runInContext(code, ctx));
  // The page asks for these when the question opens; here they are simply there by then.
  if ((presets || bit) && !stepsLate) vm.runInContext(STEPS, ctx);
  if (presets && !stepsLate) PRESET_STEP.forEach((code) => vm.runInContext(code, ctx));
  // The late steps.js comes in: its code runs, then the page hears it loaded.
  const arrive = () => {
    vm.runInContext(STEPS, ctx);
    if (presets) PRESET_STEP.forEach((code) => vm.runInContext(code, ctx));
    asks.splice(0).forEach((node) => node.onload?.());
  };
  const press = (k, more = {}) => keyHandlers.slice().forEach((fn) => fn({ key: k, type: 'keydown', preventDefault() {}, ...more }));
  const release = (k, more = {}) => upHandlers.slice().forEach((fn) => fn({ key: k, type: 'keyup', preventDefault() {}, ...more }));
  return { ctx, document, log, placed, surfaces, chosen, freezes, rails, timers, state, layouts, marks, asked, bitPosts, bitState, filed, events, key: press, release, blurs, keyHandlers, arrive, asks, U: ctx.UsageAsk };
}

const rows = (d) => d.document.querySelectorAll('.ua-card');
const modes = (d) => rows(d).map((c) => c.dataset.mode);
const onRow = (d) => d.document.querySelector('.ua-card.is-on');
const bodyOf = (d, mode) => rows(d).find((c) => c.dataset.mode === mode).querySelector('.ua-body').textContent;
const pick = (d, mode) => rows(d).find((c) => c.dataset.mode === mode).click();
const monitor = (d, id) => d.document.querySelectorAll('.ua-screen').find((b) => b.dataset.id === id);
async function go(d) {
  d.document.querySelector('.ua-go').click();
  await settle(60);
}

test('someone updating is never asked: both is set, nothing opens, nothing is placed', () => {
  for (const displays of [[MAIN], [MAIN, SIDE]]) {
    const d = load({ displays });
    assert.equal(d.U.maybeStart({ returning: true }), false);
    assert.deepEqual(d.log, ['usage:both']);
    assert.equal(d.U.isOpen(), false);
    assert.deepEqual(d.placed, []);
  }
});

test('a mode already chosen is left alone when updating', () => {
  const d = load({ usageMode: 'dashboard' });
  assert.equal(d.U.maybeStart({ returning: true }), false);
  assert.deepEqual(d.log, []);
});

test('a shell that cannot draw widgets yet keeps the setting for the boot that can', () => {
  const d = load({ caps: {} });
  assert.equal(d.U.maybeStart({ returning: true }), false);
  assert.deepEqual(d.log, []);
});

test('a new install is always asked, on any number of screens', () => {
  for (const displays of [[], [MAIN], [MAIN, SIDE]]) {
    const d = load({ displays });
    assert.equal(d.U.maybeStart(), true);
    assert.deepEqual(d.log, [], 'nothing is chosen for them');
  }
});

test('the recommended row comes first, starts selected and says so', () => {
  const cases = [
    [[], ['widgets', 'both', 'dashboard', 'phone']],
    [[MAIN], ['widgets', 'both', 'dashboard', 'phone']],
    [[MAIN, SIDE], ['dashboard', 'both', 'widgets']],
    [[MAIN, SIDE, EDGE], ['dashboard', 'both', 'widgets']],
    [[{ ...EDGE, primary: true }], ['dashboard', 'widgets', 'both', 'phone']],
  ];
  for (const [displays, order] of cases) {
    const d = load({ displays });
    d.U.maybeStart();
    assert.deepEqual(modes(d), order);
    assert.equal(rows(d).indexOf(onRow(d)), 0);
    const marks = rows(d).map((c) => (c.querySelector('.ua-rec') || {}).textContent || '');
    assert.deepEqual(marks, ['Recommended', ...order.slice(1).map(() => '')], 'one row only');
    rows(d)[1].click();
    assert.equal(rows(d)[0].querySelector('.ua-rec').textContent, 'Recommended', 'it stays when another is picked');
  }
});

test('asked only in the app that draws widgets, only once, never on a phone, a layer or a frame', () => {
  assert.equal(load().U.shouldAsk(), true);
  assert.equal(load({ native: false }).U.shouldAsk(), false, 'browser');
  assert.equal(load({ caps: {} }).U.shouldAsk(), false, 'a shell that cannot draw widgets');
  assert.equal(load({ usageMode: 'both' }).U.shouldAsk(), false, 'already answered');
  assert.equal(load({ usageMode: 'nonsense' }).U.shouldAsk(), true, 'a broken value counts as not asked');
  assert.equal(load({ remote: true }).U.shouldAsk(), false, 'paired device');
  assert.equal(load({ layerPage: true }).U.shouldAsk(), false, 'a layer window');
  const framed = load();
  framed.ctx.top = {};
  assert.equal(framed.U.shouldAsk(), false, 'inside a frame');
  assert.equal(load({ native: false }).U.maybeStart(), false);
});

test('one dialog: radio rows, nothing else speaking over it', () => {
  const d = load();
  assert.equal(d.U.maybeStart(), true);
  assert.equal(d.U.isOpen(), true);
  const overlay = d.document.querySelector('.ua-overlay');
  assert.equal(overlay.getAttribute('role'), 'dialog');
  assert.equal(overlay.getAttribute('aria-modal'), 'true');
  assert.match(overlay.className, /\bsp-overlay\b/);
  assert.equal(d.document.querySelector('.ua-cards').getAttribute('role'), 'radiogroup');
  assert.deepEqual(rows(d).map((c) => c.getAttribute('aria-checked')), ['true', 'false', 'false', 'false']);
  assert.equal(d.document.querySelector('.ua-sub').textContent, 'Change it any time in Xenon or by asking Bit.', 'the key waits for the last step');
  assert.equal(d.document.activeElement, onRow(d), 'focus starts on the chosen row');
  assert.deepEqual(d.freezes, [['usage-ask', true]]);
  assert.ok(d.document.body.classList.contains('first-run-asking'), 'toasts hold back while it is open');
  assert.equal(d.state.dismissed, 1, 'and those already up leave');
  assert.equal(d.U.maybeStart(), true, 'a second call keeps the one dialog');
  assert.equal(d.document.querySelectorAll('.ua-overlay').length, 1);
});

test('a tap picks, Continue saves once and everything it opened closes', async () => {
  const d = load();
  d.U.maybeStart();
  pick(d, 'dashboard');
  assert.equal(onRow(d).dataset.mode, 'dashboard');
  assert.equal(d.document.activeElement, onRow(d), 'a tapped row keeps the focus for the arrows');
  assert.deepEqual(d.log, [], 'picking alone saves nothing');
  await go(d);
  assert.deepEqual(d.log, ['usage:dashboard']);
  assert.equal(d.U.isOpen(), false);
  assert.equal(d.document.querySelector('.ua-overlay'), null);
  assert.deepEqual(d.freezes.at(-1), ['usage-ask', false]);
  assert.equal(d.keyHandlers.length, 0, 'the key listener goes with it');
  assert.equal(d.document.body.classList.contains('first-run-asking'), false);
});

test('the rows say what goes where, by the name of each monitor', () => {
  const many = load({ displays: [MAIN, SIDE, EDGE] });
  many.U.maybeStart();
  assert.equal(bodyOf(many, 'both'), 'The dashboard on XENEON EDGE, the widgets on DELL.');
  assert.equal(bodyOf(many, 'widgets'), 'Widgets on DELL, over the desktop. No window.');
  assert.equal(bodyOf(many, 'dashboard'), 'The whole dashboard on XENEON EDGE.');
  const one = load();
  one.U.maybeStart();
  assert.equal(bodyOf(one, 'widgets'), 'Widgets on the desktop, over the wallpaper.');
  assert.equal(bodyOf(one, 'dashboard'), 'The dashboard in a window, like an app.');
  assert.match(bodyOf(one, 'phone'), /phone or tablet/);
});

test('tapping a monitor moves the dashboard, and the answer goes there', async () => {
  const d = load({ displays: [MAIN, SIDE, EDGE] });
  d.U.maybeStart();
  assert.equal(monitor(d, 'C').getAttribute('aria-pressed'), 'true');
  monitor(d, 'B').click();
  assert.equal(monitor(d, 'B').getAttribute('aria-pressed'), 'true');
  assert.equal(monitor(d, 'C').getAttribute('aria-pressed'), 'false');
  assert.equal(bodyOf(d, 'both'), 'The dashboard on LG, the widgets on DELL.');
  await go(d);
  assert.deepEqual(d.chosen, [['B', true]], 'full screen as the shell had it');
  assert.deepEqual({ ...d.surfaces[0] }, { kind: 'screen', monitor: 'B', label: 'Display B', shape: '2560x1440', asked: true });
});

test('a monitor is a button whenever there are screens to choose between', () => {
  const d = load({ displays: [MAIN, SIDE] });
  d.U.maybeStart();
  const hint = d.document.querySelector('.ua-hint');
  assert.equal(monitor(d, 'A').disabled, false);
  assert.ok(hint.classList.contains('is-on'));
  pick(d, 'widgets');
  assert.equal(monitor(d, 'A').disabled, false, 'widgets only: the widgets have a screen to choose');
  assert.equal(hint.textContent, 'Tap a screen to put the widgets there.');
  pick(d, 'dashboard');
  assert.equal(monitor(d, 'A').disabled, false);
  const one = load();
  one.U.maybeStart();
  pick(one, 'dashboard');
  assert.equal(monitor(one, 'A').disabled, true, 'one screen: the dashboard is a window, there is nowhere to tap');
});

test('the shell pushes its screens late: the advice follows until the person speaks', () => {
  const d = load({ displays: [] });
  d.U.maybeStart();
  assert.equal(onRow(d).dataset.mode, 'widgets');
  d.state.displays = [MAIN, SIDE];
  d.U.onDisplays();
  assert.deepEqual(modes(d), ['dashboard', 'both', 'widgets']);
  assert.equal(onRow(d).dataset.mode, 'dashboard');
  assert.equal(d.document.activeElement, onRow(d));
});

test('a late list keeps a row they picked and a monitor they tapped', () => {
  const d = load({ displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'dashboard');
  monitor(d, 'A').click();
  d.state.displays = [MAIN, SIDE, EDGE];
  d.U.onDisplays();
  assert.equal(onRow(d).dataset.mode, 'dashboard');
  assert.equal(monitor(d, 'A').getAttribute('aria-pressed'), 'true');
});

test('a tapped monitor that leaves gives the dashboard back to the default place', () => {
  const d = load({ displays: [MAIN, SIDE, EDGE] });
  d.U.maybeStart();
  monitor(d, 'B').click();
  d.state.displays = [MAIN, EDGE];
  d.U.onDisplays();
  assert.equal(monitor(d, 'C').getAttribute('aria-pressed'), 'true');
});

test('a row that leaves with its screens falls back to the advice', () => {
  const d = load({ displays: [MAIN] });
  d.U.maybeStart();
  pick(d, 'phone');
  d.state.displays = [MAIN, SIDE];
  d.U.onDisplays();
  assert.equal(onRow(d).dataset.mode, 'dashboard');
});

test('widgets: three starters, then the answer', async () => {
  const d = load();
  d.U.maybeStart();
  await go(d);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
  assert.deepEqual({ ...d.placed[0] }, { type: 'layerPlace', widget: 'weather', surface: 'desktop', position: 'top-right', size: 'medium' });
  assert.deepEqual(d.rails, [], 'no rails where there is no dashboard');
});

test("widgets in the app's own window: no melt into the dashboard, the dialog waits for the window to go", async () => {
  const d = load({ search: '?shell=main' });
  d.U.maybeStart();
  await go(d);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
  assert.ok(rows(d).length > 0, 'still covering the dashboard while the window becomes the driver page');
  assert.deepEqual(d.events, [], 'no melt: nothing opens on a page about to go');
  const stay = d.timers.find((t) => t.ms === 4000);
  assert.ok(stay, 'a window that did not leave closes the dialog anyway');
  stay.fn();
  assert.equal(rows(d).length, 0);
});

test("widgets in the app's own window with Bit's birth due: it melts into that stage, and the window waits for it", async () => {
  const d = load({ search: '?shell=main' });
  d.ctx.BitCompanion = { meeting: () => true };
  d.U.maybeStart();
  await go(d);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
  assert.equal(rows(d).length, 0, 'the dialog gave way to the stage');
  assert.deepEqual(d.events, ['xenon-first-run-done']);
  assert.ok(!d.timers.some((t) => t.ms === 4000), 'the page leaves when the stage does (layers-shell.js)');
});

test("widgets in the app's own window: the page waits for the first widget of their own, after Bit's birth", async () => {
  const start = async ({ seen = [], opens = true }) => {
    const d = load({ search: '?shell=main', presets: true });
    const steps = [];
    let meeting = true;
    const told = [];
    d.ctx.addEventListener = (type, fn) => { if (type === 'xenon-bit-birth') told.push(fn); };
    d.ctx.BitCompanion = { meeting: () => meeting };
    d.ctx.XenonHints = { seen: async () => seen, once: async (_id, show) => show() };
    d.ctx.XenonFirstMake = { expect() {}, hold: () => steps.push('hold'), letGo: () => steps.push('let go'), open: async (how) => { steps.push('open'); assert.deepEqual([how.dash, how.preset], [false, 'gaming']); return opens; } };
    d.U.maybeStart();
    pick(d, 'widgets');
    await go(d);
    await settle(40);
    [...d.document.querySelectorAll('[data-preset]')].find((c) => c.dataset.preset === 'gaming').click();
    await go(d);
    await settle(80);
    const before = steps.slice();
    assert.equal(rows(d).length, 0, 'the dialog gave way');
    meeting = false;
    told.forEach((fn) => fn());
    await settle(20);
    return [before, steps];
  };
  assert.deepEqual(await start({}), [['hold'], ['hold', 'open']], 'held before the mode is saved, opened once Bit is born');
  assert.deepEqual(await start({ opens: false }), [['hold'], ['hold', 'open', 'let go']], 'it could not open: the page is let go');
  assert.deepEqual(await start({ seen: ['make'] }), [[], []], 'shown once already');
});

test("dashboard and both in the app's own window still melt into the dashboard", async () => {
  for (const mode of ['dashboard', 'both']) {
    const d = load({ search: '?shell=main', displays: [MAIN, SIDE] });
    d.U.maybeStart();
    pick(d, mode);
    await go(d);
    assert.equal(rows(d).length, 0, mode);
    assert.deepEqual(d.events, ['xenon-first-run-done'], `${mode}: told once, in the change that closed it`);
    assert.ok(!d.timers.some((t) => t.ms === 4000), mode);
  }
});

test('dashboard: nothing placed, no menu, the guide to editing starts', async () => {
  const d = load();
  d.U.maybeStart();
  pick(d, 'dashboard');
  await go(d);
  assert.deepEqual(d.log, ['usage:dashboard']);
  assert.deepEqual(d.rails, ['guide']);
});

test('both: two starters and the guide; the widgets follow when the dashboard takes the main screen', async () => {
  const d = load({ displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  monitor(d, 'A').click();
  await go(d);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'usage:both']);
  assert.equal(d.placed[0].monitor, 'B');
  assert.deepEqual(d.chosen, [['A', true]]);
  assert.deepEqual(d.rails, ['guide']);
});

test('the dashboard on the main screen is the one case without a monitor on the widgets', async () => {
  const d = load({ displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  assert.equal('monitor' in d.placed[0], false);
});

test('the phone row and the phone line both lead to pairing, with widgets here; nothing else opens over it', async () => {
  const row = load();
  row.U.maybeStart();
  pick(row, 'phone');
  await go(row);
  const line = load({ displays: [MAIN, SIDE] });
  line.U.maybeStart();
  line.document.querySelector('.ua-phone-go').click();
  await settle(60);
  for (const d of [row, line]) {
    assert.deepEqual(d.log, ['phone', 'place:weather', 'place:media', 'place:system', 'usage:both']);
    assert.deepEqual(d.chosen, [], 'nothing on this PC moves');
    assert.deepEqual(d.surfaces, []);
    assert.deepEqual(d.rails, []);
  }
});

test('the phone line shows only where the rows have no phone', () => {
  const one = load();
  one.U.maybeStart();
  assert.equal(one.document.querySelector('.ua-phone').classList.contains('is-on'), false);
  const two = load({ displays: [MAIN, SIDE] });
  two.U.maybeStart();
  assert.ok(two.document.querySelector('.ua-phone').classList.contains('is-on'));
});

test('a widget that cannot be placed does not cost the answer', async () => {
  for (const opts of [{ refuse: ['weather'] }, { offline: ['weather'] }]) {
    const d = load(opts);
    d.U.maybeStart();
    await go(d);
    assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
  }
});

test('arrows move the choice like a radio group and wrap; Esc does nothing', async () => {
  const d = load();
  d.U.maybeStart();
  d.key('ArrowRight');
  assert.equal(onRow(d).dataset.mode, 'both');
  d.key('ArrowLeft');
  d.key('ArrowUp');
  assert.equal(onRow(d).dataset.mode, 'phone');
  d.key('ArrowDown');
  assert.equal(onRow(d).dataset.mode, 'widgets');
  assert.equal(d.document.activeElement, onRow(d));
  d.key('Escape');
  assert.equal(d.U.isOpen(), true, 'no "later": the question waits for an answer');
});

test('Enter confirms the chosen row; a held Enter, a monitor and the phone key do not', async () => {
  const d = load({ displays: [MAIN, SIDE] });
  d.U.maybeStart();
  d.key('Enter', { repeat: true });
  await settle(60);
  assert.equal(d.U.isOpen(), true, 'a repeat is not a press');
  d.key('Enter', { target: monitor(d, 'A') });
  await settle(60);
  assert.equal(d.U.isOpen(), true, 'a monitor has its own click');
  d.key('Enter', { target: d.document.querySelector('.ua-phone-go') });
  await settle(60);
  assert.equal(d.U.isOpen(), true, 'the phone key has its own click');
  d.key('Enter');
  await settle(60);
  assert.deepEqual(d.log.filter((l) => l.startsWith('usage:')), ['usage:dashboard'], 'the advice, chosen by Enter');
  assert.equal(d.U.isOpen(), false);
});

test('two taps on Continue answer once', async () => {
  const d = load();
  d.U.maybeStart();
  const key = d.document.querySelector('.ua-go');
  key.click();
  key.click();
  await settle(60);
  assert.deepEqual(d.log.filter((l) => l.startsWith('usage:')), ['usage:widgets']);
  assert.equal(d.placed.length, 3);
});

test('a double click on a row is the same as Continue', async () => {
  const d = load();
  d.U.maybeStart();
  const row = rows(d).find((c) => c.dataset.mode === 'dashboard');
  row.click();
  row._handlers.dblclick.forEach((fn) => fn({}));
  await settle(60);
  assert.deepEqual(d.log, ['usage:dashboard']);
});

test('wired in place of the second question: one or the other, never both in a row', () => {
  const settings = src('js/settings/settings.js');
  const picker = src('js/paired/surface-picker.js');
  assert.match(settings, /const asked = !!\(window\.UsageAsk && typeof window\.UsageAsk\.maybeStart === 'function'\n\s+&& window\.UsageAsk\.maybeStart\(\{ returning \}\)\);/);
  assert.match(settings, /if \(!asked && window\.SurfacePicker && typeof window\.SurfacePicker\.maybeStart === 'function'\) \{/);
  assert.ok(settings.indexOf('returningUser({') < settings.indexOf('SurfacePicker.maybeStart() &&'), 'read before the screen question answers it');
  assert.match(settings, /if \(window\.SurfacePicker\.maybeStart\(\) && !returning\) window\.EditDashboard\?\.startGuide\(\);/, 'a browser install gets the guide too, an update never');
  assert.match(picker, /window\.UsageAsk\.onDisplays\(\)/, 'the question hears the late list of screens');
  assert.match(picker, /setUpPhone: choosePhone/);
  const js = new URL('../js/', import.meta.url);
  for (const file of looseScripts()) {
    const code = readFileSync(new URL(file, js));
    assert.doesNotMatch(code, /surface-picker-done|remote-guide-closed/, file + ': nobody waits on the old chain');
  }
  const html = src('index.html');
  const at = (name) => html.indexOf('js/' + name + '.js');
  assert.ok(at('usage-ask/usage-ask') > at('paired/surface-picker') && at('paired/surface-picker') >= 0);
  for (const before of ['alerts/screen-name', 'first-run/usage-ask-plan', 'first-run/usage-ask-picture', 'menu/xenon-menu-map']) assert.ok(at(before) >= 0 && at(before) < at('usage-ask/usage-ask'), before);
  assert.doesNotMatch(SRC, /innerHTML/);
});

test('the picture shows a monitor name as text only', () => {
  const picture = src('js/first-run/usage-ask-picture.js');
  assert.match(picture, /chin\.textContent = name;/);
  assert.doesNotMatch(picture, /innerHTML/);
});

test('every text in all 11 languages, removed words gone', () => {
  const i18n = appStringsSource();
  const ctx = {};
  vm.runInNewContext(i18n.slice(0, i18n.search(/^function /m)) + '\nthis.i18n = i18n;', ctx);
  const keys = ['usage_ask_title', 'usage_ask_sub', 'usage_ask_go', 'usage_ask_recommended', 'usage_ask_both_title', 'usage_ask_widgets_title', 'usage_ask_dash_title',
    'usage_ask_phone_title', 'usage_ask_widgets_one_body', 'usage_ask_dash_one_body', 'usage_ask_phone_body', 'usage_ask_other', 'usage_ask_other_phone', 'usage_ask_other_browser', 'usage_ask_step', 'usage_ask_screen_hint'];
  const holes = {
    usage_ask_both_body: ['{dash}', '{desk}'], usage_ask_widgets_body: ['{desk}'], usage_ask_dash_body: ['{dash}'],
    usage_ask_screen_aria: ['{name}'],
  };
  keys.push('usage_key_title', 'usage_key_line', 'usage_key_later', 'usage_key_stuck', 'usage_key_other', 'usage_key_done', 'usage_key_done_line');
  for (const lang of ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl']) {
    const words = ctx.i18n[lang];
    for (const k of keys) assert.ok(words[k], lang + ' ' + k);
    for (const [k, marks] of Object.entries(holes)) marks.forEach((m) => assert.ok(words[k].includes(m), lang + ' ' + k + ' ' + m));
    for (const gone of ['usage_ask_pick', 'usage_ask_chosen', 'usage_ask_term_desk', 'usage_ask_browser_line', 'usage_ask_phone_line']) assert.equal(words[gone], undefined, lang + ' ' + gone);
    assert.ok(!words.usage_ask_sub.includes('{key}'), lang + ': the key is the last step now');
    if (lang !== 'en') keys.filter((k) => k.startsWith('usage_key_')).forEach((k) => assert.notEqual(words[k], ctx.i18n.en[k], lang + ' ' + k));
  }
});

// The last step: press the key that opens Xenon (js/usage-ask/key-step.js).
const title = (d) => d.document.querySelector('.ua-head h2').textContent;
const chips = (d) => d.document.querySelectorAll('.uak-key');
// The last one set: Continue's own wait for steps.js (8 s too) comes before the key step's.
const timer = (d, ms) => d.timers.findLast((t) => t.ms === ms);

test('where this app draws Xenon, Continue leads to the key, and nothing moves before it', async () => {
  const d = load({ key: true });
  d.U.maybeStart();
  await go(d);
  assert.equal(title(d), 'Open Xenon from the keyboard');
  assert.deepEqual(chips(d).map((c) => [c.textContent, c.dataset.part]), [['CTRL', 'ctrl'], ['ALT', 'alt'], ['M', 'm']]);
  assert.equal(d.document.querySelector('.uak-keys').getAttribute('aria-label'), 'CTRL + ALT + M');
  assert.equal(d.document.querySelectorAll('.ua-card').length, 0, 'the question has been answered');
  assert.deepEqual(d.log, [], 'the dialog stays on the screen it was answered on');
  assert.equal(d.document.activeElement, d.document.querySelector('.uak'), 'the step takes the focus, never a button');
  assert.equal(d.document.querySelector('.ua-left').inert, true, 'the screens are the answer now, not buttons');
  assert.ok(!d.document.querySelector('.ua-hint').classList.contains('is-on'));
});

test('reached with the mouse, a step shows the focus ring from the first key, and Tab stays in the dialog', async () => {
  const d = load({ key: true });
  const held = [];
  d.ctx.DialogFocus = { hold: (root) => { held.push(root); return () => held.pop(); } };
  d.U.maybeStart();
  const overlay = d.document.querySelector('.ua-overlay');
  await go(d);
  assert.equal(overlay.classList.contains('is-keyed'), false);
  d.key('Tab');
  assert.equal(overlay.classList.contains('is-keyed'), true);
  assert.deepEqual(held, [overlay]);
  d.U.close();
  assert.deepEqual(held, [], 'let go with the dialog');
});

test('the press, seen on SSE screen_menu, says so and then the answer goes through', async () => {
  const d = load({ key: true });
  d.U.maybeStart();
  await go(d);
  d.ctx.UsageAskKey.onMenu({ open: false });
  assert.equal(title(d), 'Open Xenon from the keyboard', 'a close is not a press');
  d.ctx.UsageAskKey.onMenu({ open: true, section: 'screens' });
  assert.equal(title(d), "That's it.");
  assert.ok(chips(d).every((c) => c.classList.contains('is-down')));
  assert.equal(d.document.querySelector('.uak-later').hidden, true);
  assert.deepEqual(d.log, []);
  timer(d, 1800).fn();
  await settle(60);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets'], 'Xenon is already open: nothing opens it again');
  assert.match(src('js/grid/data-stream.js'), /es\.addEventListener\('screen_menu'[\s\S]{0,200}\['XenonSheet', 'LayersShell', 'UsageAskKey'\]\.forEach\(\(name\) => \{ try \{ window\[name\]\?\.onMenu\?\.\(JSON\.parse\(e\.data\)\); \} catch \{\} \}\)/);
});

test('Later, or Esc, ends the step and opens nothing', async () => {
  for (const how of ['button', 'esc']) {
    const d = load({ key: true });
    d.U.maybeStart();
    await go(d);
    if (how === 'button') d.document.querySelector('.uak-later').click();
    else d.key('Escape');
    await settle(60);
    assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets'], how);
    assert.equal(d.ctx.UsageAskKey.isOn(), false, how);
    assert.equal(d.keyHandlers.length, 0, how + ': no key listener left');
  }
});

test('no press in 8 seconds offers another key, which opens Xenon on the shortcuts', async () => {
  const d = load({ key: true });
  d.U.maybeStart();
  await go(d);
  const late = d.document.querySelector('.uak-late');
  assert.equal(late.hidden, true);
  timer(d, 8000).fn();
  assert.equal(late.hidden, false);
  late.querySelector('button').click();
  await settle(60);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets', 'menu']);
});

test('a held modifier lights its chip; letting go or losing the window puts it down', async () => {
  const d = load({ key: true });
  d.U.maybeStart();
  await go(d);
  const [ctrl, alt] = chips(d);
  d.key('Control', { type: 'keydown' });
  d.key('Alt', { type: 'keydown' });
  assert.ok(ctrl.classList.contains('is-down') && alt.classList.contains('is-down'));
  d.release('Control');
  assert.ok(!ctrl.classList.contains('is-down'));
  d.blurs.forEach((fn) => fn());
  assert.ok(!alt.classList.contains('is-down'));
  d.key('Enter', { type: 'keydown' });
  await settle(60);
  assert.deepEqual(d.log, [], 'Enter does not answer the question twice');
});

test('no key step on the phone answer, without Xenon over the screen, or with the key off', async () => {
  const cases = [
    [{ key: true, caps: { layers: true } }, ['place:weather', 'place:media', 'place:system', 'usage:widgets']],
    [{ key: true, menuKey: 'off' }, ['place:weather', 'place:media', 'place:system', 'usage:widgets']],
  ];
  for (const [opts, log] of cases) {
    const d = load(opts);
    d.U.maybeStart();
    await go(d);
    assert.deepEqual(d.log, log, JSON.stringify(opts));
  }
  const phone = load({ key: true });
  phone.U.maybeStart();
  pick(phone, 'phone');
  await go(phone);
  assert.deepEqual(phone.log, ['phone', 'place:weather', 'place:media', 'place:system', 'usage:both']);
});

test('the page loads the key step before the question, its look after the question\'s, and no tour', () => {
  const html = src('index.html');
  const at = (s) => html.indexOf(s);
  assert.ok(at('js/usage-ask/key-step.js') > 0, 'the key step is loaded');
  assert.ok(at('js/usage-ask/key-step.js') < at('js/usage-ask/usage-ask.js"'), 'before the question that runs it');
  assert.ok(at('components/UsageAsk/UsageAskKey.css') > at('components/UsageAsk/UsageAsk.css'));
  assert.doesNotMatch(html, /onboarding|Onboarding|onb_/);
});

// ── "What do you use it for?" (js/usage-ask/preset-step.js) ──────────────────

const presetRows = (d) => d.document.querySelectorAll('.ua-card').filter((c) => c.dataset.preset);
const presetOn = (d) => presetRows(d).find((c) => c.classList.contains('is-on'));
const presetBody = (d, id) => presetRows(d).find((c) => c.dataset.preset === id).querySelector('.ua-body').textContent;
const shown = (layout) => Object.keys(layout.widgets).filter((w) => layout.widgets[w].visible && layout.widgets[w].page === 'dashboard').sort();

test('the question fetches the step, its styles and what this PC has as it opens, once', () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  const head = d.document.head.children;
  assert.deepEqual(head.filter((n) => n.tagName === 'SCRIPT').map((n) => n.src), ['shared/src/starter-presets.js', 'js/first-run/gear.js', 'js/usage-ask/gear-step.js', 'js/first-run/first-make.js', 'js/usage-ask/preset-step.js', 'js/usage-ask/phone-step.js']);
  assert.deepEqual(head.filter((n) => n.tagName === 'LINK').map((n) => n.href), ['components/UsageAsk/UsageAskPreset.css', 'components/UsageAsk/UsageAskPhone.css']);
  assert.deepEqual(d.asked, ['/actions/catalog', '/api/starter/facts']);
});

// A quick Continue on a slow first start: the layouts' own scripts are still on their way.
const lateScript = (d) => d.document.head.children.filter((n) => n.tagName === 'SCRIPT').at(-1);

test('a quick Continue waits a moment for the layouts still on their way, then shows them', async () => {
  const d = load({ bit: EGG, key: true, displays: [MAIN, SIDE] });   // the steps are there, not yet the layouts
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  assert.equal(title(d), 'How do you want to use Xenon?', 'nothing moves while they come');
  PRESET_STEP.forEach((code) => vm.runInContext(code, d.ctx));
  assert.equal(d.document.querySelector('.ua-go').getAttribute('aria-busy'), 'true');
  lateScript(d).onload();
  await settle(60);
  assert.equal(title(d), 'What do you use it for?');
  assert.equal(d.document.querySelector('.ua-step').getAttribute('aria-label'), 'Step 2 of 3');
});

test('layouts that never come: after the moment, the key, and the first run goes on', async () => {
  const d = load({ bit: EGG, key: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  assert.equal(!!d.document.querySelector('.uak'), false, 'not straight to the key');
  const wait = d.timers.find((x) => x.ms === 8000);
  assert.ok(wait, 'a wait, never longer than 8 s');
  assert.equal(d.document.querySelector('.ua-go').getAttribute('aria-busy'), 'true', 'Continue says it is working');
  wait.fn();
  await settle(60);
  assert.ok(d.document.querySelector('.uak'), 'on to the key');
});

test('Continue leads to the first four layouts; nothing is placed or saved before the second answer', async () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  await go(d);
  assert.equal(d.document.querySelector('.ua-head h2').textContent, 'What do you use it for?');
  assert.deepEqual(presetRows(d).map((c) => c.dataset.preset), ['essentials', 'gaming', 'monitoring', 'work']);
  assert.equal(presetOn(d).dataset.preset, 'essentials');
  assert.equal(presetRows(d)[0].querySelector('.ua-rec').textContent, 'Recommended');
  assert.equal(d.document.querySelector('.ua-left').inert, true, 'the screens are no longer there to tap');
  assert.deepEqual(d.log, []);
  assert.equal(d.U.isOpen(), true);
});

test('the layout this PC suggests comes first and starts chosen', async () => {
  const d = load({ presets: true, found: ['gaming', 'work'], displays: [MAIN, SIDE] });
  d.U.maybeStart();
  await go(d);
  assert.deepEqual(presetRows(d).map((c) => c.dataset.preset), ['gaming', 'monitoring', 'essentials', 'work']);
  assert.equal(presetOn(d).dataset.preset, 'gaming');
  assert.equal(presetRows(d).filter((c) => c.querySelector('.ua-rec')).length, 1);
});

test('a row names the tiles this PC really gets: the page, or the widgets where there is no page', async () => {
  const bare = load({ presets: true, displays: [MAIN, SIDE] });
  bare.U.maybeStart();
  await go(bare);
  assert.equal(presetBody(bare, 'gaming'), 'perf, deck, media, chat');
  const full = load({ presets: true, displays: [MAIN, SIDE], can: { fanControl: true }, found: ['discord'] });
  full.U.maybeStart();
  await go(full);
  assert.equal(presetBody(full, 'gaming'), 'perf, deck, discord, media, chat');
  const widgets = load({ presets: true });
  widgets.U.maybeStart();
  await go(widgets);
  assert.equal(presetBody(widgets, 'gaming'), 'system, media');
});

test('both, Gaming: its page replaces the first one, its widgets go on the desktop, and both are counted', async () => {
  const d = load({ presets: true, displays: [MAIN, SIDE], can: { frameStats: true } });
  const seeded = [];
  d.ctx.StarterPage = { seedDeck: async (id, pageId) => { seeded.push(id + ':' + pageId); return true; } };
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  presetRows(d).find((c) => c.dataset.preset === 'gaming').click();
  await go(d);
  assert.deepEqual(d.log, ['layout', 'redraw', 'place:system', 'place:perf', 'usage:both'], 'the player is on the page already');
  assert.deepEqual(shown(d.layouts[0]), ['chat', 'deck', 'media', 'perf']);
  assert.deepEqual(seeded, [`gaming:${d.layouts[0].pages[0].id}`], 'the Deck under the frame rate gets its game keys');
  assert.deepEqual({ ...d.placed[1] }, { type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });
  assert.deepEqual(d.marks, ['start.ask', 'start.how', 'start.what', 'start.mode.both', 'start.preset.gaming'], 'each step as it is passed: where a first run stops');
  assert.equal(d.U.isOpen(), false);
});

test('Essentials leaves the page a new install already has, and places the three widgets', async () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  await go(d);
  await go(d);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
  assert.deepEqual(d.layouts, []);
  assert.deepEqual(d.marks.slice(-2), ['start.mode.widgets', 'start.preset.essentials']);
});

test('dashboard only: the page takes the layout and no widget is placed', async () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  pick(d, 'dashboard');
  await go(d);
  presetRows(d).find((c) => c.dataset.preset === 'work').click();
  await go(d);
  assert.deepEqual(d.log, ['layout', 'redraw', 'usage:dashboard']);
  assert.deepEqual(shown(d.layouts[0]), ['calendar', 'chat', 'notes', 'tasks']);
});

test('the layouts: arrows move and wrap, Enter confirms, a held Enter does not', async () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  d.key('Enter');
  await settle(60);
  assert.equal(presetOn(d).dataset.preset, 'essentials');
  d.key('Enter', { repeat: true });
  await settle(60);
  assert.equal(d.U.isOpen(), true, 'the Enter still held from the first answer');
  d.key('ArrowUp');
  assert.equal(presetOn(d).dataset.preset, 'work', 'round to the last one');
  d.key('ArrowDown');
  d.key('ArrowDown');
  assert.equal(presetOn(d).dataset.preset, 'gaming');
  assert.deepEqual(d.log, [], 'the first question no longer hears the keys');
  d.key('Enter');
  await settle(60);
  assert.deepEqual(d.marks.slice(-2), ['start.mode.widgets', 'start.preset.gaming']);
});

test('the picture follows the row: the layout on the dashboard, its widgets on the desktop', async () => {
  const d = load({ presets: true, displays: [MAIN, EDGE] });
  d.U.maybeStart();
  await go(d);
  presetRows(d).find((c) => c.dataset.preset === 'work').click();
  const face = (id) => monitor(d, id).querySelector('.ua-face');
  assert.ok(face('C').querySelectorAll('.ua-dash').every((img) => img.src.endsWith('preset-work-edge.webp')));
  assert.ok(face('A').querySelectorAll('.ua-dash').every((img) => img.src.endsWith('preset-work-wide.webp')));
  assert.deepEqual(face('A').querySelector('.ua-widgets').children.map((img) => img.src.split('/').pop()), ['widget-tasks.webp', 'widget-calendar.webp', 'widget-weather.webp']);
  presetRows(d).find((c) => c.dataset.preset === 'essentials').click();
  assert.ok(face('C').querySelectorAll('.ua-dash').every((img) => img.src.endsWith('dash-edge.webp')), 'Essentials is the default page');
});

// ── Every layout, as a picture ──
const pics = (d) => d.document.querySelectorAll('.uap-pic');
const dash = (d, id) => monitor(d, id).querySelector('.ua-dash').src.split('/').pop();
const mouse = (node, type) => node._handlers[type].forEach((run) => run({ pointerType: 'mouse' }));

test('See all: every layout this PC can have, as a picture, the chosen one still chosen, and back', async () => {
  const d = load({ presets: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  presetRows(d)[1].click();
  const more = d.document.querySelector('.uap-more');
  assert.equal(more.textContent, 'See all 10', 'no Discord, no fans, no editor: three are left out');
  more.click();
  assert.deepEqual([pics(d).length, presetRows(d).length], [10, 0]);
  assert.deepEqual(pics(d).filter((p) => p.classList.contains('is-on')).map((p) => p.dataset.preset), ['gaming']);
  assert.equal(pics(d).find((p) => p.dataset.preset === 'news').querySelector('img').src.split('/').pop(), 'preset-news-wide.webp');
  pics(d).find((p) => p.dataset.preset === 'football').click();
  assert.equal(d.document.querySelector('.uap-line').textContent, 'football, calendar, weather, news, media, chat');
  more.click();
  assert.equal(presetOn(d).dataset.preset, 'essentials', 'not among the four: the advised one');
});

test('the mouse over a layout shows it on the big picture, and leaving it brings back the chosen one', async () => {
  const d = load({ presets: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  d.document.querySelector('.uap-more').click();
  const screen = [MAIN, SIDE].map((s) => s.id).find((id) => monitor(d, id).dataset.show === 'dash');
  const before = dash(d, screen);
  const music = pics(d).find((p) => p.dataset.preset === 'music');
  mouse(music, 'pointerenter');
  assert.match(dash(d, screen), /^preset-music-/);
  mouse(music, 'pointerleave');
  assert.equal(dash(d, screen), before);
  await go(d);
  assert.equal(d.marks.at(-1), 'start.preset.essentials', 'looking is not choosing');
});

test('widgets only: a picture is the widgets on the desktop, and two layouts with the same ones are one', async () => {
  const d = load({ presets: true });
  d.U.maybeStart();
  await go(d);
  d.document.querySelector('.uap-more').click();
  assert.equal(pics(d).filter((p) => ['gaming', 'streaming'].includes(p.dataset.preset)).length, 1);
  assert.deepEqual(pics(d).find((p) => p.dataset.preset === 'news').querySelectorAll('img').map((i) => i.src.split('/').pop()), ['desk-plain.webp', 'widget-news.webp', 'widget-stocks.webp']);
});

test('with the key step: the layouts first, then the key, and only then anything moves', async () => {
  const d = load({ presets: true, key: true });
  d.U.maybeStart();
  await go(d);
  assert.equal(presetRows(d).length, 4);
  await go(d);
  assert.ok(d.document.querySelector('.uak'), 'the key step took the column');
  assert.deepEqual(d.log, []);
  d.ctx.UsageAskKey.onMenu({ open: true });
  d.timers.find((t) => t.ms === 1800).fn();
  await settle(60);
  assert.deepEqual(d.log, ['place:weather', 'place:media', 'place:system', 'usage:widgets']);
});

// ── Bit is not met in the dialog: its room opens at full screen afterwards (js/bit-companion/companion.js)
const EGG = { ok: true, hatched: false, prefs: { place: 'corner', setup: false } };

test('an egg is left for its own room: the dialog never hatches it nor marks its setup', async () => {
  const d = load({ presets: true, bit: EGG, key: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  await go(d);
  assert.ok(d.document.querySelector('.uak'), 'straight from the layouts to the key');
  assert.deepEqual(d.bitPosts, []);
  assert.deepEqual(d.bitState.moods, [], 'no egg drawn in the dialog');
  assert.equal(d.bitState.now.prefs.setup, false, 'the room still opens by itself');
});

test('the whole first run: where, what for, the key, and only then anything moves', async () => {
  const d = load({ presets: true, bit: EGG, key: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  assert.equal(presetRows(d).length, 4);
  await go(d);
  assert.ok(d.document.querySelector('.uak'), 'the key step took the column');
  assert.deepEqual(d.log, []);
  d.ctx.UsageAskKey.onMenu({ open: true });
  d.timers.find((t) => t.ms === 1800).fn();
  await settle(60);
  assert.deepEqual(d.log, ['place:weather', 'usage:both'], 'none the Essentials page shows');
  assert.deepEqual(d.marks, ['start.ask', 'start.how', 'start.what', 'start.mode.both', 'start.preset.essentials']);
});

test('widgets only: a tap puts the widgets on that screen, and the first ones land there', async () => {
  const d = load({ displays: [MAIN, SIDE, EDGE] });
  d.U.maybeStart();
  pick(d, 'widgets');
  assert.equal(monitor(d, 'A').getAttribute('aria-pressed'), 'true', 'the main screen to start with');
  monitor(d, 'B').click();
  assert.equal(monitor(d, 'B').getAttribute('aria-pressed'), 'true');
  assert.equal(monitor(d, 'B').dataset.show, 'widgets');
  assert.equal(monitor(d, 'A').dataset.show, 'plain');
  assert.equal(bodyOf(d, 'widgets'), 'Widgets on LG, over the desktop. No window.');
  assert.match(monitor(d, 'C').getAttribute('aria-label'), /widgets/);
  await go(d);
  assert.ok(d.placed.length > 0 && d.placed.filter((a) => a.surface === 'desktop').every((a) => a.monitor === 'B'), 'placed on the screen tapped');
});

test('both: the switch says what a tap places; the two swap when one lands on the other', async () => {
  const d = load({ displays: [MAIN, SIDE, EDGE] });
  d.U.maybeStart();
  pick(d, 'both');
  const choice = d.document.querySelector('.ua-place');
  assert.ok(choice.classList.contains('is-on'));
  const opt = (what) => choice.querySelectorAll('button').find((b) => b.dataset.what === what);
  assert.equal(opt('dash').getAttribute('aria-checked'), 'true', 'the dashboard first, as before');
  opt('desk').click();
  assert.equal(d.document.querySelector('.ua-hint').textContent, 'Tap a screen to put the widgets there.');
  monitor(d, 'B').click();
  assert.equal(bodyOf(d, 'both'), 'The dashboard on XENEON EDGE, the widgets on LG.');
  monitor(d, 'C').click();
  assert.equal(bodyOf(d, 'both'), 'The dashboard on LG, the widgets on XENEON EDGE.', 'widgets onto the dashboard: they swap');
  pick(d, 'widgets');
  assert.equal(choice.classList.contains('is-on'), false, 'one thing to place: no switch');
  pick(d, 'both');
  await go(d);
  assert.deepEqual(d.chosen.map(([id]) => id), ['B']);
  assert.ok(d.placed.filter((a) => a.surface === 'desktop').every((a) => a.monitor === 'C'));
});

test('the browser line: widgets placed here, the dashboard opened in the browser, then widgets only', async () => {
  for (const displays of [[MAIN], [MAIN, SIDE]]) {
    const d = load({ displays, search: '?shell=main' });
    d.U.maybeStart();
    const line = d.document.querySelector('.ua-other');
    assert.equal(line.textContent.startsWith('Or the dashboard:'), true, 'shown on any number of screens');
    line.querySelector('.ua-browser').click();
    await settle(60);
    const at = d.log.indexOf('browser');
    assert.ok(at > 0 && d.log.slice(0, at).some((x) => x.startsWith('place:')), 'the widgets first, then the tab');
    assert.equal(d.log.at(-1), 'usage:widgets', 'the app keeps widgets only');
    assert.equal(d.U.isOpen(), true, 'the dialog stays until the window leaves for the driver page');
  }
});

test('a browser that did not open: the dashboard stays in the app, and a toast says so', async () => {
  const d = load({ displays: [MAIN], search: '?shell=main', browserOpens: false });
  d.U.maybeStart();
  d.document.querySelector('.ua-browser').click();
  await settle(60);
  assert.equal(d.log.at(-1), 'usage:dashboard');
  assert.equal(d.state.toasts.length, 1);
  assert.equal(d.state.toasts[0].message, 'The browser did not open: the dashboard stays here, in the app.');
  assert.equal(d.U.isOpen(), false, 'melted into the dashboard');
});

test('the step count: the question is the first of three, and each step says where it is', async () => {
  const d = load({ displays: [MAIN, SIDE], key: true, presets: true });
  d.U.maybeStart();
  pick(d, 'both');
  const step = () => d.document.querySelector('.ua-step').getAttribute('aria-label');
  assert.equal(step(), 'Step 1 of 3');
  assert.equal(d.document.querySelector('.ua-step').children.length, 3, 'one dot a step');
  await go(d);
  assert.equal(step(), 'Step 2 of 3');
  await go(d);
  assert.equal(step(), 'Step 3 of 3');
  assert.ok(d.document.querySelector('.uak'), 'on the key');
});

// A window with everything in it needs no key to be opened: the key is told later, by a tip
// (js/first-run/tips.js), and the dashboard comes one step sooner (27 Dec 2026).
test('dashboard only has no key step: two steps, and the dots follow the row picked', async () => {
  const d = load({ displays: [MAIN, SIDE], key: true, presets: true });
  d.U.maybeStart();
  const step = () => d.document.querySelector('.ua-step').getAttribute('aria-label');
  assert.equal(onRow(d).dataset.mode, 'dashboard');
  assert.equal(step(), 'Step 1 of 2');
  pick(d, 'widgets');
  assert.equal(step(), 'Step 1 of 3', 'the widgets have the key');
  pick(d, 'dashboard');
  await go(d);
  assert.equal(step(), 'Step 2 of 2');
  await go(d);
  assert.equal(d.log.at(-1), 'usage:dashboard');
  assert.deepEqual(d.rails, ['guide']);
});

// ── Back, on every step after the question (js/usage-ask/steps.js) ─────────────────────
const back = (d) => d.document.querySelector('.ua-back');

test('Back from the layouts: the question again, as it was left, and the layout chosen is kept', async () => {
  const d = load({ presets: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  assert.equal(back(d), null, 'nothing before the question');
  pick(d, 'widgets');
  const first = d.document.querySelector('.ua-step').getAttribute('aria-label');
  await go(d);
  assert.equal(back(d).hidden, false);
  assert.equal(back(d).getAttribute('aria-label'), 'Back');
  assert.deepEqual([...back(d).parentNode.children].map((n) => n.className), ['ua-back', 'ua-go'], 'beside Continue');
  presetRows(d).find((r) => r.dataset.preset === 'work').click();
  back(d).click();
  await settle(60);
  assert.equal(title(d), 'How do you want to use Xenon?');
  assert.equal(onRow(d).dataset.mode, 'widgets', 'the answer they had given');
  assert.equal(back(d), null);
  assert.equal(d.document.querySelector('.ua-left').inert, false, 'the screens can be tapped again');
  assert.equal(d.document.querySelector('.ua-step').getAttribute('aria-label'), first, 'the dots as they were');
  assert.deepEqual(d.log, [], 'nothing moved');
  await go(d);
  assert.equal(presetOn(d).dataset.preset, 'work', 'the layout they had picked');
  await go(d);
  assert.equal(d.log.at(-1), 'usage:widgets');
});

test('Back from the key: the layouts again, then forward to the key', async () => {
  const d = load({ presets: true, key: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  await go(d);
  await go(d);
  assert.ok(d.document.querySelector('.uak'));
  assert.deepEqual([...back(d).parentNode.children].map((n) => n.className), ['ua-back', 'uak-later'], 'beside Later');
  back(d).click();
  await settle(60);
  assert.equal(title(d), 'What do you use it for?');
  assert.equal(d.ctx.UsageAskKey.isOn(), false, 'the key step stopped listening');
  assert.equal(d.document.querySelector('.ua-step').getAttribute('aria-label'), 'Step 2 of 3');
  await go(d);
  assert.ok(d.document.querySelector('.uak'), 'and forward again');
  assert.equal(d.document.querySelector('.ua-step').getAttribute('aria-label'), 'Step 3 of 3');
  assert.deepEqual(d.log, [], 'nothing moved on the way');
});

test('Bit says once where to write to it, when the first page has no chat', async () => {
  const run = async (opts, choose, layout) => {
    const d = load({ presets: true, ...opts });
    d.U.maybeStart();
    if (choose) pick(d, choose);
    await go(d);
    if (layout) presetRows(d).find((r) => r.dataset.preset === layout).click();
    await go(d);
    await settle(60);
    return d.filed.map((m) => m.id);
  };
  assert.deepEqual(await run({ displays: [MAIN, SIDE] }, 'both', 'monitoring'), [], 'PC monitoring has the chat, as a tab beside the disk');
  assert.deepEqual(await run({ displays: [MAIN, SIDE] }, 'both', 'gaming'), [], 'Gaming has the chat');
  assert.deepEqual(await run({ displays: [MAIN, SIDE] }, 'both', 'work'), [], 'Work has the chat');
  assert.deepEqual(await run({ displays: [MAIN, SIDE] }, 'both', 'essentials'), []);
  assert.deepEqual(await run({}, 'widgets', 'essentials'), ['start:chat'], 'widgets only: no page, no chat');
});

// Found 28 Nov 2026 by tools/first-run-journey: Continue pressed as soon as the question showed went
// straight to the key, because steps.js (which brings the layouts) had not arrived yet.
test('Continue before the steps have come waits for them, and the layouts still show', async () => {
  const d = load({ presets: true, key: true, stepsLate: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  assert.equal(d.asks.length, 1, 'steps.js is asked for when the question opens');
  d.document.querySelector('.ua-go').click();
  await settle(60);
  assert.equal(title(d), 'How do you want to use Xenon?', 'not on to the key while they come');
  assert.ok(d.timers.some((x) => x.ms === 8000), 'a wait, never longer than 8 s');
  d.arrive();
  await settle(60);
  assert.equal(title(d), 'What do you use it for?');
});

test('steps that never come: after the moment, the key, and the first run goes on', async () => {
  const d = load({ key: true, stepsLate: true, displays: [MAIN, SIDE] });
  d.U.maybeStart();
  pick(d, 'both');
  d.document.querySelector('.ua-go').click();
  await settle(60);
  assert.equal(!!d.document.querySelector('.uak'), false);
  d.timers.find((x) => x.ms === 8000).fn();
  await settle(60);
  assert.ok(d.document.querySelector('.uak'), 'on to the key');
});

// ── The phone: its code is the last step (js/usage-ask/phone-step.js, tested in phone-step.test.mjs) ──

// The step itself, replaced: it hands over what steps.js gave it and waits for the test's answer.
function withPhone(d, { slow = null } = {}) {
  const seen = { runs: 0, ctx: null, answer: null, cancelled: 0 };
  d.ctx.SurfacePicker.setUpPhone = (how) => d.log.push('phone:' + how);
  d.ctx.UsageAskPhone = {
    isOn: () => !!seen.answer,
    run: (_host, ctx) => { seen.runs += 1; seen.ctx = ctx; return new Promise((resolve) => { seen.answer = (how) => { seen.answer = null; resolve(how); }; }); },
    cancel: async () => { seen.cancelled += 1; if (slow) await slow(); seen.answer?.('later'); },
  };
  return seen;
}
const stepOf = (d) => d.document.querySelector('.ua-step').getAttribute('aria-label');

async function toThePhone(opts = {}) {
  const d = load({ presets: true, key: true, ...opts });
  const phone = withPhone(d);
  d.U.maybeStart();
  pick(d, 'phone');
  assert.equal(stepOf(d), 'Step 1 of 3');
  await go(d);
  await go(d);
  assert.equal(stepOf(d), 'Step 3 of 3');
  assert.equal(d.document.querySelector('.uak'), null, 'no key to press on a phone');
  assert.equal(d.document.querySelector('.ua-overlay').dataset.step, 'phone', 'the picture beside it can follow');
  return { d, phone };
}

test('on my phone: what for, then the code; what the phone answers decides what stays on this PC', async () => {
  for (const [how, guide] of [['keep', ['guide']], ['later', ['guide']], ['hide', []]]) {
    const { d, phone } = await toThePhone();
    assert.deepEqual(d.log, [], 'nothing moves before the phone has answered');
    assert.equal(phone.ctx.keep, true, 'the first run asks whether Xenon stays here too');
    phone.answer(how);
    await settle(60);
    assert.equal(d.log[0], 'phone:' + how);
    assert.equal(d.log.at(-1), 'usage:both');
    assert.deepEqual(d.rails, guide, how + ': the guide runs only where a dashboard is left to look at');
    assert.equal(d.U.isOpen(), false);
    assert.equal(phone.runs, 1);
  }
});

test('the phone opens on the layout chosen: the page takes it as the phone comes in, once', async () => {
  const d = load({ presets: true, key: true });
  const phone = withPhone(d);
  d.U.maybeStart();
  pick(d, 'phone');
  await go(d);
  presetRows(d).find((r) => r.dataset.preset === 'gaming').click();
  await go(d);
  assert.deepEqual(d.layouts, []);
  phone.ctx.onPaired();
  assert.equal(d.layouts.length, 1, 'before the question is over: the phone is already looking');
  phone.answer('keep');
  await settle(60);
  assert.equal(d.layouts.length, 1, 'not written again at the end');
  assert.ok(d.marks.includes('start.preset.gaming'));
});

test('Back from the code waits for the door to shut, then shows the layouts', async () => {
  let shut = null;
  const d = load({ presets: true, key: true });
  const phone = withPhone(d, { slow: () => new Promise((resolve) => { shut = resolve; }) });
  d.U.maybeStart();
  pick(d, 'phone');
  await go(d);
  await go(d);
  // The step puts Back beside its own buttons; here there are none.
  phone.ctx.back.click();
  await settle(60);
  assert.equal(phone.cancelled, 1);
  assert.equal(stepOf(d), 'Step 3 of 3', 'still there while the door shuts');
  shut();
  await settle(60);
  assert.equal(title(d), 'What do you use it for?');
  assert.deepEqual(d.log, []);
});

// Found 27 Dec 2026 by tools/first-run-journey: shutting the phone's door reconnects the page, the
// settings come round again, and the first question came back over Bit's birth, already answered.
test('the settings coming round while an answer is being kept do not ask the question again', async () => {
  const { d, phone } = await toThePhone();
  let kept = null;
  const real = d.ctx.updateUsageMode;
  d.ctx.updateUsageMode = async (v) => { await new Promise((resolve) => { kept = resolve; }); return real(v); };
  phone.answer('later');
  await settle(60);
  assert.equal(d.U.isOpen(), false, 'the question has gone');
  assert.equal(d.ctx.hubSettings.usageMode, '', 'and its answer is not stored yet');
  assert.equal(d.U.maybeStart(), true, 'asked and answered: nobody else asks either');
  assert.equal(d.U.isOpen(), false, 'and it does not come back');
  kept();
  await settle(60);
  assert.equal(d.log.at(-1), 'usage:both');
});

// Only the phone's own file is late (an antivirus reads every new file on a first start): its step
// was skipped, and the person who chose the phone found Settings open instead of the code.
test('the phone step is waited for by itself, and skipped only when its file never comes', async () => {
  for (const comes of [true, false]) {
    const { document } = makeDom();
    document.head = document.createElement('head');
    const overlay = document.createElement('div');
    for (const cls of ['ua-left', 'ua-right']) overlay.append(Object.assign(document.createElement('div'), { className: cls }));
    overlay.querySelector('.ua-left').append(...['ua-hint', 'ua-place'].map((cls) => Object.assign(document.createElement('div'), { className: cls })));
    document.body.append(overlay);
    const ran = [];
    const ctx = { document, console, setTimeout, SERVER: '', fetch: async () => ({ ok: true, json: async () => ({}) }),
      UsageAskPreset: { run: async () => { ran.push('preset'); return { id: 'x' }; }, cancel() {} }, UsageAskPlan: {}, Xenon: { starterPresets: {} } };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src('js/usage-ask/steps.js'), ctx);
    ctx.UsageAskSteps.prepare();
    const el = (tag) => document.createElement(tag);
    const done = ctx.UsageAskSteps.walk(overlay, { usage: 'phone' }, {}, { tr: (_k, w) => w, el, phoneDue: true, keyDue: false, backButton: () => el('button'), mark() {} });
    await settle();
    assert.deepEqual(ran, [], 'nothing starts before the phone step is here');
    if (comes) ctx.UsageAskPhone = { run: async () => { ran.push('phone'); return 'keep'; }, cancel() {} };
    const file = document.head.querySelectorAll('script').at(-1);
    assert.match(file.src, /phone-step\.js$/);
    file[comes ? 'onload' : 'onerror']();
    await done;
    assert.deepEqual(ran, comes ? ['preset', 'phone'] : ['preset']);
  }
});
