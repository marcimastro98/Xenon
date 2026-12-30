// What a window that stops the page does with the keyboard, in one place: the focus goes
// in and comes back, Tab stays inside, Esc closes the window on top and only that one, and
// a part drawn again leaves the keyboard where it was.
// https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
(function () {
  'use strict';

  const TABBABLE = 'a[href], button, input, select, summary, textarea, [tabindex]';
  const held = [];   // the last one is on top: the share windows stack

  function tabbable(root) {
    return [...root.querySelectorAll(TABBABLE)].filter((node) => !node.disabled && node.tabIndex !== -1 && node.offsetParent).filter(stops);
  }

  // Radio buttons of one name are one stop, on the chosen one: the arrows go through the others.
  function stops(node, _index, all) {
    if (node.type !== 'radio' || !node.name || node.checked) return true;
    const group = all.filter((other) => other.type === 'radio' && other.name === node.name);
    return group[0] === node && !group.some((other) => other.checked);
  }

  // A layer raised above this window (a permission prompt) keeps its own keys.
  function raisedAbove(root) {
    const active = document.activeElement;
    return !!active && active !== document.body && !root.contains(active);
  }

  // On to the next key, or back. What a shut row or an open drawer hides still has a box, but
  // focus() does nothing there: it is passed over, or Tab would stop on the key before it for good.
  function keepInside(e, root) {
    const all = tabbable(root);
    e.preventDefault();
    const step = e.shiftKey ? -1 : 1;
    const at = all.indexOf(document.activeElement);
    const from = at < 0 && e.shiftKey ? 0 : at;
    for (let i = 1; i <= all.length; i++) {
      const next = all[(from + i * step + all.length) % all.length];
      next.focus();
      if (document.activeElement === next) return;
    }
  }

  // Taken on the window, in the capture phase: the page answers Esc on the document in
  // that same phase, and it would close Settings or the Store under this window.
  function onKey(e) {
    const top = held[held.length - 1];
    if (raisedAbove(top.root) || (top.leavesKeys && top.leavesKeys())) return;
    if (e.key === 'Escape') {
      if (top.leavesEsc && top.leavesEsc()) return;
      e.preventDefault();
      e.stopPropagation();
      // A list open inside the window goes first; its own Esc sits below this one.
      const list = top.root.querySelector('.cs-wrap.cs-open');
      if (list) list._csClose();
      else top.onEsc();
    } else if (e.key === 'Tab') keepInside(e, top.root);
  }

  function release(entry) {
    const at = held.indexOf(entry);
    if (at < 0) return;
    const wasTop = at === held.length - 1;
    held.splice(at, 1);
    if (!held.length) window.removeEventListener('keydown', onKey, true);
    if (wasTop && entry.back && entry.back.isConnected) entry.back.focus({ preventScroll: true });
    // Opened from a page with nothing focused, there is no way back, and a window that
    // stays in the page hidden would keep the focus: Enter would press a key nobody sees.
    if (entry.root.contains(document.activeElement)) document.activeElement.blur();
  }

  // Returns what lets go. `start` takes the focus: the window itself when it has no
  // key to offer. The ring is for Tab: these can open with nobody at the keyboard.
  // `leavesEsc` says when something inside answers Esc itself: a search with words in it.
  // `leavesKeys` says when something inside takes every key: a combination being recorded,
  // where Tab and Esc are keys like the others.
  function hold(root, { start = root, onEsc, leavesEsc, leavesKeys }) {
    const entry = { root, onEsc, leavesEsc, leavesKeys, back: document.activeElement };
    if (!held.length) window.addEventListener('keydown', onKey, true);
    held.push(entry);
    start.focus({ focusVisible: false });
    return () => release(entry);
  }

  // What a key says: two drawings of the same one say the same.
  const wordsOf = (key) => `${key.tagName} ${key.getAttribute('aria-label') || key.closest('label')?.textContent || key.textContent}`;

  // Where the reader and the keyboard are in a part of a window about to be drawn again; what comes back puts
  // both there once it is. `scroller` picks what scrolls: the part itself or something in it.
  function placeOf(part, scroller = '') {
    const body = () => (scroller ? part.closest(scroller) || part.querySelector(scroller) : null);
    const keys = () => [...part.querySelectorAll('button, input, select, a')];
    const top = body()?.scrollTop || 0;
    const at = keys().indexOf(document.activeElement);
    const words = at >= 0 && wordsOf(document.activeElement);
    return () => {
      const now = keys();
      const near = (key) => Math.abs(now.indexOf(key) - at);
      if (words) now.filter((key) => wordsOf(key) === words).sort((a, b) => near(a) - near(b))[0]?.focus({ preventScroll: true });
      if (body()) body().scrollTop = top;
    };
  }

  window.DialogFocus = Object.freeze({ hold, placeOf });
})();
