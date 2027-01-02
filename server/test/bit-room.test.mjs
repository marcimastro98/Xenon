// The Bit's room in the Store (js/bit-companion/room.js, mode 'store'): the same stage as its sheet,
// filling the Store's "Your Bit" view, with no close of its own; each item the person's own Bit
// wearing it, with its price; a tap tries it on for free with the same keep step; an owned item goes
// on or off; its computer opens the stage of its birth (birth.js), never in here. The Store's rail row and the Sparks view's card lead here.
// Every seed here is made up.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const BIT_ENGINE = require('./fixtures/bit-engine.json');
const CONSTANTS = require('../../packages/core/src/constants.js');
const FORMAT = require('../../packages/core/src/format.js');
const src = (p) => readFileSync(join(SERVER, p), 'utf8');
const ROOM = ['wardrobe-keep', 'wardrobe-tabs', 'wardrobe-worn', 'wardrobe-looks', 'wardrobe-pass', 'wardrobe', 'card-dna', 'card', 'recap', 'clip', 'room-scenery', 'room-panels', 'room-site', 'room', 'store-band'];
const FILES = [...BIT_ENGINE, 'shared/src/bit-sets.js', 'js/ai/bit-app.js', 'js/store-supporters/supporter-pass.js', ...ROOM.map((f) => `js/bit-companion/${f}.js`)];
// The supporters' items come with the view, as the hub made them (server/bit/items.js).
const HUB_ITEMS = require('./fixtures/bit-hub-items.json').map((it) => ({ ...it, offered: true }));
const SEED = '0123456789abcdef';
const born = (more = {}) => ({
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'corner', reactions: 'normal', sounds: false, classic: false },
  seed: SEED, number: 1284, local: false, born: '2026-11-24T20:00:00.000Z', name: '', worn: ['cap'], owned: ['cap'], days: 3, traits: [], items: HUB_ITEMS,
  shown: true, page: 'https://xenon-app.com/bit.html#1284', ...more,
});

function rig({ answers = {} } = {}) {
  const { document } = makeDom();
  const posts = [];
  const seen = []; // the anonymous counts (BitApp.seen), kept apart from what the room asks
  const timers = []; // never run by themselves: a test runs them in time order
  const winHandlers = {};
  const ctx = {
    console, Math, Promise, queueMicrotask, Object, Array, String, Number, Set, Map, JSON, RegExp, Date, AbortController,
    document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn, ms) => timers.push({ fn, ms, at: (timers.now || 0) + (ms || 0) }), clearTimeout() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    addEventListener: (type, fn, opts) => {
      (winHandlers[type] ||= []).push(fn);
      opts?.signal?.addEventListener?.('abort', () => { winHandlers[type] = winHandlers[type].filter((f) => f !== fn); });
    },
    removeEventListener() {},
    dispatchEvent: (e) => { (winHandlers[e.type] || []).forEach((fn) => fn(e)); return true; },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    t: (key) => key,
    lang: 'en',
    SERVER: '',
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    fetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : undefined;
      if (url === '/api/bit/seen') { seen.push(body.what); return { json: async () => ({ ok: true }) }; }
      if (body !== undefined) posts.push({ url, body });
      const answer = answers[url];
      const out = typeof answer === 'function' ? answer(body) : answer || { ok: false, error: 'offline' };
      return { json: async () => out };
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(src(f), ctx, { filename: f });
  ctx.Xenon.format = FORMAT;
  const view = document.createElement('div');
  document.body.append(view);
  const open = () => ctx.BitRoom.store(view);
  const card = (id) => view.querySelector(`.broom-card[data-item="${id}"]`);
  const tab = (id) => view.querySelector(`.broom-tab[data-tab="${id}"]`);
  const lines = () => view.querySelectorAll('.broom-keep-line').map((p) => p.textContent);
  // Runs the timers due by `until` ms, in time order, the ones they set included.
  const run = (until) => {
    for (;;) {
      const next = timers.filter((x) => !x.done && x.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) return;
      next.done = true;
      timers.now = next.at;
      next.fn();
    }
  };
  return { ctx, view, posts, seen, open, card, tab, lines, winHandlers, run, tell: (bit) => ctx.BitApp.heard(bit) };
}

test("the Store's view is the Bit's room: its own items first, the shop priced, this month's and the next supporter item", (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-25T12:00:00Z') });
  const r = rig();
  r.tell(born({ owned: ['cap', 'guitar'] }));
  const room = r.open();
  assert.ok(room, 'a room');
  assert.ok(r.view.querySelector('.broom.is-store .broom-stage .broom-bit'), 'the big Bit on its stage');
  assert.equal(r.view.querySelector('.broom-tools').children.length, 1, 'its settings, and no close: the Store has its own');

  const beanie = r.card('beanie');
  assert.ok(beanie.querySelector('.broom-card-art svg rect'), "drawn cell by cell in this Bit's colours");
  assert.equal(beanie.querySelector('.broom-price').textContent, '50');
  assert.equal(beanie.getAttribute('aria-label'), 'mybit_item_beanie, gallery_sparks_price');
  const guitar = r.card('guitar');
  assert.equal(guitar.dataset.source, 'mine');
  assert.equal(guitar.querySelector('.broom-tag').textContent, 'mybit_shelf_owned');
  assert.equal(guitar.querySelector('.broom-price'), null, 'its own: no price');
  const prices = r.view.querySelectorAll('.broom-card[data-source="shop"] .broom-price').map((p) => Number(p.textContent));
  assert.ok(prices.every((n, i) => !i || n >= prices[i - 1]), 'cheapest first');
  r.tab('supporter').click();
  assert.ok(r.card('crown') && !r.card('cape') && !r.card('wings'), "the next supporter item, never further ahead");
});

