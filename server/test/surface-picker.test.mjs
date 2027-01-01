// "How do you want to use Xenon?" where no widgets can be drawn (js/paired/surface-picker.js): in a
// browser, and in a shell too old to draw them. It looks the same as the app's question
// (usage-ask.test.mjs) because it is made of the same pieces; only its two answers are its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync as readRaw } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const src = (p) => readRaw(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCRIPTS = ['first-run/usage-mode', 'alerts/screen-name', 'layers/layer-drag', 'menu/xenon-menu-map', 'first-run/usage-ask-plan',
  'first-run/usage-ask-picture', 'usage-ask/bring-steps', 'usage-ask/usage-ask', 'paired/surface-picker'].map((name) => src('js/' + name + '.js'));
// The step after the question (js/usage-ask/steps.js), fetched when it opens.
const STEPS = ['js/usage-ask/steps.js', '../packages/core/src/starter-presets.js', 'js/usage-ask/preset-step.js'].map(src);
const PICKER = src('js/paired/surface-picker.js');
const plain = (v) => JSON.parse(JSON.stringify(v));

const screen = (id, more = {}) => ({ id, name: 'LG ' + id, label: 'Display ' + id, width: 2560, height: 1440, x: 0, y: 0, primary: false, edge: false, ...more });
const MAIN = screen('A', { primary: true });
const SIDE = screen('B', { x: 2560 });

// `shell`: the screens of a shell that draws no widgets (a list that may change); none is a browser.
// `steps`: the step after it came too, on a PC whose apps say `found`; without it nothing follows.
function load({ shell = null, asked = false, steps = false, found = [] } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  const append = document.head.append.bind(document.head);
  document.head.append = (...nodes) => {
    append(...nodes);
    for (const node of nodes) if (node.src === 'js/usage-ask/steps.js') queueMicrotask(() => node.onerror?.());
  };
  const tile = () => ({ page: 'page-1', visible: false });
  const layout = { pages: [{ id: 'page-1' }], widgets: { tasks: tile(), calendar: tile(), media: tile(), system: tile(), chat: tile() } };
  const make = document.createElement;
  document.createElement = (tag) => {
    const el = make(tag);
    el.focus = () => { document.activeElement = el; };
    return el;
  };
  const keys = [];
  document.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  document.removeEventListener = (_type, fn) => { if (keys.includes(fn)) keys.splice(keys.indexOf(fn), 1); };
  const log = [];
  const surfaces = [];
  const marks = [];
  const told = [];
  const ctx = {
    XenonUsageMarks: { mark: (id) => marks.push(id) },
    document, console, t: (k) => k, setTimeout: () => 0,
    screen: { width: 1920, height: 1080 },
    getSurfaceChoice: () => ({ kind: 'auto', asked, monitor: '', label: '' }),
    setSurfaceChoice: (patch) => surfaces.push(patch),
    ambientFreeze: (who, on) => log.push(`freeze:${who}:${on}`),
    openSettings: (where) => log.push('settings:' + where),
    SERVER: 'http://pc.test',
    fetch: async (url) => ({ ok: true, json: async () => (url.endsWith('/facts') ? { found } : { capabilities: {} }) }),
    getDashboardLayout: () => layout,
    saveDashboardLayout: () => log.push('layout'),
    applyDashboardLayout: () => log.push('drawn'),
    XenonMelt: async (change) => { change(); },
    CustomEvent: class { constructor(type) { this.type = type; } },
    dispatchEvent: (e) => told.push(e.type),
    BitApp: { TILE_HOLD: [], sweep() {}, mount: () => ({ play() {} }) },
  };
  Object.assign(ctx, { window: ctx, self: ctx, top: ctx });
  if (shell) {
    ctx.XenonNative = {
      isNative: true,
      displayState: () => ({ supported: true, displays: shell, fullscreen: true }),
      chooseScreen: (id, full) => log.push(`screen:${id}:${full}`),
      setDisplayListener: (fn) => { ctx.screensChanged = fn; },
    };
  }
  vm.createContext(ctx);
  SCRIPTS.forEach((code) => vm.runInContext(code, ctx));
  if (steps) STEPS.forEach((code) => vm.runInContext(code, ctx));
  const press = (key) => keys.slice().forEach((fn) => fn({ key, target: document.activeElement, preventDefault() {} }));
  return { ctx, document, log, surfaces, marks, told, press, layout, SP: ctx.SurfacePicker };
}

