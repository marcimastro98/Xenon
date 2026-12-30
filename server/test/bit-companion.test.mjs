// The person's own Bit on the dashboard (js/bit-companion/): where it stands (by the clock in the top bar,
// hidden, its tile; the dashboard's corner is gone), its computer until it is born on a stage of its own
// (birth.js) and the talk after it (birth-talk.js), stepping aside for the Vitals' Bit, what of the live stream
// makes it react (moments.js) on every place at once, and its room (the egg, its name and settings, the bar
// pictures of bar-pick.js, items to try on and keep, bit-companion/room.js), each answer of the server followed
// on every place.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, '..');
const require = createRequire(import.meta.url);
const BIT_ENGINE = require('./fixtures/bit-engine.json');
const src = (p) => readFileSync(join(SERVER, p), 'utf8');
const FILES = [...BIT_ENGINE, 'shared/src/bit-clips-move.js', 'js/dialog-focus.js', 'js/ai/bit-app.js', 'js/store-supporters/supporter-pass.js', 'js/bit-companion/wardrobe-keep.js', 'js/bit-companion/wardrobe-tabs.js', 'js/bit-companion/wardrobe-worn.js', 'shared/src/bit-sets.js', 'js/bit-companion/wardrobe-looks.js', 'js/bit-companion/wardrobe-pass.js', 'js/bit-companion/wardrobe.js',
  'js/bit-companion/card-dna.js', 'js/bit-companion/card.js', 'js/bit-companion/recap.js', 'js/bit-companion/clip.js', 'js/bit-companion/room-scenery.js',
  'js/bit-companion/room-panels.js', 'js/bit-companion/room-desk.js', 'js/bit-companion/bar-pick.js', 'js/bit-companion/tap-key.js', 'js/bit-companion/room-tap.js', 'js/bit-companion/room-site.js', 'js/bit-companion/room.js', 'js/bit-companion/sheet.js', 'js/bit-companion/birth-fx.js', 'js/bit-companion/birth-talk.js', 'js/bit-companion/birth.js', 'js/bit-companion/companion.js', 'js/bit-companion/settings-room.js', 'js/bit-companion/tile.js', 'js/bit-companion/moments.js', 'js/bit-companion/warp.js'];

// The supporters' items come with the view, as the hub made them (server/bit/items.js).
const HUB_ITEMS = require('./fixtures/bit-hub-items.json').map((it) => ({ ...it, offered: true }));
const SEED = '0123456789abcdef';
const PREFS = { place: 'topbar', reactions: 'normal', sounds: false, classic: false };
const SETUP = 'js/bit-companion/room-setup.js';
const egg = (prefs = {}) => ({ ok: true, hatched: false, stage: 'egg', founder: false, prefs: { ...PREFS, ...prefs }, everywhere: true, reactionsPerHour: 6 });
const born = (prefs = {}, more = {}) => ({
  ...egg(prefs), hatched: true, seed: SEED, number: 1284, local: false, born: '2026-11-24T20:00:00.000Z', name: '', worn: [], owned: [],
  days: 3, stage: 'baby', rarity: [{ gene: 'tip', id: 'leaf', chance: 0.01, oneIn: 100 }], lookOneIn: 52000, rarerThan: 40,
  traits: [{ id: 'gamer', item: 'headset', progress: 0.5, earned: false }], items: HUB_ITEMS,
  // On the site by default (server/bit/publish.js showNew), as a Bit born with the hub's number is.
  shown: true, page: 'https://xenon-app.com/bit.html#1284', ...more,
});

