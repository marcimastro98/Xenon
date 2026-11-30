// A new Bit's birth (js/bit-companion/birth.js, birth-fx.js): a stage of its own over the whole screen,
// never in its room. Its little computer waits there switched off and pressing it is the one way on (no
// "later" unless it cannot boot; a quiet way out for no Bit and no AI at all, bit-ai-switch.js). It boots on a canvas (the lines it types first), comes apart into
// the Bit, which says one of twelve lines on what it is there for, then talks (birth-talk.js): its name,
// the bar it stands in (bar-pick.js) and, in the app, the other screens. Then it flies to the clock.
// While the stage is up it is the only Bit on the screen. Every seed and name here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const BIT_ENGINE = require('./fixtures/bit-engine.json');
const Tables = require('../app-strings/tables.js');
const src = (p) => readFileSync(join(SERVER, p), 'utf8');
const FILES = [...BIT_ENGINE, 'js/dialog-focus.js', 'js/ai/bit-app.js', 'js/bit-companion/room-panels.js', 'js/bit-companion/room-desk.js', 'js/bit-companion/bar-pick.js', 'js/bit-companion/birth-fx.js', 'js/bit-companion/birth-talk.js', 'js/bit-companion/birth.js'];
const SEED = '0123456789abcdef';
const PREFS = { place: 'topbar', reactions: 'normal', sounds: false, classic: false };
const egg = (prefs = {}) => ({ ok: true, hatched: false, stage: 'egg', founder: false, prefs: { ...PREFS, ...prefs }, everywhere: true, reactionsPerHour: 6 });
const born = (prefs = {}) => ({
  ...egg(prefs), hatched: true, stage: 'baby', seed: SEED, number: 1284, local: false, born: '2026-11-24T20:00:00.000Z', name: '', worn: [], owned: [], days: 0, traits: [], items: [],
  // On the site by default (server/bit/publish.js showNew): its talk says so after its name.
  shown: true, page: 'https://xenon-app.com/bit.html#1284',
});

