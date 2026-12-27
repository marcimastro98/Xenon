// js/usage-marks/usage-marks.js: after "Not sure what to do with it" Bit's day-3 card offers
// things to try on this PC, each one only when Xenon can see it fits here, set up with one
// tap, with Undo where something was placed. Driven through the real card
// (js/bit-message-card/), on a small DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CARD = readFileSync(join(HERE, '..', 'js', 'bit-message-card/bit-message-card.js'), 'utf8');
const MARKS = readFileSync(join(HERE, '..', 'js', 'usage-marks/usage-marks.js'), 'utf8');

const settle = () => new Promise((r) => setImmediate(r));

function rig({
  layers = true, frameStats = true, sessions = [{ game: 'g', avgFps: 92 }], placed = [], paired = false,
  playing = true, mediaHere = false, remote = false, dashboard = true, placeOk = true, removeOk = true,
} = {}) {
  const { document } = makeDom();
  if (dashboard) {
    const overlay = document.createElement('div');
    overlay.id = 'settings-overlay';
    document.body.append(overlay);
  }
  const media = document.createElement('section');
  media.setAttribute('data-dashboard-widget', 'media');
  document.body.append(media);
  const posts = [];
  const went = [];
  const opened = [];
  const timers = [];
  const kinds = new Map();
  const window = {
    __xenonRemote: remote,
    __surfaceHasPairedDevice: async () => paired,
    UsageAskWalk: { openPhone: async () => { opened.push('phone'); } },
    DashboardPager: { isOnCurrentPage: () => mediaHere, goToPageOf: (el) => { went.push(el); return true; } },
    BitMessages: { kind: (name, parts) => kinds.set(name, parts), firstLine: (s) => s, file: async () => false },
    addEventListener() {},
    dispatchEvent() {},
    t: (k) => 'T:' + k,
  };
  const fetch = async (url, opts = {}) => {
    const answer = (v) => ({ ok: true, json: async () => v });
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      posts.push([url, body]);
      if (url === '/actions/run' && body.type === 'layerPlace') return answer(placeOk ? { ok: true, placed: { id: 'w-7' } } : { ok: false, error: 'failed' });
      if (url === '/actions/run' && body.type === 'layerRemove') return answer(removeOk ? { ok: true, removed: 1 } : { ok: false, error: 'failed' });
      return answer({ ok: true });
    }
    if (url === '/actions/catalog') return answer({ capabilities: { layers, frameStats } });
    if (url === '/perf/sessions?limit=20') return answer({ ok: true, sessions });
    if (url === '/api/checkin') return answer({ due: false });
    throw new Error('unexpected ' + url);
  };
  const ctx = {
    window, document, console, fetch, SERVER: '', CustomEvent: class {},
    hubSettings: { layers: { widgets: placed } },
    mediaData: playing ? { active: true, title: 'Song' } : null,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
  };
  vm.createContext(ctx);
  vm.runInContext(CARD, ctx);
  vm.runInContext(MARKS, ctx);
  const msg = { id: 'checkin:day3', kind: 'checkin', title: 'Is Xenon working for you?', poll: { options: [{ id: 'purpose', label: 'Not sure' }, { id: 'useful', label: 'Yes' }] } };
  const parts = kinds.get('checkin');
  const done = [];
  const handlers = {
    tr: (k) => k,
    bit: (parent) => { parent.append(document.createElement('i')); return { destroy() {} }; },
    read() {}, run() {}, done: () => done.push(1),
    answer: (option) => parts.answer(msg, option),
    after: (option, card) => parts.after(msg, option, card),
  };
  window.XenonBitCard.card(msg, handlers);
  const buttons = (sel) => document.querySelectorAll(sel);
  const press = (sel, text) => [...buttons(sel)].find((b) => b.textContent === text).click();
  // `start.open` is said at load (readyState is complete here): only the uses' counts matter.
  const marks = () => posts.filter(([u, b]) => u === '/api/usage/mark' && b.id !== 'start.open').map(([, b]) => b.id);
  return { document, posts, went, opened, timers, done, press, buttons, marks, root: () => document.querySelector('.bm-card') };
}

const labels = (r) => [...r.buttons('.bm-answer')].map((b) => b.textContent);

test('"Not sure what to do with it" brings the things that fit this PC, counted once, never which', async () => {
  const r = rig();
  r.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  assert.deepEqual(labels(r), ['T:checkin_use_fps', 'T:checkin_use_music', 'T:checkin_use_phone']);
  assert.equal(r.document.querySelector('.bm-title').textContent, 'T:checkin_uses_title');
  assert.ok(r.root().classList.contains('is-thanks'), 'never folded back into the answered question');
  assert.deepEqual(r.marks(), ['checkin.uses']);
  assert.deepEqual(r.posts.find(([u]) => u === '/api/checkin/answer')[1], { reason: 'purpose' }, 'the answer is still sent');
});

