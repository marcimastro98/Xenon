'use strict';
// The person's own Bit on the desktop in "widgets only" (js/widget-sdk/shell-driver.js). On the dashboard,
// companion.js loads desk.js and its pieces, and the dashboard's live stream feeds them (grid/data-stream.js).
// With no dashboard nothing drew it: the hidden page that stands in for it is the app's main window, the one
// the shell takes Bit's frames from (xenon-app:bit-desk) and tells its taps and drops to, so it runs the same
// files here: the shared engine, BitApp (its look and rhythm), moments.js (every move the dashboard's Bits
// play), its signs, and desk.js. Loaded only where the shell can draw it (caps.bitDesk); the stream is handed
// over once they are in. Nothing here is drawn on the page.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DriverBitDesk = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // In the order index.html loads them (the engine first, then BitApp, then what reads it).
  const SCRIPTS = Object.freeze([
    'shared/src/bit-clips.js', 'shared/src/bit-color.js', 'shared/src/bit-genes.js', 'shared/src/bit-genome.js',
    'shared/src/bit-look.js', 'shared/src/bit-art-head.js', 'shared/src/bit-art-body.js', 'shared/src/bit-art-hand.js',
    'shared/src/bit-wardrobe.js', 'shared/src/bit-props.js', 'shared/src/bit-stage-art.js', 'shared/src/bit.js', 'shared/src/bit-clips-life.js', 'shared/src/bit-acts-kit.js', 'shared/src/bit-acts-art-head.js', 'shared/src/bit-acts-art-body.js', 'shared/src/bit-acts-art-hand.js', 'shared/src/bit-acts-head.js', 'shared/src/bit-acts-body.js', 'shared/src/bit-acts-hand.js',
    'shared/src/bit-clips-move.js', 'shared/src/bit-director.js', 'shared/src/bit-player.js', 'shared/src/bit-icon.js',
    'shared/src/bit-phrases.js',
    'js/ai/bit-app.js', 'shared/src/bit-signs.js', 'js/bit-companion/signals.js', 'js/bit-companion/signs.js', 'js/bit-companion/timer-now.js', 'js/bit-companion/mic-now.js', 'js/bit-companion/day.js',
    'js/bit-companion/moments.js', 'js/bit-companion/tap-key.js', 'shared/src/bit-cells.js', 'shared/src/bit-cells-warp.js',
    'js/bit-companion/desk-frames.js', 'js/bit-companion/desk-screens.js', 'js/bit-companion/desk-spot.js',
    'js/bit-companion/desk-try.js', 'js/bit-companion/desk-stroll.js', 'js/bit-companion/desk.js',
  ]);

  /** Whether this window can draw the desktop Bit: the app, with a shell that has it. */
  function wanted(w) {
    return !!w && w.__XENON_NATIVE__ === true && w.__XENON_NATIVE_CAPS__?.bitDesk === true;
  }

  /**
   * Loads its files once, in order, and hands them the live stream when they are in.
   * @param {{ window: object, document: Document }} env
   * @returns {{ listen: (es: EventTarget) => void }}
   */
  function create(env) {
    const w = env.window;
    let ready = false;
    let stream = null;
    const hand = () => {
      if (!ready || !stream) return;
      w.BitApp?.listen(stream);
      w.BitMoments?.listen(stream);
      stream = null;
    };
    if (wanted(w)) {
      let tag = null;
      for (const src of SCRIPTS) {
        tag = env.document.createElement('script');
        tag.src = src;
        tag.async = false; // in this order
        env.document.head.append(tag);
      }
      const done = () => { ready = true; hand(); };
      // The day's thing (day.js) has no line of text out here (day-line.js): Bit waves under its sign.
      w.addEventListener('xenon-bit-day', () => {
        const today = w.BitDay.now();
        if (today && !today.open) w.BitMoments?.react('dayNote');
      });
      tag.onload = done;
      tag.onerror = done; // what did load still runs; the rest degrades to no desktop Bit
    }
    return Object.freeze({
      listen(es) {
        if (!wanted(w)) return;
        stream = es;
        hand();
      },
    });
  }

  return Object.freeze({ SCRIPTS, wanted, create });
});
