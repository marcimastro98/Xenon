// "On my phone or tablet", the step that brings the phone in (js/usage-ask/phone-step.js): the door
// opens only on its key and shuts again when nobody comes in, the code renews itself, and the device
// that comes in is named. Driven on a small DOM, with an engine that keeps the door's real answers
// (the door itself: paired-door.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';
import { appStringsSource } from './i18n-source.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STEP = src('js/usage-ask/phone-step.js');
const BRING = src('js/usage-ask/bring-steps.js');
const LANGS = ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl'];

// The engine: the door (`enabled`: the person's switch; `lent`: open for this code only), one code at a
// time, the devices. `deaf`: how many requests find nobody first, as while the listener moves.
function engine({ enabled = false, devices = [], offline = false, refuse = false, secureUrl = '' } = {}) {
  const e = { enabled, lent: false, devices: [...devices], offline, refuse, secureUrl, pairing: null, made: 0, asked: [], deaf: 0 };
  e.open = () => e.enabled || e.lent;
  e.comesIn = (device) => { e.devices.push(device); e.pairing = null; if (e.lent) { e.enabled = true; e.lent = false; } };
  e.answer = (path, body) => {
    e.asked.push(path === 'pair' && body?.open === true ? 'pair:open' : path);
    if (path === 'status') return { ok: true, enabled: e.enabled, devices: e.devices, pairing: e.pairing };
    if (path === 'pair/cancel') { e.pairing = null; e.lent = false; return { ok: true }; }
    assert.equal(path, 'pair', 'the step never touches the switch itself');
    if (e.refuse) return { ok: false };
    if (e.offline) return { ok: false, error: 'no_network' };
    if (!e.open() && body.open !== true) return { ok: false, error: 'disabled' };
    e.lent = !e.enabled;
    e.made += 1;
    const code = 'ABCD234' + e.made;
    e.pairing = { display: 'ABCD-234' + e.made, expiresAt: 1 };
    return { ok: true, code, display: e.pairing.display, addresses: ['192.0.2.7', '192.0.2.8'], port: 3030, secureUrl: e.secureUrl };
  };
  return e;
}

