// Gestures on the dashboard pager (js/grid/dashboard-pager.js): a mouse or pen dragging the page
// background pans it, a mouse wheel over the background or the page dots turns the page, and a
// touch swipe is judged by the finger where the engine also reports it as wheel events.
//
// WebKitGTK (the Linux app) sends a touch drag to the page as wheel events as well. The ones
// sent during the drag follow the finger, but the one sent as the finger lifts carries the
// drag's momentum with the opposite sign (GitHub #163: +2604 px after steps of -15 to -33 px).
// Paging on wheel events sent swipes the wrong way: a short one came back, and one past the
// last page landed on the other page. So a wheel event that belongs to a touch never pages:
// the drag steps scroll natively, the lift-off one is dropped, and the finger's own travel
// picks the page when it lifts. Where a touch makes no wheel events (WebView2, WKWebView,
// browsers), nothing here acts on it: native scroll snapping does the swipe, as before.
(() => {
  'use strict';

  const TOUCH_QUIET_MS = 300; // a wheel event this soon after the lift still belongs to the touch
  const SWIPE_PX = 60;        // sideways travel that turns the page; less goes back
  const FLING_PX = 400;       // a wheel step this large is the lift-off momentum, never a drag step
  const SIDEWAYS_PX = 24;     // this much sideways is the pager's own reading of the event
  const LINE_PX = 40;         // a wheel that reports lines says 3 a notch
  // A touch that starts on these drags something of its own (a slider, a field): never a page swipe.
  const OWN_DRAG = 'input, select, textarea, [contenteditable], [draggable="true"]';

  // These take the sideways swipe: a Deck turns its own pages (js/deck/page-swipe.js), a notification
  // leaves its list (js/notifications/notification-remove.js).
  const TAKES_SWIPE = '.deck-well.has-pages, .wn-item';

  // Where a lifted finger sends the pager: +1 next page, -1 previous, 0 back to where it started.
  function swipeStep(dx, dy) {
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return 0;
    return dx < 0 ? 1 : -1;
  }

  function isFling(ev) {
    return Math.abs(ev.deltaX) >= FLING_PX && Math.abs(ev.deltaX) > Math.abs(ev.deltaY);
  }

  // A sideways scroller under the finger (a strip of cards in a tile) takes the drag itself.
  function inSidewaysScroller(el, stop) {
    for (let n = el; n && n !== stop; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
  }

  function ownDrag(target, viewport) {
    if (!(target instanceof Element)) return false;
    return !!target.closest(OWN_DRAG) || inSidewaysScroller(target, viewport);
  }

  // How far a plain mouse wheel turned, in pixels; 0 when the event belongs to someone else:
  // Shift is the pager's own way, Ctrl zooms, sideways is a trackpad.
  function plainWheel(ev) {
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) return 0;
    const sideways = Math.abs(ev.deltaX);
    if (sideways >= SIDEWAYS_PX || Math.abs(ev.deltaY) <= sideways) return 0;
    return ev.deltaMode ? ev.deltaY * LINE_PX : ev.deltaY;
  }

  // Something from `el` up scrolls up and down, the document too on a narrow screen.
  function scrollsUpDown(el, styleOf = getComputedStyle) {
    for (let n = el; n; n = n.parentElement) {
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      const overflow = styleOf(n).overflowY;
      if (/auto|scroll/.test(overflow)) return true;
      if (n === n.ownerDocument?.scrollingElement && !/hidden|clip/.test(overflow)) return true;
    }
    return false;
  }

  // The wheel turns a page only where it has nothing else to do: a page's empty background, with
  // nothing under the pointer to scroll, and the page dots.
  function bindWheel(viewport, pager, ownsWheel) {
    const turn = (ev) => {
      const by = plainWheel(ev);
      if (!by || !pager.enabled() || ownsWheel(ev)) return;
      if (ev.currentTarget === viewport && (ev.target.closest(pager.interactive) || scrollsUpDown(ev.target))) return;
      ev.preventDefault();
      const step = window.WheelPush.shared.turn(by, ev.timeStamp);
      if (step) pager.goFrom(pager.startIndex(), step);
    };
    viewport.addEventListener('wheel', turn, { passive: false });
    pager.dots?.addEventListener('wheel', turn, { passive: false });
  }

  // pager: { enabled(), interactive, dots, startIndex(), goFrom(index, step), goNearest() }.
  // Returns { ownsWheel(ev) }, which the pager's wheel listener asks first, and { panning() }: a page
  // held still under the mouse is not at rest, and parking the others then would blank them in view.
  function bind(viewport, pager) {
    let touch = null;          // the one finger down: where, on which page, whether it made wheel events
    let liftedAt = -Infinity;
    let pan = null;            // a mouse or pen dragging the background: { id, x, scroll, held }

    viewport.addEventListener('touchstart', (ev) => {
      const t = ev.touches.length === 1 ? ev.touches[0] : null;
      touch = t && { x: t.clientX, y: t.clientY, index: pager.startIndex(), wheels: false, own: ownDrag(ev.target, viewport), turns: !!ev.target.closest?.(TAKES_SWIPE) };
    }, { capture: true, passive: true });

    const lift = (ev) => {
      const t = touch;
      touch = null;
      liftedAt = performance.now();
      if (!t?.wheels || !pager.enabled()) return;
      const end = ev.changedTouches?.[0];
      const swiped = end && !t.own && !t.turns && ev.type === 'touchend';
      pager.goFrom(t.index, swiped ? swipeStep(end.clientX - t.x, end.clientY - t.y) : 0);
    };
    viewport.addEventListener('touchend', lift, { capture: true, passive: true });
    viewport.addEventListener('touchcancel', lift, { capture: true, passive: true });

    function ownsWheel(ev) {
      if (!touch && performance.now() - liftedAt >= TOUCH_QUIET_MS) return false;
      if (touch) touch.wheels = true;
      if (isFling(ev) || (touch?.turns && Math.abs(ev.deltaX) > Math.abs(ev.deltaY))) ev.preventDefault();
      return true;
    }

    // Touch is left to native scrolling (and to the lift above). While editing the layout every
    // drag belongs to GridStack, whose grips sit outside the widgets: enabled() is false then.
    viewport.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'touch' || !pager.enabled() || ev.target.closest(pager.interactive)) return;
      pan = { id: ev.pointerId, x: ev.clientX, scroll: viewport.scrollLeft, held: false };
    });
    const endPan = () => {
      if (!pan) return;
      pan = null;
      pager.goNearest();
      viewport.classList.remove('is-panning');
    };
    viewport.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== pan?.id) return;
      // The button came up where the pager could not hear it: over the top bar, or outside the window.
      if (!ev.buttons) { endPan(); return; }
      // Held from the first move and not from the press, which would take a plain click off its target.
      if (!pan.held) {
        viewport.setPointerCapture(pan.id);
        viewport.classList.add('is-panning');
        pan.held = true;
      }
      viewport.scrollLeft = pan.scroll - (ev.clientX - pan.x);
    });
    viewport.addEventListener('pointerup', endPan);
    viewport.addEventListener('pointercancel', endPan);

    bindWheel(viewport, pager, ownsWheel);
    return { ownsWheel, panning: () => !!pan?.held };
  }

  if (typeof window !== 'undefined') window.PagerGestures = { bind };
  if (typeof module !== 'undefined' && module.exports) module.exports = { bind, swipeStep, isFling, plainWheel, scrollsUpDown, TOUCH_QUIET_MS };
})();
