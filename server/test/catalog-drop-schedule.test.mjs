// The Store's news (js/store-catalog/catalog-drop.js) as Bit's messages, run against DOM stubs
// with a clock the test moves, through the real client (js/ai/bit-messages.js), the real
// inbox (bit-messages.js) and the engine's real rules (store-drops/drop-rules.js).
//
// The rules: every paid drop of the last 30 days that the user does not already have
// becomes ONE message, once ever (publish A: A; publish B: B); nothing opens on screen
// when it is filed, the inbox decides when it is its turn; the month's main drop is
// filed for the stage; off only through the monthlyDrops switch, which starts ON for
// everybody (decided 2026-09-28).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createBitMessages } = require('../ai/bit-messages.js');
const rules = require('../store-drops/drop-rules.js');

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const DAY = 24 * 3600 * 1000;
const NOW = Date.UTC(2026, 8, 28, 9, 0, 0);
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString().slice(0, 10);

function inboxFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-drop-')), 'bit-messages.json');
}

// One page: the inbox and the settings persist across them.
function dashboard({ hubSettings = {}, packages = [], file = inboxFile() } = {}) {
  let clock = NOW;
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [clock])); }
    static now() { return clock; }
  }
  const mk = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  });
  const sessionMap = new Map();
  const opened = [];
  const body = { classList: { contains: () => false }, append(n) { opened.push(n); } };
  // Enough of an element for the words the card is given: what is appended, read back as text.
  const node = () => {
    const n = {
      parts: [], className: '', style: { setProperty() {} },
      append(...xs) { n.parts.push(...xs); },
      get textContent() { return n.parts.map((p) => (typeof p === 'string' ? p : p.textContent)).join(''); },
      set textContent(v) { n.parts = [String(v)]; },
    };
    return n;
  };
  const document = {
    body, hidden: false, createElement: () => node(),
    documentElement: { lang: 'en', hasAttribute: () => false },
    querySelector: () => null, getElementById: () => null,
    addEventListener() {}, removeEventListener() {},
  };
  const inbox = createBitMessages({ file, now: () => clock, log: { warn() {} } });
  let catalog = [];
  let down = false;
  let asks = 0;
  let asked = '';
  const timeouts = [];
  const kinds = {};
  const window = {
    CommunityGallery: {},
    CustomWidget: { getPackages: async () => ({ packages }), cachedPackages: () => packages },
    addEventListener() {},
  };
  const g = {
    window, document, localStorage: mk(new Map()), sessionStorage: mk(sessionMap), Date: FakeDate,
    hubSettings, requestAnimationFrame: (fn) => fn(),
    // The engine's address, answered by its own rules (server/store-drops/routes.js).
    apiJson: async (url) => {
      if (!url.startsWith('/api/community/drops?')) return { ok: false };
      asks++;
      asked = url;
      const pkgIds = new URL('http://x' + url).searchParams.get('pkgs').split(',').filter(Boolean);
      return { ok: true, drops: rules.select(catalog, { now: clock, installs: hubSettings.contentInstalls, pkgIds }) };
    },
    fetch: async (url, opts) => {
      if (down) return { ok: false };
      assert.equal(url, '/bit/messages/file');
      await inbox.post(JSON.parse(opts.body));
      return { ok: true, json: async () => ({ ok: true }) };
    },
    setTimeout: (fn, ms) => { timeouts.push(ms); if (ms < 1000) setTimeout(fn, 0); return 0; },
    clearTimeout() {},
  };
  const load = (src) => { const n = Object.keys(g); new Function(...n, src)(...n.map((k) => g[k])); };
  load(read('js/ai/bit-messages.js'));
  // What the channel adds to its card is kept where the test can ask it.
  window.BitMessages = { ...window.BitMessages, kind: (name, parts) => { kinds[name] = parts; } };
  load(read('js/store-catalog/catalog-drop.js'));

  const stored = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')).messages; } catch { return []; }
  };
  return {
    timeouts, opened, file, inbox, stored, kinds, window,
    get asked() { return asked; },
    set catalog(v) { catalog = v; },
    set down(v) { down = v; },
    get asks() { return asks; },
    advance(ms) { clock += ms; },
    // The ids this start added to the inbox.
    async start() {
      const before = new Set(stored().map((m) => m.id));
      await window.CatalogDrop.checkOnStart();
      return stored().map((m) => m.id).filter((id) => !before.has(id));
    },
  };
}

const pack = (id, daysAgo, extra) => Object.assign({ id, kind: 'bundle', name: id, locked: true, addedAt: iso(daysAgo) }, extra);

test('publish A: a message about A. Publish B: a message about B, and A is not sent twice', async () => {
  const d = dashboard();
  d.catalog = [pack('a', 2, { description: 'A pack about things' })];
  assert.deepEqual(await d.start(), ['drop:a']);
  const m = d.stored()[0];
  assert.equal(m.kind, 'drop');
  assert.equal(m.title, 'a');
  assert.equal(m.body, 'A pack about things');
  assert.equal(m.entryId, 'a');
  assert.equal(m.action.type, 'store', 'its button opens the entry in the Store, it never buys');
  assert.equal(m.media.url, 'https://assets.xenon-app.com/community/shots/a.webp', 'the picture comes from the id');
});

