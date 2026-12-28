// docs/promo.js: the rules that keep the site's three drop banners (spotlight, strip, corner)
// honest, pinned on the pure half, plus renders through a small fake DOM for the contracts the
// pages rely on: the page's language wins, a closed strip stays closed, nothing overlays a page
// before the cookie choice, nothing draws inside a frame.
// The file is a browser script with a UMD tail, so it runs here in a vm with a `module` object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../docs/promo.js', import.meta.url), 'utf8');
const module = { exports: {} };
vm.runInNewContext(src, { module, URL, Map, Date, Math, Number, JSON, String, Array, Object });
const P = module.exports;
// Objects built inside the vm have the vm's prototypes; compare them as plain data.
const plain = (o) => JSON.parse(JSON.stringify(o));

const DAY = 86400000;
const NOW = Date.parse('2026-10-20T12:00:00Z');
const promo = (over = {}) => ({
  id: 'nitrato-oct', entryId: 'nitrato', format: 'spotlight',
  text: { en: { title: '', line: 'A 1920 woodcut town.', cta: 'See Nitrato' } },
  ...over,
});
const ENTRIES = [
  { id: 'nitrato', kind: 'bundle', name: 'Nitrato', locked: true, activeFrom: '2026-10-01', activeUntil: '2026-11-02T23:59:59+01:00', shots: 4 },
  { id: 'pagina-100', kind: 'theme', name: 'Pagina 100', shots: 3 },
  { id: 'river', kind: 'widget', name: 'Workload River', locked: true },
  { id: 'later', name: 'Later', activeFrom: '2026-12-01' },
  { id: 'pulled', name: 'Pulled', active: false },
];

// ── The pure half ──────────────────────────────────────────────────────────────────
test('a well-formed promo survives, rebuilt from known keys only', () => {
  const v = P.validatePromo(promo({ order: 2, inside: { en: 'x' }, junk: 1, look: { paper: '#f3f5f4', ink: '#131719' }, slice: { x: 0.5, y: 0.286, w: 0.34 } }));
  assert.deepEqual(plain(v), {
    id: 'nitrato-oct', entryId: 'nitrato', format: 'spotlight',
    look: { paper: '#f3f5f4', ink: '#131719' }, slice: { x: 0.5, y: 0.286, w: 0.34 },
    text: { en: { title: '', line: 'A 1920 woodcut town.', cta: 'See Nitrato' } },
  });
});

test('format: one of the three places, the old "card" read as the corner, anything else dropped', () => {
  for (const f of ['spotlight', 'strip', 'corner']) assert.equal(P.validatePromo(promo({ format: f })).format, f);
  assert.equal(P.validatePromo(promo({ format: 'card' })).format, 'corner');
  for (const f of [undefined, '', 'band', 'popup', 'SPOTLIGHT', 1]) assert.equal(P.validatePromo(promo({ format: f })), null, String(f));
});

test('a malformed promo is dropped whole, never half-rendered', () => {
  const bad = [
    null, [], 'x', promo({ id: 'Bad Id' }), promo({ entryId: '' }),
    promo({ activeFrom: 'tomorrow' }), promo({ activeUntil: '2026-13-45' }),
    promo({ activeFrom: '2026-10-10', activeUntil: '2026-10-01' }),
    promo({ text: { it: { line: 'solo italiano' } } }), promo({ text: { en: { title: 'no line' } } }),
  ];
  for (const b of bad) assert.equal(P.validatePromo(b), null, JSON.stringify(b));
});

test('links and media only go where the feed is allowed to send people', () => {
  const ok = 'https://assets.xenon-app.com/community/promo/';
  assert.ok(P.validatePromo(promo({ video: ok + 'n.mp4', poster: ok + 'n.png' })));
  assert.ok(P.validatePromo(promo({ url: 'https://discord.gg/abc' })));
  const bad = [
    { video: 'http://assets.xenon-app.com/community/promo/n.mp4' },
    { video: 'https://assets.xenon-app.com/community/shots/n.mp4' },
    { video: ok + 'n.gif' },
    { video: 'https://evil.example/community/promo/n.mp4' },
    { poster: ok + 'n.svg' },
    { poster: 'https://assets.xenon-app.com/other/n.png' },
    { url: 'https://evil.example/' }, { url: 'javascript:alert(1)' }, { url: 'https://user:pw@xenon-app.com/' },
  ];
  for (const b of bad) assert.equal(P.validatePromo(promo(b)), null, JSON.stringify(b));
});

test('dress degrades instead of dropping: an unreadable look and an impossible slice are ignored', () => {
  assert.equal(P.validatePromo(promo({ look: { paper: '#777777', ink: '#888888' } })).look, undefined, 'under 4.5:1');
  assert.equal(P.validatePromo(promo({ look: { paper: 'white', ink: '#000000' } })).look, undefined);
  assert.equal(P.validatePromo(promo({ slice: { x: 0.8, y: 0.5, w: 0.3 } })).slice, undefined, 'runs off the frame');
  assert.equal(P.validatePromo(promo({ slice: { x: 0, y: 0.5, w: 0.01 } })).slice, undefined, 'too thin');
  assert.equal(P.validatePromo(promo({ slice: { x: '0', y: 0.5, w: 0.3 } })).slice, undefined);
  assert.deepEqual(plain(P.lookOf(P.validatePromo(promo()))), plain(P.FALLBACK_LOOK));
});