function rig({ at = engine(), scans = true, platform = 'darwin', native = true, keep = true, canHide = true, tr = (_key, fallback) => fallback } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head');
  document.hidden = false;
  const keys = [];
  document.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  const leaving = [];
  document.removeEventListener = (_type, fn) => { if (keys.includes(fn)) keys.splice(keys.indexOf(fn), 1); };
  const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
  const overlay = el('div', 'ua-overlay');
  const host = el('div', 'ua-right');
  const head = el('div', 'ua-head');
  head.append(el('h2', '', 'before'));
  host.append(head, el('p', 'ua-sub', 'the step before'));
  overlay.append(host);
  document.body.append(overlay);
  const clocks = [];
  const waits = [];
  const qr = [];
  const elsewhere = [];
  const paired = [];
  const ctx = {
    document, console: { ...console, warn() {} }, SERVER: 'http://pc.test',
    fetch: async (url, init) => {
      if (at.deaf > 0) { at.deaf -= 1; throw new Error('nobody there'); }
      const path = url.slice('http://pc.test/api/remote-access/'.length);
      const body = init.body ? JSON.parse(init.body) : null;
      if (init.keepalive) at.asked.push('leaving');
      if (at.held?.path === path) await at.held.until;
      const answer = at.answer(path, body);
      if (at.mute === path) { at.mute = ''; at.deaf = 99; throw new Error('the answer was lost'); }
      return { json: async () => answer };
    },
    setInterval: (fn, ms) => { clocks.push({ fn, ms, on: true }); return clocks.length; },
    clearInterval: (id) => { if (clocks[id - 1]) clocks[id - 1].on = false; },
    // The short waits between two tries go by at once; the long one (nobody yet) is the test's to end.
    setTimeout: (fn, ms) => { if (ms < 5000) queueMicrotask(fn); else waits.push({ fn, ms, on: true }); return ms < 5000 ? 0 : waits.length; },
    clearTimeout: (id) => { if (waits[id - 1]) waits[id - 1].on = false; },
    addEventListener: (type, fn) => { if (type === 'pagehide') leaving.push(fn); },
    removeEventListener: (_type, fn) => { if (leaving.includes(fn)) leaving.splice(leaving.indexOf(fn), 1); },
    XenonPlatform: platform,
    QrGrid: { draw: async (_box, text) => { qr.push(text); return scans; } },
    BitCompanion: { bornElsewhere: () => elsewhere.push(1) },
    XenonNative: { isNative: native, ...(canHide ? { choosePhoneScreen() {} } : {}) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(STEP, ctx);
  const back = el('button', 'ua-back');
  const answer = { how: null };
  const start = async (more = {}) => {
    ctx.UsageAskPhone.run(host, { tr, el, back, keep, onPaired: () => paired.push(1), ...more }).then((how) => { answer.how = how; });
    await settle(80);
  };
  const $ = (sel) => overlay.querySelector(sel);
  const tap = async (sel) => { $(sel).click(); await settle(200); };
  const tick = async () => { clocks.filter((c) => c.on).forEach((c) => c.fn()); await settle(80); };
  const press = (key, more = {}) => keys.slice().forEach((fn) => fn({ key, preventDefault() {}, ...more }));
  return { ctx, at, leaving, document, overlay, host, back, qr, clocks, waits, elsewhere, paired, answer, start, tap, tick, press, keys, $, title: () => $('.ua-head h2').textContent, P: ctx.UsageAskPhone };
}

const GO = '.ua-go';
const LATER = '.uak-later';
const IPHONE = { id: 'd-1', name: 'iPhone' };

test('this PC is not opened to the network before the key: the step says who gets in, and how to undo it', async () => {
  const r = rig();
  await r.start();
  assert.equal(r.title(), 'Connect your phone or tablet');
  assert.deepEqual(r.at.asked, ['status'], 'it only looks');
  assert.equal(r.at.open(), false);
  assert.match(r.host.textContent, /Only the devices you let in with the code can open it/);
  assert.equal(r.host.textContent.includes('the step before'), false, 'the step before is gone');
  assert.equal(r.document.activeElement, r.$('.uaf'), 'the step takes the focus, never a button: a held Enter would press it');
  assert.equal(r.$('.ua-acts').children[0], r.back, 'Back beside its key');
});

test('one key opens the door and shows the code: in the picture to scan, and to type', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  assert.deepEqual(r.at.asked, ['status', 'pair:open']);
  assert.equal(r.title(), 'Scan this with your phone');
  assert.deepEqual(r.qr, ['http://192.0.2.7:3030/pair#ABCD2341'], 'the code travels in the fragment, which is never sent');
  assert.equal(r.$('.uaf-typed code').textContent, 'http://192.0.2.7:3030/pair');
  assert.equal(r.$('.uaf-typed b').textContent, 'ABCD-2341');
  assert.equal(r.$('.uaf-others').textContent, 'Other addresses: 192.0.2.8', 'folded with it, for who knows what they are');
  assert.equal(r.overlay.querySelectorAll('.uaf-list li').length, 3);
  assert.equal(r.$('.uaf-ask'), null, 'nothing about Windows where there is none');
  assert.equal(r.$('.uaf-stuck').hidden, true);
});

test('with no picture to scan, the address and the code to type are already open', async () => {
  for (const scans of [true, false]) {
    const r = rig({ scans });
    await r.start();
    await r.tap(GO);
    assert.equal(!!r.$('.uaf-typed').open, !scans);
  }
});

test('the listener moves right after the door opens: what finds nobody is asked again', async () => {
  const r = rig();
  await r.start();
  r.at.deaf = 3;
  await r.tap(GO);
  assert.equal(r.title(), 'Scan this with your phone');
  assert.equal(r.at.made, 1);
});

test('on Windows it says what to press before Windows asks, and what to do after a No', async () => {
  const r = rig({ platform: 'win32' });
  await r.start();
  await r.tap(GO);
  assert.match(r.$('.uaf-ask').textContent, /Node\.js, press Allow/);
  r.waits.find((w) => w.ms === 40000).fn();
  assert.equal(r.$('.uaf-stuck').hidden, false, 'nobody after a while: what usually is in the way');
  assert.match(r.$('.uaf-stuck').textContent, /same network/);
  assert.match(r.$('.uaf-stuck').textContent, /pressed Cancel/);
  assert.equal(r.$('.uaf-stuck a').href, 'https://xenon-app.com/phone.html');
});

test('over the secure address the help is about Tailscale, not about the network at home', async () => {
  const r = rig({ at: engine({ enabled: true, secureUrl: 'https://pc.tail0.ts.net' }), platform: 'win32' });
  await r.start();
  assert.deepEqual(r.qr, ['https://pc.tail0.ts.net/pair#ABCD2341']);
  assert.equal(r.$('.uaf-others').textContent, '', 'one name is the answer everywhere');
  assert.match(r.$('.uaf-stuck').textContent, /Tailscale/);
  assert.doesNotMatch(r.$('.uaf-stuck').textContent, /same network|Cancel/);
});

test('with the door open already the code is the first thing shown', async () => {
  const r = rig({ at: engine({ enabled: true }) });
  await r.start();
  assert.deepEqual(r.at.asked, ['status', 'pair']);
  assert.equal(r.title(), 'Scan this with your phone');
});

test('the phone comes in: it is named, its picture turns on, Bit waits for it there, the page takes the layout', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  r.at.comesIn(IPHONE);
  await r.P.look();
  await settle(80);
  assert.equal(r.title(), 'iPhone is connected');
  assert.ok(r.overlay.classList.contains('is-phone-in'));
  assert.deepEqual([r.elsewhere.length, r.paired.length], [1, 1]);
  assert.match(r.$('.ua-sub').textContent, /Share, then Add to Home Screen/, 'in the words of its own menus');
  assert.equal(r.clocks.some((c) => c.on), false, 'nobody else is waited for');
  assert.equal(r.$('.ua-acts').contains(r.back), false, 'no way back to a phone that is in');
  r.press('Escape');
  await settle(80);
  assert.equal(r.answer.how, null, 'there is a choice to make now');
  await r.tap(LATER);
  assert.equal(r.answer.how, 'hide');
  assert.equal(r.at.enabled, true, 'the door stays open for it');
  assert.equal(r.keys.length, 0);
});