test("supporters' items have their own tab, with the Store's heart; the one still to come is blurred and can't be tried", (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
  const r = rig();
  r.tell(born());
  r.ctx.t = (key) => (key === 'mybit_soon_from' ? 'From {date}' : key);
  r.open();
  assert.equal(r.view.querySelector('.broom-card[data-source="supporter"]'), null, 'not mixed in with everything');
  const tab = r.tab('supporter');
  assert.ok(tab.classList.contains('is-supporter') && tab.querySelector('svg rect'), 'a tab of their own, the heart in pixels');
  assert.equal(tab.querySelector('.broom-tab-word').textContent, 'mybit_group_supporter');
  tab.click();
  const cards = r.view.querySelector('.broom-items').children;
  assert.ok(cards[0].tagName === 'P' && cards[0].classList.contains('broom-intro'), 'it opens with what they are');
  assert.equal(cards[0].textContent, 'mybit_group_supportermybit_group_supporter_linemybit_pass_earlier', 'and what the pass gives');
  assert.ok(cards.slice(1).every((c) => c.dataset.source === 'supporter'), 'only theirs');
  const crown = r.card('crown');
  const cape = r.card('cape');
  assert.ok(crown.classList.contains('is-supporter') && !crown.classList.contains('is-soon'), "December's crown is out");
  assert.ok(crown.querySelector('.broom-tag.is-supporter svg path'), 'the heart');
  assert.equal(crown.querySelector('.broom-tag').textContent, 'mybit_group_supporter');
  assert.ok(cape.classList.contains('is-supporter') && cape.classList.contains('is-soon'), "January's cape is the preview");
  assert.equal(cape.querySelector('.broom-tag').textContent, 'From Jan 1', 'the short month: the long one does not fit under a card');
  assert.match(cape.getAttribute('aria-label'), /From Jan 1/, 'said too, not only blurred');
  assert.equal(cape.getAttribute('aria-disabled'), 'true');
  cape.click();
  assert.equal(r.ctx.BitWardrobe.tried().length, 0, "next month's is only shown");
  assert.equal(cape.getAttribute('aria-pressed'), 'false');
  crown.click();
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), ['crown'], "this month's is tried on");
  r.tab('all').click();
  assert.ok(!r.card('beanie').classList.contains('is-supporter'), 'a shop item stays plain');
  r.card('beanie').click();
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), ['beanie'], 'it comes another way: tried alone');
  const css = src('components/BitCompanion/BitCompanion.css');
  assert.match(css, /\.broom-card\.is-soon \.broom-card-art svg \{ filter: blur\(/);
  assert.match(css, /\.broom-card\.is-supporter \{ background: var\(--broom-brass\); color: var\(--broom-wall\); \}/);
  assert.match(css, /\.broom-card\[aria-disabled='true'\] \{ cursor: default; \}/);
  assert.match(css, /\.broom-card\.is-soon \.broom-tag\.is-supporter span \{ white-space: normal; \}/, 'a long day wraps, never cut');
});

test('a tap tries it on for free, with the same keep step; again takes it off', () => {
  const r = rig();
  r.tell(born());
  r.open();
  r.card('beanie').click();
  assert.equal(r.posts.length, 0, 'trying on asks nothing');
  assert.equal(r.card('beanie').getAttribute('aria-pressed'), 'true');
  assert.equal(r.view.querySelector('.broom-dock .broom-keep-name').textContent, 'mybit_item_beanie');
  assert.deepEqual(r.lines(), ['mybit_shop_line']);
  r.card('beanie').click();
  assert.equal(r.view.querySelector('.broom-keep'), null);
  assert.equal(r.card('beanie').getAttribute('aria-pressed'), 'false');
});

test('an item it owns goes on and off at once, and a no from the server is said', async () => {
  const r = rig({ answers: { '/api/bit/wear': (body) => ({ ok: true, bit: born({ owned: ['cap', 'guitar'], worn: body.worn }) }) } });
  r.tell(born({ owned: ['cap', 'guitar'] }));
  r.open();
  r.card('guitar').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/wear', body: { worn: ['cap', 'guitar'] } });
  assert.equal(r.card('guitar').getAttribute('aria-pressed'), 'true', 'the answer redraws the room');
  r.card('guitar').click();
  await settle();
  assert.deepEqual(r.posts.at(-1).body, { worn: ['cap'] });

  const off = rig();
  off.tell(born({ owned: ['cap', 'guitar'] }));
  off.open();
  off.card('guitar').click();
  await settle();
  assert.equal(off.view.querySelector('.broom-note').textContent, 'mybit_save_failed');
});

test('its Sparks beside the items open the Store\'s Sparks, without closing a sheet that is not there', () => {
  const r = rig();
  let shop = 0;
  let closed = 0;
  r.ctx.BitSheet = { close: () => { closed += 1; } };
  r.ctx.XenonCredits = { state: { status: 'ok', balance: 1250 }, onChange: () => () => {}, openShop: () => { shop += 1; }, refresh() {} };
  r.tell(born());
  r.open();
  const balance = r.view.querySelector('.broom-balance');
  assert.equal(balance.hidden, false);
  assert.equal(balance.textContent, '1,250');
  assert.equal(balance.getAttribute('aria-label'), 'mybit_balance');
  balance.click();
  assert.deepEqual([shop, closed], [1, 0]);
});