test('across sessions each drop is one message, ever', async () => {
  const file = inboxFile();
  let d = dashboard({ file });
  d.catalog = [pack('a', 2)];
  assert.deepEqual(await d.start(), ['drop:a']);
  d = dashboard({ file });
  d.catalog = [pack('a', 3), pack('b', 0)];
  assert.deepEqual(await d.start(), ['drop:b']);
  d = dashboard({ file });
  d.catalog = [pack('a', 4), pack('b', 1)];
  assert.deepEqual(await d.start(), [], 'both already filed');
});

test('filing opens nothing on screen, and limited editions go first', async () => {
  const d = dashboard();
  d.catalog = [pack('a', 1), pack('lim', 1, { locked: false, limited: { dropId: 'lim', total: 50, claimed: 3 } })];
  assert.deepEqual(await d.start(), ['drop:lim', 'drop:a']);
  assert.equal(d.opened.length, 0, 'nothing was added to the page');
  const src = read('js/store-catalog/catalog-drop.js');
  assert.doesNotMatch(src, /xdrop-overlay|aria-modal|whenIdle/, 'this file draws nothing over the page');
});

test('a page left open learns of a drop published later', async () => {
  const d = dashboard();
  d.catalog = [pack('a', 1)];
  assert.equal((await d.start()).length, 1);
  d.advance(3 * 3600 * 1000);
  assert.deepEqual(await d.start(), [], 'nothing new: nothing filed twice');
  d.catalog = [pack('a', 1), pack('b', 0)];
  assert.deepEqual(await d.start(), ['drop:b']);
  assert.equal(d.asks, 3, 'every look asks the engine, which keeps the catalog');
});

test('the main drop of the month is filed for the stage, the others for a card', async () => {
  const d = dashboard();
  d.catalog = [pack('main', 2, { featured: 'main' }), pack('other', 1)];
  await d.start();
  assert.deepEqual(d.stored().map((m) => [m.id, m.where]).sort(), [['drop:main', 'stage'], ['drop:other', 'corner']]);
});

test('the card says what it costs with the copies left now, lists the other news and reads them together', async () => {
  const d = dashboard();
  d.catalog = [pack('a', 1, { name: 'Alpha', sparks: 300 }), pack('b', 2, { name: 'Beta' }),
    pack('lim', 1, { name: 'Gamma', locked: false, limited: { dropId: 'lim', total: 50, claimed: 47 } })];
  await d.start();
  const { card, extra, along } = d.kinds.drop;
  const msg = (id) => d.stored().find((m) => m.id === id);
  assert.equal(card.open, true);
  assert.equal(card.stays, true, 'on the dashboard it waits to be seen');
  assert.equal(card.offer(msg('drop:lim')), 'Limited edition, 3 of 50 left');
  assert.equal(card.offer(msg('drop:a')).textContent, 'Included for supporters or 300 Sparks', 'as the Store page says it');
  assert.equal(card.offer(msg('drop:b')).textContent, 'Included for supporters');
  assert.equal(card.offer({ id: 'drop:gone' }), '', 'a drop the engine no longer names falls back to its filed line');
  assert.equal(card.count(), 3);
  const body = { lines: [], append(node) { this.lines.push(node.textContent); } };
  extra(body, null, null, msg('drop:lim'));
  assert.deepEqual(body.lines, ['Also new: Alpha, Beta']);
  assert.deepEqual(along(msg('drop:lim')), ['drop:a', 'drop:b']);
  assert.equal(card.count(), 0, 'read together: nothing left behind the face');
});

test('the card wears the Store colours the engine sends, and a cover with the name when its picture fails', async () => {
  const d = dashboard();
  d.catalog = [pack('p', 1, { name: 'Strip Chart', preview: { bg: '#f6f7f1', text: '#1d2320' } }), pack('q', 2, { preview: { bg: '#777777', text: '#888888' } })];
  await d.start();
  const { card } = d.kinds.drop;
  const msg = (id) => d.stored().find((m) => m.id === id);
  const root = () => { const classes = new Set(); const vars = {}; return { classes, vars, classList: { add: (c) => classes.add(c) }, style: { setProperty: (k, v) => { vars[k] = v; } } }; };
  const p = root();
  card.dress(p, msg('drop:p'));
  assert.ok(p.classes.has('is-paper'));
  assert.deepEqual(p.vars, { '--bm-paper': '#f6f7f1', '--bm-ink': '#1d2320' });
  const q = root();
  card.dress(q, msg('drop:q'));
  assert.equal(q.classes.size, 0, 'a pair that cannot be read keeps the card as it is');
  const cover = card.art(msg('drop:p'));
  assert.equal(cover.className, 'bm-cover');
  assert.equal(cover.textContent, 'Strip Chart');
  assert.equal(card.art({ id: 'drop:gone' }), null, 'a drop the engine no longer names leaves the frame to go');
});

