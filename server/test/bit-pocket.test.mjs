// Bit's pocket (plan §3): the quick keys it may hold on this PC (server/bit/pocket.js, GET /api/bit/pocket),
// what it has to tell (js/bit-companion/signals.js: Claude Code or Codex done or asking, an event soon, a timer
// that ended, a disk almost full) and the pocket a tap opens (js/bit-companion/pocket.js): the line of the
// moment with its one action, four keys run where the person is, its own choice of keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const Pocket = require('../bit/pocket.js');
const Menu = require('../menu/menu-functions.js');
const SIGNALS = readFileSync(new URL('../js/bit-companion/signals.js', import.meta.url), 'utf8');
const POCKET = readFileSync(new URL('../js/bit-companion/pocket.js', import.meta.url), 'utf8');
const REPLY_CHOICES = readFileSync(new URL('../js/ai/ai-reply-choices.js', import.meta.url), 'utf8');
const POCKET_ASK = readFileSync(new URL('../js/bit-companion/pocket-ask.js', import.meta.url), 'utf8');
const PASS = readFileSync(new URL('../js/store-supporters/supporter-pass.js', import.meta.url), 'utf8');
const POCKET_NOTCH = readFileSync(new URL('../js/bit-companion/pocket-notch.js', import.meta.url), 'utf8');
const POCKET_NOW = readFileSync(new URL('../js/bit-companion/pocket-now.js', import.meta.url), 'utf8');
const EVERY_PROBE = new Proxy({}, { get: () => true });

test('its keys: the menu\'s one-tap tools and two of its own; the usual four are among them', () => {
  assert.ok(Pocket.IDS.includes('timer') && Pocket.IDS.includes('mic'));
  for (const id of Pocket.IDS.filter((x) => x !== 'timer' && x !== 'mic')) assert.ok(Menu.functionById(id), id);
  assert.ok(Pocket.USUAL.every((id) => Pocket.IDS.includes(id)));
  assert.equal(Pocket.USUAL.length, Pocket.FREE_KEYS);
  assert.equal(Pocket.MAX_KEYS, 8, 'eight with the extra (perks.js)');
});

test('saved keys: known ids only, once each, at most eight', () => {
  assert.deepEqual(Pocket.normalizeKeys(['dnd', 'timer']), ['dnd', 'timer']);
  assert.deepEqual(Pocket.normalizeKeys(['timer', 'timer', 'nope', 7, 'mic']), ['timer', 'mic']);
  assert.deepEqual(Pocket.normalizeKeys(['timer', 'mic', 'area', 'dnd', 'shot']), ['timer', 'mic', 'area', 'dnd', 'shot']);
  assert.deepEqual(Pocket.normalizeKeys(Pocket.IDS), Pocket.IDS.slice(0, Pocket.MAX_KEYS));
  for (const bad of [null, 'timer', { 0: 'timer' }]) assert.deepEqual(Pocket.normalizeKeys(bad), []);
});

test('only what this PC can run is offered, each as a Deck action or a screen', () => {
  const none = Pocket.choices({});
  assert.ok(none.every((c) => !Menu.functionById(c.id)?.probe), 'nothing that needs a capability this PC lacks');
  assert.ok(none.some((c) => c.id === 'timer'));
  const all = Pocket.choices(EVERY_PROBE);
  assert.equal(all.length, Pocket.IDS.length);
  for (const c of all) {
    assert.ok(c.icon && c.label, c.id);
    assert.ok((c.act.run && typeof c.act.run.type === 'string') || typeof c.act.open === 'string', c.id);
  }
  assert.deepEqual(all.find((c) => c.id === 'gallery').act, { open: 'gallery' });
});

test('GET /api/bit/pocket answers the choices with the probes of this PC, and the usual four', async () => {
  const { routes, stop } = require('../bit/routes.js');
  try {
    let said = null;
    await routes['GET /api/bit/pocket']({}, {}, { json: (o) => { said = o; } }, { capabilityRunner: { probes: () => ({ captureRegion: true }) } });
    assert.equal(said.ok, true);
    assert.deepEqual(said.usual, [...Pocket.USUAL]);
    assert.ok(said.choices.some((c) => c.id === 'area') && !said.choices.some((c) => c.id === 'record'));
    assert.ok(!JSON.stringify(said).includes('\\'), 'never a path');
  } finally { stop(); }
});

// ── signals.js ──────────────────────────────────────────────────────────────

function signalsRig({ stored = null } = {}) {
  let now = Date.UTC(2026, 10, 26, 10, 0);
  const box = new Map(stored ? [['xenon.bit.signals', stored]] : []);
  const handlers = {};
  let events = 0;
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [now])); }
    static now() { return now; }
  }
  const ctx = {
    Date: FakeDate, JSON, Math, Number, String, Array, Object,
    localStorage: { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) },
    addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); },
    dispatchEvent: (e) => { if (e.type === 'xenon-bit-signals') events++; return true; },
    CustomEvent: class { constructor(type) { this.type = type; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SIGNALS, ctx);
  const S = ctx.BitSignals;
  const kinds = () => S.all().map((s) => s.kind).join(',');
  const session = (id, state, more = {}) => ({ live: { sessions: [{ id, state, ...more }] } });
  return { S, kinds, session, box, handlers, events: () => events, later: (ms) => { now += ms; } };
}