test('an Android phone is told about its browser menu; keeping Xenon here is the green key', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  r.at.comesIn({ id: 'd-2', name: 'Pixel 9' });
  await r.tick();
  assert.match(r.$('.ua-sub').textContent, /browser menu/);
  assert.equal(r.$(GO).textContent, 'Keep it here too');
  await r.tap(GO);
  assert.equal(r.answer.how, 'keep');
});

test('the choice to leave this PC is offered only where the window can be hidden, and only in the first run', async () => {
  for (const [opts, why] of [[{ native: false }, 'a browser'], [{ canHide: false }, 'a shell too old'], [{ keep: false }, 'opened later, from Settings']]) {
    const r = rig(opts);
    await r.start();
    await r.tap(GO);
    r.at.comesIn(IPHONE);
    await r.tick();
    assert.equal(r.$('.uaf-question'), null, why);
    assert.equal(r.$(LATER), null, why);
    assert.equal(r.$(GO).textContent, 'Done', why);
    await r.tap(GO);
    assert.equal(r.answer.how, 'keep', why);
  }
});

test('a device that was there before is not the one coming in', async () => {
  const r = rig({ at: engine({ enabled: true, devices: [{ id: 'old', name: 'iPad' }] }) });
  await r.start();
  await r.tick();
  assert.equal(r.title(), 'Scan this with your phone');
  r.at.comesIn(IPHONE);
  await r.tick();
  assert.equal(r.title(), 'iPhone is connected');
});

