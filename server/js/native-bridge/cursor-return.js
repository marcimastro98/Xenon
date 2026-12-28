// Native shell: the desktop mouse goes back to its own screen after a touch.
//
// Windows promotes every touchscreen tap to mouse input and teleports the
// system cursor to the touched point — mid-game that yanks the mouse onto
// the Edge. Once the LAST touch pointer lifts (short debounce so multi-touch
// and quick re-taps settle first), tell the shell the interaction ended; the
// Rust side (cursor_guard.rs) puts the cursor back where it was, on the
// monitor it came from. Real mouse clicks on the dashboard never signal —
// only pointerType 'touch'/'pen' does — and the shell no-ops when the
// feature is toggled off in the tray, so this stays a cancelled navigation
// on the same custom-scheme channel the update/home flows use.
//
// A touch inside a community widget stays in its sandboxed frame: the frame
// reports it with a message (server/widget-sdk/frame-touch.js).
'use strict';

(() => {
  const native = window.XenonNative;
  if (!native?.isNative) return;

  const SETTLE_MS = 120;
  let activeTouches = 0;
  let settleTimer = null;

  function isTouchLike(e) {
    return e.pointerType === 'touch' || e.pointerType === 'pen';
  }

  function hold() {
    clearTimeout(settleTimer);
    settleTimer = null;
  }

  function returnSoon() {
    hold();
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (activeTouches !== 0) return;
      try { window.location.href = (window.__xenonSignal || String)('xenon-cursor:restore'); } catch { /* not native */ }
    }, SETTLE_MS);
  }

  document.addEventListener('pointerdown', (e) => {
    if (!isTouchLike(e)) return;
    activeTouches += 1;
    hold();
  }, { capture: true, passive: true });

  const onTouchEnd = (e) => {
    if (!isTouchLike(e)) return;
    activeTouches = Math.max(0, activeTouches - 1);
    if (activeTouches === 0) returnSoon();
  };
  document.addEventListener('pointerup', onTouchEnd, { capture: true, passive: true });
  document.addEventListener('pointercancel', onTouchEnd, { capture: true, passive: true });

  // Only a widget's frame that is on screen can have been touched.
  function isWidgetOnScreen(source) {
    for (const frame of document.querySelectorAll('iframe[sandbox]')) {
      if (frame.contentWindow !== source) continue;
      return new URL(frame.src, window.location.href).pathname.startsWith('/sdk/') && frame.getClientRects().length > 0;
    }
    return false;
  }

  // The frame whose touch is under way. Not counted with the page's own touches: a widget that
  // reloads under the finger never says it lifted, and a count left at one would stop every later return.
  let touched = null;
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d?.xenonSdk !== 1 || d.type !== 'touch' || !e.source || !isWidgetOnScreen(e.source)) return;
    if (d.down === true) {
      touched = e.source;
      hold();
    } else if (touched === e.source) {
      touched = null;
      returnSoon();
    }
  });
})();