test('Claude Code done: a running session that went idle; one killed is not done', () => {
  const r = signalsRig();
  r.S.heard('claude', JSON.stringify(r.session('a', 'running')));
  assert.equal(r.kinds(), '');
  r.S.heard('claude', r.session('a', 'idle'));
  assert.equal(r.kinds(), 'done');
  assert.equal(r.S.top().vars.who, 'Claude Code');
  const killed = signalsRig();
  killed.S.heard('codex', killed.session('b', 'running'));
  killed.S.heard('codex', killed.session('b', 'idle', { ended: true, endedReason: 'gone' }));
  assert.equal(killed.kinds(), '');
});

test('one asking comes first and stays after the pocket opened, until nobody asks', () => {
  const r = signalsRig();
  r.S.heard('timer_done', { id: 't1', label: 'Pasta' });
  r.S.heard('codex', r.session('s', 'running', { waitFor: 'permission' }));
  assert.equal(r.kinds(), 'ask,bell');
  assert.equal(r.S.top().vars.who, 'Codex');
  const writes = r.events();
  r.S.heard('codex', r.session('s', 'running', { waitFor: 'permission' }));
  assert.equal(r.events(), writes, 'still asking: nothing written again');
  r.S.seen();
  assert.equal(r.kinds(), 'ask');
  r.S.heard('codex', r.session('s', 'running'));
  assert.equal(r.kinds(), '');
});

test('an event soon and a timer that ended carry their words, short; each grows old unseen', () => {
  const r = signalsRig();
  r.S.heard('calendar_reminder', { title: `  Stand-up\n${'x'.repeat(200)}`, startsAt: 0 });
  assert.equal(r.S.top().kind, 'soon');
  assert.equal(r.S.top().vars.title.length, 80);
  assert.ok(!r.S.top().vars.title.includes('\n'));
  r.later(16 * 60000);
  assert.equal(r.kinds(), '', 'an event told 16 minutes ago is past');
  r.S.heard('timer_done', { label: 'Tea' });
  assert.equal(r.S.top().vars.label, 'Tea');
  r.later(11 * 60000);
  assert.equal(r.kinds(), '');
});

test('a disk almost full is told once a day, the fullest one', () => {
  const r = signalsRig();
  r.S.heard('system', { disks: [{ drive: 'C:', percent: 90 }] });
  assert.equal(r.kinds(), '', 'under 95%');
  r.S.heard('system', { disks: [{ drive: 'C:', percent: 96.4 }, { drive: 'D:', percent: 98.6 }] });
  assert.deepEqual({ ...r.S.top().vars }, { drive: 'D:', pct: '99' });
  r.S.seen();
  r.S.heard('system', { disks: [{ drive: 'D:', percent: 99 }] });
  assert.equal(r.kinds(), '', 'not again today');
  r.later(24 * 3600000);
  r.S.heard('system', { disks: [{ drive: 'D:', percent: 99 }] });
  assert.equal(r.kinds(), 'disk', 'the next day');
});

test('what another window kept is read back, and anything else in there is ignored', () => {
  const stored = JSON.stringify([{ kind: 'done', at: Date.UTC(2026, 10, 26, 9, 50), vars: { who: 'Codex' } }, { kind: 'run', at: 1 }, 'x', { kind: 'bell' }]);
  const r = signalsRig({ stored });
  assert.equal(r.kinds(), 'done');
  const broken = signalsRig({ stored: '{not json' });
  assert.equal(broken.kinds(), '');
  broken.box.set('xenon.bit.signals', JSON.stringify([{ kind: 'bell', at: Date.UTC(2026, 10, 26, 10, 0), vars: { label: 'Tea' } }]));
  broken.handlers.storage.forEach((fn) => fn({ key: 'xenon.bit.signals' }));
  assert.equal(broken.kinds(), 'bell', 'a change from the other window');
});

test('an event of the stream that is not JSON, or not one it reads, changes nothing', () => {
  const r = signalsRig();
  r.S.heard('claude', '{broken');
  r.S.heard('weather', { temp: 3 });
  r.S.heard('timer_done', 'null');
  assert.equal(r.kinds(), '');
});

// ── pocket.js ───────────────────────────────────────────────────────────────