test('left with nobody in: the code goes and the door with it, before anything else is asked', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  await r.tap(LATER);
  assert.equal(r.answer.how, 'later');
  assert.deepEqual(r.at.asked.slice(2), ['pair/cancel', 'status']);
  assert.equal(r.at.open(), false);
  assert.equal(r.at.pairing, null);
  assert.equal(r.clocks.some((c) => c.on) || r.waits.some((w) => w.on), false, 'nothing keeps running');
});

test('a door that was open before stays open; only the code goes', async () => {
  const r = rig({ at: engine({ enabled: true }) });
  await r.start();
  await r.tap(LATER);
  assert.equal(r.at.enabled, true);
  assert.equal(r.at.pairing, null);
});

// After ten codes with nobody, or a code that could not be made, the key comes back with the door
// open: pressed again and then left, it shut a door that phones already in were using.
test('the key pressed again behind a door that was open before never shuts it', async () => {
  for (const back of ['ten codes', 'a refusal']) {
    const r = rig({ at: engine({ enabled: true, devices: [{ id: 'old', name: 'iPad' }], refuse: back === 'a refusal' }) });
    await r.start();
    if (back === 'ten codes') for (let n = 0; n <= 10; n += 1) { r.at.pairing = null; await r.tick(); }
    r.at.refuse = false;
    assert.equal(r.title(), 'Connect your phone or tablet', back);
    await r.tap(GO);
    assert.equal(r.title(), 'Scan this with your phone', back);
    await r.tap(LATER);
    assert.equal(r.at.enabled, true, back);
  }
});

test('left before the key, nothing was opened and nothing is shut', async () => {
  const r = rig();
  await r.start();
  r.press('Escape');
  await settle(80);
  assert.equal(r.answer.how, 'later');
  assert.deepEqual(r.at.asked, ['status']);
});

// Holds the engine's answer to `path` until `let go` is called.
function hold(at, path) {
  let go = () => {};
  at.held = { path, until: new Promise((resolve) => { go = resolve; }) };
  return () => { at.held = null; go(); };
}

test('left while the door is still opening: it is shut as soon as it has opened', async () => {
  const r = rig();
  await r.start();
  const letGo = hold(r.at, 'pair');
  await r.tap(GO);
  r.press('Escape');
  await settle(80);
  assert.equal(r.answer.how, null, 'the step waits for the door before it ends');
  letGo();
  await settle(200);
  assert.equal(r.at.pairing, null);
  assert.equal(r.at.open(), false);
  assert.equal(r.answer.how, 'later');
});

test('left while a code is being made behind a door that was open: only the code goes', async () => {
  const r = rig({ at: engine({ enabled: true }) });
  const letGo = hold(r.at, 'pair');
  await r.start();
  r.press('Escape');
  await settle(80);
  letGo();
  await settle(200);
  assert.equal(r.at.pairing, null);
  assert.equal(r.at.enabled, true);
});

test('a door that opened but whose answer was lost is shut on the way out', async () => {
  const r = rig();
  await r.start();
  r.at.mute = 'pair';
  await r.tap(GO);
  assert.equal(r.$('.uaf-problem').textContent, 'That did not work. Try again.');
  r.at.deaf = 0;
  assert.equal(r.at.open(), true);
  await r.tap('.ua-phone-go');
  assert.equal(r.at.open(), false);
});

test('the page closed or loaded again half way shuts the door too, and never one with a phone in', async () => {
  const leave = async (r) => { r.leaving.slice().forEach((fn) => fn()); await settle(80); };
  const r = rig();
  await r.start();
  await leave(r);
  assert.deepEqual(r.at.asked, ['status'], 'nothing was opened yet');
  await r.tap(GO);
  await leave(r);
  assert.deepEqual(r.at.asked.slice(-2), ['leaving', 'pair/cancel']);
  const kept = rig();
  await kept.start();
  await kept.tap(GO);
  kept.at.comesIn(IPHONE);
  await kept.tick();
  await leave(kept);
  assert.equal(kept.at.enabled, true);
  assert.equal(kept.at.asked.includes('leaving'), false);
});

