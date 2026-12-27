// The ready-made Decks (src/ready-decks.js): every key a real Deck action with a real icon, and every
// tile shape filled with no empty slot, large live keys in front where they fit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const decks = require('../src/ready-decks.js');
const { lay } = require('../../../server/js/deck/key-size.js');
const { validateAction } = require('../../../server/js/deck/deck-actions.js');
const DeckModel = require('../../../server/js/deck/deck-model.js');
const icons = require('../../../server/js/deck/deck-icons.js');

const ROOMS = [undefined, { cols: 8, rows: 8 }, { cols: 7, rows: 2 }, { cols: 6, rows: 2 }, { cols: 5, rows: 3 }, { cols: 4, rows: 3 }, { cols: 3, rows: 2 }, { cols: 2, rows: 6 }, { cols: 1, rows: 4 }];
const actionsOf = (key) => { const tap = key.triggers?.tap; return tap?.steps ? tap.steps.map((s) => s.action) : [tap].filter(Boolean); };
const cells = (keys) => keys.reduce((n, k) => n + (k.w || 1) * (k.h || 1), 0);

test('every ready-made Deck fills every tile, with keys the Deck keeps as they are', () => {
  for (const id of decks.IDS) {
    for (const room of ROOMS) {
      for (const found of [undefined, []]) {
        const deck = decks.fill(id, { lay, room, found });
        const where = JSON.stringify({ id, room, found });
        assert.equal(cells(deck.keys), deck.cols * deck.rows, 'no empty slot ' + where);
        assert.equal(new Set(deck.keys.map((k) => k.title)).size, deck.keys.length, 'every key its own ' + where);
        const [page, ...more] = lay(structuredClone(deck.keys), deck.cols, deck.rows);
        assert.equal(more.length, 0, 'one page ' + where);
        const { profiles: [prof] } = DeckModel.normalizeDeckConfig({ profiles: [{ id: 'p', name: deck.profile, cols: deck.cols, rows: deck.rows, look: deck.look, root: { pages: [{ keys: page }] } }] });
        assert.equal(prof.root.pages[0].keys.filter(Boolean).length, deck.keys.length, 'the Deck takes them all ' + where);
        for (const key of deck.keys) {
          assert.ok(icons.has(key.icon.value), key.icon.value);
          if (key.stateStyle?.icon) assert.ok(icons.has(key.stateStyle.icon.value), key.stateStyle.icon.value);
          for (const action of actionsOf(key)) assert.ok(validateAction(action), JSON.stringify(action));
          assert.ok(key.kind === 'slider' || key.show || actionsOf(key).length, 'does or shows something: ' + key.title);
        }
      }
    }
  }
});

test('large live keys come where they fit, and what they do is not there twice', () => {
  const wide = decks.fill('gaming', { lay, room: { cols: 6, rows: 3 }, found: ['discord'] });
  assert.deepEqual(wide.keys.filter((k) => k.show).map((k) => k.show), ['music', 'pc', 'discord']);
  const types = wide.keys.filter((k) => !k.show).flatMap(actionsOf).map((a) => a.type);
  assert.ok(!types.includes('media') && !types.includes('discordMute'), 'the player has its own buttons, the call its own mute');
  const small = decks.fill('gaming', { lay, room: { cols: 4, rows: 2 }, found: [] });
  assert.ok(!small.keys.some((k) => k.show || k.w || k.h), 'a small tile is for one-tap keys');
  const tall = decks.fill('gaming', { lay, room: { cols: 2, rows: 5 }, found: [] });
  assert.deepEqual(tall.keys.filter((k) => k.show).map((k) => k.show), ['music', 'pc'], 'a tall, narrow tile has its live keys too');
  assert.ok(tall.keys.filter((k) => !k.show).length >= 4, 'and room for the one-tap keys');
  assert.deepEqual(small.keys.map((k) => actionsOf(k)[0].type), ['micMute', 'replay', 'record', 'screenshot', 'perfMode', 'stutterWhy', 'media', 'media'], 'what is pressed mid-game comes first');
});