function pocketRig({ keys = [], signal = null, keysAnswer = null, prefsOk = true, timer = null, muted = false, ai = null } = {}) {
  const { document } = makeDom();
  const posts = [];
  const asked = [];
  const opened = [];
  let seen = 0;
  const counted = [];
  let state = { ok: true, hatched: true, prefs: { keys } };
  const winHandlers = {};
  const later = [];
  const ctx = {
    console, Math, Promise, Object, Array, String, Number, JSON, AbortController, document,
    setInterval: () => 1, clearInterval: () => {}, setTimeout: (fn) => { later.push(fn); return later.length; },
    innerWidth: 1280, innerHeight: 720,
    addEventListener: (type, fn) => { (winHandlers[type] ||= []).push(fn); },
    t: (key) => (key === 'mybit_pocket_minutes' ? '{n} min' : key), // the one label with a number in it
    SERVER: '',
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    XenonMenuIcons: { make: (doc, name) => { const s = doc.createElement('svg'); s.className = 'xm-ic ic-' + name; return s; } },
    BitSignals: { top: () => signal, seen: () => { seen++; } },
    BitSigns: { svg: (kind) => { const s = document.createElement('svg'); s.className = 'bit-sign bit-sign-' + kind; return s; } },
    BitApp: { state: () => state, heard: (next) => { state = next; }, seen: (what) => counted.push(what), personal: () => null, mount: (host) => counted.push('mount:' + host.className) },
    BitSheet: { open: () => opened.push('room') },
    BitMic: { muted: () => muted, load: () => {} },
    BitTimer: { now: () => timer, load: () => {}, clock: (secs) => `${Math.floor(secs / 60)}:${String(Math.ceil(secs) % 60).padStart(2, '0')}` },
    DashboardOpen: { run: (req) => opened.push(req.open), sheetAddress: (req) => '/?panel=sheet&open=' + req.open },
    aiAsk: (q) => asked.push(q),
    XenonToast: { show: (o) => opened.push('toast:' + o.message) },
    location: { href: '' },
    fetch: async (url, init) => {
      if (url === '/api/ai') {
        const body = JSON.parse(init.body);
        posts.push({ url, body });
        const out = ai.answer(body);
        return { ok: out.ok !== false, status: out.status || 200, json: async () => out };
      }
      if (url === '/api/bit/pocket') {
        const out = keysAnswer || { ok: true, usual: [...Pocket.USUAL], choices: Pocket.choices(EVERY_PROBE) };
        return { json: async () => out };
      }
      const body = JSON.parse(init.body);
      posts.push({ url, body });
      if (url === '/api/bit/prefs') return { json: async () => (prefsOk ? { ok: true, bit: { ...state, prefs: { ...state.prefs, ...body } } } : { ok: false }) };
      return { json: async () => ({ ok: true }) };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  if (ai) { ctx._aiHasKey = () => ai.ready; ctx.XenonCredits = { PACKS: [{ credits: 500, usd: 5 }], format: String, set: (n) => { ctx.sparks = n; } }; vm.runInContext(PASS, ctx); vm.runInContext(REPLY_CHOICES, ctx); vm.runInContext(POCKET_ASK, ctx); }
  vm.runInContext(POCKET_NOTCH, ctx);
  vm.runInContext(POCKET_NOW, ctx);
  vm.runInContext(POCKET, ctx);
  const P = ctx.BitPocket;
  const all = (sel) => document.querySelectorAll(sel);
  const keyNamed = (label) => all('.bitp-key').find((b) => b.textContent === label);
  const btnNamed = (label) => all('.bitp-btn').find((b) => b.textContent === label);
  const iconNamed = (label) => all('.bitp-icon').find((b) => b.getAttribute('aria-label') === label);
  const press = (key) => (winHandlers.keydown || []).forEach((fn) => fn({ key, stopImmediatePropagation() {} }));
  const fire = (type) => (winHandlers[type] || []).forEach((fn) => fn({ type }));
  return { ctx, P, later, all, keyNamed, btnNamed, iconNamed, press, fire, posts, asked, opened, seen: () => seen, counted, location: ctx.location };
}

test('the pocket: what Bit is doing, then the usual four keys; opening it is seeing its signs', async () => {
  const r = pocketRig();
  assert.equal(r.P.open(), true);
  assert.match(r.all('.bitp-line')[0].textContent, /^mybit_doing_idle_[123]$/);
  assert.equal(r.all('.bitp-note')[0].textContent, 'mybit_pocket_loading');
  assert.equal(r.seen(), 1);
  await settle();
  assert.deepEqual(r.all('.bitp-key').map((b) => b.textContent), ['mybit_pocket_timer', 'deck_act_micMute', 'xmenu_shot', 'deck_act_dnd']);
  assert.ok(r.all('.bitp-ask-field')[0] && r.iconNamed('mybit_pocket_room') && r.iconNamed('mybit_pocket_edit'));
  assert.equal(r.btnNamed('mybit_pocket_edit_done').hidden, true, 'done only while choosing keys');
});

test('a question typed in the pocket goes to Bit; Enter with nothing typed opens the chat', async () => {
  const r = pocketRig();
  r.P.open();
  await settle();
  const field = r.all('.bitp-ask-field')[0];
  field.value = '  how hot is the GPU?  ';
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.deepEqual(r.asked, ['how hot is the GPU?']);
  assert.equal(r.P.isOpen(), false);
  const sheet = pocketRig();
  sheet.P.open({ sheet: true });
  await settle();
  sheet.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.deepEqual(sheet.posts, [{ url: '/screen-menu', body: { sheet: { open: 'chat' } } }]);
});

test('grown out of the notch, the pocket has Bit in its first row, and the island\'s band sends it back in', async () => {
  const r = pocketRig();
  r.ctx.document.documentElement.classList.add('is-pocket-notch');
  r.P.open({ sheet: true });
  await settle();
  const row = r.all('.bitp-now')[0];
  assert.equal(row.children[0].className, 'bitp-bit', 'Bit first, before its line');
  assert.ok(r.counted.includes('mount:bitp-bit'), 'drawn as the person\'s own Bit');
  const band = r.all('.bitp-band')[0];
  assert.equal(band.getAttribute('aria-label'), 'bm_close');
  band.dispatchEvent({ type: 'click' });
  assert.ok(r.all('.bitp')[0].classList.contains('is-leaving'), 'back into the island first');
  r.later.splice(0).forEach((fn) => fn());
  assert.equal(r.P.isOpen(), false);
  const plain = pocketRig();
  plain.P.open({ sheet: true });
  assert.equal(plain.all('.bitp-bit').length + plain.all('.bitp-band').length, 0, 'anywhere else Bit is already beside it');
});

test('a question is answered in the pocket, with what was asked before as its context', async () => {
  let n = 0;
  const r = pocketRig({ ai: { ready: true, answer: (body) => ({ text: `answer ${++n}`, credits: 400 - n, turns: body.messages.length }) } });
  r.P.open({ sheet: true });
  await settle();
  const field = r.all('.bitp-ask-field')[0];
  field.value = 'how hot is the GPU?';
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  assert.equal(field.value, '', 'the field is free for the next one');
  await settle();
  assert.equal(r.P.isOpen(), true, 'no chat window: the answer is here');
  assert.equal(r.all('.bitp-reply-text')[0].textContent, 'answer 1');
  assert.equal(r.ctx.sparks, 399, 'the balance follows the turn');
  field.value = 'and the CPU?';
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  const sent = r.posts.filter((p) => p.url === '/api/ai').map((p) => p.body);
  assert.deepEqual(sent[1].messages.map((m) => m.parts[0].text), ['how hot is the GPU?', 'answer 1', 'and the CPU?']);
  assert.equal(sent[1].surface, 'screen', 'no dashboard to act on');
  assert.equal(r.all('.bitp-reply-text')[0].textContent, 'answer 2');
});

test('the question stays above the answer, and the answers Bit offers are buttons that send themselves', async () => {
  const r = pocketRig({ ai: { ready: true, answer: (body) => ({ text: body.messages.length === 1 ? 'Can I look at your screen?\n[[Yes, look]]\n[[No]]' : 'Looking now.' }) } });
  r.P.open({ sheet: true });
  await settle();
  const field = r.all('.bitp-ask-field')[0];
  field.value = 'what is on my screen?';
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.equal(r.all('.bitp-reply-q')[0].textContent, 'what is on my screen?', 'the message is seen');
  assert.equal(r.all('.bitp-reply-text')[0].textContent, 'Can I look at your screen?', 'the choice lines are not shown as text');
  assert.deepEqual(r.all('.bitp-choices')[0].children.map((b) => b.textContent), ['Yes, look', 'No']);
  r.btnNamed('Yes, look').dispatchEvent({ type: 'click' });
  await settle();
  assert.equal(r.all('.bitp-reply-q')[0].textContent, 'Yes, look', 'the tap is the next question');
  assert.equal(r.all('.bitp-reply-text')[0].textContent, 'Looking now.');
  const sent = r.posts.filter((p) => p.url === '/api/ai').map((p) => p.body);
  assert.deepEqual(sent[1].messages.map((m) => m.parts[0].text), ['what is on my screen?', 'Can I look at your screen?\n[[Yes, look]]\n[[No]]', 'Yes, look']);
});

test('with no Sparks the pocket says so and opens their shop, never the chat', async () => {
  const none = pocketRig({ ai: { ready: false, answer: () => assert.fail('nothing can answer: nothing is sent') } });
  none.P.open({ sheet: true });
  await settle();
  none.all('.bitp-ask-field')[0].value = 'hi';
  none.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.match(none.all('.bitp-reply-text')[0].textContent, /^bit_nokey_title bit_nokey_line$/);
  assert.equal(none.all('.bitp-ask-field')[0].value, 'hi', 'the question waits for the Sparks');
  none.btnNamed('bit_nokey_cta').dispatchEvent({ type: 'click' });
  await settle();
  assert.equal(none.location.href, '/?panel=sheet&open=sparks', 'the Sparks shop, where the menu\'s screens open');
  assert.equal(none.posts.length, 0, 'nothing asked');
  const ran = pocketRig({ ai: { ready: true, answer: () => ({ ok: false, status: 402, error: 'xenon_no_credits' }) } });
  ran.P.open({ sheet: true });
  await settle();
  ran.all('.bitp-ask-field')[0].value = 'hi';
  ran.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.ok(ran.btnNamed('bit_nokey_cta'), 'run out on the way: the same offer');
  assert.equal(ran.all('.bitp-ask-field')[0].value, 'hi', 'and the question kept');
});

test('what is typed survives a redraw of the keys (a timer ticking, the mic muted elsewhere)', async () => {
  const r = pocketRig();
  r.P.open();
  await settle();
  const field = r.all('.bitp-ask-field')[0];
  field.value = 'half a';
  r.fire('xenon-bit-timer');
  r.fire('xenon-bit-mic');
  r.iconNamed('mybit_pocket_edit').click();
  r.btnNamed('mybit_pocket_edit_done').click();
  assert.equal(r.all('.bitp-ask-field')[0], field);
  assert.equal(field.value, 'half a');
});

test('the mic key says what a tap does: mute it, or turn it back on', async () => {
  const live = pocketRig();
  live.P.open();
  await settle();
  const key = live.keyNamed('deck_act_micMute');
  assert.equal(key.getAttribute('aria-pressed'), 'false');
  const muted = pocketRig({ muted: true });
  muted.P.open();
  await settle();
  const back = muted.keyNamed('mybit_pocket_mic_on');
  assert.ok(back, 'muted: the key offers to turn it back on');
  assert.equal(back.getAttribute('aria-pressed'), 'true');
  back.click();
  await settle();
  assert.deepEqual(muted.posts, [{ url: '/actions/run', body: { type: 'micMute', mode: 'toggle' } }]);
});

test('while a timer runs its key says how long is left, and a tap stops that timer', async () => {
  const r = pocketRig({ timer: { label: 'Bit', left: 125 } });
  r.P.open();
  await settle();
  const key = r.all('.bitp-key')[0];
  assert.equal(key.textContent, 'mybit_pocket_timer_stop2:05');
  assert.equal(r.all('.bitp-key-time')[0].textContent, '2:05');
  key.click();
  await settle();
  assert.deepEqual(r.posts, [{ url: '/actions/run', body: { type: 'timerCancel', label: 'Bit' } }]);
});

test('a key runs its Deck action on the dashboard, or through the menu\'s window alone in it', async () => {
  const r = pocketRig();
  r.P.open();
  await settle();
  r.keyNamed('mybit_pocket_timer').click();
  assert.equal(r.P.isOpen(), true, 'the timer key asks how long first');
  assert.deepEqual(r.all('.bitp-key').map((b) => b.textContent), ['5 min', '15 min', '25 min', '60 min']);
  assert.equal(r.posts.length, 0, 'nothing started before a length is picked');
  r.all('.bitp-key')[2].click();
  await settle();
  assert.deepEqual(r.posts, [{ url: '/actions/run', body: { type: 'timerStart', label: 'Bit', minutes: '25' } }]);
  assert.equal(r.P.isOpen(), false, 'closed before it runs');
  const s = pocketRig({ keys: ['gallery', 'dnd'] });
  s.P.open({ sheet: true });
  await settle();
  assert.deepEqual(s.all('.bitp-key').map((b) => b.textContent), ['xmenu_gallery', 'deck_act_dnd']);
  s.keyNamed('deck_act_dnd').click();
  await settle();
  assert.deepEqual(s.posts, [{ url: '/screen-menu', body: { run: { type: 'dnd', mode: 'toggle' } } }]);
  s.P.open({ sheet: true });
  await settle();
  s.keyNamed('xmenu_gallery').click();
  assert.equal(s.location.href, '/?panel=sheet&open=gallery', 'the window becomes the gallery');
});

test('the line of the moment and its one action: five more minutes, or a question for Bit', async () => {
  const bell = pocketRig({ signal: { kind: 'bell', vars: { label: 'Tea' } } });
  bell.P.open();
  assert.equal(bell.all('.bit-sign-bell').length, 1);
  assert.equal(bell.all('.bitp-line')[0].textContent, 'mybit_sig_bell');
  bell.btnNamed('mybit_sig_bell_more').click();
  await settle();
  assert.deepEqual(bell.posts, [{ url: '/actions/run', body: { type: 'timerStart', label: 'Tea', minutes: '5' } }]);
  const disk = pocketRig({ signal: { kind: 'disk', vars: { drive: 'C:', pct: '97' } } });
  disk.P.open();
  disk.all('.bitp-now')[0].children.find((c) => c.textContent === 'mybit_sig_disk_go').click();
  assert.deepEqual(disk.asked, ['mybit_sig_disk_q']);
  const sheet = pocketRig({ signal: { kind: 'disk', vars: { drive: 'C:', pct: '97' } } });
  sheet.P.open({ sheet: true });
  sheet.all('.bitp-now')[0].children.find((c) => c.textContent === 'mybit_sig_disk_go').click();
  await settle();
  assert.deepEqual(sheet.posts, [{ url: '/screen-menu', body: { sheet: { open: 'chat' }, ask: 'mybit_sig_disk_q' } }]);
  const done = pocketRig({ signal: { kind: 'done', vars: { who: 'Codex' } } });
  done.P.open();
  assert.equal(done.all('.bitp-now')[0].children.filter((c) => c.className.includes('bitp-btn')).length, 0, 'no action it could not take');
  const soon = pocketRig({ signal: { kind: 'soon', vars: { title: '' } } });
  soon.P.open();
  assert.equal(soon.all('.bitp-line')[0].textContent, 'mybit_sig_soon_plain', 'an event with no name');
});

test('its own choice of keys: four at most, saved in its prefs; a failed save says so', async () => {
  const r = pocketRig();
  r.P.open();
  await settle();
  r.iconNamed('mybit_pocket_edit').click();
  assert.equal(r.all('.bitp-ask')[0].hidden, true, 'the question waits while the keys are chosen');
  const keys = r.all('.bitp-key');
  assert.equal(keys.length, Pocket.IDS.length, 'every key this PC runs');
  assert.equal(keys.filter((b) => b.getAttribute('aria-pressed') === 'true').length, 4);
  assert.ok(keys.filter((b) => b.getAttribute('aria-pressed') === 'false').every((b) => b.disabled), 'full: the others wait');
  r.keyNamed('deck_act_micMute').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { keys: ['timer', 'area', 'dnd'] } });
  r.keyNamed('xmenu_gallery').click();
  await settle();
  assert.deepEqual(r.posts.at(-1).body, { keys: ['timer', 'area', 'dnd', 'gallery'] });
  r.btnNamed('mybit_pocket_edit_done').click();
  assert.deepEqual(r.all('.bitp-key').map((b) => b.textContent), ['mybit_pocket_timer', 'xmenu_shot', 'deck_act_dnd', 'xmenu_gallery']);
  const failing = pocketRig({ prefsOk: false });
  failing.P.open();
  await settle();
  failing.iconNamed('mybit_pocket_edit').click();
  failing.keyNamed('deck_act_micMute').click();
  await settle();
  assert.ok(failing.opened.includes('toast:mybit_pocket_failed'));
});