test('the FPS over games is placed with one tap, and Undo takes away exactly what was placed', async () => {
  const r = rig();
  r.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  r.press('.bm-answer', 'T:checkin_use_fps');
  await settle(); await settle();
  assert.deepEqual(r.posts.find(([u, b]) => u === '/actions/run' && b.type === 'layerPlace')[1],
    { type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });
  assert.equal(r.document.querySelector('.bm-line').textContent, 'T:checkin_use_fps_done');
  assert.deepEqual(r.marks(), ['checkin.uses', 'checkin.use']);
  r.press('.bm-quiet', 'T:checkin_use_undo');
  r.press('.bm-quiet', 'T:checkin_use_undo');
  await settle(); await settle();
  assert.deepEqual(r.posts.filter(([, b]) => b.type === 'layerRemove'), [['/actions/run', { type: 'layerRemove', target: 'w-7' }]], 'taken back once');
  assert.equal(r.root(), null, 'the card is gone');
  assert.equal(r.done.length, 1);
});

test('a double tap sets a use up once, and an Undo that fails says so', async () => {
  const r = rig({ removeOk: false });
  r.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  r.press('.bm-answer', 'T:checkin_use_fps');
  r.press('.bm-answer', 'T:checkin_use_fps');
  await settle(); await settle();
  assert.equal(r.posts.filter(([, b]) => b.type === 'layerPlace').length, 1, 'one overlay');
  assert.deepEqual(r.marks(), ['checkin.uses', 'checkin.use'], 'tried counted once');
  r.press('.bm-quiet', 'T:checkin_use_undo');
  await settle(); await settle();
  assert.equal(r.document.querySelector('.bm-line').textContent, 'T:checkin_undo_failed');
  assert.ok(r.root(), 'the card stays to say it');
  assert.equal(r.done.length, 0);
});

test('a place that fails says so and changes nothing; the music goes to its page; the phone opens its step', async () => {
  const bad = rig({ placeOk: false });
  bad.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  bad.press('.bm-answer', 'T:checkin_use_fps');
  await settle(); await settle();
  assert.equal(bad.document.querySelector('.bm-title').textContent, 'T:checkin_use_failed_title');
  assert.equal(bad.buttons('.bm-quiet').length, 0, 'nothing to undo');

  const music = rig();
  music.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  music.press('.bm-answer', 'T:checkin_use_music');
  await settle();
  assert.equal(music.went.length, 1);
  assert.equal(music.document.querySelector('.bm-line').textContent, 'T:checkin_use_music_done');

  const phone = rig();
  phone.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  phone.press('.bm-answer', 'T:checkin_use_phone');
  await settle();
  assert.deepEqual(phone.opened, ['phone']);
  assert.equal(phone.root(), null, 'the step takes the screen; the card closes');
});

test('only what Xenon can see fits here is offered', async () => {
  const cases = [
    [{ frameStats: false }, 'no frame reader (a Mac)'],
    [{ layers: false }, 'no widgets over games here'],
    [{ sessions: [{ game: 'g', avgFps: 0 }] }, 'no game was ever read'],
    [{ placed: [{ widget: 'perf', surface: 'overlay' }] }, 'the FPS already sit over games'],
  ];
  for (const [opts, why] of cases) {
    const r = rig(opts);
    r.press('.bm-answer', 'Not sure');
    await settle(); await settle();
    assert.ok(!labels(r).includes('T:checkin_use_fps'), why);
  }
  for (const [opts, why] of [[{ playing: false }, 'nothing plays'], [{ mediaHere: true }, 'the music is on this page']]) {
    const r = rig(opts);
    r.press('.bm-answer', 'Not sure');
    await settle(); await settle();
    assert.ok(!labels(r).includes('T:checkin_use_music'), why);
  }
  const p = rig({ paired: true });
  p.press('.bm-answer', 'Not sure');
  await settle(); await settle();
  assert.ok(!labels(p).includes('T:checkin_use_phone'), 'a phone is paired');
});

test('nothing more for another answer, with nothing that fits, on a phone or away from the dashboard', async () => {
  const other = rig();
  other.press('.bm-answer', 'Yes');
  await settle(); await settle();
  assert.equal(other.document.querySelector('.bm-title').textContent, 'bm_thanks');
  for (const opts of [
    { frameStats: false, playing: false, paired: true },
    { remote: true },
    { dashboard: false },
  ]) {
    const r = rig(opts);
    r.press('.bm-answer', 'Not sure');
    await settle(); await settle();
    assert.equal(r.buttons('.bm-answer').length, 0, JSON.stringify(opts));
    assert.equal(r.document.querySelector('.bm-title').textContent, 'bm_thanks', 'the thank-you as before');
    assert.deepEqual(r.marks(), [], 'nothing offered, nothing counted');
  }
});
