// A placed key while its Deck is edited: tap to open it, drag to carry it, drag its corner to make it
// larger or smaller, and a badge to delete it.
'use strict';

window.DeckEditKey = (wrapper) => {
  const { saveConfig, render, openEditor, getConfig, navOf, tr, el, bindPressFeedback, wellContentSize } = wrapper;

  const { bind: bindSizeHandle, isOn } = window.DeckSizeHandle({ el, tr });
  const DEL_MARGIN = 10;   // the badge's press area (DeckPanelEdit.css)

  // Edit-mode interactions for a PLACED key: a quick-delete badge, drag-to-reorder
  // (drop on another slot to swap; drop on an empty slot to move there), and a plain
  // tap to open the editor. A small movement threshold separates a tap from a drag.
  function bindEditKey(tile, instanceId, navCtx, slotIndex, key, node) {
    bindPressFeedback(node);
    // A key's icon and background are <img>, and an image is natively draggable: the
    // browser's own drag starts, swallows the pointer stream and the cap never moves.
    // The images opt out individually; this catches anything draggable added later.
    node.addEventListener('dragstart', (e) => e.preventDefault());

    // Quick-delete badge (top-left). Its own pointerdown is swallowed so it never
    // starts a drag or the cap's press depression.
    const del = el('button', 'deck-key-del');
    del.type = 'button';
    del.title = tr('deck_edit_delete', 'Elimina');
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5.5 18.5 18.5M18.5 5.5 5.5 18.5" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" fill="none"/></svg>';
    del.addEventListener('pointerdown', (e) => { if (isOn(del, e, DEL_MARGIN)) e.stopPropagation(); });
    del.addEventListener('click', (e) => {
      if (e.detail && !isOn(del, e, DEL_MARGIN)) return;   // the key's own click: it opens the editor
      e.stopPropagation();
      saveConfig(instanceId, window.DeckModel.setKeyAt(getConfig(instanceId), navCtx, slotIndex, null));
      render(tile, instanceId);
    });
    node.appendChild(del);
    const sized = (w, h) => {
      const M = window.DeckModel;
      const cfg = getConfig(instanceId);
      // With its first large key a page takes the tile's shape: until then nobody measured it.
      if (!M.isArranged(M.resolveView(cfg, navCtx).profile)) window.DeckPageGrid.measure(instanceId, tile.querySelector('.deck-well'), wellContentSize);
      return M.setKeySize(cfg, navCtx, slotIndex, w, h);
    };
    const size = (w, h) => {
      const next = sized(w, h);
      if (saveConfig(instanceId, next.config) === false) return;
      render(tile, instanceId);
      tile.querySelector(`.deck-key[data-slot="${next.slot}"] .deck-key-size`)?.focus({ preventScroll: true });
    };
    const preview = (w, h) => {
      const M = window.DeckModel;
      const { config } = sized(w, h);
      const { page, profile } = M.resolveView(config, navCtx);
      return window.DeckPageGrid.tryOut(node.parentElement, instanceId, page, M.gridOf(config, navCtx.profileId), M.isArranged(profile), key.id);
    };
    bindSizeHandle(node, key, { size, preview, undo: () => render(tile, instanceId) });

    const THRESH = 7;
    let pid = null, downX = 0, downY = 0, dragging = false, moved = false, clone = null, ox = 0, oy = 0;
    // Which neighbouring pages can actually take this key, answered ONCE when the drag
    // starts (the config cannot change mid-drag) instead of on every pointermove — the
    // check normalizes the whole config, which is far too much for the move path.
    let canDropPage = { '-1': false, '1': false };

    // ONE hit test per pointermove for both drop targets: a slot in THIS deck, or a
    // pager arrow (drop there to carry the key onto the neighbouring page). Elements
    // outside the tile are skipped, which also discards the drag clone — it lives in
    // <body> and sits under the finger on every single move.
    const dropUnder = (x, y) => {
      for (const elx of document.elementsFromPoint(x, y)) {
        if (!elx.closest || !tile.contains(elx)) continue;
        const k = elx.closest('.deck-key');
        if (k && k.dataset.slot != null) return { slot: k };
        const arrow = elx.closest('.deck-arrow');
        if (arrow && !arrow.disabled) return { arrow, dir: arrow.classList.contains('deck-prev') ? -1 : 1 };
      }
      return {};
    };
    const clearDrop = () => tile.querySelectorAll('.is-drop').forEach((n) => { n.classList.remove('is-drop'); });
    // The drag clone is appended to <body>, which on the Xeneon Edge sits inside an
    // <html> with CSS `zoom` applied (fractional-DPR compensation). `zoom` magnifies
    // a descendant's inline px, so client-space coordinates (clientX/Y, getBoundingClientRect)
    // must be divided by the zoom factor when written to the clone, or it drifts away
    // from the finger. On desktop (zoom = 1) this is a no-op.
    const zoom = () => (window.__pageZoom && window.__pageZoom > 0) ? window.__pageZoom : 1;
    const startDrag = (e) => {
      dragging = true;
      node.classList.add('is-dragging');
      const cfg = getConfig(instanceId);
      canDropPage = {
        '-1': window.DeckModel.canMoveKeyToPage(cfg, navCtx, slotIndex, navCtx.pageIndex - 1),
        '1': window.DeckModel.canMoveKeyToPage(cfg, navCtx, slotIndex, navCtx.pageIndex + 1),
      };
      const r = node.getBoundingClientRect();
      const z = zoom();
      ox = e.clientX - r.left; oy = e.clientY - r.top;          // offset stays in client space
      clone = node.cloneNode(true);
      clone.classList.add('deck-drag-clone');
      clone.classList.remove('is-editing', 'is-dragging');
      clone.querySelectorAll('.deck-key-del, .deck-key-size').forEach((n) => { n.remove(); });
      const cell = Math.min(r.width / (key.w || 1), r.height / (key.h || 1));
      // Body-level clone: re-supply the deck-scoped sizing vars (the cell edge = one
      // cell of the key) and the resolved radius so it matches outside the deck subtree.
      // Sizes/positions are divided by the zoom so the magnified inline px land right.
      clone.style.setProperty('--deck-cell', (cell / z) + 'px');
      clone.style.setProperty('--deck-key-min', (cell / z) + 'px');
      clone.style.borderRadius = getComputedStyle(node).borderRadius;
      Object.assign(clone.style, { position: 'fixed', left: (r.left / z) + 'px', top: (r.top / z) + 'px', width: (r.width / z) + 'px', height: (r.height / z) + 'px', margin: '0' });
      document.body.appendChild(clone);
    };
    const moveClone = (e) => {
      const z = zoom();
      clone.style.left = ((e.clientX - ox) / z) + 'px';
      clone.style.top = ((e.clientY - oy) / z) + 'px';
      clearDrop();
      const hit = dropUnder(e.clientX, e.clientY);
      if (hit.slot && hit.slot !== node) hit.slot.classList.add('is-drop');
      else if (hit.arrow && canDropPage[hit.dir]) hit.arrow.classList.add('is-drop');
    };
    const endDrag = (e, dropped) => {
      if (clone) { clone.remove(); clone = null; }
      clearDrop();
      node.classList.remove('is-dragging');
      if (!dragging) return;
      dragging = false;
      const hit = dropped ? dropUnder(e.clientX, e.clientY) : {};
      if (hit.arrow && canDropPage[hit.dir]) {
        // Dropped on a pager arrow: the key moves to the neighbouring page and the
        // deck follows it there, so the drop stays visible instead of vanishing.
        const to = navCtx.pageIndex + hit.dir;
        saveConfig(instanceId, window.DeckModel.moveKeyToPage(getConfig(instanceId), navCtx, slotIndex, to));
        navOf(instanceId).pageIndex = to;
      } else {
        const to = hit.slot ? parseInt(hit.slot.dataset.slot, 10) : NaN;
        if (Number.isInteger(to) && to !== slotIndex) {
          saveConfig(instanceId, window.DeckModel.swapKeysAt(getConfig(instanceId), navCtx, slotIndex, to));
        }
      }
      render(tile, instanceId);   // rebuild (also clears any transient drag state)
    };

    node.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button > 0) return;
      pid = e.pointerId; downX = e.clientX; downY = e.clientY; moved = false;
      // Capture on the way DOWN, not once the drag starts: the drag only starts on the
      // first pointermove past the threshold, and a fast flick can leave the cap before
      // that move is delivered — no move on the node, no drag, the key stays put. The
      // badge stops propagation, so its own press never reaches here and never captures.
      try { node.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
    });
    node.addEventListener('pointermove', (e) => {
      if (pid == null || e.pointerId !== pid) return;
      if (!dragging && (Math.abs(e.clientX - downX) > THRESH || Math.abs(e.clientY - downY) > THRESH)) {
        moved = true; startDrag(e);
      }
      if (dragging) { e.preventDefault(); e.stopPropagation(); moveClone(e); }   // also blocks the pager swipe
    });
    const up = (e) => { if (pid != null && e.pointerId === pid) { endDrag(e, e.type === 'pointerup'); pid = null; } };
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);

    node.addEventListener('click', (e) => {
      if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; return; }
      openEditor(tile, instanceId, navCtx, slotIndex, key);
    });
  }

  return { bindEditKey };
};
