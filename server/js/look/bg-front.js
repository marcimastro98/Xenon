'use strict';

// The front layer of a code background: what its drawFront() paints OVER the
// widgets (rain, bats, snow), while draw() stays behind them (js/custom-bg.js).
// It is a second sandboxed frame built by CustomBg.makeFrame, with every
// protection of the first, in #custom-bg-front: fixed, z-index 1, right after
// .shell, so it covers the tiles and stays under every overlay, sheet, toast and
// the island (all later in the page, all higher). It never takes a touch.
//
// What it may cost, and why it is cheap:
// - it paints on the same vsyncs as the back frame (shared epoch, absolute-time
//   pacing in the frame bootstrap), so the compositor makes one frame for both;
// - it is shown only while the back one moves: idle, game, perf, the low-power
//   GPU, a frosted overlay and layout editing hide it (CSS, backgroundfx-front.css)
//   and pause its loop here. A frozen drop over a number reads as dirt;
// - its own guard measures it: at the still step the frame is removed for the
//   rest of the session instead of leaving a still picture over the widgets.
// The user's choice (on/off, opacity) is `bgFront` in settings, a device choice
// that never travels with a background.
(() => {
  // The setting's rule, one owner for the client and server normalizers.
  const OPACITY_MIN = 20;
  const OPACITY_MAX = 100;
  function normalizeBgFront(value) {
    const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const n = Math.round(Number(v.opacity));
    return {
      on: v.on !== false,
      opacity: Number.isFinite(n) && v.opacity !== '' && v.opacity != null
        ? Math.max(OPACITY_MIN, Math.min(OPACITY_MAX, n)) : OPACITY_MAX,
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { normalizeBgFront, OPACITY_MIN, OPACITY_MAX };
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const W = /** @type {any} */ (window);
  const LAYER_ID = 'custom-bg-front';
  // Classes that hide the layer; the CSS hides it on the same list.
  const HIDE_CLASSES = ['layout-editing'];

  let frameEl = null;
  let mounted = null;      // { code, assets, fps, guard, epoch } of the live frame
  const stilled = new Set();   // codes the guard stopped this session
  let lastPaused = null;

  function hidden() {
    const c = document.body.classList;
    return W.CustomBg.hostPaused() || HIDE_CLASSES.some((name) => c.contains(name));
  }

  function syncPause(force) {
    if (!frameEl?.contentWindow) return;
    const paused = hidden();
    if (!force && paused === lastPaused) return;
    lastPaused = paused;
    try { frameEl.contentWindow.postMessage({ __xbg: paused ? 'pause' : 'play' }, '*'); } catch { /* frame gone */ }
  }

  function layer() {
    let el = document.getElementById(LAYER_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = LAYER_ID;
    el.setAttribute('aria-hidden', 'true');
    const shell = document.querySelector('body > .shell');
    if (shell) shell.after(el); else document.body.appendChild(el);
    return el;
  }

  function unmount() {
    const el = document.getElementById(LAYER_ID);
    if (el) el.replaceChildren();
    document.body.classList.remove('bg-front-on');
    frameEl = null;
    mounted = null;
    lastPaused = null;
  }

  function same(a, b) {
    if (!a || a.code !== b.code || a.fps !== b.fps || a.guard !== b.guard || a.epoch !== b.epoch) return false;
    const ka = Object.keys(a.assets), kb = Object.keys(b.assets);
    return ka.length === kb.length && ka.every((k) => a.assets[k] === b.assets[k]);
  }

  function mount(want) {
    const frame = W.CustomBg.makeFrame(want.code, want.assets, want.fps, want.guard,
      { layer: 'front', epoch: want.epoch }, (live) => {
        if (!live) { if (frameEl === frame) unmount(); return; }
        syncPause(true);
      });
    frameEl = frame;
    mounted = want;
    lastPaused = null;
    layer().replaceChildren(frame);
    document.body.classList.add('bg-front-on');
  }

  // Things falling over the content are the motion reduced-motion asks to leave out.
  const reducedMotion = () => !!W.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Called with the back background's own inputs every time settings apply. An
  // empty code, a code with no drawFront, the switch off or a stilled code: no frame.
  function apply(code, assets, fps, guard, prefsValue) {
    if (!W.CustomBg || (typeof W.isSheetPage === 'function' && W.isSheetPage())) return;
    const prefs = normalizeBgFront(prefsValue);
    const src = typeof code === 'string' ? code : '';
    if (!prefs.on || !src.trim() || !W.CustomBg.hasFront(src) || stilled.has(src) || reducedMotion()) {
      unmount();
      return;
    }
    layer().style.setProperty('--bg-front-opacity', String(prefs.opacity / 100));
    const want = {
      code: src,
      assets: assets && typeof assets === 'object' && !Array.isArray(assets) ? assets : {},
      fps: W.CustomBg.sanitizeBgFps(fps),
      guard: guard !== false,
      epoch: W.CustomBg.epoch(),
    };
    if (!same(mounted, want)) mount(want);
  }

  function onMessage(e) {
    if (!frameEl || e.source !== frameEl.contentWindow) return;
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.__xbgSlow === 3) { stilled.add(mounted.code); unmount(); return; }
    if (!('__xbgError' in d) || d.__xbgError == null) return;
    // "nodraw": the word drawFront was there (a comment, a string) but no function.
    if (d.__xbgError.k === 'nodraw') { unmount(); return; }
    W.CustomBg.relayStatus(d.__xbgError, 'front');
  }

  window.addEventListener('message', onMessage);
  try {
    new MutationObserver(() => syncPause()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } catch { /* no MutationObserver: the CSS still hides the layer, the loop keeps its fps cap */ }

  W.BgFront = { apply, unmount, normalizeBgFront, OPACITY_MIN, OPACITY_MAX, HIDE_CLASSES };
})();
