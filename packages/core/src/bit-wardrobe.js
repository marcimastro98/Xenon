;((root, factory) => {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const art = node
    ? { ...require('./bit-art-head.js'), ...require('./bit-art-body.js'), ...require('./bit-art-hand.js') }
    : { ...root.Xenon.bitArtHead, ...root.Xenon.bitArtBody, ...root.Xenon.bitArtHand };
  const mod = factory(art);
  if (node) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.bitWardrobe = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, (ART) => {
  'use strict';

  /* What a personal Bit can wear, as plain data on Bit's 12x12 grid, in half cells: drawn twice as fine as
   * the body and in a thing's own colours, so it is known at a glance on any Bit (bit-art-*.js). A fill is
   * '#rrggbb' or a role of the Bit's own palette ('body', 'accent', 'shadow', 'cream', 'line', 'ink').
   * One item per slot; `back` is drawn behind the body, the rest over it, face items under the eyes so
   * Bit always looks out (a part may set `layer` itself). A hat may cover the antenna: its tip, which
   * shows the mood, is always drawn on top (bit.js). Every item stays above the floor and fits every mood
   * pose (where a big move such as moonwalk would take it off the stage, x -3..15 y -5..12, bit.js sets it
   * down for that clip), and has no hearts, confetti or glows: validate() and the Bit Lab check it. Ids are
   * permanent (owned items are stored by id). A season item has its season (SEASONS) and a shop
   * item its fixed price in Sparks. A supporters' item (its month 'YYYY-MM', one a month) and any
   * newer shop item come from the hub (addItems), in half cells as `fine` beside the whole cells an
   * older version draws (`layers`); both are kept through the hub's key entryOf(item) (server/bit/keep.js).
   * Beyond the body, four more places (PLACES), one thing each: a ride under its feet (Bit stands
   * on it), a prop on the floor beside it, its home behind everything, and a move: how it
   * teleports, whose cells are the bits that fly (MOVE_BASES, params). Every item but a move comes with its
   * act, what Bit does with it (bit-acts-kit.js): bit-acts.test.mjs refuses one without. */

  const SLOTS = Object.freeze(['head', 'face', 'neck', 'back', 'feet', 'hand']);
  const PLACES = Object.freeze([...SLOTS, 'ride', 'prop', 'home', 'move']);
  const MOVE_BASES = Object.freeze(['crumble', 'beam', 'packet', 'glitch']); // the teleports of warp.js a move builds on
  // Where each place may draw, as edges [x0, x1, y0, y1]: the stage for the body, the two rows a ride
  // lifts Bit by, a move's bits in a 5x5 box. A prop also stays off the body's columns.
  const BOUNDS = Object.freeze({ ride: [-3, 15, 9, 11], move: [0, 5, 0, 5] });
  const STAGE = [-3, 15, -5, 11];
  const BESIDE = [2, 10];
  const CELLS_MAX = Object.freeze({ home: 288, move: 25 }); // a hub item's cells; a home fills the stage
  const maxCells = (slot) => CELLS_MAX[slot] || 160;
  const HALF = 0.5; // what Bit wears is drawn twice as fine as Bit
  const ANTENNA = 6; // its column
  const EYES = [4, 7]; // the column of each, open: a cell wide, from y 4
  const SOURCES = Object.freeze(['trait', 'season', 'supporter', 'shop', 'founder']);
  // The letters of a drawing (bit-art-*.js): a capital is the colour, its small letter the same in the shade.
  const INKS = Object.freeze({
    K: '#20242f', S: '#566178', s: '#363e50', L: '#a9b4c6', W: '#ffffff', w: '#c3ccd8', // black, slate, steel, white
    R: '#ee4b52', r: '#a3263c', P: '#ff9cc0', p: '#d8608f', H: '#ffd9e6', // red, pink, the light on them
    O: '#ff9433', o: '#c4571a', Y: '#ffd44f', y: '#c98a1c', // orange, gold
    G: '#62c96b', g: '#2c8449', C: '#5fd6e0', c: '#2588a6', // green, glass and teal
    B: '#4f8ff0', b: '#2a56ab', V: '#9268e0', v: '#5836a0', I: '#9ccfff', // blue, violet, ice
    N: '#a4673a', n: '#6b3e23', T: '#eab676', t: '#b9803f', E: '#f7e8c6', e: '#cdb387', // brown, tan, cream
    '@': 'body',
  });

  // The rectangles that cover the '#' of `rows`, two letters to a cell: runs along a row, the same run on the
  // next one joined to it.
  function covering(rows, [x, y]) {
    const cells = [];
    let above = [];
    rows.forEach((row, j) => {
      above = [...row.matchAll(/#+/g)].map(({ 0: run, index }) => {
        const same = above.find((r) => r.index === index && r.length === run.length);
        if (same) { same.cell[3] += HALF; return same; }
        const cell = [x + index * HALF, y + j * HALF, run.length * HALF, HALF];
        cells.push(cell);
        return { index, length: run.length, cell };
      });
    });
    return cells;
  }

  // The letters of `ink`, as '#', and those next to one that a later colour (`above`) paints over.
  const spread = (rows, ink, above) => rows.map((row, j) => [...row].map((c, i) => {
    const under = above.includes(c) && [row[i - 1], row[i + 1], rows[j - 1]?.[i], rows[j + 1]?.[i]].includes(ink);
    return c === ink || under ? '#' : '.';
  }).join(''));

  /**
   * A drawing as layers: a colour each, the one it has most of first and every other on top. A colour goes on
   * under the ones over it where they meet: cut edge to edge, the two would show a hairline of what is behind
   * them where a cell ends inside a pixel.
   * @param {object|object[]} art `{ at: [x, y], rows, layer?, inks? }` with `at` in cells, or a list of them
   */
  function drawn(art) {
    return [].concat(art).flatMap(({ at, rows, layer, inks = INKS }) => {
      const count = {};
      for (const ink of rows.join('').replaceAll('.', '')) count[ink] = (count[ink] || 0) + 1;
      const order = Object.keys(count).sort((a, b) => count[b] - count[a]);
      return order.map((ink, i) => ({ fill: inks[ink], ...(layer && { layer }), cells: covering(spread(rows, ink, order.slice(i + 1)), at) }));
    });
  }

  /** @typedef {{ id: string, slot: string, source: string, season?: string, month?: string, price?: number, layers: readonly object[], fine?: readonly object[], names?: Record<string, string>, offered?: boolean }} WardrobeItem */
  /** @type {(id: string, slot: string, source: string, extra?: { season?: string, month?: string, price?: number }) => Readonly<WardrobeItem>} */
  const I = (id, slot, source, extra = {}) => Object.freeze({ id, slot, source, ...extra, layers: Object.freeze(drawn(ART[id])) });
  const S = (season) => ({ season });
  const P = (price) => ({ price });

  // When each season's items are given: [month, day] to [month, day], both kept.
  // 'birthday' is the Bit's own week, from the day it hatched (server/bit/seasons.js).
  const SEASONS = Object.freeze({
    winter: [[12, 1], [2, 29]],
    christmas: [[12, 15], [12, 31]],
    spring: [[3, 20], [6, 20]],
    summer: [[6, 21], [9, 22]],
    halloween: [[10, 15], [11, 2]],
    birthday: null,
  });

  // In this order for good: a newborn's gift is picked by its place in it (birthItem).
  const ITEMS = Object.freeze([
    I('beanie', 'head', 'shop', P(50)),
    I('cap', 'head', 'shop', P(50)),
    I('nightcap', 'head', 'trait'),
    I('headband', 'head', 'trait'),
    I('flower', 'head', 'season', S('spring')),
    I('headset', 'head', 'trait'),
    I('earbuds', 'head', 'trait'),
    I('glasses', 'face', 'trait'),
    I('monocle', 'face', 'shop', P(150)),
    I('scarf', 'neck', 'season', S('winter')),
    I('bowtie', 'neck', 'shop', P(50)),
    I('medal', 'neck', 'founder'),
    I('backpack', 'back', 'trait'),
    I('sneakers', 'feet', 'shop', P(50)),
    I('boots', 'feet', 'shop', P(100)),
    I('mug', 'hand', 'trait'),
    I('camera', 'hand', 'trait'),
    // more of the shop
    I('bandana', 'head', 'shop', P(50)),
    I('bucketHat', 'head', 'shop', P(50)),
    I('bow', 'head', 'shop', P(50)),
    I('beret', 'head', 'shop', P(100)),
    I('seedling', 'head', 'shop', P(100)),
    I('goggles', 'head', 'shop', P(100)),
    I('topHat', 'head', 'shop', P(200)),
    I('kerchief', 'neck', 'shop', P(50)),
    I('collar', 'neck', 'shop', P(50)),
    I('tie', 'neck', 'shop', P(100)),
    I('slippers', 'feet', 'shop', P(50)),
    I('rainBoots', 'feet', 'shop', P(100)),
    I('lollipop', 'hand', 'shop', P(50)),
    I('book', 'hand', 'shop', P(100)),
    I('gamepad', 'hand', 'shop', P(100)),
    I('balloon', 'hand', 'shop', P(200)),
    I('guitar', 'back', 'shop', P(200)),
    // seasons: given to every Bit while the season lasts, kept for good
    I('santaHat', 'head', 'season', S('christmas')),
    I('antlers', 'head', 'season', S('winter')),
    I('witchHat', 'head', 'season', S('halloween')),
    I('pumpkin', 'hand', 'season', S('halloween')),
    I('partyHat', 'head', 'season', S('birthday')),
    I('lei', 'neck', 'season', S('summer')),
    I('iceCream', 'hand', 'season', S('summer')),
    // every Bit has this one (server/bit/model.js) and stands in its doorway
    I('hut', 'home', 'trait'),
  ]);

  const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
  // Items from the hub (the app's server/bit/items.js rebuilds each one first): a supporters' item
  // or a newer shop item, drawn like the ones above. One that breaks a rule, or takes an id of the
  // code, is dropped; the same id again replaces it (the hub changed it).
  const extra = new Map();
  let all = ITEMS;
  function addItems(list) {
    for (const it of Array.isArray(list) ? list : []) {
      let ok = false;
      try { ok = !BY_ID.has(it.id) && (it.source === 'supporter' || it.source === 'shop') && !validate(it).length; } catch { /* not an item */ }
      if (ok) extra.set(it.id, Object.freeze({ ...it }));
    }
    all = Object.freeze([...ITEMS, ...extra.values()]);
  }

  const item = (id) => BY_ID.get(id) || extra.get(id) || null;

  /** The parts an item is drawn with. */
  const drawingOf = (it) => it.fine || it.layers;
  /** How much an item draws, in cells: what maxCells() bounds. */
  const areaOf = (it) => drawingOf(it).reduce((sum, part) => sum + part.cells.reduce((n, [, , w = 1, h = 1]) => n + w * h, 0), 0);
  const onGrid = (v) => typeof v === 'number' && Number.isInteger(v / HALF);

  /**
   * The square that shows an item from close by on its Bit, for a card: the item (a hat with the eyes under
   * it) with a cell around it, `least` cells wide at least, moved over the Bit rather than past the stage or
   * under the floor, and never cutting an eye in two.
   * @returns {number[]} [x, y, w, h] in cells
   */
  function closeUp(it, least) {
    const cells = drawingOf(it).flatMap((part) => part.cells);
    if (it.slot === 'head') cells.push(...EYES.map((x) => [x, 4]));
    const span = (at) => [Math.min(...cells.map((c) => c[at])), Math.max(...cells.map((c) => c[at] + (c[at + 2] ?? 1)))];
    const [[x0, x1], [y0, y1]] = [span(0), span(1)];
    const side = Math.max(x1 - x0, y1 - y0, least) + 2;
    const left = Math.min(Math.max((x0 + x1 - side) / 2, STAGE[0] - HALF), STAGE[1] + 1 - side);
    const cut = EYES.find((x) => left > x - HALF && left < x + 1); // an eye its side would go through
    return [cut ? cut - HALF : left, Math.min((y0 + y1 - side) / 2, STAGE[3] + 1 - side), side, side];
  }

  /**
   * The problems with one item, empty when it keeps every rule.
   * @returns {string[]}
   */
  function validate(it) {
    const errors = [];
    if (!/^[a-z][a-zA-Z0-9]{1,31}$/.test(it.id || '')) errors.push('id');
    if (!PLACES.includes(it.slot)) errors.push('slot');
    if (!SOURCES.includes(it.source)) errors.push('source');
    if (it.source === 'season' && !Object.hasOwn(SEASONS, it.season)) errors.push('season');
    if (it.source === 'supporter' && !MONTH.test(it.month || '')) errors.push('month');
    if (it.source === 'shop' && !(Number.isInteger(it.price) && it.price >= 50 && it.price <= 300)) errors.push('price');
    if (it.slot === 'move' && !(MOVE_BASES.includes(it.params?.base) && Number.isInteger(it.params.ms) && it.params.ms >= 300 && it.params.ms <= 1500)) errors.push('params');
    const [x0, x1, y0, y1] = BOUNDS[it.slot] || STAGE;
    for (const part of [...it.layers, ...(it.fine || [])]) {
      if (!/^(#[0-9a-f]{6}|body|accent|shadow|cream|line|ink)$/i.test(part.fill)) errors.push(`fill ${part.fill}`);
      if (part.layer && !['behind', 'over', 'face'].includes(part.layer)) errors.push(`layer ${part.layer}`);
      for (const [x, y, w = 1, h = 1] of part.cells) {
        if (![x, y, w, h].every(onGrid) || w < HALF || h < HALF) errors.push(`off the grid ${x},${y}`);
        if (x < x0 || x + w > x1 || y < y0 || y + h > y1 || (it.slot === 'prop' && x + w > BESIDE[0] && x < BESIDE[1])) errors.push(`outside ${x},${y}`);
      }
    }
    // The antenna's tip stands on a hat that covers it (bit.js), so a hat covers both its halves or none.
    const top = (at) => Math.min(...drawingOf(it).flatMap((part) => part.cells).filter(([x, , w = 1]) => x <= at && x + w > at).map(([, y]) => y));
    if (it.slot === 'head' && top(ANTENNA) !== top(ANTENNA + HALF)) errors.push('half the antenna');
    return errors;
  }

  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  /** The month of `date` as 'YYYY-MM', in UTC: the app and the hub agree on when a month starts. */
  const monthOf = (date) => date.toISOString().slice(0, 7);
  /** The supporter items out by `date`: this month's and every one before it. */
  const supporterOut = (date) => all.filter((it) => it.source === 'supporter' && it.month <= monthOf(date));
  /** The hub's key of a supporter or shop item: 'bit-' and the id in kebab case (topHat → bit-top-hat). */
  const entryOf = (it) => `bit-${it.id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  /** What a Bit hatches wearing, one of the shop's cheapest, from `pick` in [0, 1) (its seed's 'birth-gift' stream): the hub reads it the same way. */
  const birthItem = (pick) => { const first = ITEMS.filter((it) => it.source === 'shop' && it.price === 50); return first[Math.min(first.length - 1, Math.floor(pick * first.length))].id; };

  /** One item per place, last one wins; unknown ids are dropped. */
  function outfit(ids) {
    const bySlot = new Map();
    for (const id of ids || []) {
      const it = item(id);
      if (it) bySlot.set(it.slot, it);
    }
    return PLACES.map((s) => bySlot.get(s)).filter(Boolean);
  }

  return { drawn, SLOTS, PLACES, MOVE_BASES, maxCells, SOURCES, SEASONS, get ITEMS() { return all; }, item, addItems, drawingOf, areaOf, closeUp, validate, outfit, monthOf, supporterOut, entryOf, birthItem };
});