// Past every wait between Continue and what it does.
const settle = async () => { for (let i = 0; i < 40; i += 1) await null; };
const $ = (d, sel) => d.document.querySelector(sel);
const rows = (d) => d.document.querySelectorAll('.ua-card');
const onRow = (d) => $(d, '.ua-card.is-on');
const bodyOf = (d, mode) => rows(d).find((c) => c.dataset.mode === mode).querySelector('.ua-body').textContent;
const pick = (d, mode) => rows(d).find((c) => c.dataset.mode === mode).click();
const screens = (d) => d.document.querySelectorAll('.ua-screen');

test('in a browser it is the app\'s question: the same title, rows, picture and key, with two answers', () => {
  const d = load();
  assert.equal(d.SP.maybeStart(), true);
  assert.match($(d, '.sp-overlay').className, /\bua-overlay\b/, 'the app\'s overlay');
  for (const part of ['.ua-box', '.ua-left', '.ua-right', '.ua-head', '.sp-bit', '.ua-sub', '.ua-cards', '.ua-go', '.ua-hint']) assert.ok($(d, part), part);
  assert.equal($(d, '.ua-head h2').textContent, 'How do you want to use Xenon?');
  assert.deepEqual(rows(d).map((c) => c.dataset.mode), ['pc', 'phone']);
  assert.equal(onRow(d).dataset.mode, 'pc', 'the first row is already chosen');
  assert.ok(onRow(d).querySelector('.ua-rec') && onRow(d).querySelector('.ua-ring'), 'recommended, with the ring');
  assert.equal(bodyOf(d, 'pc'), 'The dashboard here, in this browser window.');
  assert.equal(screens(d).length, 1, 'the screen the page is on');
  assert.equal(screens(d)[0].dataset.show, 'window');
  assert.equal(screens(d)[0].disabled, true, 'nothing to tap');
  assert.equal($(d, '.ua-hint').classList.contains('is-on'), false);
  assert.equal($(d, '.sp-later'), null, 'no "later", as in the app');
  assert.deepEqual(d.log, ['freeze:surface-picker:true']);
});

test('Continue keeps the dashboard in this window, and the question is asked once', async () => {
  const d = load();
  d.SP.maybeStart();
  $(d, '.ua-go').click();
  await settle();
  assert.deepEqual(plain(d.surfaces), [{ kind: 'auto', monitor: '', label: '', shape: '', asked: true }]);
  assert.equal(d.SP.isOpen(), false);
  assert.equal($(d, '.sp-overlay'), null);
  assert.deepEqual(d.told, ['xenon-first-run-done'], 'Bit is born right there, before anything else can open');
  assert.equal(load({ asked: true }).SP.maybeStart(), false, 'answered here or in the app');
});

test('the phone joins the picture; where its step cannot come, Continue opens its page in Settings', async () => {
  const d = load();
  d.SP.maybeStart();
  pick(d, 'phone');
  assert.equal(onRow(d).dataset.mode, 'phone');
  assert.ok($(d, '.ua-phone-shape').classList.contains('is-on'));
  assert.equal(screens(d)[0].dataset.show, 'window', 'this PC keeps its window');
  assert.equal(bodyOf(d, 'phone'), 'The dashboard on your phone or tablet, over your Wi-Fi. Then you choose whether to keep Xenon on this PC too.',
    'the last step offers the phone alone');
  $(d, '.ua-go').click();
  await settle();
  assert.deepEqual(plain(d.surfaces), [{ kind: 'both', monitor: '', label: '', asked: true }]);
  assert.ok(d.log.includes('settings:phone'));
});

