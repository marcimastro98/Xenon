// Closes any open dropdown on an outside click, Escape, a scroll or a resize: one set of page
// listeners for every dropdown.
'use strict';

// One set of global listeners closes any open dropdown on an outside click,
// Escape, scroll or resize — installed once, so re-initialising selects (e.g.
// the Deck editor re-renders) never leaks a listener per instance.
let _csGlobalArmed = false;
function _csCloseAll() {
  document.querySelectorAll('.cs-wrap.cs-open').forEach(w => {
    if (typeof w._csClose === 'function') w._csClose();
  });
}
function _csArmGlobal() {
  if (_csGlobalArmed) return;
  _csGlobalArmed = true;
  document.addEventListener('click', _csCloseAll, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') _csCloseAll(); });
  window.addEventListener('resize', _csCloseAll, { passive: true });
  // capture: catch scrolls inside any container (modals, panels), not just window.
  // But ignore scrolls that happen *inside* an open panel — a long, scrollable
  // option list must not close itself when the user scrolls through it.
  // Only a scroll that moves something closes: WebKit sends one that moves nothing
  // right after a tap opens a list in a scrolling sheet (the Deck editor on a phone),
  // which closed every list there before it could be used. Where each box stood is
  // taken at every press, and again after each scroll.
  const stood = new WeakMap();
  const place = (box) => `${box.scrollTop},${box.scrollLeft}`;
  document.addEventListener('pointerdown', (e) => {
    for (let n = e.target; n && n.nodeType === 1; n = n.parentElement) stood.set(n, place(n));
    if (document.scrollingElement) stood.set(document.scrollingElement, place(document.scrollingElement));
  }, { passive: true, capture: true });
  window.addEventListener('scroll', (e) => {
    const tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('.cs-panel')) return;
    const box = tgt === document ? document.scrollingElement : tgt;
    if (box && box.nodeType === 1) {
      const now = place(box);
      if (stood.get(box) === now) return;
      stood.set(box, now);
    }
    _csCloseAll();
  }, { passive: true, capture: true });
}
