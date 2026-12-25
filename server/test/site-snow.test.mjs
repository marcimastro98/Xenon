// The holidays' snow on the site (docs/snow.js): /theme.js loads it on every page until the end of
// 6 January 2027 in the visitor's time and never after, and it can always be stopped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../../docs/${name}`, import.meta.url), 'utf8');

/** The scripts /theme.js adds to the page on the day `now`, at `path` with `search`. */
function added(now, { path = '/', search = '' } = {}) {
  const srcs = [];
  const el = () => ({
    style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, addEventListener() {}, appendChild() {}, contains: () => false,
  });
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } }
  const document = {
    readyState: 'complete', body: el(), documentElement: { lang: 'en', setAttribute() {}, removeAttribute() {} },
    head: { appendChild: (n) => { if (n.src) srcs.push(n.src); } },
    createElement: el, getElementById: () => null, querySelector: () => null, addEventListener() {}, dispatchEvent() {},
  };
  vm.runInNewContext(read('theme.js'), {
    document, location: { pathname: path, search }, Date: Clock, CustomEvent: class {}, localStorage: { getItem: () => null },
  });
  return srcs;
}

test('it snows until the end of 6 January, then never again', () => {
  assert.deepEqual(added(new Date(2026, 11, 25)), ['/snow.js']);
  assert.deepEqual(added(new Date(2027, 0, 6, 23, 59)), ['/snow.js']);
  assert.deepEqual(added(new Date(2027, 0, 7)), []);
  assert.deepEqual(added(new Date(2027, 11, 25)), []);
});

test('?snow=1 shows it on any day; the demo, which is the app itself, never has it', () => {
  assert.deepEqual(added(new Date(2027, 5, 1), { search: '?snow=1' }), ['/snow.js']);
  assert.deepEqual(added(new Date(2026, 11, 25), { path: '/demo/' }), []);
});

test('it respects reduced motion and can be stopped in each of the site languages', () => {
  const js = read('snow.js');
  assert.match(js, /prefers-reduced-motion: reduce/);
  const labels = /const LABEL = (\{[\s\S]*?\});/.exec(js)[1];
  const table = vm.runInNewContext(`(${labels})`);
  assert.deepEqual(Object.keys(table).sort(), ['en', 'es', 'fr', 'it', 'ja', 'ko', 'zh']);
  for (const [lang, pair] of Object.entries(table)) assert.equal(new Set(pair).size, 2, lang);
});