// The step itself is js/usage-ask/phone-step.js, tested in phone-step.test.mjs.
test('the phone: what for, then the code, and its answer decides what this PC keeps', async () => {
  for (const [how, kind] of [['keep', 'both'], ['later', 'both'], ['hide', 'phone']]) {
    const d = load({ steps: true, shell: [MAIN] });
    const hidden = [];
    let answer = null;
    let given = null;
    d.ctx.XenonNative.choosePhoneScreen = (paired) => hidden.push(paired);
    d.ctx.UsageAskPhone = { isOn: () => false, cancel() {}, run: (_host, ctx) => { given = ctx; return new Promise((resolve) => { answer = resolve; }); } };
    d.SP.maybeStart();
    pick(d, 'phone');
    assert.equal($(d, '.ua-step').getAttribute('aria-label'), 'Step 1 of 3');
    $(d, '.ua-go').click();
    await settle();
    $(d, '.ua-go').click();
    await settle();
    assert.equal($(d, '.ua-step').getAttribute('aria-label'), 'Step 3 of 3');
    assert.deepEqual(d.surfaces, [], 'nothing is stored before the last answer');
    given.onPaired();
    assert.equal(d.log.includes('settings:phone'), false);
    answer(how);
    await settle();
    assert.equal(plain(d.surfaces)[0].kind, kind, how);
    assert.deepEqual(hidden, how === 'hide' ? [true] : [], how);
    assert.equal(d.log.includes('settings:phone'), false, 'nothing left to do in Settings');
    assert.equal(d.SP.isOpen(), false);
  }
});

test('an answer given in the app closes the question in the browser, so the two are never on screen together', () => {
  let asked = false;
  const d = load();
  d.ctx.getSurfaceChoice = () => ({ kind: 'auto', asked, monitor: '', label: '' });
  d.SP.maybeStart();
  d.SP.reconcileShell();
  assert.equal(d.SP.isOpen(), true, 'still to answer');
  asked = true;   // the app's answer arrives with the settings
  d.SP.reconcileShell();
  assert.equal(d.SP.isOpen(), false);
  assert.equal($(d, '.sp-overlay'), null);
  assert.deepEqual(d.surfaces, [], 'nothing answered twice');
});

test('arrows move the choice like a radio group, Enter answers, a double tap answers too', async () => {
  const d = load();
  d.SP.maybeStart();
  d.press('ArrowDown');
  assert.equal(onRow(d).dataset.mode, 'phone');
  d.press('ArrowUp');
  assert.equal(onRow(d).dataset.mode, 'pc');
  assert.ok($(d, '.ua-overlay').classList.contains('is-keyed'), 'the focus ring shows from the first key');
  d.press('Enter');
  await settle();
  assert.equal(d.surfaces.length, 1);
  const e = load();
  e.SP.maybeStart();
  rows(e)[1].click();   // a double tap is two taps first
  rows(e)[1]._handlers.dblclick.forEach((fn) => fn({}));
  await settle();
  assert.equal(plain(e.surfaces)[0].kind, 'both');
});

test('a shell that draws no widgets shows its screens: a tap puts the dashboard there', async () => {
  const d = load({ shell: [MAIN, SIDE] });
  d.SP.maybeStart();
  const [a, b] = screens(d);
  assert.deepEqual([a.dataset.show, b.dataset.show], ['dash', 'plain'], 'on the main screen until another is tapped');
  assert.ok($(d, '.ua-hint').classList.contains('is-on'));
  assert.equal(bodyOf(d, 'pc'), 'The whole dashboard on LG A.');
  b.click();
  assert.deepEqual([a.dataset.show, b.dataset.show], ['plain', 'dash']);
  assert.equal(bodyOf(d, 'pc'), 'The whole dashboard on LG B.');
  pick(d, 'phone');
  assert.equal(screens(d)[1].disabled, true, 'with the phone there is no screen to choose');
  pick(d, 'pc');
  $(d, '.ua-go').click();
  await settle();
  assert.ok(d.log.includes('screen:B:true'));
  assert.deepEqual(plain(d.surfaces), [{ kind: 'screen', monitor: 'B', label: 'Display B', shape: '2560x1440', asked: true }]);
});

