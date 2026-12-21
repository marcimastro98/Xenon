'use strict';
// What the add panels say when a search finds nothing good among the widgets on this PC:
// up to three free widgets of the Store that match, and the way to the Store. The "+"
// panel (js/grid/dashboard-palette.js) and the Xenon menu's Add list
// (js/menu/xenon-menu-widgets.js) share the rule and draw with their own cards.
//
// The Store describes its widgets in English. A person searches in their own language, so
// the tags in STORE_WORDS also match by the words of `store_kw_<tag>` in js/i18n.
((root, factory) => {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? { FuzzyFind: require('../fuzzy-find.js'), PaletteModel: require('./palette-model.js') } : root);
  if (node) module.exports = api;
  if (root) root.StoreSuggest = api;
})(typeof window !== 'undefined' ? window : null, (deps) => {
  const MOST = 3;
  // Below it a match is a guess: a typo or a piece of another word. A search whose best
  // widget is under it gets the Store's too.
  const SURE = 0.4;
  const STORE_WORDS = Object.freeze(['clock', 'training', 'prayer', '2fa', 'maps', 'air-quality', 'teleprompter', 'task-manager']);
  const wordsKey = (tag) => 'store_kw_' + tag.replace(/-/g, '_');

  // A widget anyone can add now, on this system and version, that is not here already.
  function isFree(e, installed) {
    return !!e && e.kind === 'widget' && !e.supportersOnly && !e.locked && !e.limited && !e.sparks
      && !e.needsNewerApp && !e.notHere && !installed.includes(e.pkgId);
  }

  function fieldsOf(e, dict, lang) {
    const tags = Array.isArray(e.tags) ? e.tags.map(String) : [];
    const words = STORE_WORDS.filter((tag) => tags.includes(tag));
    return [
      { text: String(e.name), weight: 1, fuzzy: true },
      ...tags.map((text) => ({ text, weight: 0.9 })),
      ...words.flatMap((tag) => deps.FuzzyFind.i18nFields(dict, wordsKey(tag), 0.9, { lang })),
    ];
  }

  // The entries to offer for `query`, best first.
  function find(entries, query, { dict = {}, lang = 'en', installed = [] } = {}) {
    const free = (Array.isArray(entries) ? entries : []).filter((e) => isFree(e, installed));
    const index = deps.FuzzyFind.createIndex(free.map((e) => ({ entry: e, fields: fieldsOf(e, dict, lang) })));
    return deps.FuzzyFind.search(index, query, { limit: MOST }).filter((r) => r.score >= SURE).map((r) => r.entry.entry);
  }

  // Asked once per page (the server keeps its own cache); offline it is asked again next time.
  let asked = null;
  function catalog(server) {
    asked ||= fetch((server || '') + '/api/community/catalog').then((r) => r.json())
      .then((c) => (Array.isArray(c?.entries) ? c.entries : Promise.reject(new Error('no catalog'))))
      .catch(() => { asked = null; return []; });
    return asked;
  }

  // ctx: { server, installed, live(), show(entries) }. `show` runs once the Store has answered,
  // unless `live` says the person has typed something else or left.
  async function offer(query, ctx) {
    const entries = await catalog(ctx.server);
    if (!ctx.live()) return;
    const dict = typeof i18n === 'object' ? i18n : {};
    ctx.show(find(entries, query, { dict, lang: typeof lang === 'string' ? lang : 'en', installed: ctx.installed }));
  }

  const shotOf = (entry) => deps.PaletteModel.storeShot(entry);

  return Object.freeze({ MOST, SURE, STORE_WORDS, wordsKey, find, offer, shotOf });
});