/** A page with the stage's files; `canvas` gives it a canvas that records what is drawn. */
function rig({ answers = {}, canvas = true, reduced = false, shell = null } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  const make = document.createElement.bind(document);
  const drawn = [];
  const pen = { setTransform() {}, clearRect: () => drawn.push('clear'), fillRect: (...r) => drawn.push(r) };
  document.createElement = (tag) => {
    const n = make(tag);
    if (tag === 'canvas' && canvas) n.getContext = () => pen;
    return n;
  };
  const posts = [];
  const timers = new Map();
  let timerId = 0;
  let clock = 0;
  const frames = [];
  const winHandlers = {};
  const events = [];
  const bars = []; // the top bar a picture switched to (bar-pick.js)
  const ctx = {
    console, Math, Promise, queueMicrotask, Object, Array, String, Number, Set, Map, JSON, RegExp, Date, AbortController,
    document,
    innerWidth: 1280,
    innerHeight: 720,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: (q) => ({ matches: reduced && /reduce/.test(q), addEventListener() {} }),
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => { timers.delete(id); },
    // Frames come when a test lets them (settle), each far ahead: a drawing ends on its first frame.
    performance: { now: () => clock },
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame() {},
    addEventListener: (type, fn, opts) => {
      (winHandlers[type] ||= []).push(fn);
      opts?.signal?.addEventListener?.('abort', () => { winHandlers[type] = winHandlers[type].filter((f) => f !== fn); });
    },
    removeEventListener: (type, fn) => { winHandlers[type] = (winHandlers[type] || []).filter((f) => f !== fn); },
    dispatchEvent: (e) => { if (e.type === 'xenon-bit-birth') events.push(ctx.BitBirth.showing()); (winHandlers[e.type] || []).forEach((fn) => fn(e)); return true; },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    t: (key) => (key === 'xmenu_screen_main_named' ? '{name}, main' : key),
    lang: 'en',
    SERVER: '',
    hubSettings: {},
    updateTopbarStyle: (style) => { bars.push(style); ctx.hubSettings.topbarStyle = style; },
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    fetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : undefined;
      if (init?.method === 'POST') posts.push({ url, body });
      const answer = answers[url];
      const out = typeof answer === 'function' ? answer(body) : answer || { ok: false, error: 'offline' };
      return { json: async () => out };
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.navigator = { userAgent: 'Windows NT 10.0' };
  if (shell) Object.assign(ctx, { __XENON_NATIVE__: true, __XENON_NATIVE_CAPS__: { bitDesk: true }, XenonNative: { displayState: () => shell } });
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(src(f), ctx, { filename: f });
  // Runs the timers, the ones they set included (the lines type a character at a time), a bounded
  // number of rounds: a Bit's player keeps setting its own.
  const runTimers = () => {
    for (let i = 0; i < 200 && timers.size; i++) { const due = [...timers.values()]; timers.clear(); due.forEach((fn) => fn()); }
  };
  const key = (k) => (winHandlers.keydown || []).slice().forEach((fn) => fn({ key: k, preventDefault() {}, stopPropagation() {} }));
  const stage = () => document.querySelector('.bbirth');
  // Every promise of the page, then the frames it asked for, a bounded number of times.
  const settle = async () => {
    for (let i = 0; i < 40; i++) {
      await new Promise((res) => setImmediate(res));
      frames.splice(0).forEach((fn) => fn((clock += 1e6)));
    }
  };
  const tick = (ms) => { clock += ms; };
  return { ctx, document, posts, drawn, events, bars, runTimers, key, stage, settle, tick, tell: (bit) => ctx.BitApp.heard(bit), birth: ctx.BitBirth };
}

const hatches = (more = {}) => ({ '/api/bit/hatch': { ok: true, bit: born() }, ...more });
const said = (r) => r.stage().querySelector('.bbirth-say').textContent;
const buttonOf = (r, text) => r.stage().querySelectorAll('button').find((b) => b.textContent === text);
const submit = (form) => (form._handlers.submit || []).forEach((fn) => fn({ preventDefault() {} }));
// Its page on the site, after its name: kept there, which sends nothing.
async function pastSite(r) {
  if (!said(r).startsWith('mybit_talk_site_')) return;
  buttonOf(r, 'mybit_talk_site_keep').click();
  await r.settle();
}
const barOf = (r, value) => r.stage().querySelectorAll('.bitc-bars [data-value]').find((b) => b.dataset.value === value);

test('the stage opens only for a Bit not yet born, once, and says so to the other Bits', () => {
  const r = rig();
  assert.equal(r.birth.open(), false, 'no Bit known yet');
  r.tell(born());
  assert.equal(r.birth.open(), false, 'born already');
  r.tell(egg());
  assert.equal(r.birth.open(), true);
  assert.equal(r.birth.open(), true, 'already up');
  assert.equal(r.document.querySelectorAll('.bbirth').length, 1);
  assert.equal(r.birth.showing(), true);
  assert.deepEqual(r.events, [true], 'every other Bit of the page hears it');
  const s = r.stage();
  assert.equal(s.getAttribute('role'), 'dialog');
  assert.equal(s.querySelector('.bbirth-title').textContent, 'mybit_egg_label');
  assert.equal(s.querySelector('.bbirth-lead').textContent, 'mybit_birth_line');
  assert.equal(s.querySelector('.bbirth-hint').textContent, 'mybit_birth_press');
  const computer = s.querySelector('[data-hatch]');
  assert.equal(computer, s.querySelector('.bbirth-bit'), 'the computer itself is what is pressed');
  assert.equal(computer.getAttribute('aria-label'), 'mybit_hatch');
  assert.ok(r.document.activeElement === computer);
  assert.equal(s.querySelectorAll('button').length, 1, 'no other button: nothing says "later"');
  assert.equal(r.document.head.children.filter((n) => n.tag === 'link' && n.href === 'components/BitCompanion/BitBirth.css').length, 1, 'its styles come with it');
  assert.ok(r.document.body.classList.contains('first-run-asking'), 'no notice talks over it');
  r.key('Escape');
  assert.ok(r.stage(), 'Esc does not send it away: every Xenon has its Bit');
  assert.deepEqual(r.events, [true]);
  r.birth.close();
  assert.equal(r.document.body.classList.contains('first-run-asking'), false, 'the notices come back with it gone');
});

test('opened inside the melt of the first question, its ground is there at once: the dashboard never shows through', () => {
  const r = rig();
  const looks = () => r.document.head.children.filter((n) => n.tag === 'link' && n.href === 'components/BitCompanion/BitBirth.css').length;
  assert.equal(looks(), 1, 'its look comes with its file, before the stage opens');
  r.tell(egg());
  r.document.documentElement.classList.add('xenon-melting'); // view-melt.js, while the question melts away
  r.birth.open();
  assert.ok(r.stage().classList.contains('is-melted'));
  r.birth.close();
  r.document.documentElement.classList.remove('xenon-melting');
  r.birth.open();
  assert.equal(r.stage().classList.contains('is-melted'), false, 'on its own it fades in over the dashboard');
});

test('switched off, its computer has a dark screen and the amber standby light; on, the green one', () => {
  const { Xenon } = rig().ctx;
  const ex = Xenon.bit.clip('pcOff').frames.flatMap((f) => f.ex.map((e) => (Array.isArray(e) ? e[0] : e)));
  for (const part of ['pcCase', 'pcScreen', 'pcStandby']) assert.ok(ex.includes(part), part);
  for (const part of ['pcLed', 'pcPrompt', 'pcCursor', 'pcEyes']) assert.equal(ex.includes(part), false, part);
  assert.notEqual(Xenon.bit.parts.pcStandby.fill, Xenon.bit.parts.pcLed.fill);
});

test('it boots on the canvas: nothing else stands on the stage meanwhile, the lines come first and the Bit after them', async () => {
  const r = rig({ answers: hatches() });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  assert.equal(r.stage().querySelector('.bbirth-bit'), null, 'the canvas draws the computer: no player runs during the change');
  assert.ok(r.stage().querySelector('canvas.bbirth-fx'));
  assert.ok(r.stage().querySelector('.bbirth-log'), 'its lines, under it');
  assert.equal(r.stage().querySelector('.bbirth-title').hidden, true);
  r.runTimers();
  assert.deepEqual(r.stage().querySelectorAll('.bbirth-log li').map((li) => li.textContent), ['mybit_boot_1', 'mybit_boot_2', 'mybit_boot_3']);
  await r.settle();
  assert.deepEqual(r.posts.map((p) => p.url), ['/api/bit/hatch']);
  assert.ok(r.drawn.filter(Array.isArray).length > 100, 'the computer, its pieces and the Bit are drawn');
  assert.equal(r.drawn.at(-1), 'clear', 'and the canvas is clear once the Bit stands there');
  assert.equal(r.stage().querySelector('.bbirth-log'), null, 'the lines go before it comes apart');
  assert.equal(r.stage().querySelector('.bbirth-bit').getAttribute('aria-label'), 'mybit_poke', 'one Bit, where its computer was');
  assert.equal(r.stage().querySelector('.bbirth-say').textContent, r.birth.lineFor(born()));
  assert.equal(r.stage().querySelector('.bbirth-number').textContent, 'mybit_number');
  assert.equal(r.birth.showing(), true, 'still the only Bit on the screen');
});

// The one way out (30 Nov 2026): a person who wants no Bit and no AI at all switches them off here
// (bit-ai-switch.js) and the stage closes; once it boots the way out is gone.
test('a quiet way out before it boots switches Bit and the AI off; once it boots it is gone', async () => {
  const r = rig({ answers: hatches() });
  let declined = 0;
  r.ctx.BitAiSwitch = { decline: () => { declined++; } };
  r.tell(egg());
  r.birth.open();
  assert.equal(r.stage().querySelectorAll('button').length, 2, 'the computer and the way out, nothing else');
  buttonOf(r, 'bitai_skip').click();
  assert.equal(r.stage(), null, 'the stage closes');
  assert.equal(declined, 1);
  assert.equal(r.document.body.classList.contains('first-run-asking'), false);
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  assert.equal(buttonOf(r, 'bitai_skip'), undefined, 'booting: no way out under the lines');
  await r.settle();
  assert.equal(declined, 1);
});

test("the lines are typed whole before the boot ends, in every language", () => {
  const { lines, type, boot } = rig().birth.BEATS;
  for (const code of Tables.LANGS) {
    const table = Tables.parse(src(`js/i18n/${code}.js`), code);
    const ends = ['mybit_boot_1', 'mybit_boot_2', 'mybit_boot_3'].map((k, i) => lines[i] + [...table[k]].length * type);
    assert.ok(Math.max(...ends) < boot, `${code}: ${ends}`);
  }
});

test('the Bit says one of twelve lines on what it is there for: the same for the same Bit, each in every language', () => {
  const r = rig();
  assert.equal(r.birth.lineFor({ seed: SEED }), r.birth.lineFor({ seed: SEED }));
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(r.birth.lineFor({ seed: (i * 2654435761 >>> 0).toString(16).padStart(16, '0') }));
  assert.equal(seen.size, r.birth.LINES, 'every line comes up');
  assert.match(r.birth.lineFor({}), /^mybit_born_\d+$/, 'a Bit without a seed still says one');
  const english = Tables.parse(src('js/i18n/en.js'), 'en');
  for (const code of Tables.LANGS) {
    const table = Tables.parse(src(`js/i18n/${code}.js`), code);
    for (let n = 1; n <= r.birth.LINES; n++) {
      const text = table[`mybit_born_${n}`];
      assert.ok(typeof text === 'string' && text.length > 10, `${code} mybit_born_${n}`);
      if (code !== 'en') assert.notEqual(text, english[`mybit_born_${n}`], `${code} mybit_born_${n} is its own`);
      assert.doesNotMatch(text, /—/, 'no em-dash');
    }
    for (const k of ['mybit_birth_line', 'mybit_birth_press', 'close']) assert.ok(table[k], `${code} ${k}`);
    assert.equal(table.mybit_birth_later, undefined, `${code}: no "later" left`);
  }
});

test('reduced motion: no canvas, the lines at once, and the Bit straight away', async () => {
  const r = rig({ answers: hatches(), reduced: true });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  assert.equal(r.stage().querySelector('canvas'), null);
  assert.equal(r.stage().querySelector('[data-hatch]'), null, 'on: nothing left to press');
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.drawn, []);
  assert.ok(r.stage().querySelector('.bbirth-say'));
  r.runTimers();
  assert.ok(r.stage().querySelector('.bbirth-talk'), 'then it talks');
});

