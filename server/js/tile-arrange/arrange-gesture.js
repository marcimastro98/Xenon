'use strict';

// Moving and resizing tiles by hand while the dashboard is edited: a finger, a pen or a mouse.
//
// A drag leaves the page as it is and shows, before letting go, exactly what it would do: the place
// the tile takes, and the tile that makes room for it. A corner, and the line between two tiles
// (arrange-seams.js), resize for real as they are pulled. Escape gives the page back.
(() => {
  const START_PX = 5;
  const CHIP_GAP = 14;
  const NOT_A_DRAG = 'button, a, input, textarea, select, option, [contenteditable="true"], [role="slider"]';
  const SWAP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>';
  const TAB_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V6a1 1 0 0 1 1-1h6l2 4h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM15 5h4"/></svg>';

  let live = null;   // the gesture under way
  const { read, commit } = window.ArrangeApply;

  const node = (className, parent) => {
    const el = document.createElement('div');
    el.className = className;
    parent.append(el);
    return el;
  };
  const place = (el, r, page) => {
    el.style.left = `${(r.x / page.cols) * 100}%`;
    el.style.top = `${(r.y / page.rows) * 100}%`;
    el.style.width = `${(r.w / page.cols) * 100}%`;
    el.style.height = `${(r.h / page.rows) * 100}%`;
  };

  // The widget a tile shows: a tab group speaks with the tab in front.
  function faceOf(id) {
    const group = getDashboardLayout().groups[id];
    const member = group ? group.active || group.members[0] : id;
    return { member, base: window.DashboardInstances?.baseWidgetOf(member) || member };
  }

  function key(parent, className, icon, i18n) {
    const el = node('ta-key ' + className, parent);
    el.innerHTML = icon;
    const label = document.createElement('span');
    label.textContent = t(i18n);
    el.append(label);
    return el;
  }

  // Everything a drag shows, in one layer over the page, in shares of it: right at any interface scale.
  function buildStage(page, tileId) {
    const root = node('ta-stage', page.el);
    root.style.height = page.drawnHeight + 'px';
    root.setAttribute('aria-hidden', 'true');
    const veil = node('ta-veil', root);
    const rest = node('ta-rest', root);
    const land = node('ta-land', root);
    const core = node('ta-core', root);
    const keys = { swap: key(core, 'ta-key-swap', SWAP_ICON, 'arrange_swap'), tab: key(core, 'ta-key-tab', TAB_ICON, 'layout_add_tab') };
    const chip = node('ta-chip', root);
    const { member, base } = faceOf(tileId);
    const icon = _tabIcon(base, member);
    if (icon) chip.append(icon);
    const label = document.createElement('span');
    _applyMemberLabel(label, base, member);
    chip.append(label);
    const tabs = getDashboardLayout().groups[tileId]?.members.length || 1;
    if (tabs > 1) chip.append(`+${tabs - 1}`);   // they all go with it
    return { root, veil, rest, land, core, keys, chip };
  }

  function cellAt(page, box, e) {
    return { x: ((e.clientX - box.left) / box.width) * page.cols, y: ((e.clientY - box.top) / box.height) * page.rows };
  }

  function showCore(stage, page, target) {
    stage.core.hidden = !target;
    if (!target) return;
    const { w, h } = window.ArrangeModel.coreOf(page, target);
    place(stage.core, { x: target.x + (target.w - w) / 2, y: target.y + (target.h - h) / 2, w, h }, page);
  }

  function drawMove(g) {
    const { page, stage, id, at } = g;
    const plan = window.ArrangeModel.drop(page, id, at.x, at.y, g.grab);
    g.plan = plan;
    const target = page.tiles.find((t) => t.id === plan.target);
    // Where nothing would change, it lands where it is.
    place(stage.land, plan.kind === 'tab' ? target : plan.rects[id] || page.tiles.find((t) => t.id === id), page);
    const other = target && plan.rects[target.id];
    stage.veil.hidden = !other;
    if (other) place(stage.veil, target, page);
    stage.rest.hidden = !other;
    if (other) place(stage.rest, other, page);
    showCore(stage, page, target);
    for (const [kind, el] of Object.entries(stage.keys)) el.classList.toggle('is-on', plan.kind === kind);
    carryChip(stage, page, at);
  }

  // The name goes with the pointer, over it, whole on screen and off the two keys.
  function carryChip({ chip, core }, page, at) {
    const { offsetWidth: w, offsetHeight: h } = chip;
    const x = (at.x / page.cols) * page.width;
    const y = (at.y / page.rows) * page.drawnHeight;
    const left = Math.max(CHIP_GAP, Math.min(x - w / 2, page.width - w - CHIP_GAP));
    let top = y - h - CHIP_GAP;
    const keys = { left: core.offsetLeft, top: core.offsetTop, right: core.offsetLeft + core.offsetWidth, bottom: core.offsetTop + core.offsetHeight };
    const over = !core.hidden && left < keys.right && left + w > keys.left;
    if (over && top < keys.bottom && top + h > keys.top) top = keys.top - h - CHIP_GAP / 2;
    if (top < 0) top = over ? keys.bottom + CHIP_GAP / 2 : y + CHIP_GAP;
    chip.style.left = left + 'px';
    chip.style.top = top + 'px';
  }

  function drawResize(g) {
    const rects = g.resize(g.page, g.at);
    const key = JSON.stringify(rects);
    if (key === g.drawn) return;
    g.drawn = key;
    g.rects = rects;
    window.DashboardGrid.placeTiles(g.page.id, { ...g.start, ...rects }, g.page.rows, g.page.baseRows);
    g.follow?.(rects);
  }

  function begin(g) {
    const page = read(g.gridEl);
    if (!page) return false;
    g.page = page;
    g.start = Object.fromEntries(page.tiles.map(({ id, x, y, w, h }) => [id, { x, y, w, h }]));
    const grid = g.gridEl.getBoundingClientRect();
    g.box = { left: grid.left, top: grid.top, width: grid.width, height: grid.width * (page.drawnHeight / page.width) };
    if (g.id && !g.resize) {
      const tile = page.tiles.find((t) => t.id === g.id);
      if (!tile) return false;
      const from = cellAt(page, g.box, g.from);
      g.grab = { fx: (from.x - tile.x) / tile.w, fy: (from.y - tile.y) / tile.h };
      g.stage = buildStage(page, g.id);
      g.item.classList.add('is-lifted');
    }
    g.on = true;
    // The page's "+" stands down while a tile is handled (DashboardGrid.css).
    document.body.classList.add('gs-manipulating');
    return true;
  }

  function draw() {
    if (!live) return;
    live.frame = 0;
    if (live.resize) drawResize(live); else drawMove(live);
  }

  function onMove(e) {
    if (!live || e.pointerId !== live.pointer) return;
    if (!e.buttons) { giveUp(); return; }   // let go where the page could not hear it
    if (!live.on) {
      if (Math.hypot(e.clientX - live.from.clientX, e.clientY - live.from.clientY) < START_PX) return;
      if (!begin(live)) { end(); return; }
    }
    live.at = cellAt(live.page, live.box, e);
    if (!live.frame) live.frame = requestAnimationFrame(draw);
  }

  // Hands the page back to whoever comes next, whatever happened.
  function end() {
    const g = live;
    live = null;
    if (!g) return null;
    if (g.frame) cancelAnimationFrame(g.frame);
    for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
    g.stage?.root.remove();
    g.item?.classList.remove('is-lifted');
    document.body.classList.remove('gs-manipulating');
    return g;
  }

  function onUp(e) {
    if (!live || e.pointerId !== live.pointer) return;
    if (live.on && live.frame) { cancelAnimationFrame(live.frame); draw(); }
    const g = end();
    if (g.on) finish(g);
  }

  function finish(g) {
    const here = window.DashboardPager?.getCurrentPage?.() ?? g.page.id;
    const saved = here === g.page.id && (g.plan?.kind === 'tab' ? makeTab(g.page, g.id, g.plan.target)
      : commit(g.page, g.rects || g.plan?.rects || {}, { slide: !g.resize }));
    if (!saved) window.DashboardGrid.drawPage(g.page.id);
    window.TileArrange.refresh({ anew: true });
  }

  /** Give the page back as it is saved: whatever the pull had moved goes home. */
  function giveUp() {
    const g = end();
    if (!g?.on) return;
    window.DashboardGrid.drawPage(g.page.id);
    window.TileArrange.refresh({ anew: true });
  }

  function onCancel(e) { if (e.pointerId === live?.pointer) giveUp(); }
  // Focus moving inside the page is a blur too; only the window's own means the pointer is gone.
  function onBlur(e) { if (e.target === window) giveUp(); }
  function onKey(e) {
    if (e.key !== 'Escape' || !live?.on) return;
    e.preventDefault();
    e.stopPropagation();
    giveUp();
  }

  // Every tab of the carried tile joins the target, which keeps its place, as do the others.
  function makeTab(page, movedId, targetId) {
    if (window.ArrangeApply.stamp() !== page.stamp) return false;
    const before = window.ArrangeApply.capture();
    const { groups } = getDashboardLayout();
    const moved = [...(groups[movedId]?.members || [movedId])];
    const host = groups[targetId]?.members[0] || targetId;
    for (const member of moved) window.DashboardTabGroups.mergeOnDrop(member, host);
    const joined = Object.values(getDashboardLayout().groups).find((g) => g.members.includes(host));
    if (!joined) return false;
    const { [movedId]: gone, [targetId]: place, ...rest } = page.placed;
    window.DashboardGrid.arrangePage(page.id, { ...rest, [joined.id]: place });
    window.ArrangeApply.remember(page, before, true);
    return true;
  }

  const LISTENERS = [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onCancel], ['keydown', onKey], ['blur', onBlur], ['xenon:page-change', giveUp]];

  /** Follow `e`'s pointer as a gesture on `gridEl`. `resize(page, at)` answers the tiles a pull changes. */
  function follow(e, gridEl, what) {
    if (live?.on) return;   // one hand at a time
    end();
    live = { ...what, gridEl, pointer: e.pointerId, from: { clientX: e.clientX, clientY: e.clientY } };
    for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || !document.body.classList.contains('layout-editing')) return;
    const item = e.target.closest?.('.grid-stack-item[gs-id]');
    const gridEl = item?.parentElement;
    if (!gridEl?.gridstack || gridEl.classList.contains('grid-stack-static') || e.target.closest(NOT_A_DRAG)) return;
    const id = item.getAttribute('gs-id');
    const corner = e.target.closest('.ui-resizable-handle')?.dataset.corner;
    follow(e, gridEl, corner ? { item, id, resize: (page, at) => window.ArrangeModel.pullCorner(page, id, corner, at.x, at.y) } : { item, id });
  });

  window.ArrangeGesture = { follow, giveUp };
})();