function rig({ vitalsPet = false, answers = {}, setup = false } = {}) {
  const { document } = makeDom();
  document.head = document.createElement('head'); // where companion.js adds the scripts only some pages need
  const clock = document.createElement('span');
  clock.id = 'clock-bit';
  clock.hidden = true;
  document.body.append(clock);
  const posts = [];
  const seen = []; // the anonymous counts (BitApp.seen), kept apart from what the Bit asks
  const timers = new Map(); // id -> fn: a cleared timer never runs, as in a page
  let timerId = 0;
  const winHandlers = {};
  const bars = []; // the top bar a picture switched to (bar-pick.js)
  let now = 0;
  const ctx = {
    console, Math, Promise, queueMicrotask, Object, Array, String, Number, Set, Map, JSON, RegExp, Date, AbortController,
    document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => { timers.delete(id); },
    // A second goes by between any two looks at the clock: no tap here is a moment late (birth-talk.js).
    performance: { now: () => (now += 1000) },
    innerWidth: 1280,
    innerHeight: 720,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    addEventListener: (type, fn) => { (winHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    dispatchEvent: (e) => { (winHandlers[e.type] || []).forEach((fn) => fn(e)); return true; },
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    t: (key) => key,
    lang: 'en',
    SERVER: '',
    // The dashboard's interrupts: the room that opens by itself (companion.js) waits on them, here for good.
    XenonInterrupts: { PRIORITY: { message: 10 }, whenIdle() {}, registerOverlay() {} },
    hubSettings: { vitals: { enabled: true, pet: { enabled: vitalsPet } } },
    updateTopbarStyle: (style) => { bars.push(style); ctx.hubSettings.topbarStyle = style; },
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
  // The guided setup (room-setup.js) only where a test asks: elsewhere the room opens as it always did.
  for (const f of setup ? [...FILES, SETUP] : FILES) vm.runInContext(src(f), ctx, { filename: f });
  const tell = (bit) => ctx.BitApp.heard(bit);
  const reactions = [];
  const stream = {};
  const es = { addEventListener: (name, fn) => { (stream[name] ||= []).push(fn); } };
  ctx.BitCompanion.listen(es);
  ctx.BitMoments.listen(es);
  const send = (name, data) => stream[name].forEach((fn) => fn({ data: JSON.stringify(data) }));
  const fakeDirector = () => { ctx.BitApp.director = () => ({ react: (name) => { reactions.push(name); return null; } }); };
  const runTimers = () => { const due = [...timers.values()]; timers.clear(); due.forEach((fn) => fn()); };
  const key = (k) => (winHandlers.keydown || []).forEach((fn) => fn({ key: k, preventDefault() {}, stopPropagation() {} }));
  return {
    ctx, document, clock, posts, seen, tell, send, reactions, fakeDirector, runTimers, key, answers, bars,
    chip: () => clock.querySelector('.bitc-chip'),
    sheet: () => document.querySelector('.bitc-overlay'),
    birth: () => document.querySelector('.bbirth'),
  };
}

test('the egg waits by the clock until it hatches', () => {
  const r = rig();
  r.tell(egg());
  assert.ok(r.chip(), 'its little computer by the clock');
  assert.equal(r.chip().getAttribute('aria-label'), 'mybit_egg_label');
  assert.equal(r.clock.hidden, false);
  assert.equal(r.document.getElementById('bit-companion'), null, 'no corner on the dashboard any more');
});

test('a hatched Bit stands where the person put it', () => {
  const r = rig();
  r.tell(born({ place: 'topbar' }));
  assert.ok(r.chip(), 'by the clock');
  assert.equal(r.clock.hidden, false);

  r.tell(born({ place: 'off' }));
  assert.equal(r.chip(), null);
  assert.equal(r.clock.hidden, true, 'an empty clock slot hides again');

  r.tell(born({ place: 'corner' }));
  assert.ok(r.chip(), 'a corner an older engine still names is the bar');

  r.document.body.classList.add('topbar-hidden');
  r.tell(born({ place: 'topbar', reactions: 'few' }));
  assert.equal(r.chip(), null, 'no bar on screen: no Bit, and no corner either');
});

test('with the Vitals Bit on, that one stands in its places and this one steps aside', () => {
  const r = rig({ vitalsPet: true });
  r.tell(born({ place: 'topbar' }));
  assert.equal(r.chip(), null);
});

test('the live stream makes it react: games, heat once per climb, a new track, a return', () => {
  const r = rig();
  r.tell(born());
  r.fakeDirector();
  r.send('status', { gaming: false });
  r.send('status', { gaming: true });
  r.send('status', { gaming: false });
  r.send('system', { cpuTemp: 86, gpuTemp: 60 });
  r.send('system', { cpuTemp: 88, gpuTemp: 60 });
  r.send('system', { cpuTemp: 93, gpuTemp: 60 });
  r.send('system', { cpuTemp: 60, gpuTemp: 60 });
  r.send('system', { cpuTemp: 60, gpuTemp: 86 });
  r.send('media', { active: true, playbackStatus: 'Playing', title: 'One', artist: 'A' });
  r.send('media', { active: true, playbackStatus: 'Playing', title: 'One', artist: 'A' });
  r.send('media', { active: true, playbackStatus: 'Playing', title: 'Two', artist: 'A' });
  r.send('status', { idleSec: 700 });
  r.send('status', { idleSec: 1 });
  r.send('status', { idleSec: 1 });
  // The first look of the day says hello, once (moments.js greet).
  assert.deepEqual(r.reactions, ['hello', 'gameStart', 'gameEnd', 'cpuHot', 'veryHot', 'gpuHot', 'trackChange', 'welcomeBack']);
});

test('an egg does not react, and a new stage is a moment of its own', async () => {
  const r = rig();
  r.tell(egg());
  r.fakeDirector();
  r.send('status', { gaming: false });
  r.send('status', { gaming: true });
  assert.deepEqual(r.reactions, []);
  r.tell(born({}, { stage: 'baby' }));
  r.tell(born({}, { stage: 'young', days: 7 }));
  await settle();
  assert.deepEqual(r.reactions, ['stage']);
});

test('a broken event changes nothing', () => {
  const r = rig();
  r.tell(born());
  assert.doesNotThrow(() => r.send('system', null));
  assert.doesNotThrow(() => r.ctx.BitCompanion.listen({ addEventListener: (_name, fn) => fn({ data: '{nope' }) }));
  assert.doesNotThrow(() => r.ctx.BitMoments.listen({ addEventListener: (_name, fn) => fn({ data: '{nope' }) }));
  assert.doesNotThrow(() => r.ctx.BitTile.onSystem(null));
});

const dock = (r) => r.sheet().querySelector('.broom-dock');
const note = (r) => r.sheet().querySelector('.broom-note').textContent;
const openAbout = (r) => r.sheet().querySelector('.broom-who').click();

test('tapping its computer opens the stage of its birth, never its room; the Bit shows up once, when born', async () => {
  const kept = {}; // what the engine keeps, choice after choice
  const r = rig({
    answers: {
      '/api/bit/hatch': { ok: true, bit: born() },
      '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, body)) }),
      '/api/bit/name': (body) => ({ ok: true, bit: born(kept, { name: body.name }) }),
    },
  });
  r.tell(egg());
  r.chip().click();
  const stage = r.birth();
  assert.ok(stage, 'the stage opens');
  assert.equal(r.sheet(), null, 'not its room');
  assert.equal(stage.getAttribute('role'), 'dialog');
  assert.equal(stage.getAttribute('aria-modal'), 'true');
  assert.equal(stage.getAttribute('aria-labelledby'), stage.querySelector('.bbirth-title').id, 'named by its title');
  assert.equal(r.document.activeElement, stage.querySelector('[data-hatch]'), 'focus on its one button');
  assert.equal(r.chip(), null, 'its computer is on the stage, not in the bar');
  assert.equal(stage.querySelector('.bbirth-bit').getAttribute('aria-label'), 'mybit_hatch', 'a tap on the computer boots it too');

  stage.querySelector('[data-hatch]').click();
  await settle();
  assert.deepEqual(r.posts.map((p) => p.url), ['/api/bit/hatch']);
  assert.equal(r.ctx.BitApp.state().hatched, true, 'every place hears it');
  assert.equal(r.chip(), null, 'and none shows it while the stage is up');
  assert.match(stage.querySelector('.bbirth-say').textContent, /^mybit_born_([1-9]|1[0-2])$/, 'its own first line');
  assert.equal(stage.querySelector('.bbirth-number').textContent, 'mybit_number');
  assert.equal(stage.querySelector('.bbirth-bit').getAttribute('aria-label'), 'mybit_poke', 'the Bit stands where its computer was');
  r.runTimers();
  // The talk: its name first, in the field already.
  const input = stage.querySelector('.bbirth-name-input');
  assert.equal(stage.querySelector('.bbirth-say').textContent, 'mybit_talk_name', 'then it asks its name');
  assert.equal(r.document.activeElement, input);
  input.value = ' Pixel ';
  submit(stage.querySelector('.bbirth-name'));
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/name', body: { name: 'Pixel' } });
  // Its page on the site: up by default, it says so; keeping it there sends nothing.
  assert.equal(stage.querySelector('.bbirth-say').textContent, 'mybit_talk_site_on');
  const sent = r.posts.length;
  stage.querySelectorAll('button').find((b) => b.textContent === 'mybit_talk_site_keep').click();
  await settle();
  // Nothing about its page; the talk is over (birth.js `done`), and where it stands is never asked.
  assert.deepEqual(r.posts.slice(sent).map((p) => p.body), [{ setup: true, met: true }]);
  r.runTimers();
  await settle();
  assert.equal(r.birth(), null, 'the stage goes');
  assert.ok(r.chip(), 'and the Bit is by the clock');
  assert.equal(r.chip().getAttribute('aria-label'), 'mybit_open');

  r.ctx.BitSheet.open();
  const sheet = r.sheet();
  assert.ok(sheet.querySelector('.broom-rail .broom-card'), 'its room has its items');
  assert.equal(sheet.querySelector('.broom-id').textContent, 'mybit_number');
  openAbout(r);
  assert.ok(sheet.querySelector('.broom-drawer .bitc-name input'), 'its name, in the drawer');
  const facts = sheet.querySelectorAll('.bitc-facts li').map((li) => li.textContent);
  assert.deepEqual(facts, ['mybit_number', 'mybit_age', 'mybit_look_rarer'], 'how its whole look ranks among Bits, never the odds of one gene');
});

test('its room never hatches it: the button there opens the stage and the room closes under it', async () => {
  const r = rig({ answers: { '/api/bit/hatch': { ok: true, bit: born() } } });
  r.tell(egg());
  r.ctx.BitSheet.open();
  assert.equal(r.sheet().querySelector('.broom-rail'), null, 'an egg has no items yet');
  dock(r).querySelector('[data-hatch]').click();
  await settle();
  assert.deepEqual(r.posts, [], 'nothing hatches yet');
  assert.equal(r.sheet(), null);
  assert.ok(r.birth());
});

test('no internet: the stage says so, and its computer and its button come back', async () => {
  const r = rig({ answers: { '/api/bit/hatch': { ok: false, error: 'waiting' } } });
  r.tell(egg());
  r.ctx.BitCompanion.tap();
  r.birth().querySelector('[data-hatch]').click();
  assert.equal(r.birth().querySelector('[data-hatch]'), null, 'one tap at a time: it is booting');
  await settle();
  assert.ok(r.birth().querySelector('[data-hatch]'), 'the button comes back');
  assert.equal(r.birth().querySelector('.bbirth-note').textContent, 'mybit_hatch_wait');
  assert.equal(r.birth().querySelector('.bbirth-bit').getAttribute('aria-label'), 'mybit_hatch');
  assert.equal(r.ctx.BitApp.state().hatched, false);
  r.birth().querySelectorAll('button').find((b) => b.textContent === 'close').click();
  assert.equal(r.birth(), null, 'it could not boot: now it can be closed');
  assert.ok(r.chip(), 'and its computer waits by the clock');
});

test('a place chosen in its settings moves the Bit, and a bad name says so', async () => {
  const r = rig({
    answers: {
      '/api/bit/prefs': (body) => ({ ok: true, bit: born({ ...body }) }),
      '/api/bit/name': { ok: false, error: 'bad_name' },
    },
  });
  r.tell(born());
  r.ctx.BitSheet.open();
  openAbout(r);
  const pic = (v) => r.sheet().querySelector('.broom-drawer .bitc-bars').querySelectorAll('[data-value]').find((b) => b.dataset.value === v);
  assert.equal(pic('minimal').getAttribute('aria-pressed'), 'true', 'by the clock of the bar the dashboard has');
  pic('off').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { place: 'off' } });
  assert.equal(r.chip(), null, 'hidden');
  assert.deepEqual(r.bars, [], 'the bar stays as it was');
  assert.equal(pic('off').getAttribute('aria-pressed'), 'true', 'the drawer stays open and follows the answer');
  pic('full').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { place: 'topbar' } });
  assert.ok(r.chip(), 'back by the clock');
  assert.deepEqual(r.bars, ['full'], 'in the bar its picture shows');
  assert.equal(pic('full').getAttribute('aria-pressed'), 'true');

  const input = r.sheet().querySelector('.bitc-name input');
  input.value = 'x';
  (input._handlers.change || []).forEach((fn) => fn({}));
  await settle();
  assert.equal(note(r), 'mybit_name_bad');
});

const dressed = (more) => born({}, { owned: ['cap'], worn: ['cap'], ...more });
const card = (sheet, id) => sheet.querySelector(`.broom-card[data-item="${id}"]`);
const keepBar = (r) => r.sheet().querySelector('.broom-dock .broom-keep');
const keepLines = (r) => keepBar(r).querySelectorAll('.broom-keep-line').map((p) => p.textContent);
const mainBtn = (r) => keepBar(r).querySelector('button.broom-btn.is-main');