test('a key this PC can no longer run is left out; no keys from the server says so', async () => {
  const r = pocketRig({ keys: ['record', 'timer'], keysAnswer: { ok: true, usual: [...Pocket.USUAL], choices: Pocket.choices({}) } });
  r.P.open();
  await settle();
  assert.deepEqual(r.all('.bitp-key').map((b) => b.textContent), ['mybit_pocket_timer']);
  const down = pocketRig({ keysAnswer: { ok: false } });
  down.P.open();
  await settle();
  assert.equal(down.all('.bitp-note')[0].textContent, 'mybit_pocket_failed');
});

test('Esc, a tap outside or a second tap on Bit closes it; Ask Bit and its room go where they belong', async () => {
  const r = pocketRig();
  r.P.open();
  r.press('Escape');
  assert.equal(r.P.isOpen(), false);
  r.P.open();
  const root = r.all('.bitp')[0];
  root.dispatchEvent({ type: 'click' });
  assert.equal(r.P.isOpen(), false);
  r.P.open();
  r.P.open();
  assert.equal(r.P.isOpen(), false, 'a second tap closes it');
  r.P.open();
  r.iconNamed('mybit_pocket_room').click();
  r.P.open();
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.deepEqual(r.opened, ['room', 'chat']);
  assert.equal(r.all('.bitp').length, 0);
});

