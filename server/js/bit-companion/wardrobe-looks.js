'use strict';
// Whole looks in the Bit's room (bit-companion/wardrobe.js), over the cards of a tab: how much of the
// collection it has (All and Yours), a look at random from the shop (All), and the shop's sets (Shop,
// the table in shared/src/bit-sets.js): each the Bit wearing all of it, how many pieces it has and what the
// rest costs. A tap tries on what it lacks, for free, with the same keep step; a set it has whole goes on
// or off in one tap. No timers, no surprises: a set is just its items at their prices. Every word is
// textContent. Loaded with the companion (companion.js loadSigns).
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const WHOLE = [-3, -5, 18, 16]; // the Bit from its hat to the floor
  const RANDOM_GLYPH = ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..']; // the random look's card

  const engine = () => window.Xenon;

  /** Pure: what of the collection it has, of what it can have now (next month's preview left out). */
  function collection(entries, soon = () => false) {
    const now = entries.filter((e) => e.owned || !soon(e.it));
    return { have: now.filter((e) => e.owned).length, total: now.length };
  }

  /** Pure: the shop's sets as this Bit has them; a set with an item the wardrobe lacks is left out. */
  function sets(owned, W, table = engine()?.bitSets?.SETS || []) {
    return table.filter((s) => s.items.every((id) => W.item(id)?.source === 'shop')).map((s) => {
      const p = engine().bitSets.progress(s, owned);
      return { id: s.id, items: s.items.map((id) => W.item(id)), ...p, price: p.missing.reduce((n, id) => n + (W.item(id).price || 0), 0) };
    });
  }

  function tile(cls, art, name, ...foot) {
    const btn = makeEl('button', cls);
    btn.type = 'button';
    const box = makeEl('span', 'broom-card-art');
    box.append(art);
    btn.append(box, makeEl('span', 'broom-card-name', name), ...foot);
    return btn;
  }

  function randomArt(kit) {
    const svg = kit.figure(null, [-3, -2, 11, 11]);
    RANDOM_GLYPH.forEach((row, y) => { [...row].forEach((c, x) => {
      if (c !== '#') return;
      const r = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of [['x', x], ['y', y], ['width', 1], ['height', 1], ['fill', 'currentColor']]) r.setAttribute(k, String(v));
      svg.append(r);
    }); });
    return svg;
  }

  // Two or three places on the body, each with something from the shop it does not own yet.
  function random(bit, kit) {
    const mine = new Set(bit.owned);
    const shop = engine().bitWardrobe.ITEMS.filter((it) => it.source === 'shop' && !mine.has(it.id) && it.slot !== 'move');
    const slots = [...new Set(shop.map((it) => it.slot))];
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    kit.put(slots.slice(0, 2 + Math.floor(Math.random() * 2)).map((slot) => {
      const pool = shop.filter((it) => it.slot === slot);
      return pool[Math.floor(Math.random() * pool.length)].id;
    }), 'spin');
  }

  function randomCard(bit, kit, ctx) {
    const btn = tile('broom-card is-random', randomArt(kit), ctx.say('mybit_random'), makeEl('span', 'broom-tag', ctx.say('mybit_random_line')));
    btn.addEventListener('click', () => random(bit, kit), { signal: ctx.signal });
    return btn;
  }

  // How much it has: "5 of 26" and a bar; from All, the way to the sets while one is not whole.
  function count(entries, bit, kit, ctx) {
    const { have, total } = collection(entries, (it) => window.BitKeep?.soon(it) === true);
    if (!total) return null;
    const box = makeEl('p', 'broom-intro is-collection');
    const bar = makeEl('span', 'bitc-bar');
    bar.style.setProperty('--bitc-fill', String(have / total));
    box.append(makeEl('span', 'broom-intro-head', ctx.say('mybit_collection')), makeEl('span', '', ctx.say('mybit_have', { n: ctx.num(have), total: ctx.num(total) })), bar);
    const open = sets(bit.owned, engine().bitWardrobe).some((s) => s.missing.length);
    if (kit.tab === 'all' && open && kit.hasTab('shop')) {
      const go = makeEl('button', 'broom-btn', ctx.say('mybit_sets_see'));
      go.type = 'button';
      go.addEventListener('click', () => kit.open('shop'), { signal: ctx.signal });
      box.append(go);
    }
    return box;
  }

  // A set whole goes on, or off when it is all on; the places it takes are cleared first.
  function wearSet(s, bit, kit) {
    const ids = s.items.map((it) => it.id);
    const slots = s.items.map((it) => it.slot);
    const worn = Array.isArray(bit.worn) ? bit.worn : [];
    const on = ids.every((id) => worn.includes(id));
    const rest = worn.filter((id) => !(on ? ids.includes(id) : slots.includes(engine().bitWardrobe.item(id)?.slot)));
    kit.wear(on ? rest : [...rest, ...ids], slots);
  }

  function setCard(s, bit, kit, ctx) {
    const done = !s.missing.length;
    const name = ctx.say(`mybit_set_${s.id}`);
    const have = ctx.say('mybit_have', { n: ctx.num(s.owned.length), total: ctx.num(s.items.length) });
    const foot = done ? makeEl('span', 'broom-tag is-owned', ctx.say('mybit_set_done')) : window.BitTabs.foot({ source: 'shop', price: s.price }, { owned: false, worn: false }, bit, ctx);
    const btn = tile(`broom-card is-set${done ? ' is-owned' : ''}`, kit.figure(window.BitApp?.dressed(s.items.map((it) => it.id)) || null, WHOLE), name, makeEl('span', 'broom-tag', have), foot);
    btn.dataset.set = s.id;
    const worn = Array.isArray(bit.worn) ? bit.worn : [];
    if (done) btn.setAttribute('aria-pressed', String(s.owned.every((id) => worn.includes(id))));
    else {
      btn.dataset.items = s.missing.join(' ');
      btn.setAttribute('aria-pressed', String(s.missing.every((id) => kit.tried().includes(id))));
    }
    const cash = done ? '' : window.BitTabs.money(s.price);
    const priced = done ? ctx.say('mybit_set_done') : [ctx.say('gallery_sparks_price', { n: ctx.num(s.price) }), cash].filter(Boolean).join(', ');
    btn.setAttribute('aria-label', `${name}, ${have}, ${priced}`);
    btn.addEventListener('click', () => {
      if (done) { wearSet(s, bit, kit); return; }
      kit.put(btn.getAttribute('aria-pressed') === 'true' ? [] : s.missing, 'spin');
    }, { signal: ctx.signal });
    return btn;
  }

  /**
   * What goes over a tab's cards: the collection (All, Yours), a look at random (All, with two shop items or more
   * left), the sets (Shop). None while one place on the body is chosen.
   * @param {{ it: object, owned: boolean }[]} entries the rail's items (wardrobe-tabs.js entries)
   * @param {object} bit the server's view of the Bit
   * @param {{ tab: string, place: string|null, figure: Function, put: (ids: string[], clip: string) => void,
   *   wear: (worn: string[], slots: string[]) => void, tried: () => string[], open: (tab: string) => void,
   *   hasTab: (tab: string) => boolean }} kit the rail's hands (wardrobe.js)
   * @param {{ say: Function, num: Function, signal: AbortSignal }} ctx
   * @returns {Node[]}
   */
  function lead(entries, bit, kit, ctx) {
    if (kit.place || !engine()?.bitWardrobe) return [];
    if (kit.tab === 'shop') return engine().bitSets ? sets(bit.owned, engine().bitWardrobe).map((s) => setCard(s, bit, kit, ctx)) : [];
    if (kit.tab !== 'all' && kit.tab !== 'mine') return [];
    const out = [count(entries, bit, kit, ctx)];
    if (kit.tab === 'all' && entries.filter((e) => !e.owned && e.it.source === 'shop').length > 1) out.push(randomCard(bit, kit, ctx));
    return out.filter(Boolean);
  }

  window.BitLooks = { lead, collection, sets };
})();