test('left, and then the page goes before the door has shut: it is told again', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  const letGo = hold(r.at, 'pair/cancel');
  r.press('Escape');
  await settle(20);
  assert.equal(r.leaving.length, 1);
  r.leaving[0]();
  assert.equal(r.at.asked.at(-1), 'leaving');
  letGo();
  await settle(200);
  assert.equal(r.leaving.length, 0, 'and once shut nothing listens');
});

test('an engine that does not say who is in already is asked again, before any code is made', async () => {
  const r = rig({ at: engine({ devices: [{ id: 'old', name: 'iPad' }] }) });
  r.at.deaf = 12;
  await r.start();
  assert.equal(r.title(), 'Connect your phone or tablet');
  await r.tap(GO);
  await r.tick();
  assert.equal(r.title(), 'Scan this with your phone', 'the iPad is not the one coming in');
  assert.deepEqual(r.at.asked.slice(0, 2), ['status', 'pair:open']);
});

test('a phone that comes in at the last moment keeps its door', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  r.at.comesIn(IPHONE);
  await r.P.cancel();
  await settle(80);
  assert.equal(r.answer.how, 'later');
  assert.equal(r.at.enabled, true);
});

test('a code that ran out is replaced by itself; after ten nobody is waited for, until the key is pressed again', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  await r.tick();
  assert.equal(r.at.made, 1, 'a code still good stays on screen');
  for (let n = 2; n <= 10; n += 1) {
    r.at.pairing = null;
    await r.tick();
    assert.equal(r.at.made, n);
    assert.equal(r.$('.uaf-typed b').textContent, 'ABCD-234' + n);
  }
  assert.equal(r.overlay.querySelectorAll('.uaf-qr').length, 1, 'the same screen, a new code on it');
  r.at.pairing = null;
  await r.tick();
  assert.equal(r.at.made, 10);
  assert.equal(r.title(), 'Connect your phone or tablet');
  assert.equal(r.clocks.some((c) => c.on), false);
});

// The next code asked for the door as the key does, and undid the switch within five seconds.
test('turned off in Settings with the code on screen: it stays off, and the key is back', async () => {
  for (const enabled of [true, false]) {
    const r = rig({ at: engine({ enabled }) });
    await r.start();
    if (!enabled) await r.tap(GO);
    Object.assign(r.at, { enabled: false, lent: false, pairing: null });
    await r.tick();
    assert.equal(r.at.open(), false);
    assert.equal(r.title(), 'Connect your phone or tablet');
    assert.equal(r.$('.uaf-problem'), null, 'nothing went wrong');
    await r.tap(GO);
    assert.equal(r.title(), 'Scan this with your phone', 'and it opens again only from there');
  }
});

// One code at a time: the first screen kept showing one that no longer worked.
test('a newer code made on another screen: this one gives way, and leaving it does not touch that code', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  const newer = { display: 'WXYZ-9876', expiresAt: 1 };
  r.at.pairing = newer;
  await r.tick();
  assert.equal(r.title(), 'Connect your phone or tablet');
  await r.tap('.ua-phone-go');
  assert.equal(r.answer.how, 'later');
  assert.equal(r.at.pairing, newer);
  assert.equal(r.at.open(), true, 'the other screen is still waiting for its phone');
});

test('with the page hidden nothing is asked', async () => {
  const r = rig();
  await r.start();
  await r.tap(GO);
  const before = r.at.asked.length;
  r.document.hidden = true;
  await r.tick();
  assert.equal(r.at.asked.length, before);
});

test('no network: it says so in place of the code, and the code comes when the network does', async () => {
  const r = rig({ at: engine({ offline: true }) });
  await r.start();
  await r.tap(GO);
  assert.equal(r.$('.uaf-problem').hidden, false);
  assert.match(r.$('.uaf-problem').textContent, /No network/);
  assert.equal(r.$('.uaf-scan').hidden, true, 'no empty square');
  r.at.offline = false;
  await r.tick();
  assert.equal(r.$('.uaf-problem').hidden, true);
  assert.equal(r.$('.uaf-scan').hidden, false);
  assert.equal(r.qr.length, 1);
});

