// tools/user-tour: what a run is asked for, the stops it makes, and how what it measured reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readTourArgs } from '../../tools/user-tour/tour.mjs';
import { lines } from '../../tools/user-tour/measure.mjs';
import { BIT_STOPS, MIN_TARGET, SIZES, STORE_STOPS, pick, placeStops } from '../../tools/user-tour/stops.mjs';

const { PAGES } = createRequire(import.meta.url)('../js/menu/xenon-pages.js');

test('a tour needs a folder and a port, and takes only known sizes, areas and a dashboard mode', () => {
  const asked = readTourArgs(['/tmp/copy', '3063']);
  assert.deepEqual(asked.sizes, ['edge', 'monitor', 'phone']);
  assert.deepEqual(asked.areas, []);
  assert.equal(asked.lang, 'en');
  assert.equal(asked.mode, 'dashboard');
  assert.equal(asked.screens, 'edge', 'the Edge beside a monitor unless asked');
  assert.equal(readTourArgs(['/tmp/copy', '3063', '--screens', 'one', '--sizes', 'mac']).screens, 'one');
  assert.throws(() => readTourArgs(['/tmp/copy', '3063', '--screens', 'three']), /--screens is one of/);
  assert.deepEqual(readTourArgs(['/tmp/copy', '3063', '--sizes', 'laptop', '--areas', 'store,bit', '--lang', 'it']).areas, ['store', 'bit']);
  assert.throws(() => readTourArgs(['/tmp/copy']), /usage/);
  assert.throws(() => readTourArgs(['/tmp/copy', '3063', '--sizes', 'tv']), /not one of/);
  assert.throws(() => readTourArgs(['/tmp/copy', '3063', '--areas', 'shop']), /not one of/);
  assert.throws(() => readTourArgs(['/tmp/copy', '3063', '--mode', 'widgets']), /needs a dashboard/);
  assert.throws(() => readTourArgs(['/tmp/copy', '3063', '--lang', 'italian']), /language code/);
});

test('every page of the rail is a stop, and every stop has its own name, an area and a way back', () => {
  const stops = [...placeStops(PAGES), ...STORE_STOPS, ...BIT_STOPS];
  assert.equal(placeStops(PAGES).length, PAGES.length);
  assert.ok(PAGES.includes('general') && PAGES.includes('about'));
  assert.equal(new Set(stops.map((s) => s.id)).size, stops.length);
  for (const s of stops) {
    assert.ok(['xenon', 'store', 'bit'].includes(s.area), s.id);
    assert.equal(typeof s.open, 'function', s.id);
    assert.ok(typeof s.close === 'function' || s.close === 'escape', s.id);
  }
  assert.deepEqual(pick(stops, ['store']).map((s) => s.id), STORE_STOPS.map((s) => s.id));
  assert.equal(pick(stops, []).length, stops.length);
});

test('what runs in the page names only the page\'s own globals', () => {
  // Playwright sends a function's source: a name from the tool's module would be undefined there.
  const own = ['SIZES', 'MIN_TARGET', 'pick', 'placeStops', 'readPages', 'STORE_STOPS', 'BIT_STOPS'];
  for (const s of [...placeStops(['general']), ...STORE_STOPS, ...BIT_STOPS]) {
    for (const fn of [s.open, s.close]) {
      if (typeof fn !== 'function') continue;
      for (const name of own) assert.doesNotMatch(String(fn), new RegExp(`\\b${name}\\b`), `${s.id} uses ${name}`);
    }
  }
});

test('the sizes are the Edge, a desk monitor, a laptop and a phone, and a finger needs a bigger target', () => {
  assert.deepEqual(SIZES.edge, { width: 2560, height: 720 });
  assert.equal(SIZES.phone.isMobile, true);
  assert.ok(MIN_TARGET.touch > MIN_TARGET.pointer);
});

test('what was measured reads as one line per thing to look at, and nothing on a clean screen', () => {
  assert.deepEqual(lines({ wide: false, past: [], cut: [], small: [] }), []);
  assert.deepEqual(lines({ wide: true, past: ['span "Backgrounds"'], cut: ['div.name "Long"'], small: ['button "x" 14x14'] }), [
    'the page is wider than the window',
    'past the edge: span "Backgrounds"',
    'cut with ...: div.name "Long"',
    'small target: button "x" 14x14',
  ]);
});
