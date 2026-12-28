// The one thing Bit tells a day, on a page (server/bit-daily/ is the engine's side): its words in every language
// (js/bit-companion/day-words.js), what the page keeps of it (day.js), the line beside Bit that opens by itself once
// (day-line.js) and its row in the pocket, whose button does it there (pocket-now.js, pocket.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { APP_LANGS, appStrings } from './i18n-source.mjs';
import { makeDom, settle as turns } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const Words = require('../js/bit-companion/day-words.js');
const Interrupts = require('../js/alerts/interrupt-queue.js');
const { KINDS } = require('../bit-daily/facts.js');
const { noteOf } = require('../ai/offered-questions.js');
const src = (p) => readFileSync(new URL('../js/' + p, import.meta.url), 'utf8');
const NIGHT = Date.now() + 6 * 3600e3;
const NBSP = '\u00a0';
const settle = () => turns(40); // a request or two, one after the other

// ── The words ───────────────────────────────────────────────────────────────

const SAMPLES = {
  games: [{ minutes: 552, since: false, nights: 3, diff: 0 }, { minutes: 552, since: false, nights: 0, diff: 190 }, { minutes: 90, since: false, nights: 0, diff: -80 }, { minutes: 90, since: true, nights: 0, diff: 0 }],
  code: [{ minutes: 1330, since: true, diff: 0 }, { minutes: 1330, since: false, diff: 90 }, { minutes: 1330, since: false, diff: -90 }],
  pc: [{ minutes: 3120, since: false }, { minutes: 4920, since: false }, { minutes: 900, since: true }],
  hot: [{ part: 'gpu', temp: 84, diff: 12 }, { part: 'cpu', temp: 91, diff: 15 }],
  fps: [{ game: 'somegame.exe', fps: 92, pct: -18 }, { game: 'somegame.exe', fps: 120, pct: 22 }],
  space: [{ bytes: 38 * 1024 ** 3 }],
  full: [{ days: 23, drive: 'C:' }],
  memory: [{ app: 'browser', mb: 5320, pct: 33 }],
  quiet: [{}],
  unplayed: [{ count: 7, game: 'Paper Lantern' }, { count: 1, game: 'Paper Lantern' }],
  forgotten: [{ game: 'Night Harbor', days: 240, bytes: 92 * 1024 ** 3 }, { game: 'Night Harbor', days: 1100, bytes: 9 * 1024 ** 3 }],
  back: [{ years: 1, game: 'Paper Lantern', shots: true }, { years: 3, game: '', shots: true }, { years: 6, game: '', shots: false }],
  oldest: [{ year: 2009 }],
  met: [{ days: 1204 }],
};
const CAN = { space: 'disk', full: 'disk', quiet: 'quiet', unplayed: 'play', forgotten: 'play', back: 'look', oldest: 'reveal' };

function page(lang = 'en', more = {}) {
  const table = appStrings()[lang];
  return {
    t: (key) => { assert.ok(Object.hasOwn(table, key), `${lang} has no ${key}`); return table[key]; },
    locale: table.locale, fahrenheit: false, appName: (n) => n.replace(/\.exe$/, ''), ...more,
  };
}

test('every kind the engine tells has its words in every language, with every number put in', () => {
  assert.deepEqual([...Words.KINDS].sort(), [...KINDS].sort());
  for (const lang of APP_LANGS) for (const kind of KINDS) for (const vars of SAMPLES[kind]) {
    for (const state of [{}, { did: true, undo: true }]) {
      const w = Words.words({ kind, vars, can: CAN[kind] || '', ...state }, page(lang));
      for (const [part, text] of Object.entries(w)) assert.doesNotMatch(text, /[{}]|undefined|NaN/, `${lang} ${kind} ${part}`);
      assert.ok(w.line.length > 8 && w.line.length < 175, `${lang} ${kind}: ${w.line}`);
      assert.equal(!!w.go, !!CAN[kind] && !state.did, `${lang} ${kind}: its button until it is done`);
    }
  }
});

