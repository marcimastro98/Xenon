// A frame on a tile that is not a rectangle. The frame art is a picture cut in nine, which
// only fits a rectangle, so here each frame is drawn again along the tile's own outline:
// its lines, its dashes, and its ornaments where the outline turns.
// Measures are the art's own units: a frame 16 wide draws one unit as one pixel.
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const LEAF = 'M0 0C2.6-3.4 7.4-3.6 10.4 0C7.4 3.6 2.6 3.4 0 0Z';
  const DIAMOND = 'M0-5.4 4.2 0 0 5.4-4.2 0Z';
  const DISC = 'M-2.6 0A2.6 2.6 0 1 0 2.6 0A2.6 2.6 0 1 0-2.6 0Z';
  const BLOCK = 'M-4-4H4V4H-4Z';
  const PETAL = 'M0 0C-4.4-3-4-8.6-1.3-9.6L0-8.2 1.3-9.6C4-8.6 4.4-3 0 0Z';
  const flower = (color, scale) => [0, 72, 144, 216, 288].map((turn) => ({ d: PETAL, fill: color, turn, scale }));
  const INK = 'var(--text)';

  // line: at (how far inside the edge), width, color, opacity, dash [on, off] and cap;
  // near: only that far on each side of a turn. marks: ornaments at every turn; along:
  // ornaments every `every` units, following the line.
  const RECIPES = {
    minimal: { lines: [{ at: 5, width: 1.4, color: INK, opacity: 0.85 }] },
    double: { lines: [{ at: 4, width: 2, color: INK }, { at: 8.5, width: 0.9, color: INK, opacity: 0.75 }] },
    dashed: { lines: [{ at: 5, width: 2, color: INK, dash: [10, 10], cap: 'round' }] },
    dotted: { lines: [{ at: 5, width: 3, color: INK, dash: [0.01, 8], cap: 'round' }] },
    stitch: { lines: [{ at: 6, width: 4.4, color: '#6b4a2f', opacity: 0.28 }, { at: 6, width: 2.2, color: '#c98f55', dash: [5, 5], cap: 'round' }] },
    brackets: { lines: [{ at: 5, width: 2.8, color: INK, near: 24, cap: 'round' }] },
    hud: { lines: [{ at: 5, width: 1.2, color: '#38bdf8', opacity: 0.7 }, { at: 5, width: 3.4, color: '#38bdf8', near: 22 }, { at: 10.5, width: 1.2, color: '#38bdf8', opacity: 0.9, near: 9 }] },
    circuit: { lines: [{ at: 4.5, width: 1.6, color: '#2dd4bf' }, { at: 9.5, width: 1.2, color: '#2dd4bf' }], marks: { at: 7, shapes: [{ d: DISC, fill: '#2dd4bf', scale: 1.3 }] } },
    pixel: { lines: [{ at: 6, width: 4, color: '#f472b6' }], marks: { at: 8, shapes: [{ d: BLOCK, fill: '#f472b6' }] } },
    neon: { lines: [{ at: 6, width: 8, color: '#22d3ee', opacity: 0.22 }, { at: 6, width: 3.6, color: '#22d3ee' }, { at: 6, width: 1.2, color: '#ecfeff' }] },
    deco: { lines: [{ at: 4.5, width: 1.8, color: '#e6b955' }, { at: 8.5, width: 0.9, color: '#e6b955' }], marks: { at: 8.5, shapes: [{ d: DIAMOND, fill: '#e6b955', scale: 1.1 }] } },
    gold: { lines: [{ at: 5, width: 3, color: '#dfa73a' }, { at: 9.5, width: 0.8, color: '#dfa73a' }], marks: { at: 8, shapes: [{ d: DIAMOND, fill: '#b87a1c', scale: 1.35 }, { d: DIAMOND, fill: '#fff0b8', scale: 1.05 }] } },
    ornate: { lines: [{ at: 5, width: 1.7, color: '#d9a441' }], marks: { at: 6, shapes: [{ d: LEAF, fill: '#d9a441', turn: -48 }, { d: LEAF, fill: '#d9a441', turn: 48 }, { d: LEAF, fill: '#d9a441', scale: 1.25 }] } },
    vine: { lines: [{ at: 6, width: 1.5, color: '#4d9a58' }], along: { at: 6, every: 26, shapes: [{ d: LEAF, fill: '#6fbf73', turn: 42 }, { d: LEAF, fill: '#8fd694', turn: 140, scale: 0.8 }] } },
    sengoku: { lines: [{ at: 5.5, width: 5, color: '#c8372d' }, { at: 9, width: 1, color: '#f0c56a' }, { at: 5.5, width: 5.4, color: '#f0c56a', near: 20 }], marks: { at: 5.5, shapes: [{ d: DISC, fill: '#c8372d' }] } },
    sakura: { lines: [{ at: 5, width: 1.6, color: '#f5a3c0' }], marks: { at: 7, shapes: flower('#f9b4cf', 0.92) }, along: { at: 5, every: 120, shapes: flower('#fbd0e0', 0.45) } },
  };
  // How far in the ink of any of them reaches: the content starts after it.
  const REACH = 12;
  const UNIT = 16;

  const band = (frame) => Math.round(REACH * (frame.width || UNIT) / UNIT) + (frame.inset || 0);

  // An outline written in a 0-to-1 box, stretched over `box` ({ x, y, w, h }).
  // Every command of a path but the arc is pairs of numbers; H and V carry one.
  function stretch(d, box) {
    return String(d).replace(/([a-zA-Z])([^a-zA-Z]*)/g, (_, cmd, tail) => {
      const nums = (tail.match(/-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).map(Number);
      const abs = cmd === cmd.toUpperCase();
      const X = (n) => +(n * box.w + (abs ? box.x : 0)).toFixed(2);
      const Y = (n) => +(n * box.h + (abs ? box.y : 0)).toFixed(2);
      const kind = cmd.toUpperCase();
      const out = nums.map((n, i) => {
        if (kind === 'H') return X(n);
        if (kind === 'V') return Y(n);
        if (kind !== 'A') return i % 2 ? Y(n) : X(n);
        const at = i % 7;
        if (at === 0) return +(n * box.w).toFixed(2);
        if (at === 1) return +(n * box.h).toFixed(2);
        return at === 5 ? X(n) : at === 6 ? Y(n) : n;
      });
      return cmd + out.join(' ');
    });
  }

  const el = (name, attrs) => {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  };

  const SAMPLES = 480;
  const TURN = Math.PI / 7;
  const angleBetween = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

  // Where an outline turns sharply, as lengths along it; four even points when it never does.
  function turnsOf(path, total) {
    const step = total / SAMPLES;
    const points = Array.from({ length: SAMPLES }, (_, i) => path.getPointAtLength(i * step));
    const way = points.map((p, i) => { const q = points[(i + 1) % SAMPLES]; return Math.atan2(q.y - p.y, q.x - p.x); });
    const bend = way.map((w, i) => angleBetween(way[(i + SAMPLES - 2) % SAMPLES], way[(i + 1) % SAMPLES]) + angleBetween(way[(i + SAMPLES - 1) % SAMPLES], w) / 100);
    const turns = [];
    bend.forEach((b, i) => {
      if (b < TURN) return;
      const near = [-3, -2, -1, 1, 2, 3].map((k) => bend[(i + k + SAMPLES) % SAMPLES]);
      if (near.every((other, k) => (k < 3 ? b > other : b >= other))) turns.push(i * step);
    });
    return turns.length ? turns.map((at) => sharpen(path, at, total)) : [0, 0.25, 0.5, 0.75].map((part) => part * total);
  }

  // The samples only pass near a corner: the corner is the point farthest from the line
  // between the two sides.
  function sharpen(path, at, total) {
    const reach = 2.5 * total / SAMPLES;
    const a = path.getPointAtLength(wrap(at - reach, total));
    const b = path.getPointAtLength(wrap(at + reach, total));
    const far = (p) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y));
    let best = at;
    let most = -1;
    for (let k = -20; k <= 20; k++) {
      const here = wrap(at + reach * k / 20, total);
      const off = far(path.getPointAtLength(here));
      if (off > most) { most = off; best = here; }
    }
    return best;
  }

  const wrap = (at, total) => ((at % total) + total) % total;
  // The way the line runs at a point; at a corner, halfway between its two sides.
  const LOOK = 6;
  function headingAt(path, at, total) {
    const a = path.getPointAtLength(wrap(at - LOOK, total));
    const b = path.getPointAtLength(wrap(at + LOOK, total));
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  }

  // An outline comes with shared pages too. One written with huge numbers is miles long, and a
  // leaf every few pixels of it would hang the dashboard at every start: it gets no frame.
  const LAPS = 12;             // how many times round its box a hand-drawn outline may run
  const MOST_ALONG = 400;
  const drawable = (total, box) => (total <= LAPS * 2 * (box.w + box.h) ? total : 0);
  const alongCount = (total, every) => Math.min(MOST_ALONG, Math.max(4, Math.round(total / every)));

  function drawFrame(svg, spec) {
    const { recipe, d, box, unit, inset, paint } = spec;
    const inside = (at) => {
      const by = at * unit + inset;
      return stretch(d, { x: box.x + by, y: box.y + by, w: Math.max(1, box.w - 2 * by), h: Math.max(1, box.h - 2 * by) });
    };
    const probe = (at) => { const path = el('path', { d: inside(at) }); return { path, total: drawable(path.getTotalLength(), box) }; };
    const ink = (color) => paint || color;

    recipe.lines.forEach((line) => {
      const { path, total } = probe(line.at);
      if (!total) return;
      const attrs = { d: path.getAttribute('d'), fill: 'none', 'stroke-width': (line.width * unit).toFixed(2), 'stroke-linejoin': 'round' };
      if (line.opacity) attrs['stroke-opacity'] = line.opacity;
      if (line.cap) attrs['stroke-linecap'] = line.cap;
      if (line.dash) {
        // A whole number of dashes, or two of them would meet where the line closes.
        const [on, off] = line.dash.map((n) => n * unit);
        const fit = total / Math.max(1, Math.round(total / (on + off))) / (on + off);
        attrs['stroke-dasharray'] = `${(on * fit).toFixed(3)} ${(off * fit).toFixed(3)}`;
      }
      const pieces = line.near ? turnsOf(path, total).map((at) => piece(path, total, at, line.near * unit)) : [attrs.d];
      pieces.forEach((part) => {
        const node = el('path', { ...attrs, d: part });
        node.style.stroke = ink(line.color);
        svg.appendChild(node);
      });
    });

    const place = (path, at, total, shapes, across) => {
      const p = path.getPointAtLength(wrap(at, total));
      const turn = headingAt(path, at, total) + (across ? 90 : 0);
      shapes.forEach((shape) => {
        const node = el('path', { d: shape.d, transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${(turn + (shape.turn || 0)).toFixed(1)}) scale(${(unit * (shape.scale || 1)).toFixed(3)})` });
        node.style.fill = ink(shape.fill);
        svg.appendChild(node);
      });
    };
    if (recipe.along) {
      const { path, total } = probe(recipe.along.at);
      const count = alongCount(total, recipe.along.every * unit);
      for (let i = 0; total && i < count; i++) place(path, (i + 0.5) * total / count, total, recipe.along.shapes, false);
    }
    if (recipe.marks) {
      const { path, total } = probe(recipe.marks.at);
      for (const at of total ? turnsOf(path, total) : []) place(path, at, total, recipe.marks.shapes, true);
    }
  }

  // The stretch of a line around one turn.
  function piece(path, total, at, reach) {
    const steps = 24;
    const points = Array.from({ length: steps + 1 }, (_, i) => path.getPointAtLength(wrap(at - reach + 2 * reach * i / steps, total)));
    return points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  }

  const paletteColor = (color) => (color === 'accent' ? 'var(--accent)' : color);

  // The layer for a frame of ours on an outline: `draw(width, height)` paints it for that
  // size. Null for a picture of the person's own, which has no lines to follow.
  function build(frame, d, fit) {
    const recipe = frame && RECIPES[frame.preset];
    if (!recipe || !d) return null;
    const node = document.createElement('div');
    node.className = 'tile-decor-frame is-shaped';
    node.setAttribute('aria-hidden', 'true');
    if (frame.anim) node.dataset.anim = frame.anim;
    if (frame.when) node.dataset.when = frame.when;
    const glow = document.createElement('div');
    glow.className = 'tile-decor-frame-glow';
    if (typeof frame.opacity === 'number') glow.style.opacity = String(frame.opacity / 100);
    const tint = frame.tint ? paletteColor(frame.tint) : '';
    if (frame.glow) glow.style.filter = window.TileDecorLight.artGlowFilter(frame.glow, tint || recipe.lines[0].color);
    const svg = el('svg', { width: '100%', height: '100%' });
    glow.appendChild(svg);
    node.appendChild(glow);

    let drawn = '';
    const draw = (width, height) => {
      const size = `${width}x${height}`;
      if (!width || !height || size === drawn) return;
      drawn = size;
      const side = Math.min(width, height);
      const box = fit === 'fit'
        ? { x: (width - side) / 2, y: (height - side) / 2, w: side, h: side }
        : { x: 0, y: 0, w: width, h: height };
      svg.replaceChildren();
      let paint = tint;
      if (tint && frame.tint2) {
        const id = `tileframe-${++build.count}`;
        const ramp = el('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: box.x, y1: box.y, x2: box.x + box.w, y2: box.y + box.h });
        [[0, tint], [1, frame.tint2]].forEach(([offset, color]) => { const stop = el('stop', { offset }); stop.style.stopColor = color; ramp.appendChild(stop); });
        svg.appendChild(ramp);
        paint = `url(#${id})`;
      }
      drawFrame(svg, { recipe, d, box, unit: (frame.width || UNIT) / UNIT, inset: frame.inset || 0, paint });
    };
    return { node, draw, band: band(frame) };
  }
  build.count = 0;

  const api = { build, stretch, drawable, alongCount, RECIPES };
  if (typeof window !== 'undefined') window.TileShapeFrame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
