/* ============================================================================
   snow.js: a little snow on xenon-app.com for the holidays
   ============================================================================

   /theme.js loads this file on every page until the end of 6 January (the
   visitor's own clock) and never after; ?snow=1 shows it on any day.

   Made to be seen and not to bother: few square flakes, the cells Bit is made
   of, falling slowly on the coloured sheet every page opens with, BEHIND its
   words, buttons and pictures. Nothing is drawn while that sheet is scrolled
   away or the tab is hidden. With reduced motion there is none, and the theme
   menu has a row to stop it (WCAG 2.2.2), remembered in this browser.
   ========================================================================= */
(function () {
  'use strict';

  const KEY = 'xenon.site.snow';
  // The row in the theme menu: what a press does, [while it snows, while it does not].
  const LABEL = {
    en: ['Stop the snow', 'Let it snow'], it: ['Ferma la neve', 'Fai nevicare'], es: ['Parar la nieve', 'Que nieve'],
    fr: ['Arrêter la neige', 'Faire neiger'], ja: ['雪を止める', '雪を降らせる'], ko: ['눈 멈추기', '눈 내리기'], zh: ['停止下雪', '开始下雪'],
  };
  const FRAME_MS = 1000 / 30;
  const AREA_PER_FLAKE = 15000; // CSS px of the sheet for each flake
  const MAX_FLAKES = 90;
  const SIZES = [3, 4, 6]; // CSS px: the far ones small, slow and faint
  const FADE = 0.25; // the last part of the sheet, where they fade away
  const NEAR_WHITE_WORDS = 0.5; // on a sheet with white words the flakes are this much fainter

  const sheet = document.querySelector('section.hero, section.pg');
  if (!sheet) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none';
  // Its own layer, so the canvas is over the sheet's colour and under all it holds; above what comes
  // after the sheet, or a menu opened in it (the catalog's) would be cut by the cards below.
  sheet.style.position = 'relative';
  sheet.style.zIndex = '1';

  const words = getComputedStyle(sheet).color.match(/[\d.]+/g) || [];
  const strength = Number(words[0]) > 200 && Number(words[1]) > 200 ? NEAR_WHITE_WORDS : 1;

  let flakes = [];
  let width = 0;
  let height = 0;
  let inView = true;
  let frame = 0;
  let last = 0;

  const off = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
  const runs = () => !off() && !still.matches && inView && !document.hidden;

  function flake(y) {
    const depth = Math.floor(Math.random() * SIZES.length);
    return {
      x: Math.random() * width, y, size: SIZES[depth], alpha: 0.45 + depth * 0.2,
      fall: 14 + depth * 9 + Math.random() * 6, // px a second
      sway: 6 + Math.random() * 10, turn: Math.random() * Math.PI * 2, pace: 0.4 + Math.random() * 0.4,
    };
  }

  function measure() {
    const wide = canvas.clientWidth;
    const tall = canvas.clientHeight;
    if (!wide || !tall || (wide === width && tall === height)) return;
    width = wide;
    height = tall;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(MAX_FLAKES, Math.round(width * height / AREA_PER_FLAKE));
    flakes = Array.from({ length: count }, () => flake(Math.random() * height));
  }

  function draw(now) {
    frame = 0;
    if (!runs()) return;
    frame = requestAnimationFrame(draw);
    if (now - last < FRAME_MS - 2) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      f.y += f.fall * dt;
      f.turn += f.pace * dt;
      if (f.y > height) Object.assign(f, flake(-f.size));
      const left = (height - f.y) / (height * FADE);
      ctx.globalAlpha = f.alpha * strength * Math.max(0, Math.min(1, left));
      ctx.fillRect(Math.round(f.x + Math.sin(f.turn) * f.sway), Math.round(f.y), f.size, f.size);
    }
    ctx.globalAlpha = 1;
  }

  function update() {
    if (runs()) {
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw); }
    } else if (off() || still.matches) {
      ctx.clearRect(0, 0, width, height);
    }
  }

  /** The row in the theme menu, for as long as it snows on the site. */
  function addSwitch(box) {
    const menu = box?.querySelector('.xt-menu');
    if (!menu || menu.querySelector('[data-snow]')) return;
    const row = document.createElement('button');
    row.type = 'button';
    row.dataset.snow = '';
    row.setAttribute('role', 'option'); // the menu is a listbox (theme.js)
    const paint = () => {
      row.textContent = (LABEL[document.documentElement.lang.slice(0, 2)] || LABEL.en)[off() ? 1 : 0];
      row.setAttribute('aria-selected', String(!off()));
    };
    row.addEventListener('click', () => {
      try { localStorage.setItem(KEY, off() ? 'on' : 'off'); } catch { /* private mode: it stays on */ }
      paint();
      update();
    });
    paint();
    if (!still.matches) menu.append(row); // with reduced motion there is no snow to stop
  }

  sheet.prepend(canvas);
  measure();
  addSwitch(document.querySelector('.xt-theme'));
  document.addEventListener('xenon:theme-mounted', (e) => addSwitch(e.detail));
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);
  new ResizeObserver(measure).observe(canvas);
  new IntersectionObserver((list) => { inView = list[list.length - 1].isIntersecting; update(); }).observe(canvas);
  update();
})();
