// The packs of the Store's Sparks tab (js/store-supporters/sparks-packs.js), drawn on a small page
// with the app's own packs. What these tests hold:
//  - a pack is one link that ends on its verb and its price, and names the pack for the wait that follows;
//  - the gift is said apart from the amount, only where there is one;
//  - one pack is marked, the one that gives the most Sparks per dollar;
//  - what it makes goes from Bit's most careful level to its quickest, never one count alone;
//  - the heaps grow with the packs and stay inside their stage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const core = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../js/store-supporters/' + p, import.meta.url), 'utf8');
const SPARK_CELLS = 15;      // a spark's side, in its own cells (packages/core/src/bit-spark.js)
const CARD_LEAST = 200;      // the narrowest card: three in a row in a Store column just over 680px (SparksStore.css)
const STAGE_HEIGHT = 118;    // .sparks-pack-scene

const WORDS = { xai_pack_credits: '{n} Sparks', xai_pack_bonus: '{n} of them free', sparks_shop_best: 'Best value' };

function load(words = WORDS, lang = 'en') {
  const { document } = makeDom();
  const makeEl = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const ctx = {
    document, makeEl, lang, console, Intl, URL, setInterval, clearInterval, setTimeout, clearTimeout, queueMicrotask,
    t: (k) => words[k] ?? k,
    hubSettings: { aiProvider: 'xenon' }, normalizeSettings: (s) => s, saveHubSettings() {},
    Xenon: { constants: core('../../packages/core/src/constants.js'), format: core('../../packages/core/src/format.js') },
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {}, fetch: async () => { throw new Error('offline'); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['supporter-pass.js', 'xenon-credits.js', 'sparks-packs.js']) vm.runInContext(read(file), ctx);
  // The engine draws the spark; here it is enough to have one to place.
  ctx.XenonCredits = { ...ctx.XenonCredits, spark: (o) => Object.assign(document.createElement('svg'), { still: o?.still }) };
  return { packs: ctx.SparksPacks, C: ctx.XenonCredits };
}
const placeOf = (spark) => ['--x', '--up', '--cell'].map((name) => Number.parseFloat(spark.style.getPropertyValue(name)));

test('each pack is one link that ends on its verb and its price', () => {
  const { packs, C } = load();
  const cards = packs.list().children;
  assert.equal(cards.length, C.PACKS.length);
  cards.forEach((a, i) => {
    assert.equal(a.tag, 'a');
    assert.deepEqual([a.href, a.target, a.rel], [C.TOPUP_URL, '_blank', 'noopener noreferrer']);
    assert.equal(a.getAttribute('data-xc-pack'), String(C.PACKS[i].credits), 'the wait for its Sparks starts from this');
    const buy = a.children.at(-1);
    assert.equal(buy.tag, 'span', 'inside the link: no button in a button');
    assert.ok(buy.classList.contains('spass-key'));
    assert.equal(buy.textContent, `sparks_pack_buy${C.PACKS[i].usd}\u00a0USD`);
  });
});

test('the amount is a number, its word on the side the language puts it, and the gift apart', () => {
  const amounts = (words) => load(words).packs.list().querySelectorAll('.sparks-pack-amount').map((n) => n.children.map((c) => c.textContent));
  assert.deepEqual(amounts(WORDS), [['500', 'Sparks'], ['1,050', 'Sparks', '50 of them free'], ['2,200', 'Sparks', '200 of them free']]);
  assert.deepEqual(amounts({ ...WORDS, xai_pack_credits: 'スパーク {n}' })[0], ['スパーク', '500']);
});

test('one pack is marked, the one with the most Sparks per dollar, and its floor says so', () => {
  const cards = load().packs.list().children;
  assert.deepEqual(cards.map((a) => a.classList.contains('is-best')), [false, false, true], '2200 for 20 USD beats 1050 for 10 and 500 for 5');
  assert.deepEqual(cards.map((a) => a.querySelector('.sparks-pack-floor').textContent), ['', '', 'Best value']);
});

test('what a pack makes is one line, from the fewest widgets to the most of Bit\'s levels', () => {
  const { packs, C } = load({ ...WORDS, sparks_pack_range: '{from} to {to} widgets' });
  const lines = packs.list().querySelectorAll('.sparks-pack-makes').map((n) => n.textContent);
  assert.deepEqual(lines, Array.from(C.PACKS, (p) => `${C.format(C.widgetsFor(p.credits, 'opus'))} to ${C.format(C.widgetsFor(p.credits, 'haiku'))} widgets`));
  for (const p of C.PACKS) for (const m of Object.keys(C.WIDGET_COST)) {
    assert.ok(C.widgetsFor(p.credits, m) >= C.widgetsFor(p.credits, 'opus') && C.widgetsFor(p.credits, m) <= C.widgetsFor(p.credits, 'haiku'), `${m} is inside the range said`);
  }
});

test('the heaps grow with the packs, stay still, and fit the narrowest card', () => {
  const scenes = load().packs.list().querySelectorAll('.sparks-pack-scene');
  assert.deepEqual(scenes.map((s) => s.children.length), [1, 3, 6]);
  for (const scene of scenes) {
    assert.equal(scene.getAttribute('aria-hidden'), 'true');
    for (const spark of scene.children) {
      const [x, up, cell] = placeOf(spark);
      assert.equal(spark.still, true);
      assert.ok(Math.abs(x) + (cell * SPARK_CELLS) / 2 <= CARD_LEAST / 2, `off the side: ${x} ${cell}`);
      assert.ok(up + cell * SPARK_CELLS <= STAGE_HEIGHT, `off the top: ${up} ${cell}`);
    }
  }
});

test('the hoard of the Store\'s band is a picture alone: no pack, no price, nothing to press', () => {
  const pile = load().packs.pile();
  assert.equal(pile.className, 'is-sparks');
  assert.equal(pile.querySelectorAll('.sparks-pack-scene svg').length, 16);
  assert.equal(pile.querySelectorAll('a').length, 0);
  assert.equal(pile.textContent, '');
});
