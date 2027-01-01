'use strict';

// Bit offers desktop widgets once, a few days after a first run that chose the dashboard alone.
// On a PC whose dashboard has a screen of its own, the first question recommends the dashboard
// by itself (js/first-run/usage-mode.js): widgets over the screen someone works on are a lot to
// meet on day one. This is the second chance, once in an install's life: a card with a picture
// of the two widgets it would add and one key that adds them. Closing it is the answer too, and
// nothing is asked again. Loaded by js/bit-companion/companion.js in the app's own window only,
// since only the app draws widgets on the desktop.
(() => {
  const ID = 'desk:offer';
  const DAYS_SINCE_FIRST_RUN = 4;
  const DAYS_USED = 3;
  const MAX_WIDGETS = 2;
  // The widgets with a picture of their own (assets/first-run/widget-*.webp), best first.
  const POOL = Object.freeze(['weather', 'media', 'system', 'calendar', 'tasks']);
  const PICTURES = 'assets/first-run/';
  const SPOT = Object.freeze({ type: 'layerPlace', surface: 'desktop', position: 'top-right', size: 'medium' });

  const base = () => (typeof SERVER === 'string' ? SERVER : '');
  const t = (key, fb) => {
    const v = typeof window.t === 'function' ? window.t(key) : '';
    return v && v !== key ? v : fb;
  };
  const cards = () => window.XenonStartupCards;
  const settings = () => (typeof hubSettings === 'object' && hubSettings ? hubSettings : null);

  function daysSince(day) {
    const at = Date.parse(`${day}T00:00:00`);
    return Number.isFinite(at) ? Math.floor((Date.now() - at) / 86400000) : 0;
  }

  /** The widgets to offer: none the dashboard already shows, two at most. */
  function widgets() {
    const plan = window.UsageAskPlan;
    const shown = plan ? plan.shownNow() : [];
    return POOL.filter((id) => !shown.includes(id)).slice(0, MAX_WIDGETS);
  }

  function seen() { return settings()?.deskOfferSeen === true; }

  function remember() {
    const s = settings();
    if (!s || s.deskOfferSeen === true) return;
    hubSettings = normalizeSettings({ ...s, deskOfferSeen: true });
    saveHubSettings();
  }

  function due() {
    const s = settings();
    if (s?.usageMode !== 'dashboard' || seen()) return false;
    const use = cards()?.usageHistory?.();
    if (!use?.firstRunDay) return false;   // the server copy is not in yet
    return daysSince(use.firstRunDay) >= DAYS_SINCE_FIRST_RUN && use.usageDays >= DAYS_USED;
  }

  // ── The card ───────────────────────────────────────────────────
  function picture(ids) {
    const shot = document.createElement('div');
    shot.className = 'bm-desk-shot';
    shot.setAttribute('aria-hidden', 'true');
    const img = (name, cls) => {
      const n = document.createElement('img');
      n.className = cls;
      n.alt = '';
      n.decoding = 'async';
      n.src = `${PICTURES}${name}.webp`;
      return n;
    };
    const row = document.createElement('div');
    row.className = 'bm-desk-ws';
    row.append(...ids.map((id) => img(`widget-${id}`, 'bm-desk-w')));
    // A Mac gets its own desktop (menu bar, Dock), as on the first run's question (usage-ask-picture.js).
    shot.append(img(window.XenonPlatform === 'darwin' ? 'desk-mac' : 'desk', 'bm-desk-bg'), row);
    return shot;
  }

  async function place(ids) {
    let placed = 0;
    for (const widget of ids) {
      try {
        const res = await fetch(base() + '/actions/run', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...SPOT, widget }),
        });
        const done = res.ok ? await res.json() : null;
        if (done?.ok === true) placed += 1;
        else console.warn('[desk-offer] not placed: ' + widget, done?.error);
      } catch (e) {
        console.warn('[desk-offer] not placed: ' + widget, e);
      }
    }
    return placed;
  }

  async function add(ids) {
    const placed = await place(ids);
    // The widgets show only where the main screen is on: the dashboard stays where it is.
    if (placed > 0 && typeof window.updateUsageMode === 'function') await window.updateUsageMode('both');
    window.XenonToast?.show(placed > 0
      ? { type: 'success', title: t('desk_offer_done_title', 'Widgets added'), message: t('desk_offer_done', 'They sit behind your windows, on the main screen. Drag one to move it.') }
      : { type: 'error', title: t('desk_offer_fail_title', 'Widgets not added'), message: t('desk_offer_fail', 'The widgets could not be placed right now.') });
  }

  // Worked out again when it opens: the dashboard may have changed since it was filed.
  function draw(body, _foot, close) {
    const ids = widgets();
    if (ids.length === 0) return null;
    body.prepend(picture(ids));
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'bm-go';
    go.textContent = t('desk_offer_add', 'Add them');
    go.addEventListener('click', () => { close(); add(ids); });
    return go;
  }

  // ── Filing ─────────────────────────────────────────────────────
  // Filed once and remembered the moment it is filed: the inbox shows it when it may.
  async function fileIfDue() {
    const M = window.BitMessages;
    if (!M || !due()) return;
    const ids = widgets();
    if (ids.length === 0) return;
    const body = t('desk_offer_body', 'Xenon can also keep small widgets on your main screen, behind your windows. The ones in the picture are not on your dashboard. Drag them where you like, or take them off whenever you want.');
    const filed = await M.file([{
      id: ID,
      kind: 'desk',
      surface: 'dashboard',
      title: t('desk_offer_title', 'Widgets on your desktop too?'),
      line: M.firstLine(body),
      body,
    }]);
    if (filed) remember();
  }

  if (window.BitMessages) window.BitMessages.kind('desk', { extra: draw, again: () => settings()?.usageMode === 'dashboard' && widgets().length > 0, card: { quiet: 'bm_not_now' } });

  function init() {
    const c = cards();
    if (c && typeof c.whenReady === 'function') c.whenReady(() => { fileIfDue(); });
    else fileIfDue();
  }

  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, { once: true });
})();
