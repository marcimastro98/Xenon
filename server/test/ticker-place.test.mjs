// Where the scrolling news bar sits decides where the clock capsule and the notifications start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function page() {
  const classes = new Set();
  const element = () => ({
    style: { setProperty() {} }, classList: { add() {}, remove() {} }, children: [], append() {}, appendChild() {},
    replaceChildren() {}, setAttribute() {}, addEventListener() {}, getBoundingClientRect: () => ({ width: 100 }), cloneNode: element, remove() {},
  });
  const body = {
    dataset: {}, appendChild() {},
    classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } },
  };
  let reflows = 0;
  const window = { TopbarMinimal: { reflowIsland: () => { reflows += 1; } } };
  const context = { window, hubSettings: {}, document: { body, createElement: element }, requestAnimationFrame: (fn) => fn(), t: (_k, en) => en };
  vm.runInNewContext(read('../js/ticker/ticker.js'), context);
  return {
    classes, reflows: () => reflows,
    set(ticker) { context.hubSettings.ticker = ticker; window.Ticker.apply(); },
  };
}

test('the tiles make room for the clock again only when the bar comes to the top or leaves it', () => {
  const p = page();
  p.set({ enabled: true, position: 'bottom' });
  assert.deepEqual([...p.classes].sort(), ['xe-has-ticker', 'xe-ticker-bottom']);
  assert.equal(p.reflows(), 0);
  p.set({ enabled: true, position: 'top' });
  assert.deepEqual([...p.classes].sort(), ['xe-has-ticker', 'xe-ticker-top']);
  p.set({ enabled: true, position: 'top' });
  assert.equal(p.reflows(), 1);
  p.set({ enabled: false });
  assert.deepEqual([...p.classes], []);
  assert.equal(p.reflows(), 2);
});

test('everything fixed to the top starts under the bar', () => {
  assert.match(read('../components/Ticker/Ticker.css'), /body\.xe-has-ticker\.xe-ticker-top \{ --xe-ticker-top: var\(--xe-ticker-h\); \}/);
  const at = [['TopbarMinimal/TopbarMinimal.css', '9px', 3], ['Toast/Toast.css', '9px', 1],
    ['Toast/Toast.css', '74px', 1], ['Topbar/TopbarLook.css', '74px', 1], ['BitMessage/BitMessage.css', '65px', 1], ['BitMessage/BitMessage.css', '76px', 1]];
  for (const [file, px, times] of at) {
    const css = read(`../components/${file}`);
    assert.equal(css.split(`calc(${px} + var(--xe-ticker-top, 0px))`).length - 1, times, `${file} ${px}`);
  }
});
