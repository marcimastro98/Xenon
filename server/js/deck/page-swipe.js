// A finger or a mouse drag turns the Deck's pages: the keys follow it, the next page comes in beside
// them, and past the first or the last page the swipe turns the dashboard's page. Two fingers
// sideways on a trackpad turn one page a push (js/grid/wheel-push.js). window.DeckPageSwipe.
'use strict';

(() => {
  const START_PX = 12;      // sideways travel that makes a press a swipe
  const TURN_PART = 0.22;   // of the Deck's width: less goes back
  const FLICK = 0.45;       // px per ms: a short quick swipe turns too
  const FLICK_PX = 30;
  const END_PULL = 0.25;    // how much the keys give way where no page is left
  const SLIDE_MS = 220;
  const TOUCH_QUIET_MS = 300;   // WebKitGTK reports a finger as scrolling too (js/grid/pager-gestures.js)
  // These work while they are held down, so a finger that slides on them is still pressing.
  const HELD_MODES = new Set(['momentary', 'repeat']);

  /** Where a lifted finger sends the Deck: 1 next page, -1 previous, 0 back. */
  function turnOf(dx, width, ms) {
    const far = Math.abs(dx) >= width * TURN_PART;
    const quick = Math.abs(dx) >= FLICK_PX && Math.abs(dx) / Math.max(1, ms) >= FLICK;
    return far || quick ? -Math.sign(dx) : 0;
  }

  let touchedAt = -Infinity;
  if (window.addEventListener) {
    window.addEventListener('touchstart', () => { touchedAt = Infinity; }, { capture: true, passive: true });
    for (const type of ['touchend', 'touchcancel']) window.addEventListener(type, (e) => { if (!e.touches.length) touchedAt = e.timeStamp; }, { capture: true, passive: true });
  }

  // The dashboard's own next page, unless its owner turned swiping between pages off.
  function turnDashboard(step) {
    const on = typeof hubSettings !== 'object' || hubSettings?.swipeNavigation !== false;
    if (on) window.DashboardPager?.goByDelta(step);
  }

  /** deck: { index, count, keysOf(index), draw(key) → its cap, go(index) } */
  function bind(well, deck) {
    const grid = well.querySelector(':scope > .deck-grid');
    let press = null;   // the finger down: { id, x, y, at, node }
    let swipe = null;   // once it moves sideways: { side, beside }
    let finish = null;  // ends the slide a lifted finger left, now
    well.classList.add('has-pages');

    // Screen px per px of the keys, under the page's scale and the widget's own (text-size.js).
    const perPx = () => well.getBoundingClientRect().width / well.offsetWidth || 1;

    const place = (dx) => {
      grid.style.transform = `translateX(${dx}px)`;
      if (swipe.beside) swipe.beside.style.transform = `translateX(${dx + swipe.side * well.clientWidth}px)`;
    };

    function start(e) {
      press.node?.dispatchEvent(new PointerEvent('pointercancel', { pointerId: press.id }));   // the key lets go, unpressed
      well.setPointerCapture(press.id);                                                        // and hears nothing more
      well.classList.add('is-swiping');
      swipe = { side: 0, beside: null };
      move(e);
    }

    // The whole slide at once, for a push on the trackpad.
    function slide(step) {
      well.classList.add('is-swiping');
      swipe = { side: 0, beside: null };
      showBeside(step);
      place(0);
      void well.offsetWidth;   // the slide starts from here
      settle(step);
    }

    // The page on the side the keys leave free: 1 when they go left.
    function showBeside(side) {
      if (swipe.side === side) return;
      swipe.beside?.remove();
      const index = deck.index + side;
      const beside = index >= 0 && index < deck.count ? document.createElement('div') : null;
      if (beside) {
        beside.className = 'deck-grid is-beside';
        beside.append(...deck.keysOf(index).map(deck.draw));
        beside.inert = true;
        for (const [at, from] of [['left', 'offsetLeft'], ['top', 'offsetTop'], ['width', 'offsetWidth'], ['height', 'offsetHeight']]) beside.style[at] = grid[from] + 'px';
        well.appendChild(beside);
      }
      Object.assign(swipe, { side, beside });
    }

    function move(e) {
      const dx = (e.clientX - press.x) / perPx();
      if (dx) showBeside(dx < 0 ? 1 : -1);
      place(swipe.beside ? dx : dx * END_PULL);
    }

    function settle(step) {
      const to = step && swipe.beside ? deck.index + step : null;
      const done = () => {
        if (finish !== done) return;
        finish = null;
        if (to !== null) { deck.go(to); return; }
        swipe.beside?.remove();
        swipe = null;
        grid.style.transform = '';
        well.classList.remove('is-swiping', 'is-settling');
        if (step) turnDashboard(step);
      };
      finish = done;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
      well.classList.add('is-settling');
      place(to === null ? 0 : -step * well.clientWidth);
      setTimeout(done, SLIDE_MS);
    }

    well.addEventListener('pointerdown', (e) => {
      if (press || !e.isPrimary || e.button > 0 || document.body.classList.contains('layout-editing')) return;
      if (finish) {
        // A quick second swipe: the page lands at once, and its own keys take this finger.
        finish();
        if (!well.isConnected) {
          const { pointerId, pointerType, clientX, clientY, button, buttons } = e;
          document.elementFromPoint(clientX, clientY)?.dispatchEvent(new PointerEvent('pointerdown', { pointerId, pointerType, clientX, clientY, button, buttons, isPrimary: true, bubbles: true, cancelable: true }));
          return;
        }
      }
      const node = e.target.closest('.deck-key');
      const key = node && deck.keysOf(deck.index)[[...grid.children].indexOf(node)];
      if (key && (key.kind === 'slider' || HELD_MODES.has(key.mode))) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, node };
    });
    well.addEventListener('pointermove', (e) => {
      if (e.pointerId !== press?.id) return;
      if (swipe) { move(e); return; }
      const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (dy > START_PX && dy >= dx) press = null;
      else if (dx > START_PX && dx > dy) start(e);
    });
    const lift = (e) => {
      if (e.pointerId !== press?.id) return;
      const { x, at } = press;
      press = null;
      if (!swipe) return;
      const dx = (e.clientX - x) / perPx();
      // A mouse let go over the key it started on would still click it (WebKit).
      const noClick = (click) => { click.stopPropagation(); click.preventDefault(); };
      well.addEventListener('click', noClick, { capture: true });
      setTimeout(() => well.removeEventListener('click', noClick, { capture: true }));
      settle(e.type === 'pointerup' ? turnOf(dx, well.clientWidth, e.timeStamp - at) : 0);
    };
    well.addEventListener('pointerup', lift);
    well.addEventListener('pointercancel', lift);

    well.addEventListener('wheel', (e) => {
      const dx = window.WheelPush.sideways(e);
      if (!dx || e.timeStamp - touchedAt < TOUCH_QUIET_MS || document.body.classList.contains('layout-editing')) return;
      e.preventDefault();
      e.stopPropagation();
      const step = window.WheelPush.shared.turn(dx, e.timeStamp);
      if (!step || press || finish) return;
      if (deck.index + step >= 0 && deck.index + step < deck.count) slide(step);
      else turnDashboard(step);
    }, { passive: false });
  }

  window.DeckPageSwipe = { bind, turnOf };
})();
