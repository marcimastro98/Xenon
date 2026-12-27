// The panels a page opens over its chat, drawn inside a small tile (js/browser-tile/pieces.js): where each
// goes, and which part of the page a finger on it touches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/browser-tile/pieces.js', import.meta.url), 'utf8');
const SPACE = { w: 525, h: 618 };
const VIEW = { scale: 1, x: 375, y: 82 };            // the chat of a Discord page 900 by 700
const MAIN = { x: 375, y: 82, w: 525, h: 618 };
const PAGE = { w: 900, h: 700, main: MAIN };

function tile({ zoom = 1 } = {}) {
  const drew = [];
  const element = () => ({ style: {}, addEventListener(name, fn) { this[name] = fn; }, remove() { this.gone = true; }, getContext: () => ({ drawImage: (...a) => drew.push(a.slice(1)) }) });
  const stage = { kids: [], currentCSSZoom: zoom, append(el) { this.kids.push(el); }, getBoundingClientRect: () => ({ left: 100, top: 50 }) };
  const window = {};
  vm.runInNewContext(CODE, { window, document: { createElement: element }, Math, Object });
  const p = { stage, drew, outside: 0 };
  Object.assign(p, window.BrowserTilePieces(stage, { width: 1800, height: 1400 }, () => { p.outside += 1; }));
  p.shade = stage.kids[0];
  p.panels = () => stage.kids.slice(1).filter((el) => !el.gone);
  return p;
}
const at = (type, x, y) => ({ type, clientX: 100 + x, clientY: 50 + y });

test('a panel that starts outside the chat is moved inside, whole, and nothing else is drawn', () => {
  const p = tile();
  p.draw(SPACE, VIEW, { ...PAGE, open: [{ x: 100, y: 140, w: 498, h: 486 }] });
  assert.equal(p.panels().length, 1);
  assert.equal(p.panels()[0].style.transform, 'translate(0px, 58px)');
  assert.deepEqual(p.drew, [[200, 280, 996, 972, 0, 0, 996, 972]], 'at the pixels of the picture');
  assert.equal(p.shade.hidden, true);
});

test('a panel already inside the chat is left as the page draws it', () => {
  const p = tile();
  p.draw(SPACE, VIEW, { ...PAGE, open: [{ x: 390, y: 140, w: 300, h: 400 }] });
  assert.equal(p.panels().length, 0);
  assert.equal(p.pageRect(at('pointerdown', 50, 100), PAGE), null);
});

test('a panel larger than the tile is drawn smaller, over a shade that closes it', () => {
  const p = tile();
  const small = { w: 300, h: 250 };
  p.draw(small, { scale: 300 / 420, x: 375, y: 82 }, { ...PAGE, open: [{ x: 100, y: 140, w: 498, h: 486 }] });
  const { width, height } = p.panels()[0].style;
  assert.ok(parseFloat(width) <= 300.01 && parseFloat(height) <= 250.01, `${width} by ${height}`);
  assert.equal(p.shade.hidden, false);
  assert.match(p.shade.style.clipPath, /^polygon\(evenodd, .*0 0, [\d.]+px 0px, /, 'the panel itself is not under the shade');
  p.shade.pointerdown({ preventDefault() {} });
  assert.equal(p.outside, 1);
});

for (const zoom of [1, 1.25]) {
  test(`a finger on a moved panel touches the same thing in the page, with the dashboard at ${zoom}`, () => {
    const p = tile({ zoom });
    p.draw(SPACE, VIEW, { ...PAGE, open: [{ x: 100, y: 140, w: 498, h: 486 }] });
    const e = at('pointermove', 30 * zoom, 100 * zoom);       // 30, 42 inside the panel
    const rect = p.pageRect(e, PAGE);
    assert.ok(Math.abs((e.clientX - rect.left) / rect.width * PAGE.w - 130) < 0.01);
    assert.ok(Math.abs((e.clientY - rect.top) / rect.height * PAGE.h - 182) < 0.01);
  });
}

test('what a press began on is followed until it is let go', () => {
  const p = tile();
  p.draw(SPACE, VIEW, { ...PAGE, open: [{ x: 100, y: 140, w: 498, h: 486 }] });
  assert.ok(p.pageRect(at('pointerdown', 30, 100), PAGE));
  assert.ok(p.pageRect(at('pointermove', 520, 20), PAGE), 'dragged out of the panel');
  assert.ok(p.pageRect(at('pointerup', 520, 20), PAGE));
  assert.equal(p.pageRect(at('pointermove', 520, 20), PAGE), null);
});

test('a closed panel leaves', () => {
  const p = tile();
  p.draw(SPACE, VIEW, { ...PAGE, open: [{ x: 100, y: 140, w: 498, h: 486 }] });
  p.draw(SPACE, VIEW, { ...PAGE, open: [] });
  assert.equal(p.panels().length, 0);
});
