'use strict';

// Between the arranging model and the dashboard: reads a page as the model wants it, saves what the
// model answers, and keeps the way back while the dashboard is being edited.
(() => {
  // The least a tile is made by a gesture, in layout px: a widget still says something at this size.
  const LEAST = Object.freeze({ w: 200, h: 116 });
  // The room of the two keys in the middle of a tile (swap, tab): past them it is a side.
  const KEYS = Object.freeze({ least: { w: 168, h: 66 }, most: { w: 248, h: 116 } });
  const GLIDE_MS = 190;
  const MAX_STEPS = 20;

  const past = [];
  const watchers = new Set();
  const told = () => { for (const fn of watchers) fn(); };

  const itemsOf = (gridEl) => [...gridEl.querySelectorAll(':scope > .grid-stack-item[gs-id]')].filter((el) => el.gridstackNode);
  const rectsOf = (tiles) => Object.fromEntries(tiles.map(({ id, x, y, w, h }) => [id, { x, y, w, h }]));

  /** The page a grid draws, in the model's terms, or null when its tiles are not at their places (a stacked page). */
  function read(gridEl) {
    const grid = gridEl?.gridstack;
    const { height } = window.PageRoom.of(gridEl?.parentElement);
    const pageId = grid && window.DashboardGrid.pageOfGrid(gridEl);
    if (!pageId || gridEl.classList.contains('grid-stack-static') || !height) return null;
    const tiles = itemsOf(gridEl).map((el) => {
      const { x, y, w, h } = el.gridstackNode;
      return { id: el.getAttribute('gs-id'), x, y, w, h };
    });
    const cols = window.DashboardGrid.GRID_COLUMNS;
    const drawn = Math.max(1, Math.round(height / grid.getCellHeight()), ...tiles.map((t) => t.y + t.h));
    const page = window.ArrangeModel.finer({ cols, rows: drawn, tiles });
    const colPx = gridEl.clientWidth / cols;
    const rowPx = height / page.rows;
    const inCells = ({ w, h }) => ({ w: w / colPx, h: h / rowPx });
    return {
      ...page, id: pageId, el: gridEl, width: gridEl.clientWidth, height,
      drawnHeight: drawn * grid.getCellHeight(),   // taller than the page where its rows are at their least
      minW: Math.min(12, Math.max(3, Math.ceil(LEAST.w / colPx))), minH: Math.min(Math.ceil(page.rows / 2), Math.max(4, Math.ceil(LEAST.h / rowPx))),
      core: { least: inCells(KEYS.least), most: inCells(KEYS.most) },
      // The rows it had before it was ever arranged: what a phone sizes its tiles by.
      baseRows: getDashboardLayout().pages.find((p) => p.id === pageId)?.baseRows || drawn,
      placed: rectsOf(tiles), stamp: stamp(),
    };
  }

  // The tiles slide to their new places; what they show is redrawn at once at the new size.
  function glide(page, change) {
    const from = new Map(itemsOf(page.el).map((el) => [el, el.getBoundingClientRect()]));
    change();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('low-power-gpu')) return;
    const z = window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1;
    for (const [el, a] of from) {
      const b = el.getBoundingClientRect();
      const dx = (a.left - b.left) / z;
      const dy = (a.top - b.top) / z;
      if (Math.abs(dx) + Math.abs(dy) > 1) el.animate({ translate: [`${dx}px ${dy}px`, '0 0'] }, { duration: GLIDE_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }

  // ── What is saved, and the way back ──
  const GEOMETRY = ['visible', 'page', 'x', 'y', 'w', 'h'];
  const geometryOf = (tile) => Object.fromEntries(GEOMETRY.filter((k) => tile[k] !== undefined).map((k) => [k, tile[k]]));
  const tilesOf = (layout) => [...Object.entries(layout.widgets), ...(layout.copies || []).map((c) => [c.id, c])];
  const groupsOf = (layout) => Object.entries(layout.groups || {}).sort(([a], [b]) => (a < b ? -1 : 1));

  /** Where everything is, as text: two that differ are two different dashboards. */
  function stamp() {
    const layout = getDashboardLayout();
    return JSON.stringify([
      window.DashboardPortrait?.isActive() === true,
      tilesOf(layout).map(([id, tile]) => [id, geometryOf(tile)]),
      groupsOf(layout).map(([id, g]) => [id, geometryOf(g), g.members]),
      layout.pages.map((p) => [p.id, p.rows, p.baseRows, p.comb]),
      layout.portrait,
    ]);
  }

  function capture() {
    const layout = getDashboardLayout();
    return structuredClone({
      tiles: tilesOf(layout).map(([id, tile]) => [id, geometryOf(tile)]),
      groups: groupsOf(layout),
      rows: layout.pages.map((p) => [p.id, p.rows, p.baseRows, p.comb]),
      portrait: layout.portrait,
    });
  }

  function restore(before) {
    const layout = getDashboardLayout();
    const tiles = new Map(tilesOf(layout));
    for (const [id, geometry] of before.tiles) Object.assign(tiles.get(id), geometry);
    // A group still there keeps what was changed in it since (its style, the tab in front).
    layout.groups = Object.fromEntries(before.groups.map(([id, was]) => {
      const now = layout.groups[id];
      if (!now) return [id, was];
      const active = was.members.includes(now.active) ? now.active : was.active;
      return [id, Object.assign(now, geometryOf(was), { members: was.members, active })];
    }));
    for (const [id, rows, baseRows, comb] of before.rows) Object.assign(layout.pages.find((p) => p.id === id), { rows, baseRows, comb });
    layout.portrait = before.portrait;
    saveDashboardLayout(layout, { status: false });
  }

  /** Keep the way back from a change just saved; `before` is what `capture` gave ahead of it. */
  function remember(page, before, regrouped = false) {
    past.push({ id: page.id, el: page.el, before, regrouped, after: stamp() });
    if (past.length > MAX_STEPS) past.shift();
    told();
  }

  /**
   * Save a page with `rects` changed; the other tiles stay where they are. Refused when the
   * dashboard is no longer the one `page` was read from: its places are out of date.
   */
  function commit(page, rects, { slide = true } = {}) {
    if (!Object.keys(rects).length || stamp() !== page.stamp) return false;
    const before = capture();
    const all = { ...rectsOf(page.tiles), ...rects };
    const save = () => {
      if (combOf(page.id)) window.CombEdit.save(page.id, null);
      window.DashboardGrid.arrangePage(page.id, all, page.rows, page.baseRows);
    };
    if (slide) glide(page, save); else save();
    remember(page, before);
    return true;
  }

  const combOf = (pageId) => getDashboardLayout().pages.find((p) => p.id === pageId)?.comb;

  /** Draw a page as a honeycomb (js/comb/): its tiles keep their places under it. */
  function honeycomb(page) {
    if (combOf(page.id)) return;
    if (!page.tiles.length) { window.CombAsk.fill(page.id, window.CombAsk.FIRST); return; }   // an empty page gets its first ones
    const before = capture();
    window.CombEdit.save(page.id, []);
    remember(page, before);
  }

  // A step back is offered only while the dashboard is as that step left it: after a widget added or
  // hidden, a new tab or a turned screen it would put the wrong thing back.
  const canUndo = () => past.length > 0 && past.at(-1).after === stamp();

  function undo() {
    if (!canUndo()) return;
    const step = past.pop();
    glide(step, () => {
      restore(step.before);
      if (step.regrouped) applyDashboardLayout();
      window.DashboardGrid.drawPage(step.id);
    });
    told();
  }

  function forget() { past.length = 0; told(); }

  /** How much of one of its rows of before a row of this page is: arranging puts a page on finer rows. */
  function rowShare(gridEl) {
    const id = window.DashboardGrid?.pageOfGrid?.(gridEl);
    const page = id && getDashboardLayout().pages.find((p) => p.id === id);
    return page?.rows && page.baseRows ? page.baseRows / page.rows : 1;
  }

  window.ArrangeApply = { read, stamp, capture, commit, combOf, honeycomb, remember, undo, forget, canUndo, rowShare, watch: (fn) => watchers.add(fn) };
})();
