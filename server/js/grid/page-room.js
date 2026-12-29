// The space a dashboard page has for its tiles: its box less its own padding, which is
// where the glow around a tile at the edge fades out. Every measure of a page goes
// through here, so the tiles never count that margin as theirs.
(() => {
  'use strict';

  /** { width, height } in layout px; both 0 while the page is not on screen. */
  function of(page) {
    if (!page?.clientHeight) return { width: 0, height: 0 };
    const pad = getComputedStyle(page);
    const less = (box, a, b) => Math.max(0, box - (parseFloat(a) || 0) - (parseFloat(b) || 0));
    return {
      width: less(page.clientWidth, pad.paddingLeft, pad.paddingRight),
      height: less(page.clientHeight, pad.paddingTop, pad.paddingBottom),
    };
  }

  /** Says on the page whether its rows all fit: then it has nothing to scroll or to cut. */
  const markFit = (page, tilesHeight) => page.classList.toggle('is-fit', tilesHeight <= of(page).height + 1);

  const api = { of, markFit };
  if (typeof window !== 'undefined') window.PageRoom = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
