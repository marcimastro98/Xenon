// A long key title shrinks to stay whole on its key instead of ending in "…": key-cap.js (base
// face) and key-face.js (lit face) give each title its width as a half-em step (data-fit, from
// Xenon.format.emStep in packages/core/src/format.js), the key's CSS turns the step into
// --label-em and divides the room by it. A step, not a style: a split part of the Deck may not set
// a style from a value worked out (tools/restructure/browser-inner-decides.mjs). The
// Gaming Deck's titles in eleven languages are the case that made it: "Verrouiller le PC",
// "スクリーンショット", "Производительность" were cut on a new install's first page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import format from '../../packages/core/src/format.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const STEPS = ['5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5'];

test('a title carries its width as a step, wider for CJK and Cyrillic', () => {
  const at = (text) => format.emStep(text, 5, 10.5);
  assert.equal(at('Mute mic'), '', 'a short title is at full size, it needs no step');
  assert.equal(at('スクリーンショット'), '9');
  assert.equal(at('Ускорение'), '6.5', 'rounded up, so it errs smaller');
  assert.equal(at('Verrouiller le PC'), '10.5');
  assert.equal(at('A much longer title than any key can hold at all'), '10.5', 'the smallest step is the last');
  assert.equal(at(''), '');
  assert.equal(at(undefined), '', 'a key with no title');
  for (const text of ['Mute mic', 'Ускорение', 'Verrouiller le PC', 'スクリーンショット', 'x'.repeat(30)]) {
    const step = at(text);
    assert.ok(step === '' || STEPS.includes(step), `${text}: ${step}`);
  }
});

test('the lit face swaps its step with its title', () => {
  const window = { Xenon: { format } };
  vm.runInNewContext(read('../js/deck/key-face.js'), { window, document: {} });
  const label = { textContent: 'Mute', dataset: { fit: '' } };
  const node = { _deckStateStyle: { label: 'スクリーンショット' }, _ssBase: { labelEl: label, labelText: 'Mute' } };
  window.DeckKeyFace.applyStateStyle(node, true);
  assert.deepEqual([label.textContent, label.dataset.fit], ['スクリーンショット', '9']);
  window.DeckKeyFace.applyStateStyle(node, false);
  assert.deepEqual([label.textContent, label.dataset.fit], ['Mute', '']);
});

test('every step has its width in the CSS, and no style is set from a worked-out value', () => {
  const css = read('../components/DeckPanel/DeckPanelKeys.css');
  for (const step of STEPS) assert.ok(css.includes(`.deck-label[data-fit="${step}"] { --label-em: ${step}; }`), step);
  for (const file of ['../js/deck/key-face.js', '../js/deck/key-cap.js']) {
    assert.doesNotMatch(read(file), /setProperty\('--label-em'/);
    assert.match(read(file), /\.dataset\.fit = window\.Xenon\.format\.emStep\([^,]+, 5, 10\.5\);/, `${file}: the same room and smallest step as the CSS`);
  }
});

test('every page that draws the Deck loads the step before it', () => {
  for (const page of ['../deck-popup.html', '../index.html']) {
    const html = read(page);
    const at = html.indexOf('shared/src/format.js');
    assert.ok(at > -1 && at < html.indexOf('js/deck/key-face.js'), page);
  }
  assert.match(read('../js/layers/layer-tiles.js'), /deck: \{[\s\S]*?js: \['shared\/src\/format\.js',/);
});

test('the key shrinks a long title to two thirds at most, at every label size', () => {
  const css = read('../components/DeckPanel/DeckPanelKeys.css');
  assert.match(css, /\.deck-key \.deck-label \{[^}]*font-size: max\(var\(--label-min, 8\.5px\), clamp\(\.68em, calc\(6\.2em \/ var\(--label-em, 1\)\), 1em\)\);/);
  assert.match(css, /\[data-labelsize="sm"\] \.deck-label \{ font-size: clamp\(\.6em, calc\(6\.2em \/ var\(--label-em, 1\)\), \.82em\); \}/);
  assert.match(css, /\[data-labelsize="lg"\] \.deck-label \{ font-size: clamp\(\.84em, calc\(6\.2em \/ var\(--label-em, 1\)\), 1\.24em\); \}/);
});
