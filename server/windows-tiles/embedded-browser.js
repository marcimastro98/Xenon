'use strict';
// Embedded-browser host for the dashboard "Browser" widget.
//
// We drive ONE headless Microsoft Edge instance through the Chrome DevTools
// Protocol (CDP). Each dashboard browser tile gets its own CDP *target* (a real
// page) attached over a single browser-level WebSocket using flatten sessions.
// The page is rendered off-screen and streamed to the tile via
// `Page.startScreencast`, which is change-driven: a static page emits almost no
// frames, so an open-but-idle tile costs ~nothing. Pointer/keyboard input flows
// back and is injected with `Input.dispatch*`.
//
// Why a server proxy (not the client talking to CDP directly): keeping CDP on
// the server keeps the raw DevTools endpoint off the browser's trust surface,
// lets us validate every navigation/input, avoids needing `--remote-allow-origins`
// (a Node `ws` client sends no Origin, so Edge accepts it), and fits the project's
// loopback-only, allowlisted security posture. The debug port is bound to
// 127.0.0.1 only.
//
// WebSocket: the `ws` library (a direct dependency) — Node's built-in client is
// avoided for the same compression-handling reason documented in actions/streamerbot.js.
const path = require('path');

const DEFAULT_WS = (() => {
  try { return require('ws'); } catch (e) { return globalThis.WebSocket; }
})();

// ── Pure helpers (exported for tests) ────────────────────────────────────────

const { findEdge } = require('./browser-find.js');

const { normalizeUrl } = require('./browser-address.js');

const { inputToCdp } = require('./browser-input.js');

// ── CDP host ─────────────────────────────────────────────────────────────────

const { clampDim } = require('./browser-render-size.js');

const { makeTileState } = require('./browser-tile-state.js');

const { makePageSetup } = require('./browser-page-setup.js');

const { makeStream } = require('./browser-stream.js');

const { makeTargets } = require('./browser-targets.js');

const { makeTileActions } = require('./browser-tile-actions.js');

const { makeLocalPage } = require('./browser-local-page.js');