test('the numbers as a person writes them: hours, decimal sizes, a signless percent, the unit of the page', () => {
  const line = (kind, vars, more) => Words.words({ kind, vars }, page('en', more)).line.replaceAll(NBSP, ' ');
  assert.equal(line('games', SAMPLES.games[1]), 'In the last 7 days you played for 9 hours, 3 hours more than the week before. Worth it?');
  assert.match(line('memory', { app: 'browser.exe', mb: 5320, pct: 33 }), /^browser is eating 5\.2 GB of memory: 33%/);
  assert.match(line('fps', SAMPLES.fps[0]), /^Last time, somegame ran at 92 FPS, 18% less/);
  assert.match(line('hot', SAMPLES.hot[0]), /reached 84°C, 12°C hotter/);
  assert.match(line('hot', SAMPLES.hot[0], { fahrenheit: true }), /reached 183°F, 22°F hotter/, 'a difference has no 32 in it');
  assert.match(line('unplayed', { count: 1, game: 'x'.repeat(90) }), /^You installed x{59}… and never/, 'a long name is cut');
});

test('how long and how far: months then years, a day of another year, the way to the Moon', () => {
  const line = (kind, vars) => Words.words({ kind, vars }, page('en')).line.replaceAll(NBSP, ' ');
  assert.match(line('forgotten', SAMPLES.forgotten[0]), /^You haven’t opened Night Harbor in 8 months, but it still takes up 92 GB\./);
  assert.match(line('forgotten', SAMPLES.forgotten[1]), /in 3 years, but it still takes up 9 GB/);
  assert.match(line('back', SAMPLES.back[0]), /^1 year ago today you were playing Paper Lantern\. I have proof\.$/);
  assert.match(line('back', SAMPLES.back[1]), /^3 years ago today you were playing something/);
  assert.match(line('back', SAMPLES.back[2]), /^6 years ago today you saved something/);
  assert.match(line('oldest', SAMPLES.oldest[0]), /since 2009\./, 'a year has no thousands');
  assert.match(line('pc', SAMPLES.pc[0]), /52 hours at this PC\. Apollo 11 took 76 to reach the Moon: you’re 68% of the way there\.$/);
  assert.match(line('pc', SAMPLES.pc[1]), /82 hours at this PC\. Apollo 11 made it to the Moon in 76\.$/);
  assert.match(line('games', SAMPLES.games[3]), /^Since I got here you played for 2 hours: that’s 1 films/, 'the engine tells it from three hours on');
});

test('a number never leaves what it counts at the end of a line, and a name keeps its own spaces', () => {
  const line = (lang, kind, vars) => Words.words({ kind, vars }, page(lang)).line;
  const forgotten = { game: 'Harbor 3 Night', days: 420, bytes: 61 * 1024 ** 3 };
  assert.match(line('it', 'forgotten', forgotten), /Harbor 3 Night da 1\u00a0anno, ma occupa ancora 61\u00a0GB/);
  assert.match(line('ru', 'forgotten', forgotten), /61\u00a0ГБ/);
  assert.match(line('fr', 'fps', SAMPLES.fps[0]), /92\u00a0FPS/);
  assert.match(line('ja', 'games', { minutes: 552, nights: 0, diff: 0 }), /9時間/);
  assert.match(line('ja', 'forgotten', forgotten), /Harbor 3 Night/);
});

test('done it says what it did, with the way back; its question for the AI carries what it told', () => {
  const w = Words.words({ kind: 'space', vars: SAMPLES.space[0], can: 'disk' }, page());
  assert.deepEqual([w.go, w.undo, w.ask, w.note], ['Show me', '', 'Is it safe?', 'day_safe']);
  assert.match(w.question, /^You told me: “There’s 38\u00a0GB hiding.*” Is it safe\?$/);
  const done = Words.words({ kind: 'quiet', vars: {}, can: 'quiet', did: true, undo: true }, page());
  assert.deepEqual([done.line, done.go, done.undo, done.ask], ['Done: your fans are on Quiet.', '', 'Undo', '']);
  const one = Words.words({ kind: 'unplayed', vars: SAMPLES.unplayed[1], can: 'play' }, page());
  assert.deepEqual([one.go, one.ask, one.note], ['Start it', 'What’s it like?', 'day_like']);
  const phone = Words.words({ kind: 'unplayed', vars: SAMPLES.unplayed[0], can: 'play' }, page('en', { remote: true }));
  assert.deepEqual([phone.go, phone.ask], ['', 'Which one first?'], 'a paired phone starts no program on the PC');
  for (const kind of KINDS) for (const vars of SAMPLES[kind]) {
    const { note } = Words.words({ kind, vars }, page());
    assert.ok(!note || (Words.NOTES.includes(note) && noteOf(note)), `${kind}: the AI is told what ${note} wants`);
  }
  assert.equal(Words.words({ kind: 'moon', vars: {} }, page()), null, 'a kind from a newer engine');
  assert.equal(Words.words(null, page()), null);
});

