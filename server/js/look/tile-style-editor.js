// Per-tile style editor: one tile's own material, colours, shape, background
// picture, frame and overlays. Opened from the edit bar (dashboard-grid.js).
//
// It opens on the few things most people want (tile-style-material-pane.js) and one
// row for each of the others, which has a page of its own (tile-style-pages.js). A
// page only shows what changes something on this tile (tile-style-probe.js).
//
// Every change repaints the tile at once and persists through setTileStyle()
// after a short pause; normalizeTileStyle() (dashboard-instances.js) is the one
// validator on the way to the store, and the online Maker uses the same one.
//
// There is no "Follow theme / Customize" switch any more. A colour the user
// picks is in effect, a colour they did not pick is the theme's, and every row
// says which. The style is stored with mode "custom" exactly when it carries a
// colour, a gradient or a font, which is what applyTileStyle() has always
// required before painting them.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const tt = (k, fb) => (typeof t === 'function' ? t(k) : fb) || fb;
  const COPY_KEY = 'xenon.tileStyleClipboard';

  function tileEl(id) {
    // By attribute: copy ids contain '~', which breaks CSS selectors.
    for (const n of document.querySelectorAll('.grid-stack-item[gs-id]')) {
      if (n.getAttribute('gs-id') === id) return n;
    }
    return null;
  }

  // A tab group's tabs as [{ id, label }], named as the bar shows them; [] for
  // any other tile.
  function groupTabs(id) {
    const layout = getDashboardLayout();
    const group = layout && layout.groups && layout.groups[id];
    if (!group || !Array.isArray(group.members)) return [];
    const el = tileEl(id);
    const shown = {};
    if (el) el.querySelectorAll('.tabgroup-tab[data-member]').forEach((tab) => {
      const lab = tab.querySelector('.tabgroup-tab-label');
      shown[tab.dataset.member] = (lab && lab.textContent.trim()) || '';
    });
    return group.members.map((mid) => ({ id: mid, label: shown[mid] || mid }));
  }

  // ── Shell ─────────────────────────────────────────────────────────────────
  let overlayEl = null;
  let flush = null;

  // True when a window was open: Escape closes this before it leaves layout mode.
  function close() {
    // Flush a pending persist so closing right after a drag never drops it.
    if (flush) { const f = flush; flush = null; try { f(); } catch (_) {} }
    if (!overlayEl) return false;
    overlayEl.remove();
    overlayEl = null;
    spotlight(null);
    return true;
  }

  // While the window is open the marks of layout mode step aside, so the tile
  // being dressed is seen as it will be, and a ring says which one it is.
  function spotlight(el) {
    document.querySelectorAll('.grid-stack-item.is-style-target').forEach((n) => n.classList.remove('is-style-target'));
    document.body.classList.toggle('tile-styling', !!el);
    if (el) el.classList.add('is-style-target');
  }

  // The window opens on the far side of the tile, never over it.
  function placeAwayFrom(overlay, el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    overlay.classList.toggle('is-left', r.left + r.width / 2 > window.innerWidth / 2);
  }

  function readClipboard() {
    try { const raw = localStorage.getItem(COPY_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
  }

  function makeDraggable(pop, head, overlay) {
    let from = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      // In layout px: under the interface scale a rect and a pointer read in screen px.
      const z = window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1, r = pop.getBoundingClientRect();
      Object.assign(pop.style, { position: 'fixed', margin: '0', left: `${r.left / z}px`, top: `${r.top / z}px` });
      overlay.classList.add('is-moved');
      from = { x: e.clientX, y: e.clientY, left: r.left / z, top: r.top / z, z };
      try { head.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => {
      if (!from) return;
      const { z } = from, w = pop.offsetWidth, h = Math.min(pop.offsetHeight, window.innerHeight / z - 12);
      pop.style.left = `${Math.max(6, Math.min(window.innerWidth / z - w - 6, from.left + e.clientX / z - from.x / z))}px`;
      pop.style.top = `${Math.max(6, Math.min(window.innerHeight / z - h - 6, from.top + e.clientY / z - from.y / z))}px`;
    });
    const end = (e) => { from = null; try { head.releasePointerCapture(e.pointerId); } catch (_) {} };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }

  function footer(ctx) {
    const foot = mk('div', 'tile-style-foot');
    const reset = mk('button', 'tile-style-btn', tt('tile_style_reset', 'Reset')); reset.type = 'button';
    reset.addEventListener('click', () => {
      // Drop the pending persist FIRST, or closing would write it back.
      ctx.cancel();
      setTileStyle(ctx.id, null);
      close();
    });
    const copy = mk('button', 'tile-style-btn', tt('tile_style_copy', 'Copy')); copy.type = 'button';
    const paste = mk('button', 'tile-style-btn', tt('tile_style_paste', 'Paste')); paste.type = 'button';
    // Nothing copied yet, nothing to paste.
    paste.hidden = !readClipboard();
    copy.addEventListener('click', () => {
      try { localStorage.setItem(COPY_KEY, JSON.stringify(window.TileStyleWork.buildStyle(ctx.work))); } catch (_) { return; }
      paste.hidden = false;
      if (window.XenonToast) window.XenonToast.show({ type: 'success', kicker: tt('tile_style_title', 'Widget style'), message: tt('tile_style_copied', 'Style copied. Open another widget and paste it.') });
    });
    paste.addEventListener('click', () => {
      const DI = window.DashboardInstances || {};
      const style = DI.normalizeTileStyle ? DI.normalizeTileStyle(readClipboard()) : null;
      if (!style) return;
      ctx.cancel();
      setTileStyle(ctx.id, style);
      open(ctx.id);   // rebuild every field from the pasted style
    });
    const done = mk('button', 'tile-style-btn primary', tt('tile_style_done', 'Done')); done.type = 'button';
    done.addEventListener('click', close);
    const left = mk('div', 'tile-style-foot-group');
    left.append(reset, copy, paste);
    foot.append(left, done);
    return foot;
  }

  function open(id) {
    if (!id) return;
    close();
    const hs = (typeof hubSettings !== 'undefined' && hubSettings) || {};
    const pal = (typeof window.getEffectiveThemePalette === 'function' && window.getEffectiveThemePalette()) || {};
    const work = window.TileStyleWork.workingCopy(tileStyleForId(getDashboardLayout(), id) || {});
    const afterPaint = [];
    // Continuous inputs fire dozens of times a second: repaint only this tile
    // now, persist (store write, all-tile repaint, settings save) once it settles.
    let timer = null;
    const persist = () => { timer = null; setTileStyle(id, window.TileStyleWork.buildStyle(work)); };
    const commit = () => {
      const el = tileEl(id);
      if (el) applyTileStyle(el, window.TileStyleWork.buildStyle(work));
      afterPaint.forEach((fn) => fn());
      clearTimeout(timer);
      timer = setTimeout(persist, 250);
    };
    const cancel = () => { clearTimeout(timer); timer = null; flush = null; };
    flush = () => { if (timer) { clearTimeout(timer); persist(); } };
    const TDP = window.TileDecorPresets || {
      TILE_DECOR_FRAMES: [], TILE_DECOR_OVERLAYS: [], TILE_DECOR_OVERLAY_CATS: [], TILE_DECOR_LOOKS: [],
      tileFramePresetUrl: () => '', tileOverlayPresetUrl: () => '',
    };
    const toast = (m) => { if (window.XenonToast) window.XenonToast.show({ type: 'error', kicker: tt('tile_style_title', 'Widget style'), message: String(m).slice(0, 200) }); };
    const busyPick = (btn, fn) => {
      btn.disabled = true;
      Promise.resolve().then(fn).catch((e) => toast(tt('decor_upload_failed', 'Upload failed') + (e && e.message ? `: ${e.message}` : '')))
        .finally(() => { btn.disabled = false; });
    };
    const leaveFor = (category) => { close(); if (typeof window.openSettings === 'function') window.openSettings(category); };
    const probe = window.TileStyleProbe.probeFor(tileEl(id), () => window.TileStyleWork.buildStyle(work));
    // The Deck's case hides whatever lies behind it, unless it is set to none.
    const cased = !!tileEl(id)?.querySelector('.deck-root:not([data-plate="none"])');
    // So does the cover Media fills its panel with, but not a picture set as background.
    const covered = cased || !!tileEl(id)?.querySelector('.media-panel.has-image');
    const ctx = { id, tile: () => tileEl(id), probe, cased, covered, work, commit, cancel, hs, pal, afterPaint, TDP, tt, toast, busyPick, seedAccent: pal.accent, leaveFor };

    const overlay = mk('div', 'tile-style-overlay');
    overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
    const pop = mk('div', 'tile-style-pop wide');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', tt('tile_style_title', 'Widget style'));
    const head = mk('div', 'tile-style-head tile-style-drag', tt('tile_style_title', 'Widget style'));
    pop.appendChild(head);
    makeDraggable(pop, head, overlay);
    const pages = [
      window.TileStyleColorsPane.colorsPage(ctx),
      window.TileStyleDecorPanes.backgroundPage(ctx),
      window.TileStyleDecorPanes.decorPage(ctx),
      window.TileStyleShapePane.shapePage(ctx),
      window.TileStyleControlsPane.controlsPage(ctx),
    ];
    // Only a tab group has tabs to colour, one by one.
    const members = groupTabs(id);
    if (members.length && window.TileStyleTabsPane) pages.push(window.TileStyleTabsPane.tabsPage(ctx, members));
    window.TileStylePages.mount(ctx, pop, window.TileStyleMaterialPane.materialPane(ctx), pages);
    pop.appendChild(footer(ctx));
    overlay.appendChild(pop);
    placeAwayFrom(overlay, tileEl(id));
    document.body.appendChild(overlay);
    spotlight(tileEl(id));
    overlayEl = overlay;
    afterPaint.forEach((fn) => fn());
  }

  window.openTileStyleEditor = open;
  window.closeTileStyleEditor = close;
  window.closeTileStyleEditor.onEscape = () => (!!overlayEl && window.TileStylePages.back(overlayEl)) || close();
})();
