// The ready-made Decks (packages/core/src/ready-decks.js): a window with a picture of each, and one tap
// puts it on this Deck as a new profile. Offered on a Deck with no key yet and in the list of profiles.
'use strict';

window.DeckReadyMade = (wrapper) => {
  const { el, tr } = wrapper;
  const canOffer = () => !!window.StarterPage?.readyDecks;

  // One Deck in small: its keys where they would stand, each its colour and icon.
  function picture(deck) {
    const box = el('span', 'deck-ready-pic');
    box.setAttribute('aria-hidden', 'true');
    box.style.setProperty('--cols', deck.cols);
    box.style.setProperty('--rows', deck.rows);
    for (const { key, x, y, w, h } of window.DeckKeySize.rectsOf(window.DeckKeySize.lay(deck.keys, deck.cols, deck.rows)[0], deck.cols)) {
      const cap = el('i', key.bg ? '' : 'is-plain');
      if (key.bg) cap.style.setProperty('--key-accent', key.bg);
      cap.style.gridArea = `${y + 1} / ${x + 1} / span ${h} / span ${w}`;
      cap.append(window.DeckIcons.el(key.icon.value));
      box.append(cap);
    }
    return box;
  }

  function open(instanceId) {
    const backdrop = el('div', 'deck-ed-backdrop');
    const modal = el('div', 'deck-asw deck-ready');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', tr('deck_ready_title', 'Deck pronti'));
    modal.tabIndex = -1;
    let letGo = null;
    const close = () => { letGo?.(); letGo = null; backdrop.remove(); };

    const head = el('div', 'deck-asw-head');
    const words = el('div', 'deck-asw-words');
    words.append(el('div', 'deck-ed-title', tr('deck_ready_title', 'Deck pronti')), el('div', 'deck-ed-hint', tr('deck_ready_hint', 'Tocca quello che ti somiglia. Poi puoi cambiare ogni tasto.')));
    const x = el('button', 'deck-asw-close'); x.type = 'button';
    x.setAttribute('aria-label', tr('deck_edit_cancel', 'Annulla')); x.innerHTML = window.DeckIcons.CLOSE_MARK;
    x.addEventListener('click', close);
    head.append(words, x);

    const list = el('div', 'deck-ready-list');
    const fail = () => list.replaceChildren(el('p', 'deck-ed-hint', tr('starter_page_failed', 'Non è stato possibile. Riprova.')));
    const card = (deck) => {
      const b = el('button', 'deck-ready-card'); b.type = 'button';
      b.append(picture(deck), el('b', '', deck.profile), el('span', '', tr('deck_ready_' + deck.id + '_is', '')));
      b.addEventListener('click', async () => {
        list.inert = true;
        const landed = await window.StarterPage.fillDeck(deck.id, instanceId).catch(() => false);
        if (landed) { close(); return; }
        list.inert = false;
        fail();
      });
      return b;
    };
    list.append(el('p', 'deck-ed-hint', tr('xmenu_loading', 'Caricamento')));
    window.StarterPage.readyDecks(instanceId).then((decks) => (decks.length ? list.replaceChildren(...decks.map(card)) : fail()), fail);

    modal.append(head, list);
    backdrop.append(modal);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    document.body.append(backdrop);
    letGo = window.DialogFocus.hold(modal, { onEsc: close });
  }

  /** The way in from a Deck with no key yet, over its empty slots. */
  function invite(instanceId) {
    const b = el('button', 'deck-ready-invite', tr('deck_ready_start', 'Parti da un Deck pronto')); b.type = 'button';
    b.addEventListener('click', () => open(instanceId));
    return b;
  }

  return { canOffer, open, invite };
};
