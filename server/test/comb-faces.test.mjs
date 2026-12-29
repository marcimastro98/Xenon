// What the hexagons of a honeycomb page show, and what each one says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { normalize, cells, portable } = require('../js/comb/comb-faces.js');
const { read, clockOf } = require('../js/comb/comb-read.js');

const layout = (faces) => ({
  pages: [{ id: 'p', comb: faces && { faces } }],
  widgets: {
    system: { visible: true, page: 'p', x: 16, y: 0 }, media: { visible: true, page: 'p', x: 0, y: 0 }, notes: { visible: true, page: 'p' },
    weather: { visible: false, page: 'p' }, chat: { visible: true, page: 'other' },
  },
  copies: [{ id: 'deck~ab', widget: 'deck', page: 'p', x: 8, y: 0 }],
  groups: { g: { members: ['media', 'notes'], page: 'p', x: 0, y: 0 } },
});
const faces = (l) => cells(l, 'p').map((c) => c.face);

test('a page that is not a honeycomb has no hexagons', () => {
  assert.deepEqual(cells(layout(null), 'p'), []);
});

test('turned on, every widget of the page gets its hexagons, tabs too', () => {
  assert.deepEqual(faces(layout([])), ['music', 'tile:notes', 'tile:deck~ab', 'cpu', 'gpu', 'ram']);
  assert.equal(cells(layout([]), 'p')[0].tile, 'g', 'a tab opens the box it is in');
});

test('the saved order wins; a face whose widget left the page goes, a new widget comes', () => {
  assert.deepEqual(faces(layout(['gpu', 'clock', 'weather', 'music'])), ['gpu', 'clock', 'music', 'tile:notes', 'tile:deck~ab']);
});

test('a shared page names tiles by their widget, and finds them again', () => {
  const page = (list) => ({ id: 'p', comb: { faces: list } });
  assert.deepEqual(portable(page(['tile:deck~ab', 'cpu']), layout([])), { faces: ['tile:deck', 'cpu'] });
  assert.equal(portable({ id: 'p' }, layout([])), null);
  assert.equal(faces(layout(['tile:deck', 'cpu']))[0], 'tile:deck~ab');
});

test('two tiles of one widget keep their order in a shared page', () => {
  const two = (list) => {
    const l = layout(list);
    l.copies.push({ id: 'deck~cd', widget: 'deck', page: 'p', x: 12, y: 0 });
    return l;
  };
  const shared = portable({ id: 'p', comb: { faces: ['tile:deck~cd', 'cpu', 'tile:deck~ab', 'tile:gone'] } }, two([]));
  assert.deepEqual(shared, { faces: ['tile:deck~2', 'cpu', 'tile:deck'] });
  assert.deepEqual(faces(two(shared.faces)).slice(0, 3), ['tile:deck~cd', 'cpu', 'tile:deck~ab']);
});

test('what is saved is cleaned', () => {
  assert.equal(normalize(null), null);
  assert.equal(normalize({ faces: 'cpu' }), null);
  assert.deepEqual(normalize({ faces: ['cpu', 'cpu', 'nope', 'toString', 'tile:<b>', 7, 'tile:deck'] }), { faces: ['cpu', 'tile:deck'] });
  assert.equal(normalize({ faces: Array.from({ length: 60 }, (_, i) => 'tile:w' + i) }).faces.length, 24);
});

const say = { warmth: (c) => Math.round(c) + '°', heat: (c) => Math.round(c) + '°', word: (key) => key, time: () => '14:25', day: () => 'mar 29 dic', when: () => '15:00' };
const at = (last, more) => ({ last: { sensors: {}, ...last }, now: 1_000_000, position: 0, ...more });

test('the PC: the load is the number and the edge, hot turns it', () => {
  assert.deepEqual(read('gpu', at({ sensors: { gpu: 92.4, gpuTemp: 88 } }), say), { big: '92%', small: '88°', level: 0.924, hot: true });
  assert.equal(read('cpu', at({}), say).big, '--', 'no reading is never a zero');
  assert.equal(read('gpu', at({ sensors: {} }), say).small, '', 'nothing read yet: a wait, not a fault');
  const missing = read('gpu', at({ sensors: { cpu: 12 } }), say);
  assert.equal(missing.big, '--');
  assert.ok(missing.small && missing.quiet, 'a part that cannot be read says so');
});

test('the PC with the temperature first: the degrees are the number and the edge, the load is small', () => {
  const swapped = (sensors, face = 'gpu') => read(face, at({ sensors }, { tempFirst: true }), say);
  assert.deepEqual(swapped({ gpu: 88, gpuTemp: 71 }), { big: '71°', small: '88%', level: 0.71, hot: false });
  assert.equal(swapped({ gpu: 40, gpuTemp: 88 }).hot, true);
  assert.deepEqual(swapped({ gpuTemp: 71 }), { big: '71°', small: '', level: 0.71, hot: false });
  assert.equal(swapped({ gpu: 88 }).big, '88%', 'no temperature read: the load stays');
  assert.equal(swapped({ ram: 47, gpuTemp: 71 }, 'ram').big, '47%', 'the memory has no temperature');
});

test('the timer: the edge is the time left, the one that ends first leads', () => {
  const timers = [
    { label: 'Tea', status: 'running', durationSecs: 600, startedAt: 1_000_000 - 60_000 },
    { label: 'Pasta', status: 'running', durationSecs: 300, startedAt: 1_000_000 - 150_000 },
    { label: 'Lap', status: 'running', kind: 'stopwatch', durationSecs: 0, startedAt: 0 },
  ];
  assert.deepEqual(read('timer', at({ timers }), say), { big: '2:30', small: 'Pasta', level: 0.5, quiet: false });
  assert.equal(read('timer', at({ timers: [] }), say).small, 'comb_timer_none');
  assert.equal(clockOf(3725), '1:02:05');
});

test('music, volume, weather and agenda, with and without something to say', () => {
  const media = { active: true, title: 'Long Way Home', duration: 200, playbackStatus: 'Playing' };
  assert.equal(read('music', at({ media }, { position: 50 }), say).level, 0.25);
  assert.equal(read('music', at({}), say).quiet, true);
  assert.deepEqual(read('volume', at({ audio: { speaker: { volume: 45, muted: true } } }), say), { big: '45%', small: 'comb_muted', level: 0, quiet: true, muted: true });
  assert.equal(read('weather', at({ weather: { ok: true, tempC: 16.2, condition: 'Sole' } }), say).big, '16°');
  assert.equal(read('agenda', at({ agenda: [] }), say).small, 'comb_agenda_none');
  assert.equal(read('agenda', at({ agenda: [{ title: 'Dentista', startsAt: new Date(2_000_000).toISOString() }] }), say).big, 'Dentista');
});
