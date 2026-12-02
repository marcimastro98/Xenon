// A right-click in Xenon's app showed the web view's own menu (Back, Refresh, Save as, Print)
// on tiles, where none of it means anything (#185). The app now shows it only in a text field
// or on a selection, where Copy and Paste do; a browser tab keeps its browser's menu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const MAIN = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
const start = MAIN.indexOf("// In Xenon's own app the web view's menu");
const BLOCK = MAIN.slice(start, MAIN.indexOf('\n}\n', start) + 3);

class Element {
  constructor(inField = false) { this.inField = inField; }
  closest() { return this.inField ? this : null; }
}
class HTMLElement extends Element {
  constructor({ inField = false, editable = false } = {}) { super(inField); this.isContentEditable = editable; }
}

/** Runs the block in a fake page and returns its listener, or null when it adds none. */
function listenerIn({ app, framed = false, selection = '' }) {
  let handler = null;
  const win = {
    getSelection: () => ({ isCollapsed: selection === '' }),
    ...(app ? { __XENON_NATIVE__: true } : {}),
  };
  win.top = framed ? {} : win;
  const document = { addEventListener: (type, fn) => { if (type === 'contextmenu') handler = fn; } };
  vm.runInNewContext(BLOCK, { window: win, document, Element, HTMLElement });
  return handler;
}

function rightClick(handler, target) {
  let prevented = false;
  handler({ target, preventDefault: () => { prevented = true; } });
  return prevented;
}

test('the block is found in main.js', () => {
  assert.ok(start > 0 && BLOCK.includes("addEventListener('contextmenu'"));
});

test('a browser tab, or a frame inside the app, keeps its own menu', () => {
  assert.equal(listenerIn({ app: false }), null);
  assert.equal(listenerIn({ app: true, framed: true }), null);
});

test('in the app a right-click on a tile shows no menu', () => {
  assert.equal(rightClick(listenerIn({ app: true }), new HTMLElement()), true);
});

test('in the app a text field, an editable area and a selection keep the menu', () => {
  const handler = listenerIn({ app: true });
  assert.equal(rightClick(handler, new HTMLElement({ inField: true })), false);
  assert.equal(rightClick(handler, new HTMLElement({ editable: true })), false);
  assert.equal(rightClick(listenerIn({ app: true, selection: 'some text' }), new HTMLElement()), false);
});
