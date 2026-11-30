// A shown Bit's profile on the site (docs/bit-profile.js, words in bit-profile-words.js): how rare its
// look is gene by gene, its character, its stage, and the traits it picked up, only as the hub has
// them (null: its Xenon does not say yet). Text only. Every Bit here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const LANGS = ['en', 'es', 'fr', 'it', 'ja', 'ko', 'zh'];
const STAGES = [['baby', 'Baby'], ['young', 'Young'], ['adult', 'Adult'], ['veteran', 'Veteran'], ['legend', 'Legend']];

function page(lang = 'en') {
  const { document } = makeDom();
  document.documentElement.lang = lang;
  const host = document.createElement('section');
  host.id = 'bit-profile';
  host.hidden = true;
  document.body.append(host);
  const ctx = { console, document, Intl, Map, Set, Math, Object, Array, String, Number, JSON };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['create/bit-kit.js', 'bit-profile-words.js', 'bit-profile.js']) vm.runInContext(read('docs', f), ctx, { filename: f });
  return { ctx, host };
}

function aBit(ctx, traits) {
  const G = ctx.Xenon.bitGenome;
  const genes = G.decode(G.normalizeSeed('0123456789abcdef'));
  return { number: 7, name: 'Pip', stage: 'young', worn: [], founder: true, genes, traits };
}

test('its look in numbers, its character and its stage, on its own colours', () => {
  const { ctx, host } = page();
  const bit = aBit(ctx, ['gamer']);
  ctx.BitProfile.show(bit, { colors: { ink: '#123456', text: '#ffffff' }, title: 'Pip', stageNames: STAGES });
  assert.equal(host.hidden, false);
  assert.equal(host.querySelector('#bitf-h').textContent, 'Pip’s profile');
  // A look's "1 in N" repeats on many Bits: the big line says how many in a hundred look more common.
  const p = ctx.Xenon.bitGenome.rarerThan(bit.genes);
  assert.equal(host.querySelector('.bitf-big').textContent, p > 0 ? `Rarer than ${p}% of Bits` : 'A common look');
  const genes = host.querySelectorAll('.bitf-genes li');
  assert.ok(genes.length >= 3, 'gene by gene');
  for (const li of genes) {
    assert.ok(li.querySelector('svg'), 'a swatch drawn from its colours');
    const tier = ['c', 'u', 'r'].find((t) => li.classList.contains('is-' + t));
    assert.equal(li.querySelector('b').textContent, { c: 'Common', u: 'Uncommon', r: 'Rare' }[tier], 'its tier');
    const odds = li.querySelector('.bitf-odds');
    if (tier === 'c') assert.equal(odds, null, 'a common part has the same odds as every common one: no number');
    else assert.match(odds.textContent, /^1 in [\d,]+$/, 'past common, its true odds');
  }
  assert.equal(host.querySelectorAll('.bitf-dl dt').length, 3, 'temperament, favourite move, voice');
  const steps = host.querySelectorAll('.bitf-stages li');
  assert.equal(steps.length, 5);
  assert.equal(steps.filter((li) => li.classList.contains('is-done')).length, 2, 'baby and young');
  assert.equal(steps[1].getAttribute('aria-current'), 'step');
  assert.equal(host.style._props['--bit-ink'], '#123456');
});

test('the most common looks say so; a rare part shows its tier and odds', () => {
  const { ctx, host } = page();
  const common = { classic: false, shiny: false, palette: 'sky-pastel', pattern: 'plain', patternColor: 'none', tip: 'orb', eyes: 'navy', cheeks: 'peach', temperament: 'calm', quirk: 'hop', voice: 'low' };
  ctx.BitProfile.show({ ...aBit(ctx, []), genes: common }, { colors: null, title: 'Pip', stageNames: STAGES });
  assert.equal(ctx.Xenon.bitGenome.rarerThan(common), 0);
  assert.equal(host.querySelector('.bitf-big').textContent, 'A common look');
  assert.equal(host.querySelectorAll('.bitf-odds').length, 0);
  const rare = { ...common, pattern: 'face', patternColor: 'cream', tip: 'cup' };
  ctx.BitProfile.show({ ...aBit(ctx, []), genes: rare }, { colors: null, title: 'Pip', stageNames: STAGES });
  assert.match(host.querySelector('.bitf-big').textContent, /^Rarer than \d+% of Bits$/);
  assert.equal(host.querySelectorAll('.bitf-genes .is-r').length, 2, 'marking and antenna are rare');
  assert.equal(host.querySelectorAll('.bitf-odds').length, 2);
});

test('the traits it earned stand out, the others say how they are earned; none said means not known yet', () => {
  const { ctx, host } = page();
  ctx.BitProfile.show(aBit(ctx, ['gamer', 'nightOwl', 'made-up']), { colors: null, title: 'Pip', stageNames: STAGES });
  const rows = host.querySelectorAll('.bitf-tr li');
  assert.equal(rows.length, 6, 'the six the app knows, an unknown id left out');
  assert.deepEqual(rows.filter((li) => li.classList.contains('is-earned')).length, 2);
  ctx.BitProfile.show(aBit(ctx, null), { colors: null, title: 'Pip', stageNames: STAGES });
  assert.equal(host.querySelector('.bitf-tr'), null);
  assert.ok(host.querySelector('.bitf-traits .bitf-line').textContent.length > 0, 'its Xenon has not said yet');
  ctx.BitProfile.hide();
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
});

test('a name goes in as text, and every language has every word', () => {
  const { ctx, host } = page();
  ctx.BitProfile.show(aBit(ctx, []), { colors: null, title: '<img src=x onerror=alert(1)>', stageNames: STAGES });
  assert.equal(host.querySelector('#bitf-h').textContent, '<img src=x onerror=alert(1)>’s profile');
  assert.equal(host.querySelectorAll('img').length, 0);
  const words = page().ctx.BitProfileWords;
  assert.deepEqual(Object.keys(words).sort(), [...LANGS].sort());
  const keys = Object.keys(words.en).sort();
  for (const l of LANGS) assert.deepEqual(Object.keys(words[l]).sort(), keys, l);
  for (const l of LANGS) {
    const { ctx: c, host: h } = page(l);
    c.BitProfile.show(aBit(c, ['coder']), { colors: null, title: 'Pip', stageNames: STAGES });
    assert.ok(h.querySelectorAll('h3').every((n) => n.textContent.trim().length > 0), l);
  }
});