test("its computer in the Store opens the stage of its birth; with no Bit known yet the view says it cannot open", () => {
  const r = rig();
  r.tell({ ...born(), hatched: false, stage: 'egg' });
  r.open();
  assert.equal(r.view.querySelector('.broom-card'), null, 'no items before it is born');
  // Unborn it has no rail, so on a wide screen the stage takes the whole room (no empty column beside it).
  assert.equal(r.view.querySelector('.broom-side').children.length, 0);
  assert.match(src('components/BitCompanion/BitCompanion.css'), /\.broom-in:has\(> \.broom-side:empty\) \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.equal(r.view.querySelector('.broom-dock .broom-line').textContent, 'mybit_egg_line');
  const opened = [];
  r.ctx.BitBirth = { open: () => { opened.push(true); return true; } };
  r.view.querySelector('[data-hatch]').click();
  assert.deepEqual(opened, [true], 'the birth has a stage of its own');
  assert.deepEqual(r.posts, [], 'nothing hatches in here');

  const none = rig();
  assert.equal(none.open(), null);
  assert.equal(none.view.querySelector('.cgal-status').textContent, 'mybit_unavailable');
  assert.equal(none.view.querySelector('.broom'), null);
});

test('one room per Store view: opening it again replaces it, and a view taken away stops at the next news', () => {
  const r = rig();
  r.tell(born());
  const first = r.open();
  const second = r.open();
  assert.notEqual(first, second);
  assert.equal(r.view.querySelectorAll('.broom').length, 1);
  assert.equal((r.winHandlers['xenon-bit'] || []).length, 1, 'the first one let go of the news');
  r.view.querySelector('.broom-who').click();
  assert.equal(r.ctx.BitRoom.escape(), true, 'Esc closes its drawer first');
  assert.equal(r.ctx.BitRoom.escape(), false, 'then the Store takes Esc');
  r.view.replaceChildren();
  r.tell(born({ days: 4 }));
  assert.equal((r.winHandlers['xenon-bit'] || []).length, 0, 'gone from the page: it stops');
});

test('the Store lists the room on its rail, gives it Esc first, and the Sparks view sends there', () => {
  const gallery = src('js/community-gallery/community-gallery.js');
  assert.match(gallery, /railRow\('__bit', t\('mybit_title'/);
  assert.match(gallery, /__bit: window\.BitRoom && 'bit'/);
  assert.match(gallery, /window\.BitRoom\.store\(viewEl\)/);
  assert.match(gallery, /if \(window\.BitRoom\?\.escape\(\)\) return;/);
  assert.match(gallery, /SparksStore\.render\(viewEl, \{[^}]*goView \}\)/);
  const sparks = src('js/store-supporters/sparks-store.js');
  assert.match(sparks, /window\.BitRoom && ctx\.goView/);
  assert.match(sparks, /ctx\.goView\('__bit'\)/);
  const page = src('index.html');
  const at = (f) => page.indexOf(`js/bit-companion/${f}.js`);
  // room-site.js and the wardrobe's extra parts come with the companion (companion.js loadSigns), so index.html does not grow; the room asks for them when it draws.
  const LATER = ['room-site', 'wardrobe-worn', 'wardrobe-looks', 'wardrobe-pass'];
  const tagged = ROOM.filter((f) => !LATER.includes(f));
  assert.ok(tagged.every((f, i) => at(f) > 0 && (!i || at(f) > at(tagged[i - 1]))), 'each part before the room that uses it');
  assert.match(src('js/bit-companion/companion.js'), /'js\/bit-companion\/room-site\.js'/);
  assert.match(src('js/bit-companion/companion.js'), /'js\/bit-companion\/wardrobe-worn\.js'/);
  for (const f of ['shared/src/bit-sets.js', 'js/bit-companion/wardrobe-looks.js', 'js/bit-companion/wardrobe-pass.js']) assert.ok(src('js/bit-companion/companion.js').includes(`'${f}'`), f);
  assert.match(src('js/bit-companion/companion.js'), /'components\/BitCompanion\/BitWardrobe\.css'/);
  assert.ok(at('room') < at('sheet'), 'and the room before its sheet');
  assert.equal(at('shelf'), -1, 'the old shelf is gone');
});

test("the rail's tabs: a picture over each word, all, its own and each way they come", () => {
  const r = rig();
  r.tell(born({ owned: ['cap', 'guitar'] }));
  r.open();
  const tabs = r.view.querySelectorAll('.broom-tab');
  assert.deepEqual(tabs.map((b) => b.dataset.tab), ['all', 'mine', 'supporter', 'shop', 'free']);
  for (const b of tabs) {
    assert.ok(b.querySelector('.broom-tab-art svg rect'), `${b.dataset.tab}: a picture`);
    assert.match(b.querySelector('.broom-tab-word').textContent, /^mybit_(tab_all|mine|group_(supporter|shop)|tab_free)$/);
  }
});

test('what it wears: a cell a place on the body, first in the rail; a tap shows that place alone, again all of them', () => {
  const r = rig();
  r.tell(born({ owned: ['cap', 'guitar'] }));
  r.open();
  const W = r.ctx.Xenon.bitWardrobe;
  const row = () => r.view.querySelector('.broom-rail > .broom-worn');
  const cell = (slot) => row().querySelector(`.broom-place[data-place="${slot}"]`);
  assert.equal(r.view.querySelector('.broom-rail').children[0], row(), 'first in the rail');
  assert.equal(row().querySelector('.broom-worn-title').textContent, 'mybit_worn');
  const slots = row().querySelectorAll('.broom-place').map((c) => c.dataset.place);
  assert.deepEqual(slots, [...slots].sort((a, b) => W.PLACES.indexOf(a) - W.PLACES.indexOf(b)), 'in the order of the body');
  assert.ok(slots.includes('head') && slots.includes('hand') && !slots.includes('move'), 'each place it has things for');
  assert.equal(row().querySelector('.broom-places').style.getPropertyValue('--broom-places'), String(slots.length));
  const cap = r.card('cap').querySelector('.broom-card-art svg');
  assert.equal(cell('head').querySelector('svg').getAttribute('viewBox'), cap.getAttribute('viewBox'), 'the head: the cap it wears, drawn');
  assert.ok(!cell('head').classList.contains('is-empty'));
  assert.equal(cell('head').querySelector('.broom-place-word').textContent, 'mybit_slot_head');
  assert.equal(cell('head').getAttribute('aria-label'), 'mybit_worn_on');
  assert.ok(cell('hand').classList.contains('is-empty'), 'its guitar is its own but not on: the hand is empty');
  assert.equal(cell('hand').getAttribute('aria-label'), 'mybit_worn_none');

  cell('head').click();
  assert.equal(cell('head').getAttribute('aria-pressed'), 'true', 'drawn again, the head chosen');
  const shown = r.view.querySelectorAll('.broom-card[data-item]');
  assert.ok(shown.length > 1 && shown.every((c) => W.item(c.dataset.item).slot === 'head'), 'only what goes on the head');
  assert.equal(r.view.querySelector('.broom-card.is-random'), null, 'no look at random for one place');
  r.card('beanie').click();
  assert.ok(cell('head').classList.contains('is-trying'), 'what it tries on shows in its place');
  assert.equal(cell('head').getAttribute('aria-label'), 'mybit_worn_trying');
  cell('head').click();
  assert.equal(cell('head').getAttribute('aria-pressed'), 'false');
  assert.ok(r.view.querySelectorAll('.broom-card[data-item]').some((c) => W.item(c.dataset.item).slot !== 'head'), 'all of them again');
});

test('the big Bit stands out of its home, so what it wears reads; its home shows while asked for', () => {
  const r = rig();
  r.tell(born({ owned: ['cap', 'hut'], worn: ['cap', 'hut'] }));
  r.open();
  const slots = () => Array.from(r.ctx.BitWardrobe.preview().worn, (it) => it.slot);
  const room = r.view.querySelector('.broom');
  assert.deepEqual(slots(), ['head'], 'the cap on, the hut left out');
  assert.ok(!room.classList.contains('is-home') && !r.ctx.BitWardrobe.homeShown());
  r.view.querySelector('.broom-place[data-place="home"]').click();
  assert.deepEqual(slots(), ['head', 'home'], 'its place chosen: the hut is back');
  assert.ok(room.classList.contains('is-home'), 'and the room knows, for its size');
  r.view.querySelector('.broom-place[data-place="home"]').click();
  assert.ok(!room.classList.contains('is-home'));
  const css = src('components/BitCompanion/BitWardrobe.css');
  assert.match(css, /\.broom:not\(\.is-home\) \.broom-bit \{ width: min\(calc\(62 \* var\(--c\)\), var\(--broom-fit\)\); \}/, 'a size up out of its home, never into its name');
});

// At every screen size the Bit stays in sight: the stage never drops under its floor, the Bit never grows into the
// band with its name, a small stage keeps only the name and number, and the Sparks leave the tabs the whole rail.
test('the room keeps its Bit whole and clear of its name at every size', () => {
  const room = src('components/BitCompanion/BitCompanion.css');
  const own = src('components/BitCompanion/BitWardrobe.css');
  assert.match(room, /\.broom-in \{[^}]*grid-template-rows: minmax\(min-content, 1fr\) minmax\(0, auto\);/, 'the rail under it never squeezes the stage away');
  assert.match(room, /\.broom-stage \{[^}]*grid-template-rows: minmax\(max\(150px, 30cqh\), 1fr\) auto;/, 'the stage has a floor');
  assert.match(own, /--broom-fit: calc\(\(100cqh - 14 \* var\(--c\) - var\(--broom-band\)\) \* 18 \/ 16\)/, 'the Bit fits under the band, the light over its hat too');
  const small = own.match(/@container broom-stage \(max-width: 620px\) or \(max-height: 420px\) \{([\s\S]*?)\n\}/);
  assert.ok(small, 'a rule for a small stage');
  assert.match(small[1], /\.broom-rare, \.broom-site \{ display: none; \}/, 'how rare it is and its page stay in its drawer');
  assert.match(own, /@container broom-stage \(min-aspect-ratio: 12 \/ 5\) \{ \.broom-theatre > \* \{ --broom-band: 0px; \} \}/, 'a very wide stage has its name at the side');
  assert.match(own, /\.broom-rail \.broom-balance \{ grid-row: 1; grid-column: 2;/, 'the Sparks beside what it wears, not in the tab row');
  assert.ok(!/flex-direction: column-reverse/.test(room), 'no second Sparks place left in the side layout');
});

// Tab went through some fifty buttons under an open drawer, and with reduced motion the drawer still slid in.
test('an open drawer takes what it covers out of reach, and stays still with reduced motion', () => {
  const room = src('components/BitCompanion/BitCompanion.css');
  assert.match(room, /\.broom\.has-drawer \.broom-side > \* \{ visibility: hidden;/, 'the rail under it');
  assert.match(room, /\.broom\.has-drawer:not\(:has\(\.is-watching\)\) :is\(\.broom-bit, \.broom-dock\) \{ visibility: hidden;/, 'on a phone the Bit and its row too, unless the setup plays on it');
  assert.match(room, /\.broom\.has-drawer \.broom-in \{ grid-template-columns: minmax\(0, 1fr\) var\(--broom-drawer\); \}/, 'beside the stage it is as wide as the rail, so it covers no button of the stage');
  assert.match(room, /:is\(\.broom-side > \*, \.broom-bit, \.broom-dock\) \{ transition: visibility 0s 160ms; \}/, 'gone once the drawer is there, never before');
  const still = room.indexOf('(prefers-reduced-motion: reduce) { .broom-drawer { animation: none; }');
  assert.ok(still > room.indexOf('animation: broom-drawer 160ms') && still > room.indexOf('transition: visibility 0s 160ms'), 'the rules that stop them come after the ones that move them');
});

test('a shop price says its money too, at the dearest Spark; the keep line says it and what is left', () => {
  const r = rig();
  r.ctx.XenonCredits = { PACKS: [{ credits: 500, usd: 5 }, { credits: 1050, usd: 10 }], state: { status: 'ok', balance: 120 } };
  r.tell(born());
  r.open();
  const beanie = r.card('beanie');
  assert.equal(beanie.querySelector('.broom-cost .broom-price').textContent, '50');
  assert.equal(beanie.querySelector('.broom-money').textContent, '0.50\u00a0USD', '500 for 5 USD: a cent a Spark');
  assert.equal(beanie.getAttribute('aria-label'), 'mybit_item_beanie, gallery_sparks_price, 0.50\u00a0USD');
  beanie.click();
  assert.deepEqual(r.lines(), ['mybit_shop_line_paid mybit_you_have']);
  const T = r.ctx.BitTabs;
  assert.equal(T.moneyOf(50, [], 'en'), '', 'no packs known: no money said');
  assert.equal(T.moneyOf(0, [{ credits: 500, usd: 5 }], 'en'), '');
  assert.equal(T.moneyOf(1050, [{ credits: 500, usd: 5 }, { credits: 1050, usd: 10 }], 'en'), '10.50\u00a0USD', 'never cheaper than the smallest pack');
});

test('the wardrobe is counted step by step, anonymously, once each a room', () => {
  const r = rig();
  r.tell(born());
  r.open();
  assert.deepEqual(r.seen, ['room'], 'the room opened');
  r.card('beanie').click();
  r.card('beanie').click();
  r.card('beanie').click();
  assert.deepEqual(r.seen, ['room', 'try'], 'its first try-on, once');
  const keep = src('js/bit-companion/wardrobe-keep.js');
  assert.match(keep, /window\.BitApp\?\.seen\?\.\('keep'\); confirm\(/, 'a keep pressed');
  assert.match(keep, /if \(done\.length && consent\) window\.BitApp\?\.seen\?\.\('buy'\);/, 'a buy with Sparks, not one brought back');
});

test('the share drawer: one choice on top, then only what it makes; its page on the site sits in its settings', () => {
  const r = rig();
  const opened = [];
  r.ctx.ShareCard = { open: (o) => opened.push(o) };
  r.tell(born());
  r.open();
  r.view.querySelectorAll('.broom-dock button').find((b) => b.textContent === 'mybit_share').click();
  const drawer = r.view.querySelector('.broom-drawer');
  const choices = drawer.querySelectorAll('.bitc-share-tabs button');
  assert.deepEqual(choices.map((b) => [b.dataset.share, b.getAttribute('aria-pressed')]), [['card', 'true'], ['setup', 'false']], 'no recorder, no month closed: card and setup');
  const pane = drawer.querySelector('.bitc-share-pane');
  assert.equal(pane.children.length, 1, 'one part at a time');
  assert.ok(pane.querySelector('.bitc-card .bitc-tools .bitc-choice'), 'its card with the ground under it');
  assert.equal(drawer.querySelector('.bitc-site'), null, 'no site choice among the sharing');
  choices[1].click();
  assert.deepEqual(choices.map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  assert.equal(pane.querySelector('.bitc-card'), null, 'the card made way');
  pane.querySelector('.bitc-setup button').click();
  assert.deepEqual(opened.map((o) => o.source), ['setup']);
  r.view.querySelector('.broom-top .broom-tools .broom-icon').click();
  assert.ok(r.view.querySelector('.broom-drawer .bitc-site input'), 'its page on the site, in its settings');
});

test('the ways in: supporters, shop and free each have a tab, a mark and a colour, and open with what they are', async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
  const r = rig();
  r.tell(born({ owned: ['cap'], seasons: ['winter'] }));
  r.ctx.Xenon.constants = { ...CONSTANTS, supportUrl: (source) => `https://example.com/support?src=${source}` };
  let saved = false;
  r.ctx.XenonCredits = { supporterSaved: async () => saved };
  r.open();
  const ids = r.view.querySelectorAll('.broom-tab').map((b) => b.dataset.tab);
  assert.deepEqual(ids.slice(0, 5), ['all', 'mine', 'supporter', 'shop', 'free'], 'what it costs, right after its own');
  for (const way of ['supporter', 'shop', 'free']) {
    assert.ok(r.tab(way).classList.contains(`is-${way}`) && r.tab(way).querySelector('svg rect'), `${way}: its mark`);
  }
  const W = r.ctx.Xenon.bitWardrobe;
  r.tab('shop').click();
  const shop = r.view.querySelectorAll('.broom-card[data-item]');
  assert.ok(shop.length && shop.every((c) => W.item(c.dataset.item).source === 'shop'), 'only the Sparks ones, owned or not');
  assert.equal(r.view.querySelector('.broom-intro.is-shop').textContent, 'mybit_group_shopmybit_group_shop_line');
  r.tab('free').click();
  const free = r.view.querySelectorAll('.broom-card[data-item]');
  assert.ok(free.length && free.every((c) => ['trait', 'season', 'founder'].includes(W.item(c.dataset.item).source)), 'only what costs nothing');
  assert.ok(r.card('scarf').querySelector('.broom-tag.is-free svg rect'), 'the parcel under a free card');
  assert.equal(r.card('scarf').querySelector('.broom-tag').textContent, 'mybit_season_winter');
  r.tab('supporter').click();
  await settle();
  const join = r.view.querySelector('.broom-intro.is-supporter a.spass-ticket.is-offer');
  assert.ok(join, 'no pass on this PC: the way to get one');
  assert.equal(join.querySelector('.spass-bit'), null, 'the Bit is right beside it');
  assert.equal(join.dataset.supportSource, 'bit-wardrobe');
  assert.equal(join.querySelector('small').textContent, 'support_sheet_either', 'its price in the key');
  assert.equal(join.dataset.supportPlan, undefined, 'the sheet opens on the yearly plan, the one it picks by itself');
  saved = true;
  r.tab('all').click();
  r.tab('supporter').click();
  await settle();
  assert.equal(r.view.querySelector('.broom-intro.is-supporter a'), null, 'a supporter is not asked again');
  const css = src('components/BitCompanion/BitCompanion.css');
  assert.match(css, /\.broom-tag\.is-free > svg, \.broom-intro\.is-free svg, \.broom-tab\.is-free \.broom-tab-art \{ color: var\(--broom-free\); \}/);
  assert.match(css, /\.broom-price \{[^}]*color: var\(--text\);/, "brass is the supporters' colour only");
});

test("a paired phone is never offered the pass, and the Store's band opens the room on the supporters' tab", async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
  const r = rig();
  r.tell(born());
  r.ctx.Xenon.constants = { supportUrl: () => 'https://example.com/support' };
  r.ctx.RemoteSurface = { isRemote: () => true };
  r.open();
  r.tab('supporter').click();
  await settle();
  assert.equal(r.view.querySelector('.broom-intro a'), null, 'the pass is used on the PC');

  const views = [];
  const band = r.ctx.BitStoreBand.band({ goView: (id) => { views.push(id); r.open(); } });
  assert.ok(band.querySelector('.cst-bit-art svg rect'), 'its own Bit wearing it');
  assert.deepEqual(band.querySelector('.cst-bit-words').children.map((n) => n.textContent), ['mybit_pass_month', 'Crown', 'mybit_group_supporter_line'], "the month's item, by name");
  assert.ok(band.querySelector('.cst-plain.spass-key.cst-bit-go'), 'a quiet key: the green one of this view is the membership, right above');
  band.click();
  assert.deepEqual(views, ['__bit']);
  assert.equal(r.tab('supporter').getAttribute('aria-pressed'), 'true', 'the room opens on that tab');
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), ['crown'], 'with the item already on its Bit');
  r.open();
  assert.equal(r.tab('all').getAttribute('aria-pressed'), 'true', 'once: the next visit starts from all');
});

test("the Store's band: this month's item only, never next month's, gone once owned or with no Bit yet", (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
  const r = rig();
  const { current } = r.ctx.BitStoreBand;
  const at = (iso) => new Date(iso);
  const items = [
    { id: 'a', source: 'supporter', month: '2026-11' }, { id: 'b', source: 'supporter', month: '2026-12' },
    { id: 'c', source: 'supporter', month: '2027-01' }, { id: 'd', source: 'shop' },
  ];
  assert.equal(current(items, at('2026-12-10T12:00:00Z')).id, 'b');
  assert.equal(current(items, at('2026-11-30T12:00:00Z')).id, 'a');
  assert.equal(current([{ ...items[1], offered: false }], at('2026-12-10T12:00:00Z')), null, 'one taken off the hub');
  assert.equal(current(items.slice(2), at('2026-12-10T12:00:00Z')), null);
  r.tell(born({ owned: ['cap', 'crown'] }));
  assert.equal(r.ctx.BitStoreBand.band({ goView() {} }), null, 'owned: nothing to offer');
  r.tell({ ok: true, hatched: false });
  assert.equal(r.ctx.BitStoreBand.band({ goView() {} }), null, 'an egg');
  const gallery = src('js/community-gallery/community-gallery.js');
  assert.equal((gallery.match(/window\.BitStoreBand\?\.band\(\{ goView \}\)/g) || []).length, 1, 'on the Supporters view');
  assert.equal((gallery.match(/window\.BitStoreBand\?\.shelf\(\{ goView, shelf \}\)/g) || []).length, 1, "the home's supporters stage has the shelf");
});

test("the Store's Bit shelf: this month's supporters' item first, then the shop's in a new order each day, never what it owns", (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
  const r = rig();
  const { offered } = r.ctx.BitStoreBand;
  const items = [
    { id: 'n', source: 'supporter', month: '2027-01' }, { id: 's', source: 'supporter', month: '2026-12' },
    ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, source: 'shop', price: 50 })), { id: 'g', source: 'shop', offered: false },
    { id: 'w', source: 'season' }, { id: 't', source: 'trait' },
  ];
  const day = (iso, owned = []) => Array.from(offered(items, owned, new Date(iso)), (it) => it.id);
  const today = day('2026-12-10T12:00:00Z');
  assert.equal(today[0], 's', "this month's supporters' item leads");
  assert.deepEqual([...today].sort(), ['a', 'b', 'c', 'd', 'e', 'f', 's'], 'only what can be kept: no next month, no free item, none taken off');
  assert.deepEqual(day('2026-12-10T20:00:00Z'), today, 'the same order all day');
  const days = new Set(['11', '12', '13', '14'].map((d) => day(`2026-12-${d}T09:00:00Z`).join()));
  assert.ok(days.size > 1, 'another order on other days');
  assert.deepEqual(day('2026-12-10T12:00:00Z', ['s', 'a']).filter((id) => id === 's' || id === 'a'), [], 'never what it owns');
  assert.equal(offered(items, [], new Date('2026-12-10T12:00:00Z'), 3).length, 3);

  r.tell(born());
  r.ctx.XenonCredits = { PACKS: [{ credits: 500, usd: 5 }] };
  const dressings = [];
  const dressed = r.ctx.BitApp.dressed;
  r.ctx.BitApp.dressed = (ids) => { dressings.push([...ids]); return dressed(ids); };
  const views = [];
  let built = null;
  const fakeShelf = (title, list, opts) => {
    built = { title, list, opts };
    const wrap = r.ctx.document.createElement('section');
    list.forEach((it) => wrap.appendChild(opts.card(it)));
    return wrap;
  };
  const shelf = r.ctx.BitStoreBand.shelf({ goView: (id) => { views.push(id); r.open(); }, shelf: fakeShelf });
  assert.ok(shelf.classList.contains('is-bit'));
  assert.equal(built.title, 'mybit_title');
  assert.equal(built.opts.more, '__bit', 'see all opens the Bit');
  assert.equal(built.opts.lead, 'mybit_store_lead');
  assert.ok(built.list.length > 1 && built.list.length <= 10);
  const cards = [...shelf.querySelectorAll('.cst-bit-card')];
  assert.equal(cards[0].dataset.item, 'crown');
  assert.ok(cards[0].classList.contains('is-supporter') && cards[0].querySelector('.broom-tag.is-supporter svg'), "the supporters' card, with the heart");
  const shop = cards.find((c) => c.classList.contains('is-shop'));
  assert.ok(shop.querySelector('.cst-bit-art svg rect') && shop.querySelector('.cst-bit-cost .broom-price'), 'the Bit wearing it, and its price');
  assert.equal(shop.querySelector('.broom-money').textContent, FORMAT.formatMoney(r.ctx.Xenon.bitWardrobe.item(shop.dataset.item).price / 100, 'USD', 'en'), 'and its money, a cent a Spark');
  assert.ok(dressings.length && dressings.every((ids) => ids.length === 1), 'each card the Bit wearing that one thing, nothing it wears already');
  assert.ok(shop.style.getPropertyValue('--bit-wall'), "the card takes the Bit's stage colours");
  shop.click();
  assert.deepEqual(views, ['__bit']);
  assert.equal(r.tab('shop').getAttribute('aria-pressed'), 'true', 'the room opens on the shop');
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), [shop.dataset.item], 'with that item already on its Bit');
  r.tell({ ok: true, hatched: false });
  assert.equal(r.ctx.BitStoreBand.shelf({ goView() {}, shelf: fakeShelf }), null, 'an egg has no shelf');
  const css = src('components/CommunityStore/CommunityStoreSupporters.css');
  assert.match(css, /\.cst-stage \.cst-shelf\.is-bit \.cst-row \{ --cols: var\(--cst-bit-cols, 6\); \}/);
});

