'use strict';
// The person's own Bit for a code background: its clips drawn by the app in its look, as letters on
// a palette (shared/src/bit-cells.js, the format Bit on the desktop takes), posted into the
// background's sandboxed frame. The frame gets numbers and colours only: no genes, no name, no
// network, so the sandbox stays as closed as it was. A background reads it as `bit` (custom-bg.js):
// { ready, own, w, h, clips: { id: { pal, frames: [{ ms, rows }] } }, fine: { w, h, clips } }. What Bit wears
// is drawn in half cells: `fine` (Xenon 5.5.1) has them, twice the grid; w, h and clips are the whole cells of 5.5.0. Until the person's Bit hatches, or with
// Bit switched off, it is the classic Bit and `own` is false.
(() => {
  // The clips a background can play, each short enough for one message.
  const CLIPS = ['idle', 'walk', 'wave', 'sleep', 'dance', 'celebrate', 'sit', 'hop', 'spin', 'cheer'];
  const MAX_FRAMES = 24;
  // One grid for every clip (desk-frames.js BOX): room for what Bit holds up and out, feet on the last row.
  const BOX = { x0: -4, x1: 15, y0: -8, y1: 12, max: 24 };

  /**
   * Every clip of `CLIPS` in `look`, each with its own palette of up to 16 colours on one common grid,
   * `per` squares to a cell of Bit's on a side. Null when not even `idle` fits.
   * @param {BgBitEngine} X
   * @param {object|undefined} look
   * @param {number} per 1, or bitCells.FINE
   */
  function sheetOf(X, look, per) {
    const box = { x0: BOX.x0 * per, x1: (BOX.x1 + 1) * per - 1, y0: BOX.y0 * per, y1: (BOX.y1 + 1) * per - 1, max: BOX.max * per };
    const clips = {};
    for (const id of CLIPS) {
      const c = X.bit.clip(id);
      if (!c || c.frames.length > MAX_FRAMES) continue;
      const g = X.bitCells.grid(c.frames.map((_, i) => X.bitCells.cells(X.bit.renderFrame(c, i, { look }).layers, per)), box);
      if (!g) continue;
      clips[id] = {
        pal: g.palette.map((h) => '#' + h),
        frames: c.frames.map((f, i) => ({ ms: Math.max(16, Math.round(Number(f.ms) || 0)), rows: g.frames[i] })),
      };
    }
    return clips.idle ? { w: box.x1 - box.x0 + 1, h: box.y1 - box.y0 + 1, clips } : null;
  }

  /**
   * The Bit a background reads, in `look` (undefined: the classic Bit). Null when the engine is missing.
   * @param {BgBitEngine} X the engine (window.Xenon)
   * @param {object|undefined} look bitLook.lookOf's result
   * @param {boolean} own whether it is the person's own Bit
   */
  function pictureOf(X, look, own) {
    if (!X?.bit?.clip || !X.bitCells?.grid) return null;
    const [whole, fine] = [sheetOf(X, look, 1), sheetOf(X, look, X.bitCells.FINE)];
    return whole && fine ? { ready: true, own: !!own, ...whole, fine } : null;
  }

  // Whether a background's code reads its Bit at all, so no other background pays for drawing it.
  const wants = (code) => /\bbit\.(ready|own|w|h|clips|fine)\b/.test(String(code || ''));

  if (typeof module !== 'undefined' && module.exports) module.exports = { pictureOf, wants, CLIPS };
  if (typeof window === 'undefined') return;
  const page = /** @type {{ Xenon?: BgBitEngine, BitApp?: { state?: () => BgBitState | null } }} */ (/** @type {unknown} */ (window));

  // The person's own look with no outline: the outline is for Bit on the app's own glass, and on a
  // painted scene it reads as a dark smear down one side. The classic Bit when theirs has not hatched
  // or they chose the classic Bit for the app's places (bit.everywhere false), as BitApp does.
  /** @param {BgBitEngine | undefined} X */
  function ownLook(X) {
    const s = page.BitApp?.state?.();
    if (!s?.hatched || s.everywhere === false || typeof s.seed !== 'string' || !X?.bitLook || !X.bitGenome || !X.bitWardrobe) return null;
    try {
      X.bitWardrobe.addItems(Array.isArray(s.items) ? s.items : []);
      return X.bitLook.lookOf(X.bitGenome.decode(s.seed), { worn: X.bitWardrobe.outfit(Array.isArray(s.worn) ? s.worn : []) });
    } catch { return null; }
  }

  const frames = new Set(); // live frames whose background reads its Bit
  let cached = null;
  let cachedKey = '';

  function picture() {
    const X = page.Xenon;
    const s = page.BitApp?.state?.();
    const key = s?.hatched && s.everywhere !== false ? JSON.stringify([s.seed, s.worn, (s.items || []).map((i) => i?.id)]) : 'classic';
    if (!cached || key !== cachedKey) {
      const look = ownLook(X);
      cached = (look && pictureOf(X, look, true)) || pictureOf(X, undefined, false);
      cachedKey = cached ? key : ''; // the engine not there yet: try again next time
    }
    return cached;
  }

  function post(frame) {
    const p = picture();
    if (!p) return;
    try { frame.contentWindow.postMessage({ __xbg: 'bit', bit: p }, '*'); } catch { /* frame gone */ }
  }

  /** A frame just loaded: it gets the Bit now and again whenever the Bit changes. */
  function attach(frame, code) {
    if (!frame || !wants(code)) return;
    frames.add(frame);
    post(frame);
  }

  addEventListener('xenon-bit', () => {
    for (const f of frames) {
      if (!f.isConnected) frames.delete(f);
      else post(f);
    }
  });

  window.BgBit = { attach, wants };
})();
