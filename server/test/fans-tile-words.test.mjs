// What the Fans tile says with no fan to show (js/fans-widget/fans-widget.js): the Windows
// permission is offered only where it would bring them, never where the sensors already read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const read = (name) => readFileSync(new URL('../js/fans-widget/' + name, import.meta.url), 'utf8');

function tile(system, clocks = []) {
  const { document } = makeDom();
  const makeEl = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
  const page = makeEl('div', 'pager-page');
  const box = page.appendChild(makeEl('div'));
  box.setAttribute('data-dashboard-widget', 'fans');
  const mount = box.appendChild(makeEl('div', 'fans-widget-mount'));
  document.body.append(page);
  document.createElementNS = (_ns, tag) => document.createElement(tag);
  const window = {};
  const ctx = vm.createContext({
    window, document, console, makeEl, setTimeout: (fn, ms) => { clocks.push({ fn, ms }); return clocks.length; }, apiJson: async () => system,
    SensorAccess: { hintNode: (text, cls) => { const n = makeEl('div', cls, text); n.append(makeEl('button', '', '')); return n; } },
  });
  for (const name of ['readings.js', 'fans-widget.js']) vm.runInContext(read(name), ctx);
  window.FansWidget.onSSE({ fans: [], platform: 'win32', ...system });
  return { get words() { return mount.textContent; }, get key() { return !!mount.querySelector('button'); } };
}

test('with no fan to show, the permission is offered only where it is missing', () => {
  for (const sensorAccess of ['needs_admin', 'missing']) {
    const it = tile({ sensorAccess });
    assert.match(it.words, /No fan sensors detected.*needs your permission/, sensorAccess);
    assert.equal(it.key, true, sensorAccess);
  }
  const reads = tile({ sensorAccess: 'ok' });
  assert.match(reads.words, /No fan sensors detected$/, 'the sensors read, and this PC has no fan to tell');
  assert.equal(reads.key, false);
});

test('while the reader is on its way the tile says it is reading', () => {
  const clocks = [];
  const it = tile({ sensorAccess: null }, clocks);
  assert.match(it.words, /Reading sensors…$/);
  assert.equal(it.key, false);
  assert.deepEqual(clocks.map((c) => c.ms), [60000]);
  clocks[0].fn();
  assert.match(it.words, /No fan sensors detected$/, 'a reader that never answers is not waited for all day');
});

test('off Windows it says the machine shows none, with no key to press', () => {
  const it = tile({ sensorAccess: null, platform: 'linux' });
  assert.match(it.words, /exposes no fan sensors/);
  assert.equal(it.key, false);
});

test('a graphics card fan alone gets the same rule', () => {
  const fans = [{ name: 'GPU Fan', rpm: 900, kind: 'gpu' }];
  assert.match(tile({ sensorAccess: 'needs_admin', fans }).words, /needs your permission/);
  assert.doesNotMatch(tile({ sensorAccess: 'ok', fans }).words, /permission/);
});