test('an app that is not there and a key this PC cannot run are left out, and the next ones take the room', () => {
  const none = decks.fill('gaming', { lay, found: [], runs: (key) => !actionsOf(key).some((a) => a.type === 'replay') });
  const types = none.keys.flatMap(actionsOf).map((a) => a.type);
  assert.ok(!types.some((t) => t.startsWith('discord')) && !types.includes('replay'));
  assert.equal(types.length, 8);
  assert.ok(decks.fill('gaming', { lay }).keys.flatMap(actionsOf).some((a) => a.type === 'discordMute'), 'not known which apps are there: all offered');
});

test('the words are the person\'s, a key is a copy, and a wrong name gives nothing', () => {
  const said = decks.fill('desk', { lay, tr: (key) => 'T:' + key });
  assert.equal(said.profile, 'T:deck_ready_desk');
  assert.ok(said.keys.every((k) => /^T:(starter_deck|deck_show)_/.test(k.title)));
  assert.equal(said.keys.flatMap(actionsOf).find((a) => a.type === 'timerStart').label, 'T:starter_deck_focus', 'the timer has the name of its key');
  said.keys.flatMap(actionsOf)[0].type = 'changed';
  assert.notEqual(decks.fill('desk', { lay }).keys.flatMap(actionsOf)[0].type, 'changed');
  for (const id of ['nope', 'constructor', undefined]) assert.equal(decks.fill(id, { lay }), null);
});

test('going live is one key: it starts off air, ends when live, and asks for a second tap', () => {
  const air = decks.fill('streaming', { lay, room: { cols: 6, rows: 3 } }).keys.find((k) => k.show === 'obs');
  assert.equal(air.confirm, true);
  assert.deepEqual(air.triggers.tap.steps.map((s) => [s.action.mode, !!s.when.not]), [['start', true], ['stop', false]]);
});

// The Deck's tile is never a grid of empty slots: the grid takes the keys there are, shaped like
// the tile, and with fewer keys than room the keys get bigger instead.
test('the grid fills every slot it has', () => {
  assert.deepEqual(decks.grid({ cols: 4, rows: 3 }, 13), { cols: 4, rows: 3 }, 'room for 12 of 13: the tile as it is');
  assert.deepEqual(decks.grid({ cols: 6, rows: 2 }, 13), { cols: 6, rows: 2 }, 'a wide flat tile, a wide flat grid');
  assert.deepEqual(decks.grid({ cols: 5, rows: 4 }, 13), { cols: 4, rows: 3 }, 'room for 20, 13 keys: 12, shaped like the tile');
  assert.deepEqual(decks.grid({ cols: 5, rows: 4 }, 10), { cols: 3, rows: 3 }, '9 larger keys over 10 in half the tile');
  assert.deepEqual(decks.grid({ cols: 3, rows: 5 }, 13), { cols: 3, rows: 4 }, 'a tall tile, a tall grid');
  assert.deepEqual(decks.grid({ cols: 2, rows: 4 }, 2), { cols: 1, rows: 2 }, 'two keys in a tall tile stand one over the other');
  assert.deepEqual(decks.grid({ cols: 2, rows: 2 }, 2), { cols: 2, rows: 1 }, 'a tie goes to more keys, then the first found');
  assert.deepEqual(decks.grid({ cols: 8, rows: 1 }, 3), { cols: 3, rows: 1 });
  assert.deepEqual(decks.grid({ cols: 0, rows: NaN }, 0), { cols: 1, rows: 1 }, 'nonsense in, one key out');
  for (const room of [{ cols: 2, rows: 2 }, { cols: 7, rows: 3 }, { cols: 3, rows: 6 }, { cols: 8, rows: 8 }]) {
    for (let n = 1; n <= 15; n += 1) {
      const g = decks.grid(room, n);
      assert.ok(g.cols * g.rows <= n && g.cols <= room.cols && g.rows <= room.rows, JSON.stringify({ room, n, g }));
    }
  }
});
