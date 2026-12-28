'use strict';
// Taking a notification off the Notifications widget: swipe its row to either side, or press its X with a
// mouse. The server forgets it for every open screen (server/notification-open/routes-remove.js); the PC's
// own notification center keeps its copy.
(() => {
  const START_PX = 10;       // sideways travel that makes a press a swipe
  const GO_PART = 0.35;      // of the row's width: less puts it back
  const LEAVE_MS = 170;      // as the transition of .wn-item.is-settling
  const X_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  let held = null;           // the row under way: a repaint would take it from under the finger

  const busy = () => !!held && held.isConnected;
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** @param {number[]} ids @param {boolean} [all] @returns {Promise<boolean>} */
  async function send(ids, all = false) {
    const res = await apiJson('/notifications/windows/remove', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, all }),
    });
    return res?.ok === true;
  }

  // on: { remove(), settled() }: the row went, or it is back in its place.
  function swipe(row, on) {
    let press = null;        // { id, x, y, perPx, dx }

    const place = (dx) => {
      row.style.transform = `translateX(${dx}px)`;
      row.style.opacity = String(Math.max(0.25, 1 - Math.abs(dx) / row.offsetWidth));
    };

    function start(e) {
      held = row;
      row.setPointerCapture(press.id);
      row.classList.add('is-swiping');
      move(e);
    }

    // The interface scale: a pointer reads in screen px, the row moves in its own.
    function move(e) {
      press.dx = (e.clientX - press.x) / press.perPx;
      place(press.dx);
    }

    function settle(dx, go) {
      const done = () => {
        if (held === row) held = null;
        if (go) on.remove(); else on.settled();
      };
      row.classList.replace('is-swiping', 'is-settling');
      if (go) place(Math.sign(dx) * row.offsetWidth * 1.1);
      else { row.style.transform = ''; row.style.opacity = ''; }
      if (calm()) done(); else setTimeout(done, LEAVE_MS);
    }

    row.addEventListener('pointerdown', (e) => {
      if (press || busy() || !e.isPrimary || e.button > 0 || document.body.classList.contains('layout-editing')) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, perPx: row.getBoundingClientRect().width / row.offsetWidth || 1, dx: 0 };
    });
    row.addEventListener('pointermove', (e) => {
      if (e.pointerId !== press?.id) return;
      if (held === row) { move(e); return; }
      const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (dy > START_PX && dy >= dx) press = null;   // the list scrolls
      else if (dx > START_PX && dx > dy) start(e);
    });
    const lift = (e) => {
      if (e.pointerId !== press?.id) return;
      const { dx } = press;
      press = null;
      if (held !== row) return;
      // Let go over the row, a mouse would also click it, and a click opens the app.
      const noClick = (click) => { click.stopPropagation(); click.preventDefault(); };
      row.addEventListener('click', noClick, { capture: true });
      setTimeout(() => row.removeEventListener('click', noClick, { capture: true }));
      settle(dx, e.type === 'pointerup' && Math.abs(dx) >= row.offsetWidth * GO_PART);
    };
    row.addEventListener('pointerup', lift);
    row.addEventListener('pointercancel', lift);
  }

  // One of the small buttons at the end of a row.
  function key(cls, label, svg, onPress) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wn-item-key ' + cls;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = svg;       // static, trusted SVG
    b.addEventListener('click', (e) => { e.stopPropagation(); onPress(); });
    return b;
  }

  const removeKey = (label, onPress) => key('wn-item-remove', label, X_SVG, onPress);

  window.NotificationRemove = { busy, send, swipe, key, removeKey };
})();