test('the items: a tap puts on or takes off what it owns, its own first and without a price', async () => {
  const r = rig({
    answers: { '/api/bit/wear': (body) => ({ ok: true, bit: dressed({ owned: ['cap', 'beanie'], worn: body.worn }) }) },
  });
  r.tell(dressed({ owned: ['cap', 'beanie'] }));
  r.ctx.BitSheet.open();
  const cap = card(r.sheet(), 'cap');
  assert.equal(cap.getAttribute('aria-pressed'), 'true', 'what it wears is marked');
  assert.ok(cap.querySelector('rect'), 'each item is drawn on this Bit, in its colours');
  assert.equal(cap.dataset.source, 'mine');
  assert.equal(cap.querySelector('.broom-price'), null, 'an owned item shows no price');
  assert.equal(cap.querySelector('.broom-tag').textContent, 'mybit_worn', 'what it wears says so');
  assert.ok(cap.classList.contains('is-worn') && cap.querySelector('.broom-tag.is-worn svg'), 'with a tick');
  assert.equal(card(r.sheet(), 'beanie').querySelector('.broom-tag').textContent, 'mybit_shelf_owned', 'its own, not on');
  const items = r.sheet().querySelectorAll('.broom-card[data-item]');
  assert.deepEqual(items.slice(0, 3).map((b) => b.dataset.source), ['mine', 'mine', 'shop'], 'what it owns comes first');

  card(r.sheet(), 'beanie').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/wear', body: { worn: ['cap', 'beanie'] } });
  card(r.sheet(), 'cap').click();
  await settle();
  assert.deepEqual(r.posts.at(-1).body, { worn: ['beanie'] });
});

test('the items: tabs by the way they come, the shop first with its prices; trying on is free', async (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-25T12:00:00Z') });
  const r = rig({});
  r.tell(dressed());
  r.ctx.BitSheet.open();
  const tabs = r.sheet().querySelectorAll('.broom-tab');
  assert.deepEqual(tabs.slice(0, 5).map((b) => b.textContent), ['mybit_tab_all', 'mybit_mine', 'mybit_group_supporter', 'mybit_group_shop', 'mybit_tab_free'], 'then each way they come');
  assert.equal(tabs.length, 5, 'no tab a place on the body: the row of what it wears does that');
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'true');

  const cards = r.sheet().querySelectorAll('.broom-card');
  assert.ok(cards[0].classList.contains('is-random'), 'a look at random comes first');
  assert.deepEqual([...new Set(cards.slice(1).map((b) => b.dataset.source))], ['mine', 'shop', 'trait'], "its own, then what can be had today; the supporters' in their tab");
  const prices = r.sheet().querySelectorAll('.broom-card[data-source="shop"] .broom-price').map((p) => Number(p.textContent));
  assert.ok(prices.length >= 20 && prices.every((n, i) => !i || n >= prices[i - 1]), 'every shop item shows its price, cheapest first');
  assert.match(card(r.sheet(), 'guitar').getAttribute('aria-label'), /^mybit_item_guitar, gallery_sparks_price/);
  // No season runs at the end of November: none is listed, each one is a surprise.
  assert.equal(r.sheet().querySelector('.broom-card[data-source="season"]'), null);

  // One place on the body, from the row of what it wears (wardrobe-worn.js): only its items, the tab kept.
  const head = () => r.sheet().querySelector('.broom-worn .broom-place[data-place="head"]');
  head().click();
  assert.equal(head().getAttribute('aria-pressed'), 'true');
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'true');
  const W = r.ctx.Xenon.bitWardrobe;
  assert.ok(r.sheet().querySelectorAll('.broom-card').every((b) => W.item(b.dataset.item)?.slot === 'head'), 'one place: only its items');
  head().click();

  // December's crown is still to come at the end of November: shown, never tried on.
  tabs[2].click();
  card(r.sheet(), 'crown').click();
  assert.equal(card(r.sheet(), 'crown').getAttribute('aria-disabled'), 'true');
  assert.equal(r.ctx.BitWardrobe.tried().length, 0, 'not before its day');
  assert.equal(keepBar(r), null);
  tabs[0].click();

  const posted = r.posts.length;
  card(r.sheet(), 'bandana').click();
  assert.equal(r.posts.length, posted, 'trying on asks nothing');
  assert.ok([...r.ctx.BitWardrobe.preview().worn].some((it) => it.id === 'bandana'), 'the big Bit wears it');
  assert.equal(card(r.sheet(), 'bandana').getAttribute('aria-pressed'), 'true');
  assert.equal(keepBar(r).querySelector('.broom-keep-name').textContent, 'mybit_item_bandana');
  assert.deepEqual(keepLines(r), ['mybit_shop_line'], 'a shop item: its price in a sentence');
  card(r.sheet(), 'bowtie').click();
  assert.deepEqual([...r.ctx.BitWardrobe.tried().map((it) => it.id)], ['bandana', 'bowtie'], 'shop items go on together, one per place');
  assert.deepEqual(keepLines(r), ['mybit_shop_line_many']);
  assert.match(mainBtn(r).getAttribute('aria-label'), /^mybit_keep_for_many/, 'kept together, for their total');

  keepBar(r).querySelector('.broom-keep-acts').children[0].click();
  assert.equal(r.ctx.BitWardrobe.tried().length, 0, 'take them off');
  assert.equal(keepBar(r), null);
  assert.equal(dock(r).querySelector('.broom-line').textContent, 'mybit_try_hint', 'back to its card and video');

  cards[0].click();
  const look = r.ctx.BitWardrobe.tried();
  assert.ok(look.length >= 2 && look.every((it) => it.source === 'shop'), 'a look at random, all from the shop');
  assert.equal(new Set(look.map((it) => it.slot)).size, look.length, 'one per place on the body');
  assert.equal(r.posts.length, posted, 'still free');
  r.ctx.BitSheet.close();
  assert.equal(r.ctx.BitWardrobe.preview(), null, 'closing takes it off');
});

test('the items: a running season shows only its own, and says how it comes', () => {
  const r = rig({});
  r.tell(dressed({ seasons: ['winter'] }));
  r.ctx.BitSheet.open();
  const scarf = card(r.sheet(), 'scarf');
  assert.equal(scarf.dataset.source, 'season', "winter's own item");
  assert.equal(scarf.querySelector('.broom-tag').textContent, 'mybit_season_winter');
  assert.equal(card(r.sheet(), 'witchHat'), null, 'not Halloween');
  assert.equal(card(r.sheet(), 'santaHat'), null, 'not Christmas either, until it starts');
  scarf.click();
  assert.deepEqual(keepLines(r), ['mybit_get_season']);
  assert.equal(mainBtn(r), null, 'nothing to buy: it comes with its season');
});

// A supporter's item in its month and a shop item, with the pass and the wallet faked.
function keepRig(t, { saved = true, answers = {} } = {}) {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-02T12:00:00Z') });
  const r = rig({
    answers: {
      '/api/bit/wear': (body) => ({ ok: true, bit: dressed({ owned: ['cap', ...body.worn.filter((id) => id !== 'cap')], worn: body.worn }) }),
      ...answers,
    },
  });
  const credits = { refreshed: 0, shop: 0 };
  r.ctx.XenonCredits = {
    supporterSaved: async () => saved,
    refresh: () => { credits.refreshed += 1; },
    openShop: () => { credits.shop += 1; },
  };
  r.ctx.Xenon.constants = { supportUrl: (source) => `https://example.com/support?src=${source}` };
  r.tell(dressed());
  r.ctx.BitSheet.open();
  return { ...r, credits };
}

const shown = (el) => el && !el.hidden;
const supporters = (r) => r.sheet().querySelector('.broom-tab[data-tab="supporter"]').click();
const joinOf = (r) => keepBar(r).querySelector('[data-support-source]');

test("a supporter's item in its month is kept with the pass saved on this PC, and goes on at once", async (t) => {
  const r = keepRig(t, { answers: { '/api/bit/claim': (body) => ({ ok: true, bit: dressed({ owned: ['cap', body.item] }) }) } });
  supporters(r);
  assert.equal(card(r.sheet(), 'cape').getAttribute('aria-disabled'), 'true', "January's item already shows as the next one");
  card(r.sheet(), 'crown').click();
  await settle(30);
  const keep = mainBtn(r);
  assert.equal(keep.textContent, 'mybit_keep');
  assert.ok(shown(keep), 'a pass is saved: the keep button');
  assert.equal(shown(joinOf(r)), false);
  keep.click();
  await settle(30);
  assert.deepEqual(r.posts.at(-2), { url: '/api/bit/claim', body: { item: 'crown' } });
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/wear', body: { worn: ['cap', 'crown'] } });
  assert.equal(note(r), 'mybit_kept');
  assert.equal(card(r.sheet(), 'crown').dataset.source, 'mine', 'its own now');
  assert.equal(keepBar(r), null, 'and the step under it is back to its card');
  assert.equal(dock(r).querySelector('.broom-line').textContent, 'mybit_kept_share', 'said as the way to show it');
  assert.ok(r.seen.includes('keep') && !r.seen.includes('buy'), 'a keep pressed is counted; a pass is not a buy');
});

test('without a pass the support sheet is offered instead of the keep button', async (t) => {
  const r = keepRig(t, { saved: false });
  supporters(r);
  card(r.sheet(), 'crown').click();
  await settle(30);
  const join = joinOf(r);
  assert.ok(shown(join));
  assert.equal(join.getAttribute('data-support-source'), 'bit-wardrobe');
  assert.match(join.href, /^https:/);
  assert.equal(shown(keepBar(r).querySelector('button.broom-btn.is-main')), false);
});