test('its hello stays long enough to read, in every language, and Next goes on sooner, once', async () => {
  const r = rig({ answers: hatches() });
  const { read, look, letter } = r.birth.BEATS;
  assert.equal(r.birth.readMs('Ciao!'), read[0], 'a short hello: never under the shortest time');
  assert.equal(r.birth.readMs('x'.repeat(400)), read[1], 'nor over the longest');
  for (const code of Tables.LANGS) {
    const table = Tables.parse(src(`js/i18n/${code}.js`), code);
    for (let n = 1; n <= r.birth.LINES; n++) {
      const text = table[`mybit_born_${n}`];
      assert.ok(look + [...text].length * letter <= read[1], `${code} mybit_born_${n}: the longest time cuts it short`);
      assert.ok(r.birth.readMs(text) >= 4000, `${code} mybit_born_${n}`);
    }
  }
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  r.runTimers();
  await r.settle();
  assert.ok(r.stage().querySelector('.bbirth-say').textContent.startsWith('mybit_born_'), 'its hello');
  const next = r.stage().querySelectorAll('.bbirth-words button').find((b) => b.textContent === 'mybit_guide_next');
  assert.ok(next && r.document.activeElement === next, 'Next under it, ready for Enter');
  next.click();
  assert.equal(said(r), 'mybit_talk_name', 'Next: the talk at once');
  // Its line is a balloon over its head, never in the column of answers.
  const hero = r.stage().querySelector('.bbirth-hero');
  assert.deepEqual(hero.children.map((n) => n.className), ['bbirth-bubble', 'bbirth-figure'], 'the balloon above Bit');
  assert.equal(r.stage().querySelector('.bbirth-say').parentNode.className, 'bbirth-bubble');
  assert.equal(r.stage().querySelector('.bbirth-words .bbirth-say'), null);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  r.runTimers();
  assert.equal(said(r), 'mybit_talk_bar', 'the time after the hello starts nothing again');
});

