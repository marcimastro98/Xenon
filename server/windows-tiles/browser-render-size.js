'use strict';
// How big and how often the browser tile's picture is drawn: the frame rate cap, the size
// limits and the sharpness for a small tile.

// Screencast frame-rate cap (see the deferred-ack logic in onEvent). 24 fps
// keeps embedded video film-smooth and sits above typical IP-camera rates
// (10–15 fps), so camera and video tiles look unchanged — while a page whose
// compositor changes every frame can no longer pin CPU cores at the display's
// own 60/75/144 Hz (GitHub #99).
const MAX_STREAM_FPS = 24;
const FRAME_INTERVAL_MS = Math.round(1000 / MAX_STREAM_FPS);

function clampDim(v, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(64, Math.min(n, 4096));
}

// ── The page's viewport ──────────────────────────────────────────────────────
// Always at device scale 1. Chromium draws a cross-site iframe at 1/scale of its size
// in the top-left corner when the scale is emulated above 1, and leaves the rest of it
// unpainted: a page that is only a frame of another site, such as a TikFinity chat
// widget, filled a third of its tile and showed white around it. Emulating a higher
// scale did not make the stream sharper either: headless Chromium 160 screencasts
// frames at the viewport's own size whatever the emulated scale.
//
// `pixels` is for a browser started at that scale (`--force-device-scale-factor`): there the
// two agree, nothing is drawn wrong, and the frames really come that much larger.
function viewportMetrics(tile, width = tile.w) {
  return { width, height: tile.h, deviceScaleFactor: tile.pixels || 1, mobile: false };
}

module.exports = { MAX_STREAM_FPS, FRAME_INTERVAL_MS, clampDim, viewportMetrics };
