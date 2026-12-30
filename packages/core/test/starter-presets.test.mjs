// The starter layouts (src/starter-presets.js): one table for the first run, the server that
// advises one, and these tests. What matters: every tile is a real one, nothing overlaps, a
// PC that lacks something still gets a full row, and app names never become anything but a sign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const presets = require('../src/starter-presets.js');
const { DASHBOARD_WIDGET_IDS, DEFAULT_DASHBOARD_LAYOUT } = require('../../../server/grid/layout-defaults.js');
const { normalizeDashboardLayout } = require('../../../server/grid/layout-normalize.js');

const ALL = { can: { fanControl: true, powerStatus: true, frameStats: true }, found: ['discord', 'gaming', 'watts', 'code'] };
const NONE = { can: {}, found: [] };
const fresh = () => normalizeDashboardLayout(structuredClone(DEFAULT_DASHBOARD_LAYOUT));

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('every preset has a name, real tiles and real desktop widgets', () => {
  assert.deepEqual(Object.keys(presets.PRESETS), [...presets.IDS]);
  for (const id of presets.IDS) {
    assert.ok(presets.NAMES[id], id + ' has a name');
    const r = presets.resolve(id, ALL);
    for (const widget of [...r.tiles, ...r.desk]) assert.ok(DASHBOARD_WIDGET_IDS.includes(widget), `${id}: ${widget} is a tile`);
    assert.equal(new Set(r.tiles).size, r.tiles.length, id + ' shows each tile once');
  }
});

test('every preset keeps Bit to talk to, whatever this PC lacks', () => {
  for (const id of presets.IDS) {
    for (const facts of [ALL, NONE]) assert.ok(presets.resolve(id, facts).tiles.includes('chat'), id);
  }
  assert.deepEqual(presets.resolve('streaming', NONE).tiles, ['obs', 'twitch', 'youtubelive', 'chat', 'audio', 'mic']);
});