// The hello moves on by itself; a tap meant for its Next, landing a moment late on the name's own Next in the
// same place, skipped the name on a real first run (28 Nov 2026).
test('a tap a moment late after the hello moved on by itself does not skip the name', async () => {
  const r = rig({ answers: hatches() });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  assert.equal(said(r), 'mybit_talk_name', 'the hello went on by itself');
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(said(r), 'mybit_talk_name', 'that tap was for the hello');
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(said(r), 'mybit_talk_bar', 'a moment later Next goes on, the name left as it was');
});

test('no answer from the hub: the canvas goes, its computer stands switched off again with a note, and only now can it be closed', async () => {
  const r = rig();
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  assert.equal(r.stage().querySelector('.bbirth-hint'), null, 'on: the lines it types take the place of the words');
  await r.settle();
  assert.equal(r.stage().querySelector('canvas'), null);
  assert.equal(r.stage().querySelector('.bbirth-note').textContent, 'mybit_hatch_failed');
  assert.equal(r.stage().querySelector('.bbirth-bit').getAttribute('aria-label'), 'mybit_hatch');
  assert.ok(r.document.activeElement === r.stage().querySelector('[data-hatch]'), 'pressing it again tries again');
  assert.equal(r.stage().querySelector('.bbirth-title').hidden, false);
  assert.equal(r.stage().querySelector('.bbirth-hint').textContent, 'mybit_birth_retry', 'off again: press it to try again, not "switch it on" over the note');
  assert.equal(r.birth.showing(), true);
  const closeBtn = r.stage().querySelectorAll('.bbirth-words button').find((b) => b.textContent === 'close');
  assert.ok(closeBtn, 'nobody is held on a stage that cannot finish');
  r.key('Escape');
  assert.equal(r.stage(), null, 'Esc too, once it could not boot');
});

