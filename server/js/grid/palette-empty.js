// What the add panel says when the filter that is on, or the search, has nothing to offer.
'use strict';

(() => {
  const tr = (k, fb) => (typeof t === 'function' ? t(k) : fb);

  function storeButton(closePanel) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'widget-palette-empty-btn';
    open.setAttribute('data-i18n', 'palette_open_store');
    open.textContent = tr('palette_open_store', 'Open the Store');
    open.addEventListener('click', () => { closePanel(); window.CommunityGallery.open('widget'); });
    return open;
  }

  // A search with no good match here: the free widgets of the Store that match, drawn by
  // the panel (`draw`), or the plain words with the way to the Store.
  function search(pop, query, { closePanel, live, draw }) {
    const nothing = !pop.childElementCount;
    const empty = Object.assign(document.createElement('div'), { className: 'widget-palette-empty' });
    if (nothing) {
      empty.appendChild(document.createElement('span')).textContent = tr('palette_search_empty', 'No widget found. Try another word.');
      pop.appendChild(empty);
    }
    const store = window.CommunityGallery;
    if (typeof store?.openEntryById !== 'function') return;
    if (nothing) empty.appendChild(storeButton(closePanel));
    const installed = (window.CustomWidget?.cachedPackages?.() || []).map((p) => p?.id);
    window.StoreSuggest.offer(query, { installed, live, show: (entries) => {
      if (!entries.length) return;
      empty.remove();
      draw(entries.map((e) => ({
        base: 'custom', label: String(e.name), sub: String(e.author || ''), picture: window.StoreSuggest.shotOf(e),
        pick: () => { closePanel(); store.openEntryById(e.id); },
      })));
    } });
  }

  function render(pop, filter, closePanel) {
    const widgets = window.CustomWidget;
    // The text sits in its own span: applyTranslations rewrites the text of
    // a data-i18n element, and would take the Store button with it.
    const empty = Object.assign(document.createElement('div'), { className: 'widget-palette-empty' });
    const msg = empty.appendChild(document.createElement('span'));
    const safe = typeof hubSettings !== 'undefined' && hubSettings && hubSettings.safeMode;
    // Installed widgets made for the top bar only are never offered here: "none yet" would be untrue.
    const barOnly = !safe && (widgets?.cachedPackages?.() || []).some((p) => p && p.tile === false);
    const key = filter === 'installed' ? (safe ? 'palette_store_safe' : barOnly ? 'palette_store_bar_only' : 'palette_store_empty') : 'palette_empty';
    msg.setAttribute('data-i18n', key);
    msg.textContent = tr(key, key === 'palette_empty' ? 'Tutti i widget sono già in uso' : '');
    if (filter === 'installed' && !safe && window.CommunityGallery && typeof window.CommunityGallery.open === 'function') {
      empty.appendChild(storeButton(closePanel));
    }
    pop.appendChild(empty);
  }

  window.PaletteEmpty = { render, search };
})();