// In a browser the first run went from Continue straight to the default page: what Xenon is used
// for was asked in the app only (27 Dec 2026).
const titleOf = (d) => $(d, '.ua-head h2').textContent;
const uses = (d) => rows(d).map((c) => c.dataset.preset);

test('after Continue a browser asks what Xenon is used for too, and the dashboard takes the answer', async () => {
  const d = load({ steps: true, found: ['gaming'] });
  d.SP.maybeStart();
  assert.equal($(d, '.ua-step').getAttribute('aria-label'), 'Step 1 of 2');
  $(d, '.ua-go').click();
  await settle();
  assert.equal(titleOf(d), 'What do you use it for?');
  assert.equal($(d, '.ua-step').getAttribute('aria-label'), 'Step 2 of 2');
  assert.deepEqual(d.surfaces, [], 'nothing is stored before the last answer');
  assert.ok(uses(d).includes('gaming') && uses(d).includes('work') && $(d, '.uap-more'));
  rows(d).find((c) => c.dataset.preset === 'work').click();
  $(d, '.ua-go').click();
  await settle();
  assert.equal(d.SP.isOpen(), false);
  assert.equal(d.surfaces.length, 1);
  assert.deepEqual(d.log.filter((x) => x === 'layout' || x === 'drawn'), ['layout', 'drawn']);
  const shown = Object.keys(d.layout.widgets).filter((id) => d.layout.widgets[id].visible);
  assert.ok(shown.length > 0 && shown.includes('tasks'), shown.join());
  // Where a first run stops is counted step by step, in a browser as in the app (usage-marks/marks.js).
  assert.deepEqual(d.marks.slice().sort(), ['start.ask', 'start.how', 'start.mode.dashboard', 'start.preset.work', 'start.what']);
});

test('a step is counted when it is answered: leaving at the second one counts the first only', async () => {
  const d = load({ steps: true });
  d.SP.maybeStart();
  assert.deepEqual(d.marks, ['start.ask'], 'the question is on screen');
  $(d, '.ua-go').click();
  await settle();
  assert.deepEqual(d.marks, ['start.ask', 'start.how']);
  $(d, '.ua-back').click();
  await settle();
  assert.ok(!d.marks.includes('start.what'), 'going back is no answer');
});

test('Back from it returns to the question as it was left, and it can be answered again', async () => {
  const d = load({ steps: true });
  d.ctx.UsageAskPhone = { isOn: () => false, cancel() {} };   // its file is here too: with the phone picked it is waited for
  d.SP.maybeStart();
  pick(d, 'phone');
  $(d, '.ua-go').click();
  await settle();
  $(d, '.ua-back').click();
  await settle();
  assert.equal(titleOf(d), 'How do you want to use Xenon?');
  assert.equal(onRow(d).dataset.mode, 'phone');
  assert.deepEqual(d.surfaces, []);
  $(d, '.ua-go').click();
  await settle();
  assert.equal(titleOf(d), 'What do you use it for?');
});

test('an answer given elsewhere during the second step closes it, and nothing is written twice', async () => {
  let asked = false;
  const d = load({ steps: true });
  d.ctx.getSurfaceChoice = () => ({ kind: 'auto', asked, monitor: '', label: '' });
  d.SP.maybeStart();
  $(d, '.ua-go').click();
  await settle();
  asked = true;
  d.SP.reconcileShell();
  await settle();
  assert.equal(d.SP.isOpen(), false);
  assert.deepEqual(d.surfaces, []);
  assert.equal(d.log.includes('layout'), false);
});

test('the screens a shell sends a moment late redraw the picture', () => {
  const list = [];
  const d = load({ shell: list });
  d.SP.maybeStart();
  assert.equal(screens(d).length, 1, 'until then, the screen the page is on');
  assert.equal(bodyOf(d, 'pc'), 'The dashboard in a window, like an app.');
  list.push(MAIN, SIDE);
  d.ctx.screensChanged();
  assert.equal(screens(d).length, 2);
  assert.equal(screens(d)[0].dataset.show, 'dash');
});

