// WebKit compares a container's zoomed size with a container query's px (WebKit bug 300066):
// under the interface scale of the Mac and Linux apps an 800 px Store column matched the rules
// for 1200 px at 150%, and its cards were cut (Linux, Dec 2026). js/grid/page-zoom.js measures
// that and multiplies the px of every @container condition by the zoom in the CSSOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SRC = readFileSync(new URL('../js/grid/page-zoom.js', import.meta.url), 'utf8');

class CSSContainerRule { constructor(text) { this.cssText = text; } }
class CSSMediaRule { constructor(text) { this.cssText = text; this.conditionText = text.slice(7, text.indexOf('{')).trim(); } }
class Group {
  constructor(head, rules) { this.head = head; this.cssRules = rules; }
  insertRule(text, i) {
    if (text.includes('BROKEN')) throw new Error('SyntaxError');
    const Rule = text.startsWith('@container') ? CSSContainerRule : text.startsWith('@media') ? CSSMediaRule : null;
    this.cssRules.splice(i, 0, Rule ? new Rule(text) : { cssText: text });
    return i;
  }
  deleteRule(i) { this.cssRules.splice(i, 1); }
}

// A page at a zoom of `zoom`, on an engine that does or does not get the zoom wrong: WebKit
// zooms text units twice, Chromium's CSS zoom (WebView2) enlarges every viewport unit.
function page({ zoom: start, webkit, chromium = false }) {
  let zoom = start;
  const media = new Group('@media (pointer: coarse)', [new CSSContainerRule('@container side (max-width: 400px) { .c { gap: 2px; } }')]);
  const sheet = new Group('', [
    { cssText: '.a { color: red; }' },
    new CSSContainerRule('@container main (max-width: 760px) { .b { display: none; } @container (min-width: 300.5px) { .d { order: 1; } } }'),
    media,
    new CSSMediaRule('@media (max-width: 1100px) { .e { order: 2; } }'),
    new CSSMediaRule('@media (prefers-reduced-motion: reduce) { .f { order: 3; } }'),
  ]);
  const props = {};
  const node = (tag) => {
    const n = { tag, style: { cssText: '' }, children: [], appendChild(c) { this.children.push(c); this.firstChild = this.children[0]; }, append(...c) { c.forEach((x) => this.appendChild(x)); }, remove() {}, setAttribute() {}, className: '' };
    n.getBoundingClientRect = () => {
      const css = n.style.cssText;
      if (css.includes('font-size:10cqw')) return { width: 100 * (webkit ? zoom : 1) };
      if (css.includes('width:10cqw')) return { width: 100 };
      if (tag === 'i') return { width: webkit && zoom !== 1 ? 2 : 1 }; // the probe's rule matched only by a zoomed size
      const grow = chromium ? zoom : 1;
      if (css.includes('font-size:10vw;width:1em')) return { width: 150 * (webkit ? zoom : 1) * grow };
      if (css.includes('width:100vw')) return { width: 1500 * grow };
      return { width: css.includes('width:10vw') ? 150 * grow : 1500 };
    };
    return n;
  };
  const document = {
    body: { appendChild() {} }, head: { appendChild() {} }, styleSheets: [sheet], createElement: node,
    documentElement: { style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } } },
  };
  const from = SRC.indexOf('  function probeWidth(');
  const to = SRC.indexOf('  window.XenonPageZoom = { measure, viewport, media, screenPerLayoutPx };');
  const window = { innerWidth: 1500, innerHeight: 900, matchMedia: (q) => ({ media: q }) };
  const api = vm.runInNewContext(SRC.slice(from, to) + '\n({ measure, viewport, media })', { document, window, CSSContainerRule, CSSMediaRule, MutationObserver: class { observe() {} } });
  const texts = () => [...sheet.cssRules.map((r) => r.cssText), ...media.cssRules.map((r) => r.cssText)];
  return { ...api, texts, sheet, props, setZoom: (z) => { zoom = z; } };
}

test('WebKit at 150%: every @container condition is scaled, nested ones and those in @media too', () => {
  const p = page({ zoom: 1.5, webkit: true });
  p.measure(1.5);
  assert.deepEqual(p.texts(), [
    '.a { color: red; }',
    '@container main (max-width: 1140px) { .b { display: none; } @container (min-width: 450.75px) { .d { order: 1; } } }',
    p.sheet.cssRules[2].cssText,
    '@media (max-width: 1100px) { .e { order: 2; } }',
    '@media (prefers-reduced-motion: reduce) { .f { order: 3; } }',
    '@container side (max-width: 600px) { .c { gap: 2px; } }',
  ]);
  assert.equal(Number(p.props['--xe-vu']).toFixed(4), (1 / 1.5).toFixed(4));
});

test('back to 100%: the rules read as the files wrote them again', () => {
  const p = page({ zoom: 1.5, webkit: true });
  const written = p.texts();
  p.measure(1.5);
  assert.notDeepEqual(p.texts(), written);
  p.setZoom(1);
  p.measure(1);
  assert.deepEqual(p.texts(), written);
  assert.equal(p.props['--xe-vu'], undefined);
});

test('an engine that gets it right (WebView2) is never touched', () => {
  const p = page({ zoom: 1.5, webkit: false });
  const before = p.texts();
  p.measure(1.5);
  assert.deepEqual(p.texts(), before);
  assert.equal(p.props['--xe-vu'], undefined);
});

test('a rule the engine refuses back stays as it was, the others are still scaled', () => {
  const p = page({ zoom: 1.5, webkit: true });
  p.sheet.cssRules[1].cssText = '@container main (max-width: 760px) { BROKEN }';
  p.measure(1.5);
  assert.equal(p.sheet.cssRules[1].cssText, '@container main (max-width: 760px) { BROKEN }');
  assert.equal(p.texts().at(-1), '@container side (max-width: 600px) { .c { gap: 2px; } }');
});

test('WebView2 at 150%: media queries see the page, not the window, and scripts read the same', () => {
  const p = page({ zoom: 1.5, webkit: false, chromium: true });
  p.measure(1.5);
  const texts = p.texts();
  assert.ok(texts.includes('@media (max-width: 1650px) { .e { order: 2; } }'), 'a 1500 px window holds 1000 px of page');
  assert.ok(texts.includes('@media (prefers-reduced-motion: reduce) { .f { order: 3; } }'), 'a query with no size is left alone');
  assert.ok(texts.includes('@container main (max-width: 760px) { .b { display: none; } @container (min-width: 300.5px) { .d { order: 1; } } }'), 'container queries are right there');
  assert.deepEqual([Number(p.props['--xe-vp']).toFixed(4), Number(p.props['--xe-vu']).toFixed(4), p.props['--xe-cu']], [(1 / 1.5).toFixed(4), (1 / 1.5).toFixed(4), undefined]);
  assert.deepEqual({ ...p.viewport() }, { width: 1000, height: 600 });
  assert.equal(p.media('(max-width: 600px)').media, '(max-width: 900px)');
  p.setZoom(1);
  p.measure(1);
  assert.ok(p.texts().includes('@media (max-width: 1100px) { .e { order: 2; } }'), 'back as the file wrote it');
  assert.deepEqual({ ...p.viewport() }, { width: 1500, height: 900 });
});
