'use strict';

// "Edit dashboard": the one way in to adding, moving and removing tiles, wherever it is offered.
// The button of the bar turns it on by itself (edit-mode.js); here are the other places: the first
// row of Settings, Screens and of General, Dashboard, and Bit's first starter (js/ai/bit-welcome.js).
//
// It also keeps the guide of a new install: until the person has edited the dashboard once, the
// Minimal bar's right rail stays out with its buttons named (js/topbar/topbar-minimal.js), and Bit
// shows how to add the first widget (js/first-run/first-widget.js, loaded only while the guide is
// on). Somebody who skipped the first run thought editing took Bit and a subscription (Discord,
// 23 Dec 2026): the button was behind a handle, and Bit was the biggest thing on the screen.
// `editGuide` goes '' -> 'on' (the first run's end) -> 'done' (they went in and out of edit mode, or
// closed the rail), never back: an update never opens anybody's rail.
(() => {
  const ROW_CLASS = 'settings-edit-dashboard-row';
  const COACH = 'js/first-run/first-widget.js';

  const settings = () => (typeof hubSettings === 'object' && hubSettings ? hubSettings : null);

  /** Whether this page has a dashboard to edit: not a widget's window, a paired phone or "widgets only". */
  function available() {
    if (typeof setDashboardLayoutEditMode !== 'function' || document.body.dataset.panel || window.__xenonRemote) return false;
    if (typeof isLayerPage === 'function' && isLayerPage()) return false;
    if (document.documentElement.classList.contains('is-phone')) return false;   // no editor there (PhoneViewDock.css); a tablet has it
    return !window.UsageMode?.widgetsOnly(settings()?.usageMode);
  }

  function open() {
    if (!available()) return;
    if (typeof closeSettings === 'function') closeSettings();
    setDashboardLayoutEditMode(true);
  }

  // The smallest tile a page can take: with a gap for it, a new widget fits without making the others smaller.
  const SMALLEST_TILE = Object.freeze({ w: 6, h: 4 });

  const currentPage = () => window.DashboardPager?.getCurrentPage?.() || dashboardPagesList()[0].id;

  /** Where a new tile goes: this page, the next one with room, or a new one, never by squeezing the tiles already there. */
  function pageWithRoom(span = SMALLEST_TILE, here = currentPage()) {
    const pages = dashboardPagesList();
    const from = Math.max(0, pages.findIndex((page) => page.id === here));
    return pages.slice(from).find((page) => window.DashboardGrid.fitsOnPage(page.id, span))?.id || addDashboardPage() || here;
  }

  /**
   * "Add widget" in the dock, always there while editing. The "+" of a page is its empty space, and a page
   * with none, as every starter page is, had no way at all to add one (25 Dec 2026).
   */
  function addWidget() {
    const here = currentPage();
    window.DashboardPalette?.open(here, null, { pageFor: () => pageWithRoom(SMALLEST_TILE, here) });
  }

  // ── The guide ──────────────────────────────────────────────────
  const guiding = () => settings()?.editGuide === 'on' && available();

  function saveGuide(state) {
    hubSettings = normalizeSettings({ ...hubSettings, editGuide: state });
    saveHubSettings();
    window.TopbarMinimal?.syncGuide();
    window.BitWelcome?.refresh();
  }

  function startGuide() {
    if (settings()?.editGuide === '') saveGuide('on');
  }

  function endGuide() {
    if (guiding()) saveGuide('done');
  }

  /** Edit mode went on or off (edit-mode.js): Bit goes on from there, and once out the way in is known. */
  function editing(on) {
    window.EditOnMonitor?.editing(on);
    if (on) window.XenonUsageMarks?.mark('start.edit');   // a new install's first week (usage-marks)
    if (!guiding()) return;
    if (!on) { endGuide(); return; }
    window.TopbarMinimal?.syncGuide();
    window.FirstWidget?.show();
  }

  let coach = null;
  function loadCoach() {
    if (coach) return;
    coach = document.createElement('script');
    coach.src = COACH;
    document.head.append(coach);
  }

  // The right rail of the Minimal bar during the guide. The stored open/closed choice is not
  // written. When it ends the names go and the idle countdown tucks the rail away in plain sight,
  // so the person sees which handle it is behind. Meanwhile the page makes room for it
  // (--edit-guide-w): over a tile it would hide what they are meant to read.
  let guideSize = null;
  function guideRail(rail, { open: bringOut, letGo }) {
    if (guiding()) loadCoach();
    const on = guiding() && !document.body.classList.contains('layout-editing');   // there, the way in is behind them
    document.body.classList.toggle('edit-guide', on);   // the full bar's button too (Topbar.css)
    if (!rail) return;
    const was = rail.classList.contains('is-guide');
    rail.classList.toggle('is-guide', on);
    if (on) {
      // Observed, not read once: the names change width with the language and the font.
      guideSize ||= new ResizeObserver(() => document.body.style.setProperty('--edit-guide-w', rail.offsetWidth + 'px'));
      guideSize.observe(rail);
      bringOut();
    } else if (was) {
      guideSize?.disconnect();
      letGo();
    }
  }

  // ── The rows in Settings ───────────────────────────────────────
  function words(tag, key, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.dataset.i18n = key;
    node.textContent = t(key);
    return node;
  }

  function row() {
    const line = document.createElement('div');
    line.className = `settings-row full ${ROW_CLASS}`;
    line.dataset.searchKw = 'settings_edit_dash_kw';
    const label = document.createElement('span');
    label.className = 'settings-label-line';
    label.append(words('span', 'layout_customize'), words('span', 'settings_edit_dash_hint', 'settings-hint'));
    const key = words('button', 'xmenu_open', 'settings-btn');
    key.type = 'button';
    key.addEventListener('click', open);
    line.append(label, key);
    return line;
  }

  // Screens has no card of its own to join (the menu draws the page, js/menu/xenon-menu-panel.js),
  // so the row brings one, over it. The category switcher owns `hidden` from then on.
  function screensCard(content) {
    const card = document.createElement('div');
    card.className = 'settings-group settings-behavior-group settings-edit-dashboard-card';
    card.dataset.settingsCat = 'screens';
    card.hidden = content.dataset.cat !== 'screens';
    card.append(row());
    return card;
  }

  // "Widgets only" can be turned on and off with Settings open: asked at every opening.
  function mountRows(content) {
    const mounted = content.querySelectorAll(`.${ROW_CLASS}`);
    if (!available()) {
      for (const line of mounted) (line.closest('[data-settings-cat="screens"]') || line).remove();
      return;
    }
    if (mounted.length) return;
    document.getElementById('settings-place')?.before(screensCard(content));
    content.querySelector('[data-dash-card][data-settings-cat="general"] .settings-group-head')?.after(row());
  }

  const overlay = document.getElementById('settings-overlay');
  const content = document.getElementById('settings-content');
  if (overlay && content) {
    new MutationObserver(() => { if (!overlay.hidden) mountRows(content); })
      .observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  }

  window.EditDashboard = { available, open, addWidget, pageWithRoom, guiding, startGuide, endGuide, editing, guideRail };
})();
