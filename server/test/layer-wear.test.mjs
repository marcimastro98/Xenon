// What a widget on the screen can wear: saved, asked for by Bit or the menu, and the files a light page needs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const Layers = require('../js/layers/layers-model.js');
const LayerTiles = require('../js/layers/layer-tiles.js');
const { TILE_DECOR_LOOKS } = require('../js/look/tile-decor-presets.js');
const { tuneRows } = require('../menu/menu-tune.js');
const { compose } = require('../layers/layer-page.js');
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const placed = (over) => Layers.normalize({ enabled: true, widgets: [{ id: 'lw_abcd', kind: 'tile', widget: 'weather', surface: 'desktop', rect: { x: 0, y: 0, w: 0.3, h: 0.3 }, ...over }] });

test('it is kept when it is one of the three, and taken off again', () => {
  for (const wear of Object.keys(LayerTiles.WEARS)) assert.equal(placed({ wear }).widgets[0].wear, wear);
  for (const wear of ['snow', 'toString', '', 3, null]) assert.equal('wear' in placed({ wear }).widgets[0], false, String(wear));
  const { layers } = Layers.updateWidget(placed({ wear: 'rain' }), 'lw_abcd', { wear: 'none' });
  assert.equal('wear' in layers.widgets[0], false);
  assert.equal(Layers.addWidget(placed({}), { kind: 'tile', widget: 'timer', wear: 'timer' }).widget.wear, 'timer');
});

test('each one is a ready look of the dashboard', () => {
  for (const id of Object.values(LayerTiles.WEARS)) assert.ok(TILE_DECOR_LOOKS.some((look) => look.id === id), id);
});

test('a light page takes the drawing code along only when something is worn', () => {
  assert.deepEqual(Layers.liteTilesFor(placed({}), 'desktop:'), ['weather']);
  assert.deepEqual(Layers.liteTilesFor(placed({ wear: 'rain' }), 'desktop:'), ['wear', 'weather']);
  const html = compose(read('../layer-lite.html'), ['wear']);
  assert.match(html, /data-layer-tiles="wear"/);
  for (const file of [...LayerTiles.filesOf('wear').js, ...LayerTiles.filesOf('wear').css]) {
    assert.ok(existsSync(new URL('../' + file, import.meta.url)), file);
    assert.ok(html.includes(`"${file}"`), file);
  }
});

test('the menu offers it on a widget with a panel, and says what it wears', () => {
  const rows = (over) => { const layers = placed(over); return tuneRows(layers.widgets[0], { layers, monitors: [] }); };
  const row = rows({ wear: 'rain' }).find((r) => r.id === 'lw_abcd:wear');
  assert.equal(row.value, 'rain');
  assert.equal(row.options.length, 4);
  assert.equal(rows({ bare: true }).some((r) => r.id === 'lw_abcd:wear'), false, 'without its panel there is no edge');
  assert.equal(rows({ widget: 'comb' }).some((r) => r.id === 'lw_abcd:wear'), false, 'a honeycomb has its own edges');
});

test('the umbrella hangs from the top edge: a place in percent covered the words of a tall widget', () => {
  const { overlays } = TILE_DECOR_LOOKS.find((look) => look.id === 'rain-umbrella').decor;
  assert.deepEqual([overlays[0].anchor, overlays[0].y], ['top', undefined]);
});
