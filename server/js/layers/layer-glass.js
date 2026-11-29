'use strict';

// The glass behind the widgets on the desktop. A widget window is see-through, and on Windows
// a see-through window cannot blur what lies under it (the system blur fills the whole window,
// not the tiles), so the tiles wore a nearly solid sheet. Here the page draws the glass itself:
// the picture Windows shows on this monitor (server/desktop-glass), laid where Windows lays it,
// blurred once into a small image that sits behind each tile under the theme's tint. Nothing
// moves, so it costs one small picture when the wallpaper changes and no GPU work per frame.
// Where the server has none (macOS and Linux for now, Windows' transparency effects off, a
// live wallpaper or Xenon's own scene over the desktop) the tiles keep their sheet.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.LayerGlass = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // A new wallpaper shows on the widgets within this, or at once when the page comes back.
  const REFRESH_MS = 2 * 60 * 1000;
  // The picture is drawn at a quarter of the monitor: blurred, the detail is gone anyway.
  const SCALE = 0.25;
  // The dashboard's Liquid Glass (js/look/tile-material.js): 22px of blur, 160% colour.
  const BLUR_CSS_PX = 22;
  const SATURATE = 1.6;
  const VARS = ['--layer-glass-picture', '--layer-glass-x', '--layer-glass-y', '--layer-glass-w', '--layer-glass-h', '--layer-glass-color'];

  /** @typedef {[number, number, number, number]} Rect x, y, w, h */

  // `w x h` scaled to cover (fill) or to fit inside `box`, centred on it.
  function scaledInto(box, w, h, cover) {
    const s = cover ? Math.max(box[2] / w, box[3] / h) : Math.min(box[2] / w, box[3] / h);
    return [box[0] + (box[2] - w * s) / 2, box[1] + (box[3] - h * s) / 2, w * s, h * s];
  }

  /**
   * Where Windows draws a picture of `w x h` on the monitor, from the monitor's top-left, in
   * physical pixels; `tile` repeats it from there. `glass` is the server's answer.
   * @returns {{ rect: Rect, tile: boolean }}
   */
  function placement(glass, w, h) {
    const [mx, my, mw, mh] = glass.monitor;
    const box = /** @type {Rect} */ ([0, 0, mw, mh]);
    switch (glass.position) {
      case 'fit': return { rect: scaledInto(box, w, h, false), tile: false };
      case 'stretch': return { rect: box, tile: false };
      case 'center': return { rect: [(mw - w) / 2, (mh - h) / 2, w, h], tile: false };
      case 'tile': return { rect: [0, 0, w, h], tile: true };
      case 'span': {
        const [dx, dy, dw, dh] = glass.desktop;
        return { rect: scaledInto([dx - mx, dy - my, dw, dh], w, h, true), tile: false };
      }
      default: return { rect: scaledInto(box, w, h, true), tile: false };
    }
  }

  /** The CSS values that put the monitor's picture where the monitor is, from the window's top-left. */
  function cssBox(glass, ratio) {
    const r = ratio > 0 ? ratio : 1;
    const px = (/** @type {number} */ v) => (v / r).toFixed(2) + 'px';
    const [x, y, w, h] = glass.monitor;
    return { x: px(x), y: px(y), w: px(w), h: px(h) };
  }

  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  // The monitor as Windows paints it, small: the colour, then the picture where it lies.
  function composed(glass, img) {
    const [, , mw, mh] = glass.monitor;
    const c = canvasOf(mw * SCALE, mh * SCALE);
    const ctx = c.getContext('2d');
    ctx.fillStyle = glass.color;
    ctx.fillRect(0, 0, c.width, c.height);
    if (!img) return c;
    const { rect, tile } = placement(glass, img.naturalWidth, img.naturalHeight);
    ctx.imageSmoothingQuality = 'medium';
    if (tile) {
      const one = canvasOf(rect[2] * SCALE, rect[3] * SCALE);
      one.getContext('2d').drawImage(img, 0, 0, one.width, one.height);
      ctx.fillStyle = ctx.createPattern(one, 'repeat');
      ctx.fillRect(0, 0, c.width, c.height);
    } else {
      ctx.drawImage(img, rect[0] * SCALE, rect[1] * SCALE, rect[2] * SCALE, rect[3] * SCALE);
    }
    return c;
  }

  // Blurred like the dashboard's glass. A blur fades to nothing at the edges, so a stretched copy
  // goes under it first and the monitor's edge keeps its colour.
  function blurred(flat, ratio) {
    const c = canvasOf(flat.width, flat.height);
    const ctx = c.getContext('2d');
    const blur = BLUR_CSS_PX * ratio * SCALE;
    const pad = Math.ceil(blur * 2);
    ctx.filter = 'blur(' + blur.toFixed(1) + 'px) saturate(' + SATURATE + ')';
    ctx.drawImage(flat, -pad, -pad, c.width + pad * 2, c.height + pad * 2);
    ctx.drawImage(flat, 0, 0);
    return c;
  }

  const blobOf = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));

  async function pictureOf(src) {
    if (!src) return null;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    await img.decode();
    return img;
  }

  function start() {
    const html = document.documentElement;
    const raw = new URLSearchParams(window.location.search).get('layer') || '';
    if (!raw.startsWith('desktop:')) return;
    const screen = raw.slice('desktop:'.length);
    const reduced = window.matchMedia('(prefers-reduced-transparency: reduce)');
    let shown = '';
    let url = '';
    let busy = false;
    let timer = 0;

    function clear() {
      html.removeAttribute('data-layer-glass');
      for (const v of VARS) html.style.removeProperty(v);
      if (url) URL.revokeObjectURL(url);
      url = '';
      shown = '';
    }

    function show(blob, glass) {
      const next = URL.createObjectURL(blob);
      const box = cssBox(glass, window.devicePixelRatio);
      html.style.setProperty('--layer-glass-picture', 'url("' + next + '")');
      html.style.setProperty('--layer-glass-x', box.x);
      html.style.setProperty('--layer-glass-y', box.y);
      html.style.setProperty('--layer-glass-w', box.w);
      html.style.setProperty('--layer-glass-h', box.h);
      html.style.setProperty('--layer-glass-color', glass.color);
      html.setAttribute('data-layer-glass', '');
      if (url) URL.revokeObjectURL(url);
      url = next;
    }

    async function draw(glass) {
      const img = await pictureOf(glass.picture);
      const ratio = window.devicePixelRatio || 1;
      return blobOf(blurred(composed(glass, img), ratio));
    }

    /** The server's answer: the glass, null for the sheet, undefined when it did not answer. */
    async function ask() {
      try {
        const res = await fetch('/api/desktop-glass?screen=' + encodeURIComponent(screen), { cache: 'no-store' });
        if (!res.ok) return undefined;
        const data = await res.json();
        return data?.ok ? data.glass || null : undefined;
      } catch { return undefined; }
    }

    async function refresh() {
      if (busy || document.hidden) return;
      if (html.dataset.style !== 'liquid' || reduced.matches) { clear(); return; }
      busy = true;
      try {
        const glass = await ask();
        // No answer (the server restarting): what is shown stays until the next look.
        if (glass === undefined) return;
        const key = glass ? JSON.stringify(glass) + '|' + window.devicePixelRatio : '';
        if (key === shown) return;
        const blob = glass ? await draw(glass).catch(() => null) : null;
        // A picture that would not load: the sheet is right, an old wallpaper would not be.
        if (!blob) { clear(); return; }
        show(blob, glass);
        shown = key;
      } finally { busy = false; }
    }

    const styleWatch = new MutationObserver(() => { void refresh(); });
    const onVisible = () => { if (!document.hidden) void refresh(); };
    const onChange = () => { void refresh(); };
    function stop() {
      clearInterval(timer);
      styleWatch.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('resize', onChange);
      reduced.removeEventListener('change', onChange);
      clear();
    }
    styleWatch.observe(html, { attributes: true, attributeFilter: ['data-style'] });
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('resize', onChange);
    reduced.addEventListener('change', onChange);
    window.addEventListener('pagehide', stop, { once: true });
    timer = setInterval(() => { void refresh(); }, REFRESH_MS);
    void refresh();
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined' && window.location) start();

  return Object.freeze({ placement, cssBox, REFRESH_MS, SCALE });
});