// ── The page ────────────────────────────────────────────────────────────────

const DAY = { day: '2026-12-28', kind: 'space', vars: { bytes: 38 * 1024 ** 3 }, can: 'disk', open: false, did: false, undo: false, until: NIGHT };

function rig({ today = null, answers = {}, chip = true, visible = true, classes = [], pocket = false, splash = null, card = false } = {}) {
  const { document } = makeDom();
  const listeners = {};
  const posts = [];
  const timers = [];
  const played = [];
  const opened = [];
  const signals = [];
  const asked = [];
  const own = document.createElement('button');
  own._rect = { width: chip ? 40 : 0, height: 32 };
  document.head = document.createElement('head');
  document.head.append = (node) => node.onload?.();
  document.visibilityState = visible ? 'visible' : 'hidden';
  document.body.append(own);
  document.body.className = classes.join(' ');
  if (card) document.body.append(Object.assign(document.createElement('div'), { className: 'bm-card' }));
  const table = appStrings().en;
  const ctx = {
    console, document, SERVER: '', AbortController, innerWidth: 1280, innerHeight: 720,
    CustomEvent: class { constructor(type) { this.type = type; } },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((x) => x !== fn); },
    dispatchEvent: (e) => { (listeners[e.type] || []).forEach((fn) => fn(e)); return true; },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, on: true }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].on = false; },
    setInterval: () => 1, clearInterval() {},
    t: (key) => table[key] ?? key,
    prettyAppName: (n) => n,
    makeEl: (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; },
    BitDayWords: Words,
    BitSignals: { heard: (name, d) => signals.push(d.today ? 'day' : ''), top: () => null, seen() {} },
    BitSigns: { svg: (kind) => { const n = document.createElement('svg'); n.className = 'bit-sign-' + kind; return n; } },
    BitMoments: { react: (name) => played.push(name) },
    BitCompanion: { spots: () => ({ chip: own }), pocketFiles: async () => {}, pocket: (o) => opened.push(o.anchor === own ? 'pocket' : 'nowhere') },
    BitPocket: { isOpen: () => false, placeBy: () => {} },
    ...(splash && { BootSplash: splash }),
    BitApp: { state: () => ({ hatched: true, prefs: { daily: true }, born: '2026-01-01T00:00:00Z' }) },
    DashboardOpen: { run: (o) => opened.push(o.open), sheetAddress: () => '' },
    XenonToast: { show: (o) => opened.push('toast:' + o.type) },
    aiAsk: (q) => opened.push('ask:' + q),
    XenonInterrupts: Interrupts.create({ doc: document, storage: null, setInterval: () => 1, clearInterval() {} }),
    fetch: async (url, init) => {
      if (url === '/api/bit/pocket') return { json: async () => ({ ok: true, usual: [], choices: [] }) };
      if (!init?.body) return { json: async () => ({ ok: true, today }) };
      const { what } = JSON.parse(init.body);
      asked.push([url, JSON.parse(init.body)]);
      if (what === undefined) return { json: async () => ({ ok: true }) };
      posts.push(what);
      const out = answers[what] ?? { ok: true };
      if (out === 'down') throw new Error('offline');
      return { json: async () => out };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('bit-companion/day.js'), ctx);
  if (pocket) for (const f of ['pocket-now', 'pocket']) vm.runInContext(src(`bit-companion/${f}.js`), ctx);
  else vm.runInContext(src('bit-companion/day-line.js'), ctx);
  const all = (sel) => document.querySelectorAll(sel);
  const press = async (el) => { el.click(); await settle(); };
  const run = () => timers.splice(0).filter((x) => x.on).forEach((x) => x.fn());
  return { ctx, document, own, posts, asked, played, opened, signals, timers, all, press, run, D: ctx.BitDay, line: () => all('.bitd-say')[0]?.textContent ?? null };
}