test('a run-out pass says so and offers renewing', async (t) => {
  const r = keepRig(t, { answers: { '/api/bit/claim': { ok: false, error: 'expired' } } });
  supporters(r);
  card(r.sheet(), 'crown').click();
  await settle(30);
  mainBtn(r).click();
  await settle(30);
  assert.equal(note(r), 'mybit_keep_expired');
  assert.ok(shown(joinOf(r)), 'renewing is one tap away');
});

test('an answer from the hub is never read as offline', async (t) => {
  const cases = [['revoked', 'sparks_err_revoked'], ['bad_code', 'preset_redeem_saved_stale'], ['bad_entry', 'mybit_keep_unavailable'],
    ['network', 'preset_redeem_offline']];
  for (const [error, line] of cases) {
    await t.test(error, async (st) => {
      const r = keepRig(st, { answers: { '/api/bit/claim': { ok: false, error } } });
      supporters(r);
      card(r.sheet(), 'crown').click();
      await settle(30);
      mainBtn(r).click();
      await settle(30);
      assert.equal(note(r), line);
    });
  }
});

test('a shop item is bought only with the box ticked, and short Sparks lead to the Store', async (t) => {
  const r = keepRig(t, { answers: { '/api/bit/buy': { ok: false, error: 'no_sparks', balance: 10, price: 50 } } });
  card(r.sheet(), 'bowtie').click();
  await settle(30);
  assert.deepEqual(keepLines(r), ['mybit_shop_line']);
  assert.match(mainBtn(r).getAttribute('aria-label'), /^mybit_keep_for/);
  assert.equal(r.sheet().querySelector('.broom-tick'), null, 'no box before asking to keep it');
  mainBtn(r).click();
  const buy = mainBtn(r);
  assert.equal(buy.textContent, 'mybit_buy');
  const posted = r.posts.length;
  buy.click();
  await settle(30);
  assert.equal(r.posts.length, posted, 'no box, no purchase');
  assert.equal(note(r), 'sparks_tick_first');

  r.sheet().querySelector('.broom-tick input').checked = true;
  buy.click();
  await settle(30);
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/buy', body: { item: 'bowtie', consent: 'item-2026-11' } });
  assert.equal(note(r), 'sparks_err_short');
  keepBar(r).querySelectorAll('button').find((b) => b.textContent === 'sparks_buy_more').click();
  assert.equal(r.credits.shop, 1, 'Buy Sparks opens the Store');
  assert.equal(r.ctx.BitSheet.isOpen(), false, 'the room steps aside');
});

test('news of the Bit that changes nothing under it leaves an open purchase open', async (t) => {
  const r = keepRig(t);
  card(r.sheet(), 'bowtie').click();
  await settle(30);
  mainBtn(r).click();
  const tick = r.sheet().querySelector('.broom-tick input');
  assert.ok(tick, 'the consent box is out');
  r.tell(dressed({ days: 4 }));
  assert.equal(r.sheet().querySelector('.broom-tick input'), tick, 'a new day redraws the rail, never the purchase');
  r.tell(dressed({ owned: ['cap', 'bowtie'] }));
  assert.equal(r.sheet().querySelector('.broom-tick'), null, 'kept on another place: the step changes');
});

test('a shop item bought on another PC comes back free, without the box', async (t) => {
  const r = keepRig(t, {
    answers: {
      '/api/community/sparks/owned?entryId=bit-bowtie': { ok: true, owned: true },
      '/api/bit/buy': (body) => ({ ok: true, bought: false, bit: dressed({ owned: ['cap', body.item] }) }),
    },
  });
  card(r.sheet(), 'bowtie').click();
  await settle(30);
  assert.equal(r.sheet().querySelector('.broom-tick'), null);
  const back = mainBtn(r);
  assert.equal(back.textContent, 'mybit_buy_back');
  assert.deepEqual(keepLines(r), ['mybit_buy_back_line'], 'it says it comes back free, with no price left to read as a second charge');
  back.click();
  await settle(30);
  assert.deepEqual(r.posts.at(-2), { url: '/api/bit/buy', body: { item: 'bowtie' } });
  assert.equal(r.credits.refreshed, 1);
  assert.ok(!r.seen.includes('buy'), 'brought back, not bought: not counted as a buy');
});

test('on a paired phone a kept item only says it is done from the PC', async (t) => {
  const r = keepRig(t);
  r.ctx.RemoteSurface = { isRemote: () => true };
  card(r.sheet(), 'bowtie').click();
  await settle(30);
  assert.equal(r.sheet().querySelector('.broom-tick'), null);
  assert.equal(mainBtn(r), null);
  assert.ok(keepLines(r).includes('mybit_keep_pc_only'));
});

test('Esc closes the drawer first, then the room, each giving the focus back', () => {
  const r = rig();
  r.tell(born({ tap: 'room' }));
  const btn = r.chip();
  btn.focus();
  btn.click();
  assert.ok(r.ctx.BitSheet.isOpen());
  const who = r.sheet().querySelector('.broom-who');
  who.focus();
  who.click();
  const drawer = r.sheet().querySelector('.broom-drawer');
  assert.equal(drawer.hidden, false);
  assert.equal(drawer.getAttribute('aria-label'), 'mybit_about');
  r.key('Escape');
  assert.equal(drawer.hidden, true, 'the drawer goes first');
  assert.ok(r.ctx.BitSheet.isOpen(), 'the room stays');
  assert.equal(r.document.activeElement, who);
  r.key('Escape');
  assert.equal(r.ctx.BitSheet.isOpen(), false);
  assert.equal(r.sheet(), null);
  assert.equal(r.document.activeElement, btn);
});

test('the own Bit keeps its look on its places even with the classic Bit chosen for the app', () => {
  const r = rig();
  r.tell(born({ classic: true }, { everywhere: false }));
  assert.equal(r.ctx.BitApp.own(), null, 'the rest of the app is classic');
  assert.ok(r.ctx.BitApp.personal(), 'the companion still has its own look');
  assert.ok(r.ctx.BitApp.director(), 'and its own rhythm');
});

