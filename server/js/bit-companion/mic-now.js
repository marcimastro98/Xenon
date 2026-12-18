'use strict';
// The microphone muted or live, for the person's own Bit: the pocket's mic key says which and offers the
// other (pocket.js), and Bit on the desktop, or in a Mac's notch, gives its place to a microphone for a
// moment when it changes, crossed out when muted (desk.js, drawn by desk-frames.js). With no dashboard
// open nothing else showed that the Mute microphone key worked, and a Mac shows no sign of a muted input.
// Fed by the stream's 'status' (moments.js hands it on), and read when the pocket opens (its own window
// has no stream).
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root?.document) root.BitMic = api.live(root);
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const SHOW_MS = 4000; // the microphone in Bit's place, this long after a change

  function live(w) {
    let muted = null; // unknown until the server says
    let until = 0;
    let timer = 0;
    // 'xenon-bit-mic': it changed (the pocket's key); '-show': it takes Bit's place or gives it back (desk.js).
    const tell = (what = '') => w.dispatchEvent(new w.CustomEvent('xenon-bit-mic' + what));

    function heard(d) {
      if (typeof d?.muted !== 'boolean' || d.muted === muted) return;
      const first = muted === null;
      muted = d.muted;
      tell();
      if (first && !muted) return; // live from the start: nothing to say
      until = Date.now() + SHOW_MS;
      tell('-show');
      w.clearTimeout(timer);
      timer = w.setTimeout(() => { until = 0; tell('-show'); }, SHOW_MS);
    }

    async function load() {
      try {
        // SERVER is js/state.js's page-wide const where there is one.
        heard(await w.fetch((typeof SERVER === 'string' ? SERVER : '') + '/status').then((r) => r.json()));
      } catch { /* the key keeps saying "Mute": the next status says the truth */ }
    }

    return Object.freeze({
      heard,
      load,
      muted: () => muted === true,
      /** { muted } while the microphone is in Bit's place, else null. */
      showing: () => (Date.now() < until ? { muted, until } : null),
    });
  }

  return { live, SHOW_MS };
});
