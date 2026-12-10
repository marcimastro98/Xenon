// What the add panel says when the filter that is on has nothing to offer.
'use strict';

(() => {
  function render(pop, filter, closePanel) {
    const tr = (k, fb) => (typeof t === 'function' ? t(k) : fb);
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
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'widget-palette-empty-btn';
      open.setAttribute('data-i18n', 'palette_open_store');
      open.textContent = tr('palette_open_store', 'Open the Store');
      open.addEventListener('click', () => { closePanel(); window.CommunityGallery.open('widget'); });
      empty.appendChild(open);
    }
    pop.appendChild(empty);
  }

  window.PaletteEmpty = { render };
})();
