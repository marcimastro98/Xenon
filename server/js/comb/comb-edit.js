'use strict';

// A honeycomb page while the dashboard is edited: drag a hexagon onto another and they change places,
// the cross takes one away, the empty one at the end adds what is missing. Arrow keys move the one in
// focus. The page saves an order and nothing else (comb-faces.js).
(() => {
  const START_PX = 5;
  const HOLD_MS = 260;   // a finger that moves sooner is scrolling the page
  const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
  let drag = null;
  let picker = null;

  const editing = () => document.body.classList.contains('layout-editing');
  const orderOf = (view) => [...view.cells.keys()];

  function button(className, markup, words) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = className;
    key.innerHTML = markup;
    key.setAttribute('aria-label', words);
    key.title = words;
    return key;
  }

  /** Save the page as a honeycomb of `faces`, or as an ordinary page when null. */
  function save(pageId, faces) {
    const layout = getDashboardLayout();
    const page = layout.pages.find((p) => p.id === pageId);
    if (!page) return;
    if (faces) page.comb = window.CombFaces.normalize({ faces }); else delete page.comb;
    saveDashboardLayout(layout, { status: false });
    window.CombView.refresh();
    window.TileArrange?.changed?.();
  }

  /** Make one change that Undo can take back; one that made or threw away a copy cannot be. */
  function step(pageId, change) {
    const { capture, remember } = window.ArrangeApply;
    const before = capture();
    change();
    const same = capture().tiles.map(([id]) => id).join() === before.tiles.map(([id]) => id).join();
    if (same && editing()) remember({ id: pageId, el: window.CombView.viewOf(pageId)?.layer.parentElement }, before, true);
    window.TileArrange?.changed?.();
  }

  function swap(pageId, view, a, b) {
    const faces = orderOf(view);
    const [i, j] = [faces.indexOf(a), faces.indexOf(b)];
    if (i < 0 || j < 0 || i === j) return;
    [faces[i], faces[j]] = [b, a];
    step(pageId, () => save(pageId, faces));
  }

  // The last hexagon of a widget takes the widget off the page too, or it would come back as itself.
  function takeAway(pageId, view, cell) {
    const others = [...view.cells.values()].filter((parts) => parts.cell.face !== cell.face);
    save(pageId, others.map((parts) => parts.cell.face));
    if (!cell.tile || others.some((parts) => parts.cell.member === cell.member)) return;
    const layout = getDashboardLayout();
    if (layout.groups?.[cell.tile]) { window.DashboardTabGroups.removeMemberFromGroup(cell.tile, cell.member); return; }
    if (!layout.widgets[cell.member]) { window.DashboardGrid.removePlacement(cell.member); return; }
    layout.widgets[cell.member].visible = false;
    saveDashboardLayout(layout);
    applyDashboardLayout();
  }

  /** The widget `face` reads for, put on the page when it is not there. */
  function needs(pageId, face) {
    const wanted = window.CombFaces.FACES[face];
    const here = window.CombFaces.widgetsOn(getDashboardLayout(), pageId);
    if (wanted.length && !here.some((w) => wanted.includes(w.widget))) window.DashboardGrid.addWidgetToPage(wanted[0], pageId);
  }

  function add(pageId, face) {
    const faces = window.CombFaces.cells(getDashboardLayout(), pageId).map((cell) => cell.face);
    save(pageId, [...faces, face]);
    needs(pageId, face);
    window.CombView.refresh();
  }

  // The clock has no tile to lend it an icon; drawn as the palette's.
  const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>';

  function closePicker() {
    picker?.remove();
    picker = null;
  }
  function openPicker(pageId, view) {
    closePicker();
    const missing = window.CombFaces.IDS.filter((face) => !view.cells.has(face));
    picker = document.createElement('dialog');
    picker.className = 'comb-pick';
    // Everything sits in a box of its own, so only a press beside it lands on the dialog.
    const box = document.createElement('div');
    const title = document.createElement('h2');
    title.textContent = t('comb_add');
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'comb-pick-close';
    shut.setAttribute('aria-label', t('comb_close'));
    shut.innerHTML = window.CombDraw.icon('close');
    shut.addEventListener('click', closePicker);
    const list = document.createElement('div');
    list.className = 'comb-pick-list';
    for (const face of missing) {
      const key = document.createElement('button');
      key.type = 'button';
      const tile = window.CombFaces.FACES[face][0];
      const icon = tile && _tabIcon(tile);
      if (icon) key.append(icon);
      else key.innerHTML = CLOCK;
      key.append(window.CombView.nameOf(face));
      key.addEventListener('click', () => { closePicker(); step(pageId, () => add(pageId, face)); });
      list.append(key);
    }
    box.append(title, shut, list);
    picker.append(box);
    picker.addEventListener('click', (e) => { if (e.target === picker) closePicker(); });
    picker.addEventListener('close', closePicker);
    document.body.append(picker);
    picker.showModal();
  }

  /** Give a page's hexagons what editing needs, or take it back; answers the extra ones to place. */
  function dress(pageId, view) {
    const on = editing();
    view.layer.classList.toggle('is-editing', on);
    if (!on) { view.plus?.remove(); view.plus = null; }
    for (const parts of view.cells.values()) {
      if (!on) { parts.off?.remove(); parts.off = null; continue; }
      if (!parts.off) {
        parts.off = button('comb-off', CROSS, t('comb_remove'));
        parts.off.addEventListener('click', () => step(pageId, () => takeAway(pageId, view, parts.cell)));
        parts.root.append(parts.off);
      }
    }
    if (!on || window.CombFaces.IDS.every((face) => view.cells.has(face))) { view.plus?.remove(); view.plus = null; return []; }
    if (!view.plus) {
      view.plus = document.createElement('div');
      view.plus.className = 'comb-cell is-plus';
      const key = button('comb-hex', PLUS, t('comb_add'));
      key.addEventListener('click', () => openPicker(pageId, view));
      view.plus.append(key);
      view.layer.append(view.plus);
    }
    return [view.plus];
  }

  // ── Moving one ──
  const scale = () => (window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1);
  const middle = (node) => { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; };

  function targetAt(e) {
    return drag.others.find(({ at }) => Math.hypot(e.clientX - at.x, e.clientY - at.y) < at.r)?.root || null;
  }
  function lift() {
    drag.on = true;
    drag.root.classList.add('is-carried');
  }
  function onMove(e) {
    if (e.pointerId !== drag?.pointer) return;
    const dx = e.clientX - drag.from.x;
    const dy = e.clientY - drag.from.y;
    if (!drag.on && Math.hypot(dx, dy) < START_PX) return;
    if (!drag.on && drag.hold) { end(e); return; }
    lift();
    drag.root.style.translate = `${dx / scale()}px ${dy / scale()}px`;
    const over = targetAt(e);
    if (over === drag.over) return;
    drag.over?.classList.remove('is-target');
    over?.classList.add('is-target');
    drag.over = over;
  }
  function end(e) {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pointer)) return;
    const { root, over, pageId, view, hold } = drag;
    clearTimeout(hold);
    drag = null;
    for (const [type, fn] of LISTENERS) window.removeEventListener(type, fn, true);
    root.classList.remove('is-carried');
    root.style.translate = '';
    over?.classList.remove('is-target');
    if (e.type === 'pointerup' && over) swap(pageId, view, root.dataset.face, over.dataset.face);
  }
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e); } };
  const LISTENERS = [['pointermove', onMove], ['pointerup', end], ['pointercancel', end], ['keydown', onKey]];

  const heldBy = (target) => {
    const root = target.closest?.('.comb-hex')?.parentElement;
    if (!root?.dataset.face || !editing()) return null;
    const pageId = root.closest('.pager-page')?.dataset.page;
    const view = window.CombView.viewOf(pageId);
    return view && { root, pageId, view };
  };

  document.addEventListener('pointerdown', (e) => {
    const held = e.button === 0 && e.isPrimary && !drag && heldBy(e.target);
    if (!held) return;
    const others = [...held.view.cells.values()].filter((p) => p.root !== held.root).map(({ root }) => ({ root, at: middle(root) }));
    drag = { ...held, pointer: e.pointerId, from: { x: e.clientX, y: e.clientY }, others, over: null, on: false, hold: 0 };
    if (e.pointerType === 'touch' && document.documentElement.classList.contains('is-stacked')) {
      drag.hold = setTimeout(() => { drag.hold = 0; lift(); }, HOLD_MS);
    }
    for (const [type, fn] of LISTENERS) window.addEventListener(type, fn, true);
  });
  // The page would scroll under a hexagon that was lifted by holding it.
  document.addEventListener('touchmove', (e) => { if (drag?.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const held = by && heldBy(e.target);
    if (!held) return;
    e.preventDefault();
    const faces = orderOf(held.view);
    const other = faces[faces.indexOf(held.root.dataset.face) + by];
    if (!other) return;
    swap(held.pageId, held.view, held.root.dataset.face, other);
    held.view.cells.get(held.root.dataset.face)?.key.focus();
  });

  window.CombEdit = { dress, save, add, needs };
})();
