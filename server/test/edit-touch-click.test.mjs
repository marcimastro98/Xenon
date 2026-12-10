// A tap on a button inside a tile works in Customize on a touchscreen (Discord beta, a Steam
// Deck: "none of the card buttons work"). GridStack cancelled the touch on the tile, so the
// engine sent no click, and the refused touch left its flag set so later tile drags died.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const SRC_URL = new URL('../js/grid/edit-touch-click.js', import.meta.url);
const SRC = readFileSync(SRC_URL, 'utf8');
const { keepFromGrid } = require('../js/grid/edit-touch-click.js');

// An element knows which of the asked selectors it sits inside.
class Element {
  constructor(inside = []) { this.inside = inside; }
  closest(sel) { return this.inside.includes(sel) ? new Element(this.inside.filter((s) => s !== sel)) : null; }
}
const inTileButton = () => new Element(['button', '.grid-stack-item-content']);

test('a touch on a button inside a tile is kept from GridStack while editing', () => {
  assert.equal(keepFromGrid(inTileButton(), true), true);
});

test('everything else still reaches GridStack', () => {
  assert.equal(keepFromGrid(inTileButton(), false), false, 'not editing');
  assert.equal(keepFromGrid(new Element(['.grid-stack-item-content']), true), false, 'the tile itself: the drag starts there');
  assert.equal(keepFromGrid(new Element(['button']), true), false, 'a button outside the tiles');
  assert.equal(keepFromGrid(null, true), false);
});

function rig(editing) {
  const listeners = [];
  const ctx = {
    Element,
    window: { addEventListener: (type, fn, opts) => listeners.push({ type, fn, opts }) },
    document: { body: { classList: { contains: (c) => c === 'layout-editing' && editing } } },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  const touch = (target) => {
    const ev = { target, stopped: false, stopPropagation() { this.stopped = true; } };
    for (const l of listeners) if (l.type === 'touchstart') l.fn(ev);
    return ev;
  };
  return { listeners, touch };
}

test('the page listens in the capture phase, before the tile, and never cancels the touch', () => {
  const { listeners } = rig(true);
  assert.deepEqual(listeners.map((l) => l.type), ['touchstart']);
  assert.equal(listeners[0].opts.capture, true);
  assert.equal(listeners[0].opts.passive, true, 'passive: the engine still turns the tap into a click');
});

test('the touch stops before GridStack only on a button in a tile being edited', () => {
  assert.equal(rig(true).touch(inTileButton()).stopped, true);
  assert.equal(rig(false).touch(inTileButton()).stopped, false);
  assert.equal(rig(true).touch(new Element(['.grid-stack-item-content'])).stopped, false);
});

test('the page loads it', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="js\/grid\/edit-touch-click\.js"><\/script>/);
});
