// A small menu or a list that opens over everything else, beside the control it belongs to. A fixed box alone is
// not enough: a mask, a filter, a transform or the edge of a tile around it still cuts it. The browser's top layer
// is out of their reach. Safari before 17 has no popovers and keeps the fixed box.
// window.FloatBox: lift / drop the box, bounds() it must stay in, moveTo() a point, beside() a control, results() under a search field.
'use strict';

(() => {
  const GAP = 6, MARGIN = 8;   // layout px
  const following = new WeakMap();  // open box -> its next look at where the control is

  // The box a menu must stay inside, in on-screen coordinates.
  const bounds = () => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });

  function lift(box) {
    Object.assign(box.style, { position: 'fixed', margin: '0', right: 'auto', bottom: 'auto' });
    if (typeof box.showPopover !== 'function') return;
    // 'manual': whoever opened it closes it, not the browser.
    box.setAttribute('popover', 'manual');
    box.showPopover();
  }

  function drop(box) {
    if (following.has(box)) cancelAnimationFrame(following.get(box));
    following.delete(box);
    if (typeof box.showPopover === 'function' && box.matches(':popover-open')) box.hidePopover();
  }

  // On-screen px per layout px. The interface scale's CSS zoom makes
  // them different units; measured from the box itself, it holds however the scaling was applied.
  const scaleOf = (box) => (box.offsetHeight > 0 ? (box.getBoundingClientRect().height / box.offsetHeight) || 1 : 1);

  // Without the top layer, a transformed, filtered or contained ancestor becomes the containing block for
  // `position: fixed`, and the box lands away from its control. Rather than hunt for which ancestor did it,
  // measure where the box ended up and correct by the difference, in layout px: undivided by the scale it
  // undershoots by exactly that factor and never lands.
  function moveTo(box, left, top, scale) {
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    const got = box.getBoundingClientRect();
    const dx = (left - got.left) / scale, dy = (top - got.top) / scale;
    if (!dx && !dy) return;
    box.style.left = (left + dx) + 'px';
    box.style.top = (top + dy) + 'px';
  }

  // Above the control (`under`: below it) when there is room, else on the roomier side, where it scrolls if it must.
  function place(box, control, atEnd, under) {
    box.style.maxHeight = '';
    const b = bounds(), r = control.getBoundingClientRect(), scale = scaleOf(box);
    const gap = GAP * scale, margin = MARGIN * scale;
    const above = r.top - b.top - gap - margin, below = b.top + b.height - r.bottom - gap - margin;
    const w = box.offsetWidth * scale, natural = box.offsetHeight * scale;
    const goesUp = under ? natural > below && above > below : natural <= above || above >= below;
    const h = Math.min(natural, Math.max(goesUp ? above : below, 0));
    if (h < natural) box.style.maxHeight = h / scale + 'px';
    const left = atEnd ? r.right - w : r.left;
    moveTo(box, Math.max(b.left + margin, Math.min(left, b.left + b.width - margin - w)), goesUp ? r.top - gap - h : r.bottom + gap, scale);
  }

  // The menu goes where its control goes while it is open: a pane scrolls, the window changes size, or the
  // press itself moves the control (on a phone the chat takes the whole screen when it is touched).
  function beside(box, control, { atEnd = false, under = false } = {}) {
    lift(box);
    let last = '';
    const follow = () => {
      if (!box.isConnected) { drop(box); return; }
      const r = control.getBoundingClientRect(), now = [r.left, r.top, r.width, box.scrollHeight, window.innerWidth, window.innerHeight].join();
      if (now !== last) {
        if (under) box.style.width = r.width / scaleOf(box) + 'px';
        place(box, control, atEnd, under);
        // Its page was swiped away: clamped to the window, the box would stay there alone.
        box.style.visibility = r.right <= 0 || r.left >= window.innerWidth || r.bottom <= 0 || r.top >= window.innerHeight ? 'hidden' : '';
      }
      last = now;
      following.set(box, requestAnimationFrame(follow));
    };
    follow();
  }

  // The rows found by a search field, as wide as the field: call it after every change of the rows. A press
  // elsewhere empties the list; the widget fills it again when the field takes the focus.
  function results(list, field) {
    // In Settings the list is part of the page: under a field at the bottom of the window it opened out of sight.
    if (getComputedStyle(list).position === 'static') { list.scrollIntoView({ block: 'nearest' }); return; }
    if (!list.childElementCount) { drop(list); return; }
    if (following.has(list)) return; // it sees its new height by itself
    beside(list, field, { under: true });
    const elsewhere = (e) => {
      if (list.contains(e.target) || field.contains(e.target)) return;
      document.removeEventListener('pointerdown', elsewhere, true);
      list.replaceChildren();
      drop(list);
    };
    document.addEventListener('pointerdown', elsewhere, true);
  }

  window.FloatBox = { bounds, lift, drop, scaleOf, moveTo, beside, results };
})();
