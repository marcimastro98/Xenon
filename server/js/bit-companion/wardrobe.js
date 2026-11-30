'use strict';
// The items of the person's own Bit, as the rail of its room (bit-companion/room.js): what it wears, a
// cell a place on its body (wardrobe-worn.js, a tap shows only that place), tabs for all of them, its own
// and each way they come (wardrobe-tabs.js), then one card per item, drawn close on the part of the Bit
// it goes on. A tap on an item it owns puts it on or takes it off (POST /api/bit/wear); a tap on any other
// tries it on the big Bit for free, one per place on the body, until it is kept (wardrobe-keep.js) or
// taken off; next month's supporters' item is only shown, blurred. The big Bit stands without its home,
// so what it wears reads; the home shows while its place is chosen or one is tried on. The first card
// tries on a look at random from the shop. Seasons to come are a surprise, never listed. The room's
// first try-on is counted, anonymously (BitApp.seen). The server decides what the Bit owns and wears
// (server/bit/); this file only asks and draws.
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const RANDOM_GLYPH = ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..']; // the random look's card

  let tried = []; // ids tried on the big Bit, one per place on the body, until kept or taken off
  let look = null; // the look of the big Bit: what it wears and tries on, its home only when asked for
  let tab = 'all';
  let place = null; // the place on the body whose items alone show, or null for all
  let triedOnce = false; // its first try-on in this room, counted once
  let startOn = null; // the tab the next rail opens on (the Store's supporters' band), kept through a reset
  let busy = false;
  let shown = null; // the list of cards on screen, marked again when a try-on changes
  const thumbs = new Map(); // seed|item → drawing, cloned for each card
  const scrolled = new Map(); // tab → where its list was scrolled

  const engine = () => window.Xenon;

  function cell(x, y, w, h, fill) {
    const rect = document.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of [['x', x], ['y', y], ['width', w], ['height', h]]) rect.setAttribute(k, String(v));
    if (fill) rect.setAttribute('fill', fill);
    return rect;
  }

  // The cells around the item, one deep: a sticker's edge, so a black hat reads on the dark ground.
  function edgeCells(rects) {
    const taken = new Set();
    for (const r of rects) for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) taken.add(`${x},${y}`);
    const edge = new Set();
    for (const key of taken) {
      const [x, y] = key.split(',').map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const k = `${x + dx},${y + dy}`;
        if (!taken.has(k)) edge.add(k);
      }
    }
    return [...edge].map((k) => k.split(',').map(Number));
  }

  // The Bit standing still, without its shadow: the ground every thumbnail is drawn on.
  function stillClip(X) {
    const c = X.bit.clip('idle');
    const frame = c.frames[X.bitPlayer ? X.bitPlayer.stillIndex(c) : 0];
    return { ...c, frames: [{ ...frame, noShadow: true }] };
  }

  // This Bit standing still in `look`, built cell by cell (no markup), framed on `box`
  // ([x, y, w, h]; the whole stage by default), with a sticker's edge around `edge` cells and,
  // with `home`, its home behind it.
  function figure(lookOf, box, edge = [], home = false) {
    const X = engine();
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('shape-rendering', 'crispEdges');
    const { x, y, w, h } = X.bit.STAGE;
    svg.setAttribute('viewBox', (box || [x, y, w, h]).join(' '));
    if (!lookOf) return svg;
    const { layers } = X.bit.renderFrame(stillClip(X), 0, { look: lookOf, home });
    if (edge.length) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'broom-edge');
      for (const [ex, ey] of edge) g.append(cell(ex, ey, 1, 1, ''));
      svg.append(g);
    }
    for (const layer of layers) {
      const g = document.createElementNS(SVG_NS, 'g');
      const t = X.bit.transformAttr(layer.transform);
      if (t) g.setAttribute('transform', t);
      for (const r of layer.rects) {
        const rect = cell(r.x, r.y, r.w, r.h, r.fill);
        if (r.o < 1) rect.setAttribute('fill-opacity', String(r.o));
        g.append(rect);
      }
      svg.append(g);
    }
    return svg;
  }

  // This Bit wearing the item, framed on it: a hat on its head, boots on its feet.
  // Alone, a pair of boots is two squares; on the Bit it is boots.
  function thumb(bit, it) {
    const key = `${bit.seed}|${it.id}`;
    if (!thumbs.has(key)) {
      const genes = engine().bitGenome.decode(bit.seed);
      const dressed = window.BitApp?.dressed([it.id]) || engine().bitLook.lookOf(genes, { worn: [it] });
      const mine = dressed.worn[0];
      const own = mine ? [...mine.behind, ...mine.over, ...mine.face, ...mine.home, ...mine.ride, ...mine.prop] : [];
      if (!own.length) return it.slot === 'move' ? window.BitTabs.moveArt(it) : figure(null, [0, 0, 1, 1]);
      const xs = own.flatMap((r) => [r.x, r.x + r.w]);
      const ys = own.flatMap((r) => [r.y, r.y + r.h]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const side = Math.max(x1 - x0, y1 - y0, 6) + 2;
      thumbs.set(key, figure(dressed, [(x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side], edgeCells(own), it.slot === 'home'));
    }
    return thumbs.get(key).cloneNode(true);
  }

  function randomArt() {
    const svg = figure(null, [-3, -2, 11, 11]);
    RANDOM_GLYPH.forEach((row, y) => { [...row].forEach((c, x) => { if (c === '#') svg.append(cell(x, y, 1, 1, 'currentColor')); }); });
    return svg;
  }

  // Whether the big Bit stands in its home: while its place is chosen, or a home is tried on.
  const homeShown = () => place === 'home' || tried.some((id) => engine()?.bitWardrobe?.item(id)?.slot === 'home');

  // The big Bit's look: what it wears with what it tries on over it, its home left out unless asked for.
  function lookNow(bit) {
    const W = engine()?.bitWardrobe;
    const home = homeShown();
    const ids = [...(Array.isArray(bit.worn) ? bit.worn : []), ...tried].filter((id) => home || W?.item(id)?.slot !== 'home');
    return window.BitApp?.dressed(ids) || null;
  }

  // Tried on: the big Bit wears it at once, with what it already wears under it, and the row of what it
  // wears shows it in its place.
  function restyle(bit, ctx, clip) {
    look = lookNow(bit);
    for (const b of shown?.querySelectorAll('.broom-card[data-item]:not(.is-owned)') || []) b.setAttribute('aria-pressed', String(tried.includes(b.dataset.item)));
    if (tried.length && !triedOnce) { triedOnce = true; window.BitApp?.seen?.('try'); }
    worn(bit, ctx);
    ctx.refresh();
    if (clip) ctx.play(clip);
    ctx.changed();
  }

  // A shop item joins the others tried on (one per place on the body); any other is tried alone,
  // since each comes its own way.
  function tryOn(it, bit, ctx) {
    const W = engine().bitWardrobe;
    if (tried.includes(it.id)) tried = tried.filter((id) => id !== it.id);
    else if (it.source !== 'shop') tried = [it.id];
    else tried = [...tried.filter((id) => W.item(id)?.source === 'shop' && W.item(id).slot !== it.slot), it.id];
    restyle(bit, ctx, tried.includes(it.id) ? 'pose' : null);
    if (it.slot === 'move' && tried.includes(it.id)) window.BitWarp?.move(document.querySelector('.broom .broom-bit'), '', () => {}, { own: it });
  }

  // Two or three places on the body, each with something from the shop it does not own yet.
  function random(bit, ctx) {
    const mine = new Set(bit.owned);
    const shop = engine().bitWardrobe.ITEMS.filter((it) => it.source === 'shop' && !mine.has(it.id) && it.slot !== 'move');
    const slots = [...new Set(shop.map((it) => it.slot))];
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    tried = slots.slice(0, 2 + Math.floor(Math.random() * 2)).map((slot) => {
      const pool = shop.filter((it) => it.slot === slot);
      return pool[Math.floor(Math.random() * pool.length)].id;
    });
    restyle(bit, ctx, 'spin');
  }

  async function toggle(it, bit, ctx) {
    if (busy) return;
    const worn = bit.worn.includes(it.id) ? bit.worn.filter((id) => id !== it.id) : [...bit.worn, it.id];
    // What it puts on for real takes the place of what was being tried there.
    tried = tried.filter((id) => engine().bitWardrobe.item(id)?.slot !== it.slot);
    busy = true;
    const out = await ctx.post('/api/bit/wear', { worn });
    busy = false;
    if (!out.ok) { ctx.note(ctx.say('mybit_save_failed')); return; }
    ctx.told(out);
    ctx.play('twirl');
  }

  // A button with a picture, a name and what goes under it.
  function tile(cls, art, name, foot) {
    const btn = makeEl('button', cls);
    btn.type = 'button';
    const box = makeEl('span', 'broom-card-art');
    box.append(art);
    btn.append(box, makeEl('span', 'broom-card-name', name), foot);
    return btn;
  }

  function card({ it, owned }, bit, ctx) {
    const soon = !owned && window.BitKeep?.soon(it) === true;
    const on = owned && bit.worn.includes(it.id);
    const marks = [owned && 'is-owned', on && 'is-worn', it.source === 'supporter' && 'is-supporter', soon && 'is-soon'];
    const name = window.BitKeep?.name(it, ctx) ?? ctx.say(`mybit_item_${it.id}`);
    const foot = window.BitTabs.foot(it, { owned, worn: on }, bit, ctx);
    const btn = tile(['broom-card', ...marks.filter(Boolean)].join(' '), thumb(bit, it), name, foot);
    btn.dataset.item = it.id;
    btn.dataset.source = owned ? 'mine' : it.source;
    btn.setAttribute('aria-pressed', String(owned ? on : tried.includes(it.id)));
    const cash = !owned && it.source === 'shop' ? window.BitTabs.money(it.price) : '';
    const priced = !owned && it.price ? [ctx.say('gallery_sparks_price', { n: ctx.num(it.price) }), cash].filter(Boolean).join(', ') : '';
    const said = priced || foot.textContent;
    btn.setAttribute('aria-label', said ? `${name}, ${said}` : name);
    // Next month's is a preview: it can't be tried on before its day.
    if (soon) btn.setAttribute('aria-disabled', 'true');
    else btn.addEventListener('click', () => (owned ? toggle(it, bit, ctx) : tryOn(it, bit, ctx)), { signal: ctx.signal });
    return btn;
  }

  function randomCard(bit, ctx) {
    const btn = tile('broom-card is-random', randomArt(), ctx.say('mybit_random'), makeEl('span', 'broom-tag', ctx.say('mybit_random_line')));
    btn.addEventListener('click', () => random(bit, ctx), { signal: ctx.signal });
    return btn;
  }

  function fillList(list, entries, bit, ctx) {
    const shown = entries.filter((e) => window.BitTabs.holds(tab, e) && (!place || e.it.slot === place));
    const shopLeft = entries.filter((e) => !e.owned && e.it.source === 'shop').length;
    const cards = shown.map((e) => card(e, bit, ctx));
    if (tab === 'all' && !place && shopLeft > 1) cards.unshift(randomCard(bit, ctx));
    const note = window.BitTabs.intro(tab, ctx);
    if (note) cards.unshift(note);
    list.replaceChildren(...cards);
    const at = scrolled.get(`${tab}|${place}`);
    queueMicrotask(() => { list.scrollLeft = at?.left || 0; list.scrollTop = at?.top || 0; });
  }

  let railParts = null; // the rail on screen: { box, entries, list }

  // The row of what it wears (wardrobe-worn.js), drawn again when a try-on or a chosen place changes it.
  function worn(bit, ctx) {
    const parts = railParts;
    if (!parts) return;
    const pick = (slot) => { place = slot; look = lookNow(bit); fillList(parts.list, parts.entries, bit, ctx); worn(bit, ctx); ctx.refresh(); };
    const name = (it) => window.BitKeep?.name(it, ctx) ?? ctx.say(`mybit_item_${it.id}`);
    window.BitWorn?.put(parts.box, parts.entries, { worn: bit.worn, tried, order: engine().bitWardrobe.PLACES, current: place, say: ctx.say, name, art: (it) => thumb(bit, it), signal: ctx.signal, pick });
  }

  /**
   * The rail of the room: what it wears (wardrobe-worn.js), tabs (wardrobe-tabs.js), then the cards of the chosen one.
   * @param {object} bit the server's view of the Bit (GET /api/bit)
   * @param {{ say: Function, num: Function, post: Function, told: Function, note: Function, play: (clip: string) => void,
   *   refresh: () => void, changed: () => void, balance?: () => Node|null, signal: AbortSignal }} ctx
   */
  function rail(bit, ctx) {
    const X = engine();
    if (!bit?.hatched || !X?.bitWardrobe || !X.bitLook || !X.bitGenome || !window.BitTabs) return null;
    const W = X.bitWardrobe;
    W.addItems(bit.items); // the hub's items offered now or owned (server/bit/items.js): listed like the code's
    const mine = new Set(Array.isArray(bit.owned) ? bit.owned : []);
    if (!tried.length) tried = window.BitDeskTry?.take() || []; // back from ten minutes on the desktop (desk-try.js)
    tried = tried.filter((id) => !mine.has(id) && W.item(id));
    const entries = window.BitTabs.entries(bit, W);
    const tabs = window.BitTabs.list(entries, ctx.say);
    if (startOn) [tab, startOn, place] = [startOn, null, null];
    if (!tabs.some((t) => t.id === tab)) tab = 'all';
    if (place && !entries.some((e) => e.it.slot === place)) place = null;
    look = lookNow(bit);
    const box = makeEl('section', 'broom-rail');
    box.setAttribute('aria-label', ctx.say('mybit_wardrobe'));
    const head = makeEl('div', 'broom-rail-head');
    const list = makeEl('div', 'broom-items');
    shown = list;
    railParts = { box, entries, list };
    const pick = (id) => { tab = id; fillList(list, entries, bit, ctx); };
    head.append(window.BitTabs.row(tabs, bit, { current: tab, label: ctx.say('mybit_wardrobe'), signal: ctx.signal, pick, art: { figure } }));
    const balance = ctx.balance?.();
    if (balance) head.append(balance);
    list.addEventListener('scroll', () => scrolled.set(`${tab}|${place}`, { left: list.scrollLeft, top: list.scrollTop }), { passive: true, signal: ctx.signal });
    // A mouse wheel moves a row of cards sideways; a grid of them scrolls as it is.
    list.addEventListener('wheel', (e) => {
      if (list.scrollWidth <= list.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      list.scrollLeft += e.deltaY;
    }, { passive: false, signal: ctx.signal });
    fillList(list, entries, bit, ctx);
    box.append(head, list);
    worn(bit, ctx);
    return box;
  }

  window.BitWardrobe = {
    rail, figure,
    priceTag: (it, ctx) => window.BitTabs.priceTag(it, ctx),
    /** The big Bit's look in its room (what it wears and tries on), or null before a rail is drawn. */
    preview: () => look,
    /** Whether the big Bit stands in its home now. */
    homeShown,
    /** What is being tried on, as the engine's items. */
    tried: () => tried.map((id) => engine()?.bitWardrobe?.item(id)).filter(Boolean),
    /** Takes off what is being tried on (all of it, or these ids). */
    takeOff(ids, bit, ctx) {
      tried = ids ? tried.filter((id) => !ids.includes(id)) : [];
      restyle(bit, ctx, null);
    },
    /** The next room opens on this tab (the Store's supporters' band). */
    openOn: (id) => { startOn = id; },
    /** The room closed: nothing stays tried on. */
    reset: () => { tried = []; look = null; tab = 'all'; place = null; triedOnce = false; shown = null; railParts = null; thumbs.clear(); scrolled.clear(); window.BitKeep?.reset(); },
  };
})();