// A Deck key or Bit in the chat opens the pocket by itself in the menu's window (open_xenon_screen
// pocket), where a tap on Bit on the desktop opens it too; with no window to open it in, the menu.
test('a key or Bit opens the pocket alone in the menu\'s window, the same list in the catalog', () => {
  const XenonMenu = require('../capabilities/xenon-menu.js');
  const { CAPABILITIES } = require('../js/capabilities/capability-catalog.js');
  const DashboardOpen = require('../js/grid/dashboard-open.js');
  const asked = [];
  const menu = { show: () => 'dashboard', showSheet: (req) => { asked.push(req); return 'screen'; } };
  assert.deepEqual(XenonMenu.openScreen({ menu }, { type: 'xenonScreen', screen: 'pocket' }), { ok: true, where: 'screen', screen: 'pocket' });
  assert.deepEqual(asked, [{ open: 'pocket' }]);
  assert.deepEqual(DashboardOpen.sheet({ open: 'pocket' }), { open: 'pocket' }, 'the window takes it');
  const noWindow = { show: () => 'dashboard', showSheet: () => 'closed' };
  assert.deepEqual(XenonMenu.openScreen({ menu: noWindow }, { screen: 'pocket' }), { ok: true, where: 'dashboard', screen: 'pocket' });
  const key = CAPABILITIES.find((c) => c.type === 'xenonScreen');
  assert.deepEqual(key.params[0].options, [...XenonMenu.SCREENS]);
  assert.ok(Object.keys(key.params[0].optionKeys).every((k) => XenonMenu.SCREENS.includes(k)) && key.params[0].optionKeys.pocket);
  assert.ok(key.capability.ai.params.screen.includes('pocket'));
});