test("the bubbles Bit talks from wear its body colour, the classic Bit the theme's green", () => {
  const r = rig();
  const tint = () => r.document.documentElement.style._props['--bit-body'];
  r.tell(born());
  assert.match(tint(), /^#[0-9a-f]{6}$/i);
  assert.equal(tint(), r.ctx.BitApp.look().body, 'the chat, the search window and the game card read it (bit-floor no longer paints)');
  r.tell(born({ classic: true }, { everywhere: false }));
  assert.equal(tint(), undefined, 'the classic Bit chosen for the app takes it off');
  for (const css of ['components/AIPanel/AIPanelConversation.css', 'components/GameCompanion/GameCompanion.css']) {
    assert.ok(src(css).includes('--bit-tint: var(--bit-body, var(--bit-action, #6ee787))'), css);
  }
});

// A tile of the dashboard, as index.html holds it.
function tileIn(r) {
  const section = r.document.createElement('section');
  section.setAttribute('data-dashboard-widget', 'bit');
  const mount = r.document.createElement('div');
  mount.className = 'bit-tile-mount';
  section.append(mount);
  r.document.body.append(section);
  return mount;
}

test('the Bit tile shows the egg, then the hatched Bit with its name and age, and opens its sheet', () => {
  const r = rig();
  const mount = tileIn(r);
  r.ctx.BitTile.renderWidgets();
  assert.equal(mount.children.length, 0, 'nothing before the server has said anything');
  r.tell(egg());
  assert.equal(mount.querySelector('.bitt-name').textContent, 'mybit_egg_label');
  assert.equal(mount.querySelector('.bitt-line').textContent, 'mybit_tap_hatch');
  r.tell(born({ tap: 'room' }, { name: 'Pixel', stage: 'young', days: 12 }));
  assert.equal(mount.querySelector('.bitt-name').textContent, 'Pixel');
  assert.equal(mount.querySelector('.bitt-line').textContent, 'mybit_age');
  const sprite = mount.querySelector('.bitt-sprite');
  assert.equal(sprite.getAttribute('aria-label'), 'mybit_open');
  r.tell(born({ tap: 'room' }, { name: 'Pixel', stage: 'young', days: 12, reactionsPerHour: 2 }));
  assert.equal(mount.querySelector('.bitt-sprite'), sprite, 'a word that changes nothing shown draws nothing again');
  sprite.click();
  assert.ok(r.sheet(), 'the sheet opens from the tile');
});

test('a moment plays on every own Bit of the page at once: clock and tile', () => {
  const r = rig();
  const mount = tileIn(r);
  r.tell(born({ place: 'topbar' }));
  r.ctx.BitTile.renderWidgets();
  const played = [];
  r.ctx.BitApp.playerFor = (host) => ({ running: true, play: (id) => played.push([host.className, id]) });
  r.ctx.BitApp.director = () => ({ react: () => 'fanSweat' });
  r.send('system', { cpuTemp: 90, gpuTemp: 40 });
  assert.deepEqual(played.map(([cls]) => cls).sort(), ['bitc-chip', 'bitt-sprite']);
  assert.ok(played.every(([, id]) => id === 'fanSweat'));
  assert.ok(mount.querySelector('[data-own-bit]'));
});

test('on a layer page the tile takes the stream through its own handlers', () => {
  const r = rig();
  const mount = tileIn(r);
  r.ctx.BitTile.onBit(born({}, { name: 'Pixel' }));
  assert.equal(r.ctx.BitApp.state().name, 'Pixel');
  assert.equal(mount.querySelector('.bitt-name').textContent, 'Pixel');
  r.fakeDirector();
  r.ctx.BitTile.onStatus({ gaming: false });
  r.ctx.BitTile.onStatus({ gaming: true });
  r.ctx.BitTile.onMedia({ active: true, playbackStatus: 'Playing', title: 'One' });
  r.ctx.BitTile.onMedia({ active: true, playbackStatus: 'Playing', title: 'Two' });
  assert.deepEqual(r.reactions, ['hello', 'gameStart', 'trackChange']);
});

test('the room waits for the settings and for a first run that is due, and never opens under it', () => {
  const waiting = [];
  const r = rig();
  r.ctx.XenonInterrupts = { PRIORITY: { message: 10 }, whenIdle: (fn) => waiting.push(fn), registerOverlay() {} };
  const run = { due: true, open: false };
  r.ctx._hubHydratedFromServer = false;
  r.ctx.UsageAsk = { shouldAsk: () => run.due, isOpen: () => run.open };
  r.tell(egg());
  assert.equal(waiting.length, 0, 'the Bit was heard before the settings: nothing asks for the screen yet');
  r.ctx._hubHydratedFromServer = true;
  r.runTimers();
  assert.equal(waiting.length, 0, 'the first run is due and not on screen yet');
  run.open = true;
  r.runTimers();
  assert.equal(waiting.length, 1, 'with the question up, the room waits its turn behind it');
  // The question's own step marked the setup (js/usage-ask/bit-step.js): nothing opens after it.
  r.tell({ ...egg(), prefs: { ...egg().prefs, setup: true } });
  run.due = false;
  run.open = false;
  waiting.shift()();
  assert.equal(r.sheet(), null);
});

// Left to the queue's next gap, the dashboard showed for two seconds between the question and the stage, and a
// card of Bit's got in first and stayed over it (28 Nov 2026).
test('the first question melts into the stage of its birth, never into the dashboard first', () => {
  const waiting = [];
  const r = rig();
  r.ctx.XenonInterrupts = { PRIORITY: { message: 10 }, whenIdle: (fn) => { waiting.push(fn); return () => waiting.splice(waiting.indexOf(fn), 1); }, registerOverlay() {} };
  r.ctx.UsageAsk = { shouldAsk: () => true, isOpen: () => true };
  r.ctx.dispatchEvent({ type: 'xenon-first-run-done' });
  assert.equal(r.birth(), null, 'no Bit heard yet: nothing to open');
  r.tell(egg());
  assert.equal(waiting.length, 1, 'with the question up, it waits behind it');
  assert.equal(r.ctx.BitCompanion.meeting(), true, 'a page of widgets only waits for it');
  r.ctx.dispatchEvent({ type: 'xenon-first-run-done' });
  assert.ok(r.birth(), 'the question closing opens the stage in the same change');
  assert.equal(waiting.length, 0, 'and it no longer waits for a gap');
  assert.equal(r.ctx.BitCompanion.meeting(), true, 'on its stage');
  assert.deepEqual(r.posts.filter((p) => p.body?.met === true).length, 1, 'remembered once');
  r.ctx.dispatchEvent({ type: 'xenon-first-run-done' });
  assert.equal(r.document.querySelectorAll('.bbirth').length, 1);
  r.ctx.BitBirth.close();
  assert.equal(r.ctx.BitCompanion.meeting(), false, 'gone: the page may leave');
});

// "Only on the phone" hides this PC's page: the birth opened on it was lost there (27 Dec 2026).
test('with a phone in, Bit is born on the phone: the page of the PC no longer waits for its stage', () => {
  const waiting = [];
  const r = rig();
  r.ctx.XenonInterrupts = { PRIORITY: { message: 10 }, whenIdle: (fn) => { waiting.push(fn); return () => waiting.splice(waiting.indexOf(fn), 1); }, registerOverlay() {} };
  r.ctx.UsageAsk = { shouldAsk: () => true, isOpen: () => true };
  r.tell(egg());
  assert.equal(r.ctx.BitCompanion.meeting(), true);
  r.ctx.BitCompanion.bornElsewhere();
  assert.equal(waiting.length, 0, 'it leaves the queue');
  assert.equal(r.ctx.BitCompanion.meeting(), false, 'and the first question melts into the dashboard');
  r.ctx.dispatchEvent({ type: 'xenon-first-run-done' });
  r.tell(egg());
  assert.equal(r.birth(), null, 'not here, not later');
  assert.deepEqual(r.posts.filter((p) => p.body?.met === true), [], 'the phone says when it opened');
  assert.ok(r.chip(), 'its computer waits by the clock all the same');
});

test('until its setup is done, the room opens by itself once, on one page, and is remembered', async () => {
  const waiting = [];
  const cards = [];
  const page = () => {
    const r = rig();
    r.ctx.XenonInterrupts = { PRIORITY: { message: 10 }, whenIdle: (fn) => waiting.push(fn), registerOverlay() {} };
    r.ctx.BitMessages = { file: (messages) => { cards.push(...messages); return Promise.resolve(true); }, firstLine: (x) => x };
    return r;
  };
  const setupIn = async (r) => { r.document.head.children.find((n) => /room-setup.js$/.test(n.src)).onload(); await settle(); };
  const r = page();
  r.tell(egg());
  r.tell(egg());
  assert.equal(r.sheet(), null, 'not over the first-run choice');
  assert.equal(waiting.length, 1, 'asked once a page');
  waiting.shift()();
  assert.ok(r.birth(), 'its computer is shown, on the stage of its birth, when the screen is free');
  assert.equal(r.sheet(), null, 'never in its room');
  assert.deepEqual(r.posts.filter((p) => p.url === '/api/bit/prefs').map((p) => p.body), [{ met: true }], 'that it opened is kept by the engine');
  r.ctx.BitBirth.close();
  r.tell(egg());
  assert.equal(waiting.length, 0, 'closed: not again on this page');
  page().tell(egg({ met: true }));
  assert.equal(waiting.length, 0, 'the next time the page opens it waits by the clock: one full screen is enough');
  const next = page();
  next.tell({ ...egg(), eggAt: '2026-01-01T00:00:00.000Z' });
  waiting.shift()();
  assert.ok(next.birth(), 'never met (the save did not reach the engine): it opens, however old the egg');
  const founder = page();
  founder.tell({ ...egg(), founder: true });
  waiting.shift()();
  assert.match(founder.birth().textContent, /mybit_card_text/, 'a founder meets it right after the update, and reads why it carries the mark');
  const notSet = page();
  notSet.tell(born({}, { born: '2026-01-01T00:00:00.000Z' }));
  assert.equal(waiting.length, 0, 'hatched but not set up: first the file that draws the setup');
  await setupIn(notSet);
  waiting.shift()();
  assert.ok(notSet.sheet(), 'then its room opens, where the setup waits');
  const late = page();
  late.tell(born());
  late.tell(born({ setup: true }));
  await setupIn(late);
  waiting.shift()();
  assert.equal(late.sheet(), null, 'done on another screen meanwhile: nothing opens');
  page().tell(born({ setup: true }));
  page().tell(egg({ place: 'off' }));
  assert.equal(waiting.length, 0, 'set up already, or no Bit wanted anywhere: nothing opens');
  page().tell(egg({ setup: true }));
  assert.equal(waiting.length, 0, 'an egg the first run already showed (js/usage-ask/bit-step.js) waits by the clock');
  const pocket = page();
  pocket.ctx.location = { search: '?panel=sheet&open=pocket&alone=pocket' };
  pocket.tell(egg());
  assert.equal(waiting.length, 0, "not in the pocket's little window, which holds the pocket alone");
  assert.deepEqual(cards, [], 'no card for the egg or the setup: the room itself opens');
});

test('a closed month is told once, as a message of Bit with its card; a new month takes an unread one back', () => {
  const r = rig();
  const filed = [];
  r.ctx.BitMessages = { file: (messages, live) => { filed.push(JSON.parse(JSON.stringify({ messages, live }))); return Promise.resolve(true); }, firstLine: (s) => s };
  const nov = { key: '2026-11', days: 12, gaming: 600, music: 0, coding: 0, hot: 0, night: 0, early: 0, gifts: 2, items: [] };
  const old = { born: '2026-01-01T00:00:00.000Z' };
  r.tell(born({}, { ...old, recap: { month: nov, year: null } }));
  r.tell(born({}, { ...old, name: 'Pixel', recap: { month: nov, year: null } }));
  assert.equal(filed.length, 1, 'once a page for the same month');
  const [msg] = filed[0].messages;
  assert.deepEqual([msg.id, msg.kind, msg.surface, msg.action.type, msg.action.label, msg.body], ['bit:recap:2026-11', 'bit', 'dashboard', 'bit', 'mybit_recap_open', 'mybit_recap_msg']);
  assert.deepEqual(filed[0].live, { bit: ['bit:recap:2026-11'] });
  r.tell(born({}, { ...old, recap: { month: { ...nov, key: '2026-12' }, year: { ...nov, key: '2026' } } }));
  assert.deepEqual(filed[1].live, { bit: ['bit:recap:2026', 'bit:recap:2026-12'] }, 'an unread November goes');
  const off = rig();
  const none = [];
  off.ctx.BitMessages = { file: (m) => { none.push(m); return Promise.resolve(true); }, firstLine: (s) => s };
  off.tell(born({ place: 'off' }, { ...old, recap: { month: nov, year: null } }));
  off.tell(born({ setup: true }, { ...old, recap: { month: null, year: null } }));
  assert.deepEqual(none, [], 'no Bit wanted anywhere, or no month closed yet');
});

// ── room-setup.js: where to see it, how it moves on the other screens, what it can do; until it is done ──
// Loaded on every page with a companion: its signs, the timer it waits on, the microphone, and the pocket's styles (a link, no src).
const ALWAYS = ['shared/src/bit-signs.js', 'js/bit-companion/signals.js', 'js/bit-companion/signs.js', 'js/bit-companion/timer-now.js', 'js/bit-companion/mic-now.js', 'js/bit-companion/day-words.js', 'js/bit-companion/day.js', 'js/bit-companion/day-line.js', 'js/bit-companion/perks.js', 'js/bit-companion/room-desk.js', 'js/bit-companion/bar-pick.js', 'js/bit-companion/tap-key.js', 'js/bit-companion/room-tap.js', 'js/bit-companion/room-site.js', 'js/bit-companion/settings-room.js', 'shared/src/bit-ai-parked.js', 'shared/src/bit-ai-layout.js', 'js/bit-companion/bit-ai-switch.js', 'js/bit-companion/wardrobe-worn.js', 'shared/src/bit-sets.js', 'js/bit-companion/wardrobe-looks.js', 'js/bit-companion/wardrobe-pass.js'];
const TIPS = ['js/first-run/tips.js', 'js/first-run/gear.js', 'js/first-run/gear-offer.js']; // on the PC's own dashboard only: tested below
const loaded = (head) => head.children.filter((n) => n.tag === 'script' && ![...ALWAYS, ...TIPS].includes(n.src)).map((n) => n.src);

test('the guided setup is fetched only while it is due', () => {
  const tags = (r) => loaded(r.document.head);
  const done = rig();
  done.tell(born({ setup: true }));
  assert.deepEqual(tags(done), [], 'set up already: never fetched');
  const r = rig();
  r.tell(egg());
  r.tell(born());
  assert.deepEqual(tags(r), ['js/bit-companion/birth-fx.js', 'js/bit-companion/birth-talk.js', 'js/bit-companion/birth.js', SETUP], 'a Bit not yet born, then its Bit: fetched once, with its birth');
  const restored = rig();
  restored.tell(egg({ setup: true }));
  assert.deepEqual(tags(restored), ['js/bit-companion/birth-fx.js', 'js/bit-companion/birth-talk.js', 'js/bit-companion/birth.js', SETUP], 'a backup brings its settings, never a Bit: its birth still comes');
  const later = rig();
  later.tell(born());
  assert.deepEqual(tags(later), [SETUP], 'born already: no birth to play');
});

const drawerOf = (r) => r.sheet().querySelector('.broom-drawer');
const buttonIn = (el, text) => el.querySelectorAll('button').find((b) => b.textContent === text);
const submit = (form) => (form._handlers.submit || []).forEach((fn) => fn({ preventDefault() {} }));

test('the guided setup opens by itself in the room until it is done: where, then what it can do', async () => {
  const r = rig({ setup: true, answers: { '/api/bit/prefs': (body) => ({ ok: true, bit: born({ ...body, setup: true }) }) } });
  r.tell(born());
  r.ctx.BitSheet.open();
  const drawer = drawerOf(r);
  assert.equal(drawer.hidden, false, 'it opens by itself');
  assert.equal(drawer.querySelector('.broom-drawer-title').textContent, 'mybit_guide_title');
  assert.equal(drawer.querySelector('[data-guide-step]').textContent, 'mybit_guide_where');
  await settle();
  assert.deepEqual(r.posts.filter((x) => x.body.setup), [], 'being shown is not being done');
  assert.equal(drawerOf(r).querySelectorAll('.bitc-bar-card').length, 2, 'the two bars, as pictures');
  assert.equal(buttonIn(drawerOf(r), 'mybit_desk_main'), undefined, 'no desktop where the shell cannot draw it');
  assert.equal(buttonIn(drawerOf(r), 'mybit_guide_back'), undefined, 'nothing before the first step');
  buttonIn(drawerOf(r), 'mybit_guide_next').click();
  assert.equal(drawerOf(r).querySelector('[data-guide-step]').textContent, 'mybit_guide_can', 'nowhere else to go: nothing to ask on how it moves');
  assert.equal(r.document.activeElement, drawerOf(r).querySelector('[data-guide-step]'), 'the focus goes to the question');
  const lines = drawerOf(r).querySelectorAll('.bitc-line').map((l) => l.textContent);
  assert.deepEqual(lines, ['mybit_guide_step', 'mybit_guide_can_react', 'mybit_guide_can_room', 'mybit_guide_can_chat']);
  buttonIn(drawerOf(r), 'mybit_guide_back').click();
  assert.equal(drawerOf(r).querySelector('[data-guide-step]').textContent, 'mybit_guide_where', 'back one step');
  buttonIn(drawerOf(r), 'mybit_guide_next').click();
  buttonIn(drawerOf(r), 'mybit_guide_done').click();
  assert.equal(drawerOf(r).hidden, true, 'done closes it');
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { setup: true } }, 'and keeps it done, for every screen');
  r.ctx.BitSheet.close();
  r.ctx.BitSheet.open();
  assert.equal(drawerOf(r).hidden, true, 'never again');
});

