'use strict';
// Bit's pocket grown out of a Mac's notch (pocket.js; the shell's pocket_window.rs puts `is-pocket-notch` on the
// page). Bit is in its first row while the one in the notch steps aside (layers/bit_desk/island/veil.rs), the
// island's own band on top closes it as Bit did, and it goes back into the island before the window hides.
(() => {
  const LEAVE_MS = 200; // components/BitPocket: bitp-shrink
  const on = () => document.documentElement.classList.contains('is-pocket-notch');

  /** The band over the card, and Bit at the head of `row`: the host to draw Bit in once it is on the page. */
  function parts(row, leave) {
    const band = makeEl('button', 'bitp-band');
    Object.assign(band, { type: 'button', tabIndex: -1 }); // Escape closes it from the keyboard
    band.setAttribute('aria-label', t('bm_close'));
    band.addEventListener('click', leave);
    const bit = makeEl('span', 'bitp-bit');
    bit.setAttribute('aria-hidden', 'true');
    row.prepend(bit);
    return { band, bit };
  }

  /** Shrinks `root` back into the island, then `close`; at once anywhere else or with less motion. */
  function leave(root, close) {
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!on() || still) { close(); return; }
    if (root.classList.contains('is-leaving')) return;
    root.classList.add('is-leaving');
    setTimeout(close, LEAVE_MS);
  }

  window.BitPocketNotch = Object.freeze({ on, parts, leave });
})();