test('text is capped at the documented lengths, by code point', () => {
  const v = P.validatePromo(promo({ text: { en: { title: 'x'.repeat(99), line: '😀'.repeat(300), cta: 'y'.repeat(50) } } }));
  assert.equal(v.text.en.title.length, P.CAP.title);
  assert.equal(Array.from(v.text.en.line).length, P.CAP.line);
  assert.equal(v.text.en.cta.length, P.CAP.cta);
});

test('pickPerFormat: one live promo per place, its entry open, the latest start winning a clash', () => {
  const feed = [
    P.validatePromo(promo({ id: 'a', format: 'spotlight', activeFrom: '2026-10-01' })),
    P.validatePromo(promo({ id: 'b', format: 'spotlight', activeFrom: '2026-10-10' })),
    P.validatePromo(promo({ id: 'c', entryId: 'pagina-100', format: 'strip' })),
    P.validatePromo(promo({ id: 'd', entryId: 'pulled', format: 'corner' })),
    P.validatePromo(promo({ id: 'e', entryId: 'later', format: 'corner' })),
    P.validatePromo(promo({ id: 'f', format: 'corner', activeUntil: '2026-10-19T00:00:00Z' })),
    P.validatePromo(promo({ id: 'g', entryId: 'ghost', format: 'corner' })),
  ];
  const picks = P.pickPerFormat(feed, ENTRIES, NOW);
  assert.equal(picks.spotlight.promo.id, 'b');
  assert.equal(picks.strip.promo.id, 'c');
  assert.equal(picks.strip.entry.name, 'Pagina 100');
  assert.equal(picks.corner, null, 'a pulled, a future, an expired and a missing entry show nothing');
});

test('no countdown without a real end, and none further out than 14 days', () => {
  assert.equal(P.daysLeft(null, NOW), null);
  assert.equal(P.daysLeft(NOW + 20 * DAY, NOW), null);
  assert.equal(P.daysLeft(NOW + 13.2 * DAY, NOW), 14);
  assert.equal(P.daysLeft(NOW + 3600000, NOW), 1);
  assert.equal(P.endOf({ activeUntil: '2026-10-01' }, NOW), null, 'already past');
  assert.equal(P.endOf({ active: true, activeUntil: '2026-11-01' }, NOW), null, 'forced on ends nothing');
});

test('describe: what it is and who it is for, in the page language, with the one link', () => {
  const v = P.validatePromo(promo({ text: { en: { line: 'A 1920 woodcut town.' }, it: { line: 'Un paese del 1920.', cta: 'Sblocca Nitrato' } } }));
  const en = P.describe(v, ENTRIES[0], 'en', NOW);
  assert.equal(en.name, 'Nitrato');
  assert.equal(en.what, 'A pack for Xenon supporters. 14 days left.');
  assert.equal(en.soon, true);
  assert.equal(en.cta, 'See Nitrato', 'no cta written: "See <name>"');
  assert.equal(en.go, 'Unlock');
  assert.equal(en.href, '/catalog/#nitrato');
  const it = P.describe(v, ENTRIES[0], 'it', NOW);
  assert.equal(it.what, 'Un pacchetto per chi sostiene Xenon. Ancora 14 giorni.');
  assert.equal(it.cta, 'Sblocca Nitrato');
  assert.equal(it.line, 'Un paese del 1920.');
  const free = P.describe(P.validatePromo(promo({ entryId: 'pagina-100' })), ENTRIES[1], 'it', NOW);
  assert.equal(free.what, 'Un tema gratis nel catalogo Xenon.');
  assert.equal(free.go, 'Prendilo');
  const widget = P.describe(P.validatePromo(promo({ entryId: 'river' })), ENTRIES[2], 'es', NOW);
  assert.equal(widget.what, 'Un widget para quienes apoyan Xenon.');
  const unknownKind = P.describe(P.validatePromo(promo({ entryId: 'later' })), { id: 'later', kind: 'mystery' }, 'en', NOW);
  assert.equal(unknownKind.what, 'Free in the Xenon catalog.');
});

test('a banner lands on the item page in English, on the catalog card in any other language', () => {
  const page = P.validatePromo(promo({ url: 'https://xenon-app.com/catalog/nitrato/' }));
  assert.equal(P.describe(page, ENTRIES[0], 'en', NOW).href, 'https://xenon-app.com/catalog/nitrato/');
  const it = P.describe(page, ENTRIES[0], 'it', NOW);
  assert.equal(it.href, '/catalog/#nitrato');
  assert.equal(it.external, false);
  // Anywhere else stays where the hub sent it, in every language.
  const away = P.describe(P.validatePromo(promo({ url: 'https://discord.gg/abc' })), ENTRIES[0], 'it', NOW);
  assert.equal(away.href, 'https://discord.gg/abc');
  assert.equal(away.external, true);
  const home = P.describe(P.validatePromo(promo({ url: 'https://xenon-app.com/maker/' })), ENTRIES[0], 'it', NOW);
  assert.equal(home.href, 'https://xenon-app.com/maker/');
});

