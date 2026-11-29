// Bit offers desktop widgets once, a few days after a first run that chose the dashboard alone
// (js/first-run/desk-offer.js). The first question now recommends the dashboard by itself where
// it has a screen of its own; this is the second chance for the widgets, never a nag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync as readFileSyncRaw } from './browser-source.mjs';
import { makeDom, settle } from './mini-dom.mjs';

const readFileSync = (p) => readFileSyncRaw(p, 'utf8').replace(/\r\n/g, '\n');
const src = (p) => readFileSync(new URL('../' + p, import.meta.url));
const OFFER = src('js/first-run/desk-offer.js');
// The plan reads the page's own settings global, so it runs in the page here too.
const PLAN = ['js/first-run/usage-mode.js', 'js/alerts/screen-name.js', 'js/first-run/usage-ask-plan.js'].map(src);

const DAY = 86400000;
const dayAgo = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
const LAYOUT = { widgets: { media: { visible: true }, agenda: { visible: true }, system: { visible: true }, weather: { visible: false } } };

function load({ usageMode = 'dashboard', seen = false, firstRunDay = dayAgo(6), usageDays = 4, layout = LAYOUT, refuse = [], platform = 'win32' } = {}) {
  const { document } = makeDom();
  const filed = [];
  const kinds = {};
  const placed = [];
  const toasts = [];
  const modes = [];
  const saves = [];
  const ctx = {
    document, console, Date, Promise, JSON, Object, Array, Number, Math,
    SERVER: '',
    t: (k) => k,
    hubSettings: { usageMode, deskOfferSeen: seen, dashboardLayout: layout },
    normalizeSettings: (v) => v,
    saveHubSettings: () => saves.push(true),
    XenonStartupCards: { whenReady: (cb) => cb(), usageHistory: () => ({ firstRunDay, usageDays }) },
    BitMessages: {
      kind: (name, parts) => { kinds[name] = parts; },
      firstLine: (s) => s.split('. ')[0],
      file: async (list) => { filed.push(...list); return true; },
    },
    XenonToast: { show: (o) => toasts.push(o) },
    updateUsageMode: async (m) => { modes.push(m); },
    fetch: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      placed.push(body);
      return { ok: true, json: async () => (refuse.includes(body.widget) ? { ok: false, error: 'no' } : { ok: true }) };
    },
    addEventListener: () => {},
    XenonPlatform: platform,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const code of PLAN) vm.runInContext(code, ctx);
  vm.runInContext(OFFER, ctx);
  return { ctx, document, filed, kinds, placed, toasts, modes, saves };
}

// The card as the inbox would open it: the kind's extra fills the body and returns the key.
function open(d) {
  const body = d.document.createElement('div');
  const foot = d.document.createElement('div');
  let closed = 0;
  const key = d.kinds.desk.extra(body, foot, () => { closed += 1; }, d.filed[0]);
  return { body, key, closed: () => closed };
}

test('filed once for a dashboard-only install after four days and three days of use, and remembered', async () => {
  const d = load();
  await settle();
  assert.equal(d.filed.length, 1);
  assert.deepEqual({ id: d.filed[0].id, kind: d.filed[0].kind, surface: d.filed[0].surface }, { id: 'desk:offer', kind: 'desk', surface: 'dashboard' });
  assert.equal(d.ctx.hubSettings.deskOfferSeen, true, 'remembered the moment it is filed');
  assert.equal(d.saves.length, 1);
  assert.equal(d.kinds.desk.card.quiet, 'bm_not_now', 'the other key says "Not now", not "OK"');
});

test('never filed too early, twice, or where widgets are already on', async () => {
  const cases = [
    { firstRunDay: dayAgo(2) },
    { usageDays: 2 },
    { firstRunDay: '' },
    { seen: true },
    { usageMode: 'both' },
    { usageMode: 'widgets' },
    { usageMode: '' },
  ];
  for (const c of cases) {
    const d = load(c);
    await settle();
    assert.deepEqual(d.filed, [], JSON.stringify(c));
  }
});

test('the card shows and adds two widgets the dashboard does not show, then turns the widgets on', async () => {
  const d = load();
  await settle();
  const card = open(d);
  assert.equal(card.body.children[0].children[0].src, 'assets/first-run/desk.webp');
  const pics = card.body.children[0].children[1].children.map((img) => img.src);
  assert.deepEqual(pics, ['assets/first-run/widget-weather.webp', 'assets/first-run/widget-calendar.webp']);
  card.key.click();
  await settle(20);
  assert.equal(card.closed(), 1);
  assert.deepEqual(d.placed.map((a) => a.widget), ['weather', 'calendar']);
  assert.ok(d.placed.every((a) => a.type === 'layerPlace' && a.surface === 'desktop'));
  assert.deepEqual(d.modes, ['both'], 'the main screen is turned on so they show');
  assert.equal(d.toasts[0].type, 'success');
});

test('nothing placed: the mode stays and the toast says so', async () => {
  const d = load({ refuse: ['weather', 'calendar'] });
  await settle();
  open(d).key.click();
  await settle(20);
  assert.deepEqual(d.modes, []);
  assert.equal(d.toasts[0].type, 'error');
});

// A Windows taskbar under the widgets told a Mac that the picture was of another computer (29 Nov 2026).
test("on a Mac the widgets sit on a Mac's desktop", async () => {
  const d = load({ platform: 'darwin' });
  await settle();
  assert.equal(open(d).body.children[0].children[0].src, 'assets/first-run/desk-mac.webp');
});

test('loaded only in the app window, with its strings in every language', () => {
  const companion = src('js/bit-companion/companion.js');
  assert.match(companion, /window\.__XENON_NATIVE__ === true && !\(typeof isLayerPage === 'function' && isLayerPage\(\)\)\) load\(\['js\/first-run\/desk-offer\.js'\]\)/);
  for (const lang of ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pt', 'ru', 'zh']) {
    const text = src(`js/i18n/${lang}.js`);
    for (const key of ['desk_offer_title', 'desk_offer_body', 'desk_offer_add', 'desk_offer_done_title', 'desk_offer_done', 'desk_offer_fail_title', 'desk_offer_fail']) {
      assert.match(text, new RegExp(`\\n {2}${key}: `), `${key} in ${lang}`);
    }
  }
  const server = src('ai/bit-message-clean.js');
  assert.match(server, /'desk'/, 'the inbox accepts the kind');
});

test('Bit is met only once the page has run all its scripts: before usage-ask.js, no question read as none due', () => {
  // WebKit (the Mac app) answers a fetch between two scripts of the page; the birth stage then opened under
  // the first-run question (29 Nov 2026, tools/first-run-journey with XENON_BROWSER=webkit).
  const companion = src('js/bit-companion/companion.js');
  assert.match(companion, /const booted = \(\) => document\.readyState !== 'loading'\n\s+&& \(typeof _hubHydratedFromServer/);
});
