// "How do you want to use Xenon?" where no widgets can be drawn (js/paired/surface-picker.js): in a
// browser, and in a shell too old to draw them. It looks the same as the app's question
// (usage-ask.test.mjs) because it is made of the same pieces; only its two answers are its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync as readRaw } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const src = (p) => readRaw(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCRIPTS = ['first-run/usage-mode', 'alerts/screen-name', 'layers/layer-drag', 'menu/xenon-menu-map', 'first-run/usage-ask-plan',
  'first-run/usage-ask-picture', 'usage-ask/usage-ask', 'paired/surface-picker'].map((name) => src('js/' + name + '.js'));
const PICKER = src('js/paired/surface-picker.js');
const plain = (v) => JSON.parse(JSON.stringify(v));

const screen = (id, more = {}) => ({ id, name: 'LG ' + id, label: 'Display ' + id, width: 2560, height: 1440, x: 0, y: 0, primary: false, edge: false, ...more });
const MAIN = screen('A', { primary: true });
const SIDE = screen('B', { x: 2560 });

// `shell`: the screens of a shell that draws no widgets (a list that may change); none is a browser.
function load({ shell = null, asked = false } = {}) {
  const { document } = makeDom();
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
  const ctx = {
    document, console, t: (k) => k, setTimeout: () => 0,
    screen: { width: 1920, height: 1080 },
    getSurfaceChoice: () => ({ kind: 'auto', asked, monitor: '', label: '' }),
    setSurfaceChoice: (patch) => surfaces.push(patch),
    ambientFreeze: (who, on) => log.push(`freeze:${who}:${on}`),
    RemoteAccessGuide: { open: () => log.push('guide') },
    openSettings: (where) => log.push('settings:' + where),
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
  const press = (key) => keys.slice().forEach((fn) => fn({ key, target: document.activeElement, preventDefault() {} }));
  return { ctx, document, log, surfaces, press, SP: ctx.SurfacePicker };
}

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

test('Continue keeps the dashboard in this window, and the question is asked once', () => {
  const d = load();
  d.SP.maybeStart();
  $(d, '.ua-go').click();
  assert.deepEqual(plain(d.surfaces), [{ kind: 'auto', monitor: '', label: '', asked: true }]);
  assert.equal(d.SP.isOpen(), false);
  assert.equal($(d, '.sp-overlay'), null);
  assert.equal(load({ asked: true }).SP.maybeStart(), false, 'answered here or in the app');
});

test('the phone joins the picture, and Continue opens the guide to pair it', () => {
  const d = load();
  d.SP.maybeStart();
  pick(d, 'phone');
  assert.equal(onRow(d).dataset.mode, 'phone');
  assert.ok($(d, '.ua-phone-shape').classList.contains('is-on'));
  assert.equal(screens(d)[0].dataset.show, 'window', 'this PC keeps its window');
  assert.equal(bodyOf(d, 'phone'), 'The dashboard on your phone or tablet, over your Wi-Fi. Then you choose whether to keep Xenon on this PC too.',
    'the last step of the guide offers the phone alone');
  $(d, '.ua-go').click();
  assert.deepEqual(plain(d.surfaces), [{ kind: 'both', monitor: '', label: '', asked: true }]);
  assert.ok(d.log.includes('guide') && d.log.includes('settings:phone'));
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

test('arrows move the choice like a radio group, Enter answers, a double tap answers too', () => {
  const d = load();
  d.SP.maybeStart();
  d.press('ArrowDown');
  assert.equal(onRow(d).dataset.mode, 'phone');
  d.press('ArrowUp');
  assert.equal(onRow(d).dataset.mode, 'pc');
  assert.ok($(d, '.ua-overlay').classList.contains('is-keyed'), 'the focus ring shows from the first key');
  d.press('Enter');
  assert.equal(d.surfaces.length, 1);
  const e = load();
  e.SP.maybeStart();
  rows(e)[1].click();   // a double tap is two taps first
  rows(e)[1]._handlers.dblclick.forEach((fn) => fn({}));
  assert.equal(plain(e.surfaces)[0].kind, 'both');
});

test('a shell that draws no widgets shows its screens: a tap puts the dashboard there', () => {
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
  assert.ok(d.log.includes('screen:B:true'));
  assert.deepEqual(plain(d.surfaces), [{ kind: 'screen', monitor: 'B', label: 'Display B', asked: true }]);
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
