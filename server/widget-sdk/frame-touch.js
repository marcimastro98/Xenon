'use strict';
// A touch inside a widget's frame never reaches the dashboard's own listeners, so the mouse stayed
// on the touchscreen after one. The frame says that a touch began and that the last finger lifted,
// nothing else: not where, nor on what. The dashboard's side is js/native-bridge/cursor-return.js.

// Runs in the widget's page, ahead of its own code (frame-scripts.js puts it there as text), so a
// widget that stops the event for itself does not stop this.
function reportTouches(window) {
  const host = window.parent;
  if (!host || host === window || typeof window.addEventListener !== 'function') return;
  const fingers = new Set();
  const say = (down) => host.postMessage({ xenonSdk: 1, type: 'touch', down }, '*');
  const isFinger = (e) => e.isTrusted && (e.pointerType === 'touch' || e.pointerType === 'pen');
  const listening = { capture: true, passive: true };
  window.addEventListener('pointerdown', (e) => {
    if (!isFinger(e)) return;
    fingers.add(e.pointerId);
    say(true);
  }, listening);
  const lift = (e) => {
    if (isFinger(e) && fingers.delete(e.pointerId) && !fingers.size) say(false);
  };
  window.addEventListener('pointerup', lift, listening);
  window.addEventListener('pointercancel', lift, listening);
}

module.exports = { reportTouches, FRAME_TOUCH_SOURCE: `(${reportTouches})(window);` };