test('opening the pocket is counted, with the kind of sign it showed and never what it was about', () => {
  const plain = pocketRig();
  plain.P.open();
  assert.deepEqual(plain.counted, ['pocket']);
  const r = pocketRig({ signal: { kind: 'disk', vars: { drive: 'C:', pct: 95 } } });
  r.P.open();
  assert.deepEqual(r.counted, ['pocket', 'sign.disk']);
});

test('eight keys with the extra; kept for supporters, a fifth wears the heart and opens it (perks.js)', async () => {
  const offered = [];
  const marked = [];
  const r = pocketRig();
  r.ctx.BitPerks = { keys: () => 4, locked: () => true, mark: (b, id) => marked.push([b.textContent, id]), offer: (id, again) => offered.push([id, again]) };
  r.P.open();
  await settle();
  r.iconNamed('mybit_pocket_edit').click();
  const free = r.all('.bitp-key').filter((b) => b.getAttribute('aria-pressed') === 'false');
  assert.ok(free.every((b) => !b.disabled), 'closed: a fifth key opens the extra');
  assert.equal(marked.length, free.length);
  assert.ok(marked.every(([, id]) => id === 'moreKeys'));
  r.ctx.fetch = async (url, init) => {
    r.posts.push({ url, body: JSON.parse(init.body) });
    return { json: async () => ({ ok: false, error: 'locked', perk: 'moreKeys' }) };
  };
  r.keyNamed('xmenu_gallery').click();
  await settle();
  assert.deepEqual(r.posts.at(-1).body, { keys: [...Pocket.USUAL, 'gallery'] });
  assert.equal(offered[0][0], 'moreKeys');
  assert.ok(!r.opened.includes('toast:mybit_pocket_failed'), 'locked is not a failure');
  const open = pocketRig();
  open.ctx.BitPerks = { keys: () => 8, locked: () => false, mark: () => assert.fail('no heart'), offer: () => {} };
  open.P.open();
  await settle();
  open.iconNamed('mybit_pocket_edit').click();
  assert.ok(open.all('.bitp-key').every((b) => !b.disabled), 'eight: room for more');
});

