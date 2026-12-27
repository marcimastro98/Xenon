'use strict';

// The line between tiles that meet: a short bar in the gap, pulled to make one side larger and the
// other smaller, so a full page stays full. Arrow keys move it too.
// Also what the rest of the dashboard asks of arranging (window.TileArrange).
(() => {
  const { read, commit, undo, forget, canUndo } = window.ArrangeApply;
  // A bar in px: how long, the air at its ends, and how far to each side of its line a finger takes it.
  const BAR = Object.freeze({ least: 20, most: 90, air: 8, reach: 18 });
  const layers = new Map();   // grid element -> { el, key }

  function build(page, seam, { middle, length }) {
    const across = seam.axis === 'x';
    const el = document.createElement('div');
    el.className = `ta-seam ${across ? 'is-x' : 'is-y'}`;
    el.tabIndex = 0;
    el.setAttribute('role', 'separator');
    el.setAttribute('aria-orientation', across ? 'vertical' : 'horizontal');
    el.setAttribute('aria-label', t('arrange_both'));
    el.style[across ? 'height' : 'width'] = length + 'px';
    const stand = (at) => {
      el.style.left = `${((across ? at : middle) / page.cols) * 100}%`;
      el.style.top = `${((across ? middle : at) / page.rows) * 100}%`;
      el.setAttribute('aria-valuenow', String(Math.round((at / (across ? page.cols : page.rows)) * 100)));
    };
    stand(seam.at);
    const edgeIn = (rects) => { const r = rects[seam.after[0]]; return r ? r[seam.axis] : seam.at; };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.stopPropagation();
      window.ArrangeGesture.follow(e, page.el, {
        resize: (now, at) => window.ArrangeModel.moveSeam(now, seam, at[seam.axis]),
        follow: (rects) => stand(edgeIn(rects)),
      });
    });
    el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!step || /Up|Down/.test(e.key) === across) return;
      e.preventDefault();
      e.stopPropagation();   // the same arrows turn the page
      const now = read(page.el);
      if (now) commit(now, window.ArrangeModel.moveSeam(now, seam, seam.at + step), { slide: false });
    });
    return el;
  }

  // What a bar must leave free: every tile's edit keys and corners, and the clock over the page.
  function obstacles(gridEl) {
    const found = [...gridEl.querySelectorAll('.gs-edit-bar button, .gs-edit-grip, .grid-stack-item > .ui-resizable-handle')];
    const clock = document.body.classList.contains('topbar-minimal') && document.getElementById('topbar-mini');
    if (clock) found.push(clock);
    return found.map((el) => el.getBoundingClientRect()).filter((r) => r.width);
  }

  // The longest free stretch of a line, where its bar goes: the middle in cells, the length in px.
  function clearStretch(page, seam, blocked) {
    const across = seam.axis === 'x';
    const grid = page.el.getBoundingClientRect();
    const z = grid.width / page.width;
    const [cell, crossCell] = across ? [page.drawnHeight / page.rows, page.width / page.cols] : [page.width / page.cols, page.drawnHeight / page.rows];
    const px = (r) => {
      const [x, y, right, bottom] = [r.left - grid.left, r.top - grid.top, r.right - grid.left, r.bottom - grid.top].map((v) => v / z);
      return across ? { from: y, to: bottom, near: x, far: right } : { from: x, to: right, near: y, far: bottom };
    };
    const line = seam.at * crossCell;
    const end = seam.to * cell;
    const cuts = blocked.map(px).filter((b) => b.near < line + BAR.reach && b.far > line - BAR.reach).sort((a, b) => a.from - b.from);
    let best = { from: 0, to: 0 };
    let at = seam.from * cell;
    for (const cut of [...cuts, { from: end, to: end }]) {
      const to = Math.min(cut.from, end);
      if (to - at > best.to - best.from) best = { from: at, to };
      at = Math.max(at, cut.to);
    }
    return { middle: (best.from + best.to) / 2 / cell, length: Math.round(Math.max(BAR.least, Math.min(BAR.most, best.to - best.from - BAR.air))) };
  }

  function drop(gridEl) {
    layers.get(gridEl)?.el.remove();
    layers.delete(gridEl);
  }

  /** The bars of every page on screen, built again only when its tiles moved. */
  function refresh({ anew = false } = {}) {
    if (document.body.classList.contains('gs-manipulating')) return;
    if (anew) [...layers.keys()].forEach(drop);
    window.TileArrange.changed?.();
    const editing = document.body.classList.contains('layout-editing');
    for (const gridEl of layers.keys()) if (!editing || !gridEl.isConnected) drop(gridEl);
    if (!editing) return;
    for (const gridEl of document.querySelectorAll('.pager-page .grid-stack')) {
      const page = read(gridEl);
      if (!page) { drop(gridEl); continue; }
      const seams = window.ArrangeModel.seams(page);
      const blocked = seams.length ? obstacles(gridEl) : [];
      const places = seams.map((seam) => clearStretch(page, seam, blocked));
      const key = JSON.stringify([page.rows, page.drawnHeight, document.documentElement.lang, seams, places]);
      if (layers.get(gridEl)?.key === key) continue;
      const focused = layers.get(gridEl)?.el.contains(document.activeElement) ? [...layers.get(gridEl).el.children].indexOf(document.activeElement) : -1;
      drop(gridEl);
      const el = document.createElement('div');
      el.className = 'ta-seams';
      el.style.height = page.drawnHeight + 'px';
      el.append(...seams.map((seam, i) => build(page, seam, places[i])));
      gridEl.append(el);
      layers.set(gridEl, { el, key });
      el.children[focused]?.focus();
      requestAnimationFrame(() => refresh());   // tiles under the clock move their keys right after this
    }
  }

  function nextSize(item) {
    const page = read(item.parentElement);
    if (page) commit(page, window.ArrangeModel.nextSize(page, item.getAttribute('gs-id')));
  }

  window.TileArrange = { refresh, nextSize, undo, canUndo, forget };
})();
