// The pump screens and the PC's lights (the home's #pump-lights, the pump and lights guides).
// The pump heads Xenon draws on, side by side at their real sizes, inside a dark case with its
// fans, RAM and a strip: CORSAIR's iCUE LINK LCD (round, 480 px), NZXT's Kraken Elite (round,
// 640 px) and Kraken Plus (square, 240 px). Each screen is the app's own pump page
// (docs/pump-live/, tools/site-kits.mjs) at the screen's resolution, with invented readings; the
// lights are the app's own effects (docs/kit/light-fx.js), drawn by docs/pump-art.js. The iCUE
// LINK screen says its colours back and its ring takes them, as on the pump; the fans, the RAM
// and the strip take the ring's first colour, as "Same colours across the PC" does
// (lights/pump-ring.js). Xenon lights no ring on a Kraken: NZXT CAM keeps it.
// On its own each screen shows a different moment, each set up its own way, and they move along;
// a tap shows one moment on all of them. The visitor can make them their own: a set of colours,
// the Gauge style, their words, a picture of theirs (read in the browser, sent nowhere).
// Moves only on screen, never with less motion asked; the frames load near the screen, never on
// Save-Data. No global.
(() => {
  'use strict';

  // What the screens show in turn; screen i shows MIX[(step + i) % MIX.length].
  const MIX = ['music', 'game', 'picture', 'clock'];
  const STEP_MS = 4600;
  const FLASH_MS = 1500;
  const FLASH_STEP_MS = 250;
  const TEXT_WAIT_MS = 150;
  const LIVE = '/pump-live/';
  const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  // 6 MB: read into a data URL it grows by 4/3, and the screens take one of 8 MiB at most
  // (OWN_PICTURE_MAX in tools/site-kits/pump-boot.js).
  const PICTURE_MAX = 6 * 1000 * 1000;
  const XENON = [{ r: 110, g: 231, b: 135 }, { r: 138, g: 180, b: 248 }, { r: 255, g: 215, b: 94 }];
  const ALERT = { r: 110, g: 231, b: 135 };
  const DARK = { r: 0, g: 0, b: 0 };
  const MM = 2.6;   // scene units a millimetre
  // The heads, in millimetres from the makers' pages and pictures (half sizes): the screen, the
  // cap round it, the resolution its page is drawn at and how it reaches Xenon. CORSAIR gives no
  // cap size: it is read off its pictures.
  const HEADS = {
    corsair: { draw: 'corsairLink', half: 34, screen: 26.7, shape: 'round', px: 480, via: 'icue' },
    elite: { draw: 'krakenElite', half: 46.75, screen: 34.5, shape: 'round', px: 640, via: 'cam' },
    kraken: { draw: 'krakenPlus', half: 36.5, screen: 13.8, shape: 'square', px: 240, via: 'cam' },
  };
  // Where everything stands, in the units of a box w x h: a row on a laptop, two rows on a phone.
  const WIDE = {
    w: 1000, h: 500,
    heads: { corsair: [215, 317], elite: [520, 283], kraken: [815, 310] },
    fans: [[560, 95], [735, 95], [910, 95]], fan: 78,
    ram: [126, 156, 186, 216].map((x) => ({ x, top: 46, bottom: 190, w: 8 })),
    strip: { x0: 60, x1: 940, y: 484, w: 9 },
  };
  const TALL = {
    w: 600, h: 900,
    heads: { corsair: [160, 320], kraken: [440, 320], elite: [300, 640] },
    fans: [[110, 90], [300, 90], [490, 90]], fan: 78,
    ram: [],
    strip: { x0: 40, x1: 560, y: 870, w: 9 },
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? { r: parseInt(c.slice(1, 3), 16), g: parseInt(c.slice(3, 5), 16), b: parseInt(c.slice(5, 7), 16) } : null);
  const lean = () => navigator.connection?.saveData === true || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');

  // A head's sizes in scene units.
  function sized(spec, [x, y]) {
    return { x, y, half: spec.half * MM, screen: spec.screen * MM };
  }

  function scene(root) {
    const Art = window.XenonPumpArt;
    const stage = root.querySelector('.pl-stage');
    const canvas = root.querySelector('.pl-lights');
    const paint = Art?.bloom(canvas);
    const pause = root.querySelector('.pl-pause');
    const buttons = [...root.querySelectorAll('[data-pl-show]')];
    const heads = [...root.querySelectorAll('[data-pl-head]')].filter((n) => HEADS[n.dataset.plHead]).map((node) => ({
      id: node.dataset.plHead, node, screen: node.querySelector('.pl-screen'), frame: null, show: '',
    }));
    const state = {
      step: 0, chosen: '', flashUntil: 0, touched: false, hover: false, paused: false, seen: false,
      layout: WIDE, ring: { colours: XENON, effect: 'aurora', level: null },
    };

    // ── The screens ────────────────────────────────────────────────────
    const showOf = (i) => state.chosen || MIX[(state.step + i) % MIX.length];
    const tell = (head, ask, value) => head.frame?.contentWindow?.postMessage({ type: 'xenon-pump', ask, value }, location.origin);
    const tellAll = (ask, value) => { for (const head of heads) tell(head, ask, value); };

    function load() {
      if (lean() || heads.some((h) => h.frame)) return;
      const lang = encodeURIComponent(document.documentElement.lang || 'en');
      heads.forEach((head, i) => {
        const spec = HEADS[head.id];
        const f = document.createElement('iframe');
        // "CORSAIR iCUE LINK, Round, 2.1 in": the name and its size, not run together.
        const name = head.node.querySelector('.pl-name');
        f.title = name ? [...name.childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(', ') : '';
        f.tabIndex = -1;
        f.setAttribute('aria-hidden', 'true');
        f.width = f.height = String(spec.px);
        head.show = showOf(i);
        f.src = `${LIVE}?lang=${lang}&shape=${spec.shape}&via=${spec.via}&show=${head.show}&look=${i}`;
        f.addEventListener('load', () => setTimeout(() => head.screen.classList.add('pl-on'), 400));
        head.screen.append(f);
        head.frame = f;
      });
      place();
    }

    window.addEventListener('message', (e) => {
      const corsair = heads.find((h) => h.id === 'corsair');
      if (e.origin !== location.origin || !corsair?.frame || e.source !== corsair.frame.contentWindow || e.data?.type !== 'xenon-pump-ring') return;
      const colours = Array.isArray(e.data.colors) ? e.data.colors.map(hex).filter(Boolean) : [];
      if (colours.length) state.ring.colours = colours;
      state.ring.effect = typeof e.data.effect === 'string' && window.LightFx?.isEffect(e.data.effect) ? e.data.effect : 'still';
      state.ring.level = typeof e.data.level === 'number' ? e.data.level : null;
      redraw();
    });

    function showAll() {
      heads.forEach((head, i) => {
        const show = showOf(i);
        if (show === head.show) return;
        head.show = show;
        tell(head, 'show', show);
      });
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.plShow === state.chosen));
    }

    // ── Where everything sits ──────────────────────────────────────────
    function place() {
      const box = stage.getBoundingClientRect();
      const L = box.width < 640 ? TALL : WIDE;
      state.layout = L;
      const k = box.width / L.w;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      stage.style.setProperty('--pl-h', `${L.h * k}px`);
      canvas.width = Math.round(box.width * dpr);
      canvas.height = Math.round(L.h * k * dpr);
      paint?.size(dpr * k);
      for (const head of heads) {
        const spec = HEADS[head.id];
        const s = sized(spec, L.heads[head.id]);
        head.node.style.setProperty('--pl-x', `${s.x * k}px`);
        head.node.style.setProperty('--pl-y', `${s.y * k}px`);
        head.node.style.setProperty('--pl-cap', `${s.half * 2 * k}px`);
        head.screen.style.setProperty('--pl-side', `${s.screen * 2 * k}px`);
        head.screen.style.setProperty('--pl-k', String((s.screen * 2 * k) / spec.px));
      }
      redraw();
    }

    // ── Drawing ────────────────────────────────────────────────────────
    // The colours every light shows now; every light the alert's colour, on and off, in a flash.
    function looks(now, inputs) {
      const Fx = window.LightFx;
      const L = state.layout;
      const ring = Fx.frame(state.ring.effect, { shape: 'ring', count: 24, colours: state.ring.colours, now, inputs: { ...inputs, level: state.ring.level ?? inputs.level } });
      const one = (shape, count) => Fx.frame('still', { shape, count, colours: [state.ring.colours[0]], now, inputs });
      const out = { ring, fans: L.fans.map(() => one('ring', 12)), ram: L.ram.map(() => one('line', 8)), strip: one('line', 16) };
      if (now >= state.flashUntil) return out;
      const on = Math.floor((state.flashUntil - now) / FLASH_STEP_MS) % 2 === 0;
      const lit = (list) => list.map(() => (on ? ALERT : DARK));
      return { ring: lit(ring), fans: out.fans.map(lit), ram: out.ram.map(lit), strip: lit(out.strip) };
    }

    // Back to front: the fans and the RAM, then the heads and the strip, each lot with its light,
    // so a head in front hides the light of a fan behind it.
    function draw(now, inputs) {
      const L = state.layout;
      const c = looks(now, inputs);
      const turn = reduce.matches ? 0 : (now / 1800) % (Math.PI * 2);
      paint.clear();
      L.fans.forEach(([x, y], i) => Art.fan(paint, { x, y, r: L.fan }, c.fans[i], turn));
      L.ram.forEach((s, i) => Art.ram(paint, s, c.ram[i]));
      paint.shine();
      Art.strip(paint, L.strip, c.strip);
      for (const head of heads) Art[HEADS[head.id].draw](paint, sized(HEADS[head.id], L.heads[head.id]), c.ring);
      paint.shine();
    }

    const moving = () => state.seen && !state.paused && !reduce.matches && !document.hidden;
    function redraw() {
      const P = window.LightFxPreview;
      if (!P || !window.LightFx || !paint) return;
      // One frame now; the app's loop keeps it moving while it may.
      P.run(canvas, draw);
      if (!moving()) P.run(canvas, null);
    }

    // ── What the visitor does ──────────────────────────────────────────
    function pick(show) {
      state.touched = true;
      if (show === 'message') {
        tellAll('message');
        if (!reduce.matches) state.flashUntil = Date.now() + FLASH_MS;
        redraw();
        return;
      }
      state.chosen = show;
      showAll();
    }

    function step() {
      if (state.touched || state.hover || !moving()) return;
      state.step = (state.step + 1) % MIX.length;
      showAll();
    }

    function setPaused(on) {
      state.paused = on;
      pause?.setAttribute('aria-pressed', String(on));
      tellAll('play', !on && state.seen);
      redraw();
    }

    for (const b of buttons) b.addEventListener('click', () => pick(b.dataset.plShow));
    pause?.addEventListener('click', () => setPaused(!state.paused));
    stage.addEventListener('pointerenter', () => { state.hover = true; });
    stage.addEventListener('pointerleave', () => { state.hover = false; });
    root.addEventListener('focusin', () => { state.touched = true; });
    if (reduce.matches && pause) pause.hidden = true;
    // On Save-Data the screens stay pictures: nothing to pick or make.
    if (lean()) root.classList.add('pl-still');
    makeYours(root, {
      tellAll,
      // The visitor's picture is on every screen: the Picture moment, chosen.
      showPicture() { state.chosen = 'picture'; heads.forEach((h) => { h.show = 'picture'; }); showAll(); },
    });

    new ResizeObserver(place).observe(stage);
    new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: '600px 0px' }).observe(root);
    new IntersectionObserver(([e]) => {
      state.seen = e.isIntersecting;
      tellAll('play', state.seen && !state.paused);
      redraw();
    }, { threshold: 0.2 }).observe(stage);
    document.addEventListener('visibilitychange', redraw);
    setInterval(step, STEP_MS);
    place();
  }

  // "Make it yours": the colours, the Gauge style, the visitor's words and picture, told to every
  // screen. The picture is read here and handed to the frames, never sent anywhere.
  function makeYours(root, screens) {
    const swatches = [...root.querySelectorAll('[data-pl-colors]')];
    const gauge = root.querySelector('[data-pl-gauge]');
    const choose = root.querySelector('[data-pl-picture]');
    const file = root.querySelector('[data-pl-file]');
    const text = root.querySelector('[data-pl-text]');
    const said = root.querySelector('.pl-said');
    let wait = 0;

    for (const b of swatches) {
      b.addEventListener('click', () => {
        for (const o of swatches) o.setAttribute('aria-pressed', String(o === b));
        screens.tellAll('colors', b.dataset.plColors);
      });
    }
    gauge?.addEventListener('click', () => {
      const on = gauge.getAttribute('aria-pressed') !== 'true';
      gauge.setAttribute('aria-pressed', String(on));
      screens.tellAll('style', on ? 'gauge' : 'xenon');
    });
    text?.addEventListener('input', () => {
      clearTimeout(wait);
      wait = setTimeout(() => screens.tellAll('text', text.value), TEXT_WAIT_MS);
    });
    choose?.addEventListener('click', () => file?.click());
    file?.addEventListener('change', () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      if (!PICTURE_TYPES.includes(f.type) || f.size > PICTURE_MAX) {
        if (said) said.hidden = false;
        return;
      }
      if (said) said.hidden = true;
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        if (typeof reader.result !== 'string') return;
        screens.tellAll('picture', reader.result);
        screens.showPicture();
      });
      reader.readAsDataURL(f);
    });
  }

  document.documentElement.classList.add('pl-js');
  for (const root of document.querySelectorAll('[data-pl]')) scene(root);
})();
