// What a Store entry is for (js/community-gallery/topics.js): the topic the hub files it under,
// run on the small DOM. Discover gets a shelf per topic (per kind while the catalog has none),
// a kind's list gets the chips of its topics with their counts, and search finds the topic's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';
import { appStringsSource } from './i18n-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { normalizeEntry } = createRequire(import.meta.url)('../store-catalog/catalog-entry-clean.js');
const read = (f) => readFileSync(path.join(here, '..', f), 'utf8').replace(/\r\n/g, '\n');
const plain = (x) => JSON.parse(JSON.stringify(x));   // arrays made in the script's realm

function rig() {
  const { document } = makeDom();
  const makeEl = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const window = { t: (k) => k };   // keys come back, so every word is the script's own English
  const ctx = vm.createContext({ window, document, makeEl });
  vm.runInContext(read('js/community-gallery/topics.js'), ctx);   // alone: it loads before the rest of the Store
  return window.CommunityGalleryTopics;
}

const entry = (id, kind, topic) => ({ id, kind, topic });

test('a topic is one of the seven ids, anything else is none', () => {
  const T = rig();
  assert.deepEqual(plain(T.TOPICS.map((x) => x.id)), ['pc', 'everyday', 'music-video', 'games', 'sports-news', 'weather', 'looks']);
  assert.equal(T.topicOf(entry('a', 'widget', 'weather')), 'weather');
  for (const bad of ['Weather', 'toString', '__proto__', '', 42, null, undefined]) assert.equal(T.topicOf(entry('a', 'widget', bad)), '');
  assert.equal(T.topicOf(null), '');
  assert.equal(T.label('music-video'), 'Music & video');
  assert.equal(T.label('nope'), '');
  assert.equal(T.viewTopic(T.viewId('games')), 'games');
  for (const view of ['', 'widget', '__pump', '__topic:nope', '__topic:', null]) assert.equal(T.viewTopic(view), '');
});

test('the server keeps the topic the hub filed an entry under, for every topic the Store knows', () => {
  const clean = (topic) => normalizeEntry({ id: 'a', kind: 'widget', name: 'A', code: 'x', topic }).topic;
  for (const { id } of plain(rig().TOPICS)) assert.equal(clean(id), id);
  for (const bad of ['Weather', 'nope', '', 42, null, undefined]) assert.equal(clean(bad), undefined);
});

test('Discover shelves by topic, mixing kinds, with the short ones and the unfiled under More', () => {
  const T = rig();
  const pool = [
    entry('w1', 'widget', 'weather'), entry('w2', 'ambient', 'weather'), entry('w3', 'bundle', 'weather'),
    entry('g1', 'widget', 'games'), entry('x', 'theme', undefined),
  ];
  const { sets, rest } = T.shelves(pool, { min: 3, kinds: ['theme', 'widget'], kindLabel: (k) => 'kind:' + k });
  assert.deepEqual(plain(sets.map((s) => [s.title, s.more, s.items.map((e) => e.id)])), [['Weather', '__topic:weather', ['w1', 'w2', 'w3']]]);
  assert.deepEqual(plain(rest.map((e) => e.id)), ['g1', 'x']);
});

test('a catalog published before topics keeps its shelves by kind', () => {
  const T = rig();
  const pool = [entry('a', 'theme'), entry('b', 'theme'), entry('c', 'theme'), entry('d', 'widget')];
  const { sets, rest } = T.shelves(pool, { min: 3, kinds: ['theme', 'widget'], kindLabel: (k) => 'kind:' + k });
  assert.deepEqual(plain(sets.map((s) => [s.title, s.more])), [['kind:theme', 'theme']]);
  assert.deepEqual(plain(rest.map((e) => e.id)), ['d']);
});

