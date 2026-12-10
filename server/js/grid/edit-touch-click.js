// A tap on a button inside a tile works while the layout is edited.
//
// The tile is GridStack's drag handle (js/grid/dashboard-grid.js), and GridStack's touch layer
// cancels every touchstart on it to turn the touch into mouse events, then refuses the drag
// when the finger is on a button. A cancelled touchstart means the engine never sends the
// click, so a tap on a card's hide, move or size button, a System tab or the tile's own edit
// bar did nothing on a touchscreen (a Steam Deck, the Edge, a tablet), while a mouse click
// worked. Worse, the refused touch leaves GridStack's "a touch is being handled" flag set
// (gridstack 11.5.1 clears it only at the end of a drag it accepted), and every later touch
// drag of a tile was then ignored until the page reloaded.
// So a touch that starts on such a button never reaches GridStack: the button gets the
// engine's own tap and click, and the next drag starts normally.
(() => {
  'use strict';

  /**
   * Whether a touch that starts on `target` is kept from GridStack.
   * @param {Element | null} target
   * @param {boolean} editing the layout is being edited
   * @returns {boolean}
   */
  function keepFromGrid(target, editing) {
    if (!editing || !target) return false;
    const button = target.closest('button');
    return !!button && !!button.closest('.grid-stack-item-content');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { keepFromGrid };
    return;
  }

  // Capture on window: before GridStack's listener on the tile. The listeners that only note
  // that the user is there (idle timers, sound unlock) also get the pointerdown of the same tap.
  window.addEventListener('touchstart', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (keepFromGrid(target, document.body.classList.contains('layout-editing'))) ev.stopPropagation();
  }, { capture: true, passive: true });
})();
