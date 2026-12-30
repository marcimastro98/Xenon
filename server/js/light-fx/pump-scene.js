'use strict';

// Lays the parts of pump-art.js on a canvas: what stays is drawn once and kept, and at each frame the
// light goes over it with a soft glow round it, as a camera sees light. Used by the first run
// (js/first-run/gear-picture.js) and the site (docs/pump-lights.js, a copy: tools/site-kits.mjs).
// One global: window.XenonPumpScene.
(() => {
  const HAZE = [4, 16];   // each made from the one before, so no edge shows as steps
  const HAZE_ALPHA = [0.16, 0.34];
  const sheet = () => document.createElement('canvas').getContext('2d');
  const wipe = (ctx) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); };

  /**
   * A scene of `parts` [{ art, spec }] on a canvas; frame(light) draws it with light(i) giving part
   * i's { colours, turn }.
   * @param {HTMLCanvasElement} canvas
   */
  function create(canvas) {
    const top = canvas.getContext('2d');
    const still = sheet();
    const light = sheet();
    const haze = HAZE.map(sheet);
    let parts = [];
    let scale = 1;
    return {
      // After the canvas is sized: the parts, and the scale from their units to its pixels.
      set(list, by) {
        parts = list;
        scale = by;
        for (const c of [still, light]) { c.canvas.width = canvas.width; c.canvas.height = canvas.height; c.setTransform(scale, 0, 0, scale, 0, 0); }
        haze.forEach((h, i) => { h.canvas.width = Math.max(1, Math.round(canvas.width / HAZE[i])); h.canvas.height = Math.max(1, Math.round(canvas.height / HAZE[i])); });
        for (const p of parts) p.art.body(still, p.spec);
      },
      frame(lit) {
        if (!canvas.width || !canvas.height) return;   // not laid out yet
        wipe(light);
        parts.forEach((p, i) => { const l = lit(i); if (l && p.art.light) p.art.light(light, p.spec, l.colours, l.turn); });
        top.setTransform(1, 0, 0, 1, 0, 0);
        top.clearRect(0, 0, canvas.width, canvas.height);
        top.drawImage(still.canvas, 0, 0);
        top.globalCompositeOperation = 'lighter';
        top.drawImage(light.canvas, 0, 0);
        top.globalCompositeOperation = 'source-over';
        // 'screen', not a sum: a glow over a lit face must not burn it white.
        top.globalCompositeOperation = 'screen';
        haze.forEach((h, i) => {
          wipe(h);
          h.imageSmoothingQuality = 'high';
          h.drawImage((i ? haze[i - 1] : light).canvas, 0, 0, h.canvas.width, h.canvas.height);
          top.globalAlpha = HAZE_ALPHA[i];
          top.drawImage(h.canvas, 0, 0, canvas.width, canvas.height);
        });
        top.globalAlpha = 1;
        top.globalCompositeOperation = 'source-over';
        top.setTransform(scale, 0, 0, scale, 0, 0);
        for (const p of parts) p.art.gloss?.(top, p.spec);
      },
    };
  }

  window.XenonPumpScene = Object.freeze({ create });
})();
