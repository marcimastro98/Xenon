'use strict';

// Draws the pages that are a honeycomb: a layer of hexagons over the page's own grid, which stays
// there out of sight. A tap brings the whole widget to the front, the real one, so nothing in it
// starts again; a tap beside it, the key in its corner or Escape sends it back.
(() => {
  const { make, paint, icon, nameOf } = window.CombDraw;
  const layers = new Map();     // page id -> { layer, page, grid, cells: Map(face -> parts) }
  let opened = null;

  const el = (tag, className, parent) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    parent?.append(node);
    return node;
  };

  // ── The page ──
  function place(view) {
    const { layer, page, cells } = view;
    const scroll = document.documentElement.classList.contains('is-stacked');
    const list = [...cells.values()].map((parts) => parts.root).concat(view.extra || []);
    // The edit bar stands at the foot of the page: the last row stays above it.
    const bar = view.extra && document.body.classList.contains('layout-editing') ? document.getElementById('dashboard-layout-dock') : null;
    const pads = scroll ? getComputedStyle(page) : null;
    const full = page.clientHeight - (pads ? parseFloat(pads.paddingTop) + parseFloat(pads.paddingBottom) : 0);
    const room = Math.max(full / 2, full - (bar && !scroll ? bar.offsetHeight + 24 : 0));
    const height = window.CombDraw.place(layer, list, { width: layer.clientWidth, height: room, scroll, last: !!view.extra?.length, full });
    layer.style.height = scroll ? Math.ceil(height) + 'px' : '';
  }

  function draw(pageId, page, grid, layout) {
    let view = layers.get(pageId);
    if (view && view.page !== page) { drop(pageId); view = null; }
    if (!view) {
      view = { layer: el('div', 'comb', page), page, grid, cells: new Map() };
      page.classList.add('has-comb');
      layers.set(pageId, view);
    }
    const next = new Map();
    for (const cell of window.CombFaces.cells(layout, pageId)) {
      const parts = view.cells.get(cell.face) || make(cell, view.layer, (tapped) => {
        if (!document.body.classList.contains('layout-editing')) open(view, tapped.cell, tapped.key);
      });
      parts.cell = cell;
      // One with nothing to open, as the clock, is reached with the keyboard only to be moved.
      parts.key.tabIndex = cell.tile || document.body.classList.contains('layout-editing') ? 0 : -1;
      next.set(cell.face, parts);
    }
    for (const [face, parts] of view.cells) if (!next.has(face)) parts.root.remove();
    view.cells = next;
    view.extra = window.CombEdit?.dress(pageId, view) || [];
    place(view);
    for (const parts of next.values()) paint(parts);
    // The reading order is the tab order too.
    [...next.values()].forEach((parts, i) => { if (view.layer.children[i] !== parts.root) view.layer.insertBefore(parts.root, view.layer.children[i] || null); });
  }

  function drop(pageId) {
    const view = layers.get(pageId);
    if (!view) return;
    if (opened?.view === view) close();
    view.layer.remove();
    view.page.classList.remove('has-comb');
    layers.delete(pageId);
  }

  /** Draw every page as it is saved: called whenever the grids are fitted to their pages. */
  function refresh() {
    const layout = getDashboardLayout();
    if (opened && !opened.tile.isConnected) close();   // its tile was built again
    const combs = new Set(layout.pages.filter((p) => p.comb).map((p) => p.id));
    if (!combs.size && !layers.size) return;
    for (const id of [...layers.keys()]) if (!combs.has(id)) drop(id);
    for (const grid of document.querySelectorAll('.pager-page > .grid-stack')) {
      const id = window.DashboardGrid.pageOfGrid(grid);
      if (combs.has(id)) draw(id, grid.parentElement, grid, layout);
    }
    follow();
  }

  // ── Keeping it current ──
  const visible = () => {
    const here = window.DashboardPager?.getCurrentPage?.();
    return document.hidden ? [] : [...(layers.get(here)?.cells.values() || [])];
  };
  const { repaint, follow } = window.CombDraw.live('comb', visible);
  window.addEventListener('xenon:page-change', () => { close(); repaint(); follow(); });

  // ── The whole widget ──
  function open(view, cell, from) {
    if (!cell.tile) return;
    const group = getDashboardLayout().groups?.[cell.tile];
    if (group && group.active !== cell.member) window.DashboardTabGroups.setGroupActive(cell.tile, cell.member);
    const tile = [...view.grid.children].find((node) => node.getAttribute('gs-id') === cell.tile);
    if (tile) raise(view, tile, from);
  }

  /** The same for a tile of an ordinary page that shows one thing (tile-dial.js). */
  function openTile(tile, from) {
    const page = tile.closest('.pager-page');
    if (page) raise({ page, layer: null, scroll: page.scrollTop }, tile, from);
  }

  function raise(view, tile, from) {
    close();
    const veil = el('div', 'comb-veil', view.page);
    const key = el('button', 'comb-close', view.page);
    key.type = 'button';
    key.innerHTML = icon('close');
    key.setAttribute('aria-label', t('comb_close'));
    view.page.style.setProperty('--comb-top', '0px');
    tile.classList.add('is-comb-open');
    view.page.classList.add('has-comb', 'is-comb-opened');
    if (view.layer) view.layer.inert = true;
    // A page that scrolls stands still while one is open: it opens where the eye is.
    view.page.style.setProperty('--comb-top', view.page.scrollTop + 'px');
    opened = { view, tile, veil, key, from };
    veil.addEventListener('click', close);
    key.addEventListener('click', close);
    key.focus({ preventScroll: true });
    window.dispatchEvent(new Event('resize'));   // widgets that measure themselves
  }

  function close() {
    if (!opened) return;
    const { view, tile, veil, key, from } = opened;
    opened = null;
    veil.remove();
    key.remove();
    tile.classList.remove('is-comb-open');
    view.page.classList.remove('is-comb-opened');
    if (view.layer) view.layer.inert = false;
    else { view.page.classList.remove('has-comb'); view.page.scrollTop = view.scroll; }
    window.dispatchEvent(new Event('resize'));
    from.focus({ preventScroll: true });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !opened || e.defaultPrevented) return;
    e.stopPropagation();
    close();
  });

  window.CombView = { refresh, close, openTile, nameOf, viewOf: (pageId) => layers.get(pageId) };
})();