test('a newly drawn own Bit starts in the rest of the moment (at its desk), any other Bit as asked', () => {
  const r = rig();
  r.tell(born());
  r.ctx.BitMoments = { rest: () => 'think', pace: () => 'live' }; // any mood clip of this engine stands in for 'code'
  const own = r.ctx.document.createElement('span');
  own.setAttribute('data-own-bit', '');
  const other = r.ctx.document.createElement('span');
  assert.equal(r.ctx.BitApp.mount(own).mood, 'think', 'not idle until the next news');
  assert.equal(r.ctx.BitApp.mount(other).mood, 'idle');
  const asked = r.ctx.document.createElement('span');
  asked.setAttribute('data-own-bit', '');
  assert.equal(r.ctx.BitApp.mount(asked, { mood: 'listen' }).mood, 'listen', 'a mood asked for wins');
});

test('in the Store the things to wear are a grid that fills the lower half, not one row cut at the edge', () => {
  const css = src('components/BitCompanion/BitCompanion.css');
  const block = css.match(/@container broom \(aspect-ratio < 2 \/ 1\) and \(min-height: 560px\) and \(\(width < 560px\) or \(aspect-ratio < 11 \/ 10\)\) \{([\s\S]*?)\n\}/);
  assert.ok(block, 'a rule for the Store on a screen where the rail sits under the stage');
  assert.match(css, /@container broom \(min-aspect-ratio: 2 \/ 1\) or \(\(min-width: 560px\) and \(min-aspect-ratio: 11 \/ 10\)\) \{/, 'wide: the rail at the side, the Bit big beside it');
  assert.match(block[1], /\.broom\.is-store \.broom-in \{ grid-template-rows: minmax\(min-content, 1\.4fr\) minmax\(0, 1fr\); \}/);
  assert.match(block[1], /\.broom\.is-store \.broom-items \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(96px, 1fr\)\); overflow: visible; \}/); // three across on a phone
  assert.match(block[1], /\.broom\.is-store \.broom-side \{ overflow: hidden auto;/);
  assert.ok(!/^\.broom-items \{[^}]*display: grid/m.test(css), 'the dashboard room keeps its row');
});