test('the page keeps today\'s until midnight, holds up its sign until it is read, and says so once', async () => {
  const r = rig({ today: DAY, chip: false });
  await settle();
  assert.equal(r.D.now().kind, 'space');
  assert.deepEqual(r.signals, ['day']);
  r.D.read();
  r.D.read();
  assert.deepEqual(r.posts, ['open']);
  r.D.heard({ ...DAY, until: Date.now() - 1 });
  assert.equal(r.D.now(), null, 'a page left open overnight lets go of yesterday\'s');
  assert.equal(r.signals.at(-1), '');
  for (const odd of [null, 'x', { kind: 7 }]) { r.D.heard(odd); assert.equal(r.D.now(), null); }
});

test('an engine that restarts loses nothing the page shows', async () => {
  const r = rig({ today: DAY, chip: false, answers: { go: 'down' } });
  await settle();
  assert.equal((await r.D.did('go')).ok, false);
  assert.equal(r.D.now().kind, 'space');
});

test('the line opens beside Bit once, on the screen the engine picks, and goes by itself', async () => {
  const r = rig({ today: DAY, answers: { show: { ok: true, first: true } } });
  await settle();
  assert.equal(r.line(), 'There’s 38\u00a0GB hiding on your disk that you can safely throw away. Want to see what it is?');
  assert.deepEqual([r.posts.join(), r.played.join()], ['show', 'dayNote']);
  r.D.heard({ ...DAY });
  await settle();
  assert.deepEqual(r.posts, ['show'], 'asked once a day');
  r.run();
  assert.equal(r.line(), null);
  const second = rig({ today: DAY, answers: { show: { ok: true, first: false } } });
  await settle();
  assert.equal(second.line(), null, 'another screen said it already');
});

test('the line: a tap opens the pocket, the cross closes it, reading it elsewhere takes it down', async () => {
  const up = async () => { const r = rig({ today: DAY, answers: { show: { ok: true, first: true } } }); await settle(); return r; };
  const tapped = await up();
  await tapped.press(tapped.all('.bitd-say')[0]);
  assert.deepEqual([tapped.opened.join(), tapped.line()], ['pocket', null]);
  const shut = await up();
  await shut.press(shut.all('.bitd-close')[0]);
  assert.deepEqual([shut.opened.length, shut.line()], [0, null]);
  const escaped = await up();
  escaped.ctx.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(escaped.line(), null);
  const read = await up();
  read.D.heard({ ...DAY, open: true });
  assert.equal(read.line(), null);
  const held = await up();
  held.all('.bitd')[0].dispatchEvent({ type: 'pointerenter' });
  held.run();
  assert.ok(held.line(), 'it waits under the pointer');
  held.all('.bitd')[0].dispatchEvent({ type: 'pointerleave' });
  held.run();
  assert.equal(held.line(), null);
});

test('the line waits for its Bit, for the page to be in front and for whatever is open on it', async () => {
  const first = { show: { ok: true, first: true } };
  const late = rig({ today: DAY, answers: first, chip: false });
  await settle();
  assert.deepEqual(late.posts, [], 'no Bit on the page yet: the day is not spent');
  late.own._rect = { width: 40, height: 32 };
  late.ctx.dispatchEvent({ type: 'xenon-bit' });
  await settle();
  assert.ok(late.line());
  const behind = rig({ today: DAY, answers: first, visible: false });
  await settle();
  assert.deepEqual(behind.posts, []);
  behind.document.visibilityState = 'visible';
  behind.document._handlers.visibilitychange.slice().forEach((fn) => fn());
  await settle();
  assert.ok(behind.line());
  const gone = [];
  const loading = rig({ today: DAY, answers: first, splash: { whenGone: (run) => gone.push(run) } });
  await settle();
  assert.deepEqual(loading.posts, [], 'under the loading screen nobody would read it');
  gone.forEach((run) => run());
  await settle();
  assert.ok(loading.line());
  const busy = rig({ today: DAY, answers: first, classes: ['game-mode'] });
  await settle();
  assert.deepEqual(busy.posts, []);
  busy.document.body.className = 'ambient-idle';   // a second screen nobody touches
  busy.ctx.XenonInterrupts._tick();
  await settle();
  assert.ok(busy.line());
  const carded = rig({ today: DAY, answers: first, card: true });
  await settle();
  assert.deepEqual(carded.posts, [], 'it never covers a card');
  carded.document.querySelector('.bm-card').remove();
  carded.run();
  await settle();
  assert.ok(carded.line());
});

