'use strict';
// A finger inside a widget's frame never reaches the dashboard's own listeners, so swiping up to the
// desktop did nothing when it began over a widget. The frame reports the swipe and how far from its
// own bottom edge it began, nothing else; the dashboard decides (js/native-bridge/home-handle.js).

// Runs in the widget's page, ahead of its own code (frame-scripts.js puts it there as text).
function reportUpSwipes(window) {
  const host = window.parent;
  if (!host || host === window || typeof window.addEventListener !== 'function') return;
  // The same swipe the dashboard asks for on its own tiles (initNativeHomeGesture).
  const TRAVEL = 56;
  const DRIFT = 90;
  const MAX_MS = 600;
  let start = null;

  // A list with more to scroll, or a control that takes vertical drags for itself, keeps the finger.
  const keepsTheFinger = (target) => {
    for (let el = target; el && el.nodeType === 1; el = el.parentElement) {
      const style = window.getComputedStyle(el);
      if (!/auto|manipulation|pan-y|pan-down/.test(style.touchAction || 'auto')) return true;
      const more = el.scrollHeight - el.clientHeight - el.scrollTop > 1;
      const isPage = el === window.document.scrollingElement;
      if (more && (isPage ? !/hidden|clip/.test(style.overflowY) : /auto|scroll/.test(style.overflowY))) return true;
    }
    return false;
  };

  const listening = { capture: true, passive: true };
  window.addEventListener('touchstart', (e) => {
    start = null;
    if (!e.isTrusted || e.touches.length !== 1 || keepsTheFinger(e.target)) return;
    const { clientX, clientY } = e.touches[0];
    start = { x: clientX, y: clientY, at: e.timeStamp };
  }, listening);
  window.addEventListener('touchmove', (e) => {
    if (!start) return;
    const finger = e.touches[0];
    if (e.touches.length !== 1 || e.timeStamp - start.at > MAX_MS) { start = null; return; }
    if (start.y - finger.clientY < TRAVEL || Math.abs(finger.clientX - start.x) >= DRIFT) return;
    const from = window.innerHeight - start.y;
    start = null;
    // After the widget's own listeners: one that used the move for itself has cancelled it by then.
    window.setTimeout(() => { if (!e.defaultPrevented) host.postMessage({ xenonSdk: 1, type: 'swipe_up', from }, '*'); }, 0);
  }, listening);
  const stop = () => { start = null; };
  window.addEventListener('touchend', stop, listening);
  window.addEventListener('touchcancel', stop, listening);
}

module.exports = { reportUpSwipes, FRAME_SWIPE_SOURCE: `(${reportUpSwipes})(window);` };
