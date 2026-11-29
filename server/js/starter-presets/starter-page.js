'use strict';

// A starter layout on a dashboard somebody already arranged (Settings → General → Starter
// layouts, and Bit's add_starter_page): a NEW page with the layout's tiles as this PC gets them
// (packages/core/src/starter-presets.js, resolve). Nothing on the person's pages moves: a tile
// that already stands on one of them and cannot be shown twice is left out, and the page is then
// packed so it has no holes. The page comes with the card of js/look/look-trial.js: keep it, or
// put the dashboard back as it was. A new install does not come through here: its first page
// takes the layout (js/usage-ask/steps.js).
(() => {
  const TABLE = 'shared/src/starter-presets.js';
  const DECK_SETTLE_FRAMES = 30;   // at most about half a second of frames waiting for the Deck's tile to settle
  // Why a page was not added, as the words that say it.
  const WORDS = Object.freeze({
    full: ['preset_page_limit', 'Maximum number of pages reached'],
    nothing: ['starter_page_nothing', 'Every tile of this layout is already on your pages.'],
    busy: ['starter_page_busy', 'Answer the card on the screen first.'],
    failed: ['starter_page_failed', 'The page could not be added. Try again.'],
  });
  let asked = null;

  const tr = (key, fallback) => {
    const said = typeof window.t === 'function' ? window.t(key) : key;
    return said && said !== key ? said : fallback;
  };
  const read = (path) => fetch(SERVER + path, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  function table() {
    if (window.Xenon?.starterPresets) return Promise.resolve();
    return new Promise((resolve) => {
      const tag = document.createElement('script');
      tag.src = TABLE;
      tag.addEventListener('load', resolve);
      tag.addEventListener('error', resolve);   // no table: `add` says it failed
      document.head.append(tag);
    });
  }

  // The table, what this PC can do and what its apps say (signs only), asked once per page.
  function ready() {
    asked ||= Promise.all([read('/actions/catalog'), read('/api/starter/facts'), table()])
      .then(([catalog, apps]) => ({ can: catalog?.capabilities || {}, found: apps?.found || [] }));
    return asked;
  }

  // The table once it is here; without it the next call asks again.
  async function tableNow() {
    const facts = await ready();
    const T = window.Xenon?.starterPresets || null;
    if (!T) asked = null;
    return { T, facts };
  }

  // The layouts by name, for the row that offers them; [] where the table did not arrive.
  async function names() {
    const { T } = await tableNow();
    return T ? T.IDS.map((id) => ({ id, name: T.NAMES[id] })) : [];
  }

  // The places as the items of a page preset (js/presets/dashboard-presets.js).
  const items = (places) => places.map((p) => (p.type === 'group' ? { ...p, autoTabByMedia: p.byMedia } : p));

  // Every tile that stands on a page, tabbed or not.
  const tilesOn = (layout, pageId) => [...new Set([
    ...Object.keys(layout.widgets).filter((id) => layout.widgets[id].visible && layout.widgets[id].page === pageId),
    ...(layout.copies || []).filter((c) => c.page === pageId).map((c) => c.id),
    ...Object.values(layout.groups || {}).filter((g) => g.page === pageId).flatMap((g) => g.members),
  ])].sort();

  // Keys the person put on a Deck: theirs, never the page's to fill.
  const deckHasKeys = (instanceId) => window.Deck?.hasKeys?.(instanceId) === true;

  // A Deck the person set up is theirs: the page gets a new Deck where theirs would have
  // stood, and theirs stays as it was (hidden, with its keys and its place).
  function ownDeck(layout, theirs, pageId) {
    if (!theirs || theirs.visible || deckOn(layout, pageId) !== 'deck' || !deckHasKeys('deck')) return;
    const placed = layout.widgets.deck;
    const taken = new Set([...Object.keys(layout.widgets), ...(layout.copies || []).map((c) => c.id)]);
    let id;
    do id = 'deck~' + Math.random().toString(36).slice(2, 6); while (taken.has(id));
    const copy = { id, widget: 'deck', x: placed.x, y: placed.y, w: placed.w, h: placed.h, page: pageId };
    if (placed.style) copy.style = placed.style;
    layout.widgets.deck = theirs;
    layout.copies = [...(layout.copies || []), copy];
  }

  // The page, built in a copy of the layout: { layout, pageId }, or { error }.
  function build(T, id, facts) {
    const made = T.resolve(id, facts);
    const layout = getDashboardLayout();
    const theirs = layout.widgets.deck && structuredClone(layout.widgets.deck);
    const res = window.DashboardPresets.insertPreset(layout, { kind: 'page', name: T.NAMES[made.id], data: { items: items(made.page) } });
    if (!res.ok) return { error: res.full ? 'full' : 'failed' };
    if (made.deck) ownDeck(layout, theirs, res.pageId);
    const landed = tilesOn(layout, res.pageId).length;
    if (!landed) return { error: 'nothing' };
    if (landed < made.tiles.length) window.DashboardGrid?.packPageItems(layout, res.pageId);
    return { layout, pageId: res.pageId };
  }

  // The Deck tile on the page: the Deck itself when the page has it, else its copy there.
  function deckOn(layout, pageId) {
    if (layout.widgets.deck?.visible && layout.widgets.deck.page === pageId) return 'deck';
    return (layout.copies || []).find((c) => c.widget === 'deck' && c.page === pageId)?.id || null;
  }

  // A key worth placing: a valid Deck action this PC can run (its `requires`, as the Deck
  // editor reads it, against /actions/catalog). Returns the key with its checked action, or null.
  function runnable(key, can) {
    const A = window.DeckActions;
    const tap = A.validateAction(key.triggers.tap);
    const spec = tap && A.actionSpec(tap.type);
    const needs = spec && (spec.requires || spec.capability?.requires);
    return tap && !(needs && can[needs] === false) ? { ...key, triggers: { tap } } : null;
  }

  // A preset that has a Deck (Gaming) fills its tile with keys, every slot taken: as many large
  // keys as the tile holds, from the table's in its order, fewer and larger when this PC runs
  // fewer. The Deck checks the whole profile again on saving; `fit: false` keeps that grid
  // instead of filling the tile with empty slots. A Deck that already has keys is left alone.
  // Resolves true when the keys landed.
  async function seedDeck(id, pageId) {
    const { T, facts } = await tableNow();
    const spec = T?.deckKeys(T.PRESETS[id]?.deck, tr, facts);
    const instanceId = spec && pageId ? deckOn(getDashboardLayout(), pageId) : null;
    if (!instanceId || !window.Deck?.applyGenesisDeck || !window.DeckActions || deckHasKeys(instanceId)) return false;
    const fit = spec.keys.map((k) => runnable(k, facts.can)).filter(Boolean);
    const grid = T.deckGrid(await deckRoom(instanceId, spec), fit.length);
    const keys = fit.slice(0, grid.cols * grid.rows);
    return keys.length > 0 && window.Deck.applyGenesisDeck({ ...spec, ...grid, keys, instanceId, fit: false });
  }

  // How many large keys the Deck's tile holds, measured once it is drawn; the table's own grid
  // while it is not.
  // The tile is measured once it stops changing size: the page is still settling when the layout
  // is applied, and one early read saved a whole Gaming Deck as one key (28 Nov 2026).
  async function deckRoom(instanceId, spec) {
    const frame = () => new Promise((done) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => done()) : done()));
    const measure = () => {
      const tile = [...document.querySelectorAll('[data-dashboard-widget="deck"]')]
        .find((el) => (el.getAttribute('data-dashboard-instance') || 'deck') === instanceId);
      const well = tile?.querySelector('.deck-well');
      return (well && window.Deck?.wellSize?.(well)) || null;
    };
    let size = null;
    for (let i = 0; i < DECK_SETTLE_FRAMES; i += 1) {
      await frame();
      const now = measure();
      if (!now) break;   // not drawn: the table's grid
      if (size && Math.abs(now.w - size.w) < 1 && Math.abs(now.h - size.h) < 1) break;
      size = now;
    }
    if (!(size?.w > 20 && size.h > 20) || !window.DeckModel?.gridForSize) return { cols: spec.cols, rows: spec.rows };
    return window.DeckModel.gridForSize(size.w, size.h, 'lg');
  }

  function show(layout, pageId) {
    saveDashboardLayout(layout);
    window.DashboardPages?.rebuild();
    window.DashboardPager?.goToPage(pageId);
    if (typeof refreshDashboardLayoutEditor === 'function') refreshDashboardLayoutEditor();
  }

  // "Put it back" removes the page as it came. With something of the person's on it by then,
  // removing asks first, as removing any page does.
  function takeBack(pageId, came) {
    const same = tilesOn(getDashboardLayout(), pageId).join() === came;
    removeDashboardPage(pageId, { skipConfirm: same, skipReceipt: true });
  }

  // id: one of the table's. aside(): what must leave the screen with the change (Settings).
  // Resolves { ok: true, pageId } with the page and its card on screen, or { ok: false, error:
  // 'unknown' | 'busy' | 'full' | 'nothing' | 'failed', key, words }: `words` say why, `key` is theirs.
  async function add(id, aside) {
    const { T, facts } = await tableNow();
    const fail = (error) => {
      const [key, fallback] = WORDS[error] || WORDS.failed;
      return { ok: false, error, key, words: tr(key, fallback) };
    };
    if (!T || !window.DashboardPresets || !window.LookTrial) return fail('failed');
    if (!T.IDS.includes(id)) return fail('unknown');
    const built = build(T, id, facts);
    if (built.error) return fail(built.error);
    let came = '';
    const started = window.LookTrial.trial({
      words: {
        line: tr('starter_page_line', 'This is the {name} page.').replace('{name}', T.NAMES[id]),
        keep: tr('starter_page_keep', 'Keep it'),
        back: tr('starter_page_back', 'Put it back as it was'),
      },
      mountBit: (host) => window.BitApp?.mount(host, { mood: 'idle', fidgets: false, label: 'Bit' }) || null,
      apply: () => {
        aside?.();
        show(built.layout, built.pageId);
        seedDeck(id, built.pageId).catch((err) => console.warn('[starter] Deck keys not placed:', err));
        came = tilesOn(getDashboardLayout(), built.pageId).join();
      },
      revert: () => takeBack(built.pageId, came),
    });
    return started ? { ok: true, pageId: built.pageId } : fail('busy');
  }

  // Bit's add_starter_page: nobody is at Settings to read why not, so a toast says it.
  async function addForBit(id) {
    const res = await add(id);
    if (!res.ok && typeof showHubToast === 'function') showHubToast('Bit', res.words, '');
    return res;
  }

  window.StarterPage = { names, add, addForBit, seedDeck };
})();
