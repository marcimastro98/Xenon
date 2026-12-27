// Two fingers sideways on a trackpad: one push turns one page. A trackpad keeps scrolling after the
// fingers lift, for longer than a slide takes, and that tail must turn nothing, also when the page
// that turned under the pointer is another one: so the dashboard's pages (dashboard-pager.js) and a
// Deck's (js/deck/page-swipe.js) share the one push. window.WheelPush.
'use strict';

(() => {
  const TURN_PX = 40;     // sideways scrolling that turns a page
  const QUIET_MS = 160;   // no scrolling for this long: the next one is a new push
  const REST_MS = 260;    // after a turn, longer than the slide

  /** The sideways part of a wheel event, 0 when it scrolls up or down. */
  function sideways(ev) {
    if (ev.ctrlKey) return 0;
    if (!ev.deltaX) return ev.shiftKey ? ev.deltaY : 0;
    return Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : 0;
  }

  function create() {
    let at = -Infinity, turnedAt = -Infinity, sum = 0, used = 0, low = 0;

    /** Is this the rest of a push that has turned its page? Scrolling that grows again, or turns back, is a new one. */
    function isTail(dx, now) {
      const size = Math.abs(dx), rested = now - turnedAt > REST_MS;
      const again = used && rested && (Math.sign(dx) !== used || size > low * 2 + 8);
      if (now - at > QUIET_MS || again) sum = used = 0;
      at = now;
      if (!used) return false;
      low = rested ? Math.min(low, size) : size;
      return true;
    }

    function use(step, now) {
      used = step;
      at = turnedAt = now;
    }

    /** 1 or -1 on the event that turns the page, else 0. */
    function turn(dx, now) {
      if (isTail(dx, now)) return 0;
      sum += dx;
      if (Math.abs(sum) < TURN_PX) return 0;
      use(Math.sign(sum), now);
      return used;
    }

    /** The dashboard's own reading of an event (`step`), once a push: null for the tail. */
    function once(ev, step) {
      const dx = sideways(ev);
      if (dx && isTail(dx, ev.timeStamp)) return null;
      if (step) use(step, ev.timeStamp);
      return step;
    }

    return { isTail, turn, once };
  }

  window.WheelPush = { create, sideways, shared: create() };
})();