test("a kind's list gets the chips of its topics with their counts, and none with one topic", () => {
  const T = rig();
  const list = [entry('a', 'widget', 'pc'), entry('b', 'widget', 'pc'), entry('c', 'widget', 'weather'), entry('d', 'widget')];
  const picked = [];
  const row = T.chips(list, 'pc', (id) => picked.push(id));
  const chips = row.children;
  const words = (b) => b.children.filter((c) => c.tagName.toLowerCase() !== 'svg').map((c) => c.textContent);
  assert.deepEqual(chips.map(words), [['All', '4'], ['PC & hardware', '2'], ['Weather', '1']]);
  // A topic's chip shows its picture first; All has none.
  assert.deepEqual(chips.map((b) => b.children[0].tagName.toLowerCase() === 'svg'), [false, true, true]);
  assert.match(chips[1].children[0].children[0].getAttribute('d'), /^M[\d.]/);
  assert.deepEqual(chips.map((b) => b.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  chips[2].click(); chips[0].click();
  assert.deepEqual(picked, ['weather', '']);
  assert.equal(T.chips([entry('a', 'widget', 'pc'), entry('b', 'widget')], '', () => {}), null);
});

test('search finds what is filed under a topic by its name, in any language, and a kind by its name', () => {
  const T = rig();
  const sports = T.searchText(entry('a', 'widget', 'sports-news'));
  assert.ok(sports.startsWith('Sports & news '));
  for (const word of ['notizie', 'deportes', 'nachrichten', 'ニュース', 'football']) assert.ok(sports.includes(word), word);
  // "giochi" typed with the app in English still finds the games.
  assert.ok(T.searchText(entry('a', 'widget', 'games')).includes('giochi'));
  assert.equal(T.searchText(entry('a', 'widget')), '');
  for (const [id, words] of Object.entries(T.WORDS)) {
    assert.ok(T.TOPICS.some((x) => x.id === id), id);
    for (const w of words) assert.equal(w, w.toLowerCase(), id + ' ' + w);   // the query is lowercased
  }
  const order = read('js/community-gallery/order.js');
  assert.match(order, /window\.CommunityGalleryTopics\.searchText\(entry\),\n\s*kindLabel\(entry\.kind\), railLabel\(entry\.kind\)/);
  // The kind's names are handed in, as the split tool writes a factory (restructure-browser-state).
  assert.match(order, /const \{ storeState, kindLabel, railLabel, descOf \} = wrapper;/);
  assert.match(read('js/community-gallery/community-gallery.js'), /CommunityGalleryOrder\(\{ storeState, kindLabel, railLabel, descOf \}\)/);
});

test("a topic's search words hold its name in each of the 11 languages", () => {
  const T = rig();
  const i18n = vm.runInNewContext(appStringsSource() + '\ni18n;', { window: {}, navigator: { language: 'en' }, localStorage: { getItem: () => null }, document: { documentElement: {} } });
  for (const { id } of T.TOPICS) {
    for (const lang of ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl']) {
      const name = i18n[lang]['gallery_topic_' + id.replace('-', '_')].toLowerCase();
      assert.ok(T.WORDS[id].includes(name), `${lang} "${name}" missing from ${id}`);
    }
  }
});

test('More like this: the same kind for the same thing, then the topic, then the kind, at most max', () => {
  const T = rig();
  const me = entry('me', 'widget', 'games');
  const all = [entry('w-pc', 'widget', 'pc'), entry('b-games', 'bundle', 'games'), me, entry('w-games', 'widget', 'games'),
    entry('t-looks', 'theme', 'looks'), entry('w-none', 'widget'), entry('w-games-2', 'widget', 'games'), null];
  assert.deepEqual(plain(T.related(me, all, 12).map((e) => e.id)), ['w-games', 'w-games-2', 'b-games', 'w-pc', 'w-none']);
  assert.deepEqual(plain(T.related(me, all, 2).map((e) => e.id)), ['w-games', 'w-games-2']);
  // No topic: the same kind, in catalog order.
  assert.deepEqual(plain(T.related(entry('x', 'widget'), all, 12).map((e) => e.id)), ['w-pc', 'me', 'w-games', 'w-none', 'w-games-2']);
});

test('the limited page ends with what is on sale only until a date, the soonest first', () => {
  const { document } = makeDom();
  const makeEl = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const window = {
    CommunityGalleryWords: { t: (_k, fb) => fb, el: makeEl },
    CommunityGalleryLayout: { SEE_ALL_FROM: 6 },
    matchMedia: () => ({ matches: true }),
  };
  const ctx = vm.createContext({ window, document, requestAnimationFrame: () => 0, Date });
  vm.runInContext(read('js/community-gallery/shelves.js'), ctx);
  const renderCard = (e) => { const c = makeEl('div'); c.dataset = { id: e.id }; c.textContent = e.id; return c; };
  const { endingShelf } = window.CommunityGalleryShelves({ heroBanner: () => null, renderCard, icon: () => makeEl('span'), goView: () => {} });
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const all = [{ id: 'late', activeUntil: day(9) }, { id: 'gone', activeUntil: day(-1) }, { id: 'drop', limited: { total: 5 }, activeUntil: day(2) },
    { id: 'soon', activeUntil: day(1) }, { id: 'always' }, { id: 'junk', activeUntil: 'nope' }];
  const shelf = endingShelf(all);
  assert.equal(shelf.querySelector('h2').textContent, 'On sale for a short time');
  assert.deepEqual(plain(shelf.querySelector('.cst-row').children.map((c) => c.textContent)), ['soon', 'late']);
  assert.equal(endingShelf([{ id: 'always' }, { id: 'gone', activeUntil: day(-1) }]), null);
  const js = read('js/community-gallery/community-gallery.js');
  assert.match(js, /renderPoster\);\n\s*return void frag\.append\(\.\.\.\[endingShelf\(all\)\]\.filter\(Boolean\)\);/);
});

test('the Store wires topics in: loaded before the Store, shelves, chips, views and the fact', () => {
  // Before the Store's own files, on a line the page already had: a line of its own would make
  // the page longer, and the Store's split files load in a row.
  assert.match(read('index.html'), /sparks-store\.js"><\/script><script src="js\/community-gallery\/topics\.js"><\/script>\n<script src="js\/community-gallery\/words\.js">/);
  const js = read('js/community-gallery/community-gallery.js');
  assert.match(js, /Topics\.shelves\(browse\.filter[^\n]*kinds: KIND_ORDER/);
  assert.match(js, /const chips = Topics\.chips\(ofKind, storeState\.topic/);
  assert.match(js, /if \(Topics\.viewTopic\(activeKind\)\) return Topics\.label/);
  assert.match(js, /const like = Topics\.related\(entry, all, SHELF_MAX\)/);
  // A search that found nothing offers the topics under Bit's box.
  assert.match(js, /const ways = Topics\.chips\(all, null, \(id\) => goView\(id \? Topics\.viewId\(id\) : ''\)\)/);
  assert.match(js, /frag\.append\(\.\.\.\[askBitBlock\(\), ways\]\.filter\(Boolean\)\)/);
  assert.match(read('js/community-gallery/price.js'), /CommunityGalleryTopics\.label\(entry\.topic\)/);
});

test('every topic and rail heading has its words in the 11 languages', () => {
  const T = rig();
  const i18n = vm.runInNewContext(appStringsSource() + '\ni18n;', { window: {}, navigator: { language: 'en' }, localStorage: { getItem: () => null }, document: { documentElement: {} } });
  const keys = [...T.TOPICS.map((x) => 'gallery_topic_' + x.id.replace('-', '_')), 'gallery_topic_filter', 'gallery_rail_kinds', 'gallery_rail_places',
    'gallery_for_screen', 'gallery_for_pump', 'gallery_ending_soon'];
  for (const lang of ['it', 'en', 'ko', 'ja', 'zh', 'es', 'fr', 'de', 'pt', 'ru', 'nl']) {
    for (const key of keys) {
      const v = i18n[lang][key];
      assert.ok(typeof v === 'string' && v.trim(), lang + ' ' + key);
      assert.doesNotMatch(v, /—/, lang + ' ' + key);
    }
  }
  assert.equal(i18n.en.gallery_topic_pc, T.label('pc'), 'the English fallback is the English word');
});

test("the site's catalog finds and draws the topics as the app does", () => {
  const T = rig();
  const site = readFileSync(path.join(here, '..', '..', 'docs', 'catalog', 'index.html'), 'utf8');
  const words = vm.runInNewContext('(' + /const TOPIC_WORDS = (\{[\s\S]*?\n {2}\});/.exec(site)[1] + ')');
  assert.deepEqual(plain(words), plain(T.WORDS));
  assert.match(site, /TOPIC_LABEL\(entry\.topic\), \.\.\.\(TOPIC_WORDS\[entry\.topic\] \|\| \[\]\), KIND_LABEL\(entry\.kind\)/);
  // Each chip's picture is the app's path.
  for (const { id } of T.TOPICS) {
    const svg = T.chips([entry('a', 'widget', id), entry('b', 'widget', id === 'pc' ? 'games' : 'pc')], '', () => {}).children
      .find((b) => b.children.some((c) => c.textContent === T.label(id))).children[0];
    const d = svg.children[0].getAttribute('d');
    assert.ok(site.includes(`'tp-${id}': '<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="${d}"/></svg>'`), id);
  }
  assert.match(site, /if \(id !== 'all'\) b\.appendChild\(cico\('tp-' \+ id\)\)/);
});

test("the site's entry dialog shows more of the same use, picked as the app picks them", () => {
  const T = rig();
  const site = readFileSync(path.join(here, '..', '..', 'docs', 'catalog', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const start = site.indexOf('  function relatedTo(entry, max) {');
  const fn = site.slice(start, site.indexOf('\n  }\n', start) + 4);
  const list = [entry('a', 'widget', 'games'), entry('b', 'theme', 'games'), entry('c', 'widget', 'pc'), entry('d', 'widget', ''),
    entry('e', 'bg', 'looks'), entry('f', 'widget', 'games'), entry('g', 'theme', 'looks')];
  const relatedTo = vm.runInNewContext(`(entries) => { ${fn} return relatedTo; }`)(list);
  for (const e of list) assert.deepEqual(plain(relatedTo(e, 4).map((x) => x.id)), plain(T.related(e, list, 4).map((x) => x.id)), e.id);
  assert.match(site, /const more = detailMore\(entry\); if \(more\) body\.appendChild\(more\);/);
  assert.match(site, /if \(!detailEl\.open\) detailEl\.showModal\(\); else name\.focus\(\);/);
  for (const lang of ['More like this', 'Altri simili', 'Más como este', 'Dans le même style', '似たもの', '비슷한 항목', '更多类似内容']) {
    assert.ok(site.includes(`'dt.more': '${lang}'`), lang);
  }
});