test('on any PC the places fill the 24 columns of one row and never overlap', () => {
  for (const facts of [ALL, NONE]) {
    for (const id of presets.IDS) {
      const { page } = presets.resolve(id, facts);
      assert.ok(page.length >= 3, id + ' has at least three places');
      page.forEach((a, i) => {
        assert.ok(a.x >= 0 && a.x + a.w <= 24 && a.y >= 0 && a.y + a.h <= presets.ROW, `${id}: place ${i} is inside the row`);
        page.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${id}: places ${i} overlap`));
      });
      const area = page.reduce((sum, p) => sum + p.w * p.h, 0);
      assert.equal(area, 24 * presets.ROW, id + ' leaves no hole');
    }
  }
});

test('a PC that lacks something loses the tile, not the place', () => {
  const gaming = presets.resolve('gaming', NONE);
  assert.deepEqual(gaming.tiles, ['perf', 'deck', 'media', 'chat'], 'Bit to talk to beside the game');
  assert.equal(gaming.hud, false);
  assert.ok(gaming.page.every((p) => p.type === 'widget'));
  const full = presets.resolve('gaming', ALL);
  assert.deepEqual(full.tiles, ['perf', 'deck', 'discord', 'media', 'chat']);
  assert.equal(full.hud, true);
  // Fans and power both missing: the place takes the weather.
  assert.deepEqual(presets.resolve('monitoring', NONE).tiles, ['system', 'weather', 'disk', 'chat']);
  assert.deepEqual(presets.resolve('monitoring', { can: {}, found: ['watts'] }).tiles, ['system', 'weather', 'power', 'disk', 'chat'], 'Energy alone would leave its column mostly empty');
});

// 25 Dec 2026, a first run on a Mac: the Energy tile opened on "No power readings available". A battery
// or a power mode is not a reading of watts.
test('a battery or a power mode does not bring the Energy tile: only watts really read do', () => {
  assert.deepEqual(presets.resolve('monitoring', { can: { powerStatus: true }, found: [] }).tiles, ['system', 'weather', 'disk', 'chat']);
});

test('the picture of a preset is the one of what this PC gets', () => {
  const picture = (id, facts) => presets.resolve(id, facts).picture;
  assert.equal(picture('monitoring', ALL), 'monitoring');
  assert.equal(picture('monitoring', { can: { fanControl: true }, found: [] }), 'monitoring', 'fans without watts');
  assert.equal(picture('monitoring', { can: {}, found: ['watts'] }), 'monitoring-weather', 'the weather leads, Energy is a tab');
  assert.equal(picture('monitoring', NONE), 'monitoring-weather');
  assert.deepEqual([picture('gaming', ALL), picture('gaming', NONE)], ['gaming', 'gaming-media'], 'no Discord in the picture of a PC without it');
  for (const id of presets.IDS.filter((p) => !['monitoring', 'gaming'].includes(p))) assert.equal(picture(id, NONE), id);
});

test('an unknown id is Essentials, and bad facts are no facts', () => {
  assert.equal(presets.resolve('nope', null).id, 'essentials');
  assert.deepEqual(presets.resolve('essentials', 'x').tiles, ['media', 'agenda', 'chat', 'system']);
  assert.equal(presets.advise(undefined), 'essentials');
});

test('the advice: a streamer app, then games, then OBS, then work, then a PC with fans to drive', () => {
  assert.equal(presets.advise({ can: { fanControl: true }, found: ['work', 'gaming', 'streaming'] }), 'gaming', 'OBS next to Steam: a player who records');
  assert.equal(presets.advise({ can: {}, found: ['work', 'gaming', 'streaming', 'streamer'] }), 'streaming', 'Streamlabs: someone who goes live');
  assert.equal(presets.advise({ can: {}, found: ['work', 'streaming'] }), 'streaming', 'OBS and no games');
  assert.equal(presets.advise({ can: {}, found: ['work', 'gaming'] }), 'gaming');
  assert.equal(presets.advise({ can: { fanControl: true }, found: ['work'] }), 'work');
  assert.equal(presets.advise({ can: { fanControl: true }, found: ['discord'] }), 'monitoring');
  assert.equal(presets.advise({ can: {}, found: ['work', 'code'] }), 'coding', 'an editor for code says more than an office app');
  assert.equal(presets.advise({ can: {}, found: ['work', 'code', 'gaming'] }), 'gaming');
  assert.equal(presets.advise(NONE), 'essentials');
});

test('a PC is offered the layouts it can have, the ones that suit it first', () => {
  const none = presets.offered(NONE);
  assert.deepEqual(none.slice(0, 4), ['essentials', 'gaming', 'monitoring', 'work']);
  assert.deepEqual(presets.IDS.filter((id) => !none.includes(id)), ['cooling', 'coding'], 'each is made around what this PC has not');
  const all = presets.offered(ALL);
  assert.deepEqual(all.slice(0, 4), ['gaming', 'coding', 'monitoring', 'essentials']);
  assert.deepEqual([...all].sort(), [...presets.IDS].sort(), 'every one, once');
  for (const facts of [ALL, NONE, null, { can: {}, found: ['streaming', 'work'] }]) assert.equal(presets.offered(facts)[0], presets.advise(facts), 'the advised one leads');
});

test('app names become signs, and what ships with the system says nothing', () => {
  assert.deepEqual(presets.signsOf(['OBS Studio (64bit)', 'Steam', 'Visual Studio Code', 'Discord']), ['streaming', 'gaming', 'work', 'code', 'discord']);
  assert.deepEqual(presets.signsOf(['Slack', 'Claude']), ['work'], 'an assistant anyone can have says nothing about code');
  assert.deepEqual(presets.signsOf(['Streamlabs Desktop']), ['streaming', 'streamer']);
  assert.deepEqual(presets.signsOf(['Xbox', 'Microsoft Teams', 'Outlook', 'Steam Deck Tools', 'Codec Pack', 'Discordia']), []);
  assert.deepEqual(presets.signsOf([null, 7, '  steam  ']), ['gaming']);
  assert.deepEqual(presets.signsOf('steam'), []);
});

test('the desktop widgets are layerPlace actions; the frame counter only shows in a game', () => {
  const spot = { surface: 'desktop', position: 'top-right', size: 'medium' };
  const actions = presets.deskActions(presets.resolve('gaming', ALL), spot);
  assert.deepEqual(actions.slice(0, 3), ['system', 'discord', 'media'].map((widget) => ({ type: 'layerPlace', widget, ...spot })), 'Discord too, where it is');
  assert.deepEqual(actions[3], { type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });
  assert.equal(presets.deskActions(presets.resolve('gaming', NONE), spot).length, 2);
});

test('the first page of a new layout takes the preset and survives the layout cleaner', () => {
  for (const [id, facts] of presets.IDS.flatMap((p) => [[p, ALL], [p, NONE]])) {
    const resolved = presets.resolve(id, facts);
    const layout = fresh();
    assert.equal(presets.firstPage(layout, resolved.page), true);
    const clean = normalizeDashboardLayout(structuredClone(layout));
    const pageId = clean.pages[0].id;
    const shown = Object.keys(clean.widgets).filter((w) => clean.widgets[w].visible && clean.widgets[w].page === pageId).sort();
    assert.deepEqual(shown, [...resolved.tiles].sort(), id + ': exactly its tiles show');
    for (const p of resolved.page) {
      if (p.type !== 'group') {
        const w = clean.widgets[p.widget];
        assert.deepEqual([w.x, w.y, w.w, w.h], [p.x, p.y, p.w, p.h], `${id}: ${p.widget} keeps its place`);
        continue;
      }
      const group = Object.values(clean.groups).find((g) => g.members.join() === p.members.join());
      assert.ok(group, `${id}: the ${p.members.join('/')} tabs exist`);
      assert.deepEqual([group.x, group.y, group.w, group.h, group.page], [p.x, p.y, p.w, p.h, pageId]);
    }
    const grouped = Object.values(clean.groups).flatMap((g) => g.members);
    assert.equal(new Set(grouped).size, grouped.length, id + ': no tile sits in two tab groups');
  }
});

test('firstPage leaves a layout alone when there is nothing to put', () => {
  const layout = fresh();
  const before = JSON.stringify(layout);
  assert.equal(presets.firstPage(layout, []), false);
  assert.equal(presets.firstPage(null, [{ type: 'widget', widget: 'system', x: 0, y: 0, w: 8, h: 8 }]), false);
  assert.equal(JSON.stringify(layout), before);
});

// The Gaming page's Deck is filled from the start: keys for what is pressed mid-game, each a
// real Deck action, titled in the person's language.
test('the Gaming page starts with a Deck of game keys, under the frame rate', () => {
  const g = presets.resolve('gaming', NONE);
  assert.equal(g.deck, 'gaming');
  const perf = g.page.find((p) => p.widget === 'perf');
  const deck = g.page.find((p) => p.widget === 'deck');
  assert.deepEqual([perf.x, perf.y, perf.w, perf.h], [0, 0, 8, 4]);
  assert.deepEqual([deck.x, deck.y, deck.w, deck.h], [0, 4, 8, 4], 'the Deck fills the column under it');
  assert.equal(presets.resolve('work', ALL).deck, null, 'no Deck, no keys');
});
