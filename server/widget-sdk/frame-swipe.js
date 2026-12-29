'use strict';
// A finger inside a widget's frame never reaches the dashboard's own listeners, so swiping up to the
// desktop did nothing when it began over a widget. The frame reports the swipe and how far from its
// own bottom edge it began, nothing else; the dashboard decides (js/native-bridge/home-handle.js).
// It speaks on a port handed over before the widget's first line, so a widget cannot make a swipe up.

// Runs in the widget's page, ahead of its own code (frame-scripts.js puts it there as text).
function reportUpSwipes(window) {
  const host = window.parent;
  if (!host || host === window || typeof window.addEventListener !== 'function') return;
  // The same swipe the dashboard asks for on its own tiles (initNativeHomeGesture).
  const TRAVEL = 56;
  const DRIFT = 90;
  const MAX_MS = 600;
  let start = null;
  // Bound now: a widget that replaces these later would otherwise be handed the port, or the report.
  const channel = new window.MessageChannel();
  const tell = channel.port1.postMessage.bind(channel.port1);
  const later = window.setTimeout.bind(window);
  const key = window.crypto.getRandomValues(new Uint32Array(4)).join('-');
  host.postMessage({ xenonSdk: 1, type: 'swipe_port', key }, '*', [channel.port2]);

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
    if (!start || !e.isTrusted) return;
    const finger = e.touches[0];
    if (e.touches.length !== 1 || e.timeStamp - start.at > MAX_MS) { start = null; return; }
    if (start.y - finger.clientY < TRAVEL || Math.abs(finger.clientX - start.x) >= DRIFT) return;
    const from = window.innerHeight - start.y;
    start = null;
    // After the widget's own listeners: one that used the move for itself has cancelled it by then.
    later(() => { if (!e.defaultPrevented) tell(from); }, 0);
  }, listening);
  const stop = () => { start = null; };
  window.addEventListener('touchend', stop, listening);
  window.addEventListener('touchcancel', stop, listening);
  // The next page in this frame hands over a port of its own: only now may the dashboard take it.
  window.addEventListener('pagehide', (e) => { if (e.isTrusted) host.postMessage({ xenonSdk: 1, type: 'swipe_bye', key }, '*'); }, listening);
}

module.exports = { reportUpSwipes, FRAME_SWIPE_SOURCE: `(${reportUpSwipes})(window);` };
