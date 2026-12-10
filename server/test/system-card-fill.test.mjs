// A System card left alone in its row takes the whole row (Discord beta: hiding a card left
// half a row empty beside Ping or Disk).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const { loneCards } = require('../js/system/system-card-fill.js');
const card = (order, wide = false) => ({ order, wide });

test('four cards fill two rows: none is alone', () => {
  assert.deepEqual(loneCards([card(0), card(1), card(2), card(3)]), []);
});

test('three cards: the last one takes its row', () => {
  assert.deepEqual(loneCards([card(0), card(1), card(3)]), [2]);
});

test('the order decides, not the place in the list', () => {
  assert.deepEqual(loneCards([card(3), card(0), card(1)]), [0]);
});

test('a card followed by a wide one is alone in its row', () => {
  assert.deepEqual(loneCards([card(0), card(1, true), card(2), card(3)]), [0]);
  assert.deepEqual(loneCards([card(0, true), card(1), card(2)]), []);
});

test('one card alone fills; none shown is fine', () => {
  assert.deepEqual(loneCards([card(2)]), [0]);
  assert.deepEqual(loneCards([]), []);
});

test('the span is a rule of the stylesheet, and the page loads the script', () => {
  const css = readFileSync(new URL('../components/DashboardLayout/DashboardLayoutEditor.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-system-card\]\[data-system-card-fill\]\s*\{\s*grid-column: 1 \/ -1;/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="js\/system\/system-card-fill\.js"><\/script>/);
});