test('one look for both questions: the rows, the picture and Bit come from the app\'s pieces', () => {
  for (const piece of ['choiceRow(', 'paintRows(', 'meetBit', 'UsageAskPicture.create(', 'subLine']) assert.ok(PICKER.includes(piece), piece);
  const app = src('js/usage-ask/usage-ask.js');
  assert.ok(app.includes('choiceRow(mode, tr(TITLE[mode], mode)') && app.includes('paintRows(overlay, picked, bodyOf)'), 'the app\'s rows are the same');
  assert.doesNotMatch(PICKER, /innerHTML|sp-card|sp-later|settings-btn/);
  assert.doesNotMatch(src('components/SurfacePicker/SurfacePicker.css'), /\.sp-(box|card|later|go)\b/, 'the old cards are gone');
});

// The app relays the screen choice stored in the settings to its shell (reconcileShell). On
// Windows the stored id is `\\.\DISPLAYn`, renumbered when the screens come up in another
// order, and the old number relayed put the dashboard on the main screen (GitHub #186).
const D = (n) => '\\\\.\\DISPLAY' + n;
const shown = (n, w, h, more = {}) => screen(D(n), { label: `Display ${n} — ${w}×${h}`, width: w, height: h, ...more });
const EDGE_NOW = shown(3, 2560, 720, { edge: true });
const MAIN_NOW = shown(2, 3840, 2160, { primary: true });

function shellWith({ state, choice }) {
  const d = load({ shell: [] });
  const relayed = [];
  let current = { kind: 'screen', asked: true, ...choice };
  d.ctx.getSurfaceChoice = () => current;
  d.ctx.setSurfaceChoice = (patch) => { current = { ...current, ...patch }; d.surfaces.push(patch); };
  d.ctx.XenonNative.displayState = () => ({ supported: true, known: true, mode: 'screen', fullscreen: false, displays: [MAIN_NOW, EDGE_NOW], ...state });
  d.ctx.XenonNative.chooseScreen = (id, full, shape) => { relayed.push([id, full, shape]); return true; };
  return { ...d, relayed, choice: () => current };
}