// Its page on xenon-app.com, said in the room (room-site.js): under its number, a link when it is up, else a tap to
// the switch at the top of its sheet, offered to a Bit from before sharing was on by default.
const asked = (more = {}) => born({ shown: false, page: '', ...more });

test('under its number: a link to its page when it is up, else a tap that opens the switch at the top of its sheet', async () => {
  const r = rig();
  r.tell(born());
  r.open();
  const link = r.view.querySelector('.broom-head a.broom-site');
  assert.equal(link.textContent, 'mybit_site_here');
  assert.equal(link.href, 'https://xenon-app.com/bit.html#1284');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(r.view.querySelector('.broom-who .broom-site'), null, 'never inside the name\'s button');

  const off = rig();
  off.tell(asked({ prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, siteAsked: true } }));
  off.open();
  const go = off.view.querySelector('.broom-head button.broom-site');
  assert.equal(go.textContent, 'mybit_site_away');
  go.click();
  const parts = off.view.querySelectorAll('.broom-drawer .broom-panel-body > *').map((n) => n.className);
  assert.deepEqual(parts.slice(0, 2), ['bitc-name', 'bitc-site'], 'its switch right under its name');

  const local = rig();
  local.tell(born({ number: null, local: true, shown: false, page: '' }));
  local.open();
  assert.equal(local.view.querySelector('.broom-site'), null, 'a Bit born here has no page');
});