test('the guided setup offers the other screens where the shell draws it, how it moves there, and stays due when closed early or the answer fails', async () => {
  const r = rig({ setup: true, answers: { '/api/bit/prefs': { ok: false, error: 'offline' } } });
  const played = [];
  let finish = () => {};
  r.ctx.BitWarp = { move: (sprite, name) => { played.push([sprite.className, name]); return new Promise((resolve) => { finish = resolve; }); } };
  r.ctx.__XENON_NATIVE__ = true;
  r.ctx.__XENON_NATIVE_CAPS__ = { bitDesk: true };
  r.tell(born({ place: 'topbar' }));
  r.ctx.BitSheet.open();
  await settle();
  assert.ok(buttonIn(drawerOf(r), 'mybit_desk_main'), 'on the desktop too');
  assert.equal(buttonIn(drawerOf(r), 'mybit_roam_walk'), undefined, 'where first, how it moves next');
  buttonIn(drawerOf(r), 'mybit_guide_next').click();
  assert.equal(drawerOf(r).querySelector('[data-guide-step]').textContent, 'mybit_guide_moves');
  assert.ok(buttonIn(drawerOf(r), 'mybit_roam_walk'), 'how it gets around out there');
  buttonIn(drawerOf(r), 'mybit_warp_beam').click();
  await settle();
  assert.deepEqual(played, [['broom-bit', 'beam']], 'a tap plays the effect on the big Bit');
  assert.ok(drawerOf(r).classList.contains('is-watching'), 'the drawer steps aside while it plays');
  finish();
  await settle();
  assert.equal(drawerOf(r).classList.contains('is-watching'), false, 'and comes back');
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { warp: 'beam' } }, 'and asks to keep it');
  r.ctx.BitSheet.close();
  r.ctx.BitSheet.open();
  assert.equal(drawerOf(r).hidden, false, 'closed before its last step: the next room offers it again');
  buttonIn(drawerOf(r), 'mybit_guide_next').click();
  buttonIn(drawerOf(r), 'mybit_guide_next').click();
  buttonIn(drawerOf(r), 'mybit_guide_done').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { setup: true } });
  assert.notEqual(r.ctx.BitApp.state().prefs.setup, true, 'not saved: still due');
  r.ctx.BitSheet.close();
  r.ctx.BitSheet.open();
  assert.equal(drawerOf(r).hidden, false, 'not saved: the next room offers it again');
});

test('a hatch the live stream tells before its answer shows nothing before the stage does', async () => {
  let early = () => {};
  const r = rig({ answers: { '/api/bit/hatch': () => { early(); return { ok: true, bit: born() }; } } });
  const chips = [];
  const desk = [];
  r.ctx.BitDesk = { play: (id) => desk.push(id) };
  early = () => { r.tell(born()); chips.push(r.chip()); }; // the server's stream can be faster than the answer
  r.tell(egg());
  r.ctx.BitCompanion.tap();
  r.birth().querySelector('[data-hatch]').click();
  await settle();
  assert.deepEqual(chips, [null], 'no Bit by the clock while it is being born');
  assert.ok(r.birth().querySelector('.bbirth-say'), 'the stage goes on to its first words');
  assert.deepEqual(desk, [], 'and no hatch plays anywhere else: the stage is its birth');
  const elsewhere = rig();
  const played = [];
  elsewhere.ctx.BitDesk = { play: (id) => played.push(id) };
  elsewhere.tell(egg());
  elsewhere.tell(born()); // born on another screen of the same PC
  await settle();
  assert.deepEqual(played, ['hatch'], 'born on another screen: this one plays its hatch');
});