const { makePageArea } = require('./browser-page-area.js');
// opts: { WebSocketImpl, launch, dataDir, idleMs } — all injectable for tests.
// `launch(profileDir)` -> Promise<{ proc, wsUrl }>.
function createEmbeddedBrowser(opts) {
  const o = opts || {};
  const WebSocketImpl = o.WebSocketImpl || DEFAULT_WS;
  const dataDir = o.dataDir || path.join(__dirname, '..', 'data');
  const profileDir = path.join(dataDir, o.profile || 'embedded-browser-profile');
  let pixels = 1;                        // drawn for each CSS one, up to `sharpest`: as many as on the screen that starts it
  const idleMs = Number.isFinite(o.idleMs) ? o.idleMs : 15000;
  // How long a DevTools command may go unanswered (issue #144). Before this,
  // send() waited forever: an Edge that stayed alive but stopped answering left
  // every tile on its loading spinner until somebody killed Edge by hand,
  // because nothing ever failed for the self-healing below to act on.
  // Navigation gets longer: it answers only once the page has committed, and a
  // slow site is not a broken browser.
  const cmdTimeoutMs = Number.isFinite(o.cmdTimeoutMs) ? o.cmdTimeoutMs : 30000;
  const navTimeoutMs = Number.isFinite(o.navTimeoutMs) ? o.navTimeoutMs : 60000;
  const probeTimeoutMs = Number.isFinite(o.probeTimeoutMs) ? o.probeTimeoutMs : 5000;
  // How long a started screencast may go without painting a frame (issue #144,
  // still seen on 5.0). Edge can keep answering every command while it draws
  // nothing: a lost frame ack holds the stream forever, or the renderer stops
  // compositing. Nothing failed, so the tile sat on its spinner with no error.
  // A healthy Edge paints the forced frame in well under a second.
  const frameWaitMs = Number.isFinite(o.frameWaitMs) ? o.frameWaitMs : 15000;
  // A page can stall on its own (a script that never yields). Restarting the
  // shared Edge for it would blank every other tile, and a page that does it on
  // purpose could do it on every reload: at most one stall restart per window.
  const stallRestartGapMs = Number.isFinite(o.stallRestartGapMs) ? o.stallRestartGapMs : 120000;
  const edge = {
    lastStallRestartAt: -Infinity,
    proc: null,
    ws: null,
    ready: null,            // Promise<void> resolved once the CDP socket is open
    userAgent: '',          // real Edge UA with "Headless" stripped (fetched lazily)
    widevineReady: null,    // Promise: resolves once the Widevine CDM is registered
    nextId: 1,
    idleTimer: null,
  };
  // Called fresh at each Edge launch → returns the unpacked extension dirs to load
  // (e.g. the opt-in ad-blocker). Read at launch time so a settings toggle takes
  // effect on the next relaunch without touching this module's state.
  const getExtensionDirs = typeof o.getExtensionDirs === 'function' ? o.getExtensionDirs : () => [];
  const launch = o.launch || (() => defaultLaunch(profileDir, getExtensionDirs, o.sharpest > 1 ? (dir) => [`--force-device-scale-factor=${pixels}`, ...edgeArgs(dir)] : undefined));

  const pending = new Map();   // cdp message id -> { resolve, reject }
  const tiles = new Map();     // tileId -> { targetId, sessionId, onFrame, onNav, w, h }
  const bySession = new Map(); // CDP sessionId -> tileId
  const orphanSweep = {
    // Every page target must be attributable: a tile's stack, the launch's own
    // about:blank, a scratch page, or a popup mid-adoption. Anything else is an
    // orphan — a live Edge tab nobody renders or will ever close, which Windows 11
    // keeps listing in Alt+Tab (Edge registers its tabs with the shell even
    // headless). The sweep below closes those; these three sets are its allowlist.
    initialTargetId: null,      // the about:blank tab Edge starts with
    sweepTimer: null,
  };
  const scratchTargets = new Set(); // internal helper pages (Widevine warm-up)
  const pendingAdoption = new Set(); // popups between discovery and stack push

  // Open a page in a browser WINDOW of its own rather than as a tab in the
  // shared one.
  //
  // Chromium composites only the foreground tab of a window, and
  // `Page.startScreencast` is driven by the compositor - so as tabs, every tile
  // but the most recently created one simply stopped producing frames. It never
  // looked like a stall: the older tile kept its last picture, forever, because
  // a screencast is change-driven and there were no more changes to send.
  //
  // That is GitHub #116. Two dashboards open at once (a browser window on the PC
  // and the XENEON EDGE) each open their own page for the same tile, by design -
  // they can be different sizes. Whichever opened last took the foreground and
  // the other froze, and closing either one brought the survivor back to life,
  // which is exactly what the reporter described. Measured here before and after:
  // two 1280x720 tiles on a page repainting every frame went from 0.0 and 23.7
  // frames per second to 24.0 and 23.8.
  //
  // The throttling flags in edgeArgs are a different fault with a similar smell
  // (a stream dying ~5 minutes in, #116's original report) and are still needed:
  // they keep an off-screen window's timers running. They cannot help here,
  // because a background TAB is not composited at all.
  //
  // `newWindow` has been understood since Chrome 86 and headless accepts it (its
  // own error for width/height says they are "only for new windows"). A build
  // that rejects it still gets a tile - one that behaves exactly as it did
  // before - rather than no tile at all.
  let newWindowSupported = true;
  async function createTargetWindow(url) {
    if (newWindowSupported) {
      try { return await send('Target.createTarget', { url, newWindow: true }); }
      catch (e) {
        if (!/invalid parameter|newwindow|not supported|unknown/i.test(String((e && e.message) || e))) throw e;
        newWindowSupported = false;
      }
    }
    return send('Target.createTarget', { url });
  }

  function onMessage(data) {
    const raw = typeof data === 'string' ? data
      : Buffer.isBuffer(data) ? data.toString('utf8')
      : data instanceof ArrayBuffer ? Buffer.from(data).toString('utf8') : '';
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg) return;
    if (msg.id != null && pending.has(msg.id)) {     // command response
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error((msg.error && msg.error.message) || 'cdp_error'));
      else p.resolve(msg.result || {});
      return;
    }
    if (msg.method) onEvent(msg.method, msg.params || {}, msg.sessionId);
  }

  const {
    activeSession, clearResizeSettle, screencastParams, nextFrame, releaseFrameWaiters,
  } = makeTileState();

  const {
    killBrowser, armIdle, ensureBrowser, widevineGate, send,
  } = makeConnection({ WebSocketImpl, idleMs, cmdTimeoutMs, navTimeoutMs, edge, launch, pending, tiles, bySession, orphanSweep, scratchTargets, pendingAdoption, createTargetWindow, onMessage, clearResizeSettle, releaseFrameWaiters, checkAlive });

  const {
    setPageMuted, applyAudio, setupPage, forceFrame, keepVisible,
  } = makePageSetup({ edge, activeSession, send });

  // One command went unanswered. A browser-level question Edge answers at once
  // when it is alive tells a slow page from a hung browser: only the second is
  // torn down, and the tile's own retry (browser-tile.js, on any *timeout* error)
  // then opens on a fresh Edge. One probe at a time, and only for the socket
  // that timed out, so a teardown already under way is not repeated.
  let probing = false;
  function checkAlive(sock) {
    if (probing || sock !== edge.ws) return;
    probing = true;
    send('Browser.getVersion', {}, undefined, probeTimeoutMs).then(
      () => { probing = false; },
      () => {
        probing = false;
        if (sock !== edge.ws) return;
        console.warn('[embedded-browser] Edge stopped answering: restarting it');
        // A reason the tiles' retry recognises (server/js/browser-tile/says.js isLaunchError
        // matches "closed"), so a tile whose command was cut short reopens too.
        killBrowser('hung_closed');
      },
    );
  }

  // Open (or re-open) a tile on `url`, sized to w×h CSS px.
  // onFrame(base64Jpeg, metadata) and onNav(url) report back to the relay.
  // `silent` keeps the page without sound also while it is shown: a chat page would ring beside the app.
  // With `onLink` the tile keeps to its site: a window the page opens is not shown, its address is handed over.
  async function open(tileId, url, w, h, onFrame, onNav, { silent = false, onLink = null, sharp = 1, waiting = null, measured = false } = {}) {
    const norm = normalizeUrl(url);
    if (!norm.ok) throw new Error(norm.error);
    if (tiles.has(tileId)) await closeTile(tileId);
    if (!edge.ready) pixels = Math.max(1, Math.min(o.sharpest || 1, Number(sharp) || 1));
    await ensureBrowser();
    const width = clampDim(w, 800);
    const height = clampDim(h, 600);
    // Size is applied via Emulation.setDeviceMetricsOverride below, not here:
    // the window is created empty and the viewport emulated into it.
    const { targetId } = await createTargetWindow('about:blank');
    // Shield the fresh page from the orphan sweep until it's registered in
    // `tiles` — a sweep scheduled by a recent closeTile (close tab → open tab
    // is a common sequence) could otherwise fire between createTarget and the
    // registration below and reap the new base page as an orphan.
    pendingAdoption.add(targetId);
    let tile;
    try {
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      // A tile owns a STACK of pages: the base page plus any popups layered on top.
      // The last entry is the active page (streamed + driven); see activeSession().
      tile = { pages: [{ targetId, sessionId }], onFrame, onNav, w: width, h: height, streaming: false, audible: false, silent, onLink, pixels, sharp: Math.max(1, Math.min(pixels, Number(sharp) || 1)), waiting, measured, nextAckAt: 0, settleTimer: null, frameWaiters: new Set(), recovering: false };
      tiles.set(tileId, tile);
      bySession.set(sessionId, tileId);
    } finally { pendingAdoption.delete(targetId); }
    const sessionId = tile.pages[0].sessionId;
    if (edge.idleTimer) { clearTimeout(edge.idleTimer); edge.idleTimer = null; }
    await setupPage(sessionId, tile);
    // Don't race the Widevine registration: a DRM site (Twitch…) loaded before the
    // CDM is ready brands the tile "unsupported" and stays that way until reloaded.
    if (!silent) await widevineGate();       // a chat plays no protected video: nothing to wait for
    await goTo(tileId, tile, sessionId, norm.url);
    return { url: norm.url };
  }

  async function navigate(tileId, url) {
    const tile = tiles.get(tileId);
    if (!tile) throw new Error('no_tile');
    const norm = normalizeUrl(url);
    if (!norm.ok) throw new Error(norm.error);
    if (!tile.silent) await widevineGate();
    await goTo(tileId, tile, activeSession(tile), norm.url);
    return { url: norm.url };
  }

  // A resize is one CDP call, but the repaint it needs is not instantaneous. The
  // single frame startScreencast forces can be captured while the page is still
  // relaying out at the previous size, and because the screencast is change-driven
  // that frame is then the LAST one a page which goes still ever emits: the tile
  // keeps showing the old viewport indefinitely (GitHub #116 — the Browser tile left
  // filling a fraction of its box after "Hide toolbar"). Force one more frame once
  // the page has had time to settle. Replaces any pending follow-up for the same
  // tile, and is dropped when the tile goes away.
  const RESIZE_SETTLE_MS = 350;
  function scheduleResizeSettle(tileId, tile) {
    clearResizeSettle(tile);
    tile.settleTimer = setTimeout(() => {
      tile.settleTimer = null;
      if (tiles.get(tileId) !== tile || !tile.streaming) return;
      forceFrame(tile).catch(() => {});
    }, RESIZE_SETTLE_MS);
    tile.settleTimer.unref && tile.settleTimer.unref();
  }

  const { goTo, stopWaiting } = makeLocalPage({ tiles, send, retryMs: o.localRetryMs });

  const {
    startScreencast, stopScreencast,
  } = makeStream({ frameWaitMs, stallRestartGapMs, edge, tiles, killBrowser, activeSession, screencastParams, nextFrame, releaseFrameWaiters, applyAudio, forceFrame, keepVisible, send });

  const pageArea = makePageArea({ tiles, activeSession, send });

  const {
    onEvent, scheduleOrphanSweep, sweepOrphanTargets,
  } = makeTargets({ edge, tiles, bySession, orphanSweep, scratchTargets, pendingAdoption, activeSession, releaseFrameWaiters, setPageMuted, applyAudio, setupPage, keepVisible, send, startScreencast, pageArea });

  const {
    setSize, input, navHistory, reload, clearData, closeTile,
  } = makeTileActions({ tiles, bySession, armIdle, activeSession, clearResizeSettle, stopWaiting, releaseFrameWaiters, send, scheduleResizeSettle, startScreencast, scheduleOrphanSweep });

  function available() { return !!findEdge(); }

  function shutdown() { killBrowser('shutdown'); }

  return {
    open, navigate, setSize, startScreencast, stopScreencast, input,
    navHistory, reload, clearData, closeTile, pageArea, available, shutdown,
    _tiles: tiles, _sweepOrphanTargets: sweepOrphanTargets, // exposed for tests
  };
}

const { resetPoisonedProfile } = require('./browser-profile.js');

const { readDevToolsPort, edgeArgs, defaultLaunch } = require('./browser-launch.js');

const { makeConnection } = require('./browser-connection.js');

module.exports = { createEmbeddedBrowser, findEdge, normalizeUrl, inputToCdp, readDevToolsPort, resetPoisonedProfile, edgeArgs };
