// tools/fit-check/deck-keys.mjs draws every kind of Deck key at every size. A large key once kept the icon of a
// small one lost in its middle, and an empty Discord key was a blank rectangle: a new kind cannot skip the check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { BOARDS, KEYS, boardOf } from '../../tools/fit-check/deck-boards.mjs';
import { SHAPES, STYLES, linesOf, parseArgs } from '../../tools/fit-check/deck-keys.mjs';
import { IDLE, OF_A_KEY, OF_THE_DECK, testBoard } from '../../tools/fit-check/deck-settings.mjs';

const require = createRequire(import.meta.url);
const model = readFileSync(new URL('../js/deck/deck-model.js', import.meta.url), 'utf8');
const listed = (name) => [...new RegExp(`const ${name} = \\[([^\\]]+)\\]`).exec(model)[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort();
const Cards = require('../js/deck/live-cards-model.js');
const css = (name) => readFileSync(new URL(`../components/DeckPanel/${name}.css`, import.meta.url), 'utf8');

test('every card, style and shape of the Deck is drawn by the check', () => {
  const shown = new Set(Object.values(KEYS).map((k) => k.show));
  assert.deepEqual(Cards.IDS.filter((id) => !shown.has(id)), [], 'a new card needs a key in tools/fit-check/deck-boards.mjs');
  assert.deepEqual([...STYLES].sort(), listed('CAP_STYLES'));
  assert.deepEqual([...SHAPES].sort(), listed('KEY_SHAPES'));
});

test('the two boards hold all sixteen sizes, and no key lies over another', () => {
  const sizes = new Set(Object.values(BOARDS).flat().map(([, , w, h]) => `${w}x${h}`));
  assert.equal(sizes.size, 16);
  for (const board of Object.values(BOARDS)) {
    const cells = board.flatMap(([x, y, w, h]) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`));
    assert.equal(new Set(cells).size, cells.length);
  }
});

test('it takes kinds and options, and refuses what it does not know', () => {
  assert.deepEqual(parseArgs(['music', '--styles', 'vivid', '--quiet-data']).kinds, ['music']);
  assert.throws(() => parseArgs(['--styles', 'wood']));
  assert.throws(() => parseArgs(['nothing']));
  const [line] = linesOf([{ kind: 'plain', what: 'cut', piece: '.deck-label', words: 'Mail', span: '1x1', px: [60, 60], style: 'lcd', shape: 'circle' }]);
  assert.match(line, /plain: cut \.deck-label "Mail"/);
});

test('icon, name and figure of a large key grow with the key, not with one cell', () => {
  const sizes = css('DeckPanelSizes');
  assert.match(sizes, /--grow: calc\(min\(var\(--key-w\), var\(--key-h\)\)/);
  assert.match(sizes, /--ico-scale: calc\(1\.45 \* var\(--grow\)\)/);
  assert.match(sizes, /\.deck-key-live \{[^}]*font-size: max\(12px, var\(--live\)\)/);
});

test('a card with nothing to say shows its icon', () => {
  const cards = readFileSync(new URL('../js/deck/live-cards.js', import.meta.url), 'utf8');
  const [, ids] = /WITH_MARK = \[([^\]]+)\]/.exec(cards);
  for (const id of ids.replace(/['\s]/g, '').split(',')) assert.ok(Cards.CARDS[id]?.icon, id);
  assert.match(css('DeckPanelLiveSmall'), /\.is-quiet > \.deck-card-mark \{ display: grid; \}/);
});

test('every setting of the look is tried by the settings check', () => {
  const Model = require('../js/deck/deck-model.js');
  const deck = Object.values(OF_THE_DECK).map(([, after]) => after);
  const keys = Object.values(OF_A_KEY).map(([, after]) => after);
  const missing = (list, tried) => list.filter((value) => !tried.includes(value));
  assert.deepEqual(missing(Model.KEY_SHAPES.slice(1), deck.map((d) => d.keyShape)), []);
  assert.deepEqual(missing(Model.PLATE_STYLES, ['studio', ...deck.map((d) => d.plate)]), []);
  assert.deepEqual(missing(Model.GRAD_DIRS.slice(1), keys.map((k) => k.bgDir)), []);
  assert.deepEqual(missing(Model.KEY_ANIMS.slice(1), keys.map((k) => k.anim)), []);
  assert.deepEqual(missing(Model.STATE_ANIMS.slice(1), keys.map((k) => k.stateStyle?.anim)), []);
  const seenOnPress = ['press', 'pressColor'];
  assert.deepEqual(missing(Model.KEY_STYLE_FIELDS, [...seenOnPress, ...keys.flatMap((k) => Object.keys(k))]), []);
});

test('its keys and looks are ones the Deck keeps, so it never judges a setting that was dropped', () => {
  const Model = require('../js/deck/deck-model.js');
  for (const [name, [, after]] of Object.entries(OF_A_KEY)) {
    const [kept] = Model.normalizeDeckConfig(testBoard('studio', { key: after })).profiles[0].root.pages[0].keys;
    for (const field of Object.keys(after)) assert.deepEqual(kept[field], after[field], `${name}: ${field}`);
  }
  for (const [name, [, after]] of Object.entries(OF_THE_DECK)) {
    const { look } = Model.normalizeDeckConfig(testBoard('studio', { look: after })).profiles[0];
    for (const field of Object.keys(after)) assert.ok(look[field] !== undefined && look[field] !== null, `${name}: ${field}`);
  }
  for (const why of Object.values(IDLE)) assert.ok(why.length > 20);
});
