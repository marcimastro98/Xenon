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
  const DECKS = 'shared/src/ready-decks.js';
  const DECK_SETTLE_FRAMES = 30;   // at most about half a second of frames waiting for the Deck's tile to settle
  // Why a page was not added, as the words that say it.
  const WORDS = Object.freeze({
    full: ['preset_page_limit', 'Maximum number of pages reached'],
    nothing: ['starter_page_nothing', 'Every tile of this layout is already on your pages.'],
    busy: ['starter_page_busy', 'Answer the card on the screen first.'],
    failed: ['starter_page_failed', 'The page could not be added. Try again.'],
  });
  // A Deck in a phone's column grows with its rows: it has room for a whole one, whatever it measures.
  const COLUMN_ROOM = Object.freeze({ cols: 4, rows: 4 });
  let asked = null;

  const tr = (key, fallback) => {
    const said = typeof window.t === 'function' ? window.t(key) : key;
    return said && said !== key ? said : fallback;
  };
  const read = (path) => fetch(SERVER + path, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  function script(src, here) {
    if (here()) return Promise.resolve();
    return new Promise((resolve) => {
      const tag = document.createElement('script');
      tag.src = src;
      tag.addEventListener('load', resolve);
      tag.addEventListener('error', resolve);   // no table: `add` says it failed
      document.head.append(tag);
    });
  }
  const table = () => Promise.all([script(TABLE, () => window.Xenon?.starterPresets), script(DECKS, () => window.Xenon?.readyDecks)]);

  // The table, what this PC can do and what its apps say (signs only), asked once per page.
  function ready() {
    asked ||= Promise.all([read('/actions/catalog'), read('/api/starter/facts'), table()])
      .then(([catalog, apps]) => ({ can: catalog?.capabilities || {}, found: apps?.found }));   // undefined = not known (a phone is not told)
    return asked;
  }

  // The table once it is here; without it the next call asks again.
  async function tableNow() {
    const facts = await ready();
    const T = window.Xenon?.starterPresets || null;
    if (!T) asked = null;
    return { T, facts };
  }

  const nameOf = (T, id) => tr('starter_name_' + id, T.NAMES[id]);

  // The layouts this PC can have, by name, for the row that offers them; [] where the table did not arrive.
  async function names() {
    const { T, facts } = await tableNow();
    return T ? T.offered(facts).map((id) => ({ id, name: nameOf(T, id) })) : [];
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
    const res = window.DashboardPresets.insertPreset(layout, { kind: 'page', name: nameOf(T, made.id), data: { items: items(made.page) } });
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

  // A key worth placing: every action of it a valid Deck action this PC can run (its `requires`, as
  // the Deck editor reads it, against /actions/catalog). A key that only shows has none.
  function runs(key, can) {
    const A = window.DeckActions;
    const tap = key.triggers?.tap;
    const steps = tap?.steps ? tap.steps.map((s) => s.action) : [tap].filter(Boolean);
    return steps.every((action) => {
      const spec = A.validateAction(action) && A.actionSpec(action.type);
      const needs = spec && (spec.requires || spec.capability?.requires);
      return spec && !(needs && can[needs] === false);
    });
  }

  // One Deck of the table (packages/core/src/ready-decks.js) in a tile of `room`, every slot taken: the
  // large live keys where they fit and the one-tap keys around them, fewer when this PC runs fewer.
  const filled = (decks, id, facts, room) => decks.fill(id, { tr, found: facts.found, runs: (key) => runs(key, facts.can), room, lay: window.DeckKeySize.lay });

  // Every ready-made Deck as this PC gets it, for the window that offers them; [] without the table.
  // Each is laid out for the tile of `instanceId`, so its picture is what a tap puts there.
  async function readyDecks(instanceId) {
    const { facts } = await tableNow();
    const room = await deckRoom(instanceId);
    const decks = window.Xenon?.readyDecks;
    return decks ? decks.IDS.map((id) => ({ id, ...filled(decks, id, facts, room) })).filter((deck) => deck.keys) : [];
  }

  // One of them on a Deck, as a new profile sized to its tile. The Deck checks it all again on
  // saving; `fit: false` keeps that grid instead of filling the tile with empty slots. Resolves true
  // when the keys landed.
  async function fillDeck(id, instanceId) {
    const { facts } = await tableNow();
    const decks = window.Xenon?.readyDecks;
    if (!decks || !window.Deck?.applyGenesisDeck || !window.DeckActions) return false;
    const spec = filled(decks, id, facts, await deckRoom(instanceId));
    return !!spec && window.Deck.applyGenesisDeck({ ...spec, instanceId, fit: false });
  }

  // A preset that has a Deck (Gaming) fills its tile. A Deck that already has keys is left alone.
  async function seedDeck(id, pageId) {
    const { T } = await tableNow();
    const deck = T?.PRESETS[id]?.deck;
    const instanceId = deck && pageId ? deckOn(getDashboardLayout(), pageId) : null;
    return !!instanceId && !deckHasKeys(instanceId) && fillDeck(deck, instanceId);
  }

  // How many large keys the Deck's tile holds, measured once it is drawn; undefined while it is not.
  // The tile is measured once it stops changing size: the page is still settling when the layout
  // is applied, and one early read saved a whole Gaming Deck as one key (28 Nov 2026).
  async function deckRoom(instanceId) {
    const frame = () => new Promise((done) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => done()) : done()));
    const measure = () => {
      const tile = [...document.querySelectorAll('[data-dashboard-widget="deck"]')]
        .find((el) => (el.getAttribute('data-dashboard-instance') || 'deck') === instanceId);
      const well = tile?.querySelector('.deck-well');
      if (well?.closest?.('.is-stacked')) return COLUMN_ROOM;
      return (well && window.Deck?.wellSize?.(well)) || null;
    };
    let size = null;
    for (let i = 0; i < DECK_SETTLE_FRAMES; i += 1) {
      await frame();
      const now = measure();
      if (!now) break;   // not drawn: the table's grid
      if (now === COLUMN_ROOM) return now;
      if (size && Math.abs(now.w - size.w) < 1 && Math.abs(now.h - size.h) < 1) break;
      size = now;
    }
    if (!(size?.w > 20 && size.h > 20) || !window.DeckModel?.gridForSize) return undefined;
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
        line: tr('starter_page_line', 'This is the {name} page.').replace('{name}', nameOf(T, id)),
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

  window.StarterPage = { names, add, addForBit, seedDeck, readyDecks, fillDeck };
})();
