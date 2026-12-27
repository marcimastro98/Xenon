;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitCellsWarp = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  // Bit's ways of going and coming on the desktop, made of its own cells (bit-cells.js maps,
  // 'x,y' -> 'rrggbb'), so the shell plays them like any other clip (js/bit-companion/desk.js):
  // it crumbles into its bits that fly off and back together, a beam of light drops and opens into
  // it, it folds into a packet of data that zips off, or it glitches out. Each of the person's ways
  // (prefs.warp, WAYS) is a pair: one that takes it away, one that brings it back. Only the colours
  // already in the frame are used, and the same seed gives the same frames. `per` is how many cells of
  // the map make one of Bit's on a side (bit-cells.js FINE), so finer bits fly as far. The room's big Bit
  // draws the same ideas on a canvas (js/bit-companion/warp.js).

  const KINDS = Object.freeze({
    crumble: { n: 10, ms: 70 }, // out: the last frame is empty
    assemble: { n: 10, ms: 70 }, // in: the first frame is empty
    beam: { n: 8, ms: 60 }, // in
    beamOut: { n: 8, ms: 60 },
    packetOut: { n: 8, ms: 50 },
    packetIn: { n: 8, ms: 50 },
    glitchOut: { n: 8, ms: 60 },
    glitchIn: { n: 8, ms: 60 },
  });
  const PACKET = 2; // the packet's side, in Bit's cells
  // prefs.warp: the way out, then the way back in.
  const WAYS = Object.freeze({
    crumble: ['crumble', 'assemble'], beam: ['beamOut', 'beam'], packet: ['packetOut', 'packetIn'], glitch: ['glitchOut', 'glitchIn'],
  });

  /** A small seeded random (mulberry32), so a test sees the same frames every time. */
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const points = (map) => [...map].map(([k, c]) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y, c };
  });

  function middle(pts) {
    const xs = pts.map((p) => p.x);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  }

  /** Out: each cell lets go a little after the top ones, drifts up and away, and is gone by the last frame. */
  function crumble(map, n = KINDS.crumble.n, seed = 1, per = 1) {
    const rnd = random(seed);
    const pts = points(map);
    if (!pts.length) return Array.from({ length: n }, () => new Map());
    const cx = middle(pts);
    const top = Math.min(...pts.map((p) => p.y));
    const tall = Math.max(1, Math.max(...pts.map((p) => p.y)) - top);
    const bits = pts.map((p) => {
      const delay = Math.floor(((p.y - top) / tall) * n * 0.3 + rnd() * 2);
      const life = 2 + Math.floor(rnd() * Math.max(1, n - 1 - delay - 2));
      return { ...p, vx: (p.x - cx) * 0.18 + (rnd() - 0.5) * per, vy: -(0.4 + rnd() * 0.9) * per, delay, end: Math.min(n - 1, delay + life) };
    });
    return Array.from({ length: n }, (_, k) => {
      const out = new Map();
      for (const b of bits) {
        if (k >= b.end) continue;
        const t = Math.max(0, k - b.delay);
        out.set(`${Math.round(b.x + b.vx * t)},${Math.round(b.y + b.vy * t)}`, b.c);
      }
      return out;
    });
  }

  /** In: the crumble played backwards, its bits flying in to their places. */
  function assemble(map, n = KINDS.assemble.n, seed = 2, per = 1) {
    return crumble(map, n, seed, per).reverse();
  }

  /** In: a line of light drops down its middle, then opens sideways into Bit. */
  function beam(map, n = KINDS.beam.n, _seed = 0, per = 1) {
    const pts = points(map);
    if (!pts.length) return Array.from({ length: n }, () => new Map());
    const cx = Math.round(middle(pts));
    const line = (out, to) => { for (let y = top; y <= to; y++) for (let i = 0; i < per; i++) out.set(`${cx + i},${y}`, light); };
    const top = Math.min(...pts.map((p) => p.y));
    const bottom = Math.max(...pts.map((p) => p.y));
    const half = Math.max(1, ...pts.map((p) => Math.abs(p.x - cx)));
    const drop = Math.max(1, Math.floor(n / 3));
    const light = pts.filter((p) => p.x === cx).sort((a, b) => a.y - b.y)[0]?.c || pts[0].c;
    return Array.from({ length: n }, (_, k) => {
      const out = new Map();
      if (k < drop) {
        line(out, top + Math.round(((k + 1) / drop) * (bottom - top)));
        return out;
      }
      const reach = k === n - 1 ? half : ((k - drop + 1) / (n - drop)) * half;
      for (const p of pts) if (Math.abs(p.x - cx) <= reach) out.set(`${p.x},${p.y}`, p.c);
      if (k < n - 1) line(out, bottom);
      return out;
    });
  }

  /** Out: Bit folds into a small packet of data at its middle, which zips up and is gone. */
  function packetOut(map, n = KINDS.packetOut.n, _seed = 0, per = 1) {
    const pts = points(map);
    if (!pts.length) return Array.from({ length: n }, () => new Map());
    const cx = Math.round(middle(pts));
    const ys = pts.map((p) => p.y);
    const cy = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
    const counts = new Map();
    for (const p of pts) counts.set(p.c, (counts.get(p.c) || 0) + 1);
    const body = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const fold = n - 3; // frames that fold it in; then the packet, the packet going up, nothing
    const side = Array.from({ length: PACKET * per }, (_, i) => i);
    const packet = (y) => new Map(side.flatMap((j) => side.map((i) => [`${cx + i},${y + j}`, body])));
    return Array.from({ length: n }, (_, k) => {
      if (k === fold) return packet(cy);
      if (k === fold + 1) return packet(cy - 4 * per);
      if (k > fold) return new Map();
      const t = k / fold;
      const out = new Map();
      for (const p of pts) out.set(`${Math.round(p.x + (cx - p.x) * t)},${Math.round(p.y + (cy - p.y) * t)}`, p.c);
      return out;
    });
  }

  /** In: the packet drops in and unfolds into Bit. */
  function packetIn(map, n = KINDS.packetIn.n, seed = 0, per = 1) {
    return packetOut(map, n, seed, per).reverse();
  }

  /** Out: rows slip sideways and cells drop out, a little more each frame, until nothing is left. */
  function glitchOut(map, n = KINDS.glitchOut.n, seed = 3, per = 1) {
    const rnd = random(seed);
    const pts = points(map);
    return Array.from({ length: n }, (_, k) => {
      const out = new Map();
      if (k === n - 1) return out;
      const s = k / (n - 1);
      const shift = new Map();
      for (const p of pts) {
        const row = Math.floor(p.y / per);
        if (!shift.has(row)) shift.set(row, rnd() < s ? Math.round((rnd() * 2 - 1) * 3 * s * per) : 0);
        if (rnd() < s * s) continue;
        out.set(`${p.x + shift.get(row)},${p.y}`, p.c);
      }
      return out;
    });
  }

  /** In: the glitch played backwards, with its own noise. */
  function glitchIn(map, n = KINDS.glitchIn.n, seed = 4, per = 1) {
    return glitchOut(map, n, seed, per).reverse();
  }

  /** Out: the beam played backwards, Bit closing into a line of light that goes up, then nothing. */
  function beamOut(map, n = KINDS.beamOut.n, seed = 0, per = 1) {
    return [...beam(map, n - 1, seed, per).reverse(), new Map()];
  }

  const MAKE = { crumble, assemble, beam, beamOut, packetOut, packetIn, glitchOut, glitchIn };

  /** The frames of one way of going or coming, as `{ maps, ms }` for desk.js, or null for an unknown one. */
  function frames(kind, map, seed, per) {
    const make = MAKE[kind];
    return make ? { maps: make(map, KINDS[kind].n, seed, per), ms: KINDS[kind].ms } : null;
  }

  /** The pair for one of the person's ways; 'any' (or one it does not know) picks one with `pick` (0 to 1). */
  function way(name, pick = Math.random()) {
    const names = Object.keys(WAYS);
    return WAYS[name] || WAYS[names[Math.min(names.length - 1, Math.floor(pick * names.length))]];
  }

  return { KINDS, WAYS, crumble, assemble, beam, beamOut, packetOut, packetIn, glitchOut, glitchIn, frames, way };
});
