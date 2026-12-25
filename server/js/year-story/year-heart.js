'use strict';
// The thank-you in the story of the year: a heart of Bit's own cells, with Bit's face, that grows a ring at
// every beat until it fills the screen. Its cells fly in from outside, each beat runs through it and out over
// the black around it, and a press makes it beat harder. Going on, it swells over the whole screen and
// becomes the sheet the names are written on.
(() => {
  const TONE = Object.freeze({ base: '#ff5a6e', light: '#ff93a0', shade: '#d83c54', face: '#0d1117' }); // the red of Bit's own hearts
  const RINGS = Object.freeze(['#2a0a10', '#4f131f', '#7f2233', '#b93549']); // around it, from the faintest
  // Each row from the middle column outwards: [first, last]. 23 columns, 20 rows.
  const ROWS = Object.freeze([[4, 8], [3, 9], [2, 10], [1, 11], [0, 11], [0, 11], [0, 11], [0, 11], [0, 11],
    [0, 10], [0, 9], [0, 8], [0, 7], [0, 6], [0, 5], [0, 4], [0, 3], [0, 2], [0, 1], [0, 0]]);
  const COLS = 23;
  const MID = 8.5; // the row it grows from
  const SHINE = new Set(['-8,2', '-7,2', '-9,3', '-8,3', '-9,4']);
  // Bit's face at twice its size: eyes, and a mouth whose corners sit under them.
  const EYES = Object.freeze({ cols: [-4, -3, 3, 4], rows: [4, 5, 6, 7], shut: 6 });
  const MOUTH = Object.freeze([[-3, 9], [3, 9], ...[-2, -1, 0, 1, 2].map((x) => [x, 10])]);
  const WORD = Object.freeze({ row: 12.7, cols: 9, size: 2.4 }); // the thank-you, under the mouth, in cells

  const STAGES = Object.freeze([3, 7, 11, 15, 19, 23]); // how wide it is after each beat
  const LANDS = Object.freeze([620, 1220, 1720, 2160, 2580, 3360]); // ms: each beat of the way in
  const FLY_MS = Object.freeze([0, 420, 420, 420, 420, 760]);
  const POWER = Object.freeze([0.5, 0.6, 0.7, 0.8, 0.95, 1.6]);
  const REST = Object.freeze({ every: 1500, second: 190, power: [0.5, 0.3] });
  const BLINK = Object.freeze({ every: 3400, ms: 130 });
  const BEAT_MS = 1500; // a beat has left the screen by then
  const SWELL_MS = 950;
  const SHRINK_MS = 650;
  const BITS = 90; // cells thrown out by a hard beat
  const BITS_MS = 1200;

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const bump = (u) => (u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0);

  function inside(x, row) {
    const span = ROWS[Math.round(row)];
    const out = Math.round(Math.abs(x));
    return !!span && out >= span[0] && out <= span[1];
  }

  const within = (x, row, stage) => {
    const k = STAGES[stage] / COLS;
    return inside(x / k, MID + (row - MID) / k);
  };

  /** Every cell of the whole heart: where it is, its tone and the beat that brings it. */
  function cells() {
    const list = [];
    ROWS.forEach((_, row) => {
      for (let x = -11; x <= 11; x++) {
        if (!inside(x, row)) continue;
        const stage = STAGES.findIndex((__, i) => within(x, row, i));
        const shade = !inside(x + 1, row + 1) || !inside(x + 2, row + 2);
        list.push({ x, row, y: row - MID, stage, tone: SHINE.has(`${x},${row}`) ? 'light' : shade ? 'shade' : 'base' });
      }
    });
    return list;
  }

  const faceCells = (shut) => [
    ...(shut ? [EYES.shut] : EYES.rows).flatMap((row) => EYES.cols.map((x) => [x, row])),
    ...MOUTH,
  ];

  /** The heart standing still, `k` px a cell, centred on (cx, cy): for the picture to post. */
  function draw(ctx, cx, cy, k) {
    const put = (x, row) => ctx.fillRect(Math.round(cx + (x - 0.5) * k), Math.round(cy + (row - ROWS.length / 2) * k), k, k);
    for (const c of cells()) { ctx.fillStyle = TONE[c.tone]; put(c.x, c.row); }
    ctx.fillStyle = TONE.face;
    for (const [x, row] of faceCells(false)) put(x, row);
  }

  // How much a beat swells it, `dt` ms after: up at once, down slowly.
  const swellOf = (dt) => (dt < 0 ? 0 : dt < 70 ? dt / 70 : Math.exp((70 - dt) / 170));

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ word: HTMLElement, press: HTMLElement, background: string, still: () => boolean, signal: AbortSignal }} opts
   */
  function make(canvas, { word, press, background, still, signal }) {
    const ctx = canvas.getContext('2d');
    const all = cells().map((c) => ({ ...c, far: Math.hypot(c.x, c.y), turn: Math.atan2(c.y, c.x), early: Math.random() * 110 }));
    let [W, H, c, scale] = [0, 0, 1, 1];
    let home = { x: 0, y: 0 }; // where its middle is, in canvas px
    let mode = 'off'; // 'grow' | 'here' | 'swell' | 'full' | 'shrink'
    let since = 0;
    let beats = [];
    let bits = [];
    let nextRest = 0;
    let frame = 0;

    /** Measures the screen again; the word and the place to press follow the heart. */
    function fit() {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      scale = Math.min(2, window.devicePixelRatio || 1);
      [W, H] = [Math.round(r.width * scale), Math.round(r.height * scale)];
      canvas.width = W;
      canvas.height = H;
      const [top, bottom] = r.height > 500 ? [76, 40] : [46, 14];
      c = Math.max(2, Math.floor(Math.min((r.width * 0.96) / COLS, (r.height - top - bottom) / ROWS.length) * scale));
      const free = H - (top + bottom) * scale - ROWS.length * c;
      home = { x: W / 2, y: top * scale + free / 2 + (MID + 0.5) * c };
      const px = c / scale;
      const [x, y] = [home.x / scale, home.y / scale];
      Object.assign(press.style, { left: `${x - (COLS / 2) * px}px`, top: `${y - (MID + 0.5) * px}px`, width: `${COLS * px}px`, height: `${ROWS.length * px}px` });
      Object.assign(word.style, { left: `${x}px`, top: `${y + (WORD.row - MID) * px}px`, width: `${WORD.cols * px}px` });
      for (let size = WORD.size * px; size >= 12; size -= 1) {
        word.style.fontSize = `${size}px`;
        if (word.scrollWidth <= word.clientWidth + 1 && word.scrollHeight <= 3.7 * px) break;
      }
      paint(performance.now());
    }

    const beat = (at, power) => { beats.push({ at, power }); };
    function throwBits(at, power) {
      const n = Math.round(BITS * Math.min(1, power));
      bits = bits.slice(-BITS * 3).concat(Array.from({ length: n }, () => ({
        at, a: Math.random() * Math.PI * 2, v: lerp(14, 46, Math.random()), from: lerp(5, 10, Math.random()),
        k: Math.random() < 0.3 ? 0.9 : 0.5, tone: ['base', 'light', 'shade'][Math.floor(Math.random() * 3)],
      })));
    }

    function square(x, y, side, fill) {
      const [x0, y0] = [Math.round(x - side / 2), Math.round(y - side / 2)];
      ctx.fillStyle = fill;
      ctx.fillRect(x0, y0, Math.round(x + side / 2) - x0, Math.round(y + side / 2) - y0);
    }

    // The black around it, in cells of the same grid: each beat goes over them and fades.
    function drawRings(now) {
      const live = beats.filter((b) => now > b.at);
      if (!live.length) return;
      const [left, up] = [Math.ceil(home.x / c), Math.ceil(home.y / c)];
      const [right, down] = [Math.ceil((W - home.x) / c), Math.ceil((H - home.y) / c)];
      const reach = Math.hypot(Math.max(left, right), Math.max(up, down));
      for (let y = -up; y <= down; y++) {
        for (let x = -left; x <= right; x++) {
          const far = Math.hypot(x, y);
          let a = 0;
          for (const b of live) a = Math.max(a, b.power * (1 - Math.abs(far - (now - b.at) * 0.036) / 3) * (1 - 0.75 * (far / reach)));
          if (a < 0.08) continue;
          const lit = Math.min(1, a);
          square(home.x + x * c, home.y + y * c, c * (0.18 + 0.7 * lit), RINGS[Math.min(RINGS.length - 1, Math.floor(lit * RINGS.length))]);
        }
      }
    }

    function drawBits(now) {
      bits = bits.filter((b) => now - b.at < BITS_MS);
      for (const b of bits) {
        const t = (now - b.at) / 1000;
        if (t < 0) continue;
        const r = b.from + b.v * t;
        const side = c * b.k * (1 - ((now - b.at) / BITS_MS) ** 3);
        square(home.x + Math.cos(b.a) * r * c, home.y + (Math.sin(b.a) * r + 16 * t * t) * c, side, TONE[b.tone]);
      }
    }

    // A cell on its way in: from outside the screen, turning towards its place, with what it leaves behind.
    function drawFlying(cell, t) {
      const start = Math.hypot(W, H) / 2 / c + 4;
      for (const [back, side, fill] of [[0.12, 0.45, RINGS[1]], [0.06, 0.65, RINGS[3]], [0, 0.95, TONE[cell.tone]]]) {
        const u = clamp01(t - back) ** 2.4;
        const r = lerp(start, cell.far, u);
        const a = cell.turn + (1 - u) * 1.1;
        square(home.x + Math.cos(a) * r * c, home.y + Math.sin(a) * r * c, c * side, fill);
      }
    }

    // How close the eye is: 1 is the heart whole; at the closest only one flat patch of it is left.
    function zoomAt(now) {
      const near = Math.max(W / (9 * c), H / (2.4 * c));
      const t = mode === 'swell' ? clamp01((now - since) / SWELL_MS) : mode === 'shrink' ? 1 - clamp01((now - since) / SHRINK_MS) : 0;
      if (!t) return { z: 1, t };
      const breath = mode === 'swell' && t < 0.18 ? 1 - 0.1 * Math.sin((Math.PI * t) / 0.18) : 1; // drawn in before it goes
      return { z: breath * near ** (clamp01((t - 0.12) / 0.88) ** 1.5), t };
    }

    function drawHeart(now, { z, t }) {
      const grown = mode === 'grow' ? now - since : Infinity;
      const live = still() || t ? [] : beats; // up close a beat would open it into loose squares
      const swell = 1 + live.reduce((sum, b) => sum + b.power * 0.09 * swellOf(now - b.at), 0);
      const k = c * z * swell;
      const patch = 12 - MID; // the flat part it closes in on, and that ends in the middle of the screen
      const x0 = lerp(home.x, W / 2, t);
      const y0 = lerp(home.y + patch * c, H / 2, t) - patch * k;
      const placed = (cell) => {
        const wave = Math.min(1, live.reduce((top, b) => Math.max(top, bump((now - b.at - cell.far * 24) / 190) * b.power), 0));
        return { x: x0 + cell.x * k, y: y0 + cell.y * k, side: k * (1 - 0.3 * wave), lit: wave > 0.3 };
      };
      const awake = grown - LANDS.at(-1);
      const shut = !still() && awake > BLINK.ms && (now - since) % BLINK.every < BLINK.ms;
      const face = awake < 0 ? [] : faceCells(shut);
      const under = new Set(face.map(String));
      for (const cell of all) {
        if (under.has(`${cell.x},${cell.row}`)) continue;
        const lands = LANDS[cell.stage] - (cell.stage ? cell.early : 0);
        if (grown < lands) {
          const f = FLY_MS[cell.stage];
          const u = f ? (grown - lands + f) / f : 0;
          if (u > 0) drawFlying(cell, u);
          continue;
        }
        const p = placed(cell);
        square(p.x, p.y, p.side, TONE[p.lit && cell.tone === 'base' ? 'light' : cell.tone]);
      }
      for (const [x, row] of face) {
        const y = row - MID;
        const p = placed({ x, y, far: Math.hypot(x, y) });
        square(p.x, p.y, p.side, TONE.face);
      }
    }

    function paint(now) {
      if (!W || mode === 'off') return;
      ctx.fillStyle = mode === 'full' ? TONE.base : background;
      ctx.fillRect(0, 0, W, H);
      if (mode === 'full') return;
      const zoom = zoomAt(now);
      if (!still() && !zoom.t) { drawRings(now); drawBits(now); }
      drawHeart(now, zoom);
    }

    function rest(now) {
      if (now < nextRest) return;
      nextRest = now + REST.every;
      REST.power.forEach((power, i) => { beat(now + i * REST.second, power); });
    }

    function tick(now) {
      frame = 0;
      if (signal.aborted || mode === 'off' || mode === 'full') return;
      const past = now - since;
      if (mode === 'swell' && past >= SWELL_MS) mode = 'full';
      if (mode === 'shrink' && past >= SHRINK_MS) { mode = 'here'; nextRest = now + 200; }
      if (mode === 'grow' && past >= LANDS.at(-1)) {
        if (!word.classList.contains('is-here')) { word.classList.add('is-here'); nextRest = now + REST.every; }
        rest(now);
      }
      if (mode === 'here') { word.classList.add('is-here'); rest(now); }
      beats = beats.filter((b) => now - b.at < BEAT_MS);
      paint(now);
      frame = requestAnimationFrame(tick);
    }

    function run(next) {
      mode = next;
      since = performance.now();
      if (still()) {
        mode = next === 'swell' ? 'full' : 'here';
        word.classList.toggle('is-here', mode === 'here');
        since -= LANDS.at(-1);
        paint(since);
      } else if (!frame) frame = requestAnimationFrame(tick);
    }

    signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
    return {
      fit,
      /** From one cell to the whole screen, beat by beat. */
      grow() {
        word.classList.remove('is-here');
        [beats, bits] = [[], []];
        const at = performance.now();
        LANDS.forEach((ms, i) => { beat(at + ms, POWER[i]); });
        throwBits(at + LANDS.at(-1), 1);
        run('grow');
      },
      /** Over the whole screen, which is left in its colour. */
      swell() {
        word.classList.remove('is-here');
        run('swell');
      },
      /** The other way: from the sheet of the names back to the heart. */
      shrink() { [beats, bits] = [[], []]; run('shrink'); },
      /** The sheet of the names at once, for who comes back to it from further on. */
      full() { mode = 'full'; word.classList.remove('is-here'); paint(0); },
      /** Pressed: one hard beat. */
      thump() {
        const now = performance.now();
        if (still() || (mode !== 'here' && !word.classList.contains('is-here'))) return;
        beats = beats.filter((b) => b.at <= now).slice(-5);
        beat(now, 1.3);
        throwBits(now, 0.7);
        nextRest = now + REST.every;
      },
      stop() { cancelAnimationFrame(frame); frame = 0; if (mode !== 'full') mode = 'off'; },
    };
  }

  window.YearHeart = Object.freeze({ make, cells, draw, SWELL_MS, SIZE: Object.freeze({ cols: COLS, rows: ROWS.length }), STAGES });
})();
