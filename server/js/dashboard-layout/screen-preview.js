'use strict';

// "Preview on other screens", in Settings, Screens: the dashboard on a tablet, a phone, a Xeneon Edge or any
// size, in /edit-screen?look (edit-screen-page.js). It took the place of a preview that could only be an Edge
// and drew the page smaller: the window kept its own size, so a tablet or a phone could not have been true.
(() => {
  /** A tab of a browser on this PC: not the app, a page inside another one, a paired device or the site's demo. */
  function offered() {
    if (window.__XENON_NATIVE__ === true || window.isTauri === true) return false;
    return window.top === window.self && !window.__xenonRemote && !window.__XENON_DEMO__;
  }

  // ?edge and #edge opened that preview and may be somebody's bookmark. Only as a key of its own: a share
  // link (#preset=CODE) can hold the letters "edge" by chance.
  function askedByLink() {
    const { search, hash } = window.location;
    return [search, hash.replace(/^#/, '')].some((part) => {
      const value = new URLSearchParams(part).get('edge');
      return value !== null && value !== '0' && value !== 'false';
    });
  }

  function init() {
    if (!offered()) return;
    if (askedByLink()) { window.location.replace('/edit-screen?look=edge'); return; }
    setSettingsCardAvailable(document.getElementById('settings-screen-preview-row'), true);
  }
  init();
})();
