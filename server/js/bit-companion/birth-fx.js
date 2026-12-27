'use strict';
// What a new Bit's birth (birth.js) draws on one canvas over its stage, in half the engine's cells (shared/src/
// bit.js), as fine as what a Bit wears: its computer booting (light flickering, bar filling, three shakes, each harder), the screen
// flashing, the computer lit, its white shape changing row by row into the Bit's, its colours coming in
// with three twinkles, a small landing, and later its flight to its place. No player runs
// meanwhile: a player paused by a change around it starts its clip again from the top (27 Nov 2026).
(() => {
  const FINE = 2; // cells of a shape to one of Bit's, on a side
  const FLOOR = 11 * FINE; // bit.js FLOOR_Y: what stands on the floor is cut there
  const PIVOT = { x: 6 * FINE, y: FLOOR }; // bit.js PIVOT_X: a squash keeps the feet down
  const BAR = 6; // cells of the loading bar, as the clips' pcBar6
  const SHAKES = [[0.55, 0.25, 4], [0.72, 0.5, 5], [0.86, 0.75, 6]]; // share of the boot, how far (cells), steps
  const STEP_MS = 50; // one step of a shake
  const HOLD_MS = 700; // the hub is slow: the last shake again until it answers
  const FLICKER = [[90, 'pcFlash'], [150, null], [270, 'pcFlash']]; // the screen before it changes: ms each part ends
  const CHARGE_MS = 140; // the computer lit and still before it changes
  const RESHAPE_MS = 640;
  const RESHAPE_SPREAD = 0.3; // the top of a row's edges moves this share of the reshaping after its feet
  const SETTLE_MS = 320; // its colours come in from white
  const TWINKLES = [[-5, -3, 0], [5, -1, 0.25], [4, -6, 0.5]]; // cells from its middle, start (share)
  const BLOOM = 0.3; // the light around the computer when it is lit, of white
  const LAND = [[0, 1, 1], [90, 1.1, 0.86], [180, 0.96, 1.06], [260, 1, 1]]; // ms, sx, sy
  const FLY_MS = 640;
  const FLY_ARC = 0.18; // of the distance, upwards
  const WHITE = '#f4fbff';

  const X = () => window.Xenon?.bit;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  // A frame's rectangles (bit.js renderFrame) where they stand, moved and scaled with their layer.
  function* placed(frame) {
    for (const layer of frame.layers) {
      const t = layer.transform;
      for (const r of layer.rects) {
        const x = t ? t.dx + t.px + (r.x - t.px) * t.sx : r.x;
        const y = t ? t.dy + t.py + (r.y - t.py) * t.sy : r.y;
        yield { layer, r, x, y, w: r.w * (t ? t.sx : 1), h: r.h * (t ? t.sy : 1) };
      }
    }
  }

  // As half cells, the last one painted on top, cut at the floor. Its shadow, not a number of them tall, is none.
  const isCells = (r) => Number.isInteger(r.w * FINE) && Number.isInteger(r.h * FINE);
  function cellsOf(frame) {
    const at = new Map();
    for (const { layer, r, x, y, w, h } of placed(frame)) {
      if (!isCells(r)) continue;
      for (let cy = Math.round(y * FINE); cy < Math.round((y + h) * FINE); cy++) {
        if (layer.clipFloor && cy >= FLOOR) continue;
        for (let cx = Math.round(x * FINE); cx < Math.round((x + w) * FINE); cx++) at.set(`${cx},${cy}`, { x: cx, y: cy, c: r.fill, o: r.o ?? 1 });
      }
    }
    return [...at.values()];
  }

  // Its shadow on the floor, in Bit's cells, drawn as it is so nothing jumps when a player takes over.
  const flatsOf = (frame) => [...placed(frame)].filter((p) => !isCells(p.r)).map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, c: p.r.fill, o: p.r.o ?? 1 }));
  const shapeOf = (frame) => ({ cells: cellsOf(frame), flats: flatsOf(frame) });

  // The computer as a frame of the unborn Bit's own clip: its case, its light when on, its screen's parts.
  const shown = new Map();
  function computer(screen, on) {
    const key = `${screen.join()}|${on}`;
    if (!shown.has(key)) {
      const egg = X().clip('egg');
      const ex = ['pcCase', 'pcBase', 'pcScreen', 'pcSlot', ...(on ? ['pcLed'] : []), ...screen];
      shown.set(key, shapeOf(X().renderFrame({ ...egg, frames: [{ ...egg.frames[0], ex }] }, 0)));
    }
    return shown.get(key);
  }

  // The Bit standing still in its own look.
  const bitShape = (look) => { const idle = X().clip('idle'); return shapeOf(X().renderFrame(idle, X().stillIndex(idle), { look })); };

  // Where the engine's stage sits inside `el` (its SVG keeps the stage's proportions, centred).
  function viewOf(el) {
    const r = el.getBoundingClientRect();
    const S = X().STAGE;
    const k = Math.min(r.width / S.w, r.height / S.h);
    return { k, x: r.left + (r.width - S.w * k) / 2 - S.x * k, y: r.top + (r.height - S.h * k) / 2 - S.y * k };
  }

  function middle(cells) {
    const n = cells.length || 1;
    return { x: cells.reduce((s, c) => s + c.x, 0) / n + 0.5, y: cells.reduce((s, c) => s + c.y, 0) / n + 0.5 };
  }
  // A shape's rows, top first, each as its first and last cell.
  function rowsOf(cells) {
    const at = new Map();
    for (const c of cells) { const r = at.get(c.y); at.set(c.y, r ? [c.y, Math.min(r[1], c.x), Math.max(r[2], c.x)] : [c.y, c.x, c.x]); }
    return [...at.values()].sort((p, q) => p[0] - q[0]);
  }
  // One shape's rows becoming the other's: as many slots as the taller one has rows, each slot a row of
  // both, so neighbouring slots are never more than a cell apart and the shape never opens. The bottom
  // rows' edges move first.
  function reshape(from, to) {
    const [a, b] = [rowsOf(from), rowsOf(to)];
    const n = Math.max(a.length, b.length);
    return Array.from({ length: n }, (_, i) => ({ s: a[Math.floor((i * a.length) / n)], d: b[Math.floor((i * b.length) / n)], late: (1 - i / Math.max(1, n - 1)) * RESHAPE_SPREAD }));
  }

  function animate(ms, paint, signal) {
    return new Promise((resolve) => {
      const start = performance.now();
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const tick = (now) => {
        if (done) return;
        if (signal?.aborted) { finish(); return; }
        const t = clamp01((now - start) / ms);
        paint(t);
        if (t < 1) requestAnimationFrame(tick); else finish();
      };
      requestAnimationFrame(tick);
      setTimeout(finish, ms + 300); // a hidden page draws no frame: never wait on one
    });
  }

  /**
   * A canvas over the whole screen, in `host` (the stage), that draws the Bit where `figure` stands.
   * @param {HTMLElement} host
   * @param {HTMLElement} figure
   * @param {AbortSignal} signal
   */
  function start(host, figure, signal) {
    const canvas = document.createElement('canvas');
    canvas.className = 'bbirth-fx';
    canvas.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    const w = window.innerWidth || host.clientWidth;
    const h = window.innerHeight || host.clientHeight;
    canvas.width = Math.ceil(w * dpr);
    canvas.height = Math.ceil(h * dpr);
    const z = window.XenonPageZoom ? window.XenonPageZoom.screenPerLayoutPx() : 1; // the interface scale's CSS zoom (grid/page-zoom.js)
    canvas.style.setProperty('--bbirth-w', `${w / z}px`); // the window in layout px, drawn in the rects' screen px: one canvas pixel each
    canvas.style.setProperty('--bbirth-h', `${h / z}px`);
    const ctx = canvas.getContext?.('2d');
    if (!ctx || !X()) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    host.append(canvas);
    const clear = () => ctx.clearRect(0, 0, w, h);

    // A cell at (x, y) of a view, `sx`×`sy` cells big around its middle, snapped to whole pixels.
    function cell(v, x, y, c, o, sx = 1, sy = sx) {
      const k = v.k / FINE;
      const [cx, cy] = [v.x + (x + 0.5) * k, v.y + (y + 0.5) * k];
      const [x0, y0] = [Math.round(cx - (sx * k) / 2), Math.round(cy - (sy * k) / 2)];
      ctx.globalAlpha = o;
      ctx.fillStyle = c;
      ctx.fillRect(x0, y0, Math.max(1, Math.round(cx + (sx * k) / 2) - x0), Math.max(1, Math.round(cy + (sy * k) / 2) - y0));
    }
    const paint = (v, cells, dx = 0) => { for (const c of cells) cell(v, c.x + dx * FINE, c.y, c.c, c.o); };
    // A shadow as it is, at `o` of its own strength.
    function flats(v, list, o = 1, dx = 0) {
      for (const f of list) {
        const x0 = Math.round(v.x + (f.x + dx) * v.k);
        const y0 = Math.round(v.y + f.y * v.k);
        ctx.globalAlpha = f.o * o;
        ctx.fillStyle = f.c;
        ctx.fillRect(x0, y0, Math.max(1, Math.round(v.x + (f.x + dx + f.w) * v.k) - x0), Math.max(1, Math.round(v.y + (f.y + f.h) * v.k) - y0));
      }
    }
    const draw = (v, shape, dx = 0) => { flats(v, shape.flats, 1, dx); paint(v, shape.cells, dx); };
    // Light around a point of the stage, fading out at `r` of Bit's cells.
    function bloom(v, at, r, o) {
      const [cx, cy, R] = [v.x + (at.x * v.k) / FINE, v.y + (at.y * v.k) / FINE, r * v.k];
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, WHITE);
      g.addColorStop(1, 'rgba(244, 251, 255, 0)');
      ctx.globalAlpha = o;
      ctx.fillStyle = g;
      ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }

    // The boot at `t` ms: the prompt, the lines it types, then the bar, one of Bit's cells at a time.
    function bootFrame(v, t, ms, dx) {
      const typing = t < ms * 0.2;
      const screen = typing ? ['pcPrompt', ...(Math.floor(t / 250) % 2 ? [] : ['pcCursor'])]
        : ['pcText1', ...(t > ms * 0.35 ? ['pcText2'] : []), ...(t > ms * 0.45 ? ['pcTrack'] : [])];
      const on = Math.floor(t / 160) % 4 !== 3; // its light flickers as it works
      clear();
      draw(v, computer(screen, on), dx);
      const bar = Math.min(BAR, Math.floor(clamp01((t - ms * 0.45) / (ms * 0.42)) * (BAR + 1)));
      const accent = `rgb(${X().rgb(X().clip('egg').tint)})`;
      for (let i = 0; i < bar; i++) cell(v, (3 + i + dx) * FINE + 0.5, 3 * FINE + 0.5, accent, 1, FINE);
    }

    // How far it is shaken at `t`: three shakes, each harder, then still before the flash.
    function shakeAt(t, ms) {
      for (const [at, far, steps] of SHAKES) {
        const into = t - at * ms;
        if (into >= 0 && into < steps * STEP_MS) return (Math.floor(into / STEP_MS) % 2 ? 1 : -1) * far;
      }
      return 0;
    }

    /** Boots for `ms`, then shakes on until `ready` settles. */
    async function boot(ms, ready) {
      let settled = false;
      ready.then(() => { settled = true; }, () => { settled = true; });
      const v = viewOf(figure);
      await animate(ms, (p) => bootFrame(v, p * ms, ms, shakeAt(p * ms, ms)), signal);
      const [, far, steps] = SHAKES[1];
      while (!settled && !signal.aborted) {
        await animate(HOLD_MS, (p) => {
          const into = p * HOLD_MS;
          bootFrame(v, ms, ms, into < steps * STEP_MS ? (Math.floor(into / STEP_MS) % 2 ? 1 : -1) * far : 0);
        }, signal);
      }
    }

    /** The screen flashes white, goes dark, flashes again: the beat before it changes. */
    async function flash() {
      const [v, total] = [viewOf(figure), FLICKER[FLICKER.length - 1][0]];
      await animate(total, (p) => {
        const [, part] = FLICKER.find(([end]) => p * total < end) || FLICKER[FLICKER.length - 1];
        clear();
        draw(v, computer(part ? [part] : [], true));
      }, signal);
    }

    // A twinkle: a dot, then a small cross, then a dot again, as `u` goes from 0 to 1.
    function twinkle(v, x, y, u) {
      if (u <= 0 || u >= 1) return;
      cell(v, x, y, WHITE, 1);
      if (u < 0.25 || u > 0.75) return;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) cell(v, x + dx, y + dy, WHITE, 1);
    }

    /** The computer, lit, changes shape into the Bit and takes its colours; resolves with the Bit's shape. */
    async function morph(look) {
      const v = viewOf(figure);
      const from = computer(['pcFlash'], true);
      const to = bitShape(look);
      const rows = reshape(from.cells, to.cells);
      const [lit, m] = [middle(from.cells), middle(to.cells)];
      const total = CHARGE_MS + RESHAPE_MS + SETTLE_MS;
      await animate(total, (p) => {
        const e = p * total;
        clear();
        const r = clamp01((e - CHARGE_MS) / RESHAPE_MS);
        if (r < 1) {
          bloom(v, lit, 9, BLOOM * (1 - r));
          flats(v, from.flats, 1 - r);
          flats(v, to.flats, r);
          const ty = easeInOut(r); // one pace for every row's height, so the rows never part
          for (const { s: a, d: b, late } of rows) {
            const tx = easeInOut(clamp01((r - late) / (1 - RESHAPE_SPREAD)));
            const y = Math.round(lerp(a[0], b[0], ty));
            const x1 = Math.round(lerp(a[2], b[2], tx));
            for (let x = Math.round(lerp(a[1], b[1], tx)); x <= x1; x++) cell(v, x, y, WHITE, 1);
          }
          return;
        }
        const s = (e - CHARGE_MS - RESHAPE_MS) / SETTLE_MS;
        draw(v, to);
        for (const c of to.cells) cell(v, c.x, c.y, WHITE, 1 - easeOut(s)); // its colours under the white
        for (const [dx, dy, at] of TWINKLES) twinkle(v, m.x - 0.5 + dx * FINE, m.y - 0.5 + dy * FINE, (s - at) / 0.5);
      }, signal);
      return to;
    }

    /** A small landing: it squashes on its feet and springs back once. */
    async function land(shape) {
      const v = viewOf(figure);
      const total = LAND[LAND.length - 1][0];
      await animate(total, (p) => {
        const e = p * total;
        const i = Math.max(0, LAND.findIndex(([ms]) => ms > e) - 1);
        const [[m0, sx0, sy0], [m1, sx1, sy1]] = [LAND[i], LAND[Math.min(i + 1, LAND.length - 1)]];
        const t = m1 > m0 ? (e - m0) / (m1 - m0) : 1;
        const [sx, sy] = [lerp(sx0, sx1, t), lerp(sy0, sy1, t)];
        clear();
        flats(v, shape.flats);
        for (const c of shape.cells) cell(v, PIVOT.x + (c.x + 0.5 - PIVOT.x) * sx - 0.5, PIVOT.y + (c.y + 0.5 - PIVOT.y) * sy - 0.5, c.c, c.o, sx, sy);
      }, signal);
    }

    /** It flies from its stage to `target` (where it lives now), getting smaller on the way. */
    async function fly(shape, target) {
      const a = viewOf(figure);
      const b = viewOf(target);
      const lift = Math.hypot(b.x - a.x, b.y - a.y) * FLY_ARC;
      await animate(FLY_MS, (p) => {
        const t = easeInOut(p);
        const v = { k: lerp(a.k, b.k, t), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) - Math.sin(Math.PI * t) * lift };
        clear();
        paint(v, shape.cells);
      }, signal);
      clear();
    }

    return { boot, flash, morph, land, fly, clear, stop: () => canvas.remove() };
  }

  window.BitBirthFx = Object.freeze({ start, cellsOf, reshape, bitCells: (look) => bitShape(look).cells });
})();
