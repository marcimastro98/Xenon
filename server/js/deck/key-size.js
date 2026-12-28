'use strict';
// Deck keys larger than one cell. A page stays a flat list of cols x rows slots: a large key sits in
// the slot of its top left corner and says how many cells it takes (key.w, key.h, absent when 1);
// the slots under the rest of it stay empty. An older Xenon drops the two numbers and shows a
// normal key in the same place.
//
// Pure and requireable: the Deck model uses it on the page (window.DeckKeySize), on the server, in
// the Maker and in the tests. No key is ever lost here: one that has to give way moves.
(() => {
  const SPAN_MAX = 4;
  const GRID_MAX = 8;
  // The sizes offered by name, smallest first. Dragging a corner gives any other up to SPAN_MAX.
  const PRESETS = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2], [4, 1], [4, 2], [3, 3]];
  const STRETCH_GAIN = 1.15;   // another arrangement only for clearly bigger keys...
  const FILLS = 0.6;           // ...and only where the saved one leaves this much of the tile unused
  const NO_HOLE_SHARE = 0.7;   // how much smaller keys may get for a drawing with no hole in it
  const SAME_SHAPE = Math.log(1.4);   // two tiles this close in proportion show the same arrangement

  const whole = (v) => { const n = Math.round(Number(v)); return n >= 1 ? Math.min(n, SPAN_MAX) : 1; };
  const spanOf = (key) => ({ w: whole(key?.w), h: whole(key?.h) });
  const isLarge = (key) => { const s = spanOf(key); return s.w > 1 || s.h > 1; };

  function setSpan(key, w, h) {
    if (w > 1) key.w = w; else delete key.w;
    if (h > 1) key.h = h; else delete key.h;
  }

  // Every key of a page with the cells it covers, in reading order.
  function rectsOf(keys, cols) {
    const out = [];
    keys.forEach((key, slot) => {
      if (key) out.push({ key, slot, x: slot % cols, y: Math.floor(slot / cols), ...spanOf(key) });
    });
    return out;
  }
  const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  /** Slots a page needs to show its keys whole at this many columns. */
  function slotsNeeded(keys, cols) {
    return rectsOf(keys, cols).reduce((most, r) => {
      const w = Math.min(r.w, cols - r.x);
      return Math.max(most, (r.y + r.h - 1) * cols + r.x + w);
    }, 0);
  }

  /** Makes a page true to its grid: a key that would leave it, or cover another, gets smaller. */
  function settle(keys, cols, rows) {
    const rects = rectsOf(keys, cols);
    for (const r of rects) {
      let w = Math.min(r.w, cols - r.x);
      let h = Math.min(r.h, rows - r.y);
      const clear = () => rects.every((o) => o === r || !meets({ ...r, w, h }, { x: o.x, y: o.y, w: o.done ? o.w : 1, h: o.done ? o.h : 1 }));
      while ((w > 1 || h > 1) && !clear()) { if (w >= h) w -= 1; else h -= 1; }
      r.w = w; r.h = h; r.done = true;
      setSpan(r.key, w, h);
    }
    return keys;
  }

  // The first place, reading order, where w x h cells are free of `taken`; null when there is none.
  function freePlace(taken, cols, rows, w, h) {
    for (let y = 0; y + h <= rows; y += 1) {
      for (let x = 0; x + w <= cols; x += 1) {
        if (!taken.some((r) => meets(r, { x, y, w, h }))) return { x, y };
      }
    }
    return null;
  }

  /** The first slot where a w x h key fits on this page, or -1. A cell under a large key is taken. */
  function freeSlot(keys, cols, rows, w = 1, h = 1) {
    const at = freePlace(rectsOf(keys, cols), cols, rows, Math.min(w, cols), h);
    return at ? at.y * cols + at.x : -1;
  }

  function toKeys(rects, cols, rows) {
    const keys = new Array(cols * rows).fill(null);
    for (const r of rects) { setSpan(r.key, r.w, r.h); keys[r.y * cols + r.x] = r.key; }
    return keys;
  }

  // Seats `loose` keys around the ones already placed: each in the first free place, then in a new
  // row, then left over for another page.
  function seat(placed, loose, cols, rows) {
    let height = rows;
    const spill = [];
    for (const r of loose) {
      const w = Math.min(r.w, cols);
      let at = freePlace(placed, cols, height, w, r.h);
      while (!at && height < GRID_MAX) { height += 1; at = freePlace(placed, cols, height, w, r.h); }
      if (at) placed.push({ ...r, ...at, w }); else spill.push(r.key);
    }
    return { keys: toKeys(placed, cols, height), rows: height, spill };
  }

  /**
   * One key at another size. Its corner stays where it is unless the grid ends there.
   * → { keys, rows, slot, spill }: `spill` are keys with no room left on this page.
   */
  function resize(keys, cols, rows, slot, w, h) {
    const rects = rectsOf(keys, cols);
    const me = rects.find((r) => r.slot === slot);
    if (!me) return { keys, rows, slot, spill: [] };
    me.w = Math.min(whole(w), cols); me.h = whole(h);
    me.x = Math.min(me.x, cols - me.w);
    if (me.y + me.h > rows) me.y = Math.max(0, rows - me.h);
    const height = Math.max(rows, me.y + me.h);
    const others = rects.filter((r) => r !== me);
    const out = seat([me, ...others.filter((r) => !meets(r, me))], others.filter((r) => meets(r, me)), cols, height);
    return { ...out, slot: me.y * cols + me.x };
  }

  /**
   * One key carried so that its corner lands on `to`. The keys it lands on take its old place when
   * they fit there, as two keys that swap; otherwise the first free one. Where that would make the page
   * longer the others close up around it, or the two trade places, sizes included. → as resize().
   */
  function move(keys, cols, rows, from, to) {
    const out = carry(keys, cols, rows, from, to);
    if (out.rows === rows && !out.spill.length) return out;
    return closeUp(keys, cols, rows, from, to) || trade(keys, cols, rows, from, to) || out;
  }

  const under = (rects, cols, slot) => rects.find((r) => meets(r, { x: slot % cols, y: Math.floor(slot / cols), w: 1, h: 1 }));

  // The page laid again in reading order with the key where it was dropped; null when it does not fit.
  function closeUp(keys, cols, rows, from, to) {
    const rects = rectsOf(keys, cols);
    const me = rects.find((r) => r.slot === from);
    const order = rects.filter((r) => r !== me);
    const met = under(order, cols, to);
    order.splice(met ? order.indexOf(met) + (to > from ? 1 : 0) : order.filter((r) => r.slot < to).length, 0, me);
    const placed = [];
    for (const r of order) {
      const at = freePlace(placed, cols, rows, r.w, r.h);
      if (!at) return null;
      placed.push({ ...r, ...at });
    }
    const mine = placed.find((r) => r.key === me.key);
    if (under([mine], cols, to) !== mine) return null;
    return { keys: toKeys(placed, cols, rows), rows, spill: [], slot: mine.y * cols + mine.x };
  }

  function trade(keys, cols, rows, from, to) {
    const rects = rectsOf(keys, cols);
    const me = rects.find((r) => r.slot === from);
    const met = under(rects, cols, to);
    if (!met || met === me) return null;
    [me.key, met.key] = [met.key, me.key];
    return { keys: toKeys(rects, cols, rows), rows, spill: [], slot: met.slot };
  }

  function carry(keys, cols, rows, from, to) {
    const rects = rectsOf(keys, cols);
    const me = rects.find((r) => r.slot === from);
    if (!me || !(to >= 0 && to < cols * rows)) return { keys, rows, slot: from, spill: [] };
    const old = { x: me.x, y: me.y, w: me.w, h: me.h };
    me.x = Math.min(to % cols, cols - me.w);
    me.y = Math.max(0, Math.min(Math.floor(to / cols), rows - me.h));
    const others = rects.filter((r) => r !== me);
    const placed = [me, ...others.filter((r) => !meets(r, me))];
    const loose = [];
    for (const r of others.filter((o) => meets(o, me))) {
      // The same step the other way: what was under the right half of a wide key goes under its left.
      const back = { ...r, x: old.x + (r.x - me.x), y: old.y + (r.y - me.y) };
      const inside = back.x >= 0 && back.y >= 0 && back.x + r.w <= cols && back.y + r.h <= rows;
      if (inside && !placed.some((p) => meets(p, back))) placed.push(back); else loose.push(r);
    }
    return { ...seat(placed, loose, cols, rows), slot: me.y * cols + me.x };
  }

  /** A page of another grid: the same places while they exist, else reading order. No key is lost. */
  function regrid(keys, fromCols, cols, rows) {
    const rects = rectsOf(keys, fromCols);
    const stay = rects.filter((r) => r.x + r.w <= cols && r.y + r.h <= rows);
    return seat(stay, rects.filter((r) => !stay.includes(r)), cols, rows);
  }

  /**
   * Every page of a profile on another grid, which is never smaller than the widest key or the fullest
   * page: no key is lost.
   * @param {Array<Array<object | null>>} pages
   * @param {{ cols: number, rows: number }} from the grid they are on
   */
  function regridAll(pages, from, cols, rows) {
    const laidOn = (w, h) => pages.map((keys) => regrid(keys, from.cols, w, h));
    const spills = (w) => laidOn(w, rows).some((page) => page.spill.length);
    let c = Math.max(cols, ...pages.flat().map((key) => spanOf(key).w));
    while (c < GRID_MAX && spills(c)) c += 1;
    const own = spills(c);                  // the grid they are on always holds them
    if (own) c = from.cols;
    const laid = laidOn(c, own ? Math.max(rows, from.rows) : rows);
    const r = Math.max(rows, ...laid.map((page) => page.rows));
    return { cols: c, rows: r, pages: laid.map(({ keys }) => Array.from({ length: c * r }, (_, slot) => keys[slot] || null)) };
  }

  /** Keys in the order they are worth a place, each in the first one it fits. → the pages, as key lists. */
  function lay(list, cols, rows) {
    const pages = [];
    for (const key of list.filter(Boolean)) {
      const own = spanOf(key);
      const size = { w: Math.min(own.w, cols), h: Math.min(own.h, rows) };
      const page = pages.find((rects) => freePlace(rects, cols, rows, size.w, size.h)) || pages[pages.push([]) - 1];
      page.push({ key, ...size, ...freePlace(page, cols, rows, size.w, size.h) });
    }
    return pages.map((rects) => toKeys(rects, cols, rows));
  }

  /** Whether every large key of a page has its cells free, as settle() would leave it. */
  function isSettled(keys, cols, rows) {
    const rects = rectsOf(keys, cols);
    return rects.every((r) => r.x + r.w <= cols && r.y + r.h <= rows && rects.every((o) => o === r || !meets(o, r)));
  }

  // ── Drawing: a page whose saved arrangement does not suit this tile ──

  // The cells no key covers, in reading order.
  function freeCells(rects, cols, rows) {
    return Array.from({ length: cols * rows }, (_, at) => ({ x: at % cols, y: Math.floor(at / cols), w: 1, h: 1 })).filter((cell) => !rects.some((r) => meets(r, cell)));
  }

  /** The page in reading order over `cols` columns, small keys filling the gaps. What is left free goes
   *  to the keys, but for as many places as the page still has `open`: one of those is always drawn. */
  function flow(keys, fromCols, cols, open = 0) {
    const placed = [];
    for (const r of rectsOf(keys, fromCols)) {
      const w = Math.min(r.w, cols);
      const at = freePlace(placed, cols, GRID_MAX * GRID_MAX, w, r.h);
      placed.push({ ...r, ...at, w });
    }
    let rows = placed.reduce((m, r) => Math.max(m, r.y + r.h), 1);
    if (open && !freeCells(placed, cols, rows).length) rows += 1;
    const free = freeCells(placed, cols, rows);
    const layout = (places) => {
      const own = placed.map((r) => ({ ...r }));
      const held = places.map((cell) => ({ ...cell, key: null }));
      spread(own, held, cols, rows);
      spread(held, own, cols, rows);
      return [...own, ...held];
    };
    let rects = layout(free.slice(free.length - Math.min(open, free.length)));
    const bare = freeCells(rects, cols, rows);
    if (open && bare.length) {   // cells no key can take: they are the places to add one, before the others
      const isBare = (cell) => bare.some((o) => meets(o, cell));
      rects = layout([...free.filter(isBare), ...free.filter((cell) => !isBare(cell)).reverse()].slice(0, open));
    }
    return { cols, rows, rects, full: !freeCells(rects, cols, rows).length };
  }

  // What is left free goes to the `rects` beside it, the largest first; never what the `others` cover.
  function spread(rects, others, cols, rows) {
    for (const r of rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)) {
      const free = (x, y, w, h) => x >= 0 && y >= 0 && x + w <= cols && y + h <= rows && ![...rects, ...others].some((o) => o !== r && meets(o, { x, y, w, h }));
      while (r.h < SPAN_MAX && free(r.x, r.y + r.h, r.w, 1)) r.h += 1;
      while (r.w < SPAN_MAX && free(r.x + r.w, r.y, 1, r.h)) r.w += 1;
      while (r.w < SPAN_MAX && free(r.x - 1, r.y, 1, r.h)) { r.x -= 1; r.w += 1; }
      while (r.h < SPAN_MAX && free(r.x, r.y - 1, r.w, 1)) { r.y -= 1; r.h += 1; }
    }
  }

  // Whether a page was arranged by hand on a tile of these proportions (profile.madeFor, width / height).
  const suits = (box, madeFor) => madeFor > 0 && Math.abs(Math.log(box.w / box.h / madeFor)) < SAME_SHAPE;
  const sideOf = (box, cols, rows) => Math.min((box.w - (cols - 1) * box.gap) / cols, (box.h - (rows - 1) * box.gap) / rows);

  /**
   * How a page is drawn in a box { w, h, gap }, or in a phone's column { w, gap, tall: true } that
   * grows with its rows. → { cols, rows, rects, saved }: `saved` is true for the page as arranged; a rect
   * with no key is a place to add one.
   * open: how many free places it still has, for one being edited. madeFor: the tile it was arranged on.
   */
  function drawn(keys, cols, rows, box, open = 0, madeFor = 0) {
    const asSaved = { cols, rows, rects: rectsOf(keys, cols), saved: true };
    if (!box || !(box.w > 20) || !asSaved.rects.length) return asSaved;
    if (box.tall) {
      const fits = Math.max(2, Math.min(cols, Math.round(box.w / 86)));
      if (fits >= cols) return asSaved;
      const own = flow(keys, cols, fits, open);
      const wider = own.full || fits < 3 ? own : flow(keys, cols, fits - 1, open);
      return { ...(wider.full ? wider : own), saved: false };
    }
    if (!(box.h > 20) || suits(box, madeFor)) return asSaved;
    const own = sideOf(box, cols, rows);
    if ((own * own * cols * rows) / (box.w * box.h) >= FILLS) return asSaved;
    const others = Array.from({ length: GRID_MAX }, (_, i) => flow(keys, cols, i + 1, open))
      .filter((o) => o.rows <= GRID_MAX)
      .map((o) => ({ ...o, saved: false, side: sideOf(box, o.cols, o.rows) }))
      .filter((o) => o.side > own * STRETCH_GAIN)
      .sort((a, b) => b.side - a.side);
    const best = others[0];
    if (!best) return asSaved;
    // One with no hole left in it, unless its keys would be much smaller.
    return others.find((o) => o.full && o.side >= best.side * NO_HOLE_SHARE) || best;
  }

  const api = { SPAN_MAX, PRESETS, spanOf, isLarge, setSpan, rectsOf, slotsNeeded, settle, freeSlot, resize, move, regrid, regridAll, lay, isSettled, freeCells, flow, drawn, suits, toKeys };
  if (typeof window !== 'undefined') window.DeckKeySize = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
