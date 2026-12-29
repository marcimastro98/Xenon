'use strict';

// "Arrange" in the edit bar: the page as small drawings, one per ready arrangement of the tiles it
// already has, each with its widgets' icons where they would go. One tap and the page is arranged;
// the drawings stay up, so the next one is a tap away, and Undo gives back what was there.
(() => {
  const { read, commit, combOf, honeycomb, undo, canUndo, forget, watch } = window.ArrangeApply;
  const GAP = 10;
  const PICK_AREA = 11500;   // px² of one drawing, whatever the shape of the page
  let panel = null;
  let cleanup = null;

  const scale = () => (window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1);
  const gridHere = () => {
    const id = window.DashboardPager?.getCurrentPage?.();
    return [...document.querySelectorAll('.pager-page .grid-stack')].find((el) => el.gridstack && window.DashboardGrid.pageOfGrid(el) === id) || null;
  };
  const pageHere = () => { const el = gridHere(); return el && read(el); };

  function choices(page) {
    const tall = window.DashboardPortrait?.isActive() === true;
    return window.ArrangeTemplates.arrangements(page.tiles.length, { width: page.width, height: page.height, tall });
  }

  const shares = (r, rows) => [r.x / 24, r.y / rows, r.w / 24, r.h / rows].map((v) => v.toFixed(3)).join();
  const pictureOf = (rects, rows) => rects.map((r) => shares(r, rows)).sort().join('|');

  function iconOf(id) {
    const group = getDashboardLayout().groups[id];
    const member = group ? group.active || group.members[0] : id;
    return _tabIcon(window.DashboardInstances?.baseWidgetOf(member) || member, member);
  }

  function blank(page) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'ta-pick';
    key.style.width = Math.round(Math.sqrt((PICK_AREA * Math.max(1, page.tiles.length / 8) * page.width) / page.height)) + 'px';
    key.style.aspectRatio = `${page.width} / ${page.height}`;
    return key;
  }

  // The same tiles as hexagons (js/comb/): the last drawing.
  function honeycombDrawing(page) {
    const key = blank(page);
    key.classList.add('is-comb');
    key.setAttribute('aria-label', t('comb_title'));
    key.title = t('comb_title');
    key.setAttribute('aria-pressed', String(!!combOf(page.id)));
    const layout = getDashboardLayout();
    const shown = { ...layout, pages: layout.pages.map((p) => (p.id === page.id ? { ...p, comb: p.comb || { faces: [] } } : p)) };
    const found = window.CombFaces.cells(shown, page.id);
    const list = found.length ? found : window.CombAsk.FIRST.map((face) => ({ face, widget: window.CombFaces.FACES[face][0] }));
    const { cell, cells } = window.CombModel.layout(list.length, page);
    list.forEach((face, i) => {
      const hex = document.createElement('span');
      const at = { left: cells[i].x / page.width, top: cells[i].y / page.height, width: (cell.w * .96) / page.width, height: (cell.h * .96) / page.height };
      for (const [side, share] of Object.entries(at)) hex.style[side] = share * 100 + '%';
      const icon = face.widget && _tabIcon(face.widget, face.member);
      if (icon) hex.append(icon);
      key.append(hex);
    });
    key.addEventListener('click', () => { const now = pageHere(); if (now) honeycomb(now); });
    return key;
  }

  function drawing(page, choice, i, all) {
    const rects = window.ArrangeTemplates.assign(page.tiles, choice, page.rows);
    const key = blank(page);
    key.setAttribute('aria-label', t('arrange_option').replace('{n}', i + 1).replace('{all}', all));
    key.setAttribute('aria-pressed', String(!combOf(page.id) && pictureOf(choice.slots, choice.rows) === pictureOf(page.tiles, page.rows)));
    for (const [id, r] of Object.entries(rects)) {
      const cell = document.createElement('span');
      cell.style.inset = `${(r.y / choice.rows) * 100}% ${100 - ((r.x + r.w) / 24) * 100}% ${100 - ((r.y + r.h) / choice.rows) * 100}% ${(r.x / 24) * 100}%`;
      const icon = iconOf(id);
      if (icon) cell.append(icon);
      key.append(cell);
    }
    key.addEventListener('click', () => {
      const now = pageHere();
      if (now) commit({ ...now, rows: choice.rows }, rects);
    });
    return key;
  }

  function fill() {
    const page = pageHere();
    const list = page ? choices(page) : [];
    if (!page) { close(); return; }
    const at = [...panel.children].indexOf(document.activeElement);
    const drawings = [...list.map((choice, i) => drawing(page, choice, i, list.length)), honeycombDrawing(page)];
    panel.replaceChildren(...drawings);
    // Even rows of drawings, as many across as the screen takes.
    const fit = Math.max(1, Math.floor((innerWidth / scale() - 44) / (panel.firstChild.offsetWidth + 8)));
    const across = Math.ceil(drawings.length / Math.ceil(drawings.length / fit));
    panel.style.gridTemplateColumns = `repeat(${across}, auto)`;
    panel.children[at]?.focus();
    stand();
  }

  // Over the bar, or under it when the bar is at the top, by the key that opened it; never off the screen.
  function stand() {
    const bar = document.getElementById('dashboard-layout-dock')?.getBoundingClientRect();
    if (!bar || !panel) return;
    const z = scale();
    const own = panel.getBoundingClientRect();
    const above = bar.top - own.height - GAP;
    const key = document.querySelector('.layout-dock-arrange').getBoundingClientRect();
    const left = Math.max(GAP, Math.min(key.left + (key.width - own.width) / 2, innerWidth - own.width - GAP));
    panel.style.left = left / z + 'px';
    panel.style.top = (above >= GAP ? above : bar.bottom + GAP) / z + 'px';
  }

  function close() {
    if (!panel) return;
    cleanup();
    panel.remove();
    panel = null;
    mark();
  }

  function open() {
    if (panel) { close(); return; }
    if (document.querySelector('.layout-dock-arrange')?.getAttribute('aria-disabled') === 'true') return;
    panel = document.createElement('div');
    panel.className = 'ta-panel';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', t('layout_arrange'));
    document.body.append(panel);
    const outside = (e) => { if (!panel.contains(e.target) && !e.target.closest?.('.layout-dock')) close(); };
    const onEscape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); document.querySelector('.layout-dock-arrange')?.focus(); } };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', onEscape, true);   // before the dashboard's own Escape, which ends editing
    window.addEventListener('resize', fill);   // as many across as the new width takes
    window.addEventListener('xenon:page-change', fill);
    cleanup = () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('resize', fill);
      window.removeEventListener('xenon:page-change', fill);
    };
    fill();
    mark();
  }

  // The bar is built again as the layout changes: its two keys are put right each time.
  function mark() {
    const arrange = document.querySelector('.layout-dock-arrange');
    if (arrange) {
      arrange.classList.toggle('active', !!panel);
      arrange.setAttribute('aria-expanded', String(!!panel));
      const page = pageHere();
      arrange.setAttribute('aria-disabled', String(!page));
    }
    const back = document.querySelector('.layout-dock-undo');
    if (back) back.setAttribute('aria-disabled', String(!canUndo()));   // not `disabled`: the keyboard would lose its place
  }

  /** The edit bar's own keys: the ready arrangements, and one step back. */
  function dockKeys() {
    if (window.PhoneView?.isActive?.()) return [];   // stacked tiles have no places to arrange
    queueMicrotask(mark);
    return [
      createDashboardChip('layout_arrange', 'layout_arrange', DASHBOARD_LAYOUT_ICONS.arrange, open, 'layout-dock-arrange'),
      createDashboardChip('ai_undo', 'ai_undo', DASHBOARD_LAYOUT_ICONS.undo, undo, 'layout-dock-undo'),
    ];
  }

  window.addEventListener('xenon:page-change', mark);
  watch(() => { mark(); if (panel) fill(); });
  Object.assign(window.TileArrange, { dockKeys, changed: mark, editing(on) { if (!on) { window.ArrangeGesture.giveUp(); close(); window.TileTextSize?.close(); forget(); } window.TileArrange.refresh(); } });
})();
