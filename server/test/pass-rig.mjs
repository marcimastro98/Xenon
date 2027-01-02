// The windows of the supporter pass on a small page: the real files, the real words of a language
// and the real prices, with the server, the timers and the links in the test's hands.
//
// NOT a test file (the runner's glob is *.test.mjs).
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const require = createRequire(import.meta.url);
const Xenon = { constants: require('../../packages/core/src/constants.js'), format: require('../../packages/core/src/format.js') };
const FILES = ['supporter-pass', 'pass-show', 'pass-window', 'support-sheet', 'support-paid', 'trial-first-views', 'trial-sheet', 'trial-pass-ui'];

const { FACTS } = require('../js/store-supporters/supporter-pass.js');
/** The lines a pass holds ('offer' or 'week') in the words of a language, as the page writes them. */
export const factLines = (words, kind) => FACTS[kind].map(([, key]) => words[key].replace('{n}', '300'));

/**
 * `answers`: path -> what the server says to it (a function is given the body); anything else gets
 * null. `settings`: the dashboard's saved settings. `remote`: a paired phone.
 */
export function passPage({ lang = 'en', answers = {}, settings = {}, remote = false } = {}) {
  const { document } = makeDom();
  const words = require(`../js/i18n/${lang}.js`);
  const calls = []; const opened = []; const marks = []; const toasts = []; const held = [];
  const heard = {}; const timers = []; const storage = new Map();
  const svg = () => { const n = document.createElement('svg'); n.setAttribute('viewBox', '-3 -5 18 16'); return n; };
  const window = {
    __xenonRemote: remote, Xenon,
    t: (key) => words[key] ?? key,
    addEventListener: (type, fn) => { (heard[type] ||= []).push(fn); },
    dispatchEvent: (e) => { (heard[e.type] || []).forEach((fn) => fn(e)); return true; },
    open: (url) => { opened.push(url); },
    matchMedia: () => ({ matches: true }), // less motion: every move is over at once
    DialogFocus: { hold: (sheet, o) => { const h = { sheet, ...o, gone: false }; held.push(h); return () => { h.gone = true; }; } },
    XenonUsageMarks: { mark: (id) => marks.push(id) },
    XenonToast: { show: (o) => toasts.push(o) },
    BitAiSwitch: { isOn: () => true },
    BitApp: { state: () => null, showIcon: (host) => host.append(svg()) },
    CommunityGallery: { shotUrl: (id, n, ext) => `/shots/${id}-${n}.${ext}`, kindIcon: svg },
    openSettings: (cat) => opened.push(`settings:${cat}`),
  };
  const context = vm.createContext({
    window, document, lang, Intl, console, AbortController, URL, SERVER: '', hubSettings: settings,
    _hubHydratedFromServer: true,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    Event: class { constructor(type) { this.type = type; } },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = () => {}; },
    fetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : undefined;
      calls.push({ url, body });
      const said = answers[url];
      if (said === undefined) throw new Error('offline');
      return { json: async () => (typeof said === 'function' ? said(body) : said) };
    },
  });
  for (const file of FILES) vm.runInContext(readFileSync(new URL(`../js/store-supporters/${file}.js`, import.meta.url), 'utf8'), context, { filename: file });

  const texts = (sel, root = document) => root.querySelectorAll(sel).map((n) => n.textContent);
  return {
    window, document, words, calls, opened, marks, toasts, held, timers, storage, texts,
    sheet: () => document.querySelector('.support-sheet'),
    one: (sel) => document.querySelector(sel),
    /** Presses the first key whose words start with `label`, and lets what follows happen. */
    async press(label) {
      const key = document.querySelectorAll('button, a').find((n) => n.textContent.startsWith(label) && !n.hidden);
      if (!key) throw new Error(`no key "${label}" in: ${texts('button, a').join(' | ')}`);
      key.click();
      await settle(40);
    },
    /** A click as the window hears it, before the page does. */
    clickOn(node) {
      const e = { target: node, button: 0, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
      (heard.click || []).forEach((fn) => fn(e));
      return e;
    },
    /** Runs more of the app on this page. */
    run: (code) => vm.runInContext(code, context),
    settle: () => settle(40),
  };
}
