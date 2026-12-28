'use strict';
// The muted apps of the Notifications widget: the list, each with one tap to hear it again.
(() => {
  const BACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : fb);
  const el = makeEl;   // shared DOM factory from utils.js

  // on: { back(), keep(left) }: to the feed again, and the apps still muted after one is let through.
  function paint(list, excluded, on) {
    const muted = (Array.isArray(excluded) ? excluded : []).filter((e) => e?.id);
    const back = el('button', 'wn-back');
    back.type = 'button';
    const ico = el('span', 'wn-back-ico');
    ico.innerHTML = BACK_SVG;   // static SVG
    back.append(ico, el('span', '', t('wn_muted', 'Muted apps')));
    back.addEventListener('click', () => on.back());
    const rows = muted.map((app) => {
      const row = el('div', 'wn-muted-row');
      const un = el('button', 'wn-unmute', t('wn_unmute', 'Unmute'));
      un.type = 'button';
      un.addEventListener('click', () => on.keep(muted.filter((x) => x.id !== app.id)));
      row.append(el('span', 'wn-muted-name', app.name || app.id), un);
      return row;
    });
    list.replaceChildren(back, ...(rows.length ? rows : [el('div', 'wn-empty', t('wn_no_muted', 'No muted apps'))]));
  }

  window.NotificationMuted = { paint };
})();
