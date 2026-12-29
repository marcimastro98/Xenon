// The honeycomb outside the dashboard (js/comb/comb-desk.js) and Bit's two ways to make one:
// honeycomb_page for a page, place_widget for the screen. What is asked is what is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LayersModel = require('../js/layers/layers-model.js');
const LayerTiles = require('../js/layers/layer-tiles.js');
const LayerSee = require('../js/layers/layer-see.js');
const { IDS } = require('../js/comb/comb-faces.js');
const { validateAction } = require('../js/deck/deck-actions.js');
const { createCapabilities, aiFunctions, aiAction } = require('../capabilities/index.js');
const { requestMiss, parseFaces } = require('../comb/tool.js');
const { isComb, facesRow, piecesRow } = require('../menu/menu-comb.js');
const { appearanceAiFunctions } = require('../ai/core-tools-appearance.js');

function screen(tiles = ['weather', 'comb']) {
  const state = { layers: undefined };
  const layers = {
    get: () => state.layers,
    catalog: async () => ({ tiles, packages: [] }),
    update: async (fn) => { const r = fn(state.layers); if (r && !r.error) state.layers = r.layers; return r; },
  };
  const caps = createCapabilities({ layers, layersHost: { available: () => true } });
  return { run: (action) => caps.run(validateAction(action)),   // as actions/registry.js does
    widgets: () => LayersModel.normalize(state.layers).widgets };
}

test('every hexagon a new honeycomb starts with exists', () => {
  assert.deepEqual(LayerTiles.COMB_FACES.filter((face) => !IDS.includes(face)), []);
});

test('Bit places a honeycomb with the hexagons that were asked, in that order', async () => {
  const pc = screen();
  const action = aiAction('place_widget', { widget: 'comb', surface: 'desktop', hexagons: 'music, CPU,gpu' });
  const res = await pc.run(action);
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.deepEqual(pc.widgets()[0].faces, ['music', 'cpu', 'gpu']);
  assert.deepEqual(res.placed.hexagons, ['music', 'cpu', 'gpu'], 'Bit is told what it shows');
});

test('a honeycomb nobody chose for has seven, a wrong name places nothing', async () => {
  const pc = screen();
  await pc.run({ type: 'layerPlace', widget: 'comb', ...LayerSee.firstFor('comb') });
  assert.deepEqual(pc.widgets()[0].faces, LayerTiles.COMB_FACES);
  assert.equal(pc.widgets()[0].surface, 'desktop');
  const res = await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'cpu,unicorn' });
  assert.equal(res.error, 'unknown_hexagon');
  assert.deepEqual(res.hexagons, IDS);
  assert.equal(pc.widgets().length, 1);
});

test('the menu turns one hexagon on or off and leaves the box where it is', async () => {
  const pc = screen();
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'cpu,gpu' });
  const [before] = pc.widgets();
  assert.equal(isComb(before), true);
  const item = (w, face) => facesRow((x) => x, w).groups.flatMap((g) => g.items).find((i) => i.id === 'face-' + face);
  assert.equal(facesRow((x) => x, before).groups.flatMap((g) => g.items).length, IDS.length);
  assert.equal(item(before, 'weather').on, false);
  await pc.run(item(before, 'weather').acts.on.run);
  await pc.run(item(pc.widgets()[0], 'cpu').acts.off.run);
  assert.deepEqual(pc.widgets()[0].faces, ['gpu', 'weather']);
  assert.deepEqual(pc.widgets()[0].rect, before.rect);
});

test('asked again with more hexagons, the one there grows instead of a second one', async () => {
  const pc = screen();
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'cpu,gpu' });
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'cpu,gpu,timer' });
  assert.deepEqual(pc.widgets().map((w) => w.faces), [['cpu', 'gpu', 'timer']]);
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'music' });
  assert.equal(pc.widgets().length, 2, 'other hexagons are another honeycomb');
});