test('the main drop stands alone: its stage lists nothing and reads nothing else', async () => {
  const d = dashboard();
  d.catalog = [pack('main', 2, { featured: 'main' }), pack('other', 1)];
  await d.start();
  const main = d.stored().find((m) => m.id === 'drop:main');
  const body = { lines: [], append(node) { this.lines.push(node.textContent); } };
  d.kinds.drop.extra(body, null, null, main);
  assert.deepEqual(body.lines, []);
  assert.deepEqual(d.kinds.drop.along(main), []);
  assert.equal(d.kinds.drop.card.count(), 1, 'the other one still waits');
});

test('a look the inbox could not take is tried again', async () => {
  const d = dashboard();
  d.catalog = [pack('a', 1)];
  d.down = true;
  assert.deepEqual(await d.start(), []);
  d.down = false;
  assert.deepEqual(await d.start(), ['drop:a']);
});

test('only the last 30 days, and nothing already over', async () => {
  const d = dashboard();
  d.catalog = [
    pack('old', 31),
    pack('ended', 5, { activeUntil: new Date(NOW - 3600 * 1000).toISOString() }),
    pack('free', 1, { locked: false }),
  ];
  assert.deepEqual(await d.start(), [], 'nothing current and paid: no message');
});

test('what the user already has is left out', async () => {
  const d = dashboard({
    hubSettings: { contentInstalls: [{ source: 'catalog', sourceId: 'mine' }, { source: 'catalog', sourceId: 'vanguard-50-07' }] },
    packages: [{ id: 'river-pkg' }],
  });
  d.catalog = [
    pack('mine', 1),
    pack('vanguard-50', 1, { locked: false, limited: { dropId: 'vanguard-50', total: 50, claimed: 3 } }),
    pack('river', 1, { pkgId: 'river-pkg' }),
  ];
  assert.deepEqual(await d.start(), [], 'every current drop is already theirs');
  assert.match(d.asked, /pkgs=river-pkg$/, 'the engine is told which widgets are installed');
});

test('a drop bought or sold out before its turn is taken back', async () => {
  const file = inboxFile();
  let d = dashboard({ file });
  d.catalog = [pack('a', 1)];
  await d.start();
  d = dashboard({ file, hubSettings: { contentInstalls: [{ source: 'catalog', sourceId: 'a' }] } });
  d.catalog = [pack('a', 1)];
  await d.start();
  assert.deepEqual(d.stored().map((m) => m.id), [], 'unread and no longer true: gone');
});

test('an id that does not look like an id never reaches a URL', async () => {
  const d = dashboard();
  d.catalog = [pack('../../evil', 1)];
  assert.deepEqual(await d.start(), []);
});

test('the old switch does not stop it; the new switch does', async () => {
  let d = dashboard({ hubSettings: { catalogDrops: false } });
  d.catalog = [pack('a', 1)];
  assert.deepEqual(await d.start(), ['drop:a'], 'on by default, whatever was chosen for the old window');

  d = dashboard({ hubSettings: { monthlyDrops: false } });
  d.catalog = [pack('a', 1)];
  assert.deepEqual(await d.start(), [], 'off in Settings: nothing filed');
  assert.equal(d.asks, 0, 'and nothing asked');
});

test('switching it off takes back what waited unread', async () => {
  const file = inboxFile();
  let d = dashboard({ file });
  d.catalog = [pack('a', 1)];
  await d.start();
  d = dashboard({ file, hubSettings: { monthlyDrops: false } });
  d.catalog = [pack('a', 1)];
  await d.start();
  assert.deepEqual(d.stored(), []);
});

test('it looks shortly after load, then every hour and when the page comes back into view', () => {
  const d = dashboard();
  assert.ok(d.timeouts.includes(20000), 'first look shortly after load');
  const src = read('js/store-catalog/catalog-drop.js');
  assert.ok(!/setInterval\(\s*look/.test(src));
  assert.match(src, /const LOOK_EVERY = 60 \* 60 \* 1000;/);
  assert.match(src, /const loop = \(\) => setTimeout\(\(\) => \{ look\(\); loop\(\); \}, LOOK_EVERY\)/);
  assert.match(src, /if \(!document\.hidden && Date\.now\(\) - lastLook > LOOK_GAP\) look\(\);/);
});

test('a long Store description is told by its opening words, cut where a sentence or a word ends', async () => {
  const d = dashboard();
  const long = 'A frame counter that also tells you who is to blame when a game lags: this PC, the Wi-Fi, the home line or the provider. '
    + 'A row, or a panel with the route in four sectors. • You choose what shows: FPS, lows, frame time, ping. • Colours that mean something.';
  const oneSentence = 'Word '.repeat(80).trim();
  d.catalog = [pack('a', 2, { description: long }), pack('b', 1, { description: oneSentence })];
  await d.start();
  const body = (id) => d.stored().find((m) => m.id === id).body;
  assert.equal(body('drop:a'), 'A frame counter that also tells you who is to blame when a game lags: this PC, the Wi-Fi, the home line or the provider.',
    'what it is in a sentence: the rest, and the list after the first bullet, stay in the Store');
  assert.ok(body('drop:b').length <= 141, 'one long sentence is cut');
  assert.match(body('drop:b'), /Word…$/, 'on a whole word, with an ellipsis');
});