test('a Bit from before is offered its page on the line under its number, never asked in the dock', () => {
  const r = rig();
  r.tell(asked());
  r.open();
  assert.equal(r.view.querySelector('.broom-dock .broom-line').textContent, 'mybit_try_hint', 'the dock keeps its card and video');
  assert.equal(r.view.querySelector('.broom-site-ask'), null);
  const offer = r.view.querySelector('.broom-head button.broom-site');
  assert.ok(offer.classList.contains('is-offer'));
  assert.equal(offer.textContent, 'mybit_site', 'worded as the offer, not as a fact');
  offer.click();
  const parts = r.view.querySelectorAll('.broom-drawer .broom-panel-body > *').map((n) => n.className);
  assert.deepEqual(parts.slice(0, 2), ['bitc-name', 'bitc-site'], 'the switch, with what its page shows');
  assert.equal(r.posts.length, 0, 'nothing goes up without the switch');
  r.ctx.t = (key) => (key === 'mybit_site' ? 'Show it on xenon-app.com' : key);
  r.tell(asked());
  const host = r.view.querySelector('.broom-site.is-offer .broom-site-host');
  assert.equal(host?.textContent, 'xenon-app.com', 'the address kept whole, so a narrow line breaks before it');
  assert.equal(host.parentNode.textContent, 'Show it on xenon-app.com');
  assert.equal(host.parentNode.parentNode, r.view.querySelector('.broom-site.is-offer'), 'one run of words in the button, so its spaces stay');
  assert.match(src('components/BitCompanion/BitCompanion.css'), /\.broom-site-host \{ white-space: nowrap; \}/);
  const css = src('components/BitCompanion/BitWardrobe.css');
  assert.match(css, /\.broom-site\.is-offer \{ display: inline-flex; \}/, 'kept on a small stage, where the rest of the line hides');
  assert.match(css, /\.broom-theatre:has\(\.broom-site\.is-offer\) > \* \{ --broom-band:/, 'the band over the Bit grows for it');
  assert.equal(css.match(/\.broom:not\(:has\(\.is-trying\)\) \.broom-(?:site\.is-offer \{|theatre:has\(\.broom-site\.is-offer\))/g)?.length, 2, 'both step aside while something is tried on, so what it wears is seen big');
  assert.match(css, /and \(min-height: 260px\) \{\s*\.broom:not\(:has\(\.is-trying\)\) \.broom-site\.is-offer/, 'and on a stage too low for both the Bit has the room');
});

// Whole looks over the cards (wardrobe-looks.js, the sets in shared/src/bit-sets.js) and what the pass gives (wardrobe-pass.js).
const words = (r) => { r.ctx.t = (key) => ({ mybit_have: '{n} of {total}', mybit_pass_month: 'For {month}' }[key] || key); };

test('All and Yours open with how much of the collection it has; All leads to the sets while one is not whole', () => {
  const r = rig();
  r.tell(born({ owned: ['cap', 'guitar'] }));
  words(r);
  r.open();
  const all = r.view.querySelector('.broom-items').children;
  assert.ok(all[0].classList.contains('is-collection'), 'first in All');
  const counted = r.ctx.BitLooks.collection(r.ctx.BitTabs.entries(r.ctx.BitApp.state(), r.ctx.Xenon.bitWardrobe), (it) => r.ctx.BitKeep.soon(it));
  assert.equal(counted.have, 2);
  assert.equal(all[0].textContent, `mybit_collection2 of ${counted.total}mybit_sets_see`);
  assert.equal(all[0].querySelector('.bitc-bar').style.getPropertyValue('--bitc-fill'), String(2 / counted.total));
  assert.ok(all[1].classList.contains('is-random'), 'then a look at random');
  r.tab('mine').click();
  const mine = r.view.querySelector('.broom-items').children[0];
  assert.ok(mine.classList.contains('is-collection') && !mine.querySelector('button'), 'in Yours the count alone');
  r.tab('all').click();
  r.view.querySelector('.broom-intro.is-collection button').click();
  assert.equal(r.tab('shop').getAttribute('aria-pressed'), 'true', 'to the shop, where the sets are');
  assert.equal(r.ctx.BitLooks.collection([{ it: {}, owned: true }, { it: { soon: true }, owned: false }], (it) => it.soon).total, 1, "next month's preview is not counted yet");
});

test("the shop's sets: the whole Bit in each, how many pieces it has, what the rest costs; a tap tries on what it lacks", () => {
  const r = rig();
  r.ctx.XenonCredits = { PACKS: [{ credits: 500, usd: 5 }] };
  r.tell(born({ owned: ['cap'] }));
  words(r);
  r.open();
  r.tab('shop').click();
  const sets = r.view.querySelectorAll('.broom-card.is-set');
  assert.deepEqual(sets.map((c) => c.dataset.set), Array.from(r.ctx.Xenon.bitSets.SETS, (x) => x.id), 'every set, before the single items');
  assert.ok(r.view.querySelector('.broom-items').children[1].classList.contains('is-set'), 'right after what the shop is');
  const gamer = sets.find((c) => c.dataset.set === 'gamer');
  assert.equal(gamer.querySelector('.broom-card-name').textContent, 'mybit_set_gamer');
  assert.equal(gamer.querySelectorAll('.broom-tag')[0].textContent, '1 of 3', 'it has the cap');
  assert.equal(gamer.querySelector('.broom-price').textContent, '150', 'the gamepad and the sneakers');
  assert.equal(gamer.querySelector('.broom-money').textContent, '1.50\u00a0USD');
  assert.equal(gamer.getAttribute('aria-label'), 'mybit_set_gamer, 1 of 3, gallery_sparks_price, 1.50\u00a0USD');
  gamer.click();
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), ['gamepad', 'sneakers'], 'only what it lacks, for free');
  assert.equal(gamer.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(r.lines(), ['mybit_shop_line_many_paid'], 'kept in one step, at the fixed prices');
  gamer.click();
  assert.equal(r.ctx.BitWardrobe.tried().length, 0, 'again takes them off');
  r.tab('all').click();
  assert.equal(r.view.querySelector('.broom-card.is-set'), null, 'the sets live in the shop');
});

test('a set it has whole goes on in one tap, and off again', async () => {
  const worn = [];
  const has = ['cap', 'gamepad', 'sneakers', 'beanie'];
  const r = rig({ answers: { '/api/bit/wear': (body) => { worn.push(body.worn); return { ok: true, bit: born({ owned: has, worn: body.worn }) }; } } });
  r.tell(born({ owned: has, worn: ['beanie'] }));
  r.open();
  r.tab('shop').click();
  const gamer = () => r.view.querySelector('.broom-card.is-set[data-set="gamer"]');
  assert.ok(gamer().classList.contains('is-owned'));
  assert.equal(gamer().querySelectorAll('.broom-tag')[1].textContent, 'mybit_set_done');
  assert.equal(gamer().getAttribute('aria-pressed'), 'false');
  gamer().click();
  await settle();
  assert.deepEqual(worn.at(-1), ['cap', 'gamepad', 'sneakers'], 'the beanie makes room for the cap');
  assert.equal(gamer().getAttribute('aria-pressed'), 'true');
  gamer().click();
  await settle();
  assert.deepEqual(worn.at(-1), [], 'all of it off');
});

test("the Supporters tab says what the pass gives, then this month's item big, the earlier ones, and next month's last", async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-10T12:00:00Z') });
  const r = rig();
  r.tell(born());
  words(r);
  r.ctx.SparksStore = { MONTHLY: 300 };
  r.ctx.Xenon.constants = { ...CONSTANTS, supportUrl: (source) => `https://example.com/support?src=${source}` };
  let saved = false;
  r.ctx.XenonCredits = { supporterSaved: async () => saved };
  r.open();
  r.tab('supporter').click();
  await settle();
  const intro = r.view.querySelector('.broom-intro.is-supporter');
  assert.deepEqual(intro.querySelectorAll('.broom-pass-fact').map((n) => n.textContent), ['mybit_pass_earlier', 'sparks_plan_sparks']);
  assert.equal(intro.querySelector('a.spass-ticket[data-support-source] .spass-main').textContent, 'trial_supportsupport_sheet_either', 'one key to it, its price inside');
  assert.equal(intro.querySelectorAll('a').length, 1);
  const cards = r.view.querySelectorAll('.broom-card[data-item]');
  assert.deepEqual(cards.map((c) => c.dataset.item), ['cape', 'crown', 'wings'], "January's first, then December's, then February's to come");
  assert.ok(cards[0].classList.contains('is-feature') && !cards[1].classList.contains('is-feature'));
  assert.equal(cards[0].querySelector('.broom-pass-month').textContent, 'For January');
  assert.ok(cards[2].classList.contains('is-soon'));
  cards[0].click();
  assert.deepEqual(Array.from(r.ctx.BitWardrobe.tried(), (it) => it.id), ['cape'], 'tried on like any card');
  saved = true;
  r.tab('all').click();
  r.tab('supporter').click();
  await settle();
  const mine = r.view.querySelector('.broom-intro.is-supporter');
  assert.equal(mine.querySelector('.broom-pass-mine').textContent, 'sparks_plan_mine', 'a supporter is told it is included');
  assert.equal(mine.querySelector('a'), null);
  const order = r.ctx.BitPass.order([{ month: '2026-12' }, { month: '2027-02', s: 1 }, { month: '2027-01' }], (it) => !!it.s);
  assert.deepEqual(Array.from(order, (it) => it.month), ['2027-01', '2026-12', '2027-02']);
  const css = src('components/BitCompanion/BitWardrobe.css');
  assert.match(css, /\.broom-card\.is-feature \{\s+grid-column: 1 \/ -1; min-width: min\(340px, 100%\);/, 'across a grid, and wide in a row');
});