test('a moment reaches Bit on the desktop too, even while the page keeps its own Bits still', () => {
  const r = rig();
  r.tell(born({ place: 'topbar' }));
  const desk = [];
  r.ctx.BitApp.playerFor = () => ({ running: false, play() {} });
  r.ctx.BitApp.director = () => ({ react: () => 'wave' });
  r.ctx.BitDesk = { on: () => false, play: (id) => desk.push(id) };
  r.send('widget_auto_updated', {});
  assert.deepEqual(desk, [], 'held, and no Bit on the desktop: the moment waits');
  r.ctx.BitDesk.on = () => true;
  r.send('widget_auto_updated', {});
  assert.deepEqual(desk, ['wave']);
  r.send('bit_play', { clip: 'hop' });
  assert.deepEqual(desk, ['wave', 'hop'], 'a move asked from the chat as well');
});

test('on a Mac with a notch its room offers the notch or the Dock, and says what the notch is', async () => {
  const r = rig({ answers: { '/api/bit/prefs': (body) => ({ ok: true, bit: born({ desk: 'main', ...body }) }) } });
  const btn = (text) => r.sheet().querySelectorAll('.broom-drawer .bitc-seg-btn').find((b) => b.textContent === text);
  const said = (key) => r.sheet().querySelectorAll('.broom-drawer .bitc-line').some((l) => l.textContent === key);
  const look = (displays, prefs = {}) => {
    r.ctx.BitSheet.close?.();
    r.ctx.__XENON_NATIVE__ = true;
    r.ctx.__XENON_NATIVE_CAPS__ = { bitDesk: true };
    r.ctx.navigator = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15' };
    r.ctx.XenonNative = { ...r.ctx.XenonNative, displayState: () => ({ displays, active: '1' }) };
    r.tell(born({ desk: 'main', ...prefs }));
    r.ctx.BitSheet.open();
    openAbout(r);
  };
  const macbook = { id: '1', primary: true, notch: true, x: 0, y: 0 };
  look([macbook]);
  assert.equal(btn('mybit_desk_notch_on').getAttribute('aria-pressed'), 'true', 'in the notch by default');
  assert.ok(said('mybit_desk_notch_line') && said('mybit_desk_wheel') && !said('mybit_guide_desk_line_mac'), 'what the notch is and how to size it, not the Dock line');
  assert.ok(!said('mybit_guide_desk_line'), 'never the taskbar on a Mac');
  btn('mybit_desk_notch_off').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { deskNotch: false } });
  look([macbook], { deskNotch: false });
  assert.equal(btn('mybit_desk_notch_off').getAttribute('aria-pressed'), 'true');
  assert.ok(said('mybit_guide_desk_line_mac') && !said('mybit_guide_desk_line'), 'over the Dock: the Dock line, never the taskbar');
  look([{ ...macbook, notch: false }]);
  assert.equal(btn('mybit_desk_notch_on'), undefined, 'no notch, no such choice');
  look([macbook], { desk: 'off' });
  assert.equal(btn('mybit_desk_notch_on'), undefined, 'off the desktop: nothing to place');
});

test('on the desktop: chosen in its room only where the shell draws it, said what it is, with a way back after a drag', async () => {
  const r = rig({ answers: { '/api/bit/prefs': (body) => ({ ok: true, bit: born({ desk: 'main', deskX: 0.3, ...body }) }) } });
  const btn = (text) => r.sheet().querySelectorAll('.broom-drawer .bitc-seg-btn').find((b) => b.textContent === text);
  const said = (key) => r.sheet().querySelectorAll('.broom-drawer .bitc-line').some((l) => l.textContent === key);
  const look = (native, caps, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/142') => {
    r.ctx.BitSheet.close?.();
    r.ctx.__XENON_NATIVE__ = native;
    r.ctx.__XENON_NATIVE_CAPS__ = caps;
    r.ctx.navigator = { userAgent: ua };
    r.tell(born({ desk: 'main', deskX: 0.3 }));
    r.ctx.BitSheet.open();
    openAbout(r);
  };
  look(false, {});
  assert.ok(!btn('mybit_desk_main') && !said('mybit_desk_needs_app'), 'not in a browser, not even a word');
  look(true, { layers: true });
  assert.ok(!btn('mybit_desk_main') && said('mybit_desk_needs_app'), 'an app from before it: what it takes');
  look(true, { layers: true }, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15');
  assert.ok(!said('mybit_desk_needs_app'), 'an app from before it off Windows: not promised');
  look(true, { bitDesk: false });
  assert.ok(!btn('mybit_desk_main') && !said('mybit_desk_needs_app'), 'a new app that cannot draw it here: nothing');
  look(true, { bitDesk: true }, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15');
  assert.ok(btn('mybit_desk_main') && said('mybit_guide_desk_line_mac') && !said('mybit_desk_linux'), 'a Mac: the choice and how it is there');
  look(true, { bitDesk: true }, 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15');
  assert.ok(btn('mybit_desk_main') && said('mybit_desk_linux') && !said('mybit_guide_desk_line_mac'), 'Linux the same');
  look(true, { bitDesk: true });
  assert.equal(btn('mybit_desk_main').getAttribute('aria-pressed'), 'true', 'on by default, on the main screen');
  assert.ok(said('mybit_guide_desk_line'), 'with what it is');
  assert.ok(btn('mybit_roam_walk') && btn('mybit_warp_beam'), 'and how it gets around there');
  assert.ok(!said('mybit_guide_desk_line_mac') && !said('mybit_desk_mac') && !said('mybit_desk_linux'), 'no such line on Windows');
  btn('mybit_desk_reset').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { deskX: null, deskY: null, deskScreen: '' } }, 'its usual spot: along the bar of the main screen');
  btn('mybit_desk_off').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { desk: 'off' } });
  assert.equal(btn('mybit_desk_reset'), undefined, 'off: no place to go back to');
  assert.equal(btn('mybit_roam_walk'), undefined, 'and no way to move');
  assert.equal(btn('mybit_desk_all'), undefined, 'one screen to go to: no every-screen choice');
  // Two screens besides the dashboard's: travelling, and which screens, by the names the first question gives
  // them (screen-name.js), never the system's numbering in the shell's label.
  const two = { displays: [
    { id: 'b', x: 1920, y: 0, name: 'B', width: 1920, height: 1080, label: 'Display 3 — 1920×1080' },
    { id: 'a', x: 0, y: 0, primary: true, name: 'A', width: 2560, height: 1440, label: 'Display 2 — 2560×1440' },
    { id: 'd', x: 0, y: 1080, name: 'Dash', width: 2560, height: 720, label: 'Display 1 — 2560×720' },
  ], active: 'd' };
  r.ctx.ScreenName = require('../js/alerts/screen-name.js');
  r.ctx.t = (key) => (key === 'xmenu_screen_main_named' ? '{name}, main' : key);
  const shows = (prefs) => { r.ctx.BitSheet.close?.(); r.tell(born(prefs)); r.ctx.BitSheet.open(); openAbout(r); };
  r.ctx.XenonNative = { displayState: () => two };
  shows({ desk: 'main' });
  assert.equal(btn('Dash'), undefined, 'never the screen of the dashboard');
  assert.equal(btn('A, main').getAttribute('aria-pressed'), 'true', 'one screen: the main one by default');
  btn('B').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { deskScreen: 'b', deskX: null, deskY: null } }, 'another screen, at its usual spot there');
  btn('mybit_desk_all').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { desk: 'all' } });
  shows({ desk: 'all' });
  assert.ok(['A, main', 'B'].every((t) => btn(t).getAttribute('aria-pressed') === 'true'), 'travelling: every screen at first');
  btn('B').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { deskScreens: ['a'] } }, 'one taken off');
  shows({ desk: 'all', deskScreens: ['a'] });
  const before = r.posts.length;
  btn('A, main').click();
  await settle();
  assert.equal(r.posts.length, before, 'the last screen stays on');
  btn('B').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { deskScreens: [] } }, 'all of them again: every screen');
  // The Xenon menu's window has no display state: the shell hands it the screens.
  r.ctx.XenonNative = { displayState: () => ({ displays: [] }) };
  r.ctx.__XENON_BIT_SCREENS__ = two;
  shows({ desk: 'all' });
  assert.ok(btn('B') && btn('A, main'), 'the same screens in the menu');
  delete r.ctx.__XENON_BIT_SCREENS__;
  // Two of one model differ by size; no model name leaves the size; nothing at all, its place in the row.
  r.ctx.XenonNative = { displayState: () => ({ active: 'd', displays: [
    { id: 'd', x: 0, y: 0, name: 'Dash', width: 2560, height: 720 },
    { id: 'p', x: -1920, y: 0, primary: true, name: 'Twin', width: 3840, height: 2160 },
    { id: 'q', x: 2560, y: 0, name: 'Twin', width: 1920, height: 1080 },
    { id: 'n', x: 4480, y: 0, width: 1080, height: 1920 },
    { id: 'z', x: 5560, y: 0 },
  ] }) };
  shows({ desk: 'all' });
  assert.ok(['Twin 3840×2160, main', 'Twin 1920×1080', '1080×1920', 'mybit_desk_screen_n'].every((t) => btn(t)), 'every screen told apart');
  r.ctx.XenonNative = { displayState: () => two };
  r.ctx.t = (key) => key;

  // Kept for supporters (perks.js): the heart on the choice, and the server's 'locked' opens the extra, not an error.
  const offered = [];
  r.ctx.BitSheet.close?.();
  r.ctx.BitPerks = { mark: (el, id) => el?.classList.add('is-perk-' + id), offer: (id, again) => offered.push([id, again]) };
  r.answers['/api/bit/prefs'] = { ok: false, error: 'locked', perk: 'allScreens' };
  r.tell(born({ desk: 'main' }));
  r.ctx.BitSheet.open();
  openAbout(r);
  assert.ok(btn('mybit_desk_all').classList.contains('is-perk-allScreens'));
  btn('mybit_desk_all').click();
  await settle();
  assert.equal(offered[0][0], 'allScreens');
  assert.ok(!said('mybit_save_failed'), 'locked is not a failure');
  r.tell(born({ desk: 'all' }));
  assert.ok(!btn('mybit_desk_all').classList.contains('is-perk-allScreens'), 'chosen before: no heart on what it has');
});