test('describe: a Sparks-only item says its price and Buy, never "for supporters" (Culprit, 10 Nov 2026)', () => {
  const culprit = { id: 'alibi', kind: 'widget', name: 'Culprit', locked: true, sparks: 300 };
  const v = P.validatePromo(promo({ entryId: 'alibi' }));
  const it = P.describe(v, culprit, 'it', NOW);
  assert.equal(it.what, 'Un widget a 300 Scintille.');
  assert.equal(it.go, 'Compra');
  assert.equal(P.describe(v, culprit, 'en', NOW).what, 'A widget for 300 Sparks.');
  for (const l of P.LANGS) assert.ok(P.describe(v, culprit, l, NOW).what.includes('300'), l);
  // Supporters or Sparks: the pass opens it, so it stays a supporter item.
  const both = P.describe(v, { ...culprit, supportersOnly: true }, 'en', NOW);
  assert.equal(both.what, 'A widget for Xenon supporters.');
  assert.equal(both.go, 'Unlock');
});

test('every language carries every string, and every kind in every language', () => {
  const keys = Object.keys(P.STR.en);
  for (const l of P.LANGS) {
    assert.deepEqual(Object.keys(P.STR[l]).sort(), keys.slice().sort(), l);
    assert.deepEqual(Object.keys(P.KIND[l]).sort(), Object.keys(P.KIND.en).sort(), l);
  }
});

test('the strip slice: the chosen band of the 16:7 loop fills the box, its line on the centre', () => {
  assert.deepEqual(plain(P.sliceCss({ x: 0.5, y: 0.25, w: 0.25 })), { width: '400%', left: '-200%', marginTop: '-43.75%' });
  assert.equal(P.sliceCss(undefined), null);
});

test('the page language wins over the browser: an English page is English', () => {
  assert.equal(P.pageLang([null, 'en', 'it-IT']), 'en');
  assert.equal(P.pageLang([undefined, '', 'it']), 'it');
  assert.equal(P.pageLang(['xx', 'de']), 'en');
  assert.equal(P.pageLang(['fr-FR']), 'fr');
});

