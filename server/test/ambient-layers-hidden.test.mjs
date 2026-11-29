import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'styles/backgroundfx.css'), 'utf8');

// An ambient layer that is switched off sits at opacity 0, and Chromium keeps
// rasterizing an opacity-0 layer it might fade in. The off aurora + grid alone
// held ~80 MB of tiles (system RAM on an iGPU; measured 27 Oct 2026). These
// rules are what let Chromium drop them, so a refactor that loses one brings
// the memory back with nothing on screen to show it.

const LAYERS = [
  ['#bg-aurora', 'body.aurora-on #bg-aurora'],
  ['#bg-grid', 'body.grid-on #bg-grid'],
  ['#bg-static', 'body[data-bg-static] #bg-static'],
  ['#custom-bg-layer', 'body.custom-bg-on #custom-bg-layer'],
];

const rule = (selectorRe) => {
  const m = css.match(new RegExp(`${selectorRe}[^{]*\\{([^}]*)\\}`));
  return m ? m[1] : '';
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('every ambient layer is hidden while off and shown while on', () => {
  const offBlock = rule(`${esc('#bg-aurora')},\\s*${esc('#bg-grid')},\\s*${esc('#bg-static')},\\s*${esc('#custom-bg-layer')}\\s*`);
  assert.match(offBlock, /visibility:\s*hidden/, 'the off state must be visibility: hidden');
  for (const [, on] of LAYERS) {
    assert.ok(css.includes(on), `missing on-state selector ${on}`);
  }
  const onBlock = rule(LAYERS.map(([, on]) => esc(on)).join(',\\s*'));
  assert.match(onBlock, /visibility:\s*visible/, 'the on state must be visibility: visible');
});

test('the fade-out still shows: visibility waits for the opacity transition', () => {
  // Hiding at once would cut the 0.45s fade to nothing; showing late would
  // swallow the fade-in. Off = delayed step, on = immediate step.
  const offBlock = rule(`${esc('#custom-bg-layer')}\\s*`);
  assert.ok(offBlock.length > 0);
  assert.match(css, /visibility 0s linear 0\.45s/, 'off state delays visibility by the fade length');
  assert.match(css, /transition: opacity 0\.45s ease, visibility 0s;/, 'on state flips visibility at once');
});

test('game mode and performance mode hide the layers the same way', () => {
  const game = rule(`body\\.game-mode #bg-aurora,\\s*body\\.game-mode #bg-grid\\s*`);
  assert.match(game, /opacity:\s*0/);
  assert.match(game, /visibility:\s*hidden/);
  assert.match(game, /visibility 0s linear 0\.45s/);
  const perf = rule(`body\\.perf-mode #bg-aurora,\\s*body\\.perf-mode #bg-grid,\\s*body\\.perf-mode #custom-bg-layer\\s*`);
  assert.match(perf, /opacity:\s*0/);
  assert.match(perf, /visibility:\s*hidden/);
});

// WebKit (the Mac and Linux app) holds one picture as large as the window for every full-screen box
// that gets a layer of its own, shown or not: 23 MB each on a retina laptop, 139 MB for the hidden
// grid (tools/perf/mac-webview-cost.swift, 29 Nov 2026). Nothing on screen shows these coming back.

const read = (p) => readFileSync(join(root, p), 'utf8');
const pause = read('styles/backgroundfx-pause.css');

test('no later rule takes the delayed hide away from a layer', () => {
  // `#bg-grid { transition: opacity 0.45s ease; }` further down the file won over the shared rule
  // and hid the layer at the first frame of its fade-out.
  for (const [name, text] of [['backgroundfx.css', css], ['backgroundfx-pause.css', pause]]) {
    assert.doesNotMatch(text, /transition:\s*opacity 0\.45s ease;/, `${name} cuts a layer's fade-out`);
  }
});

test('the grid\'s planes hold no picture while the grid is off', () => {
  const off = rule(`body:not\\(\\.grid-on\\) \\.grid-plane,\\s*body\\.game-mode \\.grid-plane,\\s*body\\.perf-mode \\.grid-plane\\s*`);
  assert.match(off, /height:\s*0;/, 'a plane with no height holds no picture');
  assert.match(off, /transition:\s*height 0s linear 0\.45s;/, 'the planes stay as they are while the grid fades out');
});

test('the AI ring is hidden at rest and asks for a layer only while it shows', () => {
  const ai = read('components/AIPanel/AIPanel.css');
  const block = (selectorRe) => (ai.match(new RegExp(`${selectorRe}\\s*\\{([^}]*)\\}`)) || [])[1] || '';
  const rest = block('\\.ai-siri-ring');
  assert.match(rest, /visibility:\s*hidden;/);
  assert.match(rest, /transition:\s*opacity \.6s ease, visibility 0s linear \.6s;/, 'the fade-out still shows');
  assert.doesNotMatch(rest, /will-change/, 'no layer while nobody sees it');
  const on = block('body\\.ai-open \\.ai-siri-ring,\\s*body\\.ai-active \\.ai-siri-ring,\\s*body\\.ai-listening \\.ai-siri-ring');
  assert.match(on, /visibility:\s*visible;/);
  assert.match(on, /transition:\s*opacity \.6s ease, visibility 0s;/, 'the fade-in is not swallowed');
  assert.match(on, /will-change:\s*transform;/);
});

test('the widgets window has no fixed box as large as the screen', () => {
  // A fixed root doubled the pictures every widgets window held (46 MB instead of 23 MB).
  const host = read('components/LayerHost/LayerHost.css');
  const layerRoot = (host.match(/\.layer-root\s*\{([^}]*)\}/) || [])[1] || '';
  assert.match(layerRoot, /position:\s*absolute;/);
  assert.match(layerRoot, /inset:\s*0;/);
  // What makes `absolute` cover the same area: a body that fills the window and never scrolls.
  assert.match(read('styles/global.css'), /body\s*\{[^}]*overflow:\s*hidden;[^}]*position:\s*relative;|body\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;/);
});
