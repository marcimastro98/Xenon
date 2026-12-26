'use strict';
// Puts a page on the dashboard in a Browser tile, for the places that already know its address: a Home
// Assistant dashboard (js/smart-home/smart-home-dashboard-tile.js), an iCUE widget that is only the
// frame of its own app's page (js/icue-import/icue-page.js).
(() => {
  /**
   * Adds a Browser tile showing `url`, toolbar hidden. The tile reads its config when it mounts, one
   * animation frame after the layout change, so writing it straight after the add is in time; the
   * reconcile covers a tile that mounted anyway.
   * @param {string} url
   * @param {{ page?: string, size?: { w: number, h: number } | null }} [where] the page in view and the default size when left out
   * @returns {boolean} false when it could not be added
   */
  function add(url, { page, size } = {}) {
    const grid = window.DashboardGrid;
    if (!grid || typeof grid.addWidgetToPage !== 'function' || typeof hubSettings !== 'object') return false;
    const id = grid.addWidgetToPage('browser', page || window.DashboardPager?.getCurrentPage?.() || 'dashboard', size);
    if (!id) return false;
    if (!hubSettings.browserTiles || typeof hubSettings.browserTiles !== 'object') hubSettings.browserTiles = {};
    hubSettings.browserTiles[id] = { tabs: [{ url }], active: 0, chromeHidden: true };
    if (typeof saveHubSettings === 'function') saveHubSettings({ server: true });
    window.BrowserTile?.reconcileFromSettings?.();
    return true;
  }

  window.BrowserTileAdd = { add };
})();
