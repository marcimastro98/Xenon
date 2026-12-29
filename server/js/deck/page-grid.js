// Where each key of a page goes. A page of one-cell keys is drawn slot after slot, as always. One with
// larger keys keeps the arrangement it was saved with, and where the tile's shape would leave most of
// it empty (a phone, a tall strip) its keys are drawn in the same order over other columns, while it is
// edited too. Nothing drawn that way is saved: every key keeps its slot. window.DeckPageGrid.
'use strict';

(() => {
  const boxes = new Map();   // instance id -> the well as last measured
  const shown = new Map();   // instance id -> how it was last drawn
  const nameOf = (plan) => [plan.cols, plan.rows, plan.saved].join();

  /** mode: 'view'; 'edit' also draws places to add a key in; 'saved' keeps the arrangement as it is. */
  function planFor(instanceId, page, grid, large, mode) {
    if (!large) return { cols: grid.cols, rows: grid.rows, saved: true, large: false, cells: page.keys.map((key, slot) => ({ key, slot, x: slot % grid.cols, y: Math.floor(slot / grid.cols), w: 1, h: 1 })) };
    const { drawn, rectsOf, freeCells } = window.DeckKeySize;
    const edit = mode === 'edit';
    const open = freeCells(rectsOf(page.keys, grid.cols), grid.cols, grid.rows).map((at) => at.y * grid.cols + at.x);   // the free slots of the saved page
    const { cols, rows, rects, saved } = drawn(page.keys, grid.cols, grid.rows, mode === 'saved' ? null : boxes.get(instanceId), edit ? open.length : 0, grid.madeFor);
    // The empty places are drawn too, so a new key can go there. In a drawing that is not the saved one
    // they stand for the page's free slots, as many as it has.
    const byPlace = (a, b) => a.y - b.y || a.x - b.x;
    const places = (saved ? freeCells(rects, cols, rows) : rects.filter((r) => !r.key).sort(byPlace)).map((at, i) => ({ ...at, key: null, slot: open[i] }));
    const cells = [...rects.filter((r) => r.key), ...places].sort(byPlace);
    return { cols, rows, saved, large: true, cells };
  }

  /** The grid to draw for a page: { cols, rows, large, cells: [{ key, slot, x, y, w, h }] }. */
  function plan(instanceId, page, grid, large, mode) {
    const out = planFor(instanceId, page, grid, large, mode);
    shown.set(instanceId, { page, grid, large, mode, name: nameOf(out), saved: out.saved });
    return out;
  }

  /** Puts one drawn key in its cells. */
  function place(node, cell) {
    const at = { '--key-x': cell.x + 1, '--key-y': cell.y + 1, '--key-w': cell.w, '--key-h': cell.h };
    for (const [name, value] of Object.entries(at)) node.style.setProperty(name, String(value));
    node.classList.toggle('is-large', cell.w > 1 || cell.h > 1);
    node.toggleAttribute('data-wide', cell.w > cell.h);
    node.toggleAttribute('data-tall', cell.h > cell.w);
    node.toggleAttribute('data-low', cell.w > 1 && cell.h === 1);
    node.toggleAttribute('data-slim', cell.w < 3 && cell.h > cell.w);
  }

  function shape(grid, { cols, rows, large }) {
    grid.classList.toggle('has-large', large);
    grid.style.setProperty('--deck-cols', String(cols));
    grid.style.setProperty('--deck-rows', String(rows));
  }

  /** The page on screen as it would become, its keys moved where they would go. → the cell of `keyId`. */
  function tryOut(grid, instanceId, page, saved, large, keyId) {
    const next = planFor(instanceId, page, saved, large, 'edit');
    shape(grid, next);
    const cells = new Map(next.cells.filter((c) => c.key).map((c) => [c.key.id, c]));
    const free = next.cells.filter((c) => !c.key);
    for (const node of grid.querySelectorAll(':scope > .deck-key')) {
      const cell = node.dataset.keyId ? cells.get(node.dataset.keyId) : free.shift();
      node.hidden = !cell;
      if (cell) place(node, cell);
    }
    return cells.get(keyId);
  }

  /** The next page as a swipe brings it in, drawn into `grid` the way it will stay. */
  function fill(grid, instanceId, page, saved, large, draw) {
    const next = planFor(instanceId, page, saved, large, 'view');
    shape(grid, next);
    for (const cell of next.cells) {
      const node = draw(cell.key);
      place(node, cell);
      grid.appendChild(node);
    }
  }

  /** Keeps the well's size (read by js/deck/grid-fit.js); true when the page should be drawn another way in it. */
  function measure(instanceId, well, wellContentSize) {
    const last = shown.get(instanceId);
    if (!well || !last || last.mode === 'saved') return false;
    const { w, h, gap } = wellContentSize(well);
    if (!(w > 20)) return false;
    boxes.set(instanceId, { w, h, gap, tall: !!well.closest('.is-stacked') });
    return last.large && nameOf(planFor(instanceId, last.page, last.grid, true, last.mode)) !== last.name;
  }

  /** A page as it is saved, for a small picture of the Deck. */
  const saved = (page, grid, large) => planFor('', page, grid, large, 'saved');

  /** The config of a Deck being edited, its page saved the way this tile draws it; a phone's column stays a drawing. */
  function own(instanceId, cfg, nav) {
    const M = window.DeckModel;
    const box = boxes.get(instanceId);
    return box && !box.tall && box.h > 20 && M.isArranged(M.getProfile(cfg, nav.profileId)) ? M.ownDrawing(cfg, nav, box) : cfg;
  }

  /** Whether the page on screen has the columns and rows it is saved with. */
  const isAsSaved = (instanceId) => shown.get(instanceId)?.saved !== false;

  const forget = (instanceId) => { boxes.delete(instanceId); shown.delete(instanceId); };

  window.DeckPageGrid = { plan, own, saved, isAsSaved, tryOut, place, fill, measure, forget };
})();
