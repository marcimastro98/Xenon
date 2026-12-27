// A chrome button kept inside the Minimal capsule: where it goes, and that both normalizers keep it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const classes = (...names) => ({ classList: { contains: (name) => names.includes(name) } });
function buttons(body = [], root = []) {
  const window = {};
  vm.runInNewContext(read('js/topbar/topbar-minimal/bar-buttons.js'), { window, queueMicrotask: () => {}, document: { body: classes(...body), documentElement: classes(...root) } });
  return window.TopbarMinimalBarButtons;
}
const pill = { querySelector: () => 'bar' };
const settings = { id: 'settings', side: 'bar' };
const search = { id: 'search', side: 'bar' };

const client = vm.runInNewContext(`${read('js/settings/normalize-topbar.js')}; normalizeTopbarActions`, {});
const server = require('../topbar/settings-normalize.js').normalizeTopbarActions;

test('in the Minimal bar a button goes where it was put', () => {
  const at = buttons().hosts('left', 'right', pill);
  assert.equal(at.of(settings), 'bar');
  assert.equal(at.of({ id: 'settings', side: 'left' }), 'left');
  assert.equal(at.of({ id: 'settings', side: 'right' }), 'right');
  assert.equal(at.of({ id: 'settings' }), 'left');
});

test('without the capsule on screen a button is back on its own side, never lost', () => {
  const cases = [
    ['the full bar', buttons().hosts('left', 'right', null)],
    ['no bar at all', buttons(['topbar-noisland']).hosts('left', 'right', pill)],
    ['a widget has the island', buttons(['xisland-live']).hosts('left', 'right', pill)],
    ['a phone', buttons([], ['is-stacked']).hosts('left', 'right', pill)],
  ];
  for (const [name, at] of cases) {
    assert.equal(at.of(settings), 'right', name);
    assert.equal(at.of(search), 'left', name);
  }
});

test('the client and the server keep the same list, the place in the bar included', () => {
  const list = [settings, { id: 'layout', side: 'bar', hidden: true }, search, { id: 'sdk:my-widget', side: 'bar' }, { id: 'favorites', side: 'bar' }, { id: 'mini', side: 'bar' }, { id: 'lock', side: 'top' }];
  const saved = server(list);
  assert.deepEqual(JSON.parse(JSON.stringify(client(list))), saved);
  const side = (id) => saved.find((it) => it.id === id).side;
  assert.equal(side('settings'), 'bar');
  assert.equal(side('sdk:my-widget'), 'bar');
  assert.equal(side('favorites'), 'right', 'a strip of any width does not fit in the capsule');
  assert.equal(side('mini'), 'left');
  assert.equal(side('lock'), 'left');
  assert.equal(saved.find((it) => it.id === 'layout').hidden, false, 'a way back in is never hidden');
});

test('a shared bar carries the place too', () => {
  const share = require('../js/presets/topbar-share.js');
  const clock = share.of({ topbarStyle: 'minimal', topbarClock: { actions: [settings, { id: 'lock', side: 'nowhere' }] } }).clock;
  assert.deepEqual(clock.actions.map((it) => it.side), ['bar', 'left']);
});
