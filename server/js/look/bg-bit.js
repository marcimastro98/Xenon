'use strict';
// The person's own Bit for a code background: its clips drawn by the app in its look, as letters on
// a palette (shared/src/bit-cells.js, the format Bit on the desktop takes), posted into the
// background's sandboxed frame. The frame gets numbers and colours only: no genes, no name, no
// network, so the sandbox stays as closed as it was. A background reads it as `bit` (custom-bg.js):
// { ready, own, w, h, clips: { id: { pal, frames: [{ ms, rows }] } } }. Until the person's Bit hatches, or with
// Bit switched off, it is the classic Bit and `own` is false.
(() => {
  // The clips a background can play, each short enough for one message.
  const CLIPS = ['idle', 'walk', 'wave', 'sleep', 'dance', 'celebrate', 'sit', 'hop', 'spin', 'cheer'];
  const MAX_FRAMES = 24;
  // One grid for every clip (desk-frames.js BOX): room for what Bit holds up and out, feet on the last row.
  const BOX = { x0: -4, x1: 15, y0: -8, y1: 12, max: 24 };

  /**
   * Every clip of `CLIPS` in `look` (undefined: the classic Bit), each with its own palette of up to
   * 16 colours on one common grid. A clip that does not fit (celebrate's confetti on a very colourful
   * Bit) is left out; null when the engine is missing or not even `idle` fits.
   * @param {BgBitEngine} X the engine (window.Xenon)
   * @param {object|undefined} look bitLook.lookOf's result
   * @param {boolean} own whether it is the person's own Bit
   */
  function pictureOf(X, look, own) {
    if (!X?.bit?.clip || !X.bitCells?.grid) return null;
    const clips = {};
    for (const id of CLIPS) {
      const c = X.bit.clip(id);
      if (!c || c.frames.length > MAX_FRAMES) continue;
      const g = X.bitCells.grid(c.frames.map((_, i) => X.bitCells.cells(X.bit.renderFrame(c, i, { look }).layers)), BOX);
      if (!g) continue;
      clips[id] = {
        pal: g.palette.map((h) => '#' + h),
        frames: c.frames.map((f, i) => ({ ms: Math.max(16, Math.round(Number(f.ms) || 0)), rows: g.frames[i] })),
      };
    }
    if (!clips.idle) return null;
    return { ready: true, own: !!own, w: BOX.x1 - BOX.x0 + 1, h: BOX.y1 - BOX.y0 + 1, clips };
  }

  // Whether a background's code reads its Bit at all, so no other background pays for drawing it.
  const wants = (code) => /\bbit\.(ready|own|w|h|clips)\b/.test(String(code || ''));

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
