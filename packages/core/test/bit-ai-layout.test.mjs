// Bit's tiles while Bit and the AI are switched off (src/bit-ai-layout.js): out of every tabbed tile, a
// tile of their own handing its place to a tile waiting behind a tab (else to one that needs nothing set
// up), and all of it back where it was once switched on, also after the person moved things in between.
// Every layout here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const L = require('../src/bit-ai-layout.js');
const { DEFAULT_DASHBOARD_LAYOUT } = require('../../../server/grid/layout-defaults.js');
const { normalizeDashboardLayout } = require('../../../server/grid/layout-normalize.js');

const base = () => normalizeDashboardLayout(JSON.parse(JSON.stringify(DEFAULT_DASHBOARD_LAYOUT)));
// What the page and the server keep: both checked the way they are saved.
const round = (layout, parked) => ({ layout: normalizeDashboardLayout(layout), parked: L.normalizeParked(JSON.parse(JSON.stringify(parked))) });
const shown = (layout, id) => layout.widgets[id].visible === true;
const rect = (t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, page: t.page });

test('a new install: the Agenda comes out from behind Playback into the chat\'s place, and goes back', () => {
  const before = base();
  assert.equal(shown(before, 'chat'), true);
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.equal(shown(layout, 'chat'), false);
  assert.equal(layout.groups['media-group'], undefined, 'Playback alone is a tile of its own');
  assert.deepEqual(rect(layout.widgets.media), rect(before.groups['media-group']));
  assert.deepEqual(rect(layout.widgets.agenda), rect(before.widgets.chat), 'the same place, the same size');
  assert.equal(shown(layout, 'weather'), false, 'nothing new on the page');
  assert.deepEqual(parked, [{ id: 'chat', by: 'agenda', was: rect(before.widgets.agenda),
    from: { group: 'media-group', at: 1, alone: 'media', g: before.groups['media-group'] } }]);
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(back, before, 'switched on: the layout it had');
});

test('a tile behind a tab of a bigger tabbed tile comes out of it, and goes back at its place', () => {
  const before = base();
  Object.assign(before.widgets.notes, { visible: true });
  before.groups['media-group'].members = ['media', 'agenda', 'notes'];
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.deepEqual(layout.groups['media-group'].members, ['media', 'notes']);
  assert.deepEqual(parked[0].from, { group: 'media-group', at: 1 });
  assert.deepEqual(normalizeDashboardLayout(L.unpark(layout, parked)), before);
});

test('no tile is taken from behind a tab on another page; one from a tabbed tile Bit just left goes back after it', () => {
  const other = base();
  other.pages = [...(other.pages || []), { id: 'p2', name: 'Two' }];
  Object.assign(other.groups['media-group'], { page: 'p2' });
  const one = L.park(normalizeDashboardLayout(other));
  assert.notEqual(one.parked[0].by, 'agenda');
  const mixed = base();
  Object.assign(mixed.widgets.bit, { visible: true });
  mixed.groups['media-group'].members = ['media', 'agenda', 'bit'];
  const two = round(...Object.values(L.park(mixed)));
  assert.equal(two.layout.groups['media-group'], undefined, 'Bit left it, then the Agenda: Playback alone');
  assert.deepEqual(two.parked.map((e) => [e.id, e.by]), [['bit', undefined], ['chat', 'agenda']]);
  assert.deepEqual(normalizeDashboardLayout(L.unpark(two.layout, two.parked)), mixed, 'undone last move first: the three tabs back');
});

test('two tabs of one tabbed tile go back each at its own place', () => {
  const before = base();
  Object.assign(before.widgets.bit, { visible: true });
  Object.assign(before.widgets.notes, { visible: true });
  before.groups['media-group'].members = ['media', 'chat', 'bit', 'notes'];
  before.widgets.chat.visible = true;
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.deepEqual(layout.groups['media-group'].members, ['media', 'notes']);
  assert.deepEqual(normalizeDashboardLayout(L.unpark(layout, parked)).groups['media-group'], before.groups['media-group']);
});