// ── The pocket ──────────────────────────────────────────────────────────────

async function pocketWith(o) {
  const r = rig({ pocket: true, ...o });
  await settle();
  r.ctx.BitPocket.open();
  await settle();
  const texts = (sel) => r.all(sel).map((n) => n.textContent);
  return { ...r, texts, btn: (label) => r.all('.bitp-answers .bitp-btn').find((b) => b.textContent === label) };
}

test('in the pocket: read as it opens, its button opens the screen it is about', async () => {
  const r = await pocketWith({ today: DAY, answers: { go: { ok: true, open: 'disk', today: { ...DAY, open: true } } } });
  assert.deepEqual(r.posts, ['open']);
  assert.deepEqual(r.texts('.bitp-now .bitp-btn'), ['Show me', 'Is it safe?']);
  await r.press(r.btn('Show me'));
  assert.deepEqual([r.opened.join(), r.ctx.BitPocket.isOpen()], ['disk', false]);
});

test('in the pocket: done it says so with the way back, and the focus stays in the row', async () => {
  const fans = { ...DAY, kind: 'quiet', vars: {}, can: 'quiet', open: true };
  const r = await pocketWith({ today: fans, answers: { go: { ok: true, today: { ...fans, did: true, undo: true } }, undo: { ok: true, today: fans } } });
  r.btn('Try it').focus();
  await r.press(r.btn('Try it'));
  assert.deepEqual([r.texts('.bitp-line')[0], ...r.texts('.bitp-answers .bitp-btn')], ['Done: your fans are on Quiet.', 'Undo']);
  assert.equal(r.document.activeElement.className, 'bitp-line');
  await r.press(r.btn('Undo'));
  assert.ok(r.btn('Try it'));
  assert.deepEqual(r.posts, ['go', 'undo'], 'read on another screen already: not told again');
});

test('in the pocket: the pictures of this day come under the line, and a tap opens one on the PC', async () => {
  const lane = { ...DAY, kind: 'back', vars: SAMPLES.back[0], can: 'look', open: true };
  const r = await pocketWith({ today: lane, answers: { go: { ok: true, pics: ['r1', 'r2'], today: lane } } });
  await r.press(r.btn('Show me'));
  assert.deepEqual(r.all('.bitp-pic img').map((i) => i.src), ['/search/thumb?id=r1', '/search/thumb?id=r2']);
  assert.equal(r.btn('Show me'), undefined, 'they are there: nothing more to show');
  assert.match(r.texts('.bitp-line')[0], /I have proof/);
  await r.press(r.all('.bitp-pic')[1]);
  assert.deepEqual(r.asked.at(-1), ['/search/open', { id: 'r2' }]);
  r.all('.bitp-pic img')[0].onerror();
  assert.equal(r.all('.bitp-pic').length, 1, 'one deleted meanwhile leaves no hole');
});

test('in the pocket: what fails says so and can be tried again; its question goes to Bit', async () => {
  const r = await pocketWith({ today: { ...DAY, open: true }, answers: { go: { ok: false, error: 'failed', today: { ...DAY, open: true } } } });
  await r.press(r.btn('Show me'));
  assert.deepEqual([r.opened.join(), r.btn('Show me').disabled], ['toast:error', false]);
  await r.press(r.btn('Is it safe?'));
  assert.equal(r.posts.at(-1), 'why');
  assert.match(r.opened.at(-1), /^ask:You told me: “There’s 38\u00a0GB hiding/);
});

test('the first day of a Bit says what it will do from now on; switched off it never says it', async () => {
  const r = await pocketWith({});
  const first = async (prefs) => {
    r.ctx.BitPocket.open();   // closed
    r.ctx.BitApp = { state: () => ({ hatched: true, prefs, born: new Date().toISOString() }) };
    r.ctx.BitPocket.open();
    await settle();
    return r.texts('.bitp-line')[0];
  };
  assert.match(await first({ daily: true }), /^I’m getting to know this PC\./);
  assert.doesNotMatch(await first({ daily: false }), /getting to know/);
});
