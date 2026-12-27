// The chrome's buttons inside the Minimal capsule (`side: 'bar'` in topbarClock.actions), after its
// segments, and the button that opens the bar's panel while the dashboard is edited.
'use strict';

(() => {
  const NATIVE_RIGHT = new Set(['layout', 'settings', 'apps', 'favorites']);
  const TUNE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';

  // Only while the capsule is on screen: with no bar at all, on a phone, or while a widget has taken
  // the island, its buttons go back to their rail, or Settings and Layout would be out of reach.
  const shown = () => !document.body.classList.contains('topbar-noisland')
    && !document.body.classList.contains('xisland-live')
    && !document.documentElement.classList.contains('is-stacked');

  /** Where a button of the list is now: 'left', 'right', or 'bar'. */
  function sideOf(item, open) {
    if (item.side === 'bar') return open ? 'bar' : NATIVE_RIGHT.has(item.id) ? 'right' : 'left';
    return item.side === 'right' ? 'right' : 'left';
  }

  function box(pill) {
    let el = pill.querySelector(':scope > .mini-chrome');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'mini-chrome';
    const tune = document.createElement('button');
    tune.type = 'button';
    tune.className = 'mini-tune';
    tune.setAttribute('data-i18n-title', 'tbp_open');
    tune.title = t('tbp_open');
    tune.setAttribute('aria-label', tune.title);
    tune.innerHTML = TUNE; // static, trusted markup
    tune.addEventListener('click', () => {
      const panel = window.TopbarLayoutPanel;
      // WebKit does not focus a clicked button, and the panel gives the focus back to what had it.
      tune.focus({ preventScroll: true });
      if (panel?.isOpen()) panel.close(); else panel?.open();
    });
    el.append(tune);
    pill.append(el);
    return el;
  }

  /** The three places a button can be in, for the capsule as it is now (null: not the Minimal bar). */
  function hosts(left, right, pill) {
    const bar = pill ? box(pill) : null;
    const open = !!bar && shown();
    // Last on screen, last for the keyboard too, once the buttons are in.
    if (bar) queueMicrotask(() => { const tune = bar.querySelector('.mini-tune'); if (tune !== bar.lastElementChild && tune !== document.activeElement) bar.append(tune); });
    return { of: (item) => ({ left, right, bar })[sideOf(item, open)] };
  }

  window.TopbarMinimalBarButtons = { hosts, sideOf };
})();