test('a tab: the chat leaves the tabbed tile and comes back at its place, the active tab too', () => {
  const before = base();
  before.groups['media-group'].members = ['media', 'chat', 'agenda'];
  before.groups['media-group'].active = 'chat';
  before.widgets.chat.visible = true;
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.deepEqual(layout.groups['media-group'].members, ['media', 'agenda']);
  assert.equal(layout.groups['media-group'].active, 'media', 'another tab shows');
  assert.equal(shown(layout, 'weather'), false, 'a tab leaves no hole to fill');
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(back.groups['media-group'], before.groups['media-group']);
});

test('the tabs of before 5.0 (playback and chat): playback alone keeps the tile, and the tabs come back', () => {
  const before = base();
  before.groups['media-group'].members = ['media', 'chat'];
  before.widgets.agenda.visible = true;
  Object.assign(before.widgets.agenda, { x: 8, y: 0, w: 8, h: 8 });
  before.widgets.chat.visible = true;
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.equal(layout.groups['media-group'], undefined);
  assert.equal(shown(layout, 'media'), true);
  assert.deepEqual(rect(layout.widgets.media), rect(before.groups['media-group']));
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(back.groups['media-group'].members, ['media', 'chat']);
  assert.deepEqual(rect(back.groups['media-group']), rect(before.groups['media-group']));
});

test('a tile moved while off: Bit comes back where its stand-in is now, the stand-in behind its tab', () => {
  const { layout, parked } = round(...Object.values(L.park(base())));
  Object.assign(layout.widgets.agenda, { x: 0, y: 8, w: 12, h: 6 });
  Object.assign(layout.widgets.media, { x: 12, y: 8, w: 12, h: 6 });
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(rect(back.widgets.chat), { x: 0, y: 8, w: 12, h: 6, page: 'dashboard' });
  assert.deepEqual(back.groups['media-group'].members, ['media', 'agenda']);
  assert.deepEqual(rect(back.groups['media-group']), { x: 12, y: 8, w: 12, h: 6, page: 'dashboard' }, 'where Playback is now');
});

test('a stand-in taken away while off: Bit comes back at its own place, nothing else hides', () => {
  const before = base();
  const { layout, parked } = round(...Object.values(L.park(before)));
  layout.widgets.agenda.visible = false;
  layout.widgets.notes.visible = true;
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(rect(back.widgets.chat), rect(before.widgets.chat));
  assert.equal(shown(back, 'notes'), true, 'what the person put there stays');
  assert.equal(shown(back, 'media'), true, 'Playback stays a tile of its own');
});

test('with nothing behind a tab: the Agenda, then the weather; the Agenda\'s parts only when no Agenda shows them', () => {
  const alone = () => {
    const l = base();
    delete l.groups['media-group'];
    return l;
  };
  const one = alone();
  one.widgets.agenda.visible = false;
  assert.deepEqual(L.park(one).parked.map((e) => e.by), ['agenda']);
  assert.deepEqual(L.park(alone()).parked.map((e) => e.by), ['weather'], 'the Agenda shows already');
  const two = alone();
  two.widgets.weather.visible = true;
  assert.deepEqual(L.park(two).parked.map((e) => e.by), ['disk'], 'not its notes, tasks or timer');
});

test('Bit\'s own tile and a copy of the chat go too, each with its own stand-in; the copy comes back whole', () => {
  const before = base();
  Object.assign(before.widgets.bit, { visible: true, x: 0, y: 8, w: 6, h: 4, page: 'dashboard' });
  before.copies = [{ id: 'chat~ab12', widget: 'chat', x: 6, y: 8, w: 6, h: 4, page: 'dashboard', style: { opacity: 80 } }];
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.deepEqual(parked.map((e) => [e.id, e.by]), [['chat', 'agenda'], ['bit', 'weather'], ['chat~ab12', 'disk']],
    'the Agenda from behind its tab, then the weather and the disk: never the Agenda\'s own parts');
  assert.equal(layout.copies.length, 0);
  assert.equal(shown(layout, 'bit'), false);
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(back, normalizeDashboardLayout(before), 'switched on: the layout it had, the copy whole');
});

