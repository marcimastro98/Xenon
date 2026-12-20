// A quiet line at the top of the Store's Installed tab, only when iCUE is on this PC: its widgets work
// in Xenon too, and the button opens the import (icue-import.js). Nothing shows without iCUE, or when
// the list cannot be read. The list is asked for once per page.
(() => {
  'use strict';

  const t = (key, fallback) => (typeof window.t === 'function' ? window.t(key, fallback) : fallback);
  let listing = null;

  function widgets() {
    if (!listing) {
      listing = fetch(SERVER + '/sdk/icue/widgets')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (d && d.ok && Array.isArray(d.widgets) ? d.widgets : []))
        .catch(() => []);
    }
    return listing;
  }

  function fill(box, found) {
    const yours = found.filter((w) => w && w.kind === 'yours').length;
    const text = document.createElement('p');
    text.className = 'inst-icue-text';
    text.textContent = yours
      ? t('icue_offer_yours', 'iCUE is on this PC with {n} widgets you added. They work in Xenon too.').replace('{n}', String(yours))
      : t('icue_offer', 'iCUE is on this PC: its widgets work in Xenon too.');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cgal-btn';
    btn.dataset.action = 'icue-import';
    btn.textContent = t('icue_import_open', 'Import from iCUE…');
    box.replaceChildren(text, btn);
    box.hidden = false;
  }

  // An element to put in place now; it fills itself, or stays hidden, when the list answers.
  function offer() {
    const box = document.createElement('div');
    box.className = 'inst-icue';
    box.hidden = true;
    widgets().then((found) => { if (found.length) fill(box, found); });
    return box;
  }

  window.IcueOffer = { offer };
})();
