import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { optionRows } = require('../menu/menu-widget-options.js');

const widget = { kind: 'sdk', pkg: 'demo-widget' };
const stateWith = (options) => ({ packages: [{ id: 'demo-widget', options, optionValues: {} }] });
const rowIds = (rows) => rows.map((r) => r.id);
const id = (s) => s;

test('menu draws lists and switches itself, with no extra row', () => {
  const rows = optionRows(widget, stateWith([
    { id: 'form', kind: 'select', label: 'Shape', default: 'a', choices: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
    { id: 'ping', kind: 'toggle', label: 'Ping', default: true },
  ]), id);
  assert.deepEqual(rowIds(rows), ['opt-form', 'opt-shows']);
});

test('a color, number, text or sensor option adds one row that opens the Store list of installed widgets', () => {
  for (const kind of ['color', 'number', 'text', 'sensor']) {
    const rows = optionRows(widget, stateWith([{ id: 'x', kind, label: 'X' }]), id);
    const more = rows.find((r) => r.id === 'opt-more');
    assert.ok(more, kind);
    assert.equal(more.kind, 'button');
    assert.deepEqual(more.act, { open: 'store:__installed' });
    assert.equal(more.closes, true);
  }
});
