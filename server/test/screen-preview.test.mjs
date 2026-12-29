// "Preview on other screens" (js/dashboard-layout/screen-preview.js): who sees it in Settings, and the old
// ?edge address. A share link (#preset=CODE) once held the letters "edge" inside its code by chance, and
// opening it switched the preview on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const HOME = 'http://127.0.0.1:3030/';

function open(href = HOME, { framed = false, ...globals } = {}) {
  const seen = { shown: false, went: '' };
  const { search, hash } = new URL(href);
  const ctx = {
    URLSearchParams, ...globals,
    location: { search, hash, replace: (to) => { seen.went = to; } },
    document: { getElementById: (id) => id },
    setSettingsCardAvailable: (card, ok) => { seen.shown = ok && card === 'settings-screen-preview-row'; },
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.top = framed ? {} : ctx;
  vm.runInNewContext(src('js/dashboard-layout/screen-preview.js'), ctx);
  return seen;
}

test('a browser tab on this PC has it in Settings', () => {
  assert.deepEqual(open(), { shown: true, went: '' });
});

test('not in the app, inside another page, on a paired device or in the demo', () => {
  for (const where of [{ __XENON_NATIVE__: true }, { isTauri: true }, { framed: true }, { __xenonRemote: true }, { __XENON_DEMO__: {} }]) {
    assert.deepEqual(open(`${HOME}?edge`, where), { shown: false, went: '' }, JSON.stringify(where));
  }
});

test('the old ?edge and #edge open the preview on an Edge, =0 and =false do not', () => {
  for (const link of ['?edge', '#edge', '#edge=1', '#preset=abc&edge']) assert.equal(open(HOME + link).went, '/edit-screen?look=edge', link);
  for (const link of ['#edge=0', '?edge=false']) assert.equal(open(HOME + link).went, '', link);
});

test('a share link never opens it, whatever its code holds', () => {
  for (const link of ['#preset=abcEdGexyz', '#preset=xxedgexx&place=screen', '#knowledge']) assert.equal(open(HOME + link).went, '', link);
});

test('the row in Settings leads to the page, and the page knows the screen the old address asks for', () => {
  assert.match(src('index.html'), /id="settings-screen-preview-row" data-unavailable="1" hidden>[\s\S]{0,700}href="\/edit-screen\?look"/);
  assert.match(src('js/dashboard-layout/edit-screen-page.js'), /\{ id: 'edge',/);
});