test('feed text is never markup: kept as a literal string, and the page writes no HTML', () => {
  const v = P.validatePromo(promo({ text: { en: { line: '<img src=x onerror=alert(1)>', title: '<b>Hi</b>' } } }));
  assert.equal(P.describe(v, ENTRIES[0], 'en', NOW).line, '<img src=x onerror=alert(1)>');
  assert.equal(P.describe(v, ENTRIES[0], 'en', NOW).name, '<b>Hi</b>');
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test('the design rules hold in the stylesheet: no gradient, no shadow, no blur, no bounce, no monospace', () => {
  const style = src.slice(src.indexOf('const STYLE'), src.indexOf("].join('')"));
  assert.doesNotMatch(style, /gradient|box-shadow|backdrop-filter|blur\(|cubic-bezier\([^)]*,\s*1\.[0-9]/);
  assert.doesNotMatch(style, /var\(--mono\)/);
});

// ── The page half, through a fake DOM ──────────────────────────────────────────────
function fakeDom({ feed, catalog, now = NOW, framed = false, search = '', path = '/', htmlLang = 'en', wide = true, consent = 'granted', stored = {}, visit = {}, pageHeight = 3000, reserved = false, hang = false, steps = false } = {}) {
  const docListeners = {};
  const winListeners = {};
  const make = (tag) => ({
    tagName: tag.toUpperCase(), children: [], attrs: {}, parent: null, _text: '', hidden: false, disabled: false,
    className: '', id: '', on: {},
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    classList: { set: new Set(), add(c) { this.set.add(c); }, contains(c) { return this.set.has(c); } },
    appendChild(c) { c.parent = this; this.children.push(c); return c; },
    insertBefore(c, ref) { c.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; },
    get firstChild() { return this.children[0] || null; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    addEventListener(t, fn) { this.on[t] = fn; },
    getBoundingClientRect() { return { height: 44 }; },
    play() { this.playing = true; return Promise.resolve(); },
    pause() { this.playing = false; },
    showModal() { this.open = true; },
    close() { this.open = false; if (this.on.close) this.on.close(); },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
  });
  const head = make('head');
  const body = make('body');
  const hd = make('header'); hd.id = 'hd';
  body.appendChild(hd);
  if (steps) body.appendChild(Object.assign(make('ol'), { className: 'do' }));
  const all = () => { const out = []; const walk = (n) => { for (const c of n.children) { out.push(c); walk(c); } }; walk(head); walk(body); return out; };
  const hasClass = (n, c) => (' ' + n.className + ' ').includes(' ' + c + ' ');
  const byClass = (q) => all().filter((n) => hasClass(n, q.slice(1)));
  const document = {
    readyState: 'complete', head, body, documentElement: { lang: htmlLang, scrollHeight: pageHeight, style: { setProperty() {} }, attrs: reserved ? { 'data-strip': '' } : {}, removeAttribute(k) { delete this.attrs[k]; } }, visibilityState: 'visible',
    createElement: make,
    getElementById: (id) => all().find((n) => n.id === id) || null,
    querySelector: (q) => {
      if (q === '#hd') return hd;
      if (q.startsWith('.')) return byClass(q)[0] || null;
      return null;   // dialog[open], the consent box, a lightbox: nothing is open in these tests
    },
    querySelectorAll: (q) => q.split(',').map((x) => x.trim()).flatMap((x) => (x.startsWith('dialog') ? all().filter((n) => n.tagName === 'DIALOG') : x.startsWith('.') ? byClass(x) : [])),
    addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener: (t, fn) => { docListeners[t] = (docListeners[t] || []).filter((f) => f !== fn); },
    dispatchEvent: (ev) => { (docListeners[ev.type] || []).slice().forEach((fn) => fn(ev)); return true; },
  };
  const storage = (init) => {
    const m = new Map(Object.entries(init));
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  };
  const local = storage(Object.assign(consent ? { 'xenon.site.consent': consent } : {}, stored));
  const session = storage(visit);
  const window = {
    matchMedia: (q) => ({ matches: q.includes('min-width') ? wide : false }),
    navigator: { languages: ['it-IT', 'it'] },
    scrollY: 0, innerHeight: 900,
    addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
    removeEventListener(t, fn) { winListeners[t] = (winListeners[t] || []).filter((f) => f !== fn); },
  };
  window.parent = framed ? { posted: [], postMessage(m, o) { this.posted.push([m, o]); } } : window;
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const timers = [];
  const ctx = {
    window, document, location: { hash: '', search, pathname: path }, URL, Map, Math, Number, JSON, String, Array, Object, Promise,
    Date: FixedDate, localStorage: local, sessionStorage: session,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    fetch: async (u) => {
      ctx.fetched.push(u);
      if (hang) return new Promise(() => {});
      const b = u.includes('site-promo') ? feed : u.includes('catalog') ? catalog : null;
      return { ok: b != null, json: async () => b };
    },
    fetched: [],
  };
  return { ctx, body, hd, all, hasClass, window, local, session, timers, docListeners, winListeners, runTimers: () => timers.splice(0).forEach((f) => f()) };
}
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };
const FEED = {
  promos: [
    promo({ id: 'river-strip', entryId: 'river', format: 'strip', text: { en: { line: 'Which app is weighing on your PC.', cta: 'Unlock Workload River' }, it: { line: 'Quale app sta pesando sul PC.' } } }),
    promo({ id: 'river-spot', entryId: 'river', format: 'spotlight', text: { en: { line: 'Which app is weighing on your PC.' } } }),
    promo({ id: 'river-corner', entryId: 'river', format: 'corner', text: { en: { line: 'Which app is weighing on your PC.' } } }),
  ],
};
const run = async (opts) => { const dom = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, ...opts }); vm.runInNewContext(src, dom.ctx); await settle(); return dom; };

test('render: the strip goes above the header in the PAGE language, and the header moves down', async () => {
  const dom = await run({ htmlLang: 'en' });
  const strip = dom.body.children[0];
  assert.ok(dom.hasClass(strip, 'xp-strip'), 'first child of body');
  assert.match(strip.textContent, /Workload River/);
  assert.match(strip.textContent, /A widget for Xenon supporters\./, 'English on an English page, whatever the browser says');
  assert.doesNotMatch(strip.textContent, /sostiene/);
  assert.equal(dom.hd.style.top, '44px');
  const a = dom.all().find((n) => n.tagName === 'A' && n.attrs['data-track-format'] === 'strip');
  assert.deepEqual({ ...a.attrs }, { 'data-track': 'promo_click', 'data-track-format': 'strip', 'data-track-id': 'river-strip' });
  assert.equal(strip.style.props['--paper'], P.FALLBACK_LOOK.paper);
});

test('render: an Italian page is Italian', async () => {
  const dom = await run({ htmlLang: 'it' });
  const strip = dom.body.children[0];
  assert.match(strip.textContent, /Un widget per chi sostiene Xenon\./);
  assert.match(strip.textContent, /Quale app sta pesando sul PC\./);
});

test('render: a closed strip stays closed for the visit, comes back on the next one, and gives the header its place back', async () => {
  const dom = await run();
  const strip = dom.body.children[0];
  const x = dom.all().find((n) => n.tagName === 'BUTTON' && dom.hasClass(n, 'xp-x') && dom.all().includes(n) && strip.textContent.includes(n.textContent) && n.parent && dom.hasClass(n.parent, 'xp-in'));
  x.on.click();
  assert.equal(dom.all().some((n) => dom.hasClass(n, 'xp-strip')), false);
  assert.equal(dom.hd.style.top, '');
  assert.equal(dom.local.getItem('xenon.site.promo.v1'), null, 'never kept forever');
  const saved = dom.session.getItem('xenon.site.promo.v2');
  assert.match(saved, /"strip:river-strip"/);

  const samePage = await run({ visit: { 'xenon.site.promo.v2': saved }, path: '/faq/' });
  assert.equal(samePage.all().some((n) => samePage.hasClass(n, 'xp-strip')), false, 'not on the next page of the same visit');

  const nextVisit = await run();
  assert.ok(nextVisit.all().some((n) => nextVisit.hasClass(n, 'xp-strip')), 'back on the next visit');
});

// Before 10 Nov 2026 a closing was kept in localStorage for good, so someone who closed a banner
// once never saw another drop's banner from that place: that memory is dropped on load.
test('render: a closing kept forever by the old version is forgotten', async () => {
  const dom = await run({ stored: { 'xenon.site.promo.v1': '{"strip:river-strip":1,"panel:river":1}' } });
  assert.equal(dom.local.getItem('xenon.site.promo.v1'), null);
  assert.ok(dom.all().some((n) => dom.hasClass(n, 'xp-strip')));
  scrollTo(dom, 1100);
  assert.ok(panelOf(dom));
});

// The drop panel: never on arrival, only once the visitor has read the first screen (or half of a
// short page), never a modal, and once per visit. The page in these tests is 3000px tall in a 900px
// window, so the first screen is a scroll of 900px.
const panelOf = (dom) => dom.all().find((n) => dom.hasClass(n, 'xp-panel'));
const scrollTo = (dom, y) => { dom.window.scrollY = y; (dom.docListeners.scroll || []).slice().forEach((fn) => fn()); };

test('render: the panel waits for the first screen, and is never a modal', async () => {
  const dom = await run();
  scrollTo(dom, 600);
  assert.equal(panelOf(dom), undefined, 'not inside the first screen');
  scrollTo(dom, 1100);
  const panel = panelOf(dom);
  assert.ok(panel, 'after the first screen');
  assert.ok(dom.hasClass(panel, 'xp-corner'), 'in the corner on a computer');
  assert.equal(panel.classList.contains('in'), true);
  assert.equal(dom.all().some((n) => n.tagName === 'DIALOG'), false, 'never a modal');
  assert.equal(dom.timers.length, 0, 'no timer: it answers the reading, not the clock');
  assert.match(panel.textContent, /Which app is weighing on your PC\./);
  assert.doesNotMatch(src, /showModal|<dialog|'dialog'/);
});

// A first visit is someone finding out what Xenon is. On the Edge, phone and one screen guides the
// panel lay over the picture of the product, and offered a widget nobody can unlock without the app.
test('render: a first visit never gets the panel, on any of its pages; the next visit does', async () => {
  const first = await run({ consent: null });
  scrollTo(first, 2000);
  assert.equal(panelOf(first), undefined, 'nothing before the cookie choice');
  first.ctx.document.dispatchEvent(new first.ctx.CustomEvent('xenon:consent', { detail: { granted: false } }));
  scrollTo(first, 2100);
  assert.equal(panelOf(first), undefined, 'and nothing after it');
  assert.ok(stripOf(first), 'the strip above the header covers nothing, so it stays');

  const visit = { 'xenon.site.first': first.session.getItem('xenon.site.first') };
  const secondPage = await run({ visit, path: '/xeneon-edge-widgets.html' });
  scrollTo(secondPage, 2000);
  assert.equal(panelOf(secondPage), undefined, 'the choice is made by then, the visit is the same');

  const nextVisit = await run({ path: '/xeneon-edge-widgets.html' });
  scrollTo(nextVisit, 1100);
  assert.ok(panelOf(nextVisit));
});

test('render: the panel shows once per visit, again on the next one, whatever the hub called the place', async () => {
  const dom = await run();
  scrollTo(dom, 1100);
  assert.equal(dom.all().filter((n) => dom.hasClass(n, 'xp-panel')).length, 1, 'one panel even with a spotlight and a corner set');
  const saved = dom.session.getItem('xenon.site.promo.v2');
  assert.match(saved, /"panel:river"/, 'remembered for the visit, as soon as it is shown');

  const again = await run({ visit: { 'xenon.site.promo.v2': saved }, path: '/faq/' });
  scrollTo(again, 2000);
  assert.equal(panelOf(again), undefined, 'not again on the next page of the same visit');
  assert.ok(again.all().some((n) => again.hasClass(n, 'xp-strip')), 'the strip is on every page until closed');

  const nextVisit = await run({ path: '/faq/' });
  scrollTo(nextVisit, 1100);
  assert.ok(panelOf(nextVisit), 'back on the next visit');
});

test('render: on every page, and on a phone it runs along the bottom edge', async () => {
  const faq = await run({ path: '/faq/' });
  scrollTo(faq, 1100);
  assert.ok(panelOf(faq), 'not only on the home');

  const phone = await run({ wide: false, feed: { promos: FEED.promos.filter((p) => p.format !== 'strip') } });
  scrollTo(phone, 1100);
  const panel = panelOf(phone);
  assert.ok(phone.hasClass(panel, 'xp-drawer'));
  assert.match(panel.textContent, /A widget for Xenon supporters\./, 'the phone says what it is');
});

// A press on a button or link (copying a code, opening an entry) is someone
// doing something: the panel must not land on top of it.
const onButton = { target: { closest: () => ({}) } };

test('render: the panel waits while a button was just pressed, then comes on the next scroll', async () => {
  const dom = await run();
  dom.docListeners.pointerdown[0](onButton);
  scrollTo(dom, 1100);
  assert.equal(panelOf(dom), undefined, 'not on top of what was just done');
  dom.ctx.Date.now = () => NOW + 5000;
  scrollTo(dom, 1150);
  assert.ok(panelOf(dom), 'tried again, not dropped');
});

test('render: no panel on the catalog, where it would cover the cards; the strip stays and the panel waits', async () => {
  for (const path of ['/catalog/', '/it/catalog/', '/catalog/alibi/', '/zh/catalog/river/']) {
    const dom = await run({ path });
    scrollTo(dom, 2000);
    assert.equal(panelOf(dom), undefined, path);
    assert.ok(dom.all().some((n) => dom.hasClass(n, 'xp-strip')), path + ': the strip still names the drop');
    assert.doesNotMatch(dom.session.getItem('xenon.site.promo.v2') || '', /"panel:/, path + ': not spent');
  }
  for (const path of ['/bit.html', '/it/bit.html', '/bit']) {
    const dom = await run({ path });
    scrollTo(dom, 2000);
    assert.equal(panelOf(dom), undefined, path + ': not over the shelves of the shop');
  }
  const faq = await run({ path: '/catalogue-tips/' });
  scrollTo(faq, 1100);
  assert.ok(panelOf(faq), 'only the catalog itself');
});

test('render: a page too short to scroll never gets the panel', async () => {
  const dom = await run({ pageHeight: 900 });
  scrollTo(dom, 0);
  assert.equal(panelOf(dom), undefined);
});

test('render: nothing inside a frame or on the demo, and nothing live skips the catalog', async () => {
  for (const opts of [{ framed: true }, { path: '/demo/' }, { path: '/it/demo/' }]) {
    const dom = await run(opts);
    assert.equal(dom.ctx.fetched.length, 0, JSON.stringify(opts));
  }
  const quiet = fakeDom({ feed: { promos: [promo({ activeUntil: '2026-10-01T00:00:00Z' })] }, catalog: { entries: ENTRIES } });
  vm.runInNewContext(src, quiet.ctx);
  await settle();
  assert.deepEqual(quiet.ctx.fetched, ['/community/site-promo.json']);
});

test('preview: only the hub origin is heard, only the draft is drawn, nothing is fetched or kept', async () => {
  const dom = await run({ framed: true, search: '?promo-preview=1' });
  assert.deepEqual(plain(dom.window.parent.posted[0][0]), { type: 'xenon-promo-ready' });
  const onMessage = dom.winListeners.message[0];
  const msg = (origin) => ({ origin, data: { type: 'xenon-promo-preview', lang: 'it', promo: FEED.promos[0], entry: ENTRIES[2] } });
  onMessage(msg('https://evil.example'));
  assert.equal(dom.all().some((n) => dom.hasClass(n, 'xp-strip')), false);
  onMessage(msg('https://xenon-supporter-hub.xenonedge.workers.dev'));
  const strip = dom.all().find((n) => dom.hasClass(n, 'xp-strip'));
  assert.ok(strip);
  assert.match(strip.textContent, /Anteprima, non pubblicato/);
  assert.equal(dom.ctx.fetched.length, 0);
  assert.equal(dom.local.getItem('xenon.site.promo.v1'), null);
  assert.equal(dom.session.getItem('xenon.site.promo.v2'), null);
});

// ── The thanks page picture: the newest supporter pack, so it never shows a stale date ──
test('the thanks page shows the newest supporter pack that is open now', () => {
  const entries = [
    { id: 'old', name: 'Old', supportersOnly: true, addedAt: '2026-07-23' },
    { id: 'newest', name: 'Newest', supportersOnly: true, addedAt: '2026-10-02', activeFrom: '2026-10-01', activeUntil: '2026-11-02T23:59:59+01:00' },
    { id: 'free', name: 'Free', addedAt: '2026-10-10' },
    { id: 'limited', name: 'Limited', supportersOnly: true, limited: 40, addedAt: '2026-10-11' },
    { id: 'staged', name: 'Staged', supportersOnly: true, addedAt: '2026-10-12', activeFrom: '2026-12-01' },
    { id: 'pulled', name: 'Pulled', supportersOnly: true, addedAt: '2026-10-13', active: false },
  ];
  assert.equal(P.newestDrop(entries, NOW).id, 'newest');
  // Once its window closes the page moves on by itself, to the next one still open.
  assert.equal(P.newestDrop(entries, Date.parse('2026-11-05T12:00:00Z')).id, 'old');
  assert.equal(P.newestDrop([{ id: 'free', addedAt: '2026-10-10' }], NOW), null);
  assert.equal(P.newestDrop(null, NOW), null);
  assert.equal(P.dropShot('notte-stellata'), 'https://assets.xenon-app.com/community/shots/notte-stellata.webp');
});

// The strip used to land on every page view once two requests had answered, and pushed the whole
// page down by its height. web.dev, "Optimize Cumulative Layout Shift": a banner at the top must
// have its room kept in advance. The head of each page keeps the room for a strip seen before, and
// this draws it from what was remembered, before any request has answered.
const STRIP = 'xenon.site.strip';
const STRIP_UNTIL = 'xenon.site.strip.until';
const stripOf = (dom) => dom.all().find((n) => dom.hasClass(n, 'xp-strip'));
const remembered = (dom) => ({ [STRIP]: dom.local.getItem(STRIP), [STRIP_UNTIL]: dom.local.getItem(STRIP_UNTIL) });
const closeOf = (dom) => dom.all().find((n) => n.tagName === 'BUTTON' && dom.hasClass(n, 'xp-x') && n.parent && dom.hasClass(n.parent, 'xp-in'));

test('strip: one ask at a time, so it waits for the cookie choice, and lands on that click', async () => {
  const dom = await run({ consent: null });
  assert.equal(stripOf(dom), undefined, 'not beside the cookie box');
  dom.ctx.document.dispatchEvent(new dom.ctx.CustomEvent('xenon:consent', { detail: { granted: true } }));
  assert.ok(stripOf(dom), 'in the same moment as the click, so the move follows the visitor\'s own press');
});

test('strip: the next page draws it from memory before anything has answered', async () => {
  const first = await run();
  assert.ok(Number(first.local.getItem(STRIP_UNTIL)) > NOW, 'the head can tell the room is still wanted');
  const next = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, stored: remembered(first), reserved: true, hang: true });
  vm.runInNewContext(src, next.ctx);
  assert.ok(stripOf(next), 'drawn at once');
  assert.match(stripOf(next).textContent, /Workload River/);
  assert.equal(next.hd.style.top, '44px');
  assert.equal('data-strip' in next.ctx.document.documentElement.attrs, false, 'the kept room gives way to the strip itself');
});

