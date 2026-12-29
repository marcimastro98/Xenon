// Draws the live card of a Deck key (js/deck/live-cards-model.js says which one) and keeps the cards on
// screen current: when their topic is heard on the stream, and once a second for the ones with a time.
'use strict';

window.DeckLiveCards = (kit) => {
  const pc = window.DeckLiveFacesPc(kit);
  const apps = window.DeckLiveFacesApps(kit, pc);
  const strip = window.DeckNowStrip(kit, pc, apps, watch);
  const FACES = { ...pc.faces, ...apps.faces, now: strip.face };
  const Data = window.DeckLiveData;
  const TICK_MS = 1000;
  const WITH_MARK = ['music', 'obs', 'discord', 'agenda'];   // with nothing to say these show their icon
  let timer = 0;

  /** Puts the card on a key's node, over its icon and name. */
  function mount(node, key) {
    const id = window.DeckLiveCardsModel.cardOf(key);
    const face = FACES[id];
    if (!face) return;
    const card = document.createElement('div');
    card.className = 'deck-card is-' + id;
    face.make(card, key);
    if (WITH_MARK.includes(id)) card.appendChild(mark(id, key));
    node.classList.add('has-card');
    node.dataset.show = id;
    node.appendChild(card);
    watch(card, id, key);
  }

  function mark(id, key) {
    const node = document.createElement('div');
    node.className = 'deck-card-mark';
    kit.fillGlyphIcon(node, key.icon || { type: 'builtin', value: window.DeckLiveCardsModel.CARDS[id].icon });
    return node;
  }

  /** Keeps a node drawn by its face current while it is on screen: a card, or the strip's 'now'. */
  function watch(card, id, key) {
    card._deckKey = key;
    card.dataset.card = id;
    paint(card);
    follow();
  }

  const cards = (topic) => document.querySelectorAll(topic ? `.deck-root [data-card="${topic}"], .deck-root .deck-now` : '.deck-root [data-card]');
  function paint(card) {
    try { FACES[card.dataset.card].paint(card, card._deckKey, Data); } catch (err) { console.warn('[deck] card not drawn:', card.dataset.card, err); }
  }

  // Which cards are on screen, after the page has taken them in: what to ask for, and whether to tick.
  let pending = 0;
  function topics() {
    const ids = new Set([...cards()].map((card) => card.dataset.card));
    if (ids.has('now')) ids.add('agenda');
    return ids;
  }
  Data.askScreen('deck', topics);
  function follow() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const ticks = [...cards()].some((card) => FACES[card.dataset.card].tick);
      Data.want();
      if (ticks && !timer) timer = setInterval(tick, TICK_MS);
      if (!ticks) { clearInterval(timer); timer = 0; }
    });
  }
  function tick() {
    if (document.hidden) return;
    let ticking = false;
    let any = false;
    for (const card of cards()) {
      any = true;
      if (FACES[card.dataset.card].tick) { ticking = true; paint(card); }
    }
    if (!any || !ticking) follow();
  }
  const TOPIC_CARD = { media: 'music' };
  Data.onChange((topic) => {
    if (!document.hidden) for (const card of cards(TOPIC_CARD[topic] || topic)) paint(card);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const card of cards()) paint(card); });

  return { mount, strip };
};
