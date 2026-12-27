'use strict';

// One screen of the dashboard alone in the Xenon menu's window (`/?panel=sheet`):
// Settings, the Store, Scintille, the gallery, the chat or Bit's pocket and room, opened from the address by
// js/grid/dashboard-open.js, with nothing behind them (components/SheetPage). When the
// screen closes the window goes back to the menu it came from, or away; a screen or a menu section asked
// for elsewhere (a tile's Set up button, Bit, the tray) takes its place.
// Bit's pocket can also be alone in a little window of its own over the desktop Bit (`alone=pocket`, the
// shell's pocket_window.rs): there the window takes the card's height, goes when the pocket closes, and
// the menu's moves are not its own.

(function () {
  if (typeof isSheetPage !== 'function' || !isSheetPage()) return;

  const MENU_ADDRESS = '/menu?back=1';
  const SECTION_KEY = 'xenon.menuSection';   // js/menu/screen-menu-page.js reads it back
  const OPEN_GRACE_MS = 1500;   // the screen opens on `load`, the Store after a read
  const SETTLE_MS = 400;        // Settings closing to open the Store is not an end
  const INNER_LAYERS = '.support-sheet-overlay, .cgal-zoom, .cs-wrap.cs-open, .ai-attach-menu, .rn-overlay, .wn-stage:not([hidden])';

  let leaving = false;
  let settle = 0;
  let inner = false;
  let overlays = 0;
  let showAll = false;
  const POCKET = /[?&]alone=pocket(&|$)/.test(window.location.search);
  if (POCKET) document.documentElement.classList.add('is-pocket-window');
  // Under a Mac's notch the shell says how tall and wide the black island is and on which side Bit stands
  // (`notch=h,w,l|r`, logical px): the pocket grows out of it on that side (components/BitPocket). The shell
  // sets the same again on a reused window.
  const NOTCH = POCKET && /[?&]notch=(\d{1,3}),(\d{1,4}),([lr])(&|$)/.exec(window.location.search);
  if (NOTCH) {
    const root = document.documentElement;
    root.classList.add('is-pocket-notch');
    root.classList.toggle('is-bit-right', NOTCH[3] === 'r');
    root.style.setProperty('--pocket-notch-h', NOTCH[1] + 'px');
    root.style.setProperty('--pocket-island-w', NOTCH[2] + 'px');
  }
  const signal = (path) => { try { window.location.href = (window.__xenonSignal || String)('xenon-app:' + path); } catch (e) { /* not the shell */ } };
  const fit = typeof ResizeObserver === 'function' && POCKET ? new ResizeObserver((all) => {
    const h = Math.ceil(all[0].target.getBoundingClientRect().height);
    if (h > 0) signal('bit-pocket-fit?h=' + h);
  }) : null;
  let fitted = null;
  // The window shows once it has the card's height: the card is watched as soon as it is there.
  function fitCard() {
    const card = document.querySelector('.bitp-card');
    if (card && card !== fitted) { fit.disconnect(); fitted = card; fit.observe(card); }
  }
  if (fit) {
    const start = () => new MutationObserver(fitCard).observe(document.body, { childList: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  }

  const settingsOpen = () => {
    const el = document.getElementById('settings-overlay');
    return !!el && !el.hidden;
  };
  const voiceOpen = () => {
    const el = document.getElementById('ai-overlay');
    return !!el && !el.hidden;
  };
  // The pocket's window holds the pocket alone: it goes when the pocket closes, whatever else is behind it.
  const showing = () => (POCKET ? !!document.querySelector('.bitp') : !!window.SheetChat || settingsOpen() || !!document.querySelector('.preset-modal-overlay, .wn-stage, #deck-mix-backdrop, #deck-editor-backdrop, .bitp, .bitc-overlay'));

  function go(address) {
    if (leaving) return;
    leaving = true;
    if (POCKET) signal('bit-pocket-close');
    else window.location.replace(address);
  }

  // The window goes first, then its page changes back to the menu for the next open.
  function hideWindow() {
    if (POCKET) { go(''); return; }
    fetch(SERVER + '/screen-menu', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open: false }),
    }).catch(() => { /* the server is restarting: the shell closes it with the server */ })
      .then(() => go(MENU_ADDRESS));
  }

  // Opened straight from a key, the tray or Bit there is no menu to go back to, and
  // one would land over the game.
  function done() {
    if (leaving) return;
    let section = '';
    try { section = sessionStorage.getItem(SECTION_KEY) || ''; } catch (e) { /* no menu to come back to */ }
    if (section) go(MENU_ADDRESS);
    else hideWindow();
  }

  // Settings here is a page of Xenon with the same rail as the menu, not a layer over a
  // dashboard: it has no close button (components/SheetPage), and Esc closes the window
  // as it does on the menu's pages, once a search or a widget's screen is done with.
  function escSettings(e) {
    const search = document.getElementById('settings-search-input');
    if (search?.value) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!window.XenonMenuPanel?.escape()) hideWindow();
  }

  function watch() {
    clearTimeout(settle);
    settle = setTimeout(() => { if (!showing()) done(); }, SETTLE_MS);
  }

  // "Show everything" at the end of a shortened list. A class hides the rest, not
  // `hidden`, so the search of Settings still finds it.
  function moreRow(nav) {
    let row = nav.querySelector('.sheet-more');
    if (row) return row;
    row = document.createElement('button');
    row.type = 'button';
    row.className = 'settings-nav-btn sheet-more';
    row.dataset.i18n = 'settings_nav_all';
    row.textContent = typeof t === 'function' ? t('settings_nav_all') : 'Show all';
    row.addEventListener('click', () => { showAll = true; applyUsage(); });
    nav.append(row);
    return row;
  }

  const navRow = (el) => ({
    label: el.classList.contains('settings-nav-label'), cat: el.dataset.settingsCat || '', active: el.classList.contains('active'),
  });

  // Someone with no dashboard sees the settings that apply to them (js/ai/sheet-usage.js).
  function applyUsage() {
    const nav = document.getElementById('settings-nav-scroll');
    if (!nav) return;
    const settings = typeof hubSettings === 'object' ? hubSettings : null;
    const hidden = showAll ? [] : SheetUsage.hiddenCategories(settings);
    const more = moreRow(nav);
    const rows = [...nav.children].filter((el) => el !== more);
    const list = rows.map(navRow);
    const off = SheetUsage.navState(list, hidden);
    rows.forEach((el, i) => el.classList.toggle('sheet-off', off[i]));
    more.hidden = hidden.length === 0;
    document.body.classList.toggle('sheet-short', hidden.length > 0);
    if (settingsOpen() && SheetUsage.leavesActive(list, off) && typeof settingsSetCategory === 'function') settingsSetCategory('general');
  }

  // The Store and Settings have no Esc of their own: on the dashboard they are
  // one layer of many, here the only one. What sits above them closes first, so
  // the look is taken before the inner layers' own handlers change it.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    inner = !!document.querySelector(INNER_LAYERS);
    overlays = document.querySelectorAll('.preset-modal-overlay').length;
    if (!inner && overlays === 0 && settingsOpen() && !leaving) escSettings(e);
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || inner) return;
    if (settingsOpen()) {
      if (overlays === 0 && typeof closeSettings === 'function') closeSettings();
    } else if (overlays === 1 && document.querySelector('.cgal-overlay:not(.capg-overlay)') && window.CommunityGallery) {
      window.CommunityGallery.close();
    } else if (overlays === 0 && window.SheetChat) {
      if (!voiceOpen()) done();
      else if (typeof closeAiPanel === 'function') closeAiPanel();
    }
  });

  function onMenu(d) {
    if (POCKET || d?.open !== true) return;   // closed: the shell takes the window away
    const next = d.sheet ? DashboardOpen.sheetAddress(d.sheet) : '';
    if (next) { go(next); return; }
    try { sessionStorage.setItem(SECTION_KEY, d.section || ''); } catch (e) { /* the first section */ }
    go(MENU_ADDRESS);
  }

  window.addEventListener('xenon-menu-changed', applyUsage);
  window.addEventListener('load', () => {
    applyUsage();
    setTimeout(() => {
      applyUsage();
      const el = document.getElementById('settings-overlay');
      const seen = new MutationObserver(watch);
      if (el) seen.observe(el, { attributes: true, attributeFilter: ['hidden'] });
      seen.observe(document.body, { childList: true });
      watch();
    }, OPEN_GRACE_MS);
  }, { once: true });

  // The shell's pocket window opened again over a page that is still here (pocket_window.rs): a fresh pocket.
  function again() {
    if (!POCKET) return;
    leaving = false;
    window.BitPocket?.close();
    DashboardOpen.run({ open: 'pocket' });
  }

  window.XenonSheet = Object.freeze({ onMenu, back: done, again });
})();
