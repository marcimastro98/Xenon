// The Store's news on screen: the card that opens with its picture and waits to be seen
// (js/bit-message-card/bit-message-card.js), the stage that opens once in an install's life
// (js/ai/bit-messages.js), and the count on the buttons that open the Store
// (js/community-gallery/store-dot.js). What is news is the engine's (store-drops.test.mjs),
// and how it is filed is catalog-drop-schedule.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const { createBitMessages } = require('../ai/bit-messages.js');
const read = (rel) => readFileSync(new URL('../js/' + rel, import.meta.url), 'utf8');
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done)); };

// ── The card ───────────────────────────────────────────────────────────────
const NEWS = {
  id: 'drop:aurora', kind: 'drop', title: 'Aurora', line: 'Supporters', body: 'A pack about the northern sky.',
  media: { type: 'image', url: 'https://assets.example/aurora.webp' }, action: { type: 'store', label: 'See in the Store' },
};

function cardRig({ stays = true, count = 2, openStage = null, win = {}, alerts = false, look = {} } = {}) {
  const { document } = makeDom();
  if (alerts) document.documentElement.setAttribute('data-screen-alerts', '');
  const timers = new Map();
  let nextTimer = 1;
  /** @type {any} */
  const window = { ...win };
  vm.runInNewContext(read('bit-message-card/bit-message-card.js'), {
    window, document, console,
    setTimeout: (fn) => { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout: (id) => timers.delete(id),
  });
  const calls = [];
  const hands = {
    tr: (key) => key,
    bit: (parent) => { parent.append(document.createElement('i')); return { destroy() {} }; },
    read: () => calls.push('read'),
    run: () => calls.push('run'),
    done() {}, answer() {},
    card: { open: true, eyebrow: () => 'New in the Store', offer: () => 'Supporters · 300 Sparks', count: () => count, stays, ...look },
  };
  if (openStage) hands.openStage = () => calls.push('stage');
  const remove = window.XenonBitCard.card(NEWS, hands);
  const listening = () => ['pointermove', 'pointerdown', 'keydown'].map((name) => (document._handlers[name] || []).length);
  return {
    document, calls, timers, remove, listening,
    wait: () => { const due = [...timers.values()]; timers.clear(); due.forEach((fn) => fn()); },
    somebody: () => document._handlers.pointermove[0](),
    root: () => document.querySelector('.bm-card'),
    text: (sel) => { const node = document.querySelector(sel); return node ? node.textContent : null; },
  };
}

test('news opens at once: its picture, what it is and what it costs', () => {
  const r = cardRig();
  assert.ok(r.root().classList.contains('is-open') && r.root().classList.contains('is-news'));
  assert.ok(r.document.querySelector('.bm-media'), 'the picture is on top');
  assert.equal(r.text('.bm-eyebrow'), 'New in the Store');
  assert.equal(r.text('.bm-title'), 'Aurora');
  assert.equal(r.text('.bm-line'), 'Supporters · 300 Sparks', 'the live words, not the line it was filed with');
  assert.equal(r.text('.bm-text'), 'A pack about the northern sky.');
  assert.equal(r.text('.bm-go'), 'See in the Store');
  assert.equal(r.text('.bm-quiet'), 'bm_not_now');
});

test('a picture that does not come is asked for again, then as png, then the Store draws the entry', () => {
  let drawn = 0;
  const r = cardRig({
    look: {
      art: () => { drawn++; const art = r.document.createElement('canvas'); art.className = 'art'; return art; },
      dress: (root) => root.classList.add('is-paper'),
    },
  });
  assert.ok(r.root().classList.contains('is-paper'), 'the news wears its own colours');
  const img = () => r.document.querySelector('.bm-media img');
  const fail = () => img().dispatchEvent({ type: 'error' });
  assert.equal(img().src, NEWS.media.url);
  fail();
  assert.equal(img().src, NEWS.media.url, 'the second try waits a moment');
  r.wait();
  assert.equal(img().src, NEWS.media.url + '?again=1', 'past what the browser kept of the miss');
  fail();
  r.wait();
  assert.equal(img().src, 'https://assets.example/aurora.png');
  assert.equal(drawn, 0);
  fail();
  assert.equal(drawn, 1);
  assert.ok(r.document.querySelector('.bm-media .art'), 'the frame keeps the Store drawing, never empty');
});

test('with nothing to draw in its place, a picture that does not come takes its frame away', () => {
  const r = cardRig();
  const fail = () => r.document.querySelector('.bm-media img').dispatchEvent({ type: 'error' });
  fail(); r.wait(); fail(); r.wait(); fail();
  assert.equal(r.document.querySelector('.bm-media'), null);
  assert.equal(r.text('.bm-title'), 'Aurora', 'the words stay');
});

test('it stays until somebody is at the screen, then steps aside with its count', () => {
  const r = cardRig();
  assert.equal(r.timers.size, 0, 'no clock runs while nobody is there');
  assert.deepEqual(r.listening(), [1, 1, 1]);
  r.somebody();
  assert.deepEqual(r.listening(), [0, 0, 0], 'one sign of somebody is enough');
  assert.ok(r.root().classList.contains('is-news'), 'and they get the time to read it');
  r.wait();
  assert.ok(r.root().classList.contains('is-face'));
  assert.equal(r.text('.bm-face-count'), '2');
  assert.deepEqual(r.calls, [], 'folding reads nothing');
});

test('over the screen somebody works on it steps aside by the clock', () => {
  const r = cardRig({ stays: false, count: 12 });
  assert.deepEqual(r.listening(), [0, 0, 0]);
  r.wait();
  assert.ok(r.root().classList.contains('is-face'));
  assert.equal(r.text('.bm-face-count'), '9+');
});

test('"not now" leaves it unread behind the face, the cross reads it', () => {
  const r = cardRig();
  r.document.querySelector('.bm-quiet').click();
  assert.ok(r.root().classList.contains('is-face'));
  assert.deepEqual(r.calls, []);
  assert.deepEqual(r.listening(), [0, 0, 0], 'a folded card waits for nobody');
  r.document.querySelector('.bm-face').click();
  assert.ok(r.root().classList.contains('is-news'), 'the face opens the whole card again');
  r.document.querySelector('.bm-x').click();
  assert.deepEqual(r.calls, ['read']);
  assert.equal(r.root(), null);
});

test('the button opens the Store, or the stage where the message has one', () => {
  const plain = cardRig();
  plain.document.querySelector('.bm-go').click();
  assert.deepEqual(plain.calls, ['run']);
  const big = cardRig({ openStage: true });
  assert.equal(big.text('.bm-go'), 'rn_see');
  big.document.querySelector('.bm-go').click();
  assert.deepEqual(big.calls, ['stage']);
});

test('a card taken away stops waiting for somebody', () => {
  const r = cardRig();
  r.remove();
  assert.deepEqual(r.listening(), [0, 0, 0]);
});

// 29 Nov 2026: the news card opened over the tiles with nothing behind it, and read as one more tile.
function heldRig(opts = {}) {
  const frozen = new Set();
  const held = [];
  const win = {
    ambientFreeze: (token, on) => { if (on) frozen.add(token); else frozen.delete(token); },
    DialogFocus: { hold: (root, o) => { const entry = { root, ...o }; held.push(entry); return () => held.splice(held.indexOf(entry), 1); } },
  };
  return { ...cardRig({ ...opts, win }), frozen, held };
}

test('an open card dims the page behind it and holds it until it goes', () => {
  const r = heldRig();
  const scrim = r.document.querySelector('.bm-scrim');
  assert.ok(scrim, 'the page behind is covered');
  const kids = r.document.body.children;
  assert.equal(kids.indexOf(scrim) + 1, kids.indexOf(r.root()), 'right under the card (liquid-sheets.css: .bm-scrim + .bm-card)');
  assert.equal(r.frozen.size, 1, 'nothing animates under the blur');
  assert.equal(r.held.length, 1);
  assert.equal(r.held[0].start, r.document.querySelector('.bm-foot .bm-go'), 'the keyboard starts on its button');
  assert.equal(r.held[0].leavesKeys(), false);
  const question = r.document.createElement('div');
  question.className = 'bm-card bm-ask';
  r.document.body.append(question);
  assert.equal(r.held[0].leavesKeys(), true, 'a question over it hides it and takes the keys');
  question.remove();
  scrim.click();
  assert.ok(r.root().classList.contains('is-face'), 'a tap beside it is "not now"');
  assert.deepEqual(r.calls, [], 'and reads nothing');
  assert.equal(r.document.querySelector('.bm-scrim'), null);
  assert.equal(r.frozen.size, 0);
  assert.equal(r.held.length, 0);
  r.document.querySelector('.bm-face').click();
  assert.ok(r.document.querySelector('.bm-scrim'), 'opened again from the face, it holds the page again');
  r.held[0].onEsc();
  assert.ok(r.root().classList.contains('is-face'), 'Esc is "not now" too');
});

test('every way out gives the page back', () => {
  for (const out of [(r) => r.document.querySelector('.bm-x').click(), (r) => r.document.querySelector('.bm-go').click(), (r) => r.remove(), (r) => { r.somebody(); r.wait(); }]) {
    const r = heldRig();
    out(r);
    assert.equal(r.document.querySelector('.bm-scrim'), null);
    assert.equal(r.frozen.size, 0);
    assert.equal(r.held.length, 0);
  }
});

test('over the screen somebody works on nothing is dimmed and the keyboard stays', () => {
  const r = heldRig({ alerts: true, stays: false });
  assert.equal(r.document.querySelector('.bm-scrim'), null);
  assert.equal(r.frozen.size, 0);
  assert.equal(r.held.length, 0);
});

test('the scrim sits under the card, blurs once on Liquid, and keeps other windows waiting', () => {
  const css = readFileSync(new URL('../components/BitMessage/BitMessage.css', import.meta.url), 'utf8');
  const z = (sel) => Number(new RegExp(`\\${sel} \\{[^}]*z-index: (\\d+)`).exec(css)[1]);
  assert.equal(z('.bm-scrim'), z('.bm-card') - 1);
  assert.match(css, /body:has\(> \.bm-ask\) > :is\([^{]*\.bm-scrim[^{]*\) \{ display: none; \}/, 'a question hides it with the card');
  const liquid = readFileSync(new URL('../styles/liquid-sheets.css', import.meta.url), 'utf8');
  assert.match(liquid, /\.bm-scrim \{\s*background: var\(--sheet-scrim\);\s*-webkit-backdrop-filter: var\(--sheet-scrim-blur\);/);
  assert.match(liquid, /\.bm-scrim \+ \.bm-card \{[^}]*backdrop-filter: none;/, 'the card does not blur a second time');
  assert.match(read('ai/bit-messages.js'), /for \(const sel of \['\.bm-stage', '\.bm-scrim'\]\) window\.XenonInterrupts\.registerOverlay\(sel\)/);
});

test('with no news behind it the face carries no count', () => {
  const r = cardRig({ stays: false, count: 0 });
  r.wait();
  assert.equal(r.document.querySelector('.bm-face-count'), null);
});

// ── When it shows, and how ─────────────────────────────────────────────────
const drop = (id, more = {}) => ({ id: 'drop:' + id, kind: 'drop', title: id, line: 'Supporters', entryId: id, action: { type: 'store', label: 'See' }, ...more });
const newInbox = () => createBitMessages({
  file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bit-news-')), 'bit-messages.json'), log: { warn() {} },
});

// One page over an inbox: a reload is a second page over the same one.
function page(inbox, { settings = {}, classes = [], recording = false } = {}) {
  const shown = [];
  const marks = [];
  const opened = [];
  /** @type {any} */
  const window = {
    addEventListener() {},
    XenonReleaseNotes: { bit: () => ({ destroy() {} }) },
    XenonBitCard: {
      stage: (msg, h) => { shown.push({ as: 'stage', id: msg.id, h }); return () => {}; },
      card: (msg, h) => { shown.push({ as: 'card', id: msg.id, h }); return () => {}; },
    },
    // The arbiter's rule for a screen nobody touches (interrupt-queue.test.mjs).
    XenonInterrupts: { busy: (opts) => classes.includes('game-mode') || (classes.includes('ambient-idle') && !(opts && opts.away === true)) },
    XenonUsageMarks: { mark: (id) => marks.push(id) },
    CaptureToast: { recording: () => recording },
    CommunityGallery: { openEntryById: (id) => opened.push(id) },
  };
  const document = {
    body: { classList: { contains: (name) => classes.includes(name) } }, hidden: false, activeElement: null,
    documentElement: { hasAttribute: () => false }, querySelector: () => null, addEventListener() {},
  };
  const g = {
    window, document, hubSettings: settings, SERVER: '',
    fetch: async (url, opts) => {
      const body = opts && opts.body ? JSON.parse(opts.body) : null;
      let out = { ok: true };
      if (url.startsWith('/bit/messages?')) out = await inbox.view('dashboard');
      else if (url === '/bit/messages/shown') await inbox.shown(body.id);
      else if (url === '/bit/messages/read') await inbox.read(body.id, body.answer);
      return { ok: true, json: async () => out };
    },
    setTimeout: () => 0, clearTimeout() {},
  };
  vm.runInNewContext(read('ai/bit-messages.js'), g);
  window.BitMessages.start();
  return { shown, marks, opened, kind: window.BitMessages.kind, look: async () => { await window.BitMessages.check(); await settle(); } };
}

test('the main drop takes the whole screen the first time, and is a card ever after', async () => {
  const inbox = newInbox();
  await inbox.post({ messages: [drop('main', { where: 'stage' })] });
  const first = page(inbox);
  await first.look();
  assert.deepEqual(first.shown.map((s) => [s.as, s.id]), [['stage', 'drop:main']]);
  assert.deepEqual(first.marks, ['drop.stage']);

  const reloaded = page(inbox);
  await reloaded.look();
  assert.deepEqual(reloaded.shown.map((s) => s.as), ['card'], 'never a second time by itself');
  assert.equal(typeof reloaded.shown[0].h.openStage, 'function', 'its button still opens the stage');
  assert.deepEqual(reloaded.marks, [], 'and it is counted once');
});

for (const [why, opts] of [
  ['Do not disturb', { settings: { notifications: { quiet: 'always' } } }],
  ['a recording', { recording: true }],
  ['a screen nobody touches', { classes: ['ambient-idle'] }],
]) {
  test(`over ${why} the main drop is a card, never the stage`, async () => {
    const inbox = newInbox();
    await inbox.post({ messages: [drop('main', { where: 'stage' })] });
    const p = page(inbox, opts);
    await p.look();
    assert.deepEqual(p.shown.map((s) => s.as), ['card']);
    assert.equal(typeof p.shown[0].h.openStage, 'function');
    assert.deepEqual(p.marks, ['drop.card']);
  });
}

test('news shows on a screen nobody touches; the rest waits, and nothing shows over a game', async () => {
  const idle = newInbox();
  await idle.post({ messages: [{ id: 'hub:a', kind: 'hub', title: 'A', line: 'x' }] });
  const waits = page(idle, { classes: ['ambient-idle'] });
  await waits.look();
  assert.deepEqual(waits.shown, [], 'a message of the hub waits for somebody');

  const game = newInbox();
  await game.post({ messages: [drop('a')] });
  const playing = page(game, { classes: ['game-mode'] });
  await playing.look();
  assert.deepEqual(playing.shown, []);
});

test('opening it counts, opens the Store and reads the news told with it', async () => {
  const inbox = newInbox();
  await inbox.post({ messages: [drop('a'), drop('b')] });
  const p = page(inbox);
  let asked = '';
  p.kind('drop', { card: { open: true }, extra: (_body, _foot, _close, msg) => { asked = msg.id; }, along: () => ['drop:b'] });
  await p.look();
  const { h } = p.shown[0];
  assert.equal(h.card.open, true);
  h.extra(null, null, null);
  assert.equal(asked, 'drop:a', 'what a kind adds to its card knows which message it is');
  h.run();
  await settle();
  assert.deepEqual(p.marks, ['drop.card', 'drop.open']);
  assert.deepEqual(p.opened, ['a']);
  const told = (await inbox.view('dashboard')).messages;
  assert.deepEqual(told.filter((m) => m.readAt).map((m) => m.id).sort(), ['drop:a', 'drop:b']);
  assert.deepEqual(p.shown.length, 1, 'the one read with it does not come up after');
});

// ── The count on the buttons that open the Store ───────────────────────────
function dotRig({ seen, drops, entries = [], updates = 0 }) {
  const asked = [];
  /** @type {any} */
  let dot = null;
  const mk = () => ({ textContent: '', title: '', isNew: null, classList: { toggle(_name, on) { dot.isNew = on; } }, remove() { dot = null; } });
  const btn = { querySelector: () => dot, appendChild: (node) => { dot = node; } };
  /** @type {any} */
  const window = {
    CommunityGalleryWords: { t: (_key, fallback) => fallback, el: mk },
    CommunityGallerySeen: { readSeenIds: () => seen },
  };
  vm.runInNewContext(read('community-gallery/store-dot.js'), { window, document: { querySelectorAll: () => [btn] } });
  const api = async (url) => {
    asked.push(url);
    if (url === '/api/community/drops') return drops;
    return { ok: true, entries };
  };
  const made = window.CommunityGalleryStoreDot({ api, findUpdates: async () => new Array(updates).fill({}) });
  return { asked, dot: async () => { made.refreshStoreDot(); await settle(); return dot; } };
}

test('a Store never opened still shows the paid news, and nothing with the switch off', async () => {
  const fresh = dotRig({ seen: null, drops: { ok: true, drops: [{ id: 'a' }, { id: 'b' }], unread: 2 }, entries: [{ id: 'a' }, { id: 'b' }, { id: 'free' }] });
  const dot = await fresh.dot();
  assert.deepEqual([dot.textContent, dot.isNew, dot.title], ['2', true, 'New'], 'the news only, not the whole catalog');
  assert.ok(fresh.asked.includes('/api/community/drops'));
  assert.equal(await dotRig({ seen: null, drops: { ok: true, drops: [], unread: 0 } }).dot(), null, 'switch off: the engine names none');
  assert.equal(await dotRig({ seen: null, drops: { ok: false, drops: [], unread: 0 } }).dot(), null, 'not known: no dot');
});

test('updates and new entries are one count, red while something can be updated', async () => {
  const both = await dotRig({ seen: new Set(['old']), entries: [{ id: 'old' }, { id: 'n1' }, { id: 'n2' }], updates: 1 }).dot();
  assert.deepEqual([both.textContent, both.isNew, both.title], ['3', false, 'Updates · New']);
  const onlyNew = await dotRig({ seen: new Set(['old']), entries: [{ id: 'old' }, { id: 'n1' }] }).dot();
  assert.deepEqual([onlyNew.textContent, onlyNew.isNew, onlyNew.title], ['1', true, 'New']);
});

// ── The card on a phone ─────────────────────────────────────────────────
// Found by tools/bit-messages-check (BM_ONLY=news): at 320x568 the French and Russian news ran
// off the top, and the cross was 40 pixels wide.
test('on a phone a tall card ends under the top of the screen, and its cross is a touch target', () => {
  const css = readFileSync(new URL('../components/BitMessage/BitMessage.css', import.meta.url), 'utf8');
  const dock = readFileSync(new URL('../components/PhoneView/PhoneViewDock.css', import.meta.url), 'utf8');
  // The dock lifts the card by its height, the ticker's and 12 pixels...
  assert.match(dock, /\.is-phone \.bm-card,[^{]*\{\s*bottom: calc\(var\(--ph-dock-h, 64px\) \+ var\(--ph-bottom-lift, 0px\) \+ 12px\);/);
  // ...so the height it may take is the screen less that lift and 16 pixels at the top.
  assert.match(css, /\.is-phone \.bm-card:not\(\.is-face\) \{ max-height: calc\(calc\(100vh \* var\(--xe-vp, 1\)\) - var\(--ph-dock-h, 64px\) - var\(--ph-bottom-lift, 0px\) - 28px\); \}/);
  const cross = /\.bm-x \{[^}]*width: (\d+)px;/.exec(css);
  assert.ok(cross && Number(cross[1]) >= 44, 'the cross is ' + (cross && cross[1]) + ' pixels wide');
  assert.match(css, /\.bm-x \{ min-height: 44px;/);
});
