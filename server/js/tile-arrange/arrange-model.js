'use strict';

// Where a tile lands when it is dragged, resized or added: pure geometry, no page and no pointer.
//
// GridStack answered this until 5.5.0 by pushing whatever was in the way downwards, with no floor:
// a tile dropped on another sent it, and the ones under it, below the screen (Discord, 26 Dec 2026).
// Here the page is a surface of fixed size. A tile lands in free room, shares the tile it is dropped
// on, or trades places with it, and nothing else on the page moves.
//
// `page` = { cols, rows, minW, minH, tiles: [{ id, x, y, w, h }] }, in grid cells. Points are in
// cells too, with fractions. Every answer is a map { id: { x, y, w, h } } of the tiles that change.
(() => {
  // Rows a page is given before it is arranged: enough to halve a tile twice.
  const FINE_ROWS = 16;
  // How near, in cells, an edge has to come to a line to take it.
  const PULL = 0.9;
  // The middle of a tile, as a share of each side, where a drop trades places or makes a tab.
  const CORE = 0.4;

  const rectOf = ({ x, y, w, h }) => ({ x, y, w, h });
  const same = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  const holds = (r, px, py) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;
  const spans = (a, b, at, size) => a[at] < b[at] + b[size] && b[at] < a[at] + a[size];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const X = { at: 'x', size: 'w', cross: 'y', crossSize: 'h', min: 'minW', all: 'cols' };
  const Y = { at: 'y', size: 'h', cross: 'x', crossSize: 'w', min: 'minH', all: 'rows' };

  /** The same page with rows fine enough to share a tile. Nothing moves on screen: the rows get shorter. */
  function finer(page) {
    const k = page.rows < FINE_ROWS ? Math.ceil(FINE_ROWS / page.rows) : 1;
    if (k === 1) return page;
    return { ...page, rows: page.rows * k, tiles: page.tiles.map((t) => ({ ...t, y: t.y * k, h: t.h * k })) };
  }

  // Lines an edge can take on one axis: the other tiles' edges, and the page's thirds and quarters.
  function linesOf(page, others, ax) {
    const all = page[ax.all];
    const lines = new Set([0, all]);
    for (const part of [3, 4]) for (let i = 1; i < part; i++) if (Number.isInteger(all * i / part)) lines.add(all * i / part);
    for (const t of others) lines.add(t[ax.at]).add(t[ax.at] + t[ax.size]);
    return [...lines];
  }

  function pulled(v, lines) {
    let best = Math.round(v);
    let near = PULL;
    for (const line of lines) {
      const d = Math.abs(line - v);
      if (d < near) { near = d; best = line; }
    }
    return best;
  }

  /** The largest free rectangles that hold a point. */
  function roomsAt(page, others, px, py) {
    if (px < 0 || py < 0 || px >= page.cols || py >= page.rows) return [];
    const tops = [0, ...others.map((t) => t.y + t.h)].filter((y) => y <= py);
    const ends = [page.rows, ...others.map((t) => t.y)].filter((y) => y > py);
    const rooms = [];
    for (const y of new Set(tops)) {
      for (const end of new Set(ends)) {
        const inRows = others.filter((t) => t.y < end && t.y + t.h > y);
        if (inRows.some((t) => px >= t.x && px < t.x + t.w)) continue;
        const x = Math.max(0, ...inRows.filter((t) => t.x + t.w <= px).map((t) => t.x + t.w));
        const right = Math.min(page.cols, ...inRows.filter((t) => t.x > px).map((t) => t.x));
        rooms.push({ x, y, w: right - x, h: end - y });
      }
    }
    return rooms.filter((r) => r.w >= page.minW && r.h >= page.minH);
  }

  // One axis of a tile inside a free room: where it was let go, pulled to a line, with no strip left
  // beside it too thin for another tile.
  function settle(want, size, room, page, others, ax) {
    const lo = room[ax.at];
    const hi = lo + room[ax.size];
    const least = page[ax.min];
    if (size >= room[ax.size] || room[ax.size] - size < least) return { at: lo, size: room[ax.size] };
    const lines = linesOf(page, others, ax);
    const start = pulled(want, lines);
    const end = pulled(want + size, lines) - size;
    const at = clamp(Math.abs(end - want) < Math.abs(start - want) ? end : start, lo, hi - size);
    if (at - lo > 0 && at - lo < least) return { at: lo, size };
    if (hi - at - size > 0 && hi - at - size < least) return { at: hi - size, size };
    return { at, size };
  }

  function landInRoom(page, others, tile, px, py, grab) {
    const want = { x: px - grab.fx * tile.w, y: py - grab.fy * tile.h };
    const rooms = roomsAt(page, others, px, py);
    if (!rooms.length) return null;
    const cost = (r) => {
      const short = Math.max(0, tile.w - r.w) * tile.h + Math.max(0, tile.h - r.h) * tile.w;
      const off = Math.abs(clamp(want.x, r.x, Math.max(r.x, r.x + r.w - tile.w)) - want.x)
        + Math.abs(clamp(want.y, r.y, Math.max(r.y, r.y + r.h - tile.h)) - want.y);
      return short * 100 + off - (r.w * r.h) / 1e4;
    };
    const room = rooms.reduce((best, r) => (cost(r) < cost(best) ? r : best));
    const h = settle(want.x, tile.w, room, page, others, X);
    const v = settle(want.y, tile.h, room, page, others, Y);
    return { x: h.at, y: v.at, w: h.size, h: v.size };
  }

  const SIDES = Object.freeze({ left: [X, true], right: [X, false], top: [Y, true], bottom: [Y, false] });

  // `tile` takes one side of `target`. Side by side already, the two change order and keep their sizes.
  function share(page, tile, target, side) {
    const [ax, first] = SIDES[side];
    const [lead, tail] = first ? [tile, target] : [target, tile];
    const beside = tile[ax.cross] === target[ax.cross] && tile[ax.crossSize] === target[ax.crossSize]
      && (tile[ax.at] + tile[ax.size] === target[ax.at] || target[ax.at] + target[ax.size] === tile[ax.at]);
    const from = beside ? Math.min(tile[ax.at], target[ax.at]) : target[ax.at];
    const total = beside ? tile[ax.size] + target[ax.size] : target[ax.size];
    const size = beside ? lead[ax.size] : Math.floor(total / 2);
    if (size < page[ax.min] || total - size < page[ax.min]) return null;
    const base = rectOf(target);
    return {
      [lead.id]: { ...base, [ax.at]: from, [ax.size]: size },
      [tail.id]: { ...base, [ax.at]: from + size, [ax.size]: total - size },
    };
  }

  // The middle of a tile, in cells: a share of it, never smaller than the two keys drawn there need nor
  // larger than they are (`page.core`), and always with an edge left around it for the sides.
  function coreOf(page, target) {
    const { least = { w: 0, h: 0 }, most = { w: Infinity, h: Infinity } } = page.core || {};
    const along = (k) => Math.min(Math.max(CORE * target[k], least[k]), most[k], 0.7 * target[k]);
    return { w: along('w'), h: along('h') };
  }

  function sideAt(page, target, px, py) {
    const core = coreOf(page, target);
    const u = (px - target.x) / target.w;
    const v = (py - target.y) / target.h;
    if (Math.abs(u - 0.5) * target.w < core.w / 2 && Math.abs(v - 0.5) * target.h < core.h / 2) return u < 0.5 ? 'swap' : 'tab';
    if (Math.min(u, 1 - u) < Math.min(v, 1 - v)) return u < 0.5 ? 'left' : 'right';
    return v < 0.5 ? 'top' : 'bottom';
  }

  /**
   * What letting go of tile `id` at a point does.
   * @returns {{ kind: string, side?: string, target?: string, rects: Record<string, object> }}
   */
  function drop(page, id, px, py, grab = { fx: 0.5, fy: 0.5 }) {
    const tile = page.tiles.find((t) => t.id === id);
    const others = page.tiles.filter((t) => t.id !== id);
    const stay = { kind: 'stay', rects: {} };
    if (!tile) return stay;
    const target = others.find((t) => holds(t, px, py));
    if (!target) {
      const rect = landInRoom(page, others, tile, px, py, grab);
      return !rect || same(rect, tile) ? stay : { kind: 'free', rects: { [id]: rect } };
    }
    const side = sideAt(page, target, px, py);
    if (side === 'tab') return { kind: 'tab', side, target: target.id, rects: {} };
    const rects = side === 'swap' ? null : share(page, tile, target, side);
    // A tile too small to be shared can still trade places.
    if (!rects) return { kind: 'swap', side: 'swap', target: target.id, rects: { [id]: rectOf(target), [target.id]: rectOf(tile) } };
    return same(rects[id], tile) ? { ...stay, target: target.id } : { kind: 'share', side, target: target.id, rects };
  }

  // One edge of a tile moved to `value`. Growing takes free room, then the neighbours' down to their
  // least size; shrinking leaves the room free.
  function moveEdge(page, tiles, id, ax, atStart, value) {
    const me = tiles.find((t) => t.id === id);
    const others = tiles.filter((t) => t.id !== id);
    const start = me[ax.at];
    const end = start + me[ax.size];
    const inWay = others.filter((t) => spans(t, me, ax.cross, ax.crossSize) && (atStart ? t[ax.at] < start : t[ax.at] + t[ax.size] > end));
    let to = pulled(value, linesOf(page, others, ax));
    const leastOf = (t) => Math.min(page[ax.min], t[ax.size]);
    if (atStart) {
      to = Math.min(Math.max(to, 0, ...inWay.map((t) => t[ax.at] + leastOf(t))), end - leastOf(me));
      me[ax.at] = to;
      me[ax.size] = end - to;
      for (const t of inWay) if (t[ax.at] + t[ax.size] > to) t[ax.size] = to - t[ax.at];
    } else {
      to = Math.max(Math.min(to, page[ax.all], ...inWay.map((t) => t[ax.at] + t[ax.size] - leastOf(t))), start + leastOf(me));
      me[ax.size] = to - start;
      for (const t of inWay) if (t[ax.at] < to) { t[ax.size] -= to - t[ax.at]; t[ax.at] = to; }
    }
  }

  function changed(before, after) {
    const rects = {};
    after.forEach((t, i) => { if (!same(t, before[i])) rects[t.id] = rectOf(t); });
    return rects;
  }

  /** A corner of tile `id` pulled to a point: 'se' (bottom right) or 'nw' (top left). */
  function pullCorner(page, id, corner, px, py) {
    const tiles = page.tiles.map((t) => ({ ...t }));
    if (!tiles.some((t) => t.id === id)) return {};
    moveEdge(page, tiles, id, X, corner === 'nw', px);
    moveEdge(page, tiles, id, Y, corner === 'nw', py);
    return changed(page.tiles, tiles);
  }

  /**
   * The lines two tiles or more meet on, each with the tiles before and after it: moving one makes
   * the tiles of one side larger and the others smaller, so the page stays full.
   */
  function seams(page) {
    const found = [];
    for (const ax of [X, Y]) {
      const lines = new Set(page.tiles.map((t) => t[ax.at] + t[ax.size]).filter((v) => v < page[ax.all]));
      for (const at of lines) {
        const left = page.tiles.filter((t) => t[ax.at] + t[ax.size] === at).map((t) => ({ t, before: true }));
        const right = page.tiles.filter((t) => t[ax.at] === at).map((t) => ({ t, before: false }));
        const pool = [...left, ...right];
        while (pool.length) {
          const group = [pool.shift()];
          for (const one of group) {
            for (let i = pool.length - 1; i >= 0; i--) {
              if (pool[i].before !== one.before && spans(pool[i].t, one.t, ax.cross, ax.crossSize)) group.push(...pool.splice(i, 1));
            }
          }
          const before = group.filter((g) => g.before).map((g) => g.t);
          const after = group.filter((g) => !g.before).map((g) => g.t);
          if (!before.length || !after.length) continue;
          const from = Math.max(Math.min(...before.map((t) => t[ax.cross])), Math.min(...after.map((t) => t[ax.cross])));
          const to = Math.min(Math.max(...before.map((t) => t[ax.cross] + t[ax.crossSize])), Math.max(...after.map((t) => t[ax.cross] + t[ax.crossSize])));
          found.push({ axis: ax.at, at, from, to, before: before.map((t) => t.id), after: after.map((t) => t.id) });
        }
      }
    }
    return found;
  }

  /** A seam moved to `value`, as far as the tiles on both sides allow. */
  function moveSeam(page, seam, value) {
    const ax = seam.axis === 'x' ? X : Y;
    const tiles = page.tiles.map((t) => ({ ...t }));
    const pick = (ids) => tiles.filter((t) => ids.includes(t.id));
    const before = pick(seam.before);
    const after = pick(seam.after);
    const others = tiles.filter((t) => !seam.before.includes(t.id) && !seam.after.includes(t.id));
    const least = (t) => Math.min(page[ax.min], t[ax.size]);
    // A tile that is not on the seam can still stand in the way of a longer one that is.
    const beyond = others.filter((t) => t[ax.at] >= seam.at && before.some((b) => spans(t, b, ax.cross, ax.crossSize))).map((t) => t[ax.at]);
    const behind = others.filter((t) => t[ax.at] + t[ax.size] <= seam.at && after.some((a) => spans(t, a, ax.cross, ax.crossSize))).map((t) => t[ax.at] + t[ax.size]);
    const lo = Math.max(...before.map((t) => t[ax.at] + least(t)), ...behind);
    const hi = Math.min(...after.map((t) => t[ax.at] + t[ax.size] - least(t)), ...beyond);
    const to = clamp(pulled(value, linesOf(page, others, ax)), lo, hi);
    for (const t of before) t[ax.size] = to - t[ax.at];
    for (const t of after) { t[ax.size] += t[ax.at] - to; t[ax.at] = to; }
    return changed(page.tiles, tiles);
  }

  // Shares of the page the size button goes through, smallest first.
  const STEPS = Object.freeze([[1 / 4, 1 / 2], [1 / 3, 1 / 2], [1 / 2, 1 / 2], [1 / 3, 1], [1 / 2, 1], [2 / 3, 1], [1, 1]]);

  /** The next size of a tile the page has room for, taking it from the neighbours like a pulled corner. */
  function nextSize(page, id) {
    const tile = page.tiles.find((t) => t.id === id);
    if (!tile) return {};
    const sizes = STEPS.map(([w, h]) => ({ w: Math.round(page.cols * w), h: Math.round(page.rows * h) }));
    const area = tile.w * tile.h;
    const next = [...sizes.filter((s) => s.w * s.h > area), ...sizes.filter((s) => s.w * s.h <= area)];
    for (const s of next) {
      if (s.w === tile.w && s.h === tile.h) continue;
      const rects = pullCorner(page, id, 'se', tile.x + s.w, tile.y + s.h);
      const got = rects[id];
      if (got && got.w === s.w && got.h === s.h) return rects;
    }
    return {};
  }

  /**
   * A new tile in free room `hole`: about half the page tall at least, and with no strip left beside
   * or under it too thin for another tile.
   */
  function fillRoom(hole, want, page) {
    const fit = (size, room, least) => (room - size < least ? room : size);
    const h = Math.min(hole.h, Math.max(want.h, Math.round(page.rows / 2)));
    return { x: hole.x, y: hole.y, w: fit(Math.min(want.w, hole.w), hole.w, page.minW), h: fit(h, hole.h, page.minH) };
  }

  const api = { coreOf, finer, drop, pullCorner, seams, moveSeam, nextSize, fillRoom, roomsAt };
  if (typeof window !== 'undefined') window.ArrangeModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
