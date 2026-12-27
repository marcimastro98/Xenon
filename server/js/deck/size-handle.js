// The corner of a key being edited: drag it and the key takes as many cells as the finger covers, tap
// it for the next usual size, or use the arrow keys. While it is dragged the whole page is already as it
// would become. window.DeckSizeHandle.
'use strict';

window.DeckSizeHandle = ({ el, tr }) => {
  const TAPS = [[1, 1], [2, 1], [2, 2], [1, 2]];   // a tap goes round these
  const TAP_PX = 6;
  const GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 6v1.5a14 14 0 0 1-14 14H6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';

  const nextTap = (now) => TAPS[(TAPS.findIndex(([w, h]) => w === now.w && h === now.h) + 1) % TAPS.length];

  // Where a key is drawn (js/deck/page-grid.js), which on this screen may not be where it is saved.
  const drawnAt = (node, name) => Number(node.style.getPropertyValue(name));

  // A browser gives a finger the nearest button, even from the middle of the key: a press counts for a
  // mark only within `margin` px of it, else it is the key's.
  function isOn(node, e, margin = 0) {
    const r = node.getBoundingClientRect();
    return e.clientX >= r.left - margin && e.clientX <= r.right + margin && e.clientY >= r.top - margin && e.clientY <= r.bottom + margin;
  }

  // The click that ends this press would land on what is drawn next in the same place.
  function dropClick() {
    const done = () => { removeEventListener('click', stop, true); removeEventListener('pointerdown', done, true); };
    const stop = (e) => { done(); if (e.detail) { e.preventDefault(); e.stopPropagation(); } };
    addEventListener('click', stop, true);
    addEventListener('pointerdown', done, true);
  }

  /** size(w, h) sets the key's size, preview(w, h) shows the page with it → the key's cell, undo() takes that back. */
  function bind(node, key, { size, preview, undo }) {
    const KS = window.DeckKeySize;
    const now = KS.spanOf(key);
    const handle = el('button', 'deck-key-size');
    handle.type = 'button';
    handle.innerHTML = GRIP;
    handle.title = tr('deck_key_size', 'Misura del tasto');
    handle.setAttribute('aria-label', handle.title + ' ' + now.w + ' x ' + now.h);

    let drag = null;   // { id, x, y, moved, cols, px, py, was, want, ghost }

    function start(e) {
      const grid = node.closest('.deck-grid');
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const rect = node.getBoundingClientRect();
      const scale = rect.width / node.offsetWidth || 1;
      const was = { w: drawnAt(node, '--key-w'), h: drawnAt(node, '--key-h') };   // as drawn: it may have taken free room
      const pitch = (side, count) => (side + gap * scale) / count;
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const ghost = el('div', 'deck-size-ghost');
      ghost.appendChild(el('span', 'deck-size-num'));
      grid.appendChild(ghost);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, cols, px: pitch(rect.width, was.w), py: pitch(rect.height, was.h), was, want: was, ghost };
      show({ ...was, x: drawnAt(node, '--key-x') - 1, y: drawnAt(node, '--key-y') - 1 }, was);
    }
    function show(cell, { w, h }) {
      if (cell) window.DeckPageGrid.place(drag.ghost, cell);
      drag.ghost.firstChild.textContent = w + ' x ' + h;
    }
    function move(e) {
      drag.moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= TAP_PX;
      if (!drag.moved) return;
      const { was } = drag;
      const cells = (from, by, pitch, most) => Math.max(1, Math.min(most, from + Math.round(by / pitch)));
      const want = {
        w: cells(was.w, e.clientX - drag.x, drag.px, Math.min(KS.SPAN_MAX, drag.cols)),
        h: cells(was.h, e.clientY - drag.y, drag.py, KS.SPAN_MAX),
      };
      if (want.w === drag.want.w && want.h === drag.want.h) return;
      drag.want = want;
      show(preview(want.w, want.h), want);
    }
    function end(e, keep) {
      if (!drag || e.pointerId !== drag.id) return;
      const { ghost, was, want, moved } = drag;
      drag = null;
      ghost.remove();
      if (e.type === 'pointerup') dropClick();
      if (keep && !moved) size(...nextTap(now));
      else if (keep && (want.w !== was.w || want.h !== was.h)) size(want.w, want.h);
      else undo();
    }

    handle.addEventListener('pointerdown', (e) => {
      if (!isOn(handle, e)) return;
      e.stopPropagation();
      if (e.button > 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      start(e);
    });
    handle.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) { e.stopPropagation(); move(e); } });
    handle.addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) { e.stopPropagation(); end(e, true); } });
    handle.addEventListener('pointercancel', (e) => end(e, false));
    // A pointer's tap was answered on the way up; this click is the keyboard's (detail 0).
    handle.addEventListener('click', (e) => { if (e.detail === 0) { e.stopPropagation(); size(...nextTap(now)); } });
    handle.addEventListener('keydown', (e) => {
      const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      size(Math.max(1, now.w + step[0]), Math.max(1, now.h + step[1]));
    });
    node.appendChild(handle);
  }

  return { bind, isOn };
};
