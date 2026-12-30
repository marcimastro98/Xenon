'use strict';

// How a pump, a fan, memory, tubes and strips are drawn, lit, wherever Xenon shows them: the first
// run and Bit's card (js/first-run/gear-picture.js) and the site (docs/pump-art.js is a copy,
// tools/site-kits.mjs). Drawn after the makers' own product photos: CORSAIR's LCD cap is a dark
// rounded square whose whole face is one milky diffuser, whitest against the round screen; an RGB
// fan is a frosted disc in a square frame, bright at the hub; the tubes are braided. No maker's
// mark is drawn.
// Every part is { body, light, gloss? }, laid on a canvas by pump-scene.js: the body is drawn once
// and kept, the light at each frame. One global: window.XenonPumpArt.
(() => {
  const TAU = Math.PI * 2;
  const rgba = (c, a) => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${a})`;
  const average = (list) => list.reduce((a, c) => ({ r: a.r + c.r / list.length, g: a.g + c.g / list.length, b: a.b + c.b / list.length }), { r: 0, g: 0, b: 0 });
  // A diffuser is white plastic: the colour behind it comes out a little milky.
  const milky = (c, by) => ({ r: c.r + (255 - c.r) * by * (c.r + c.g + c.b) / 420, g: c.g + (255 - c.g) * by * (c.r + c.g + c.b) / 420, b: c.b + (255 - c.b) * by * (c.r + c.g + c.b) / 420 });

  const circle = (x, y, r) => (ctx) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); };
  const box = (x, y, w, h, corner) => (ctx) => ctx.roundRect(x - w / 2, y - h / 2, w, h, corner);

  function fill(ctx, paint, ...paths) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    for (const p of paths) p(ctx);
    ctx.fill('evenodd');
  }
  function line(ctx, paint, width, path) {
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.beginPath();
    path(ctx);
    ctx.stroke();
  }
  function down(ctx, y0, y1, ...stops) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    stops.forEach((c, i) => { g.addColorStop(i / (stops.length - 1), c); });
    return g;
  }
  // stops: [share of the radius, colour]
  function out(ctx, x, y, r, stops) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, c] of stops) g.addColorStop(at, c);
    return g;
  }
  // The colours of a ring of LEDs as one smooth turn round (x, y), starting at the top.
  function around(ctx, x, y, colours, alpha, milk) {
    const g = ctx.createConicGradient(-Math.PI / 2, x, y);
    colours.forEach((c, i) => { g.addColorStop(i / colours.length, rgba(milky(c, milk), alpha)); });
    g.addColorStop(1, rgba(milky(colours[0], milk), alpha));
    return g;
  }
  function along(ctx, x0, y0, x1, y1, colours, alpha, milk) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    colours.forEach((c, i) => { g.addColorStop(colours.length > 1 ? i / (colours.length - 1) : 0, rgba(milky(c, milk), alpha)); });
    return g;
  }
  // Light spilt on what stands round a lit part.
  function pool(ctx, colours, x, y, radius, strength) {
    if (!colours.length) return;
    const c = average(colours);
    ctx.fillStyle = out(ctx, x, y, radius, [[0, rgba(c, strength)], [0.5, rgba(c, strength * 0.4)], [1, rgba(c, 0)]]);
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function screw(ctx, x, y, r) {
    fill(ctx, '#08090b', circle(x, y, r * 1.25));
    fill(ctx, down(ctx, y - r, y + r, '#5b5f67', '#24262b'), circle(x, y, r));
    ctx.save();
    ctx.lineCap = 'round';
    line(ctx, '#0b0c0e', r * 0.3, (c) => { c.moveTo(x - r * 0.42, y - r * 0.42); c.lineTo(x + r * 0.42, y + r * 0.42); c.moveTo(x + r * 0.42, y - r * 0.42); c.lineTo(x - r * 0.42, y + r * 0.42); });
    ctx.restore();
  }
  // The steel arms that hold a cooler on its socket, one to each corner, with its screw.
  function arms(ctx, h) {
    for (const turn of [1, 3, 5, 7]) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate((turn * Math.PI) / 4);
      const reach = h.half * 1.42;
      fill(ctx, down(ctx, -h.half * 0.13, h.half * 0.13, '#4a4d54', '#23252a'), (c) => c.roundRect(0, -h.half * 0.13, reach, h.half * 0.26, h.half * 0.06));
      screw(ctx, reach - h.half * 0.15, 0, h.half * 0.085);
      ctx.restore();
    }
  }
  // The threaded collars the tubes leave a cap from, on its right side.
  function fittings(ctx, h) {
    for (const dy of [-0.3, 0.3]) {
      const x = h.x + h.half * 1.06;
      const y = h.y + h.half * dy;
      fill(ctx, down(ctx, y - h.half * 0.17, y + h.half * 0.17, '#1b1c20', '#6b6f78', '#2a2c31', '#0c0d0f'), box(x, y, h.half * 0.3, h.half * 0.32, h.half * 0.04));
      for (let i = -2; i <= 2; i++) line(ctx, 'rgba(0,0,0,.45)', h.half * 0.012, (c) => { c.moveTo(x + i * h.half * 0.045, y - h.half * 0.15); c.lineTo(x + i * h.half * 0.045, y + h.half * 0.15); });
    }
  }
  function drop(ctx, h, path) {
    ctx.save();
    Object.assign(ctx, { shadowColor: 'rgba(0,0,0,.75)', shadowBlur: h.half * 0.4, shadowOffsetY: h.half * 0.14 });
    fill(ctx, '#0a0a0c', path);
    ctx.restore();
  }

  // ── The heads: { x, y, half, screen, bare? }, `bare` without arms and fittings. ──────────
  const corsairLink = {
    body(ctx, h) {
      if (!h.bare) { arms(ctx, h); fittings(ctx, h); }
      const cap = box(h.x, h.y, h.half * 2, h.half * 2, h.half * 0.56);
      drop(ctx, h, cap);
      fill(ctx, down(ctx, h.y - h.half, h.y + h.half, '#3a3b40', '#17181b', '#0b0b0d'), cap);
      line(ctx, 'rgba(255,255,255,.16)', h.half * 0.012, box(h.x, h.y, h.half * 1.98, h.half * 1.98, h.half * 0.55));
      line(ctx, 'rgba(0,0,0,.8)', h.half * 0.02, box(h.x, h.y, h.half * 1.9, h.half * 1.9, h.half * 0.52));
      fill(ctx, '#1c1c20', box(h.x, h.y, h.half * 1.87, h.half * 1.87, h.half * 0.51));
      fill(ctx, '#020203', circle(h.x, h.y, h.screen * 1.03));
    },
    light(ctx, h, colours) {
      const face = h.half * 1.87;
      const rim = h.screen * 1.035;
      pool(ctx, colours, h.x, h.y, h.half * 2.2, 0.2);
      // The body's edge takes the colour beside it.
      line(ctx, around(ctx, h.x, h.y, colours, 0.4, 0), h.half * 0.035, box(h.x, h.y, h.half * 1.95, h.half * 1.95, h.half * 0.54));
      const diffuser = [box(h.x, h.y, face, face, h.half * 0.51), circle(h.x, h.y, rim)];
      fill(ctx, around(ctx, h.x, h.y, colours, 0.94, 0.07), ...diffuser);
      // The LEDs sit against the screen: whitest there, and gone within a finger's width.
      fill(ctx, out(ctx, h.x, h.y, h.half, [[0, 'rgba(255,255,255,0)'], [rim / h.half, 'rgba(255,255,255,.42)'], [Math.min(0.97, rim / h.half + 0.035), 'rgba(255,255,255,.14)'], [Math.min(0.99, rim / h.half + 0.12), 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]), ...diffuser);
      line(ctx, 'rgba(255,255,255,.6)', h.half * 0.014, circle(h.x, h.y, rim + h.half * 0.01));
    },
    // Over the light: the shade the face falls into at its edge, and the gloss of its corners.
    gloss(ctx, h) {
      const face = box(h.x, h.y, h.half * 1.87, h.half * 1.87, h.half * 0.51);
      ctx.save();
      ctx.beginPath(); face(ctx); circle(h.x, h.y, h.screen * 1.05)(ctx); ctx.clip('evenodd');
      for (let i = 1; i <= 14; i++) line(ctx, 'rgba(20,4,16,.028)', h.half * 0.02 * i, face);
      ctx.lineCap = 'round';
      const at = h.half * 0.51 * 0.78;
      for (const [cx, cy, from] of [[-1, -1, Math.PI], [1, -1, -Math.PI / 2]]) {
        line(ctx, 'rgba(255,255,255,.16)', h.half * 0.03, (c) => c.arc(h.x + cx * (h.half * 0.935 - h.half * 0.51), h.y + cy * (h.half * 0.935 - h.half * 0.51), at, from + 0.22, from + Math.PI / 2 - 0.22));
      }
      ctx.restore();
      fill(ctx, '#020203', circle(h.x, h.y, h.screen * 1.015));
    },
  };

  // NZXT's heads: a round machined cap; NZXT CAM keeps the Elite's thin ring, drawn a steady soft
  // white, as Xenon does not light it.
  function roundCap(ctx, h) {
    if (!h.bare) { arms(ctx, h); fittings(ctx, h); }
    const cap = circle(h.x, h.y, h.half);
    drop(ctx, h, cap);
    fill(ctx, down(ctx, h.y - h.half, h.y + h.half, '#54575e', '#1d1f23', '#0c0d0f'), cap);
    fill(ctx, down(ctx, h.y - h.half, h.y + h.half, '#26282d', '#131417', '#1f2126'), circle(h.x, h.y, h.half * 0.965));
  }
  const krakenElite = {
    body(ctx, h) {
      roundCap(ctx, h);
      fill(ctx, '#020203', circle(h.x, h.y, h.half * 0.9));
    },
    light(ctx, h) {
      for (const [w, a] of [[0.022, 0.55], [0.008, 0.35]]) line(ctx, `rgba(224,230,244,${a})`, h.half * w, circle(h.x, h.y, h.half * 0.93));
    },
  };
  const krakenPlus = {
    body(ctx, h) {
      roundCap(ctx, h);
      fill(ctx, out(ctx, h.x, h.y - h.half * 0.5, h.half * 1.5, [[0, 'rgba(255,255,255,.1)'], [0.6, 'rgba(255,255,255,.02)'], [1, 'rgba(255,255,255,0)']]), circle(h.x, h.y, h.half * 0.93));
      fill(ctx, '#020203', circle(h.x, h.y, h.half * 0.66));
      line(ctx, 'rgba(255,255,255,.1)', h.half * 0.012, circle(h.x, h.y, h.half * 0.66));
    },
    light() {},
  };

  // ── Fans: { x, y, r }, r half the side of the frame. ─────────────────────────────────────
  const BLADES = 7;
  const HUB = 0.34;
  const OPEN = 0.93;
  // One blade from the front, wide and swept, its tip along the ring.
  function blade(ctx, x, y, from, to, a) {
    const at = (radius, angle) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    ctx.moveTo(...at(from, a));
    ctx.bezierCurveTo(...at(from + (to - from) * 0.35, a - 0.02), ...at(from + (to - from) * 0.75, a + 0.16), ...at(to, a + 0.5));
    ctx.arc(x, y, to, a + 0.5, a + 1.16);
    ctx.bezierCurveTo(...at(from + (to - from) * 0.7, a + 0.86), ...at(from + (to - from) * 0.3, a + 0.66), ...at(from, a + 0.62));
    ctx.closePath();
  }
  const fan = {
    body(ctx, f) {
      const r = f.r;
      const frame = box(f.x, f.y, r * 2, r * 2, r * 0.13);
      fill(ctx, down(ctx, f.y - r, f.y + r, '#3b3d43', '#212327', '#17181b'), frame);
      line(ctx, 'rgba(255,255,255,.1)', r * 0.012, box(f.x, f.y, r * 1.985, r * 1.985, r * 0.125));
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        // The pocket moulded in each corner, then the screw.
        fill(ctx, '#0d0e10', (c) => {
          c.moveTo(f.x + sx * r * 0.93, f.y + sy * r * 0.62);
          c.quadraticCurveTo(f.x + sx * r * 0.83, f.y + sy * r * 0.83, f.x + sx * r * 0.62, f.y + sy * r * 0.93);
          c.lineTo(f.x + sx * r * 0.93, f.y + sy * r * 0.93);
          c.closePath();
        });
        fill(ctx, '#2c2e33', circle(f.x + sx * r * 0.85, f.y + sy * r * 0.85, r * 0.105));
        screw(ctx, f.x + sx * r * 0.85, f.y + sy * r * 0.85, r * 0.06);
      }
      fill(ctx, '#050506', circle(f.x, f.y, r * OPEN));
      line(ctx, 'rgba(0,0,0,.9)', r * 0.03, circle(f.x, f.y, r * OPEN));
    },
    // No colours: a fan without lights, grey blades turning.
    light(ctx, f, colours, turn = 0) {
      const r = f.r;
      const lit = !!colours?.length;
      const disc = r * (OPEN - 0.015);
      const blades = (c) => { for (let b = 0; b < BLADES; b++) blade(c, f.x, f.y, r * HUB, disc, turn + (b / BLADES) * TAU); };
      if (lit) {
        pool(ctx, colours, f.x, f.y, r * 1.7, 0.16);
        // The frosted blades glow, and so does the blur between them.
        fill(ctx, around(ctx, f.x, f.y, colours, 0.86, 0.03), circle(f.x, f.y, disc));
        fill(ctx, around(ctx, f.x, f.y, colours, 0.62, 0.12), blades);
        fill(ctx, out(ctx, f.x, f.y, disc, [[0, 'rgba(255,255,255,.95)'], [HUB, 'rgba(255,255,255,.72)'], [HUB + 0.07, 'rgba(255,255,255,.26)'], [HUB + 0.24, 'rgba(255,255,255,.03)'], [0.8, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]), circle(f.x, f.y, disc));
        line(ctx, around(ctx, f.x, f.y, colours, 0.7, 0.3), r * 0.022, circle(f.x, f.y, disc - r * 0.015));
      } else {
        fill(ctx, 'rgba(120,126,140,.1)', circle(f.x, f.y, disc));
        fill(ctx, 'rgba(150,157,172,.34)', blades);
      }
    },
    gloss(ctx, f) {
      const r = f.r;
      fill(ctx, out(ctx, f.x, f.y, r * OPEN, [[0, 'rgba(0,0,0,0)'], [0.72, 'rgba(0,0,0,0)'], [1, 'rgba(10,2,12,.34)']]), circle(f.x, f.y, r * OPEN));
      // The motor's cap: knurled, grey.
      fill(ctx, down(ctx, f.y - r * HUB, f.y + r * HUB, '#66686f', '#3b3d43', '#2a2c31'), circle(f.x, f.y, r * HUB * 0.93));
      for (let i = 1; i <= 5; i++) line(ctx, i % 2 ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.07)', r * 0.012, circle(f.x, f.y, r * HUB * (0.93 - i * 0.11)));
      fill(ctx, 'rgba(18,19,22,.55)', circle(f.x, f.y, r * HUB * 0.38));
    },
  };

  // ── The rest of the PC ───────────────────────────────────────────────────────────────────
  // A stick of memory standing on the board: { x, top, bottom, w }, its lit bar the whole edge.
  const ram = {
    body(ctx, s) {
      const h = s.bottom - s.top;
      const mid = (s.top + s.bottom) / 2;
      fill(ctx, '#08090a', box(s.x, mid, s.w * 2.5, h + s.w * 3.4, s.w * 0.3));
      const g = ctx.createLinearGradient(s.x - s.w * 1.1, 0, s.x + s.w * 1.1, 0);
      ['#17181b', '#4a4d54', '#222428', '#101114'].forEach((c, i) => { g.addColorStop([0, 0.16, 0.34, 1][i], c); });
      fill(ctx, g, box(s.x, mid, s.w * 2.2, h + s.w * 2.2, s.w * 0.25));
      fill(ctx, '#0b0c0e', box(s.x, mid, s.w * 1.2, h + s.w * 0.4, s.w * 0.5));
    },
    light(ctx, s, colours) {
      const mid = (s.top + s.bottom) / 2;
      const h = s.bottom - s.top;
      for (let k = 11; k > 2; k -= 0.6) fill(ctx, along(ctx, 0, s.top, 0, s.bottom, colours, 0.0032 * (12 - k), 0), box(s.x, mid, s.w * k, h + s.w * k * 0.6, s.w * k * 0.5));
      fill(ctx, along(ctx, 0, s.top, 0, s.bottom, colours, 0.92, 0.08), box(s.x, mid, s.w, h, s.w * 0.45));
      fill(ctx, 'rgba(255,255,255,.16)', box(s.x, mid, s.w * 0.36, h - s.w, s.w * 0.18));
    },
  };
  // A strip under its diffuser: { x0, x1, y, w }.
  const strip = {
    body(ctx, s) { fill(ctx, down(ctx, s.y - s.w, s.y + s.w, '#2f3136', '#121316'), box((s.x0 + s.x1) / 2, s.y, s.x1 - s.x0 + s.w, s.w * 1.9, s.w * 0.7)); },
    light(ctx, s, colours) {
      const mid = (s.x0 + s.x1) / 2;
      const long = s.x1 - s.x0;
      fill(ctx, along(ctx, s.x0, 0, s.x1, 0, colours, 0.92, 0.08), box(mid, s.y, long, s.w, s.w / 2));
      fill(ctx, 'rgba(255,255,255,.18)', box(mid, s.y, long - s.w, s.w * 0.34, s.w * 0.17));
    },
  };

  // A braided tube through `points` ([x, y], a cubic each three after the first), `w` thick.
  const tube = {
    body(ctx, t) {
      const run = (c) => { c.moveTo(...t.points[0]); for (let i = 1; i + 2 < t.points.length; i += 3) c.bezierCurveTo(...t.points[i], ...t.points[i + 1], ...t.points[i + 2]); };
      ctx.save();
      ctx.lineJoin = 'round';
      Object.assign(ctx, { shadowColor: 'rgba(0,0,0,.7)', shadowBlur: t.w * 0.7, shadowOffsetY: t.w * 0.3 });
      line(ctx, '#0c0d0f', t.w, run);
      ctx.restore();
      for (const [w, c] of [[0.86, '#1a1b1f'], [0.6, '#26282d'], [0.34, '#34363c'], [0.12, '#454850']]) line(ctx, c, t.w * w, run);
      // The braid: two sets of threads crossing, step by step along the tube.
      const steps = Math.max(8, Math.round(length(t.points) / (t.w * 0.17)));
      for (let i = 0; i < steps; i++) {
        const [x, y, a] = at(t.points, i / steps);
        ctx.save();
        ctx.translate(x, y); ctx.rotate(a);
        for (const lean of [-1, 1]) line(ctx, lean > 0 ? 'rgba(255,255,255,.11)' : 'rgba(0,0,0,.42)', t.w * 0.05, (c) => { c.moveTo(-lean * t.w * 0.22, -t.w * 0.45); c.lineTo(lean * t.w * 0.22, t.w * 0.45); });
        ctx.restore();
      }
    },
  };
  function at(points, share) {
    const parts = (points.length - 1) / 3;
    const n = Math.min(parts - 1, Math.floor(share * parts));
    const u = share * parts - n;
    const [a, b, c, d] = points.slice(n * 3, n * 3 + 4);
    const v = 1 - u;
    const of = (k) => v * v * v * a[k] + 3 * v * v * u * b[k] + 3 * v * u * u * c[k] + u * u * u * d[k];
    const to = (k) => v * v * (b[k] - a[k]) + 2 * v * u * (c[k] - b[k]) + u * u * (d[k] - c[k]);
    return [of(0), of(1), Math.atan2(to(1), to(0))];
  }
  function length(points) {
    let sum = 0;
    let [x, y] = points[0];
    for (let i = 1; i <= 24; i++) { const p = at(points, i / 24 - 1e-9); sum += Math.hypot(p[0] - x, p[1] - y); [x, y] = p; }
    return sum;
  }

  window.XenonPumpArt = Object.freeze({ corsairLink, krakenElite, krakenPlus, fan, ram, strip, tube });
})();
