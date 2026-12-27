// The site's cookie box, run for real against a small DOM: where it sits, and who holds the
// keyboard when the privacy page's key opens it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { makeDom } from './mini-dom.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SOURCE = read('docs/consent.js');
const STORE_KEY = 'xenon.site.consent';

function site(choice, lang = 'en', extra = {}, arrange = () => {}) {
  const { document } = makeDom();
  document.readyState = 'complete';
  document.documentElement.lang = lang;
  document.head = document.createElement('head');
  document.documentElement.appendChild(document.head);
  const store = new Map(choice ? [[STORE_KEY, choice]] : []);
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const box = {
    document,
    localStorage,
    location: { hash: '', search: '', pathname: '/privacy.html' },
    navigator: { language: 'en', languages: ['en'] },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    ...extra,
  };
  box.window = box;
  box.parent = box;
  arrange(document);
  vm.runInNewContext(SOURCE, box);
  const key = document.createElement('button');
  key.id = 'consent-reset';
  document.body.appendChild(key);
  return { document, window: box, store, key, cookieBox: () => document.getElementById('xc-consent') };
}

test('a first visit asks without taking the keyboard from anyone', () => {
  const { document, cookieBox } = site();
  assert.ok(cookieBox(), 'the box shows when nothing is stored');
  assert.notEqual(document.activeElement, cookieBox());
});

test('a stored choice shows nothing', () => {
  assert.equal(site('denied').cookieBox(), null);
});

test('the key on the privacy page takes the keyboard to the box', () => {
  const { document, window, key, store, cookieBox } = site('denied');
  key.focus();
  window.xenonConsentReset();
  assert.equal(store.has(STORE_KEY), false, 'the old choice is gone');
  assert.equal(document.activeElement, cookieBox());
  assert.equal(document.body.children[0], cookieBox(), 'first in the page, so Tab goes on to its keys');
});

test('pressed again with the box still open, the key finds it instead of doing nothing', () => {
  const { document, window, key, cookieBox } = site('denied');
  key.focus();
  window.xenonConsentReset();
  const open = cookieBox();
  key.focus();
  window.xenonConsentReset();
  assert.equal(cookieBox(), open, 'still one box');
  assert.equal(document.activeElement, open);
});

for (const [name, sel, stored] of [['Reject', '.xc-no', 'denied'], ['Accept', '.xc-yes', 'granted']]) {
  test(`after ${name} the keyboard is back on the key that asked`, () => {
    const { document, window, key, store, cookieBox } = site('granted');
    key.focus();
    window.xenonConsentReset();
    cookieBox().querySelector(sel).click();
    assert.equal(cookieBox(), null);
    assert.equal(store.get(STORE_KEY), stored);
    assert.equal(document.activeElement, key);
  });
}

test('a key that left the page in the meantime is not given the focus back', () => {
  const { document, window, key, cookieBox } = site('denied');
  key.focus();
  window.xenonConsentReset();
  key.remove();
  const open = cookieBox();
  open.querySelector('.xc-no').focus();
  const was = document.activeElement;
  open.querySelector('.xc-no').click();
  assert.equal(document.activeElement, was);
});