test('strip: the fresh answer leaves the same strip alone, so the loop does not restart', async () => {
  const first = await run();
  const next = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, stored: remembered(first) });
  vm.runInNewContext(src, next.ctx);
  const drawn = stripOf(next);
  await settle();
  assert.equal(stripOf(next), drawn);
});

test('strip: pulled from the feed, it goes and is forgotten', async () => {
  const first = await run();
  const next = await run({ stored: remembered(first), feed: { promos: [] } });
  assert.equal(stripOf(next), undefined);
  assert.equal(next.hd.style.top, '');
  assert.equal(next.local.getItem(STRIP), null);
  assert.equal(next.local.getItem(STRIP_UNTIL), null);
});

test('strip: with no answer at all, what was on screen stays', async () => {
  const first = await run();
  const next = await run({ stored: remembered(first), feed: null });
  assert.ok(stripOf(next));
  assert.ok(next.local.getItem(STRIP));
});

test('strip: closed, it is forgotten, and no room is kept for it', async () => {
  const dom = await run();
  closeOf(dom).on.click();
  assert.equal(dom.local.getItem(STRIP), null);
  assert.equal(dom.local.getItem(STRIP_UNTIL), null);
});

test('strip: closed on another page, or out of date, memory draws nothing', async () => {
  const first = await run();
  const saved = remembered(first);
  const closed = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, stored: saved, visit: { 'xenon.site.promo.v2': '{"strip:river-strip":1}' }, reserved: true, hang: true });
  vm.runInNewContext(src, closed.ctx);
  assert.equal(stripOf(closed), undefined);
  assert.equal('data-strip' in closed.ctx.document.documentElement.attrs, false, 'and the room closes');

  const over = JSON.parse(saved[STRIP]);
  over.promo.activeUntil = '2026-10-19T00:00:00Z';
  const late = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, stored: { ...saved, [STRIP]: JSON.stringify(over) }, hang: true });
  vm.runInNewContext(src, late.ctx);
  assert.equal(stripOf(late), undefined);
});

