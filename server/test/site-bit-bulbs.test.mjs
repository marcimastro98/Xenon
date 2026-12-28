// The string of lights over the shop of Bitville (docs/bit-square/bulbs.js): the show it plays, without a screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (file) => readFileSync(new URL(`../../docs/${file}`, import.meta.url), 'utf8');

/** The file with an empty page: the canvas has no width, so nothing is drawn. */
function bulbs() {
  const element = () => ({ clientWidth: 0, style: {}, getContext: () => ({}), addEventListener() {}, setAttribute() {} });
  const window = { BitSquare: { pixels: {}, life: { CALM: false }, under: {} } };
  class IntersectionObserver { observe() {} }
  const document = { getElementById: element, createElement: element, addEventListener() {} };
  vm.runInNewContext(read('bit-square/bulbs.js'), { window, document, IntersectionObserver, innerWidth: 1440, addEventListener() {} });
  return window.BitSquare.bulbs;
}
const { WORDS, FONT, length, moment, spelling } = bulbs();
const STRINGS = [10, 12, 27, 45, 90]; // the bulbs of a small phone, up to a very wide screen

test('every word can be written, each letter under a bulb of its own, on any screen', () => {
  for (const word of WORDS) {
    for (const sign of word) assert.equal(FONT[sign]?.length, 5, `the letter ${sign}`);
    for (const count of STRINGS) {
      const at = [...spelling(word, count)];
      assert.equal(new Set(at).size, word.length);
      assert.ok(at[0] >= 0 && at.at(-1) < count, `${word} on ${count} bulbs`);
    }
  }
});

test('the show darkens, writes the word a letter at a time and gives the light back', () => {
  for (const word of WORDS) {
    const seen = new Set();
    for (let t = 0; t < length(word); t += 0.05) seen.add(moment(t, word, 27).letters);
    assert.deepEqual([...seen].sort((a, b) => a - b), Array.from({ length: word.length + 1 }, (_, i) => i));
    const end = moment(length(word) - 0.01, word, 27);
    assert.ok(end.dusk === 0 && end.bulbs.every((lit) => lit === 1), 'all lit at the end');
  }
});

// WCAG 2.3.1: nothing flashes more than three times in any one second.
test('no bulb goes off and on more than three times a second', () => {
  const STEP = 0.05;
  for (const word of WORDS) {
    const frames = [];
    for (let t = 0; t < length(word) * 2; t += STEP) frames.push(moment(t % length(word), word, 27).bulbs);
    for (let i = 0; i < 27; i++) {
      const lights = frames.map((f, k) => (k && f[i] === 1 && frames[k - 1][i] !== 1 ? 1 : 0));
      for (let k = 0; k + 20 <= lights.length; k++) {
        const flashes = lights.slice(k, k + 20).reduce((a, b) => a + b, 0);
        assert.ok(flashes <= 3, `${word}: bulb ${i} lights ${flashes} times in the second from ${(k * STEP).toFixed(2)}`);
      }
    }
  }
});

test('the lights have a cord that turns them off, with a name in every language', () => {
  assert.match(read('bit.html'), /<button id="sq-cord" type="button" aria-pressed="true" data-i18n-aria="rm\.lights"/);
  const words = JSON.parse(readFileSync(new URL('../../tools/i18n/bit.json', import.meta.url), 'utf8'));
  for (const [lang, w] of Object.entries(words)) assert.ok(w['rm.lights'], lang);
});
