// How the pump heads and the PC's lights look on the site's pump and lights scene
// (docs/pump-lights.js): drawing only. Every part draws its body on `c.body` and the light it
// gives on `c.light`, both scaled to the scene's units; the scene lays the light over the bodies
// and blooms it, as a camera sees light. The shapes follow the makers' own pictures: CORSAIR's
// iCUE LINK LCD cap is a rounded square round a round screen, lit by a band round the screen;
// NZXT's Kraken Elite is a round screen to the edge
// of a round cap with a thin ring of light; the Kraken Plus (2024) is a round cap with a small
// square screen. One global: window.XenonPumpArt.
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const rgba = (c, a) => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${a})`;
  const average = (list) => list.reduce((a, c) => ({ r: a.r + c.r / list.length, g: a.g + c.g / list.length, b: a.b + c.b / list.length }), { r: 0, g: 0, b: 0 });

  // The colours of a ring of LEDs as one smooth band round (x, y), starting at the top.
  function around(ctx, x, y, colours, alpha = 1) {
    const g = ctx.createConicGradient(-Math.PI / 2, x, y);
    colours.forEach((c, i) => g.addColorStop(i / colours.length, rgba(c, alpha)));
    g.addColorStop(1, rgba(colours[0], alpha));
    return g;
  }

  // The colours of a row of LEDs as one smooth line from (x0, y0) to (x1, y1).
  function along(ctx, x0, y0, x1, y1, colours, alpha = 1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    colours.forEach((c, i) => g.addColorStop(colours.length > 1 ? i / (colours.length - 1) : 0, rgba(c, alpha)));
    return g;
  }

  // Light on the case round a lit part: a soft pool of its average colour.
  function pool(ctx, colours, x, y, radius, strength) {
    if (!colours.length || strength <= 0) return;
    const c = average(colours);
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, rgba(c, strength));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // A band of light under a diffuser, between two outlines (filled even-odd): its colour, and a
  // whiter core along its middle, where the LEDs sit.
  function band(ctx, outline, paint, width) {
    ctx.fillStyle = paint;
    ctx.beginPath(); outline.outer(ctx); outline.inner(ctx); ctx.fill('evenodd');
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = width * 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); outline.middle(ctx); ctx.stroke();
    ctx.restore();
  }

  const circle = (x, y, r) => (ctx) => ctx.arc(x, y, r, 0, TAU);
  const rounded = (x, y, halfW, halfH, corner) => (ctx) => ctx.roundRect(x - halfW, y - halfH, halfW * 2, halfH * 2, corner);
  const none = () => {};

  // Dark anodised metal lit from above, with a fine bright edge.
  function metal(ctx, path, top, bottom) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#2b3136');
    g.addColorStop(0.45, '#15191c');
    g.addColorStop(1, '#0a0c0d');
    ctx.fillStyle = g;
    ctx.beginPath(); path(ctx); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.09)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); path(ctx); ctx.stroke();
  }

  // The shadow a head casts on the floor it stands on.
  function shadow(ctx, x, ground, half) {
    const g = ctx.createRadialGradient(x, ground, 0, x, ground, half * 1.25);
    g.addColorStop(0, 'rgba(0,0,0,.6)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, ground, half * 1.25, half * 0.14, 0, 0, TAU); ctx.fill();
  }

  // ── The heads. Each takes its centre and its sizes in scene units. ─────
  // CORSAIR iCUE LINK LCD: a rounded square cap, the light in a band round the round screen.
  function corsairLink(c, h, ring) {
    shadow(c.body, h.x, h.y + h.half, h.half);
    metal(c.body, rounded(h.x, h.y, h.half, h.half, h.half * 0.46), h.y - h.half, h.y + h.half);
    const inner = h.screen + h.half * 0.035;
    const outer = h.half * 0.9;
    pool(c.light, ring, h.x, h.y, h.half * 2.4, 0.12);
    band(c.light, {
      outer: rounded(h.x, h.y, outer, outer, outer * 0.5), inner: circle(h.x, h.y, inner),
      middle: circle(h.x, h.y, inner + (outer - inner) * 0.35),
    }, around(c.light, h.x, h.y, ring, 0.82), outer - inner);
  }

  // NZXT Kraken Elite: a round screen to the edge of a round cap, a thin ring of light round it,
  // which NZXT CAM keeps: drawn a steady soft white, as Xenon does not light it.
  function krakenElite(c, h) {
    shadow(c.body, h.x, h.y + h.half, h.half);
    metal(c.body, circle(h.x, h.y, h.half), h.y - h.half, h.y + h.half);
    c.body.fillStyle = '#000';
    c.body.beginPath(); c.body.arc(h.x, h.y, h.half * 0.9, 0, TAU); c.body.fill();
    const inner = h.half * 0.925;
    const outer = h.half * 0.95;
    band(c.light, { outer: circle(h.x, h.y, outer), inner: circle(h.x, h.y, inner), middle: circle(h.x, h.y, (inner + outer) / 2) },
      'rgba(190,198,214,.4)', outer - inner);
  }

  // NZXT Kraken Plus (2024): a round cap with a small square screen.
  function krakenPlus(c, h) {
    shadow(c.body, h.x, h.y + h.half, h.half);
    metal(c.body, circle(h.x, h.y, h.half), h.y - h.half, h.y + h.half);
    c.body.fillStyle = '#000';
    c.body.beginPath(); c.body.roundRect(h.x - h.screen - 4, h.y - h.screen - 4, h.screen * 2 + 8, h.screen * 2 + 8, 6); c.body.fill();
  }

  // ── The PC's other lights ──────────────────────────────────────────────
  // A fan lit from its hub, as RGB fans are: the light runs out along translucent blades, bright
  // near the hub and fading to their tips; between them the dark of the case shows through.
  function fan(c, f, colours, turn) {
    const r = f.r;
    const open = r * 0.92;
    metal(c.body, rounded(f.x, f.y, r, r, r * 0.14), f.y - r, f.y + r);
    c.body.fillStyle = '#050607';
    c.body.beginPath(); c.body.arc(f.x, f.y, open, 0, TAU); c.body.fill();
    c.body.fillStyle = '#0c0e10';
    c.body.beginPath(); c.body.arc(f.x, f.y, r * 0.27, 0, TAU); c.body.fill();
    const L = c.light;
    pool(L, colours, f.x, f.y, r * 1.6, 0.08);
    L.save();
    L.beginPath();
    for (let b = 0; b < BLADES; b++) blade(L, f.x, f.y, r * 0.3, open, turn + (b / BLADES) * TAU);
    L.clip();
    L.fillStyle = around(L, f.x, f.y, colours, 0.7);
    L.fillRect(f.x - open, f.y - open, open * 2, open * 2);
    const fade = L.createRadialGradient(f.x, f.y, r * 0.3, f.x, f.y, open);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,.9)');
    L.globalCompositeOperation = 'source-atop';
    L.fillStyle = fade;
    L.fillRect(f.x - open, f.y - open, open * 2, open * 2);
    L.restore();
    // The ring of LEDs round the hub, under its diffuser, and the dark hub inside it.
    L.fillStyle = around(L, f.x, f.y, colours, 0.9);
    L.beginPath(); L.arc(f.x, f.y, r * 0.33, 0, TAU); L.arc(f.x, f.y, r * 0.285, 0, TAU); L.fill('evenodd');
  }

  // One fan blade seen from the front: from the hub to the rim, swept back as it widens.
  const BLADES = 9;
  const SWEEP = 0.55;
  const WIDTH = 0.5;
  function blade(ctx, x, y, from, to, a) {
    const at = (radius, angle) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    const mid = (from + to) / 2;
    ctx.moveTo(...at(from, a));
    ctx.quadraticCurveTo(...at(mid, a + SWEEP * 0.25), ...at(to, a + SWEEP));
    ctx.arc(x, y, to, a + SWEEP, a + SWEEP + WIDTH);
    ctx.quadraticCurveTo(...at(mid, a + SWEEP * 0.55 + WIDTH * 0.7), ...at(from, a + WIDTH * 0.55));
    ctx.arc(x, y, from, a + WIDTH * 0.55, a, true);
  }

  // A stick of RAM seen through the side glass: its lit top, a bar of light along its length.
  function ram(c, s, colours) {
    const half = s.w / 2;
    metal(c.body, rounded(s.x, (s.top + s.bottom) / 2, half + 6, (s.bottom - s.top) / 2 + 14, 4), s.top, s.bottom);
    pool(c.light, colours, s.x, (s.top + s.bottom) / 2, (s.bottom - s.top) * 0.5, 0.06);
    band(c.light, {
      outer: rounded(s.x, (s.top + s.bottom) / 2, half, (s.bottom - s.top) / 2, 2), inner: none,
      middle: (ctx) => { ctx.moveTo(s.x, s.top + 3); ctx.lineTo(s.x, s.bottom - 3); },
    }, along(c.light, s.x, s.top, s.x, s.bottom, colours, 0.9), s.w);
  }

  // A strip under a diffuser: one line of light.
  function strip(c, s, colours) {
    const half = s.w / 2;
    band(c.light, {
      outer: (ctx) => ctx.roundRect(s.x0, s.y - half, s.x1 - s.x0, s.w, half), inner: none,
      middle: (ctx) => { ctx.moveTo(s.x0 + half, s.y); ctx.lineTo(s.x1 - half, s.y); },
    }, along(c.light, s.x0, s.y, s.x1, s.y, colours), s.w);
  }

  // ── Light as a camera sees it ─────────────────────────────────────────
  // The light is drawn apart from the bodies, then laid over them crisp and twice more from
  // smaller copies stretched back: the soft glow round every light (a bloom).
  const HAZE = [6, 20];
  const HAZE_ALPHA = [0.6, 0.5];
  const wipe = (ctx) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); };

  function bloom(canvas) {
    const body = canvas.getContext('2d');
    const light = document.createElement('canvas').getContext('2d');
    const haze = HAZE.map(() => document.createElement('canvas').getContext('2d'));
    return {
      body, light,
      // After the canvas is sized: the scale from the scene's units to its pixels.
      size(scale) {
        light.canvas.width = canvas.width;
        light.canvas.height = canvas.height;
        body.setTransform(scale, 0, 0, scale, 0, 0);
        light.setTransform(scale, 0, 0, scale, 0, 0);
        haze.forEach((h, i) => {
          h.canvas.width = Math.max(1, Math.round(canvas.width / HAZE[i]));
          h.canvas.height = Math.max(1, Math.round(canvas.height / HAZE[i]));
        });
      },
      clear() { wipe(body); wipe(light); },
      // The light drawn since the last call, over what is drawn so far.
      shine() {
        // A canvas with no size yet (the stage not laid out) cannot be drawn from.
        if (!canvas.width || !canvas.height) return;
        body.save();
        body.setTransform(1, 0, 0, 1, 0, 0);
        body.globalCompositeOperation = 'lighter';
        body.drawImage(light.canvas, 0, 0);
        haze.forEach((h, i) => {
          wipe(h);
          h.drawImage(light.canvas, 0, 0, h.canvas.width, h.canvas.height);
          body.globalAlpha = HAZE_ALPHA[i];
          body.drawImage(h.canvas, 0, 0, canvas.width, canvas.height);
        });
        body.restore();
        wipe(light);
      },
    };
  }

  window.XenonPumpArt = Object.freeze({ bloom, corsairLink, krakenElite, krakenPlus, fan, ram, strip });
})();
