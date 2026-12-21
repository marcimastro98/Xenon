'use strict';
// The Add list of the Xenon menu when its search finds nothing: the free widgets of the
// Store that match (js/look/store-suggest.js), drawn with the list's own cards; a tap opens
// that widget's page in the Store. The way to the whole Store is the row under the list.
(() => {
  // ctx: { el, tt, addCard, perform, server, installed, live }
  function draw(list, query, ctx) {
    const { el, tt, addCard, perform } = ctx;
    const none = el('p', 'xm-empty', tt('xmenu_add_none'));
    list.appendChild(none);
    if (!query) return;
    window.StoreSuggest.offer(query, { server: ctx.server, installed: ctx.installed, live: ctx.live, show: (entries) => {
      if (!entries.length) return;
      none.replaceWith(el('h3', 'xm-tunehead', tt('palette_store_free')), ...entries.map((e) => {
        const shot = window.StoreSuggest.shotOf(e);
        const card = addCard({ label: { text: String(e.name) }, sub: { text: String(e.author || '') }, ...(shot ? { shot } : {}) });
        card.addEventListener('click', () => perform({ closes: true }, { open: 'store:entry:' + e.id }));
        return card;
      }));
    } });
  }

  window.XenonMenuStoreFind = { draw };
})();
