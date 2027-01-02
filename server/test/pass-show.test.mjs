// What the supporter pass opens, on its screen (js/store-supporters/pass-show.js). What these tests hold:
//  - what the person came from is shown first;
//  - nothing is promised that the pass does not open, nor, in the free week, what the week does not;
//  - a Store that lost the chosen packs fills the list with its own newest ones, Lyrics stays;
//  - with no network it still shows, from the pictures that come with the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { textsOf } from './i18n-source.mjs';
import { passPage } from './pass-rig.mjs';

const require = createRequire(import.meta.url);
const { rowsFor, PACKS, FEATURES, MAX_ROWS } = require('../js/store-supporters/pass-show.js');
const { covers } = require('../js/store-supporters/trial-pass-ui.js');
const ids = (rows) => rows.map((r) => r.id);
const LYRICS = 'feature-lyrics';
const DEVCLEAN = 'feature-devclean';
const OLD = '2026-01-01';
const pack = (id, more) => ({ id, name: id.toUpperCase(), kind: 'bundle', shots: 1, locked: true, addedAt: OLD, ...more });
const STORE = PACKS.map((p) => pack(p.id));
const NOW = Date.parse('2026-10-26T12:00:00Z');
const week = { week: true, covers: (e) => covers(e, NOW) };

test('with the Store not read yet the chosen packs stand as they are, Lyrics last', () => {
  assert.deepEqual(ids(rowsFor(null)), [...PACKS.map((p) => p.id), LYRICS]);
  assert.deepEqual(ids(rowsFor(undefined, { source: 'settings', entry: 'unknown' })), [...PACKS.map((p) => p.id), LYRICS]);
  assert.equal(rowsFor(STORE)[0].name, PACKS[0].id.toUpperCase(), 'the Store\'s own name for it, once known');
});

test('what they were looking at comes first', () => {
  const other = pack('wall-plate');
  const from = (source, entry, opts) => ids(rowsFor([...STORE, other], { source, entry, ...opts }));
  assert.equal(from('store-locked', 'nitrato')[0], 'nitrato');
  assert.equal(from('store-locked', 'nitrato').filter((id) => id === 'nitrato').length, 1, 'once');
  assert.equal(from('store-locked', 'wall-plate')[0], 'wall-plate', 'a pack that is not among the chosen ones too');
  assert.equal(from('store-locked', 'wall-plate').length, MAX_ROWS);
  assert.equal(from('store-locked', 'wall-plate').at(-1), LYRICS, 'the others make room, Lyrics stays');
  for (const source of ['lyrics', 'lyrics-offer', 'lyrics-trial']) assert.equal(from(source)[0], LYRICS, source);
  assert.equal(from('devclean')[0], DEVCLEAN);
  assert.ok(!from('settings').includes(DEVCLEAN), 'the cleanup only for who came for it');
});

test('only what the pass opens is shown', () => {
  const entries = [
    pack('lakeside', { limited: { dropId: 'x' } }), pack('atelier-78', { locked: false }),
    pack('notte-stellata', { sparks: 300 }), pack('nitrato', { locked: false, supportersOnly: true, sparks: 300 }),
    null, {},
  ];
  assert.deepEqual(ids(rowsFor(entries)), ['nitrato', LYRICS], 'limited, free, sold only for Sparks and gone ones are out');
  for (const id of ['lakeside', 'atelier-78', 'notte-stellata', 'gone']) assert.notEqual(rowsFor(entries, { entry: id })[0].id, id, id + ' is not promised even to who looked at it');
});

test('few chosen packs left: the newest with a picture fill the list', () => {
  const entries = [
    pack('lakeside'), pack('a', { addedAt: '2026-02-01' }), pack('b', { addedAt: '2026-09-01' }), pack('no-picture', { shots: 0, addedAt: '2026-10-01' }),
    pack('c', { addedAt: '2026-05-01' }), pack('d', { addedAt: '2026-04-01' }), pack('e', { addedAt: '2026-03-01' }), pack('no-date', { addedAt: undefined }),
  ];
  const rows = ids(rowsFor(entries));
  assert.deepEqual(rows, ['lakeside', 'b', 'c', 'd', 'e', LYRICS]);
  assert.ok(rows.length <= MAX_ROWS);
  assert.deepEqual(ids(rowsFor([])), [LYRICS], 'an empty Store: never an empty list');
  assert.deepEqual(ids(rowsFor([...STORE.slice(0, 3), pack('b')])), [...PACKS.slice(0, 3).map((p) => p.id), LYRICS], 'enough of them: nothing added');
});

