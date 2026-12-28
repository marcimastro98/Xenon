// docs/bit-square/goods.js: what stands on the shelves of the shop under the square: every thing alone, in its
// own pixels and at its own size, with a dark edge so it reads on the lit wall. What the shop sells is written
// in the page (tools/bit-shop-site.mjs); what the hub adds, the supporters' things and the free ones come here.
// Needs create/bit-kit.js, words.js and card.js first. SVG nodes and text, never markup.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bitGenome, bitWardrobe: W } = globalThis.Xenon;
  const { say, num, date, itemName } = S.words;
  const { el } = S.card;
  const EDGE = '#3a1a22';
  const MODELS = ['ec38915b111329bd', '777ded56ff48c3ba']; // invented: plain colours, so the things stand out
  const WALL = '#f2c48a';
  const HALF = 0.5; // a pixel of Bit's finest detail, in cells
  const SVG = 'http://www.w3.org/2000/svg';
  const SHELF = { head: 'head', face: 'body', neck: 'body', back: 'body', move: 'body', hand: 'hands', feet: 'hands', ride: 'hands' };

  function rects(cells, fill, grow = 0) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('fill', fill);
    path.setAttribute(
      'd',
      cells.map(([x, y, w = 1, h = 1]) => `M${x - grow} ${y - grow}h${w + grow * 2}v${h + grow * 2}h${-w - grow * 2}z`).join(''),
    );
    return path;
  }
  /** That thing alone, its width in cells on --wide: the page says how big a cell is. */
  function picture(it) {
    const parts = W.drawingOf(it).filter((p) => p.fill !== 'body'); // the paw that holds it is Bit's
    const cells = parts.flatMap((p) => p.cells);
    const from = (at) => Math.min(...cells.map((c) => c[at])) - HALF;
    const size = (at) => Math.max(...cells.map((c) => c[at] + (c[at + 2] ?? 1))) + HALF - from(at);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `${from(0)} ${from(1)} ${size(0)} ${size(1)}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.setProperty('--wide', size(0));
    svg.append(rects(cells, EDGE, HALF), ...parts.map((p) => rects(p.cells, p.fill)));
    return svg;
  }

  /** The supporters' things stand on a Bit of their own: a cape alone is two strips of cloth. */
  function modelled(it) {
    const seed = MODELS[Number(it.month.slice(-2)) % MODELS.length];
    return S.sprites.still({ key: `model:${it.id}`, drawn: S.sprites.look(bitGenome.decode(seed), [it.id], WALL) }, 32);
  }

  const month = (it) => date(`${it.month}-15`, { month: 'long' });
  const isOut = (it) => it.source !== 'supporter' || W.supporterOut(new Date()).includes(it);
  /** What it costs or how one gets it, in a word. */
  function price(it) {
    if (it.source === 'shop') return num(it.price);
    if (it.source === 'supporter' && !isOut(it)) return say('soon', { month: month(it) });
    if (it.source === 'supporter') return it.month === new Date().toISOString().slice(0, 7) ? say('thisMonth') : month(it);
    return say('free');
  }
  function goods(it) {
    const li = el('li');
    const b = el('button', 'rm-item');
    b.type = 'button';
    b.dataset.item = it.id;
    b.setAttribute('aria-pressed', 'false');
    const cost = el('span', 'rm-price');
    if (it.source === 'shop') {
      const spark = new Image(14, 14);
      spark.src = '/images/brand/spark.svg';
      spark.alt = say('sparksName');
      cost.append(spark);
    }
    cost.append(price(it));
    b.append(el('span', 'rm-item-pic'), el('b', '', itemName(it.id)), cost);
    li.append(b);
    return li;
  }

  const list = (id) => document.querySelector(`[data-shelf="${id}"]`);
  const has = (id) => document.querySelector(`.rm-item[data-item="${CSS.escape(id)}"]`);
  function add(shelf, it) {
    if (shelf && !has(it.id) && itemName(it.id)) shelf.append(goods(it));
  }
  /** Every shelf with what there is now: called again when the hub's things have come. */
  function fill() {
    const on = W.ITEMS.filter((it) => it.offered !== false);
    for (const it of on.filter((i) => i.source === 'shop')) add(list(SHELF[it.slot]), it);
    for (const it of on.filter((i) => i.source === 'supporter').sort((a, b) => (a.month < b.month ? -1 : 1))) add(list('supporters'), it);
    for (const it of on.filter((i) => i.source === 'trait' || i.source === 'season')) add(list('free'), it);
    for (const b of document.querySelectorAll('.rm-item')) {
      const pic = b.querySelector('.rm-item-pic');
      const it = W.item(b.dataset.item);
      if (it && !pic.childElementCount) pic.append(it.source === 'supporter' ? modelled(it) : picture(it));
    }
  }
  S.goods = Object.freeze({ fill, isOut, MODEL: MODELS[0] });
})();