test('the last hexagon stays', async () => {
  const pc = screen();
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'clock' });
  const row = facesRow((x) => x, pc.widgets()[0]).groups.flatMap((g) => g.items).find((i) => i.id === 'face-clock');
  await pc.run(row.acts.off.run);
  assert.deepEqual(pc.widgets()[0].faces, ['clock']);
});

test('only a honeycomb takes hexagons', async () => {
  const pc = screen();
  await pc.run({ type: 'layerPlace', widget: 'weather' });
  assert.equal((await pc.run({ type: 'layerMove', target: 'weather', hexagons: 'cpu' })).error, 'not_a_honeycomb');
  assert.equal(pc.widgets()[0].faces, undefined);
});

test('faces saved by hand are cleaned, never lost', () => {
  const [w] = LayersModel.normalize({ enabled: true, widgets: [{ id: 'lw_abc123', kind: 'tile', widget: 'comb', surface: 'desktop', rect: { x: 0, y: 0, w: 0.3, h: 0.4 }, faces: ['cpu', 'cpu', '<b>', 7, 'gpu'] }] }).widgets;
  assert.deepEqual(w.faces, ['cpu', 'gpu']);
});

test('honeycomb_page is offered with the hexagons that exist, and checked before "done"', () => {
  const tool = appearanceAiFunctions().find((f) => f.name === 'honeycomb_page');
  assert.deepEqual([...tool.parameters.properties.hexagons.items.enum].sort(), [...IDS].sort());
  const words = aiFunctions({ layers: true }).find((f) => f.name === 'place_widget').parameters.properties.hexagons.description;
  for (const face of IDS) assert.ok(words.includes(face), face);
  assert.equal(requestMiss({}), null);
  assert.equal(requestMiss({ hexagons: ['cpu', 'music'] }), null);
  assert.equal(requestMiss({ hexagons: ['unicorn'] }).error, 'unknown_hexagon');
  assert.equal(parseFaces(''), undefined);
  assert.deepEqual(parseFaces('cpu,,'), ['cpu']);
});

test('circles: asked by Bit or chosen in the menu, kept, and given back', async () => {
  const pc = screen();
  const res = await pc.run(aiAction('place_widget', { widget: 'comb', hexagons: 'volume', pieces: 'circles' }));
  assert.equal(res.placed.pieces, 'circles', JSON.stringify(res));
  assert.equal(pc.widgets()[0].pieces, 'circles');
  await pc.run({ type: 'layerMove', target: 'comb', hexagons: 'volume,lights' });
  assert.deepEqual([pc.widgets()[0].pieces, pc.widgets()[0].faces], ['circles', ['volume', 'lights']], 'another one keeps the shape');
  await pc.run({ type: 'layerPlace', widget: 'comb', hexagons: 'volume,lights', pieces: 'circles' });
  assert.equal(pc.widgets().length, 1, 'placed again as it is: still one');
  const row = piecesRow((x) => x, pc.widgets()[0]);
  assert.equal(row.value, 'circles');
  await pc.run(row.options.find((o) => o.value === 'hexagons').act.run);
  assert.equal(pc.widgets()[0].pieces, undefined);
  await pc.run({ type: 'layerPlace', widget: 'weather' });
  assert.equal((await pc.run({ type: 'layerMove', target: 'weather', pieces: 'circles' })).error, 'not_a_honeycomb');
});

test('something to wear goes on the widget that is there, never on a second one', async () => {
  const pc = screen();
  await pc.run(aiAction('place_widget', { widget: 'weather', surface: 'desktop' }));
  await pc.run(aiAction('place_widget', { widget: 'weather', surface: 'desktop', wear: 'rain' }));
  assert.deepEqual(pc.widgets().map((w) => w.wear), ['rain']);
  const moved = await pc.run(aiAction('move_layer_widget', { target: 'weather', wear: 'heat' }));
  assert.equal(moved.widget?.wears, 'heat', JSON.stringify(moved));
  await pc.run(aiAction('place_widget', { widget: 'weather', surface: 'desktop', wear: 'none' }));
  assert.deepEqual(pc.widgets().map((w) => 'wear' in w), [false]);
});
