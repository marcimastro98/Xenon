import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// A loop with a smooth timing keeps the window presenting at the display's rate
// whatever its size. Measured on the top bar's colon at 240 Hz: 229 presents a
// second down to 22 once in steps, with the GPU process at about half the time.

test('the clock colon blinks in steps, never with a smooth loop', () => {
  const rule = read('components/Topbar/Topbar.css').match(/\n\.clock-sep \{[^}]*\}/)[0];
  assert.match(rule, /animation: clock-colon-blink 1s steps\(\d+, jump-none\) infinite;/);
});

// Every endless loop that is still smooth, and why it may be. A dot, a halo or a rim that stays lit
// for hours goes in steps instead of in here: ten changes a second look the same.
const SMOOTH = {
  'a scene or a moving part the person turned on': [
    'aurora-breathe', 'aurora-drift-1', 'aurora-drift-2', 'grid-ceil', 'grid-floor', 'comic-deck-halftone',
    'comic-deck-rays', 'deck-key-shift', 'tile-ov-float', 'tile-ov-pulse', 'tile-ov-spin', 'tile-ov-sway',
    'pf-drop-back', 'pf-drop-beat', 'pf-drop-front', 'pf-drop-turn', 'pf-eq', 'pf-pulse', 'pf-spin',
    'wxc-cloud-drift', 'wxc-float', 'wxc-fog-slide', 'wxc-rain-fall', 'wxc-ring-pulse', 'wxc-snow-fall',
    'ac-blink', 'xe-ticker-scroll', 'sdk-island-bar-pulse',
  ],
  'on screen for as long as something is loading, ringing, listening or being edited': [
    'ai-step-spin', 'call-pulse', 'cgal-shimmer', 'dc-wait', 'deck-add-pulse', 'deck-jiggle', 'diskw-clean-sweep',
    'phw-pulse', 'spot-pulse', 'vx-bar', 'xn-breathe', 'xn-edge-breathe', 'xn-pulse', 'xn-spin', 'xn-think-dot',
  ],
  'the small drawings of a guide that is open': [
    'fm-pop', 'fm-say', 'fm-snap', 'fm-word',
    'xm-demo-corners', 'xm-demo-cover', 'xm-demo-dot-a', 'xm-demo-dot-b', 'xm-demo-page-a', 'xm-demo-page-b',
    'xm-demo-press', 'xm-demo-roam', 'xm-demo-under',
  ],
  'one sweep, out of sight for three quarters of its cycle': ['xenon-shimmer'],
};

function smoothLoops() {
  const found = new Set();
  for (const folder of ['components', 'styles']) {
    for (const file of readdirSync(join(root, folder), { recursive: true })) {
      if (!String(file).endsWith('.css')) continue;
      const css = read(join(folder, String(file))).replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, value] of css.matchAll(/\banimation\s*:\s*([^;}]+)/g)) {
        for (const loop of value.split(/,(?![^(]*\))/)) {
          if (!/\binfinite\b/.test(loop) || /steps\(|step-(?:end|start)/.test(loop)) continue;
          const name = loop.trim().split(/\s+/)[0];
          if (/^[a-z][\w-]*$/.test(name)) found.add(name);
        }
      }
    }
  }
  return [...found].sort();
}

test('an endless loop is in steps, or listed here with the reason it is not', () => {
  assert.deepEqual(smoothLoops(), Object.values(SMOOTH).flat().sort());
});

test('every fan turns in steps of one length, small enough that the blades never seem to go back', () => {
  const window = {};
  vm.runInNewContext(read('js/fans-widget/readings.js'), { window });
  const { spinFor, BLADE_COUNT } = window.FansWidgetReadings;
  for (let ratio = 0; ratio <= 1; ratio += 0.05) {
    const { steps, duration } = spinFor(ratio);
    const perSecond = steps / parseFloat(duration);
    assert.ok([30, 60].some((rate) => Math.abs(perSecond - rate) < 0.05), `${perSecond} steps a second at ${ratio}`);
    assert.ok(360 / steps < 360 / BLADE_COUNT / 2, `${360 / steps} degrees a step at ${ratio}`);
  }
  assert.ok(parseFloat(spinFor(1).duration) < parseFloat(spinFor(0).duration), 'faster is still faster');
});