test('Claude Code done: the flag comes down once the session works again; a pause for its sub-agents or a closed session is not done', () => {
  const r = signalsRig();
  const two = (a, b) => ({ live: { sessions: [{ id: 'a', state: a }, { id: 'b', state: b }] } });
  r.S.heard('claude', two('running', 'running'));
  r.S.heard('claude', two('idle', 'running'));
  assert.equal(r.kinds(), 'done', 'a finished');
  r.S.heard('claude', two('idle', 'idle'));
  r.S.heard('claude', two('running', 'idle'));
  assert.equal(r.kinds(), 'done', 'b finished and still waits');
  r.S.heard('claude', two('running', 'running'));
  assert.equal(r.kinds(), '', 'both back at work: nothing finished any more');
  const helped = signalsRig();
  helped.S.heard('claude', helped.session('a', 'running'));
  helped.S.heard('claude', helped.session('a', 'idle', { subagents: [{ id: 'x', status: 'running' }] }));
  assert.equal(helped.kinds(), '', 'paused for its sub-agents: not finished');
  const closed = signalsRig();
  closed.S.heard('claude', closed.session('a', 'running'));
  closed.S.heard('claude', closed.session('a', 'idle', { ended: true, endedReason: 'clear' }));
  assert.equal(closed.kinds(), '', 'closed: not finished');
});

test('a page opened after the flag went up keeps it while a session rests, and takes it down when they all work', () => {
  const stored = JSON.stringify([{ kind: 'done', at: Date.UTC(2026, 10, 26, 9, 50), vars: { who: 'Claude Code' } }]);
  const r = signalsRig({ stored });
  r.S.heard('codex', r.session('c', 'running'));
  assert.equal(r.kinds(), 'done', 'Codex heard first: says nothing about Claude Code');
  r.S.heard('claude', r.session('a', 'idle'));
  assert.equal(r.kinds(), 'done', 'a session resting: it may be the one');
  r.S.heard('claude', r.session('a', 'running'));
  assert.equal(r.kinds(), '');
  const busy = signalsRig({ stored });
  busy.S.heard('claude', busy.session('a', 'running'));
  busy.S.heard('claude', busy.session('a', 'running'));
  assert.equal(busy.kinds(), '', 'every session at work: the old flag comes down');
});