const OFFER = 'js/first-run/desk-offer.js';
test('Bit on the desktop is loaded only in the shell that can draw it, never in a browser', () => {
  for (const [native, caps, want] of [[false, {}, 0], [true, {}, 0], [true, { bitDesk: true }, 2]]) {
    const { document } = makeDom();
    document.head = document.createElement('head');
    const ctx = { console, document, window: null, __XENON_NATIVE__: native, __XENON_NATIVE_CAPS__: caps, addEventListener() {} };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src('js/bit-companion/companion.js'), ctx);
    assert.deepEqual(document.head.children.filter((n) => n.tag === 'script' && ALWAYS.includes(n.src)).map((n) => n.src), ALWAYS, 'its signs, everywhere');
    const tags = loaded(document.head).filter((t) => t !== OFFER);
    assert.deepEqual(tags, want ? ['shared/src/bit-cells.js', 'shared/src/bit-cells-warp.js', 'js/bit-companion/desk-frames.js', 'js/bit-companion/desk-screens.js', 'js/bit-companion/desk-spot.js', 'js/bit-companion/desk-try.js', 'js/bit-companion/desk-stroll.js', 'js/bit-companion/desk.js'] : []);
    assert.equal(loaded(document.head).includes(OFFER), native, 'the desktop widgets offer: in the app only (first-run/desk-offer.js)');
  }
});

test('the tips of the first weeks are loaded on the PC\'s own dashboard, never on a phone or a layer page', () => {
  for (const [more, want] of [[{}, true], [{ __xenonRemote: true }, false], [{ isLayerPage: () => true }, false]]) {
    const { document } = makeDom();
    document.head = document.createElement('head');
    const ctx = { console, document, window: null, addEventListener() {}, ...more };
    ctx.window = ctx;
    vm.runInNewContext(src('js/bit-companion/companion.js'), ctx);
    for (const file of TIPS) assert.equal(document.head.children.some((n) => n.src === file), want, `${file} ${JSON.stringify(Object.keys(more))}`);
  }
});

test('a tap opens what the person chose: its pocket by default, the chat or its room; its computer the stage of its birth', () => {
  const pocketAsked = (r) => r.document.head.children.filter((n) => n.src === 'js/bit-companion/pocket.js').length;
  const r = rig();
  r.tell(born());
  r.chip().click();
  assert.equal(pocketAsked(r), 1, 'the pocket, fetched the first time');
  assert.equal(r.sheet(), null);
  r.chip().click();
  assert.equal(pocketAsked(r), 1, 'once');
  const chat = rig();
  const opened = [];
  chat.ctx.DashboardOpen = { run: (req) => opened.push(req.open) };
  chat.tell(born({ tap: 'chat' }));
  chat.chip().click();
  assert.deepEqual(opened, ['chat']);
  const shell = rig();
  shell.tell(egg());
  shell.chip().click();
  assert.ok(shell.birth(), 'its computer opens the stage of its birth');
  assert.equal(shell.sheet(), null);
});

test('a tap can run one key of the pocket, picked in its room among what this PC runs; the dashboard Bit runs it', async () => {
  const keys = [
    { id: 'mic', icon: 'mic', label: 'deck_act_micMute', act: { run: { type: 'micMute', mode: 'toggle' } } },
    { id: 'timer', icon: 'timer', label: 'mybit_pocket_timer', act: { run: { type: 'timerStart', label: 'Bit', minutes: '25' } } },
  ];
  const kept = {};
  const r = rig({ answers: { '/api/bit/prefs': (body) => ({ ok: true, bit: born(Object.assign(kept, body)) }), '/api/bit/pocket': { ok: true, usual: [], choices: keys }, '/actions/run': { ok: true } } });
  r.tell(born());
  r.ctx.BitSheet.open();
  openAbout(r);
  const seg = (text) => r.sheet().querySelectorAll('.broom-drawer .bitc-seg-btn').find((b) => b.textContent === text);
  assert.equal(seg('deck_act_micMute'), undefined, 'no keys to pick while a tap opens the pocket');
  seg('mybit_tap_key').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { tap: 'key' } });
  await settle(30); // the keys are read from the server
  assert.equal(seg('mybit_tap_key').getAttribute('aria-pressed'), 'true');
  assert.ok(seg('mybit_pocket_timer'), 'the keys this PC runs');
  seg('deck_act_micMute').click();
  await settle();
  assert.deepEqual(r.posts.at(-1), { url: '/api/bit/prefs', body: { tapKey: 'mic' } });
  await settle(30);
  assert.equal(seg('deck_act_micMute').getAttribute('aria-pressed'), 'true');
  r.ctx.BitSheet.close();
  r.tell(born({ tap: 'key', tapKey: 'mic' }));
  r.chip().click();
  await settle(30);
  assert.deepEqual(r.posts.at(-1), { url: '/actions/run', body: { type: 'micMute', mode: 'toggle' } });
  assert.ok(!r.document.head.children.some((n) => n.src === 'js/bit-companion/pocket.js'), 'no pocket');
});

test('a choice in the room keeps the drawer and the keyboard where they were; another drawer starts at the top', async () => {
  const r = rig({ answers: { '/api/bit/prefs': (body) => ({ ok: true, bit: born({ ...body }) }) } });
  r.tell(born());
  r.ctx.BitSheet.open();
  const gear = () => r.sheet().querySelector('.broom-tools .broom-icon');
  gear().focus();
  gear().click();
  const body = () => r.sheet().querySelector('.broom-drawer .broom-panel-body');
  const few = () => r.sheet().querySelectorAll('.broom-drawer .bitc-seg-btn').find((b) => b.textContent === 'mybit_react_few');
  body().scrollTop = 420;
  const [pressed, opener] = [few(), gear()];
  pressed.focus();
  pressed.click();
  await settle();
  assert.equal(body().scrollTop, 420, 'still where the person was');
  assert.ok(few() !== pressed && r.document.activeElement === few(), 'on the choice, drawn again');
  r.sheet().querySelector('.broom-drawer-head button').click();
  assert.ok(gear() !== opener && r.document.activeElement === gear(), 'closed: on the button that opened it, drawn again too');
  r.ctx.BitSheet.close();
  r.ctx.BitSheet.open();
  openAbout(r);
  assert.ok(!body().scrollTop, 'opened again: from the top');
});

test('Settings → Bit has a row that opens its room, once Bit has hatched', () => {
  const r = rig();
  const group = r.document.createElement('div');
  group.className = 'settings-group settings-ai-group';
  group.setAttribute('data-settings-cat', 'ai');
  const grid = r.document.createElement('div');
  grid.className = 'settings-grid';
  const first = r.document.createElement('div');
  grid.append(first);
  group.append(grid);
  r.document.body.append(group);
  r.tell(egg());
  const row = r.document.getElementById('settings-bit-room');
  assert.ok(row, 'made once Settings is there');
  assert.equal(grid.children[0], row, 'first on Bit\'s page');
  assert.equal(row.hidden, true, 'an egg: its room is its birth, which Bit itself offers');
  r.tell(born());
  assert.equal(row.hidden, false);
  let opened = 0;
  r.ctx.BitCompanion = { ...r.ctx.BitCompanion, room: () => { opened += 1; } };
  row.querySelector('button').click();
  assert.equal(opened, 1, 'the button opens the room');
  r.tell(born());
  assert.equal(grid.querySelectorAll('#settings-bit-room').length, 1, 'never a second row');
});