test('its last answer: its place is saved, the other Bits come back, and it flies to the clock', async () => {
  const kept = { place: 'off' };
  const r = rig({ answers: { '/api/bit/hatch': { ok: true, bit: born(kept) }, '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, body)) }) } });
  const chip = r.ctx.makeEl('button');
  chip.append(r.ctx.makeEl('svg'));
  r.ctx.document.body.append(chip);
  r.ctx.BitCompanion = { spots: () => ({ chip }) };
  r.tell(egg({ place: 'off' }));
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  assert.equal(said(r), 'mybit_talk_name', 'its name first');
  assert.ok(r.document.activeElement === r.stage().querySelector('.bbirth-name-input'), 'in the field already');
  r.tick(700); // a moment to read it
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(said(r), 'mybit_talk_bar', 'left empty: the name it has, and on');
  assert.equal(barOf(r, 'off').getAttribute('aria-pressed'), 'true', 'hidden, as it is now');
  assert.ok(r.document.activeElement === barOf(r, 'off'), 'the focus on what it has');
  const before = r.drawn.length;
  barOf(r, 'full').click();
  await r.settle();
  assert.deepEqual(r.posts.map((p) => p.body), [{}, { place: 'topbar' }, { setup: true, met: true }], 'in a browser the bar is the last question');
  assert.deepEqual(r.bars, ['full'], 'and the dashboard has that bar');
  assert.deepEqual(r.events, [true, false, false], 'free before it flies, so its place can draw it');
  assert.ok(r.drawn.length > before, 'it flew');
  assert.equal(chip.classList.contains('bbirth-arriving'), false, 'and stands in its place');
  assert.equal(r.stage(), null);
  assert.equal(r.document.querySelector('canvas'), null);
});

test('in the app it asks about the other screens too: which ones and how it moves, never the dashboard\'s own', async () => {
  const kept = {};
  const shell = { active: 'edge', displays: [{ id: 'edge', x: 0, y: 0 }, { id: 'left', x: -1920, y: 0, primary: true, name: 'Left' }, { id: 'right', x: 1920, y: 0, name: 'Right' }] };
  let name = '';
  const server = (more = {}) => ({ ok: true, bit: { ...born(Object.assign(kept, { desk: 'all', deskScreens: [], roam: 'mix' }, kept, more)), name } });
  const r = rig({
    shell,
    answers: { '/api/bit/hatch': () => server(), '/api/bit/prefs': (body) => server(body), '/api/bit/name': (body) => { name = body.name; return server(); } },
  });
  r.ctx.ScreenName = require('../js/alerts/screen-name.js'); // the names the first question gives them
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  r.stage().querySelector('.bbirth-name-input').value = 'Nova';
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/name', body: { name: 'Nova' } });
  assert.equal(said(r), 'mybit_talk_bar_named', 'by its new name');
  barOf(r, 'minimal').click();
  await r.settle();
  assert.deepEqual(r.bars, [], 'the bar it has already: nothing switches');
  assert.equal(said(r), 'mybit_talk_desk', 'then the other screens');
  // Each answer is a drawing: Bit in the dashboard's bar in both, on the other screen's bottom bar only for yes.
  const onOther = (key) => buttonOf(r, key).querySelectorAll('.bbirth-desk-scr.is-other .bbirth-desk-bit').length;
  assert.equal(buttonOf(r, 'mybit_talk_desk_yes').querySelectorAll('.bbirth-desk-bit.is-bar').length, 1);
  assert.deepEqual([onOther('mybit_talk_desk_no'), onOther('mybit_talk_desk_yes')], [0, 1]);
  assert.ok(r.document.activeElement === buttonOf(r, 'mybit_talk_desk_yes'));
  buttonOf(r, 'mybit_talk_desk_yes').click();
  await r.settle();
  assert.equal(said(r), 'mybit_talk_how');
  assert.equal(r.stage().querySelector('.bbirth-tip').textContent, 'mybit_talk_drag', 'it says it can be dragged and sized');
  const titles = r.stage().querySelectorAll('.bbirth-talk .bitc-choice-title').map((n) => n.textContent);
  assert.deepEqual(titles, ['mybit_desk_screens', 'mybit_roam'], 'which screens and how it moves, nothing more');
  const screens = () => r.stage().querySelectorAll('.bbirth-talk .bitc-choice')[0].querySelectorAll('button');
  assert.deepEqual(screens().map((b) => b.textContent), ['Left, main', 'Right'], 'never the screen of the dashboard itself');
  assert.ok(screens().every((b) => b.getAttribute('aria-pressed') === 'true'), 'every one to begin with');
  buttonOf(r, 'Right').click();
  await r.settle();
  assert.deepEqual(r.posts.at(-1).body, { deskScreens: ['left'] });
  assert.equal(buttonOf(r, 'Right').getAttribute('aria-pressed'), 'false', 'the rows follow the answer');
  buttonOf(r, 'mybit_roam_walk').click();
  await r.settle();
  assert.deepEqual(r.posts.at(-1).body, { roam: 'walk' });
  assert.equal(r.stage().querySelectorAll('.bbirth-talk button').filter((b) => b.classList.contains('is-main')).length, 1, 'Done the only solid button');
  buttonOf(r, 'mybit_guide_done').click();
  await r.settle();
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.posts.at(-1).body, { setup: true, met: true });
  assert.equal(r.stage(), null);
});

test('one other screen only: nothing to pick there, so it asks only how it moves', async () => {
  const kept = {};
  const shell = { active: 'edge', displays: [{ id: 'edge', x: 0, y: 0 }, { id: 'left', x: -1920, y: 0, primary: true }] };
  const r = rig({ shell, answers: hatches({ '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, { desk: 'all', roam: 'mix' }, kept, body)) }) }) });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  barOf(r, 'full').click();
  await r.settle();
  buttonOf(r, 'mybit_talk_desk_yes').click();
  await r.settle();
  assert.equal(said(r), 'mybit_talk_how_one');
  assert.deepEqual(r.stage().querySelectorAll('.bbirth-talk .bitc-choice-title').map((n) => n.textContent), ['mybit_roam']);
});

test('a laptop alone: one screen drawn, the dashboard a window on it, and no word of another screen', async () => {
  const kept = {};
  const shell = { active: 'mac', displays: [{ id: 'mac', x: 0, y: 0, primary: true, name: 'Built-in Retina Display' }] };
  const r = rig({ shell, answers: hatches({ '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, { desk: 'all', roam: 'mix' }, kept, body)) }) }) });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  barOf(r, 'full').click();
  await r.settle();
  assert.equal(said(r), 'mybit_talk_desk_one', 'the bottom of your screen, not of your screens');
  for (const key of ['mybit_talk_desk_no', 'mybit_talk_desk_yes']) {
    const card = buttonOf(r, key);
    assert.equal(card.querySelectorAll('.bbirth-desk-scr').length, 1, 'one screen');
    assert.equal(card.querySelectorAll('.bbirth-desk-scr.is-one > .bbirth-desk-win .bbirth-desk-bit.is-bar').length, 1, 'the dashboard a window on it, Bit in its bar');
  }
  const onBar = (key) => buttonOf(r, key).querySelectorAll('.bbirth-desk-scr.is-one > .bbirth-desk-bit.is-task').length;
  assert.deepEqual([onBar('mybit_talk_desk_no'), onBar('mybit_talk_desk_yes')], [0, 1]);
  buttonOf(r, 'mybit_talk_desk_yes').click();
  await r.settle();
  assert.equal(said(r), 'mybit_talk_how_one');
  assert.equal(r.stage().querySelector('.bbirth-tip').textContent, 'mybit_talk_drag_one', 'no other screen to drag it onto');
});

test('only in the dashboard: it stays off the other screens and goes to its place', async () => {
  const kept = {};
  const shell = { active: 'edge', displays: [{ id: 'edge', x: 0, y: 0 }, { id: 'left', x: -1920, y: 0, primary: true }] };
  const r = rig({ shell, answers: hatches({ '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, body)) }) }) });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  barOf(r, 'off').click();
  await r.settle();
  assert.equal(said(r), 'mybit_talk_desk', 'hidden in the dashboard, it can still go out');
  buttonOf(r, 'mybit_talk_desk_no').click();
  await r.settle();
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.posts.slice(1).map((p) => p.body), [{ place: 'off' }, { desk: 'off' }, { setup: true, met: true }]);
  assert.equal(r.stage(), null);
});

// 'Widgets only': no dashboard to stand in, so no bar; the hidden page that stands in for it draws Bit on the
// desktop (desk-driver.js), so after its name it asks only that, in words with no dashboard in them.
function widgetsOnly(shell) {
  const kept = {};
  const r = rig({ shell, answers: hatches({ '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, body)) }) }) });
  r.ctx.UsageMode = require('../js/first-run/usage-mode.js');
  r.ctx.hubSettings.usageMode = 'widgets';
  let leaving = false;
  r.ctx.LayersShell = { leaving: () => leaving };
  r.ctx.addEventListener('xenon-bit-birth', () => { if (!r.birth.showing()) leaving = true; }); // layers-shell.js
  r.tell(egg());
  r.birth.open();
  return r;
}

async function named(r) {
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  assert.equal(said(r), 'mybit_talk_name');
}

test('widgets only: after its name only the desktop, every screen free; no is Done and the stage stays while the page leaves', async () => {
  const shell = { active: 'edge', displays: [{ id: 'edge', x: 0, y: 0 }, { id: 'left', x: -1920, y: 0, primary: true }] };
  const r = widgetsOnly(shell);
  await named(r);
  assert.equal(r.stage().querySelector('.bbirth-name .is-main').textContent, 'mybit_guide_next');
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(said(r), 'mybit_talk_desk_free', 'no bar to ask about, no dashboard in its words');
  assert.equal(r.stage().querySelectorAll('.bbirth-desk-scr.is-dash, .bbirth-desk-win').length, 0, 'no dashboard drawn');
  assert.ok(buttonOf(r, 'mybit_talk_desk_yes_free'));
  buttonOf(r, 'mybit_talk_desk_no_free').click();
  await r.settle();
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.posts.slice(1).map((p) => p.body), [{ desk: 'off' }, { setup: true, met: true }], 'no bar');
  assert.equal(r.birth.showing(), false, 'it lets the page go');
  assert.ok(r.stage(), 'and stays on screen until the page is gone: no dashboard in between');
  assert.equal(r.stage().classList.contains('is-leaving'), false);
});

test('widgets only where the shell cannot draw it on the desktop: just its name, its page, and Done', async () => {
  const r = widgetsOnly(null);
  await named(r);
  assert.equal(r.stage().querySelector('.bbirth-name .is-main').textContent, 'mybit_guide_next', 'its page comes after its name');
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.posts.slice(1).map((p) => p.body), [{ setup: true, met: true }]);
});

test('on a Mac with a notch the question says the notch, and the picture draws it with Bit in a wing', async () => {
  const shell = { active: 'mac', displays: [{ id: 'mac', x: 0, y: 0, primary: true, notch: true }] };
  const r = widgetsOnly(shell);
  await named(r);
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(said(r), 'mybit_talk_desk_free_notch');
  assert.ok(r.stage().querySelector('.bbirth-desk-notch.is-island'), 'the yes picture: the black grown around the camera');
  assert.ok(r.stage().querySelector('.bbirth-desk-bit.is-notch'), 'Bit in it');
  buttonOf(r, 'mybit_talk_desk_yes_free').click();
  await r.settle();
  assert.equal(r.stage().querySelector('.bbirth-tip').textContent, 'mybit_talk_notch_tip', 'it stays there, and the Dock is chosen in its room');
});

test('a name the hub refuses says so and the question stays', async () => {
  const r = rig({ answers: hatches({ '/api/bit/name': { ok: false, error: 'bad_name' } }) });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  const input = r.stage().querySelector('.bbirth-name-input');
  assert.equal(input.maxLength, 24);
  input.value = 'x';
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  await pastSite(r);
  assert.equal(r.stage().querySelector('.bbirth-note').textContent, 'mybit_name_bad');
  assert.equal(said(r), 'mybit_talk_name');
  assert.ok(r.document.activeElement === input);
});

test('Esc once it is born takes it to its place; while it boots it waits', async () => {
  let answer;
  const r = rig({ answers: { '/api/bit/hatch': () => answer, '/api/bit/prefs': { ok: true, bit: born({ setup: true }) } } });
  r.tell(egg());
  r.birth.open();
  answer = { ok: true, bit: born() };
  r.stage().querySelector('[data-hatch]').click();
  r.key('Escape');
  assert.ok(r.stage(), 'booting: Esc does not cut it short');
  await r.settle();
  r.key('Escape');
  await r.settle();
  r.runTimers();
  await r.settle();
  assert.deepEqual(r.posts.at(-1).body, { setup: true, met: true });
  assert.equal(r.stage(), null);
});

test("the canvas's cells: a frame's rectangles as whole cells, moved and scaled with their layer, cut at the floor", () => {
  const { BitBirthFx: fx, Xenon } = rig().ctx;
  const cells = fx.cellsOf({ layers: [
    { transform: null, clipFloor: false, rects: [{ x: 1, y: 1, w: 2, h: 1, fill: '#111', o: 1 }, { x: 0, y: 0, w: 0.5, h: 1, fill: 'shadow' }] },
    { transform: { dx: 1, dy: 0, sx: 1, sy: 1, px: 6, py: 11 }, clipFloor: true, rects: [{ x: 4, y: 10, w: 1, h: 2, fill: '#222' }] },
  ] });
  assert.deepEqual(JSON.parse(JSON.stringify(cells.map((c) => [c.x, c.y, c.c]))), [[1, 1, '#111'], [2, 1, '#111'], [5, 10, '#222']], 'no sliver, nothing under the floor');
  const S = Xenon.bit.STAGE;
  const look = Xenon.bitLook.lookOf(Xenon.bitGenome.decode(SEED));
  const bitCells = fx.bitCells(look);
  assert.ok(bitCells.length > 40, 'the whole Bit');
  assert.ok(bitCells.every((c) => c.x >= S.x && c.x < S.x + S.w && c.y >= S.y && c.y < S.y + S.h), 'inside the stage');
});

test('the change of shape: every row of the computer at the start, every row of the Bit at the end, and never a gap between rows', () => {
  const { BitBirthFx: fx, Xenon } = rig().ctx;
  const box = [];
  for (let y = 0; y < 11; y++) for (let x = 0; x < 10; x++) box.push({ x, y });
  const bit = fx.bitCells(Xenon.bitLook.lookOf(Xenon.bitGenome.decode(SEED)));
  const rows = (cells) => [...new Set(cells.map((c) => c.y))].sort((a, b) => a - b);
  for (const [from, to] of [[box, bit], [bit, box]]) {
    const slots = JSON.parse(JSON.stringify(fx.reshape(from, to)));
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const ys = [...new Set(slots.map((q) => Math.round(q.s[0] + (q.d[0] - q.s[0]) * t)))].sort((a, b) => a - b);
      assert.equal(ys.at(-1) - ys[0] + 1, ys.length, `no gap at ${t}`);
      if (i === 0) assert.deepEqual(ys, rows(from));
      if (i === 100) assert.deepEqual(ys, rows(to));
    }
    assert.ok(slots.every((q) => q.late >= 0 && q.late <= 0.3), 'every row arrives in time');
  }
});

// Its page on xenon-app.com, after its name (birth-talk.js site): up by default, it says so and one tap hides it;
// not up (the hub could not be reached), it asks; a Bit born here has no page, so no word of it.
async function atSite(bit, answers = {}) {
  const r = rig({ answers: { '/api/bit/hatch': { ok: true, bit }, ...answers } });
  r.tell(egg());
  r.birth.open();
  r.stage().querySelector('[data-hatch]').click();
  await r.settle();
  r.runTimers();
  r.tick(700);
  submit(r.stage().querySelector('.bbirth-name'));
  await r.settle();
  return r;
}

test('on the site by default: it says so with its number, Keep me there sends nothing, Hide me takes it down', async () => {
  const r = await atSite(born());
  assert.equal(said(r), 'mybit_talk_site_on');
  const main = r.stage().querySelectorAll('.bbirth-talk button').filter((b) => b.classList.contains('is-main'));
  assert.deepEqual(main.map((b) => b.textContent), ['mybit_talk_site_keep'], 'keeping it is the one solid button');
  assert.ok(r.document.activeElement === main[0]);
  const before = r.posts.length;
  buttonOf(r, 'mybit_talk_site_keep').click();
  await r.settle();
  assert.equal(r.posts.length, before);
  assert.equal(said(r), 'mybit_talk_bar');

  const hid = await atSite(born(), { '/api/bit/publish': { ok: true, bit: { ...born(), shown: false, page: '' } } });
  buttonOf(hid, 'mybit_talk_site_hide').click();
  await hid.settle();
  assert.deepEqual(hid.posts.at(-1), { url: '/api/bit/publish', body: { public: false } });
  assert.equal(said(hid), 'mybit_talk_bar');
});

test('not up yet: it asks; Put me up shows it, and Not now with no hub keeps the answer here', async () => {
  const off = { ...born(), shown: false, page: '' };
  const r = await atSite(off, { '/api/bit/publish': { ok: true, bit: born() } });
  assert.equal(said(r), 'mybit_talk_site_ask');
  buttonOf(r, 'mybit_talk_site_show').click();
  await r.settle();
  assert.deepEqual(r.posts.at(-1).body, { public: true });
  assert.equal(said(r), 'mybit_talk_bar');

  const later = await atSite(off, { '/api/bit/prefs': { ok: true, bit: off } });
  buttonOf(later, 'mybit_site_later').click();
  await later.settle();
  assert.deepEqual(later.posts.slice(-2).map((p) => p.url), ['/api/bit/publish', '/api/bit/prefs']);
  assert.deepEqual(later.posts.at(-1).body, { siteAsked: true });
  assert.equal(said(later), 'mybit_talk_bar');

  const stuck = await atSite(off);
  buttonOf(stuck, 'mybit_talk_site_show').click();
  await stuck.settle();
  assert.equal(said(stuck), 'mybit_talk_site_ask', 'a show that did not go through stays, with its note');
  assert.equal(stuck.stage().querySelector('.bbirth-note').textContent, 'mybit_site_failed');
});

test('a Bit born here has no page: from its name straight to its place', async () => {
  const r = await atSite({ ...born(), number: null, local: true, shown: false, page: '' });
  assert.equal(said(r), 'mybit_talk_bar');
});
