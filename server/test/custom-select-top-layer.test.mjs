// A dropdown is never cut by what is around it. December 2026, the Deck's new key window: the list of fan
// modes ended after two rows. Its pane fades at the end with a mask, and a mask cuts a fixed box too, as do
// a filter, a transform and the glass of a tile. In the top layer none of them reaches the list.
// tools/fit-check/lists.mjs opens every list of the app in a browser; this holds the reason in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const FLOAT = read('../js/custom-select/float-box.js');
const CS = read('../js/custom-select.js');

/** The one dropdown of a small fake page. `popovers: false` is Safari before 17. */
function dropdown({ popovers = true } = {}) {
  const made = [];
  class El {
    constructor(tag) {
      Object.assign(this, { tagName: tag.toUpperCase(), attrs: {}, children: [], dataset: {}, style: {}, on: {}, hidden: false, shownOnTop: false, offsetHeight: 100, offsetWidth: 100, scrollHeight: 100, clientHeight: 100 });
      this.classList = { set: new Set(), add: (c) => this.classList.set.add(c), remove: (c) => this.classList.set.delete(c), contains: (c) => this.classList.set.has(c), toggle() {} };
      if (popovers) {
        this.showPopover = () => { assert.equal(this.hidden, false, 'a hidden box cannot be shown on top'); this.shownOnTop = true; };
        this.hidePopover = () => { assert.ok(this.shownOnTop, 'hiding what is not shown throws'); this.shownOnTop = false; };
      }
      made.push(this);
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k] ?? null; }
    hasAttribute(k) { return k in this.attrs; }
    appendChild(n) { this.children.push(n); return n; }
    insertAdjacentElement(_, n) { return n; }
    addEventListener(type, fn) { this.on[type] = fn; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    closest() { return null; }
    matches(sel) { assert.ok(popovers, 'an unknown selector throws in an old browser'); return sel === ':popover-open' && this.shownOnTop; }
    getBoundingClientRect() { return { left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 100 }; }
  }
  const select = new El('select');
  Object.assign(select, { options: [], value: '' });
  const ctx = vm.createContext({
    document: { createElement: (tag) => new El(tag), querySelectorAll: () => [], addEventListener() {}, documentElement: { classList: { contains: () => false } } },
    window: { innerWidth: 1000, innerHeight: 800, addEventListener() {} }, MutationObserver: class { observe() {} },
  });
  vm.runInContext(`${FLOAT}\nvar FloatBox = window.FloatBox;\n${CS}`, ctx);
  ctx.initCustomSelect(select);
  return { panel: made.find((n) => n.className === 'cs-panel'), press: () => made.find((n) => n.className === 'cs-trigger').on.click({ stopPropagation() {}, preventDefault() {} }) };
}

test('a list opens in the top layer and leaves it when it closes', () => {
  const { panel, press } = dropdown();
  press();
  assert.equal(panel.attrs.popover, 'manual', 'closing.js closes it, not the browser');
  assert.deepEqual([panel.hidden, panel.shownOnTop], [false, true]);
  press();
  assert.deepEqual([panel.hidden, panel.shownOnTop], [true, false]);
});

test('with no popovers the list still opens and closes, as a fixed box', () => {
  const { panel, press } = dropdown({ popovers: false });
  press();
  assert.deepEqual([panel.hidden, panel.style.position], [false, 'fixed']);
  assert.ok(!('popover' in panel.attrs));
  press();
  assert.equal(panel.hidden, true);
});

/** FloatBox.beside on a page of 1000 x 800: a menu of 200 x 100 and a control where asked. `frame` is the next one drawn. */
function beside(control, options, open = (floats, box, btn) => floats.beside(box, btn, options)) {
  let next = null;
  const presses = new Set();
  const window = { innerWidth: 1000, innerHeight: 800 };
  vm.runInNewContext(FLOAT, { window, requestAnimationFrame: (fn) => { next = fn; return 1; }, cancelAnimationFrame: () => { next = null; }, getComputedStyle: (el) => el.style, document: { documentElement: { classList: { contains: () => false } }, addEventListener: (_, fn) => presses.add(fn), removeEventListener: (_, fn) => presses.delete(fn) } });
  const box = { isConnected: true, childElementCount: 2, replaceChildren() { this.childElementCount = 0; }, contains: (el) => el === box, scrollIntoView() { this.inView = true; }, style: {}, offsetWidth: 200, offsetHeight: 100, getBoundingClientRect() { return { height: 100, left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0 }; } };
  const btn = { at: control, contains: (el) => el === btn, getBoundingClientRect() { return this.at; } };
  open(window.FloatBox, box, btn);
  return { box, btn, press: (target) => [...presses].forEach((fn) => fn({ target })), frame: () => next(), waiting: () => next !== null, drop: () => window.FloatBox.drop(box) };
}
const at = (left, top) => ({ left, top, width: 40, right: left + 40, bottom: top + 40 });

test('a small menu opens above its button, below when only there it fits, and never past the window', () => {
  assert.deepEqual([beside(at(300, 400)).box.style.left, beside(at(300, 400)).box.style.top], ['300px', '294px']);
  assert.equal(beside(at(300, 20)).box.style.top, '66px', 'no room above: under the button');
  assert.equal(beside(at(300, 400), { atEnd: true }).box.style.left, '140px', 'its end under the end of the button');
  assert.equal(beside(at(950, 400)).box.style.left, '792px');
  assert.equal(beside(at(2, 400), { atEnd: true }).box.style.left, '8px');
});

// Seen on a 390 px phone: a touch on the paper clip gives the chat the whole screen, and the menu stayed
// where the clip had been.
test('a small menu follows its button, until it is closed or taken off the page', () => {
  const m = beside(at(300, 400));
  m.btn.at = at(100, 700);
  m.frame();
  assert.deepEqual([m.box.style.left, m.box.style.top], ['100px', '594px']);
  m.drop();
  assert.equal(m.waiting(), false);
  const gone = beside(at(300, 400));
  gone.box.isConnected = false;
  gone.frame();
  assert.equal(gone.waiting(), false);
});

// Seen in a stocks tile of the least size: the rows a search found were cut by the edge of the tile.
test('the rows of a search open under the field, as wide as it, and a press elsewhere empties them', () => {
  const field = { left: 300, top: 400, width: 260, right: 560, bottom: 440 };
  const m = beside(field, {}, (floats, box, btn) => floats.results(box, btn));
  assert.deepEqual([m.box.style.width, m.box.style.left, m.box.style.top], ['260px', '300px', '446px']);
  m.press(m.btn);
  m.press(m.box);
  assert.equal(m.box.childElementCount, 2, 'the field and the rows are not elsewhere');
  m.press({});
  assert.equal(m.box.childElementCount, 0);
  assert.equal(m.waiting(), false);
});

test('rows that are part of a page of Settings only come into view', () => {
  const m = beside(at(300, 700), {}, (floats, box, btn) => { box.style.position = 'static'; floats.results(box, btn); });
  assert.equal(m.box.inView, true);
  assert.equal(m.waiting(), false);
});
