'use strict';
// The crowd in the story of the year: one Bit for each one born in 2026, drawn on a canvas in the order
// they were born, left to right and top to bottom, so the person's own stands at its real number. The
// others are made-up looks from the same engine: nobody's Bit is shown to anyone. The crowd keeps clear
// of the words, makes room when the own Bit steps forward, and hops outwards from it like a wave.
(() => {
  const SEED = 'xenon-2026-crowd';
  const BOX = Object.freeze({ x: -1, y: -3, side: 14 }); // the cells a standing Bit fills, with some air
  const BODY = 11; // cells between one Bit and the next
  const FILL_MS = 3200; // from the first Bit to the last
  const POP_MS = 220;
  const PART_MS = 900;
  const STEP_MS = 1100; // the own Bit, from its place in the crowd to the front
  const HOP_MS = 420;
  const HOP_CELLS = 5;
  const WAVE = 1.5; // how fast the wave runs: Bits' widths every 60 ms or so, whatever the screen
  const BUILD_MS = 7; // of each frame, while the looks are being made
  const REST_EVERY = 130; // at rest one of them hops now and then
  const REST_FRAME = 40;
  const SMALL = 260000; // px² of the smallest phones: drawn finer, or whole pixels make them overlap
  const MARGIN = 0.8; // of a Bit, around what must stay clear

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  // What a Bit wears may reach out of its box: in the crowd that part would land on its neighbour.
  const inBox = ([x, y]) => x >= 0 && y >= 0 && x < BOX.side && y < BOX.side;

  /** A standing Bit as [x, y, colour] cells from the top-left of its box, `per` to one of its own on a side. */
  function cellsOf(look, per = 1) {
    const X = window.Xenon;
    const idle = X.bit.clip('idle');
    const map = X.bitCells.cells(X.bit.renderFrame(idle, X.bit.stillIndex(idle), { look }).layers, per);
    return [...map].map(([at, fill]) => {
      const [x, y] = at.split(',').map(Number);
      return [x / per - BOX.x, y / per - BOX.y, `#${fill}`];
    });
  }

  function stranger(i, background) {
    const X = window.Xenon;
    const rand = X.bitGenome.stream(SEED, String(i));
    const seed = Array.from({ length: 16 }, () => Math.floor(rand() * 16).toString(16)).join('');
    return cellsOf(X.bitLook.lookOf(X.bitGenome.decode(seed), { background }));
  }

  /**
   * Places for `n` Bits on a W x H screen, in reading order, none over a `clear` box ({ x, y, w, h }).
   * @returns {{ at: [number, number][], step: number }}
   */
  function places(n, W, H, clear) {
    for (let step = Math.sqrt((W * H) / n); step > 4; step *= 0.985) {
      const pad = step * MARGIN;
      const at = [];
      for (let row = 0, y = step / 2; y < H; row++, y += step) {
        for (let x = row % 2 ? step : step / 2; x < W; x += step) {
          if (!clear.some((c) => x > c.x - pad && x < c.x + c.w + pad && y > c.y - pad && y < c.y + c.h + pad)) at.push([x, y]);
        }
      }
      // What is left over goes evenly, so no corner is empty.
      if (at.length >= n) return { at: Array.from({ length: n }, (_, i) => at[Math.floor((i * at.length) / n)]), step };
    }
    return { at: Array.from({ length: n }, () => [W / 2, H / 2]), step: 4 };
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ count: number, background: string, own: { look: object, index: number } | null, still: () => boolean, signal: AbortSignal }} opts
   */
  function make(canvas, { count, background, own, still, signal }) {
    const ctx = canvas.getContext('2d');
    const all = [];
    const mine = own ? cellsOf(own.look) : null;
    const FINE = window.Xenon.bitCells.FINE; // stepped forward, as fine as what it wears
    const closeUp = own ? cellsOf(own.look, FINE) : null;
    let atlas = null;
    let S = 0; // a Bit's side in canvas px
    let scale = 1;
    let spots = { near: [], far: [] };
    let fillAt = 0;
    let partAt = 0;
    let waves = [];
    let hops = [];
    let rested = 0;
    let front = null; // { k, x, y } where the own Bit goes, in canvas px
    let frontAt = 0;
    let landed = null;
    let frame = 0;
    let on = false;
    let counted = null;

    const perRow = () => Math.max(1, Math.floor(4096 / S));
    function stamp(i) {
      const g = atlas.getContext('2d');
      const k = S / BOX.side;
      const [ox, oy] = [(i % perRow()) * S, Math.floor(i / perRow()) * S];
      for (const [x, y, c] of all[i].filter(inBox)) { g.fillStyle = c; g.fillRect(ox + x * k, oy + y * k, k, k); }
    }

    function build() {
      if (signal.aborted) return;
      const until = performance.now() + BUILD_MS;
      while (all.length < count && performance.now() < until) {
        const i = all.length;
        all.push(own && i === own.index ? mine : stranger(i, background));
        if (atlas) stamp(i);
      }
      if (all.length < count) setTimeout(build, 0); else if (on && still()) paint(performance.now());
    }

    /** Measures the screen again: where the crowd stands with the words on it, and once it made room. */
    function fit(words, room) {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      scale = r.width * r.height < SMALL ? 3 : Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * scale);
      canvas.height = Math.round(r.height * scale);
      const local = (b) => ({ x: (b.left - r.left) * scale, y: (b.top - r.top) * scale, w: b.width * scale, h: b.height * scale });
      const [near, far] = [words, room].map((list) => places(count, canvas.width, canvas.height, list.map(local)));
      spots = { near: near.at, far: far.at };
      S = Math.max(1, Math.round(Math.min(near.step, far.step) / BODY)) * BOX.side; // shoulder to shoulder, whole pixels
      atlas = document.createElement('canvas');
      atlas.width = perRow() * S;
      atlas.height = Math.ceil(count / perRow()) * S;
      for (let i = 0; i < all.length; i++) stamp(i);
      if (on) paint(performance.now());
    }

    const hopAt = (u) => (u > 0 && u < 1 ? Math.sin(Math.PI * u) * HOP_CELLS * (S / BOX.side) : 0);
    function lift(i, x, y, now) {
      let up = 0;
      for (const w of waves) up = Math.max(up, hopAt((now - w.at - (Math.hypot(x - w.x, y - w.y) / S) * (60 / WAVE)) / HOP_MS));
      for (const h of hops) if (h.i === i) up = Math.max(up, hopAt((now - h.at) / HOP_MS));
      return up;
    }

    function drawFront(now) {
      const t = still() ? 1 : clamp01((now - frontAt) / STEP_MS);
      const [x, y] = spots.far[own.index];
      const k = lerp(S / BOX.side, front.k, ease(t));
      const left = lerp(x - S / 2, front.x, ease(t));
      const top = lerp(y - S / 2, front.y, ease(t)) - Math.sin(Math.PI * t) * canvas.height * 0.06;
      for (const [cx, cy, c] of closeUp) {
        const [x0, y0] = [Math.round(left + cx * k), Math.round(top + cy * k)];
        ctx.fillStyle = c;
        ctx.fillRect(x0, y0, Math.round(left + (cx + 1 / FINE) * k) - x0, Math.round(top + (cy + 1 / FINE) * k) - y0);
      }
      if (t === 1 && landed) { const done = landed; landed = null; done(); }
    }

    function paint(now) {
      if (!atlas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const quiet = still();
      const there = quiet ? count : clamp01((now - fillAt) / FILL_MS) * count;
      const part = partAt ? (quiet ? 1 : clamp01((now - partAt) / PART_MS)) : 0;
      let shown = 0;
      for (let i = 0; i < all.length && i < there; i++) {
        shown = i + 1;
        if (front && own.index === i) continue;
        const [a, b] = [spots.near[i], spots.far[i]];
        const x = lerp(a[0], b[0], ease(part));
        const y = lerp(a[1], b[1], ease(part));
        const pop = quiet ? 1 : clamp01((now - fillAt - (i / count) * FILL_MS) / POP_MS);
        const h = Math.round(S * pop);
        ctx.drawImage(atlas, (i % perRow()) * S, Math.floor(i / perRow()) * S, S, S,
          Math.round(x - S / 2), Math.round(y - S / 2 - (quiet ? 0 : lift(i, x, y, now))) + S - h, S, h);
      }
      if (front && !front.hidden) drawFront(now);
      if (counted) counted(shown);
    }

    // Every frame while something moves; a few a second once only the odd hop is left.
    const busy = (now) => all.length < count || now - fillAt < FILL_MS + POP_MS || (partAt && now - partAt < PART_MS)
      || (front && !front.hidden) || waves.some((w) => now - w.at < 4000);
    let last = 0;
    function tick(now) {
      frame = 0;
      if (!on || signal.aborted) return;
      if (busy(now) || now - last > REST_FRAME) {
        last = now;
        if (!busy(now) && now - rested > REST_EVERY) {
          rested = now;
          hops = hops.filter((h) => now - h.at < HOP_MS).concat({ i: Math.floor(Math.random() * count), at: now });
        }
        paint(now);
      }
      frame = requestAnimationFrame(tick);
    }
    const run = () => { if (still()) paint(performance.now()); else if (!frame) frame = requestAnimationFrame(tick); };

    signal.addEventListener('abort', () => { on = false; cancelAnimationFrame(frame); }, { once: true });
    build();
    return {
      fit,
      /** The crowd comes in, from the first born; `count` hears how many there are. */
      fill(onCount) { counted = onCount; fillAt = performance.now(); partAt = 0; front = null; waves = []; on = true; run(); },
      /** Whole again with the words on it, as the reader left it. */
      close() { partAt = 0; front = null; waves = []; on = true; run(); },
      /** Makes room; the own Bit goes to `figure` ({ left, top, width } of its box) and `done` is told. */
      part(figure, done) {
        const r = canvas.getBoundingClientRect();
        partAt = performance.now();
        on = true;
        if (own && figure) {
          front = { k: (figure.width / BOX.side) * scale, x: (figure.left - r.left) * scale, y: (figure.top - r.top) * scale, hidden: false };
          frontAt = partAt + PART_MS * 0.35;
          landed = done;
        }
        run();
      },
      /** Back from the last screen: as it was left. */
      resume() { on = true; run(); },
      /** The page draws the own Bit from here on. */
      handOver() { if (front) front.hidden = true; if (still()) paint(performance.now()); },
      /** All of them hop, from the point (x, y) of the window outwards. */
      cheer(x, y) {
        const r = canvas.getBoundingClientRect();
        const at = performance.now();
        waves = waves.filter((w) => at - w.at < 4000).slice(-7).concat({ x: (x - r.left) * scale, y: (y - r.top) * scale, at });
        run();
      },
      stop() { on = false; cancelAnimationFrame(frame); frame = 0; },
    };
  }

  window.YearCrowd = Object.freeze({ make, places, cellsOf, stranger, BOX });
})();
