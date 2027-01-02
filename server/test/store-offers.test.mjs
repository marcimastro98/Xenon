// The ways to the supporter pass and to Sparks in the Store (js/community-gallery/offers.js), and the
// pack put on this PC from the window of the pass (CommunityGallery.addEntry). What these tests hold:
//  - the free week leads only where it can still be had, with what the week brings and not what joining does;
//  - a PC that keeps a code is offered nothing to buy;
//  - a pack asked for from the window opens its review, once, and never what cannot run here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const core = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function load({ saved = false, week = false, looking } = {}) {
  const { document } = makeDom();
  const went = [];
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const words = { support_sheet_either: '{year} a year or {month} a month', sparks_shop_from: 'from {price}' };
  const ctx = {
    document, Intl, lang: 'en',
    t: (k) => words[k] ?? k,
    Xenon: { constants: core('../../packages/core/src/constants.js'), format: core('../../packages/core/src/format.js') },
    CommunityGalleryWords: { t: (k) => words[k] ?? k, el },
    PassShow: { card: () => el('div', 'picture') },
    TrialPass: { openTry: (...a) => went.push(['week', ...a]) },
    SparksStore: { MONTHLY: 300 },
    SparksPacks: { pile: () => el('div', 'is-sparks') },
    XenonCredits: { PACKS: [{ usd: 10 }, { usd: 5 }, { usd: 20 }], spark: () => el('svg') },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/store-supporters/supporter-pass.js'), ctx);
  vm.runInContext(read('js/community-gallery/offers.js'), ctx);
  const offers = ctx.CommunityGalleryOffers({
    goView: (id) => went.push(['view', id]), supportHref: (s) => `https://hub.example/go/support?s=${s}`,
    isSaved: () => saved, weekIsOpen: () => week, lookingAt: () => looking,
  });
  return { offers, went, ctx };
}
const factsOf = (root) => root.querySelectorAll('.spass-facts li').map((li) => li.textContent);
const PRICE = '50\u00a0USD a year or 5\u00a0USD a month';

test('the free week leads the band only where it can still be had, and says what the week brings', () => {
  const { offers, went } = load({ week: true });
  const band = offers.supporterBand();
  const [first, second, ...more] = band.querySelector('.cst-band-keys').children;
  assert.ok(first.classList.contains('is-week') && first.classList.contains('spass-ticket'));
  assert.equal(first.querySelector('small').textContent, 'trial_try_terms', 'no card, and how it ends');
  assert.deepEqual([second.tag, second.className, second.querySelector('small').textContent], ['a', 'cst-plain spass-key', PRICE], 'joining is the quiet one, with its price');
  assert.equal(more.length, 0);
  assert.deepEqual(factsOf(band), ['pass_week_packs', 'pass_week_sparks', 'pass_week_ends'], 'never the Sparks the week does not have');
  first.click();
  assert.deepEqual(went.map((w) => w.slice(0, 2)), [['week', 'store']]);
});

test('with the week already had, the band has one ticket: joining, its price, what it brings', () => {
  const band = load().offers.supporterBand();
  const keys = band.querySelector('.cst-band-keys').children;
  assert.equal(keys.length, 1);
  assert.ok(keys[0].classList.contains('spass-ticket') && keys[0].classList.contains('is-offer'));
  assert.equal(keys[0].querySelector('small').textContent, PRICE);
  assert.equal(keys[0].href, 'https://hub.example/go/support?s=store-section');
  assert.equal(keys[0].dataset.supportSource, 'store-section', 'the window opens first, with its own label');
  assert.equal(keys[0].rel, 'noopener noreferrer');
  assert.deepEqual(factsOf(band), ['pass_get_packs', 'pass_get_sparks', 'pass_get_keep']);
});

test('a PC that keeps a code is offered nothing to buy, whatever the week says', () => {
  for (const week of [true, false]) {
    const band = load({ saved: true, week }).offers.supporterBand();
    assert.equal(band.querySelectorAll('a, button').length, 0);
    assert.equal(band.textContent, 'gallery_supporters_lead_saved');
  }
});