test('the free week shows only what it opens, never the cleanup', () => {
  const fresh = '2026-10-20';
  const entries = [pack('lakeside'), pack('notte-stellata', { addedAt: fresh }), pack('atelier-78', { trial: 'never' }), pack('nitrato', { addedAt: fresh, trial: 'now' }), pack('new-one', { addedAt: fresh })];
  assert.deepEqual(ids(rowsFor(entries, week)), ['lakeside', 'nitrato', LYRICS]);
  assert.notEqual(rowsFor(entries, { ...week, entry: 'notte-stellata' })[0].id, 'notte-stellata', 'looked at, but not in the week yet');
  assert.equal(rowsFor(entries, { entry: 'notte-stellata' })[0].id, 'notte-stellata', 'who joins has it');
  assert.ok(!ids(rowsFor(entries, { ...week, source: 'devclean' })).includes(DEVCLEAN));
});

test('every still it names comes with the app, and the widgets have their name in all 11 languages', () => {
  const root = new URL('../', import.meta.url);
  for (const row of [...rowsFor(null), FEATURES[DEVCLEAN]]) assert.ok(existsSync(new URL(row.still, root)), row.still);
  for (const key of ['layout_widget_lyrics', 'layout_widget_devclean', 'pass_packs', 'preset_kind_theme', 'gallery_kind_bundle', 'gallery_kind_ambient', 'preset_kind_widget']) assert.equal(textsOf(key).length, 11, key);
});

test('picking a pack puts it on the screen and says so; a picture that is missing becomes the next one', async () => {
  const p = passPage();
  const picked = [];
  const show = p.window.PassShow.make({ rows: [{ id: 'one', name: 'One', kind: 'theme', shots: 1, still: '' }, { id: 'two', name: 'Two', kind: 'bundle', shots: 0, still: '' }], onPick: (row, first) => picked.push([row.id, first]) });
  p.document.body.append(show.root);
  const big = () => show.root.querySelector('.pshow-screen .pshow-pic');
  assert.equal(big().querySelector('img').alt, 'One');
  assert.equal(big().querySelector('img').src, '/shots/one-1.webp');
  big().querySelector('img').dispatchEvent({ type: 'error' });
  assert.equal(big().querySelector('img').src, '/shots/one-1.png');
  big().querySelector('img').dispatchEvent({ type: 'error' });
  assert.equal(big().querySelectorAll('svg').length, 1, 'the icon of its kind: never a hole');
  const [first, second] = show.root.querySelectorAll('.pshow-list button');
  second.click();
  assert.deepEqual([first, second].map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  assert.deepEqual(picked, [['one', true], ['two', false]]);
  assert.equal(show.picked().id, 'two');
  show.mark('one', 'Added');
  assert.equal(first.querySelector('small').textContent, 'Added');
});

test('a card shows one of them: the widget they came from, else a pack', () => {
  const p = passPage();
  const src = (source) => p.window.PassShow.card(source).querySelector('img').src;
  assert.equal(src('lyrics'), FEATURES[LYRICS].still);
  assert.equal(src('devclean'), FEATURES[DEVCLEAN].still);
  assert.equal(src(''), `assets/pass/${PACKS[0].id}.webp`);
});

test('text only, and nothing that moves by itself for ever', () => {
  for (const file of ['pass-show', 'pass-window']) {
    assert.doesNotMatch(readFileSync(new URL(`../js/store-supporters/${file}.js`, import.meta.url), 'utf8'), /innerHTML|insertAdjacentHTML|outerHTML/, file);
  }
  assert.doesNotMatch(readFileSync(new URL('../components/PassShow/PassShow.css', import.meta.url), 'utf8'), /\binfinite\b/);
});

// WebKit files a rule by the class beside `:empty`. With `:is()` there it has none, so every change of
// children anywhere checks the whole page: one such rule made the dashboard twice as slow to build in Safari.
test('no stylesheet asks :empty of an :is(), which slows every change of the page in Safari', () => {
  const dir = new URL('../', import.meta.url);
  const slow = ['components', 'styles'].flatMap((folder) => readdirSync(new URL(folder, dir), { recursive: true })
    .filter((f) => f.endsWith('.css') && /(^|[\s,>+~{}])(:(is|where|not)\([^)]*\))+:empty|(^|[\s,>+~{}*]):empty/m.test(readFileSync(new URL(`${folder}/${f.replace(/\\/g, '/')}`, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')))
    .map((f) => `${folder}/${f}`));
  assert.deepEqual(slow, []);
});
