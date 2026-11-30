'use strict';
// The tabs over the rail of the Bit's room (bit-companion/wardrobe.js): all the items, its own, then
// how the others come (the supporters', the shop's for Sparks, the free ones); the places on the body
// are the row of what it wears (wardrobe-worn.js). Each tab is a picture over its word: a hanger for all
// of them, the Bit as it stands for its own, the Store's heart for the supporters', the Spark for the
// shop, a parcel for the free ones. Each way in has its own mark and colour on its tab and under its
// cards, so a glance says what an item costs; under a card also whether it is on the Bit now, and a
// shop item's price in money too. The supporters' items show elsewhere only once owned. A way-in tab
// opens with what its items are.
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HANGER = ['.....##......', '....#..#.....', '.......#.....', '......#......', '....##.##....', '..##.....##..', '##.........##', '#############'];
  const HEART = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
  const PARCEL = ['..##.##..', '...#.#...', '#########', '#...#...#', '#########', '.#..#..#.', '.#..#..#.', '.#######.'];
  const SPARK = ['....#....', '....#....', '...###...', '#########', '...###...', '....#....', '....#....'];
  const CHECK = ['......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'];
  const WHOLE = [-3, -5, 18, 16]; // the Bit from its hat to the floor
  // How an item comes, in the order of the tabs: the ones to pay for first, as a shop shows them.
  const WAYS = ['supporter', 'shop', 'free'];
  const WAY_WORD = { supporter: 'mybit_group_supporter', shop: 'mybit_group_shop', free: 'mybit_tab_free' };
  // What it can still get, in this order after what it owns: what can be had today first.
  const SOURCE_ORDER = ['shop', 'supporter', 'season', 'trait'];

  /** @param {{ source: string }} it @returns {'supporter'|'shop'|'free'} traits, seasons and the founders' are free */
  const wayOf = (it) => (it.source === 'supporter' || it.source === 'shop' ? it.source : 'free');

  // A pixel glyph in the text's colour, centred in the same 17x16 box as the Bit's pictures.
  function glyph(rows) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `${-(17 - rows[0].length) / 2} ${-(16 - rows.length) / 2} 17 16`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    rows.forEach((row, y) => { [...row].forEach((c, x) => {
      if (c !== '#') return;
      const r = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of [['x', x], ['y', y], ['width', 1], ['height', 1], ['fill', 'currentColor']]) r.setAttribute(k, String(v));
      svg.append(r);
    }); });
    return svg;
  }

  // A move draws nothing on Bit: its picture is its own bits, three of them flying off up and
  // right, the Bit's colours as the text's colour.
  function moveArt(it) {
    const svg = glyph(['']);
    svg.setAttribute('viewBox', '0 0 17 16');
    [[1, 9, 1], [6, 5, 0.75], [11, 1, 0.5]].forEach(([ox, oy, o]) => {
      for (const part of it.layers) for (const [x, y, w = 1, h = 1] of part.cells) {
        const r = document.createElementNS(SVG_NS, 'rect');
        const fill = /^#[0-9a-f]{6}$/i.test(part.fill) ? part.fill : 'currentColor';
        for (const [k, v] of [['x', ox + x], ['y', oy + y], ['width', w], ['height', h], ['fill', fill], ['fill-opacity', o]]) r.setAttribute(k, String(v));
        svg.append(r);
      }
    });
    return svg;
  }

  // The mark of a way in: the Spark as the Store draws it, the others in pixels.
  function mark(way) {
    const spark = way === 'shop' && typeof window.XenonCredits?.spark === 'function' ? window.XenonCredits.spark({ still: true }) : null;
    return spark?.namespaceURI === SVG_NS ? spark : glyph(way === 'supporter' ? HEART : way === 'shop' ? SPARK : PARCEL);
  }

  /** A free item's tag under its card: the parcel, then what brings it (its season, its trait). */
  function freeTag(text, cls = '') {
    const tag = makeEl('span', `broom-tag is-free ${cls}`.trim());
    tag.append(mark('free'), makeEl('span', '', text));
    return tag;
  }

  /**
   * Pure: Sparks as money, at the pack with nothing added (the dearest Spark), so a price is never
   * said lower than it is; '' when the packs are not known.
   * @param {number} n Sparks
   * @param {{ credits: number, usd: number }[]|undefined} packs xenon-credits.js PACKS
   * @param {string} locale
   */
  function moneyOf(n, packs, locale) {
    const each = (Array.isArray(packs) ? packs : []).filter((p) => p.usd > 0 && p.credits > 0).map((p) => p.usd / p.credits);
    if (!each.length || !(n > 0)) return '';
    try { return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(n * Math.max(...each)); } catch { return ''; }
  }

  /** A shop item's price, the Sparks mark beside the number. */
  function priceTag(it, ctx) {
    const tag = makeEl('span', 'broom-price');
    const spark = typeof window.XenonCredits?.spark === 'function' ? window.XenonCredits.spark({ still: true }) : null;
    if (spark) tag.append(spark);
    tag.append(ctx.num(it.price));
    return tag;
  }

  const money = (n) => moneyOf(n, window.XenonCredits?.PACKS, typeof lang === 'string' ? lang : 'en');

  /** What shop items cost, in one sentence, with the money when the packs are known (the keep bar's line). */
  function shopLine(items, ctx) {
    const n = items.reduce((sum, it) => sum + (it.price || 0), 0);
    const cash = money(n);
    return ctx.say(`mybit_shop_line${items.length > 1 ? '_many' : ''}${cash ? '_paid' : ''}`, { n: ctx.num(n), money: cash });
  }
  const traitKey = (id) => id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

  function traitTag(it, bit, ctx) {
    const tr = (Array.isArray(bit.traits) ? bit.traits : []).find((x) => x.item === it.id);
    const tag = freeTag(tr ? ctx.say(`mybit_trait_${traitKey(tr.id)}`) : '', 'is-trait');
    const bar = makeEl('span', 'bitc-bar');
    bar.style.setProperty('--bitc-fill', String(Math.max(0, Math.min(1, Number(tr?.progress) || 0))));
    tag.append(bar);
    return tag;
  }

  /**
   * Under a card: on the Bit now, its own, the price with its money, or how it comes (supporters, its
   * season, its trait and how far it is).
   * @param {object} it the engine's item
   * @param {{ owned: boolean, worn: boolean }} has
   * @param {{ traits?: object[] }} bit
   * @param {{ say: Function, num: Function }} ctx
   */
  function foot(it, has, bit, ctx) {
    if (has.worn) {
      const tag = makeEl('span', 'broom-tag is-worn');
      tag.append(glyph(CHECK), makeEl('span', '', ctx.say('mybit_worn')));
      return tag;
    }
    if (has.owned) return makeEl('span', 'broom-tag is-owned', ctx.say('mybit_shelf_owned'));
    if (it.source === 'shop') {
      const cost = makeEl('span', 'broom-cost');
      const cash = money(it.price);
      cost.append(priceTag(it, ctx), ...(cash ? [makeEl('span', 'broom-money', cash)] : []));
      return cost;
    }
    if (it.source === 'season') return freeTag(ctx.say(`mybit_season_${it.season}`));
    if (it.source === 'trait') return traitTag(it, bit, ctx);
    if (it.source === 'supporter' && window.BitKeep) return window.BitKeep.tag(it, ctx);
    return makeEl('span', 'broom-tag', ctx.say(`mybit_group_${it.source}`));
  }

  /**
   * The rail's items: what it owns first, then what it can still get, each kind in its order and
   * cheapest first. Seasons only while one runs; supporters' items as the hub lists them (wardrobe-keep.js).
   * @param {{ owned?: string[], seasons?: string[] }} bit the server's view of the Bit
   * @param {{ ITEMS: object[] }} W the engine's wardrobe
   * @returns {{ it: object, owned: boolean }[]}
   */
  function entries(bit, W) {
    const mine = new Set(Array.isArray(bit.owned) ? bit.owned : []);
    const listed = window.BitKeep?.listed || (() => true);
    const running = new Set(Array.isArray(bit.seasons) ? bit.seasons : []);
    const rank = (it) => SOURCE_ORDER.indexOf(it.source);
    const rest = W.ITEMS.filter((it) => !mine.has(it.id) && rank(it) >= 0 && listed(it, W.ITEMS) && (it.source !== 'season' || running.has(it.season)))
      .sort((a, b) => rank(a) - rank(b) || (a.price || 0) - (b.price || 0));
    return [...W.ITEMS.filter((it) => mine.has(it.id)).map((it) => ({ it, owned: true })), ...rest.map((it) => ({ it, owned: false }))];
  }

  /**
   * Whether a tab holds an item: the supporters' tab only theirs, which elsewhere show once owned.
   * @param {string} id the tab
   * @param {{ it: { source: string }, owned: boolean }} e
   */
  function holds(id, e) {
    if (WAYS.includes(id)) return wayOf(e.it) === id;
    if (id === 'mine') return e.owned;
    return id === 'all' && (e.owned || e.it.source !== 'supporter');
  }

  /**
   * The tabs with something in them.
   * @param {{ it: { source: string }, owned: boolean }[]} entries the rail's items, its own first
   * @param {(key: string) => string} say
   * @returns {{ id: string, word: string }[]}
   */
  function list(entries, say) {
    const tabs = [{ id: 'all', word: say('mybit_tab_all') }];
    if (entries.some((e) => e.owned)) tabs.push({ id: 'mine', word: say('mybit_mine') });
    for (const way of WAYS) if (entries.some((e) => holds(way, e))) tabs.push({ id: way, word: say(WAY_WORD[way]) });
    return tabs;
  }

  function picture(tab, bit, art) {
    if (tab.id === 'mine') return art.figure(window.BitApp?.dressed(bit.worn) || null, WHOLE);
    return WAYS.includes(tab.id) ? mark(tab.id) : glyph(HANGER);
  }

  /**
   * The row of tabs; `pick` runs on a tap, after the tapped one is pressed.
   * @param {{ id: string, word: string }[]} tabs from `list`
   * @param {object} bit
   * @param {{ current: string, label: string, signal: AbortSignal, pick: (id: string) => void,
   *   art: { figure: (look: object|null, box: number[]) => SVGElement } }} o
   */
  function row(tabs, bit, o) {
    const box = makeEl('div', 'broom-tabs');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', o.label);
    for (const tab of tabs) {
      const b = makeEl('button', WAYS.includes(tab.id) ? `broom-tab is-${tab.id}` : 'broom-tab');
      b.type = 'button';
      b.dataset.tab = tab.id;
      b.setAttribute('aria-pressed', String(tab.id === o.current));
      const art = makeEl('span', 'broom-tab-art');
      art.append(picture(tab, bit, o.art));
      b.append(art, makeEl('span', 'broom-tab-word', tab.word));
      b.addEventListener('click', () => {
        for (const other of box.children) other.setAttribute('aria-pressed', String(other === b));
        o.pick(tab.id);
      }, { signal: o.signal });
      box.append(b);
    }
    return box;
  }

  /**
   * A way-in tab opens with what its items are; the supporters' one offers the pass when this PC has
   * none (a paired phone never: the pass is used on the PC). Null for the other tabs.
   * @param {string} id the tab
   * @param {{ say: (key: string) => string, signal: AbortSignal }} ctx
   */
  function intro(id, ctx) {
    if (!WAYS.includes(id)) return null;
    const note = makeEl('p', `broom-intro is-${id}`);
    const head = makeEl('span', 'broom-intro-head');
    head.append(mark(id), makeEl('span', '', ctx.say(WAY_WORD[id])));
    note.append(head, makeEl('span', '', ctx.say(`mybit_group_${id}_line`)));
    const join = id === 'supporter' && !window.RemoteSurface?.isRemote?.() ? window.BitKeep?.join?.(ctx) : null;
    if (join) {
      Promise.resolve(window.XenonCredits?.supporterSaved?.() ?? false).then((saved) => {
        if (!saved && !ctx.signal.aborted) note.append(join);
      }, () => {});
    }
    return note;
  }

  window.BitTabs = { entries, list, row, holds, intro, freeTag, wayOf, moveArt, foot, priceTag, money, moneyOf, shopLine };
})();
