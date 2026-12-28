// Keeps thin lines sharp on a screen whose scale is not a whole number: zooms the page up to the
// next whole scale, and says how much in window.__pageZoom for code that places things by screen
// position.
//
// Why: the iCUE built-in browser renders at a fractional devicePixelRatio (~1.8), so 1px borders
// and thin lines resample to soft or dashed edges. Zooming UP to the next whole DPR realigns them
// to device pixels (never DOWN: that only downscales and blurs, see recompute()). The page is
// counter-scaled (body in vw/vh, which ignore zoom) so it still fills one screen. Gated to the
// Edge, a fractional DPR AND a wide bar aspect (~3.6:1), so a desktop or laptop is never touched.
// Reactive, not one-shot: inside iCUE the scale can read whole at boot and turn fractional later
// (or after sleep, a re-layout, a resize), and a boot-only check left a stale, blurred page; every
// DPR and viewport change applies or removes the zoom to match.

(function () {
  // GridStack's resize auto-scroll compares the pointer (screen px) with the scroller's
  // clientHeight (layout px). Under the interface scale (CSS zoom on <html>,
  // native-bridge.js) they differ by the zoom, so at 130% a pointer far from the edge
  // read as "at the bottom": every resize step scrolled, and the tile grew and slid off
  // screen (GitHub #158). Same rule, with both sides in screen px; untouched at 100%.
  // The factor is measured as GridStack measures its own (a rect against layout px),
  // so an engine whose rects are already in layout px reads 1 and keeps the original.
  (function zoomSafeResizeScroll(Utils) {
    if (!Utils || Utils.__xenonZoomSafe || typeof Utils.updateScrollResize !== 'function') return;
    const original = Utils.updateScrollResize;
    const screenPerLayoutPx = () => {
      const el = document.documentElement;
      const f = el?.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
      return f > 0 && Math.abs(f - 1) > 0.01 ? f : 1;
    };
    Utils.updateScrollResize = function (event, el, distance) {
      const z = screenPerLayoutPx();
      if (z === 1) return original.call(this, event, el, distance);
      const scroller = Utils.getScrollElement(el);
      const height = scroller.clientHeight * z;
      const top = scroller === Utils.getScrollElement() ? 0 : scroller.getBoundingClientRect().top;
      const y = event.clientY - top;
      if (y < distance) scroller.scrollBy({ behavior: 'smooth', top: (y - distance) / z });
      else if (y > height - distance) scroller.scrollBy({ behavior: 'smooth', top: (distance - (height - y)) / z });
    };
    Utils.__xenonZoomSafe = true;
  })(window.GridStack?.Utils);

  // Effective page zoom (1 unless the Edge compensation below kicks in). Read by
  // code that positions fixed elements in client coordinates (e.g. the Deck drag
  // clone), since CSS `zoom` on <html> magnifies their inline px values.
  const shellScale = window.__pageZoom; // the app's interface scale, when native-bridge.js set one already
  window.__pageZoom = 1;

  // How much this engine enlarges viewport units under a CSS zoom on <html>: by the zoom in
  // WebView2, not at all in WebKitGTK, where a body counter-scaled by the zoom left the
  // dashboard in two thirds of the window at 150% (a Linux app from before its shell took
  // over the scale, Discord, Dec 2026). Measured, a 100vw box against one pinned to both
  // edges of the window, so native-bridge.js counter-scales by what the engine really does.
  function probeWidth(css) {
    const n = document.createElement('div');
    n.style.cssText = 'position:fixed;top:0;left:0;height:0;visibility:hidden;pointer-events:none;' + css;
    document.body.appendChild(n);
    const w = n.getBoundingClientRect().width;
    n.remove();
    return w;
  }
  function viewportUnitZoom(z) {
    const k = probeWidth('width:100vw') / probeWidth('right:0');
    return Number.isFinite(k) && k > 0 ? k : z;
  }

  // Under a zoom an engine may get viewport and container units wrong, each its own way:
  // WebView2's CSS zoom on <html> enlarges every viewport unit by the zoom, so at 150% a box
  // of 100vw was 1.5 windows wide (the what's-new story ran off the window); WebKit (the Mac
  // and Linux apps) zooms the viewport and container units of a font size once more after
  // resolving them (WebKit bug 253540), so a 10vw heading came out 1.5 times a 10vw box. The
  // stylesheets multiply every viewport unit by --xe-vp, a viewport unit of a font by --xe-vu
  // and a container unit of a font by --xe-cu (font-viewport-units.test.mjs): each unset where
  // the engine gets it right, the inverse of its extra zoom where it does not. Measured, since
  // only the engine knows.
  const ratio = (a, b) => (Number.isFinite(a / b) && a / b > 0 ? a / b : 1);
  function containerFontScale() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:0;left:0;width:1000px;height:0;visibility:hidden;pointer-events:none;container-type:inline-size';
    const unit = document.createElement('i');
    unit.style.cssText = 'display:block;width:10cqw';
    const text = document.createElement('i');
    text.style.cssText = 'display:block;width:1em;font-size:10cqw';
    box.append(unit, text);
    document.body.appendChild(box);
    const k = ratio(unit.getBoundingClientRect().width, text.getBoundingClientRect().width);
    box.remove();
    return k;
  }
  function setFactor(name, k) {
    if (Math.abs(k - 1) < 0.005) document.documentElement.style.removeProperty(name);
    else document.documentElement.style.setProperty(name, String(k));
  }
  // WebKit also compares a container's zoomed size with a container query's px (WebKit bug
  // 300066): at 150% an 800 px Store column matched the rules for 1200 px, so cards kept a
  // layout they had no room for and their words were cut. Media queries are right there.
  // Where a probe shows it, every @container condition's px are multiplied by the same zoom
  // in the CSSOM (the files keep their text), and put back when the zoom is. WebView2's CSS
  // zoom has the same fault with media queries: they still see the whole window, so at 150%
  // a 1500 px window kept the wide layout for its 1000 px of page (three columns, the Timer
  // cut): their px are multiplied by the zoom the same way.
  const sizeRules = []; // { parent, index, text } of each outermost @container or sized @media rule
  const scannedSheets = new WeakSet();
  let containerScale = 1;
  let mediaScale = 1;
  const isSizeRule = (r) => (typeof CSSContainerRule !== 'undefined' && r instanceof CSSContainerRule)
    || (typeof CSSMediaRule !== 'undefined' && r instanceof CSSMediaRule && /width|height/.test(r.conditionText || ''));
  const scaledPx = (head, f) => head.replace(/(\d*\.?\d+)px/g, (_px, n) => Number((n * f).toFixed(3)) + 'px');
  const scaledConditions = (text) => text.replace(/@(container|media)[^{]*\{/g,
    (head, kind) => scaledPx(head, kind === 'media' ? mediaScale : containerScale));
  function rewriteRule(e) {
    try {
      e.parent.insertRule(containerScale === 1 && mediaScale === 1 ? e.text : scaledConditions(e.text), e.index);
      e.parent.deleteRule(e.index + 1); // only once the new one is in
    } catch { /* a rule the engine will not take back stays as it was */ }
  }
  function collectRules(parent, out) {
    let rules;
    try { rules = parent.cssRules; } catch { return; } // a sheet from another origin
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      if (isSizeRule(r)) out.push({ parent, index: i, text: r.cssText });
      else if (r.cssRules && typeof r.insertRule === 'function') collectRules(r, out);
    }
  }
  function collectSheet(sheet) {
    if (!sheet || scannedSheets.has(sheet) || sheet.ownerNode?.hasAttribute?.('data-xe-cq')) return;
    scannedSheets.add(sheet);
    const found = [];
    collectRules(sheet, found);
    sizeRules.push(...found);
    if (containerScale !== 1 || mediaScale !== 1) found.forEach(rewriteRule);
  }
  function containerQueryScale(z) {
    if (Math.abs(z - 1) < 0.005 || typeof CSSContainerRule === 'undefined') return 1;
    const style = document.createElement('style');
    style.setAttribute('data-xe-cq', '');
    style.textContent = '.xe-cq-probe{container-type:inline-size;position:fixed;top:0;left:0;width:1000px;visibility:hidden}'
      + '@container (min-width: ' + (Math.round(1000 * z) - 2) + 'px){.xe-cq-probe>i{display:block;width:2px}}';
    const box = document.createElement('div');
    box.className = 'xe-cq-probe';
    box.appendChild(document.createElement('i'));
    document.head.appendChild(style);
    document.body.appendChild(box);
    const zoomed = box.firstChild.getBoundingClientRect().width === 2; // matched only by 1000 px zoomed
    box.remove();
    style.remove();
    return zoomed ? z : 1;
  }
  function applyRuleScales(container, media) {
    if (container === containerScale && media === mediaScale) return;
    containerScale = container;
    mediaScale = media;
    for (const sheet of document.styleSheets) collectSheet(sheet);
    sizeRules.forEach(rewriteRule);
  }
  // A stylesheet a feature adds later gets the same, once loaded.
  new MutationObserver((changes) => {
    if (containerScale === 1 && mediaScale === 1) return; // scanned when a zoom needs it
    for (const c of changes) {
      for (const n of c.addedNodes) {
        if (n.nodeName === 'STYLE') collectSheet(n.sheet);
        else if (n.nodeName === 'LINK') n.addEventListener('load', () => collectSheet(n.sheet), { once: true });
      }
    }
  }).observe(document.head, { childList: true });

  function applyEngineZoomFixes() {
    if (!document.body) return;
    const windowWidth = probeWidth('right:0');
    const vp = ratio(windowWidth, probeWidth('width:100vw'));
    setFactor('--xe-vp', vp);
    setFactor('--xe-vu', ratio(windowWidth / 10, probeWidth('font-size:10vw;width:1em')));
    const k = containerFontScale();
    setFactor('--xe-cu', k);
    applyRuleScales(Math.abs(k - 1) < 0.005 ? 1 : containerQueryScale(1 / k), Math.abs(vp - 1) < 0.005 ? 1 : 1 / vp);
  }

  // The body's counter-scale for a CSS zoom of z just set on <html>, with the engine's zoom
  // quirks measured again under it.
  function measure(z) {
    if (!document.body) return z;
    applyEngineZoomFixes();
    return viewportUnitZoom(z);
  }
  // What a script that decides a layout by the window's size should read: the window as the
  // page lays out in it, and a media query as the stylesheets now evaluate it.
  const viewport = () => ({ width: window.innerWidth / mediaScale, height: window.innerHeight / mediaScale });
  const media = (query) => window.matchMedia(scaledPx(query, mediaScale));
  // Screen px per layout px: under the CSS zoom a rect and a pointer read in screen px while a
  // length written back renders ×zoom. Measured, so an engine that reports layout px already
  // (WebKit page zoom) gives 1.
  function screenPerLayoutPx() {
    const el = document.documentElement;
    const f = el?.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    return f > 0 && Math.abs(f - 1) > 0.01 ? f : 1;
  }
  window.XenonPageZoom = { measure, viewport, media, screenPerLayoutPx };
  // The page zoom of the Mac and Linux apps reaches the page as a resize.
  let fixPending = false;
  window.addEventListener('resize', () => {
    if (fixPending) return;
    fixPending = true;
    requestAnimationFrame(() => { fixPending = false; applyEngineZoomFixes(); });
  });
  applyEngineZoomFixes();
  // The settings apply the scale before this file loads, counter-scaled by the zoom itself
  // and with the reset above still to come: once more, now measured.
  if (shellScale && shellScale !== 1) window.XenonNative?.setNativeZoom?.(shellScale);

  // In the native Tauri shell there is no iCUE resample to correct, and the shell
  // applies the user's own interface scale (WebView2 zoom, Settings + Ctrl-wheel).
  // WebView2 zoom changes the page's devicePixelRatio, so this fractional-DPR
  // compensation would COMPOUND with it (a chosen 150% could balloon to ~200%).
  // The shell owns scaling there, and /edit-screen in its frame: leave the page untouched.
  if (window.__XENON_NATIVE__ === true || window.isTauri === true || window.name === 'xenon-edit-screen') return;
  try {
    let appliedZoom = 1;                              // last zoom we wrote (1 = none)

    // SELF-HEAL (issue #53): when embedded in iCUE, a stale Qt screen association
    // (boot race with the USB display, or a DPI change on another monitor) makes the
    // widget rasterise at the PRIMARY monitor's scale — e.g. DPR 1.8 instead of the
    // correct 1.2 — and iCUE's downscale onto the panel blurs everything. The server
    // can fix it by nudging iCUE's Edge window 1px (Qt then re-reads the screen and
    // pushes the right scale, which fires our matchMedia listener below). Detect the
    // wrong-scale state and ask for the nudge. Correct DPR on the Edge is 1.2 (iCUE's
    // own 1.2 view zoom × the panel's 1.0 scale); anything ≥1.35 in the iCUE iframe
    // is a wrong-screen scale (1.2 × 1.25/1.5/1.75/2 = 1.5/1.8/2.1/2.4). Two attempts
    // max per bad state: if the DPR is genuinely correct the nudge changes nothing.
    const inIframe = (() => { try { return window.top !== window.self; } catch { return true; } })();
    let sharpenTries = 0;
    let sharpenAt = 0;
    const requestSharpen = (dpr, isWideBar) => {
      if (!inIframe || !isWideBar || dpr < 1.35) { sharpenTries = 0; return; }
      const now = Date.now();
      if (sharpenTries >= 2 || now - sharpenAt < 5000) return;
      sharpenTries++;
      sharpenAt = now;
      fetch('/api/icue/sharpen', { method: 'POST' }).catch(() => {});
    };

    const recompute = () => {
      if (!document.body) return;
      const dpr = window.devicePixelRatio || 1;
      const target = Math.max(1, Math.round(dpr));
      const isFractional = Math.abs(dpr - target) > 0.02;
      const isWideBar = (window.innerWidth / window.innerHeight) > 2.8;
      requestSharpen(dpr, isWideBar);
      // ONLY ever zoom UP (target > dpr, e.g. 1.8 → 2.0, z = 1.111…). Zooming DOWN
      // (when dpr rounds down, e.g. 1.2 → 1, z = 0.833) is a fractional DOWNSCALE of
      // the whole UI: it BLURS instead of sharpening, and at those DPRs the backing
      // surface is already ~the panel's native size, so the page renders crisp with
      // no zoom at all. Measured on the device: dpr 1.2 looks sharper untouched than
      // shrunk to effDpr 1.0. So below an integer we leave the page alone.
      const shouldZoom = isFractional && isWideBar && target > dpr;
      const z = shouldZoom ? (target / dpr) : 1;
      if (Math.abs(z - appliedZoom) < 0.0005) return; // nothing changed → no reflow
      appliedZoom = z;
      window.__pageZoom = z;
      if (z === 1) {
        // Back to a clean integer DPR (or no longer the bar) — drop the compensation
        // and restore the stylesheet defaults so a stale zoom can't blur the page.
        document.documentElement.style.zoom = '';
        document.body.style.width = '';
        document.body.style.height = '';
        document.body.style.minHeight = '';
      } else {
        document.documentElement.style.zoom = String(z);
        // Counter the zoom so 100% of the page still equals one physical screen.
        // vw/vh are relative to the UNZOOMED viewport, so (100/z)vw × z = 100vw.
        document.body.style.width = (100 / z) + 'vw';
        document.body.style.height = (100 / z) + 'vh';
        document.body.style.minHeight = '0';
      }
      applyEngineZoomFixes();
    };

    // Watch for DPR changes. A resolution media query matches only the CURRENT dpr,
    // so it must be recreated after each change to catch the next one.
    let mq = null;
    const onChange = () => { arm(); recompute(); };
    const arm = () => {
      if (mq) mq.removeEventListener('change', onChange);
      mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
      mq.addEventListener('change', onChange);
    };

    // Coalesce bursts of resize events (widget re-layout) into a single recompute.
    let pending = false;
    window.addEventListener('resize', () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; arm(); recompute(); });
    });

    arm();
    recompute();
    document.addEventListener('DOMContentLoaded', recompute);
  } catch (e) { /* never break boot over a cosmetic tweak */ }
})();
