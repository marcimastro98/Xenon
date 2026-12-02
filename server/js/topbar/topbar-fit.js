// Full topbar fit — the bar is three columns (buttons · clock · actions) and the
// two outer ones only get what the clock leaves. Their content is not fixed: Layout
// mode adds five page tools beside the dots, every page adds a dot, favourites add
// icons. On a narrow or zoomed screen the right group then grew past its column and
// slid under the clock (seen on an Edge running the app zoomed in).
//
// When either outer group would reach the clock, the bar drops its button labels
// (`.topbar-squeezed`, icons only, same 36px targets) instead of overlapping. It is
// measured with labels ON every time, so the bar gets its words back the moment
// there is room again, and never flips back and forth on its own result.
(() => {
  'use strict';

  const CLEARANCE = 8; // px kept free on each side of the clock

  // Pure: given the three boxes (left/right edges, plus the quickbar's height and
  // one button's height to spot a wrapped row), does the bar need to squeeze?
  function needsSqueeze(m) {
    if (!(m?.clock?.right > m?.clock?.left)) return false;
    const rightHits = !!m.actions && m.actions.left < m.clock.right + CLEARANCE;
    const leftHits = !!m.quick && m.quick.right > m.clock.left - CLEARANCE;
    const wrapped = !!m.quick && m.buttonHeight > 0 && m.quick.height > m.buttonHeight * 1.5;
    return rightHits || leftHits || wrapped;
  }

  // Pure: does what the clock holds run past its own column? Its column is what the
  // two groups leave, so a badge or a track beside the weather can push the last chip
  // over the edge of the pill (an SDK badge at 820px wide, 30 Nov 2026).
  function clockSpills(m) {
    if (!m?.clock || !m.clockContent) return false;
    return m.clockContent.right > m.clock.right + 1 || m.clockContent.left < m.clock.left - 1;
  }

  // What the clock gives up, in order, when it spills: the place under the weather,
  // then the date. Both stay one tap away (the weather card, the calendar).
  const TIGHT_STEPS = ['topbar-tight-place', 'topbar-tight-date'];

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = { needsSqueeze, clockSpills, CLEARANCE, TIGHT_STEPS };
    return;
  }

  let bar = null;
  let frame = 0;

  // The right group's real extent: its children, not its own box, because an
  // end-aligned grid item that is too wide overflows its column to the LEFT.
  function contentLeft(el) {
    let left = Infinity;
    for (const child of el.children) {
      const r = child.getBoundingClientRect();
      if (r.width > 0) left = Math.min(left, r.left);
    }
    return left;
  }

  function contentRight(el) {
    let right = -Infinity;
    for (const child of el.children) {
      const r = child.getBoundingClientRect();
      if (r.width > 0) right = Math.max(right, r.right);
    }
    return right;
  }

  // Every drawn piece inside the clock: its rows are `display: contents`, so their
  // own boxes are empty and only the pieces show how far the content reaches.
  function deepExtent(el) {
    let left = Infinity;
    let right = -Infinity;
    for (const node of el.querySelectorAll('*')) {
      const r = node.getBoundingClientRect();
      if (r.width <= 0) continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
    }
    return right > left ? { left, right } : null;
  }

  function measure() {
    const clock = bar.querySelector(':scope > .clock');
    const quick = bar.querySelector(':scope > .quickbar');
    const actions = bar.querySelector(':scope > .top-actions');
    // The clock lives in the island in Minimal mode, and a hidden bar has no boxes.
    if (!clock || bar.getBoundingClientRect().width === 0) return null;
    const c = clock.getBoundingClientRect();
    const button = quick?.querySelector('.topbtn');
    return {
      clock: { left: c.left, right: c.right },
      clockContent: deepExtent(clock),
      actions: actions ? { left: contentLeft(actions) } : null,
      quick: quick ? { right: contentRight(quick), height: quick.getBoundingClientRect().height } : null,
      buttonHeight: button ? button.getBoundingClientRect().height : 0,
    };
  }

  function fit() {
    frame = 0;
    if (!bar || document.hidden) return;
    // Fast-path when hidden or in Minimal mode (clock lives in the island).
    const clock = bar.querySelector(':scope > .clock');
    if (!clock || bar.getBoundingClientRect().width === 0) return;
    // Measure the roomy version; both reads happen inside this one frame, so the
    // labels never visibly blink off and on.
    bar.classList.remove('topbar-squeezed', ...TIGHT_STEPS);
    const roomy = measure();
    if (!roomy) return;
    bar.classList.toggle('topbar-squeezed', needsSqueeze(roomy));
    // Labels gone and the clock still spills: give up one piece at a time, measured again after each.
    let spills = clockSpills(roomy);
    for (const step of TIGHT_STEPS) {
      if (!spills) break;
      bar.classList.add(step);
      spills = clockSpills(measure());
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(fit);
  }

  function init() {
    bar = document.querySelector('.topbar');
    if (!bar || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(schedule);
    ro.observe(bar);
    for (const el of bar.querySelectorAll(':scope > .quickbar, :scope > .clock, :scope > .top-actions')) ro.observe(el);
    // Page tools, dots and favourites change the right group's CONTENT without
    // always changing the observed boxes (it overflows instead of growing).
    const mo = new MutationObserver(schedule);
    for (const el of bar.querySelectorAll(':scope > .top-actions, :scope > .quickbar')) mo.observe(el, { childList: true, subtree: true });
    // A badge or a track arriving spills the clock without growing its box. Only those
    // rows: the digits and the vitals rewrite their text every tick.
    for (const el of bar.querySelectorAll('.clock-sdkbadges, .clock-media')) mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    for (const el of bar.querySelectorAll('.clock-vitals')) mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('xenon:page-change', schedule);
    schedule();
  }

  window.TopbarFit = { refresh: schedule };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
