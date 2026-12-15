// Dropdowns on a phone, by keyboard and to a screen reader.
//
// Measured with Playwright against the real dashboard, Deck key editor:
// - WebKit at 390 and 768 px: a tap opened a list and it closed by itself about
//   30 ms later. The editor's scrolling sheet sent a `scroll` event whose position
//   had not moved (537 before, 537 in the event), and any scroll closes every list.
//   On a phone no list of the editor could be used.
// - Arrow keys with a list open changed the value, while the highlighted row stayed
//   on the old option.
// - The field's button was named by its caption only, or by nothing when a
//   `<label for>` names the hidden native select: the choice was never read out.
// - The trigger was 40 px tall and the rows 35 px on a touch screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const CLOSING = readFileSync(new URL('../js/custom-select/closing.js', import.meta.url), 'utf8');
const CS = readFileSync(new URL('../js/custom-select.js', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../components/CustomSelect/CustomSelect.css', import.meta.url), 'utf8');
const DECK_CSS = readFileSync(new URL('../components/DeckPanel/DeckPanelFaceControls.css', import.meta.url), 'utf8');

// closing.js on a page of fake boxes: the listeners it adds, and how many lists it closed.
function page() {
  const on = { window: {}, document: {} };
  const box = (parent) => ({ nodeType: 1, parentElement: parent, scrollTop: 0, scrollLeft: 0, closest: () => null });
  const html = box(null);
  const sheet = box(html);
  const trigger = box(sheet);
  let closed = 0;
  const document = {
    scrollingElement: html,
    addEventListener: (type, fn) => { on.document[type] = fn; },
    querySelectorAll: () => [{ _csClose: () => { closed++; } }],
  };
  const window = { addEventListener: (type, fn) => { on.window[type] = fn; } };
  const ctx = vm.createContext({ document, window });
  vm.runInContext(`${CLOSING}\n_csArmGlobal();`, ctx);
  return { on, document, sheet, trigger, closed: () => closed };
}

test('a scroll that moves nothing leaves an open list open', () => {
  const p = page();
  p.sheet.scrollTop = 537;
  p.on.document.pointerdown({ target: p.trigger });
  p.on.window.scroll({ target: p.sheet });
  assert.equal(p.closed(), 0, 'the sheet still stands where the tap found it');
});

test('a scroll that moves the sheet still closes the list, and the next one too', () => {
  const p = page();
  p.on.document.pointerdown({ target: p.trigger });
  p.sheet.scrollTop = 40;
  p.on.window.scroll({ target: p.sheet });
  assert.equal(p.closed(), 1);
  p.sheet.scrollTop = 80;
  p.on.window.scroll({ target: p.sheet });
  assert.equal(p.closed(), 2);
  p.on.window.scroll({ target: p.sheet });
  assert.equal(p.closed(), 2, 'the same place again moves nothing');
});

test('a scroll of the page, or of a box never pressed, still closes', () => {
  const p = page();
  p.on.window.scroll({ target: p.document });
  assert.equal(p.closed(), 1, 'nothing pressed, no place taken: it closes as before');
  p.on.document.pointerdown({ target: p.trigger });
  p.on.window.scroll({ target: p.document });
  assert.equal(p.closed(), 1, 'the page stands where the press found it');
  p.document.scrollingElement.scrollTop = 300;
  p.on.window.scroll({ target: p.document });
  assert.equal(p.closed(), 2);
  const elsewhere = { nodeType: 1, scrollTop: 10, scrollLeft: 0, closest: () => null };
  p.on.window.scroll({ target: elsewhere });
  assert.equal(p.closed(), 3, 'a box with no place taken closes as before');
});

test('a scroll inside the open list never closes it', () => {
  const p = page();
  p.on.window.scroll({ target: { nodeType: 1, scrollTop: 90, scrollLeft: 0, closest: (s) => (s === '.cs-panel' ? {} : null) } });
  assert.equal(p.closed(), 0);
});

const KEYS = (() => {
  const at = CS.indexOf("trigger.addEventListener('keydown'");
  assert.ok(at > 0, 'the trigger key handler is still where this test looks');
  return CS.slice(at, CS.indexOf('\n  });', at));
})();

test('with a list open the arrows move its highlight and Enter picks that row', () => {
  assert.match(KEYS, /if \(wrap\.classList\.contains\('cs-open'\)\) \{ moveActive\(e\.key === 'ArrowDown' \? 1 : -1\); return; \}/);
  assert.ok(KEYS.indexOf('moveActive(') < KEYS.indexOf('selectEl.value = opts[next].value'), 'the value only moves with the list closed');
  assert.match(KEYS, /const row = wrap\.classList\.contains\('cs-open'\) && panel\.querySelector\('\.cs-option\.cs-active:not\(\.cs-selected\)'\); if \(row\) row\.click\(\);/);
});

test('the button is named by the field caption, then the choice', () => {
  assert.match(CS, /const host = selectEl\.labels\?\.\[0\]/, 'the label of the hidden select');
  assert.match(CS, /host\.contains\(selectEl\) \? Array\.from\(host\.children\)\.find\(\(n\) => n !== wrap && n !== selectEl && n\.textContent\.trim\(\)\) : host/,
    'a label that holds the field gives the text beside it, never the button itself');
  assert.match(CS, /trigger\.setAttribute\('aria-labelledby', `\$\{caption\.id\} \$\{labelEl\.id\}`\)/);
});

test('keyboard focus shows an outline in the text colour, and a finger gets 44 px', () => {
  assert.match(CSS, /\.cs-trigger:focus-visible \{ outline: 2px solid currentColor; outline-offset: -2px; \}/);
  assert.doesNotMatch(CSS, /\.cs-trigger:focus-visible[^}]*outline: none/, 'an outline, which no box-shadow rule elsewhere can wipe out');
  assert.match(CSS, /@media \(any-pointer: coarse\) \{ \.cs-option \{ min-height: 44px; \} \}/);
  assert.match(DECK_CSS, /@media \(any-pointer: coarse\) \{ :is\(\.deck-ed-modal, \.deck-asw\) \.cs-trigger \{ min-height: 44px; \} \}/);
});
