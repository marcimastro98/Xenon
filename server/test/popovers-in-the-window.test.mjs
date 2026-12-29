import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

// Floating menus stay inside the window, also under the interface scale (CSS zoom), where the trigger's rect
// (on-screen px) and the menu's own size (layout px) are different units.
//
// Two menus: the shared dropdown panel (custom-select.js, placed with custom-select/float-box.js) and the Deck's
// profile popover (deck/grid-fit.js).

const CS = readFileSync(new URL('../js/custom-select.js', import.meta.url), 'utf8');
const FLOAT = (() => {
  const ctx = vm.createContext({ window: { innerWidth: 1000, innerHeight: 800 } });
  vm.runInContext(readFileSync(new URL('../js/custom-select/float-box.js', import.meta.url), 'utf8'), ctx);
  return ctx.window.FloatBox;
})();
const DECK = readFileSync(new URL('../js/deck/deck.js', import.meta.url), 'utf8');

test('every clamp in the dropdown reads that box', () => {
  const at = CS.indexOf('function positionPanel(');
  const body = CS.slice(at, CS.indexOf('\n  function open()', at));
  // The old code clamped against window.innerWidth/innerHeight directly.
  assert.doesNotMatch(body, /window\.innerWidth|window\.innerHeight/,
    'positionPanel must go through bounds(), so that every clamp has one box');
  assert.match(body, /const b = FloatBox\.bounds\(\);/);
  assert.deepEqual({ ...FLOAT.bounds() }, { left: 0, top: 0, width: 1000, height: 800 });
  // Top and bottom edges both come from the box.
  assert.match(body, /Math\.max\(b\.top \+ edge/);
  assert.match(body, /b\.top \+ b\.height - edge - h/);
});

test('the dropdown converts between layout and on-screen pixels', () => {
  // The page can be SCALED, so the trigger rect (on-screen) and scrollHeight
  // (layout) are different units. Mixing them silently mis-sizes the panel.
  const at = CS.indexOf('function positionPanel(');
  const body = CS.slice(at, CS.indexOf('\n  function open()', at));
  assert.match(body, /const scale = FloatBox\.scaleOf\(panel\);/);
  assert.equal(FLOAT.scaleOf({ offsetHeight: 200, getBoundingClientRect: () => ({ height: 250 }) }), 1.25,
    'the ratio is measured, not read off a transform');
  assert.match(body, /\(panel\.scrollHeight \+ panel\.offsetHeight - panel\.clientHeight\) \* scale/,
    'the natural height, the panel border included, becomes on-screen pixels');
  assert.match(body, /maxHeight = Math\.ceil\(h \/ scale\) \+ 'px'/, 'and max-height goes back to layout pixels, rounded up');
  assert.match(body, /FloatBox\.moveTo\(panel, wantLeft, wantTop, scale\);/);
});

test('under a scaled box the panel still lands where it was meant to', () => {
  // The self-correcting second pass has to divide by the scale too, or it undershoots by exactly that factor.
  const scale = 1.25, origin = { left: 40, top: 60 };
  const box = { style: {}, getBoundingClientRect: () => ({
    left: origin.left + parseFloat(box.style.left) * scale, top: origin.top + parseFloat(box.style.top) * scale,
  }) };
  FLOAT.moveTo(box, 300, 200, scale);
  const got = box.getBoundingClientRect();
  assert.ok(Math.abs(got.left - 300) < 0.01 && Math.abs(got.top - 200) < 0.01, JSON.stringify(got));
});

test('with no scaling, or a box not measured yet, the ratio is 1', () => {
  assert.equal(FLOAT.scaleOf({ offsetHeight: 200, getBoundingClientRect: () => ({ height: 200 }) }), 1);
  assert.equal(FLOAT.scaleOf({ offsetHeight: 0, getBoundingClientRect: () => ({ height: 0 }) }), 1);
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
