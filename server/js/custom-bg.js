'use strict';

// ── Code-defined animated background ─────────────────────────────────────────
// A user (or a shared theme/package) can supply a small piece of JavaScript that
// paints an animated backdrop onto a full-viewport <canvas>. That code is
// UNTRUSTED — it is run inside a locked-down sandboxed iframe using the EXACT
// same kill-switch as the SDK widgets (see server/sdk-widgets.js WIDGET_CSP):
//
//   • sandbox="allow-scripts" WITHOUT allow-same-origin → the frame's origin is
//     null, so it cannot read cookies/storage or touch this dashboard's DOM.
//   • Content-Security-Policy `connect-src 'none'` → no fetch/XHR/WebSocket, so
//     the code can compute and draw but can never phone home or exfiltrate.
//   • `img-src data: blob:` only, `default-src 'none'` → no remote asset loads.
//
// The frame sits in the background layer (behind the shell, pointer-events:none),
// self-pauses when the tab is hidden, and swallows its own errors so a broken
// snippet degrades to a blank backdrop instead of taking anything down. The host
// keeps NO reference into the frame beyond replacing/removing it.
(function () {
  'use strict';

  // Same ceiling the settings normalizer enforces — a second guard here so a
  // direct apply() call can't mount an unbounded document. Roomy enough for a
  // fully hand-drawn procedural scene; the heavy raster detail is meant to ride
  // as bundled image assets, not as more source.
  const CODE_MAX = 60000;

  // ── Frame-rate cap ──────────────────────────────────────────────────────────
  // A backdrop is decorative: repainting it at the display's full rate is the
  // single biggest cost a theme can add (a full-viewport raster per frame — and
  // on some presentation paths rAF free-runs far ABOVE the refresh rate). The
  // frame loop therefore paints at most `fps` times per second, skipping the
  // in-between rAF ticks; motion speed is untouched because elapsed time keeps
  // following the real clock. Authors tune it per background (bgCustom.fps):
  // 30 is the default sweet spot for calm scenes, 60 the ceiling for genuinely
  // fast motion, lower still for near-static looks. Single owner of the rule —
  // the client and server normalizers both call this (like sanitizeBgAssets).
  const FPS_MIN = 10;
  const FPS_MAX = 60;
  const FPS_DEFAULT = 30;
  function sanitizeBgFps(value) {
    // Absent means "the default", never "clamp 0 up to the minimum" — existing
    // stores have no fps field at all and must land on 30, not 10.
    if (value == null || value === '') return FPS_DEFAULT;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return FPS_DEFAULT;
    return Math.max(FPS_MIN, Math.min(FPS_MAX, n));
  }

  // ── Bundled image assets ────────────────────────────────────────────────────
  // A background may carry its own images (pixel-art, sprites, textures) as
  // data: URIs — the ONLY way pictures reach the frame, since the CSP allows
  // `img-src data: blob:` and nothing remote. Assets travel INSIDE the artifact
  // (settings / shared code), so a shared background stays self-contained
  // forever: no external hosts, no dead links, no tracking. These caps mirror
  // the settings normalizer (second guard, same reason as CODE_MAX).
  const ASSET_KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;
  const ASSET_DATA_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
  const ASSET_MAX_COUNT = 6;
  const ASSET_MAX_CHARS = 1000000;     // per asset (~730 KB: a screen-sized JPEG photo)
  const ASSETS_TOTAL_MAX = 1400000;    // whole set (~1 MB, like the tile picture cap)

  // Rebuild {name → data URI} keeping only well-formed entries within the caps
  // (known shape, never a spread of untrusted input). The SINGLE owner of the asset
  // rules: the client normalizer and the server's normalizeBgCustom both call it.
  // Its own results are remembered (WeakSet) and returned as-is: normalizeSettings
  // re-normalizes on every mutation, and maps are copy-on-write everywhere.
  const CLEAN_ASSETS = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  function sanitizeBgAssets(value) {
    if (CLEAN_ASSETS && value && CLEAN_ASSETS.has(value)) return value;
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    let count = 0, total = 0;
    for (const key of Object.keys(value)) {
      if (count >= ASSET_MAX_COUNT) break;
      if (!ASSET_KEY_RE.test(key)) continue;
      const uri = value[key];
      if (typeof uri !== 'string' || uri.length > ASSET_MAX_CHARS) continue;
      if (!ASSET_DATA_RE.test(uri)) continue;
      if (total + uri.length > ASSETS_TOTAL_MAX) continue;
      out[key] = uri;
      count++; total += uri.length;
    }
    if (CLEAN_ASSETS) CLEAN_ASSETS.add(out);
    return out;
  }

  // 'unsafe-eval' is required for `new Function(...)` INSIDE the frame; it is
  // safe precisely because the frame is a null-origin sandbox with
  // connect-src 'none' — eval'd code there can compute but reach nothing.
  const FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; " +
    "style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; " +
    "base-uri 'none'; form-action 'none'";

  // Embed the user code as a real JS string literal inside the executed <script>:
  // JSON.stringify, then "<", ">", U+2028 and U+2029 as \uXXXX escapes. "</script>"
  // can never appear in the HTML source, and JS escapes (unlike HTML entities, which
  // a raw-text <script> never decodes: every "<" once broke every background)
  // decode back to the EXACT original characters.
  function encodeForJsString(code) {
    const json = JSON.stringify(String(code == null ? '' : code));
    let out = '';
    for (let i = 0; i < json.length; i++) {
      const cc = json.charCodeAt(i);
      // < > and the JS line/paragraph separators (U+2028/U+2029) → \uXXXX.
      if (cc === 0x3c || cc === 0x3e || cc === 0x2028 || cc === 0x2029) {
        out += '\\u' + ('000' + cc.toString(16)).slice(-4);
      } else {
        out += json[i];
      }
    }
    return out;
  }

  // The self-contained sandbox document. Static bootstrap + the user snippet as a
  // safely-encoded JS string; exported for unit testing the encoding/shape.
  // Assets ride the same way: a JSON payload of validated data: URIs, embedded
  // as a JS string literal (identical escaping → no </script> breakout, exact
  // round-trip) and parsed back inside the frame.
  // The heavy-background guard (js/look/bg-guard.js) as frame source: its two
  // self-contained functions plus `G`, the guard state BOOTSTRAP reads (null =
  // off). Without the module (script failed to load) the background just runs
  // unguarded, as it did before the guard existed.
  const Guard = (typeof window !== 'undefined' && window.BgGuard)
    || (() => { try { return require('./look/bg-guard.js'); } catch { return null; } })();
  const GUARD_SRC = Guard
    ? Guard.createGuard.toString() + Guard.guardStep.toString() + 'var G=createGuard(__fps,' + JSON.stringify(Guard.LIMITS) + ');'
    : '';
  // connect-src 'none' does not cover WebRTC, so a background's code loses it
  // before it runs (server/sdk-widgets.js FRAME_GUARD_SOURCE says why).
  const WEBRTC_OFF = 'Object.getOwnPropertyNames(window).forEach(function(n){if(/^(webkit)?RTC/.test(n)){try{delete window[n];}catch(e){}}});';
  function guardSource(on) {
    return on && GUARD_SRC ? GUARD_SRC : 'var G=null;';
  }

  // Which function a frame paints. The same code may define drawFront() too, for
  // what goes OVER the widgets: the dashboard runs it in a second frame
  // (js/look/bg-front.js); surfaces with nothing in between ('both': previews, the
  // desktop scene) paint it right after draw() on the one canvas.
  const LAYER_TAILS = {
    back: 'return (typeof draw==="function")?draw:null;',
    front: 'return (typeof drawFront==="function")?drawFront:null;',
    // drawFront on its own canvas over the first, as on the dashboard: its clearRect keeps the scene.
    both: 'if(typeof draw!=="function")return null;if(typeof drawFront!=="function")return draw;'
      + 'var __xf=document.createElement("canvas"),__xg=__xf.getContext("2d");__xf.style.cssText="position:fixed;inset:0";'
      + 'document.body.appendChild(__xf);return function(c,t,w,h,a){c.save();draw(c,t,w,h,a);c.restore();var v=c.canvas;'
      + 'if(__xf.width!==v.width||__xf.height!==v.height){__xf.width=v.width;__xf.height=v.height;}'
      + '__xg.setTransform(c.getTransform());drawFront(__xg,t,w,h,a);};',
  };
  const hasFront = (code) => /\bdrawFront\b/.test(String(code || ''));

  // `guard` false turns the heavy-background guard off (the user's Settings
  // choice); anything else keeps it on, previews included. `opts.layer` picks
  // LAYER_TAILS; `opts.epoch` (ms, timeOrigin-based) is the shared time zero, so
  // both layers of one background show the same moment.
  function buildSrcdoc(code, assets, fps, guard, opts) {
    const js = encodeForJsString(String(code || '').slice(0, CODE_MAX));
    const assetsJson = encodeForJsString(JSON.stringify(sanitizeBgAssets(assets)));
    const o = opts || {};
    const layer = Object.hasOwn(LAYER_TAILS, o.layer) ? o.layer : 'back';
    const epoch = Number.isFinite(o.epoch) ? Number(o.epoch) : 'null';
    // fps, epoch and layer are a bounded integer, a finite number and an
    // allowlisted word: embedding them as literals is injection-safe.
    return '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '">' +
      '<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}' +
      'canvas{display:block;width:100vw;height:100vh}</style></head><body>' +
      '<canvas id="c"></canvas>' +
      '<script>' + WEBRTC_OFF + 'var __src=' + js + ',__assetsJson=' + assetsJson + ',__fps=' + sanitizeBgFps(fps) +
      ',__layer="' + layer + '",__tail=' + encodeForJsString(LAYER_TAILS[layer]) + ',__epoch=' + epoch + ';' +
      guardSource(guard !== false) + BOOTSTRAP + '</scr' + 'ipt>' +
      '</body></html>';
  }

  // Runs inside the frame. Sets up a DPR-aware canvas, decodes the bundled image
  // assets (data: URIs → loaded Image objects) and only THEN compiles the user
  // snippet (contract: define `function draw(ctx, t, w, h, assets)`, optionally
  // drawFront() alike; assets is a {name → Image} map, also handed to the setup
  // scope with `layer` and `bit`, the person's Bit from js/look/bg-bit.js) and drives a
  // self-pausing rAF loop. Every user call is wrapped so one thrown error stops
  // the loop cleanly rather than spamming. Reads the snippet/assets from the
  // string literals the host embedded above.
  const BOOTSTRAP = [
    '(function(){',
    'var canvas=document.getElementById("c"),ctx=canvas.getContext("2d");',
    // Tell the host whether the snippet compiled and runs. `null` = running clean;
    // an object {k,m} carries the failure kind + message so the editor can show a
    // real error instead of a silently-black backdrop.
    'function report(err){try{parent.postMessage({__xbgError:(err==null?null:err)},"*");}catch(e){}}',
    // Cap the backing store. A backdrop is repainted in full every frame and
    // re-uploaded to the GPU each time, so its pixel count is a per-frame bandwidth
    // cost: ~7.3M pixels at 4K on 150% scaling, on the hybrid-GPU kiosk's minimal
    // integrated adapter, which has none to spare. The snippet still draws in CSS
    // pixels (setTransform below), the element still fills the viewport, and the
    // browser scales the result: only slightly softer on very large surfaces.
    // pxCap starts at that ceiling and only the heavy-background guard lowers it.
    // fresh() runs before every paint: an HDR switch can change the window with no
    // resize event (Discord, Dec 2026), and drawFront() then left trails over the
    // widgets. Not the transform: a snippet may leave its own, which is no resize.
    'var BG_MAX_PX=2600000,pxCap=BG_MAX_PX,sw=0,sh=0,sr=0;',
    'function size(){var d=Math.min(window.devicePixelRatio||1,2);',
    'var w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);',
    'var over=(w*d)*(h*d)/pxCap;if(over>1)d=d/Math.sqrt(over);',
    'canvas.width=Math.max(1,Math.floor(w*d));canvas.height=Math.max(1,Math.floor(h*d));',
    'ctx.setTransform(d,0,0,d,0,0);sw=w;sh=h;sr=window.devicePixelRatio||1;}',
    'function fresh(){if(Math.max(1,innerWidth)!==sw||Math.max(1,innerHeight)!==sh||(window.devicePixelRatio||1)!==sr)size();}',
    'size();addEventListener("resize",size);',
    'var draw=null,assets={},bit={ready:false,own:false,w:0,h:0,clips:{},fine:{w:0,h:0,clips:{}}};function sheet(to,s){to.w=+s.w||0;to.h=+s.h||0;to.clips=(s.clips&&typeof s.clips==="object")?s.clips:{};}function setBit(b){if(!b||typeof b!=="object")return;bit.own=!!b.own;sheet(bit,b);sheet(bit.fine,b.fine||{});bit.ready=!!b.ready;if(!raf&&!tmo)repaint();}', // the person's Bit (js/look/bg-bit.js): data, never a pause or play
    // Paint at most __fps times per second: ticks arriving early are skipped
    // (cheap no-op callbacks), so the cap holds even where rAF free-runs above
    // the refresh rate. `el` stays on the real clock — skipping frames never
    // slows the animation down. The 1ms tolerance keeps a 60fps cap from
    // dropping every other vsync to timestamp jitter.
    // Paints fall on one grid of absolute time (timeOrigin + rAF time), not on
    // each frame's own start: two layers of a background then paint on the same
    // vsyncs and the compositor makes one frame for both, not two (on the iGPU
    // kiosk the cost follows the number of frames). Between paints the loop sleeps
    // on a timer and wakes RAF_LEAD ms early, ~2 wake-ups per paint at 240 Hz.
    'var raf=0,tmo=0,T0=performance.timeOrigin||0,start=__epoch==null?null:__epoch-T0,step=1000/__fps,due=0,RAF_LEAD=10,lastEl=0;',
    'function next(){var wait=due-T0-performance.now()-RAF_LEAD;if(wait>4){tmo=setTimeout(function(){tmo=0;raf=requestAnimationFrame(frame);},wait);}else raf=requestAnimationFrame(frame);}',
    'function frame(t){raf=0;if(start===null)start=t;var a=T0+t;',
    'if(a<due-1){raf=requestAnimationFrame(frame);return;}',
    'due=(Math.floor((a+1)/step)+1)*step;var el=Math.max(0,(t-start)/1000),t0=G?performance.now():0;lastEl=el;',
    'try{fresh();if(draw)draw(ctx,el,innerWidth,innerHeight,assets);}catch(e){report({k:"runtime",m:String(e&&e.message||e)});return;}',
    // Only after the warm-up: the first seconds pay for JIT and image decode.
    'if(G&&warmedUp){var lv=guardStep(G,performance.now()-t0,t0);if(lv>0)degrade(lv);if(still)return;}',
    'next();}',
    // The heavy-background guard's steps (js/look/bg-guard.js): 1 half the frame
    // rate, 2 a quarter of the pixels it draws now, 3 keep the last frame and stop. The host
    // hears each step, to tell the user once it has become a still image.
    'var still=false;',
    'function degrade(lv){if(lv===1)step=1000/G.fps;else if(lv===2){pxCap=canvas.width*canvas.height/4;size();}else{still=true;stop();}',
    'try{parent.postMessage({__xbgSlow:lv},"*");}catch(e){}}',
    'function play(){if(!still&&!raf&&!tmo&&draw)raf=requestAnimationFrame(frame);}',
    'function stop(){if(tmo){clearTimeout(tmo);tmo=0;}if(raf){cancelAnimationFrame(raf);raf=0;}}',
    // Pause when the tab is hidden OR the host signals it (perf/game mode).
    // `warmedUp` gates sync() for the first few seconds after boot regardless
    // of why sync() is called: a host pause reason can be true from the very
    // first tick (low-power-gpu, present at page load rather than triggered
    // later like idle/game mode), and freezing before the snippet's own
    // entrance animation (a fade-in, a settle-in-place) finishes would leave
    // the backdrop frozen on its half-invisible opening frame instead of a
    // representative one.
    'var extPause=false,warmedUp=false;',
    'function sync(){if(!warmedUp)return;(document.hidden||extPause)?stop():play();}',
    'document.addEventListener("visibilitychange",sync);',
    // Paint the current frame once more, whatever the loop is doing. A paused
    // backdrop (idle, game mode, and for the whole session on a hybrid-GPU PC)
    // is one picture drawn and then left alone, and the browser can throw that
    // picture away: when the graphics device resets (a KVM switch or a monitor
    // unplugged, Discord Nov 2026) the canvas comes back EMPTY, nothing redraws
    // it, and the theme's base colour, often light, shows until Xenon restarts.
    // The canvas says so itself (contextrestored), and the host asks too after
    // a display change, for the device resets that do not.
    'function repaint(){if(!draw)return;size();try{draw(ctx,lastEl,innerWidth,innerHeight,assets);}catch(e){}}',
    'canvas.addEventListener("contextrestored",repaint);',
    'window.addEventListener("message",function(e){var d=e&&e.data;if(!d||!d.__xbg)return;if(d.__xbg==="bit"){setBit(d.bit);return;}if(d.__xbg==="repaint"){repaint();return;}extPause=(d.__xbg==="pause");sync();});',
    // Compile once every asset is decoded, so the snippet's setup code (and the
    // very first frame) can already drawImage() from the map. A broken data URI
    // is dropped and surfaced as an "asset" status — the rest still render.
    'function boot(){var cErr=null;',
    'try{var factory=new Function("canvas","ctx","assets","layer","bit",__src+"\\n;"+__tail);',
    'draw=factory(canvas,ctx,assets,__layer,bit);}catch(e){draw=null;cErr=String(e&&e.message||e);}',
    'report(draw?null:{k:cErr?"compile":"nodraw",m:cErr||""});',
    // Always start playing, bypassing sync()'s pause gate: any host pause
    // reason present from the very first tick still lets the snippet's own
    // entrance animation settle before warmedUp lets sync() freeze it on a
    // representative frame.
    'play();',
    'setTimeout(function(){warmedUp=true;sync();},3000);',
    '}',
    'var parsed={},names=[];try{parsed=JSON.parse(__assetsJson)||{};names=Object.keys(parsed);}catch(e){parsed={};}',
    'if(!names.length){boot();}else{',
    'var left=names.length,bad=[];',
    // boot() first so a compile error (the bigger problem) wins the status line;
    // an asset failure is only surfaced when the code itself is fine.
    'function done(){if(--left>0)return;boot();if(bad.length&&draw)report({k:"asset",m:bad.join(", ")});}',
    'names.forEach(function(n){var img=new Image();',
    'img.onload=function(){assets[n]=img;done();};',
    'img.onerror=function(){bad.push(n);done();};',
    'img.src=parsed[n];});}',
    '})();',
  ].join('');

  // ── Host mount/unmount (browser only) ──────────────────────────────────────
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    let current = null;        // the code string currently mounted (avoid needless remounts)
    let currentAssets = {};    // shallow snapshot of the mounted assets map — a changed image remounts too
    let currentFps = null;     // the mounted frame cap — a changed fps remounts too
    let currentGuard = null;   // the heavy-background guard on/off — a change remounts too
    let currentLayer = null;   // 'back' on the dashboard, 'both' where nothing sits in between
    let epoch = null;          // time zero of the mounted background, shared with its front layer
    let slowLevel = 0;         // the guard's last step for the mounted frame (0 = untouched)
    let frameEl = null;        // the live iframe, so the host can signal pause/resume
    let lastPaused = null;

    // Cheap idempotency for the assets map: same keys, identical string values.
    // Values are compared by reference in practice (normalizers copy the SAME
    // string references), so this is O(keys) — never a scan of megabyte URIs.
    function sameAssetMaps(a, b) {
      const ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (const k of ka) if (a[k] !== b[k]) return false;
      return true;
    }

    // Every animated backdrop stops (the frame's own rAF, not just a CSS hide) under:
    // perf-mode and game-mode, like the aurora/grid; `ambient-idle`, the whole-page
    // idle freeze (ambient-idle.js), which is the Xeneon Edge case (always visible,
    // rarely touched): the loop stops entirely and the first input resumes it;
    // `low-power-gpu`, the kiosk rendering on the weaker GPU of a hybrid machine
    // (apps/native/src-tauri/src/gpu.rs via js/native-bridge.js), where a
    // full-viewport backdrop alone exceeded the chip's budget and only stopping the
    // loop helped (PresentMon), so there it is a still image for the session;
    // `overlay-frozen` (ambient-freeze.js), a frosted overlay is up and nobody can
    // make the backdrop out. The front layer (js/look/bg-front.js) reads this too.
    function hostPaused() {
      const c = document.body.classList;
      return c.contains('perf-mode') || c.contains('game-mode') || c.contains('ambient-idle')
        || c.contains('low-power-gpu') || c.contains('overlay-frozen');
    }
    function syncPause(force) {
      if (!frameEl || !frameEl.contentWindow) return;
      const paused = hostPaused();
      if (!force && paused === lastPaused) return;
      lastPaused = paused;
      try { frameEl.contentWindow.postMessage({ __xbg: paused ? 'pause' : 'play' }, '*'); } catch { /* frame gone */ }
    }

    // Ask the frame for one fresh paint (see repaint() inside it). Called by
    // native-bridge.js when the screens change: a graphics reset during the
    // change can wipe a paused backdrop without the canvas noticing.
    function repaint() {
      if (!frameEl || !frameEl.contentWindow) return;
      try { frameEl.contentWindow.postMessage({ __xbg: 'repaint' }, '*'); } catch { /* frame gone */ }
    }

    function layer() {
      let el = document.getElementById('custom-bg-layer');
      if (!el) {
        el = document.createElement('div');
        el.id = 'custom-bg-layer';
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
      }
      return el;
    }

    function unmount() {
      const el = document.getElementById('custom-bg-layer');
      if (el) el.replaceChildren();
      current = null;
      currentAssets = {};
      currentFps = null;
      currentGuard = null;
      currentLayer = null;
      slowLevel = 0;
      frameEl = null;
    }

    // One backdrop frame with every protection; js/look/bg-front.js builds its frame
    // here too. `onLoad(frame)` runs on the first load, with null when the snippet
    // replaced its own document (`location.href = 'https://…'`): that page is not
    // our srcdoc and has none of its limits, so the frame goes and is never re-inserted.
    function makeFrame(code, assets, fps, guard, opts, onLoad) {
      const frame = document.createElement('iframe');
      // No allow-same-origin: the frame runs at a null origin, isolated from the
      // dashboard. allow-scripts is the only capability it gets.
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('tabindex', '-1');
      frame.title = '';
      // Transparent behind the canvas, always: Chromium paints an OPAQUE WHITE
      // backdrop behind a frame whose color-scheme differs from its element's (the
      // root carries the theme's, theme-tokens.js), and it showed whenever the
      // canvas emptied (a KVM switch, Discord Nov 2026). `normal` matches the document.
      frame.style.colorScheme = 'normal';
      frame.srcdoc = buildSrcdoc(code, assets, fps, guard, opts);   // buildSrcdoc sanitizes (second guard)
      let loads = 0;
      let firstWin = null;
      frame.addEventListener('load', () => {
        let win = null;
        try { win = frame.contentWindow; } catch { win = null; }
        if (loads++ > 0 && win && win === firstWin) {
          try { frame.remove(); } catch { /* gone */ }
          onLoad(null);
          return;
        }
        firstWin = win;
        onLoad(frame); window.BgBit?.attach(frame, code); // js/look/bg-bit.js: the person's Bit, for code that reads it
      });
      return frame;
    }

    function mount(code, assets, fps, guard, lay) {
      epoch = (performance.timeOrigin || 0) + performance.now();
      // `current` stays set when the frame escapes, so re-applying the same settings
      // does not mount the same code straight back into the same escape.
      const frame = makeFrame(code, assets, fps, guard, { layer: lay, epoch }, (live) => {
        if (!live) { if (frameEl === frame) frameEl = null; return; }
        syncPause(true);   // it may have been mounted while already paused
      });
      frameEl = frame;
      lastPaused = null;
      slowLevel = 0;
      layer().replaceChildren(frame);
      current = code;
      currentAssets = Object.assign({}, (assets && typeof assets === 'object') ? assets : {});
      currentFps = sanitizeBgFps(fps);
      currentGuard = guard !== false;
      currentLayer = lay;
    }

    // Mount `code` (+ optional bundled image assets, + the frame-rate cap) as the
    // animated background, or clear it when falsy. Idempotent on the same inputs, so
    // re-applying settings (EVERY settings mutation) neither restarts the animation
    // nor pays work proportional to the asset bytes. `lay` 'both' paints drawFront()
    // on the same canvas, for surfaces with no widgets in between (desktop scene).
    function apply(code, assets, fps, guard, lay) {
      // A sheet fills its window: nobody would see it, and the frame would keep running.
      if (typeof isSheetPage === 'function' && isSheetPage()) return;
      const next = (typeof code === 'string' && code.trim()) ? code.slice(0, CODE_MAX) : '';
      if (!next) { if (current !== null) unmount(); document.body.classList.remove('custom-bg-on'); return; }
      const rawAssets = (assets && typeof assets === 'object' && !Array.isArray(assets)) ? assets : {};
      const want = lay === 'both' ? 'both' : 'back';
      if (next === current && sameAssetMaps(rawAssets, currentAssets) && sanitizeBgFps(fps) === currentFps
          && (guard !== false) === currentGuard && want === currentLayer) {
        document.body.classList.add('custom-bg-on');
        return;
      }
      mount(next, rawAssets, fps, guard, want);
      document.body.classList.add('custom-bg-on');
    }

    // Watch body-class changes (perf-mode / game-mode toggle) and relay the
    // pause state to the live frame. Cheap: syncPause no-ops unless it changed.
    try {
      new MutationObserver(() => syncPause()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    } catch { /* no MutationObserver → backdrop just won't auto-pause */ }

    // A frame's status (null = clean, or {k,m}) as a DOM event for the settings
    // editor. Callers source-check the frame first, so nothing else can spoof a
    // status; the payload is only ever rendered as textContent host-side.
    function relayStatus(err, where) {
      try {
        document.dispatchEvent(new CustomEvent('xenon-bg-status', {
          detail: {
            ok: err == null,
            kind: (err && typeof err.k === 'string') ? err.k : '',
            message: (err && typeof err.m === 'string') ? err.m.slice(0, 300) : '',
            layer: where === 'front' ? 'front' : 'back',
          },
        }));
      } catch { /* CustomEvent unsupported → no editor feedback, backdrop still works */ }
    }

    // The guard's steps arrive as {__xbgSlow}, relayed as 'xenon-bg-slow' {level 1-3};
    // the last one is kept for an editor opened afterwards (slowLevel()).
    window.addEventListener('message', (e) => {
      if (!frameEl || e.source !== frameEl.contentWindow) return;
      const d = e && e.data;
      if (!d || typeof d !== 'object') return;
      if ('__xbgSlow' in d) { reportSlow(d.__xbgSlow); return; }
      if ('__xbgError' in d) relayStatus(d.__xbgError, 'back');
    });

    function reportSlow(level) {
      if (!Number.isInteger(level) || level < 1 || level > 3 || level <= slowLevel) return;
      slowLevel = level;
      try {
        document.dispatchEvent(new CustomEvent('xenon-bg-slow', { detail: { level, code: current } }));
      } catch { /* CustomEvent unsupported → no notice, the guard still acted */ }
    }

    window.CustomBg = {
      apply, repaint, buildSrcdoc, sanitizeBgAssets, sanitizeBgFps, hasFront,
      makeFrame, hostPaused, relayStatus,
      slowLevel: () => slowLevel,
      epoch: () => epoch,
      // Caps + shape rules exported so the settings UI pre-checks (friendly
      // toasts) read the SAME numbers the sanitizer enforces.
      ASSET_DATA_RE, ASSET_MAX_COUNT, ASSET_MAX_CHARS, ASSETS_TOTAL_MAX,
      FPS_MIN, FPS_MAX, FPS_DEFAULT,
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      buildSrcdoc, encodeForJsString, sanitizeBgAssets, sanitizeBgFps, hasFront,
      CODE_MAX, ASSET_MAX_COUNT, ASSET_MAX_CHARS, ASSETS_TOTAL_MAX,
      FPS_MIN, FPS_MAX, FPS_DEFAULT,
    };
  }
})();