test('on an entry\'s page both keys carry the entry, so the window opens on it', () => {
  const { offers, went } = load({ looking: 'nitrato' });
  assert.equal(offers.becomeSupporterButton('cst-key is-wide').dataset.supportEntry, 'nitrato');
  offers.tryTrialButton('cst-key').click();
  assert.equal(went[0][2].entry, 'nitrato');
  assert.equal(load().offers.becomeSupporterButton('cst-key').dataset.supportEntry, undefined, 'outside a page, no entry');
});

test('the Sparks band: the least price of the packs in its quiet key, which opens them', () => {
  const { offers, went, ctx } = load();
  const band = offers.sparksBand();
  const key = band.querySelector('.cst-band-keys').children[0];
  assert.equal(key.className, 'cst-plain spass-key');
  assert.equal(key.querySelector('small').textContent, 'from 5\u00a0USD');
  key.click();
  assert.deepEqual(went, [['view', '__sparks']]);
  ctx.XenonCredits = null;
  assert.equal(offers.sparksBand(), null, 'a page without Sparks shows no band');
});

test('the Store loads its offers before itself', () => {
  const html = read('index.html');
  const at = html.indexOf('js/community-gallery/offers.js');
  assert.ok(at > 0 && at < html.indexOf('js/community-gallery/community-gallery.js'));
});

// The function itself, out of the Store's script, with what it asks of the Store around it.
function adder({ entries = [{ id: 'a', name: 'A' }], state = 'none', blocked = '' } = {}) {
  const gallery = read('js/community-gallery/community-gallery.js');
  const from = gallery.indexOf('async function addEntry(');
  const calls = [];
  const ctx = {
    window: { XenonToast: { show: (o) => calls.push(['toast', o.type, o.message]) } },
    t: (k) => k, catalogEntries: async () => entries, blockedText: () => blocked,
    refreshInstallIndex: async () => { calls.push(['index']); },
    entryInstallState: () => state, startImport: async (e, update, start) => { calls.push(['import', e.id, update, start]); },
  };
  vm.runInNewContext(`${gallery.slice(from, gallery.indexOf('\n  }\n', from) + 4)}\nthis.addEntry = addEntry;`, ctx);
  return { add: ctx.addEntry, calls };
}

test('a pack asked for from the window of the pass goes to its review, by what is really on this PC', async () => {
  const fresh = adder();
  assert.equal(await fresh.add('a'), 'none');
  assert.deepEqual(fresh.calls, [['index'], ['import', 'a', false, 'review']], 'what is installed is read first');
  const old = adder({ state: 'update' });
  assert.equal(await old.add('a'), 'update');
  assert.deepEqual(old.calls.at(-1), ['import', 'a', true, 'review']);
  const here = adder({ state: 'current' });
  assert.equal(await here.add('a'), 'current');
  assert.deepEqual(here.calls, [['index']], 'already here: nothing is installed twice');
});

test('a pack that cannot be had here says so and installs nothing', async () => {
  const gone = adder({ entries: [] });
  assert.equal(await gone.add('a'), 'none');
  assert.deepEqual(gone.calls, [['toast', 'error', '']], 'no catalog, or not in it any more');
  const newer = adder({ blocked: 'Requires Xenon v9', state: 'current' });
  assert.equal(await newer.add('a'), 'none');
  assert.deepEqual(newer.calls, [['toast', 'error', 'Requires Xenon v9']]);
});

test('the review starts by itself only once a kept code opens the pack', () => {
  const share = read('js/presets/preset-share.js');
  assert.match(share, /if \(source\.start === 'review' && emptyOk\(\)\) importBtn\.click\(\);/);
  const buys = read('js/store-catalog/buy-sheet.js');
  assert.doesNotMatch(buys, /'review'/, 'nothing is bought on the way');
});