// A low bar along the bottom edge. As a box at the bottom left it lay over the first button of the
// phone pages and over the install steps after a download, which start at the same edge.
test('it is a bar along the bottom, whose words start where the page starts at every width', () => {
  const { document } = site();
  const css = document.getElementById('xc-consent-style').textContent;
  const header = read('docs/site.css');

  const wide = /\.xh \.xh-w \{ max-width: (\d+)px; margin: 0 auto; padding: 0 (\d+)px;/.exec(header);
  const narrow = /\.xh \.xh-w \{ height: \d+px; gap: \d+px; padding: 0 (\d+)px; \}/.exec(header);
  assert.ok(wide && narrow, 'the header no longer says where the page starts');
  const [, column, edge] = wide;
  const [, phoneEdge] = narrow;
  const breakpoint = [...header.slice(0, narrow.index).matchAll(/@media \(max-width: (\d+)px\)/g)].at(-1)[1];

  assert.match(css, new RegExp(`#xc-consent\\{position:fixed;inset:auto 0 0;[^}]*padding:12px ${phoneEdge}px `));
  const computers = new RegExp(`@media \\(min-width:${Number(breakpoint) + 1}px\\)\\{#xc-consent\\{([^}]*)\\}\\}`).exec(css);
  assert.ok(computers, 'no rule for computers at the header\'s own breakpoint');
  // A percentage, not 100vw: a page with a scrollbar is centred in what the bar leaves.
  const start = `max(${edge}px,calc(50% - ${column / 2 - edge}px))`;
  for (const side of ['left', 'right']) assert.ok(computers[1].includes(`padding-${side}:${start}`), side);
});

test('nothing stays under it: the keyboard stops above, and the footer can be read to its end', () => {
  const css = site().document.getElementById('xc-consent-style').textContent;
  assert.match(css, /html:has\(#xc-consent:not\(\[hidden\]\)\)\{scroll-padding-bottom:calc\(var\(--xc-h,\d+px\) \+ \d+px\)\}/);
  assert.match(css, /html:has\(#xc-consent:not\(\[hidden\]\)\) \.xf\{padding-bottom:calc\(var\(--xc-h,\d+px\) \+ \d+px\)\}/);
});

test('its height is told to the page while it is there, and the demo\'s badge stands on it', () => {
  const watched = [];
  class ResizeObserver {
    constructor(tell) { this.tell = tell; }
    observe(node) { watched.push(node); node.offsetHeight = 146; this.tell(); }
    disconnect() { watched.length = 0; }
  }
  const { document, cookieBox } = site(null, 'en', { ResizeObserver });
  const height = () => document.documentElement.style.getPropertyValue('--xc-h');
  assert.deepEqual(watched, [cookieBox()]);
  assert.equal(height(), '146px');
  cookieBox().querySelector('.xc-no').click();
  assert.deepEqual(watched, []);
  assert.equal(height(), '');

  const demo = read('tools/demo/demo.css');
  for (const piece of ['#demo-badge', '#demo-convert']) {
    const places = [...demo.matchAll(new RegExp(`\\n *${piece} \\{[^}]*?\\n *bottom: ([^;]+);`, 'g'))].map((m) => m[1]);
    assert.equal(places.length, 2, `${piece}: a computer and a phone`);
    for (const at of places) assert.match(at, /var\(--xc-h, 0px\)/, piece);
  }
});

// A phone's first screen ended with Download under the bar, and the way in was the thing it hid.
test('over the page\'s own key it waits for a scroll that takes the key from under it', () => {
  const at = (from, tall = 3000) => {
    let top = from;
    const scrolls = new Set();
    const { cookieBox } = site(null, 'en', { innerHeight: 664, addEventListener: (type, tell) => { if (type === 'scroll') scrolls.add(tell); }, removeEventListener: (_type, tell) => scrolls.delete(tell) }, (document) => {
      document.documentElement.scrollHeight = tall;
      document.querySelectorAll = () => [{ getBoundingClientRect: () => ({ top, bottom: top + 56, height: 56 }) }];
      const create = document.createElement.bind(document);
      document.createElement = (tag) => Object.assign(create(tag), { offsetHeight: 146 });
    });
    return { bar: cookieBox(), scrolls, scroll: (to) => { top = to; [...scrolls].forEach((tell) => tell()); } };
  };
  const under = at(500);
  assert.equal(under.bar.hidden, true);
  under.scroll(480);
  assert.equal(under.bar.hidden, true, 'one pixel of scroll and it lay over the key all the same');
  under.scroll(440);
  assert.equal(under.bar.hidden, false);
  assert.equal(under.scrolls.size, 0, 'and it stays from there on');
  assert.ok(!at(300).bar.hidden, 'a key above it is free already');
  assert.ok(!at(700).bar.hidden, 'a key below the screen is not what it hides');
  assert.ok(!at(500, 600).bar.hidden, 'a page that cannot scroll would never show it');
});

test('every language says it in two short sentences, with the link and both answers', () => {
  for (const lang of ['en', 'it', 'es', 'fr', 'ja', 'ko', 'zh']) {
    const open = site(null, lang).cookieBox();
    const words = open.querySelector('span').textContent.trim();
    assert.ok(words.length > 20 && words.length <= 150, `${lang}: ${words.length} characters`);
    assert.match(words, /Google Analytics/, lang);
    assert.equal(open.querySelector('a').href, '/privacy.html', lang);
    assert.ok(open.querySelector('.xc-no').textContent && open.querySelector('.xc-yes').textContent, lang);
  }
});
