// The pages of the style window: the home with one row per page, and the page a row
// opens in its place. A page is built the first time it opens, so what it measures on the
// tile is what the tile shows then. A page is { title, value(), available?(), build() };
// value() is what its row says at a glance: a text, or a list of colours.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const MAX_DOTS = 5;

  function showValue(node, value) {
    node.replaceChildren();
    if (!Array.isArray(value)) { node.textContent = value; return; }
    value.slice(0, MAX_DOTS).forEach((color) => {
      const dot = mk('i', 'tsp-dot');
      dot.style.background = color;
      node.appendChild(dot);
    });
  }

  function upgradeSelects(root) {
    // The shared dropdown instead of the native list, which the OS places and which
    // drops off the bottom of the Edge.
    if (typeof window.initCustomSelect !== 'function') return;
    root.querySelectorAll('select').forEach((select) => { if (!select.dataset.csInit) window.initCustomSelect(select); });
  }

  function rowFor(page, open) {
    const row = mk('button', 'tsp-row');
    row.type = 'button';
    const value = mk('span', 'tsp-value');
    row.append(mk('span', 'tsp-label', page.title), value);
    row.addEventListener('click', open);
    return { row, refresh: () => showValue(value, page.value()) };
  }

  function pageHead(ctx, title, back) {
    const head = mk('button', 'tsp-back', title);
    head.type = 'button';
    head.setAttribute('aria-label', `${ctx.tt('xmenu_back', 'Back')}: ${title}`);
    head.addEventListener('click', back);
    return head;
  }

  function mount(ctx, pop, home, pages) {
    const scroller = mk('div', 'tile-style-scroll');
    const nav = mk('nav', 'tsp-rows');
    let homeTop = 0;

    const show = (node) => { [...scroller.children].forEach((child) => { child.hidden = child !== node; }); };
    const openPage = (page, row) => {
      homeTop = scroller.scrollTop;
      if (!page.node) {
        page.node = mk('section', 'tile-style-body');
        page.node.setAttribute('aria-label', page.title);
        const head = pageHead(ctx, page.title, () => { show(home); scroller.scrollTop = homeTop; row.focus(); });
        page.node.append(head, page.build());
        upgradeSelects(page.node);
        scroller.appendChild(page.node);
        ctx.afterPaint.forEach((fn) => { fn(); });
      }
      show(page.node);
      scroller.scrollTop = 0;
      page.node.querySelector('.tsp-back').focus({ preventScroll: true });
    };

    pages.filter((page) => !page.available || page.available()).forEach((page) => {
      const { row, refresh } = rowFor(page, () => openPage(page, row));
      nav.appendChild(row);
      ctx.afterPaint.push(refresh);
    });
    home.appendChild(nav);
    scroller.appendChild(home);
    pop.appendChild(scroller);
  }

  // One step back, for Escape: an open list closes itself, an inner page returns to the
  // first one. False when only the window is left to close.
  function back(pop) {
    if (pop.querySelector('.cs-open')) return true;
    const arrow = [...pop.querySelectorAll('.tsp-back')].find((b) => !b.closest('[hidden]'));
    if (arrow) arrow.click();
    return !!arrow;
  }

  window.TileStylePages = { mount, back, upgradeSelects };
})();
