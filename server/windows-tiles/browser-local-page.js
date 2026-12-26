'use strict';
// A tile on the page of a program of this PC (http://localhost:4790) often opens before the program
// does: at sign-in Xenon starts first, and the tile then stayed on the browser's "can't reach this
// page" until somebody reloaded it. While the tile is shown and still on that error, the port is
// tried every few seconds, and the page is opened as soon as it answers. The port is tried with a
// plain connection and not by loading the page again, which would redraw the error every time.

const net = require('net');

const THIS_PC = new Set(['localhost', '127.0.0.1', '[::1]']);
const RETRY_MS = 3000;
const CONNECT_MS = 1500;
const ERROR_PAGE = 'chrome-error:';

/** @param {string} url @returns {{ host: string, port: number } | null} the program behind it, or null when it is not on this PC */
function localTarget(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!THIS_PC.has(u.hostname)) return null;
  return { host: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80) };
}

/** @param {{ host: string, port: number }} target @returns {Promise<boolean>} whether something listens there */
function answers(target) {
  return new Promise((resolve) => {
    const socket = net.connect(target);
    const done = (up) => { socket.destroy(); resolve(up); };
    socket.setTimeout(CONNECT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function makeLocalPage({ tiles, send, retryMs = RETRY_MS }) {
  function stopWaiting(tile) {
    clearTimeout(tile.localTimer);
    tile.localTimer = null;
  }

  // One wait per tile: `wait` is this one's mark, and a later goTo or a closed tile ends it.
  function waitFor(tileId, tile, sessionId, url, target) {
    const wait = setTimeout(async () => {
      const current = () => tiles.get(tileId) === tile && tile.localTimer === wait;
      if (!current()) return;
      const up = tile.streaming && await answers(target);
      if (!current()) return;
      if (!up) { waitFor(tileId, tile, sessionId, url, target); return; }
      try {
        const at = await send('Runtime.evaluate', { expression: 'location.protocol', returnByValue: true }, sessionId);
        // Somebody went elsewhere, or reloaded it by hand: there is nothing left to bring back.
        if (current() && at?.result?.value === ERROR_PAGE) await goTo(tileId, tile, sessionId, url);
      } catch { /* the page or the browser is gone: the tile opens again by itself, and waits again */ }
    }, retryMs);
    wait.unref?.();
    tile.localTimer = wait;
  }

  /** Opens `url` in a tile's page, and waits for the program when it is one of this PC that is not running yet. */
  async function goTo(tileId, tile, sessionId, url) {
    stopWaiting(tile);
    const opened = await send('Page.navigate', { url }, sessionId);
    const target = opened?.errorText === 'net::ERR_CONNECTION_REFUSED' ? localTarget(url) : null;
    if (target && tiles.get(tileId) === tile) waitFor(tileId, tile, sessionId, url, target);
  }

  return { goTo, stopWaiting };
}

module.exports = { makeLocalPage, localTarget };