test('a door that does not open says so, and the key is there to try again', async () => {
  const r = rig({ at: engine({ refuse: true }) });
  await r.start();
  await r.tap(GO);
  assert.equal(r.$('.uaf-problem').textContent, 'That did not work. Try again.');
  assert.equal(r.$('.uaf-problem').getAttribute('role'), 'alert');
  assert.equal(!!r.$(GO).disabled, false);
  r.at.refuse = false;
  await r.tap(GO);
  assert.equal(r.title(), 'Scan this with your phone');
});

test('Enter presses the green key, not when it is on something with a tap of its own, and not when held', async () => {
  const r = rig();
  await r.start();
  r.press('Enter', { repeat: true });
  r.press('Enter', { target: { closest: () => ({}) } });
  await settle(80);
  assert.equal(r.at.open(), false);
  r.press('Enter', { target: r.$('.uaf') });
  await settle(200);
  assert.equal(r.at.open(), true);
});

test('a name from a device is text, however it was written', () => {
  assert.doesNotMatch(STEP, /innerHTML|insertAdjacentHTML/);
  assert.match(STEP, /replace\('\{name\}', \(\) => name\)/, 'and "$&" in a name is not a pattern');
});

test('every text in all 11 languages, each its own, and the word it falls back on in English', () => {
  const i18n = appStringsSource();
  const ctx = {};
  vm.runInNewContext(i18n.slice(0, i18n.search(/^function /m)) + '\nthis.i18n = i18n;', ctx);
  const used = [...STEP.matchAll(/tr\('(\w+)', (?:'((?:[^'\\]|\\.)*)'|"([^"]*)")\)/g)].map((m) => [m[1], m[2] ?? m[3]]);
  assert.ok(used.length >= 24, 'the texts were found: ' + used.length);
  for (const [key, fallback] of used) {
    assert.equal(ctx.i18n.en[key], fallback, key);
    for (const lang of LANGS) assert.ok(ctx.i18n[lang][key], lang + ' ' + key);
  }
  const own = used.map(([key]) => key).filter((key) => key.startsWith('usage_phone_') && key !== 'usage_phone_qr');
  for (const lang of LANGS) {
    assert.ok(ctx.i18n[lang].usage_phone_done.includes('{name}'), lang);
    assert.ok(ctx.i18n[lang].usage_phone_windows.includes('Node.js'), lang + ': the name Windows shows');
    if (lang !== 'en') for (const key of own) assert.notEqual(ctx.i18n[lang][key], ctx.i18n.en[key], lang + ' ' + key);
  }
});

// The way out is the last thing a person looks for: in a window of its own it is a Close.
test('opened by itself: a window with its title, Esc closes it, and Settings reads the devices again', async () => {
  const r = rig();
  const held = {};
  const log = [];
  Object.assign(r.ctx, {
    DialogFocus: { hold: (root, opts) => { Object.assign(held, { root, ...opts }); return () => log.push('let go'); } },
    BitApp: { sweep: () => log.push('swept') },
    RemoteAccessPage: { refresh: () => log.push('refreshed') },
  });
  const el = (tag, className, text) => Object.assign(r.document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
  r.ctx.UsageAsk = { pieces: { tr: (_key, fallback) => fallback, el, meetBit: () => log.push('bit') } };
  vm.runInContext(BRING, r.ctx);
  const done = r.ctx.UsageAskWalk.openPhone();
  assert.equal(r.ctx.UsageAskWalk.openPhone(), done, 'pressed twice, it opens once');
  await settle(80);
  const box = r.document.querySelector('.uaf-alone');
  assert.equal(box.getAttribute('aria-modal'), 'true');
  assert.equal(box.querySelector('h2').id, box.getAttribute('aria-labelledby'));
  assert.equal(held.root, box);
  assert.equal(box.querySelector('.ua-other button').textContent, 'Close');
  assert.equal(box.querySelector('.ua-back'), null);
  held.onEsc();
  await done;
  assert.equal(r.document.querySelector('.uaf-alone'), null);
  assert.deepEqual(log, ['bit', 'let go', 'swept', 'refreshed']);
});
