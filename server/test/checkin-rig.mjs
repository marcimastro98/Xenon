// Bit's day-3 card driven for real on a small DOM: the card (js/bit-message-card/), what goes on
// after an answer (js/usage-marks/usage-marks.js), and the support ask it borrows from
// (js/store-supporters/). The engine, the settings and the two sheets are stand-ins.
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (file) => readFileSync(join(HERE, '..', file), 'utf8');
const CARD = read('js/bit-message-card/bit-message-card.js');
const MARKS = read('js/usage-marks/usage-marks.js');
const ASK = read('js/store-supporters/support-card.js');
const SHEET = read('js/store-supporters/support-sheet.js');
const PASS = read('js/store-supporters/supporter-pass.js');
const SHOW = read('js/store-supporters/pass-show.js');
const core = createRequire(import.meta.url);
const constants = core('../../packages/core/src/constants.js');
const format = core('../../packages/core/src/format.js');

export const settle = () => new Promise((r) => setImmediate(r));
export const labels = (r) => [...r.buttons('.bm-answer')].map((b) => b.textContent);

/**
 * `support` is what this install is, for the ask: `saved` a supporter code (null: the engine did
 * not say), `asked` before, `known` the stored settings are in, `week` the free week still to have,
 * `sheet` the page has the support sheet.
 */
export function rig({
  layers = true, frameStats = true, sessions = [{ game: 'g', avgFps: 92 }], placed = [], paired = false,
  playing = true, mediaHere = false, remote = false, dashboard = true, placeOk = true, removeOk = true, words = {}, support = {},
} = {}) {
  const { saved = false, asked = false, known = true, week = true, sheet = true } = support;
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
  const ask = { asked, times: 0 };
  const window = {
    Xenon: { constants, format },
    __xenonRemote: remote,
    __surfaceHasPairedDevice: async () => paired,
    UsageAskWalk: { openPhone: async () => { opened.push('phone'); } },
    DashboardPager: { isOnCurrentPage: () => mediaHere, goToPageOf: (el) => { went.push(el); return true; } },
    BitMessages: { kind: (name, parts) => kinds.set(name, parts), firstLine: (s) => s, file: async () => false },
    XenonStartupCards: {
      supportAskDismissed: () => ask.asked,
      rememberSupportAsk: () => { ask.asked = true; ask.times += 1; },
      usageHistory: () => (known ? { firstRunDay: new Date().toISOString().slice(0, 10), usageDays: 2 } : null),
    },
    TrialPass: { available: async () => week, openTry: (source) => opened.push('week:' + source) },
    addEventListener() {},
    dispatchEvent() {},
    t: (k) => words[k] ?? 'T:' + k,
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
    if (url === '/api/community/supporter' && saved !== null) return answer({ ok: true, saved });
    if (url === '/api/community/catalog') return answer({ entries: [] });
    throw new Error('unexpected ' + url);
  };
  const ctx = {
    window, document, console, fetch, SERVER: '', CustomEvent: class {}, Intl, lang: 'en',
    hubSettings: { layers: { widgets: placed } },
    mediaData: playing ? { active: true, title: 'Song' } : null,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
  };
  vm.createContext(ctx);
  for (const source of [PASS, SHOW, CARD, MARKS, ASK, ...(sheet ? [SHEET] : [])]) vm.runInContext(source, ctx);
  // The sheet itself has its own tests: here it is enough to see it asked for, and how.
  if (sheet) window.SupportSheet = { ...window.SupportSheet, open: (source) => opened.push('sheet:' + source) };
  const options = [{ id: 'purpose', label: 'Not sure' }, { id: 'useful', label: 'Yes' }, { id: 'heavy', label: 'Too heavy' }];
  const msg = { id: 'checkin:day3', kind: 'checkin', title: 'Is Xenon working for you?', poll: { options } };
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
  const press = (sel, text) => [...buttons(sel)].find((b) => b.textContent.startsWith(text)).click();
  // `start.open` is said at load (readyState is complete here): only the uses' counts matter.
  const marks = () => posts.filter(([u, b]) => u === '/api/usage/mark' && b.id !== 'start.open').map(([, b]) => b.id);
  return { document, posts, went, opened, timers, done, press, buttons, marks, ask, root: () => document.querySelector('.bm-card') };
}
