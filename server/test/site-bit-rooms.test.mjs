// The shop under the site's Bit square (docs/bit-square/shop.js): what goes on the Bit and what comes off, what it
// adds up to, and the Bit dressed there out in the square. How it is drawn is looked at on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, read, square } from './bit-square-fake.mjs';

const SHELVES = ['beret', 'guitar', 'topHat', 'balloon', 'slippers', 'bowtie', 'crown', 'mug', 'snowflakes'];

function shop() {
  const S = square();
  const { document } = S.page;
  const box = {};
  const node = (tag, id) => {
    const el = document.createElement(tag);
    if (id) el.id = id;
    document.body.append(el);
    return el;
  };
  for (const id of ['shop', 'sq-fit', 'sq-fit-name', 'sq-fit-does', 'sq-fit-acts', 'sq-bill-n', 'sq-bill-why', 'sq-bill-acts']) box[id] = node('div', id);
  const goods = Object.fromEntries(SHELVES.map((id) => {
    const b = node('button');
    b.dataset.item = id;
    b.closest = () => b;
    return [id, b];
  })); // prettier-ignore
  box.shop.querySelectorAll = () => Object.values(goods);
  box.shop.querySelector = (q) => goods[/data-item="(\w+)"/.exec(q)[1]] || null;
  const played = [];
  Object.assign(S.page, {
    CSS: { escape: (s) => s },
    Element: Object,
    Xenon: { ...S.page.Xenon, bitPlayer: { mount: () => ({ refresh() {}, play: (id) => played.push(id), poke() {} }) } },
  });
  const button = (text, className, press) => Object.assign(document.createElement('button'), { className, textContent: text, press });
  const MODEL = 'ec38915b111329bd';
  S.page.load({ card: { button }, goods: { fill() {}, isOut: (it) => it.id !== 'cape', MODEL }, lab: { seed: () => MODEL }, under: { portray() {} } }, 'shop.js');
  return {
    S,
    played,
    tap: (id) => box.shop._handlers.click.forEach((press) => press({ target: goods[id] })),
    on: () => Object.keys(goods).filter((id) => goods[id].getAttribute('aria-pressed') === 'true'),
    total: () => box['sq-bill-n'].textContent,
    why: () => box['sq-bill-why'].textContent,
    press: (key) => [...box['sq-fit-acts'].children, ...box['sq-bill-acts'].children].find((b) => b.textContent === S.words.say(key)).press(),
  };
}

test('one thing a place: a second hat takes the first one off, a second tap takes it off for good', () => {
  const s = shop();
  assert.deepEqual(s.on(), ['beret', 'guitar'], 'it is dressed when one walks in');
  assert.equal(s.total(), '300');
  s.tap('topHat');
  assert.deepEqual(s.on(), ['guitar', 'topHat']);
  assert.equal(s.total(), '400');
  assert.equal(s.played.at(-1), 'actTopHat', 'and it does what it does');
  s.tap('topHat');
  s.tap('guitar');
  assert.deepEqual(s.on(), []);
  assert.equal(s.total(), '0');
  assert.equal(s.why(), s.S.words.say('billEmpty'));
});

test('the counter: a month of a supporter covers it, or it does not; the free and the supporters\' ones cost no Sparks', () => {
  const s = shop();
  const enough = s.S.words.say('billEnough', { n: '300' });
  assert.equal(s.why(), enough);
  s.tap('balloon');
  assert.equal(s.why(), s.S.words.say('billMore', { n: '300', m: '2' }));
  for (const id of ['balloon', 'guitar', 'beret']) s.tap(id);
  s.tap('mug');
  assert.equal(s.total(), '0');
  assert.equal(s.why(), s.S.words.say('billFree'));
  s.tap('crown');
  assert.equal(s.why(), s.S.words.say('billSupporter'));
});

test('one\'s own Bit comes in with its things on, and they cost nothing', () => {
  const s = shop();
  const { bit } = s.S.crowd.claim(100);
  s.S.shop.enter({ genes: bit.genes, called: bit.name, mine: true }, ['bow', 'guitar']);
  assert.equal(s.total(), '0');
  s.tap('slippers');
  assert.equal(s.total(), '50');
  s.press('stranger');
  assert.deepEqual(s.on(), ['slippers'], 'another Bit tries the same things on, without what was one\'s own');
  s.press('backToMine');
  assert.deepEqual(s.on(), ['guitar', 'slippers'], 'and one\'s own comes back with its things');
  assert.equal(s.total(), '50');
});

test('a look by lot is made of things on the shelves, one a place', () => {
  const s = shop();
  for (let i = 0; i < 40; i++) {
    s.press('byLot');
    const slots = s.on().map((id) => s.S.page.Xenon.bitWardrobe.item(id).slot);
    assert.ok(slots.length && new Set(slots).size === slots.length, s.on().join());
  }
});

test('sent out, it is in the square dressed like that and does its act; the next one takes its place, and nobody counts it', () => {
  const s = shop();
  const { crowd, director, life } = s.S;
  const before = crowd.bits.length;
  const sent = [];
  s.S.shop.on.out = (who, star) => sent.push([who, star]);
  s.tap('topHat');
  s.press('sendOut');
  const [who, star] = sent[0];
  assert.equal(star, 'topHat');
  assert.deepEqual([...who.worn].sort(), ['guitar', 'topHat']);
  const a = crowd.guest(who.genes, who.worn);
  director.tryOn(a, star, who.worn);
  assert.deepEqual([...a.worn].sort(), ['guitar', 'topHat']);
  let took = 0;
  while (!life.doing(a) && took < 30) {
    life.step(0.1);
    took += 0.1;
  }
  assert.equal(life.doing(a)?.say, 'act:topHat');
  crowd.guest(who.genes, ['beret']);
  assert.equal(crowd.bits.length, before + 1, 'one guest at a time');
  assert.equal(crowd.bits.filter((b) => b.guest).length, 1);
  assert.ok(crowd.bits.find((b) => b.guest).house, 'it is no person\'s Bit');
});

test('the shop says who comes out more often in the square, and it is what the square does', () => {
  const S = square();
  const priced = S.page.Xenon.bitWardrobe.ITEMS.filter((it) => it.source === 'shop' && S.crowd.isPaid(it.id)).map((it) => it.price);
  const from = Math.min(...priced);
  assert.ok(S.page.Xenon.bitWardrobe.ITEMS.every((it) => it.source !== 'shop' || it.price < from || S.crowd.isPaid(it.id)));
  const dict = JSON.parse(read('tools', 'i18n', 'bit.json'));
  for (const l of LANGS) assert.ok(dict[l]['rm.shop.turns'].includes(String(from)), `${l}: from ${from} Sparks`);
});