test('with nothing to tell it says what it is doing: coding with whoever works, asleep, or keeping watch', () => {
  const says = (moments, rolls = [0, 0.99]) => rolls.map((roll) => {
    const r = pocketRig();
    r.ctx.Math = Object.assign(Object.create(Math), { random: () => roll });
    r.ctx.BitMoments = moments;
    r.ctx.t = (key) => (key.startsWith('mybit_doing_code') ? key + ' {who}' : key);
    r.P.open();
    return r.all('.bitp-line')[0].textContent;
  });
  assert.deepEqual(says({ working: () => true, workingWith: () => 'Claude Code + Codex', pace: () => 'live' }),
    ['mybit_doing_code_1 Claude Code + Codex', 'mybit_doing_code_4 Claude Code + Codex']);
  assert.deepEqual(says({ working: () => false, pace: () => 'asleep' }), ['mybit_doing_sleep_1', 'mybit_doing_sleep_2']);
  assert.deepEqual(says(undefined), ['mybit_doing_idle_1', 'mybit_doing_idle_3'], 'no moments (the menu window): keeping watch');
  assert.deepEqual(says({ gaming: () => true, working: () => true, workingWith: () => 'Codex' }), ['mybit_doing_game_1', 'mybit_doing_game_2'], 'a game first');
  const r = pocketRig({ signal: { kind: 'done', vars: {} } });
  r.ctx.BitMoments = { working: () => true, workingWith: () => 'Codex' };
  r.P.open();
  assert.equal(r.all('.bitp-line')[0].textContent, 'mybit_sig_done', 'a sign to tell comes first');
});

// The pocket opens on a tap: asleep, Bit wakes to the person who tapped, it does not say goodbye.
test('asleep, the pocket greets whoever just tapped Bit, it never says see you', async () => {
  const { appStrings } = await import('./i18n-source.mjs');
  const all = appStrings();
  for (const key of ['mybit_doing_sleep_1', 'mybit_doing_sleep_2']) {
    assert.doesNotMatch(all.en[key], /see you|until you're back|goodbye/i, key);
    assert.match(all.en[key], /\?|I'm here/, key);
    assert.notEqual(all.it[key], all.en[key], key + ' has its Italian words');
  }
});

test('the card is as wide as the pocket window, room for the longest word of a key in every language', () => {
  // At 320 px "Temporizador", "Screenshot" and "Cuentagotas" broke mid-word in their keys (measured
  // with the real fonts in all 11 languages, Dec 2026); at 360 every one fits.
  const css = readFileSync(new URL('../components/BitPocket/BitPocket.css', import.meta.url), 'utf8');
  const rs = require('node:fs').readFileSync(new URL('../../apps/native/src-tauri/src/pocket_window.rs', import.meta.url), 'utf8');
  const card = Number(/\.bitp-card \{[^}]*?width: (\d+)px/.exec(css)[1]);
  assert.equal(card, Number(/const W: f64 = ([\d.]+);/.exec(rs)[1]));
  assert.ok(card >= 360);
  assert.match(css, /\.bitp-key \{[^}]*padding: var\(--space-1\) 1px;[^}]*font-size: 11px;/);
  assert.doesNotMatch(css, /\.bitp-key span \{[^}]*hyphens: auto/, 'hyphens: auto split words that fit');
});

test('who used up the free week is offered the pass first, the Sparks after it', async () => {
  const r = pocketRig({ ai: { ready: false, answer: () => assert.fail('nothing is sent') } });
  let opened = 0;
  r.ctx.BitTrialEnd = { offer: () => ({ title: 'Over', line: '300 Sparks a month', join: 'Join', price: '50 a year', open: () => { opened += 1; } }) };
  r.P.open({ sheet: true });
  await settle();
  r.all('.bitp-ask-field')[0].value = 'hi';
  r.all('.bitp-ask')[0].dispatchEvent({ type: 'submit', preventDefault() {} });
  await settle();
  assert.equal(r.all('.bitp-reply-text')[0].textContent, 'Over 300 Sparks a month');
  const [join, sparks, ...more] = r.all('.bitp-choices')[0].children;
  assert.equal(more.length, 0);
  assert.ok(join.classList.contains('spass-ticket') && join.classList.contains('is-offer'), 'joining is the ticket every invitation shows');
  assert.equal(join.querySelector('.spass-main').textContent, 'Join50 a year', 'its price in it');
  assert.equal(join.querySelector('.spass-bit'), null, 'the Bit is right above');
  join.click();
  assert.equal(opened, 1);
  assert.equal(sparks, r.btnNamed('bit_nokey_cta'));
  assert.ok(!sparks.classList.contains('is-main'), 'one main key');
});

test('a step left for later is in the pocket, its button opens it again, and it goes once done', async () => {
  const r = pocketRig();
  const again = [];
  let left = { id: 'gear:next:fans', title: 'One step left for the fans' };
  r.ctx.BitTold = { unfinished: () => left, tidy: async () => {}, openAgain: (msg) => again.push(msg.id) };
  r.P.open();
  assert.equal(r.all('.bitp-line')[0].textContent, 'One step left for the fans');
  r.btnNamed('rn_see').click();
  await settle();
  assert.deepEqual([again, r.P.isOpen()], [['gear:next:fans'], false]);
  r.P.open();
  left = null;
  r.fire('xenon-bit-told');
  assert.match(r.all('.bitp-line')[0].textContent, /^mybit_doing_/);
});
