// The style window offers only what does something, and a tile's decorations stay on it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { DEFAULT_TILES, didNothing, NOT_IN_A_PICTURE, parseArgs } from '../../tools/fit-check/tile-style.mjs';

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const Light = require('../js/look/tile-decor-light.js');
const Model = require('../js/look/tile-style-decor-model.js');
const { TILE_DECOR_LOOKS, TILE_DECOR_FRAMES } = require('../js/look/tile-decor-presets.js');

// A tile of one node whose colour follows the style's text colour, and nothing else.
function probeOn({ frame = false } = {}) {
  let painted = {};
  const classes = new Set();
  const node = { getBoundingClientRect: () => ({ width: 10, height: 10 }) };
  const tile = Object.assign({
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    querySelector: () => (frame ? {} : null),
    querySelectorAll: () => [node],
  }, node);
  const box = {
    window: {},
    DashboardInstances: { normalizeTileStyle: (s) => s },
    applyTileStyle: (_el, style) => { painted = style; },
    getComputedStyle: (_n, pseudo) => ({ content: pseudo ? 'none' : 'normal', getPropertyValue: (p) => (p === 'color' ? painted.text || 'theme' : '') }),
  };
  vm.runInNewContext(read('../js/look/tile-style-probe.js'), box);
  return { probe: box.window.TileStyleProbe.probeFor(tile, () => ({ mode: 'custom' })), painted: () => painted, classes };
}

test('the probe tells a setting that acts from one that does not, and leaves no trace', () => {
  const { probe, painted, classes } = probeOn();
  assert.equal(probe.acts({ text: '#ff00aa' }), true);
  assert.equal(probe.acts({ successColor: '#ff00aa' }), false);
  assert.deepEqual({ ...painted() }, { mode: 'custom' }, 'the tile keeps the style it had');
  assert.equal(classes.size, 0, 'transitions come back');
});

test('a widget in a frame of its own cannot be measured, so nothing is hidden from it', () => {
  assert.equal(probeOn({ frame: true }).probe.acts({ successColor: '#ff00aa' }), true);
});

test('what a look puts behind the content comes over it on a tile that would hide it', () => {
  const night = TILE_DECOR_LOOKS.find((look) => look.id === 'night-sky');
  const work = Model.applyLook(Model.decorWorkingCopy(null), night);
  assert.ok(work.overlays.some((ov) => ov.layer === 'behind'));
  Model.raise(work);
  assert.ok(work.overlays.every((ov) => ov.layer === 'above'));
  assert.equal(work.pattern.layer, 'above');
  const empty = Model.decorWorkingCopy(null);
  Model.raise(empty);
  assert.deepEqual(empty, Model.decorWorkingCopy(null), 'an empty decor stays the empty decor');
});

test('a glow is light falling off, never one flat band of colour', () => {
  assert.equal(Light.innerGlowShadow(20, 'red').split('inset').length - 1, 3);
  assert.match(Light.artGlowFilter(12, 'red'), /^drop-shadow\(.*\) drop-shadow\(.*\)$/);
});

test('the content steps clear of a wide or rich frame, never of a plain one', () => {
  assert.equal(Light.frameStep(16), 0);
  assert.equal(Light.frameStep(10), 0);
  assert.equal(Light.frameStep(16, 8), 8);
  assert.ok(Light.frameStep(40) >= 15, 'a frame 40 wide draws its lines 25px in, the widget keeps 14px clear itself');
});

test('no skin gives a tile a radius without its unit, which would break the edge bar', () => {
  assert.doesNotMatch(read('../styles/themes-retro.css'), /--radius[a-z-]*: 0;/);
});

test('outlined and soft controls write in the readable accent', () => {
  const { resolveTileControls } = require('../js/look/tile-controls.js');
  assert.match(resolveTileControls({ variant: 'outline' }).vars['--tb-text'], /--accent-ink/);
  assert.match(resolveTileControls({ variant: 'soft' }).vars['--tb-text'], /--accent-ink/);
  assert.equal(resolveTileControls({ variant: 'outline', bg: '#112233' }).vars['--tb-text'], '#112233');
});

test('Escape goes through the style window one step at a time', () => {
  assert.match(read('../js/look/tile-style-editor.js'), /onEscape = \(\) => \(!!overlayEl && window\.TileStylePages\.back\(overlayEl\)\) \|\| close\(\)/);
});

test('a frame never takes the safe margin of a shaped tile', () => {
  const css = read('../components/DashboardGrid/DashboardGrid.css');
  const rules = css.match(/^.*\[data-tile-frame-step\].*\{/gm);
  assert.ok(rules.length > 0);
  rules.forEach((rule) => assert.match(rule, /:not\(\[data-tile-shape\]\)/));
});

test('every frame says the colour it is drawn in', () => {
  TILE_DECOR_FRAMES.forEach((frame) => { assert.match(frame.ink || '', /^(text|#[0-9a-f]{6})$/, frame.id); });
});

test('the window loads its pages before the shell that mounts them', () => {
  const html = read('../index.html');
  const at = (file) => html.indexOf(`js/look/${file}.js"`);
  ['tile-style-probe', 'tile-style-pages', 'tile-style-work', 'tile-style-colors-pane', 'tile-style-shape-pane'].forEach((file) => {
    assert.ok(at(file) > 0, file);
  });
  assert.ok(at('tile-decor-light') < at('tile-decor-layers'), 'the light comes before the layers that use it');
});

test('the settings check reads its arguments and knows what a picture cannot show', () => {
  assert.deepEqual(parseArgs(['tasks,deck', '--look=glass', '--light']), { tiles: ['tasks', 'deck'], look: 'glass', light: true, phone: false });
  assert.deepEqual(parseArgs([]).tiles, DEFAULT_TILES);
  assert.equal(didNothing(0.01, 0), true);
  assert.equal(didNothing(0.3, 0.28), true, 'a widget that moves by itself proves nothing');
  assert.equal(didNothing(0.5, 0.01), false);
  const en = read('../js/i18n/en.js');
  NOT_IN_A_PICTURE.forEach((label) => { assert.ok(en.includes(`'${label}'`), label); });
});
