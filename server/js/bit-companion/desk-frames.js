'use strict';
// Bit on the desktop, its pictures: the clips in the person's own look as cells on one fixed grid
// (shared/src/bit-cells.js), and its ways of going and coming (shared/src/bit-cells-warp.js), as the
// frames of one `xenon-app:bit-desk` message. desk.js decides what it does and when; this only
// draws. What it wears is drawn in half cells: a shell that takes them (caps.bitDeskFine) gets them,
// an older one the same picture in whole cells. Loaded by companion.js with desk.js, only in the shell
// that can draw it.
(() => {
  // One grid for every clip, so a clip never resizes the window: room for what Bit holds up and
  // out, its feet on the bottom rows. BODY rows (from just over its head down) must fit the bar.
  // In Bit's own cells, as is everything below: boxOf() and fine() turn them into the message's.
  const BOX = { x0: -4, x1: 15, y0: -8, y1: 12, max: 24 };
  const BODY = BOX.y1 + 2;
  const MAX_FRAMES = 24;
  const NOTHING = { clip: { frames: [{ ms: 1000 }] }, maps: [new Map()] }; // the loop between going and coming
  const cache = new WeakMap(); // look -> Map(clip id and sign -> cells of each frame)

  const engine = () => window.Xenon || {};
  /** Cells of a frame to one of Bit's, on a side. */
  const per = () => (window.__XENON_NATIVE_CAPS__?.bitDeskFine === true ? engine().bitCells?.FINE : 0) || 1;
  const boxOf = (n) => ({ x0: BOX.x0 * n, x1: (BOX.x1 + 1) * n - 1, y0: BOX.y0 * n, y1: (BOX.y1 + 1) * n - 1, max: BOX.max * n });

  // A sign drawn in Bit's cells (the time, the microphone), as fine as the frames around it.
  function fine(map) {
    const n = per();
    const steps = Array.from({ length: n }, (_, i) => i);
    return new Map([...map].flatMap(([key, fill]) => {
      const [x, y] = key.split(',').map(Number);
      return steps.flatMap((j) => steps.map((i) => [`${x * n + i},${y * n + j}`, fill]));
    }));
  }

  /** The cells of every frame of a clip in this look, with the sign `sign` on its antenna and screen
   *  (signs.js), or null for a clip the shell can't take. */
  function cellsOf(id, look, sign = '') {
    const { bit, bitCells } = engine();
    const clip = bit?.clip(id);
    if (!clip || !bitCells || clip.frames.length > MAX_FRAMES) return null;
    if (!cache.has(look)) cache.set(look, new Map());
    const byClip = cache.get(look);
    const key = id + ':' + sign;
    const signal = (sign && window.BitSigns?.signal(sign)) || null;
    if (!byClip.has(key)) byClip.set(key, clip.frames.map((_, i) => bitCells.cells(bit.renderFrame(clip, i, { look, signal }).layers, per())));
    return { clip, maps: byClip.get(key) };
  }

  // A way of going or coming, made once (kept on the `once` desk.js holds) from the frame it stands in.
  function warpCells(w, stand) {
    if (!w.cells) {
      const made = engine().bitCellsWarp?.frames(w.kind, stand.maps[0], w.seq, per());
      w.cells = made ? { clip: { frames: made.maps.map(() => ({ ms: made.ms })) }, maps: made.maps } : null;
    }
    return w.cells;
  }

  // Frames on the common grid: the loop, then the clip played once when one is on.
  function framesOn(loop, extra, reduced) {
    const maps = loop.maps.concat(extra ? extra.maps : []);
    const g = engine().bitCells.grid(maps, boxOf(per()));
    if (!g) return null;
    const rows = (clip, from) => clip.frames.map((f, i) => ({ ms: Math.round(f.ms), rows: g.frames[from + i] }));
    const still = reduced ? 1 : loop.clip.frames.length;
    return { pal: g.palette, loop: rows(loop.clip, 0).slice(0, still), once: extra ? rows(extra.clip, loop.maps.length) : null };
  }

  /**
   * The frames of one message: its loop (nothing at all while it is gone), and the clip or the way
   * of going or coming played once. Null when the look gives nothing the shell can take.
   * @param {{ look: object, loopId: string, once: object|null, gone: boolean, reduced: boolean, sign?: string }} now
   */
  function picture({ look, loopId, once, gone, reduced, sign: told }) {
    // Its sign lights its antenna on every frame of Bit itself (and of a way of going, made from the frame it stands in).
    const sign = gone ? '' : told;
    const stand = cellsOf(loopId, look, sign) || cellsOf('idle', look, sign);
    if (!stand) return null;
    const extra = once && (once.kind ? warpCells(once, stand) : cellsOf(once.id, look, sign));
    // Gone: one empty frame, with its own frame after it (never played) so the grid keeps its colours.
    const loop = gone ? { clip: NOTHING.clip, maps: [...NOTHING.maps, stand.maps[0]] } : stand;
    return framesOn(loop, extra, reduced) || framesOn(stand, null, reduced);
  }

  // The time left on a timer (timer-now.js), in Bit's place: 3x5 pixel figures on a little dark screen,
  // so it reads on a light desktop as in the black of a notch. Inside the rows the notch shows (BODY).
  const GLYPHS = Object.freeze({
    0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
    3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
    6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '001', '001', '001'], 8: ['111', '101', '111', '101', '111'],
    9: ['111', '101', '111', '001', '111'], ':': ['0', '1', '0', '1', '0'], h: ['100', '100', '111', '101', '101'],
  });
  const INK = { figure: 'f2f4f7', mark: 'f5b83d', plate: '14202c' }; // the sign table's white and amber, Bit's screen glass
  const TEXT_Y = 3;

  function clockCells(text) {
    const chars = [...text].filter((c) => GLYPHS[c]);
    const width = chars.reduce((w, c) => w + GLYPHS[c][0].length, 0) + chars.length - 1;
    const x0 = BOX.x0 + Math.floor((BOX.x1 - BOX.x0 + 1 - width) / 2);
    const map = new Map();
    for (let y = TEXT_Y - 1; y <= TEXT_Y + 5; y++) for (let x = x0 - 1; x <= x0 + width; x++) map.set(`${x},${y}`, INK.plate);
    let x = x0;
    for (const c of chars) {
      GLYPHS[c].forEach((row, dy) => {
        for (let dx = 0; dx < row.length; dx++) if (row[dx] === '1') map.set(`${x + dx},${TEXT_Y + dy}`, /\d/.test(c) ? INK.figure : INK.mark);
      });
      x += GLYPHS[c][0].length + 1;
    }
    return map;
  }

  /**
   * The time left, one frame a second until `until` (ms), as the loop of one message; null when the
   * shell can't take it. `left` is in seconds; `clock` writes it (timer-now.js clock()).
   */
  function countdown(left, until, clock, reduced) {
    const first = Math.round((left % 1) * 1000) || 1000;
    const count = reduced ? 1 : Math.max(1, Math.min(MAX_FRAMES, Math.ceil((until - Date.now() - first) / 1000) + 2));
    const maps = Array.from({ length: count }, (_, i) => clockCells(clock(Math.ceil(left) - i)));
    const g = engine().bitCells?.grid(maps.map(fine), boxOf(per()));
    if (!g) return null;
    return { pal: g.palette, loop: g.frames.map((rows, i) => ({ ms: i === 0 ? first : 1000, rows })), once: null };
  }

  // A microphone on the same glass: white, with a red line across it when muted (mic-now.js).
  const MIC = ['..WWW..', '..WWW..', 'W.WWW.W', 'W..W..W', '.WWWWW.', '...W...', '..WWW..'];
  const MIC_INK = { live: '3fd16b', cut: 'ff5a4d' }; // the sign table's green and red

  /** The microphone in Bit's place, one still frame; null when the shell can't take it. */
  function micSign(muted) {
    const x0 = BOX.x0 + Math.floor((BOX.x1 - BOX.x0 + 1 - MIC[0].length) / 2);
    const map = new Map();
    for (let y = TEXT_Y - 1; y <= TEXT_Y + MIC.length; y++) for (let x = x0 - 1; x <= x0 + MIC[0].length; x++) map.set(`${x},${y}`, INK.plate);
    MIC.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) if (row[dx] === 'W') map.set(`${x0 + dx},${TEXT_Y + dy}`, muted ? INK.figure : MIC_INK.live);
    });
    if (muted) for (let i = 0; i < MIC.length; i++) map.set(`${x0 + i},${TEXT_Y + i}`, MIC_INK.cut);
    const g = engine().bitCells?.grid([fine(map)], boxOf(per()));
    if (!g) return null;
    return { pal: g.palette, loop: [{ ms: 1000, rows: g.frames[0] }], once: null };
  }

  window.BitDeskFrames = Object.freeze({ BODY, COLS: BOX.x1 - BOX.x0 + 1, per, cellsOf, picture, countdown, micSign });
})();
