// The hero that leads the Store (js/community-gallery/hero.js) and its word on the price
// (heroOffer in js/community-gallery/price.js), run on the small DOM: the green key that gets
// the entry, the quiet way to its page, the price line above the key, and the picture that
// loads first and tells its box its shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';
import format from '../../packages/core/src/format.js';

const src = (file) => readFileSync(new URL(`../js/community-gallery/${file}`, import.meta.url), 'utf8');
const SCRIPTS = ['words.js', 'look.js', 'paper.js', 'price.js', 'hero.js'].map(src);
const css = readFileSync(new URL('../components/CommunityStore/CommunityStore.css', import.meta.url), 'utf8');

function rig({ installed = 'none', left = 4 } = {}) {
  const { document } = makeDom();
  const makeEl = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // window.t hands keys back, so every string is the script's own English fallback.
  const window = { t: (k) => k, Xenon: { format } };
  const ctx = vm.createContext({ window, document, makeEl, limitedStock: () => ({ total: 10, left, soldOut: left === 0 }) });
  SCRIPTS.forEach((code) => vm.runInContext(code, ctx));
  const unavailable = (entry) => !!entry.limited && left === 0;
  const price = window.CommunityGalleryPrice({
    entryInstallState: () => installed,
    dropUnavailable: unavailable,
    dropSoldOut: unavailable,
    sparksOnly: (entry) => !!entry && !entry.limited && entry.sparks > 0 && entry.supportersOnly !== true,
    icon: (name) => makeEl('i', `cgal-ic ic-${name}`),
    installsText: () => '',
  });
  const opened = [];
  const pics = [];
  const { heroBanner } = window.CommunityGalleryHero({
    buildMedia: () => {
      const media = makeEl('div', 'cgal-media');
      const pic = document.createElement('img');
      pic.loading = 'lazy';
      pics.push(pic);
      media.appendChild(pic);
      return media;
    },
    importButton: (_entry, cls, label) => makeEl('button', `${cls} does-import`, label),
    lockedKey: (_entry, cls) => makeEl('button', `${cls} does-locked`, 'locked key'),
    openDetail: (entry) => opened.push(entry.id),
    wireCardOpen: (node, entry) => { node.dataset.opens = entry.id; },
    heroOffer: price.heroOffer,
  });
  return { heroBanner, opened, pics, price, document };
}

const parts = (hero) => {
  const words = hero.children[0];
  const find = (cls) => words.children.find((n) => n.className.split(' ').includes(cls)) || null;
  const keys = find('cst-hero-keys');
  return { words, offer: find('cst-hero-offer'), meter: find('cst-meter'), keys: keys ? keys.children : [], media: hero.children[1] };
};

test('a free entry installs from the hero, says it is free, and keeps a quiet way to its page', () => {
  const { heroBanner, opened } = rig();
  const hero = heroBanner({ id: 'clock', kind: 'widget', name: 'Clock', description: 'A clock. It ticks.' });
  const { offer, keys } = parts(hero);
  assert.equal(offer.textContent, 'Free');
  assert.deepEqual(keys.map((k) => [k.className, k.textContent]), [['cst-key does-import', 'Install'], ['cst-plain', 'See it']]);
  keys[1].click();
  assert.deepEqual(opened, ['clock']);
  assert.equal(hero.dataset.opens, 'clock', 'a tap on the rest of the hero opens the page too');
});

test('a supporter pack leads with the same key as its page and says what the membership includes', () => {
  const { heroBanner } = rig();
  const { offer, keys } = parts(heroBanner({ id: 'pack', kind: 'pack', name: 'Pack', locked: true, supportersOnly: true, sparks: 300 }));
  assert.match(offer.textContent, /^Included for supporters/);
  assert.match(offer.textContent, /or 300 Sparks \(3\u00a0USD\)$/, 'the second way in, with its price');
  assert.deepEqual(keys.map((k) => k.className), ['cst-key does-locked', 'cst-plain']);
});

test('a Sparks-only drop: its key names the price, so no second price line', () => {
  const { heroBanner } = rig();
  const { offer, keys } = parts(heroBanner({ id: 'culprit', kind: 'widget', name: 'Culprit', locked: true, sparks: 300 }));
  assert.equal(offer, null);
  assert.equal(keys[0].className, 'cst-key does-locked');
});

test('once installed the hero names no price: the key says Installed or Update', () => {
  const { heroBanner } = rig({ installed: 'current' });
  assert.equal(parts(heroBanner({ id: 'pack', kind: 'pack', name: 'Pack', locked: true })).offer, null);
  assert.equal(parts(heroBanner({ id: 'clock', kind: 'widget', name: 'Clock' })).offer, null);
});

test('a numbered drop shows its copies while some are left, and its page is the one key', () => {
  const drop = { id: 'drop', kind: 'pack', name: 'Drop', limited: { total: 10 } };
  const open = rig();
  const { meter, keys } = parts(open.heroBanner(drop));
  assert.ok(meter, 'the meter of copies left');
  assert.deepEqual(keys.map((k) => [k.className, k.textContent]), [['cst-key', 'See it']]);
  keys[0].click();
  assert.deepEqual(open.opened, ['drop']);
  assert.equal(parts(rig({ left: 0 }).heroBanner(drop)).meter, null, 'nothing to count once it is gone');
});

test('the picture loads first and tells its box its own shape', () => {
  const { heroBanner, pics } = rig();
  const { media } = parts(heroBanner({ id: 'clock', kind: 'widget', name: 'Clock', shots: 1 }));
  const pic = pics[0];
  assert.equal(pic.loading, 'eager');
  assert.equal(pic.fetchPriority, 'high');
  assert.equal(media.style.getPropertyValue('--cst-ar'), '', 'nothing before it loads');
  Object.assign(pic, { naturalWidth: 1280, naturalHeight: 680 });
  pic.dispatchEvent({ type: 'load' });
  assert.equal(media.style.getPropertyValue('--cst-ar'), '1.882');
});

test('the hero picture fills its box from that shape, and the card price keeps its Spark small', () => {
  assert.match(css, /\.cst-hero \.cgal-media \{[^}]*container-type: size;/);
  assert.match(css, /width: min\(max\(100cqw, 100cqh \* var\(--cst-ar, 1\.78\)\), 100cqh \* var\(--cst-ar, 1\.78\) \/ 0\.55, 100cqw \/ 0\.85\);/);
  // XenonCredits.spark() is a bare svg.xspark: a rule on [data-xspark] never reached it.
  assert.match(css, /\.cst-card-price \.xspark \{ flex: none; width: 14px; height: 14px; \}/);
});

// A Sparks-only widget's card said "✦ 300": a number beside a spark, nothing for someone
// who has never heard of Sparks. The card names the unit now (28 Nov 2026).
test('a Sparks price on a card names its unit, not a bare number', () => {
  const { price, document } = rig();
  // The small DOM has no text nodes: a span holding the words stands in for one.
  document.createTextNode = (text) => Object.assign(document.createElement('span'), { textContent: text });
  const node = document.createElement('span');
  price.priceInto(node, { id: 'culprit', kind: 'widget', sparks: 300 });
  assert.equal(node.textContent, '300 Sparks');
});