test('an old number for the same screen is taken from the shell, never relayed', () => {
  // Chosen as "Display 2" (the Edge then); the Edge came up third and the shell found it by its size.
  const d = shellWith({ state: { monitor: D(3) }, choice: { monitor: D(2), label: 'Display 2 — 2560×720' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, [], 'the main screen, now "Display 2", is never asked for');
  assert.deepEqual(plain(d.surfaces), [{ monitor: D(3), label: 'Display 3 — 2560×720', shape: '2560x720' }]);
  d.SP.reconcileShell();
  assert.equal(d.surfaces.length, 1, 'once: the two copies agree now');
});

test('a choice from the Xenon menu, Bit, a Deck key or a phone carries its size beside the name', () => {
  // usageMode (server/capabilities/usage-mode.js) stores the monitor's name as the label.
  const d = shellWith({ state: { monitor: D(3) }, choice: { monitor: D(2), label: 'XENEON EDGE', shape: '2560x720' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, []);
  assert.deepEqual(plain(d.surfaces), [{ monitor: D(3), label: 'Display 3 — 2560×720', shape: '2560x720' }]);
  const e = shellWith({ state: { monitor: D(3) }, choice: { monitor: D(2), label: 'DELL U2720Q', shape: '3840x2160' } });
  e.SP.reconcileShell();
  assert.deepEqual(e.relayed, [[D(2), false, '3840x2160']], 'another screen chosen there is relayed with its size');
});

test('the Edge turned upright is still the Edge the choice was made on', () => {
  const upright = shown(3, 720, 2560, { edge: true });
  const d = shellWith({ state: { monitor: D(3), displays: [MAIN_NOW, upright] }, choice: { monitor: D(2), label: 'Display 2 — 2560×720' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, []);
  assert.equal(d.choice().monitor, D(3));
});

test('a different screen chosen elsewhere is relayed, with its size', () => {
  // A paired phone picked the main screen while the shell shows the Edge.
  const d = shellWith({ state: { monitor: D(3) }, choice: { monitor: D(2), label: 'Display 2 — 3840×2160' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, [[D(2), false, '3840x2160']]);
  assert.deepEqual(d.surfaces, []);
});

test('of two screens of one size, the one chosen is relayed, not swapped for the other', () => {
  const left = shown(1, 2560, 1440);
  const right = shown(2, 2560, 1440);
  const d = shellWith({ state: { monitor: D(1), displays: [left, right] }, choice: { monitor: D(2), label: 'Display 2 — 2560×1440' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, [[D(2), false, '2560x1440']]);
  assert.deepEqual(d.surfaces, []);
});

test('a choice stored without a size is relayed as before', () => {
  const d = shellWith({ state: { monitor: D(3) }, choice: { monitor: D(2), label: '' } });
  d.SP.reconcileShell();
  assert.deepEqual(d.relayed, [[D(2), false, '']]);
});

test('automatic, both and phone are relayed as before, so a choice made in the tray is not undone at launch', () => {
  const d = shellWith({ state: { known: false, mode: 'auto', monitor: '' }, choice: { kind: 'auto', monitor: '', label: '' } });
  let asked = 0;
  d.ctx.XenonNative.chooseAutoScreen = () => { asked += 1; return true; };
  d.SP.reconcileShell();   // read against the defaults, as it always was: nothing to send
  const real = d.ctx.XenonNative.displayState;
  d.ctx.XenonNative.displayState = () => ({ ...real(), known: true, mode: 'screen', monitor: D(3) });
  d.ctx.screensChanged();   // the shell's first push: the tray had put it on a screen
  assert.equal(asked, 0);
});

test('nothing is relayed before the shell says where the window is, then the push settles it', () => {
  let known = false;
  const d = shellWith({ state: {}, choice: { monitor: D(2), label: 'Display 2 — 2560×720' } });
  const real = d.ctx.XenonNative.displayState;
  d.ctx.XenonNative.displayState = () => (known ? { ...real(), monitor: D(3) } : { ...real(), known: false, mode: 'auto', monitor: '' });
  d.SP.reconcileShell();
  assert.deepEqual([d.relayed, d.surfaces], [[], []], 'defaults read as a change to relay');
  known = true;
  d.ctx.screensChanged();   // the shell's first push
  assert.deepEqual(d.relayed, []);
  assert.equal(d.choice().monitor, D(3));
});

test('the bridge hands the size to the shell, and an older shell reads only what it knows', () => {
  const bridge = src('js/native-bridge.js');
  assert.match(bridge, /\+ \(shape \? '&shape=' \+ encodeURIComponent\(shape\) : ''\)/);
  assert.match(bridge, /known: !!caps\.display,/, 'known once the shell pushed its state');
});

test('the choice read back from the settings keeps its size, and a later change keeps it too', () => {
  // Through the real getter (js/settings/surface.js): the tests above hand reconcileShell a choice.
  const { normalizeSurfaceChoice } = createRequire(import.meta.url)('../settings/normalize-surface.js');
  const ctx = {
    hubSettings: { surfaceChoice: { kind: 'screen', asked: true, monitor: D(2), label: 'XENEON EDGE', shape: '2560x720' } },
    surfaceChoiceFrom: (s) => s.surfaceChoice,
    normalizeSettings: (s) => ({ ...s, surfaceChoice: normalizeSurfaceChoice(s.surfaceChoice) }),
    saveHubSettings() {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('js/settings/surface.js'), ctx);
  assert.equal(ctx.getSurfaceChoice().shape, '2560x720');
  ctx.setSurfaceChoice({ monitor: D(3), label: 'Display 3 — 2560×720' });
  assert.deepEqual(plain(ctx.getSurfaceChoice()), { kind: 'screen', asked: true, monitor: D(3), label: 'Display 3 — 2560×720', shape: '2560x720' });
});
