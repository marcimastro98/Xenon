// A list longer than the tile used to squeeze its rows instead of scrolling: every headline
// on two lines lost the second one halfway through, leaving the tops of its letters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../components/NewsWidget/NewsWidget.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const rule = (selector) => css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)));

test('a headline row keeps its height and the list scrolls', () => {
  assert.match(rule('.nw-item'), /flex: 0 0 auto;/);
  assert.match(rule('.nw-list'), /overflow: hidden auto;/);
});

// The x that removes a followed feed was 18px: on the Edge or a phone a finger missed it, or hit
// the chip. On a touch screen it is 32px, inside its own chip, so a tap on the name never removes.
test('the feed remove key is finger-sized on a touch screen, inside its chip', () => {
  const css = readFileSync(new URL('../components/NewsWidget/NewsWidget.css', import.meta.url), 'utf8');
  const coarse = css.slice(css.indexOf('@media (any-pointer: coarse) {'));
  assert.match(coarse, /\.nw-chip-rm \{ width: 32px; height: 32px; \}/);
  assert.doesNotMatch(coarse.split('}\n}')[0], /::after|inset: -/, 'no hit area spilling over the name');
});