test('a chat put back by hand while off is left where it is', () => {
  const { layout, parked } = round(...Object.values(L.park(base())));
  Object.assign(layout.widgets.chat, { visible: true, x: 0, y: 16 });
  const back = L.unpark(layout, parked);
  assert.equal(back.widgets.chat.y, 16);
  assert.equal(shown(back, 'agenda'), true, 'its stand-in stays too');
});

test('the note keeps only what it should', () => {
  assert.deepEqual(L.normalizeParked(null), []);
  assert.deepEqual(L.normalizeParked([{ id: 'media', by: 'weather' }, { id: '../x' }, { id: 'chat', by: 'chat~zz', was: { x: 1 } }, 'x']), [{ id: 'chat' }],
    'only Bit tiles are noted, and a Bit tile never stands in');
  assert.deepEqual(L.normalizeParked([{ id: 'chat', group: 'g-1', at: 99, active: 'yes', g: { members: ['a'] } }]),
    [{ id: 'chat', group: 'g-1', at: 16, active: false, g: { members: ['a'] } }]);
  assert.deepEqual(L.normalizeParked([{ id: 'chat', group: 'g-1', g: { big: 'x'.repeat(5000) } }]), [{ id: 'chat', group: 'g-1', at: 0, active: false }]);
  assert.deepEqual(L.normalizeParked([{ id: 'chat', by: 'weather', was: { x: -3, y: 2.5, w: 9999, h: 4, page: '<p>' } }]),
    [{ id: 'chat', by: 'weather', was: { x: 0, y: 0, w: 400, h: 4, page: '' } }]);
  assert.equal(L.normalizeParked(Array.from({ length: 40 }, () => ({ id: 'chat' }))).length, 16);
  assert.deepEqual(L.normalizeParked([{ id: 'chat~ab12', copy: { id: 'chat~other' } }]), [{ id: 'chat~ab12' }], 'a kept copy is the same tile');
  assert.deepEqual(L.normalizeParked([{ id: 'chat', by: 'agenda', from: { group: 'g 1', at: 1 } }, { id: 'bit', from: { group: 'g1' } },
    { id: 'chat', by: 'notes', from: { group: 'g1', at: -2, alone: 'Media!', g: { members: ['a'] } } }]),
  [{ id: 'chat', by: 'agenda' }, { id: 'bit' }, { id: 'chat', by: 'notes', from: { group: 'g1', at: 0, g: { members: ['a'] } } }],
  'where a stand-in goes back: only with a stand-in, and a tabbed tile\'s name');
});

test('nothing of Bit on the layout: nothing moves and the note is empty', () => {
  const before = base();
  before.widgets.chat.visible = false;
  const { layout, parked } = L.park(before);
  assert.deepEqual(parked, []);
  assert.deepEqual(normalizeDashboardLayout(layout), before);
  assert.deepEqual(normalizeDashboardLayout(L.unpark(layout, [])), before);
});

test('a tabbed tile of Bit tiles only: a stand-in takes the whole tile\'s place, and the tile comes back', () => {
  const before = base();
  Object.assign(before.widgets.bit, { visible: true });
  before.groups.g1 = { id: 'g1', members: ['chat', 'bit'], active: 'bit', x: 8, y: 0, w: 8, h: 8, page: 'dashboard' };
  const { layout, parked } = round(...Object.values(L.park(before)));
  assert.equal(layout.groups.g1, undefined);
  assert.deepEqual(rect(layout.widgets.agenda), rect(before.groups.g1), 'the Agenda from behind Playback');
  const back = normalizeDashboardLayout(L.unpark(layout, parked));
  assert.deepEqual(back.groups.g1.members, ['chat', 'bit']);
  assert.equal(back.groups.g1.active, 'bit');
  assert.deepEqual(back.groups['media-group'], before.groups['media-group']);
});