test('strip: memory is checked like the feed, a bad value draws nothing', async () => {
  const first = await run();
  const saved = remembered(first);
  const foreign = JSON.parse(saved[STRIP]);
  foreign.promo.url = 'https://elsewhere.example/';
  for (const bad of ['{not json', 'null', '[]', '{"promo":{}}', JSON.stringify(foreign)]) {
    const dom = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, stored: { ...saved, [STRIP]: bad }, hang: true });
    vm.runInNewContext(src, dom.ctx);
    assert.equal(stripOf(dom), undefined, bad);
  }
});

test('strip: memory waits for the cookie choice too, and a preview keeps nothing', async () => {
  const first = await run();
  const asked = fakeDom({ feed: FEED, catalog: { entries: ENTRIES }, consent: null, stored: remembered(first), hang: true });
  vm.runInNewContext(src, asked.ctx);
  assert.equal(stripOf(asked), undefined);

  const frame = await run({ framed: true, search: '?promo-preview=1', reserved: true });
  assert.equal(frame.local.getItem(STRIP), null);
  assert.equal('data-strip' in frame.ctx.document.documentElement.attrs, false);
});

// The head snippet keeps the room; the same line on every page, and it lets go at load in case
// promo.js never runs (a blocker, a page without it), so nothing can stay blank at the top.
test('every page keeps the room for a strip in its head, and the room matches the strip', () => {
  const root = new URL('../../docs/', import.meta.url);
  const pages = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) { if (d.name !== 'demo' && d.name !== 'maker') walk(new URL(d.name + '/', dir)); } else if (d.name.endsWith('.html')) pages.push(new URL(d.name, dir));
    }
  };
  walk(root);
  const carrying = pages.map((u) => fs.readFileSync(u, 'utf8')).filter((html) => html.includes("localStorage.getItem('xenon.site.theme')"));
  assert.ok(carrying.length > 150, String(carrying.length));
  const line = (html) => html.split(/\r?\n/).find((l) => l.includes("localStorage.getItem('xenon.site.theme')"));
  assert.equal(new Set(carrying.map(line)).size, 1, 'one snippet, word for word');
  assert.match(line(carrying[0]), /xenon\.site\.strip\.until/);
  assert.match(line(carrying[0]), /setAttribute\('data-strip',''\)/);
  assert.match(line(carrying[0]), /addEventListener\('load',function\(\)\{[^}]*removeAttribute\('data-strip'\)/);
  for (const tool of ['tools/build-seo.mjs', 'tools/build-releases.mjs']) {
    assert.ok(fs.readFileSync(new URL('../../' + tool, import.meta.url), 'utf8').includes(line(carrying[0])), tool);
  }
  const css = fs.readFileSync(new URL('../../docs/site.css', import.meta.url), 'utf8');
  assert.match(css, /html\[data-strip\] body::before \{ content: ""; display: block; height: 44px; \}/);
  assert.match(css, /@media \(max-width: 899px\) \{ html\[data-strip\] body::before \{ height: 52px; \} \}/);
  assert.match(src, /\.xp-strip\{position:sticky;top:0;z-index:31;height:44px/);
  assert.match(src, /@media \(max-width:899px\)\{\.xp-strip\{height:52px\}/);
});

test('a picture that does not load takes its box with it', async () => {
  const feed = { promos: [promo({ id: 'river-strip', entryId: 'river', format: 'strip', slice: { x: 0, y: 0.5, w: 1 }, poster: 'https://assets.xenon-app.com/community/promo/river.webp', video: undefined })] };
  const dom = await run({ feed });
  const img = dom.all().find((n) => n.tagName === 'IMG');
  assert.ok(img, 'the still is drawn');
  img.on.error();
  assert.equal(dom.all().some((n) => dom.hasClass(n, 'xp-media')), false, 'no empty box where the picture was');
});

test('nothing in the check for open things points at markup that is gone', () => {
  assert.doesNotMatch(src, /\.lb\.open|\[data-lightbox\]/);
  assert.match(src, /dialog\[open\], #xc-consent:not\(\[hidden\]\)/);
});

// A card in the corner on a computer: narrower, so it stays in the margin on more screens; the
// site's panel corner; and the words say what it does, which is not "covers nothing".
test('the corner card sits on the site\'s corners and does not claim to cover nothing', () => {
  assert.match(src, /\.xp-corner\{position:fixed;right:24px;bottom:24px;z-index:85;width:300px;[^}]*border-radius:10px;overflow:hidden/);
  assert.match(src, /\.xp-go\{[^}]*border-radius:6px/);
  assert.doesNotMatch(src, /covers nothing|over the margin, not the text|rounded surfaces/);
});

// The cookie bar in the site's own hand: a flat sheet that is simply there, both answers side by
// side at the same weight, the link at the end of the words so a phone gives it no row of its own.
test('the cookie box is a flat sheet, with no blur and no entrance', () => {
  const consent = fs.readFileSync(new URL('../../docs/consent.js', import.meta.url), 'utf8');
  assert.doesNotMatch(consent, /backdrop-filter|translateY|transition:opacity|requestAnimationFrame/);
  assert.doesNotMatch(consent, /--bone-|flex-direction:column/);
  assert.match(consent, /#xc-consent \.xc-row\{display:grid;grid-template-columns:1fr 1fr;gap:10px\}/);
  assert.match(consent, /#xc-consent button\{[^}]*border-radius:6px/);
  assert.match(consent, /seven languages/);
  // The first stop for a keyboard, not the last one after the whole page.
  assert.match(consent, /document\.body\.insertBefore\(box, document\.body\.firstChild\)/);
});

// One ask at a time on a phone: with the strip up, the drawer would take close to 40% of the screen
// and two packs would be asking at once. It waits and is not used up, so it can still come.
test('render: on a phone the drawer waits while a strip is up, and comes once the strip is closed', async () => {
  const phone = await run({ wide: false });
  scrollTo(phone, 1100);
  assert.equal(panelOf(phone), undefined, 'not beside the strip');
  assert.doesNotMatch(String(phone.session.getItem('xenon.site.promo.v2')), /panel:river/, 'waiting does not spend its one showing');
  closeOf(phone).on.click();
  scrollTo(phone, 1150);
  assert.ok(panelOf(phone));
});

// Guide pages leave 278 px beside the text at 1440 and 320 at 1536: the 300 px card went over the
// ends of the lines. From 1600 the wide card fits again (348 px).
test('the corner card narrows so a 1440 window keeps the ends of the lines', () => {
  assert.match(src, /@media \(max-width:1599px\)\{\.xp-corner\{width:256px;right:16px;bottom:16px\}\.xp-corner \.xp-name\{font-size:30px\}\}/);
});

test('render: no panel over the install steps, and it is not spent there', async () => {
  const dom = await run({ path: '/phone.html', steps: true });
  scrollTo(dom, 2000);
  assert.equal(panelOf(dom), undefined);
  assert.doesNotMatch(dom.session.getItem('xenon.site.promo.v2') || '', /"panel:/);
});
