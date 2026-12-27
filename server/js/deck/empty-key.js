// An empty key outside edit mode: pressing it gives it something to do, with no pencil first.
// A mouse shows the plus and opens at once. A finger shows it first and opens on the second tap,
// so a stray touch on a half-empty Deck never covers it with a window. window.DeckEmptyKey.
'use strict';

(() => {
  const ARMED_MS = 4000;
  let armed = null;   // { node, timer }

  function disarm() {
    if (!armed) return;
    clearTimeout(armed.timer);
    armed.node.classList.remove('is-armed');
    armed = null;
  }

  /** `alone`: the page has no key yet, so there is nothing to press by mistake. */
  function bind(node, alone, open) {
    node.classList.add('can-add');
    if (alone) node.classList.add('is-first');
    node.title = typeof window.t === 'function' ? window.t('deck_slot_add') : '';
    node.addEventListener('click', (e) => {
      const ready = armed?.node === node;
      disarm();
      if (ready || alone || e.pointerType === 'mouse') { open(); return; }
      node.classList.add('is-armed');
      armed = { node, timer: setTimeout(disarm, ARMED_MS) };
    });
  }

  window.DeckEmptyKey = { bind };
})();
