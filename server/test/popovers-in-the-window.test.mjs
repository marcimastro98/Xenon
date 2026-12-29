import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';

// Floating menus stay inside the window, also under the interface scale (CSS zoom), where the trigger's rect
// (on-screen px) and the menu's own size (layout px) are different units.
//
// Two menus: the shared dropdown panel (custom-select.js) and the Deck's profile popover (deck/grid-fit.js).

const CS = readFileSync(new URL('../js/custom-select.js', import.meta.url), 'utf8');
const DECK = readFileSync(new URL('../js/deck/deck.js', import.meta.url), 'utf8');

test('every clamp in the dropdown reads that box', () => {
  const at = CS.indexOf('function positionPanel(');
  const body = CS.slice(at, CS.indexOf('\n  function open()', at));
  // The old code clamped against window.innerWidth/innerHeight directly.
  assert.doesNotMatch(body, /window\.innerWidth|window\.innerHeight/,
    'positionPanel must go through bounds(), so that every clamp has one box');
  assert.match(body, /const b = bounds\(\);/);
  // Top and bottom edges both come from the box.
  assert.match(body, /Math\.max\(b\.top \+ edge/);
  assert.match(body, /b\.top \+ b\.height - edge - h/);
});

test('the dropdown converts between layout and on-screen pixels', () => {
  // The page can be SCALED, so the trigger rect (on-screen) and scrollHeight
  // (layout) are different units. Mixing them silently mis-sizes the panel.
  const at = CS.indexOf('function positionPanel(');
  const body = CS.slice(at, CS.indexOf('\n  function open()', at));
  assert.match(body, /probe\.height \/ panel\.offsetHeight/, 'the ratio is measured, not read off a transform');
  assert.match(body, /\(panel\.scrollHeight \+ panel\.offsetHeight - panel\.clientHeight\) \* scale/,
    'the natural height, the panel border included, becomes on-screen pixels');
  assert.match(body, /maxHeight = Math\.ceil\(h \/ scale\) \+ 'px'/, 'and max-height goes back to layout pixels, rounded up');
  // The self-correcting second pass has to divide by it too, or it undershoots
  // by exactly the scale factor and never lands.
  assert.match(body, /\(wantLeft - got\.left\) \/ scale/);
  assert.match(body, /\(wantTop - got\.top\) \/ scale/);
});

test('with no scaling the dropdown behaves exactly as before', () => {
  const at = CS.indexOf('function positionPanel(');
  const body = CS.slice(at, CS.indexOf('\n  function open()', at));
  // scale falls back to 1 on a zero-height measurement, so dividing is always safe
  // and is a no-op at 100%.
  assert.match(body, /panel\.offsetHeight > 0 \? \(probe\.height \/ panel\.offsetHeight\) \|\| 1 : 1/);
});

test('the Deck profile popover clamps to the window in layout pixels', () => {
  const at = DECK.indexOf('function positionProfileMenu(');
  assert.ok(at > 0);
  const body = DECK.slice(at, DECK.indexOf('\n  }', at));
  assert.match(body, /__pageZoom/, 'the zoom conversion stays');
  assert.match(body, /roomW = window\.innerWidth \/ z;/);
  assert.match(body, /roomH = window\.innerHeight \/ z;/);
  // And the clamps must actually use them.
  assert.match(body, /Math\.min\(left, roomW - mw - margin\)/);
  assert.match(body, /top \+ mh > roomH - margin/);
});
