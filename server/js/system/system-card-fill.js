// A System card left alone in its row takes the whole row.
//
// The System grids (CPU, GPU, RAM, Disk; Network & Gaming) have two columns, or one on a
// narrow tile. Hiding a card, or a card that is not there (FPS with no frame-rate reader),
// left its half of the row empty beside the card it shared the row with; so did a card
// followed by a wide one, which starts a row of its own. Such a card now spans the row
// (data-system-card-fill, DashboardLayoutEditor.css). In one column the span changes nothing.
// The audio cards are not counted: depending on the look, Volume shares a grid with
// Speaker and Microphone or sits above theirs, so one rule cannot pair them.
// The cards' hidden, missing, order and size marks are written by the layout
// (js/dashboard-layout/apply-widgets.js), the layers and the network reader, so the marks
// are watched here rather than each writer calling in.
(() => {
  'use strict';

  const WATCHED = ['data-system-card-hidden', 'data-system-card-absent', 'data-system-card-order', 'data-system-card-size'];

  /**
   * Which of the shown cards sit alone in a two-column row. Pure, so it is tested.
   * @param {{ order: number, wide: boolean }[]} shown the shown cards, in any order
   * @returns {number[]} indexes into `shown` of the cards that should span the row
   */
  function loneCards(shown) {
    const placed = shown.map((card, index) => ({ ...card, index })).sort((a, b) => a.order - b.order);
    const lone = [];
    let waiting = null;   // a normal card at the start of a row, until a second one joins it
    for (const card of placed) {
      if (card.wide) {
        if (waiting) lone.push(waiting.index);   // the wide card starts a new row
        waiting = null;
      } else if (waiting) {
        waiting = null;
      } else {
        waiting = card;
      }
    }
    if (waiting) lone.push(waiting.index);
    return lone;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { loneCards };
    return;
  }

  function fillGrid(grid) {
    const cards = Array.from(grid.children).filter((el) => el.hasAttribute('data-system-card'));
    const shown = cards.filter((el) => el.dataset.systemCardHidden !== 'true' && !el.hasAttribute('data-system-card-absent'));
    const lone = new Set(loneCards(shown.map((el) => ({
      order: Number(el.dataset.systemCardOrder) || 0,
      wide: el.dataset.systemCardSize === 'wide',
    }))).map((index) => shown[index]));
    for (const el of cards) {
      const fill = lone.has(el);
      if (el.hasAttribute('data-system-card-fill') !== fill) el.toggleAttribute('data-system-card-fill', fill);
    }
  }

  function fillAll() {
    document.querySelectorAll('.system-grid').forEach(fillGrid);
  }

  let queued = false;
  function queueFill() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; fillAll(); });
  }

  // Lives as long as the page: the System grids are never torn down, only shown or hidden.
  new MutationObserver(queueFill).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: WATCHED });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillAll, { once: true });
  else fillAll();
})();
