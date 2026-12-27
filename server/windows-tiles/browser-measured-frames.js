'use strict';
// The pictures of a chat page (the Discord tile): each goes out with the measures of the same moment
// (browser-page-area.js), so that a menu that opens is drawn in its place from its first picture.

const { FRAME_INTERVAL_MS } = require('./browser-render-size.js');

// A picture waits this long at most for its measures.
const MEASURE_MS = 40;
// The next one is asked for only once this little is still on its way to the screen: a phone on a slow
// network gets fewer pictures, never late ones.
const MOST_WAITING = 400000;
const DRAIN_LOOK_MS = 15;
const DRAIN_MOST_MS = 3000;
// Under the person's hand the page moves at the browser's own pace; left alone, a GIF or a video in it
// is held to MAX_STREAM_FPS like any other page.
const IN_HAND_MS = 1500;
// In hand, the next picture is asked for while this many are still being measured: one at a time would halve the pace.
const MOST_AT_ONCE = 2;

function makeMeasuredFrames({ tiles, pageArea }) {
  const pause = (ms) => new Promise((done) => { setTimeout(done, ms).unref?.(); });

  const inHand = (tile) => Date.now() - (tile.touchedAt || 0) < IN_HAND_MS;
  const measure = (tileId) => Promise.race([pageArea(tileId).catch(() => null), pause(MEASURE_MS)]);

  async function deliver(tileId, tile, { params, measured, started }, ack) {
    try {
      const area = await measured;
      if (tiles.get(tileId) !== tile) return;
      tile.onFrame(params.data, { ...params.metadata, area: area || null });
      for (let waited = 0; tile.waiting?.() > MOST_WAITING && waited < DRAIN_MOST_MS; waited += DRAIN_LOOK_MS) await pause(DRAIN_LOOK_MS);
      const left = inHand(tile) ? 0 : FRAME_INTERVAL_MS - (Date.now() - started);
      if (left > 0) await pause(left);
    } catch (e) {
      console.warn('[browser] a picture of the chat was not sent:', e.message);
    } finally {
      tile.undelivered -= 1;
      ack();              // also after a failure: Edge sends nothing more until this one is acknowledged
    }
  }

  /** One after the other, in the order they came. */
  return (tileId, tile, params, acknowledge) => {
    let asked = false;
    const ack = () => { if (!asked) { asked = true; acknowledge(); } };
    const frame = { params, measured: measure(tileId), started: Date.now() };
    tile.undelivered = (tile.undelivered || 0) + 1;
    tile.sending = (tile.sending || Promise.resolve()).then(() => deliver(tileId, tile, frame, ack));
    if (inHand(tile) && tile.undelivered < MOST_AT_ONCE && !(tile.waiting?.() > MOST_WAITING)) ack();
  };
}

module.exports = { makeMeasuredFrames };
