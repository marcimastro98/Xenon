// docs/bit-square/rarity.js: how rare a Bit's look is, drawn: of twenty small Bits, how many are more common
// (bitGenome.rarerThan), and each part of the look as a small picture, with its true odds when it is not a
// common one (bitGenome.rarity). Needs create/bit-kit.js and words.js first. Text and SVG nodes, never markup.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bit: B, bitGenome } = globalThis.Xenon;
  const { say, num } = S.words;
  const TIERS = ['c', 'u', 'r']; // common, uncommon, rare
  const ROW = 20; // how many small Bits in the meter
  const SVG = 'http://www.w3.org/2000/svg';
  const BODY = 'M3 0h2v2H3zM1 2h6v1H1zM0 3h8v6H0zM1 9h6v1H1zM1 10h2v1H1zM5 10h2v1H5z'; // the site's small Bit

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  function svg(box, attrs = {}) {
    const node = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ viewBox: box, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true', ...attrs })) node.setAttribute(k, v);
    return node;
  }
  function draw(node, tag, attrs) {
    const part = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) part.setAttribute(k, String(v));
    node.append(part);
  }

  // ── the parts of the look ──
  /** [{ key, oneIn, tier }]: a marking counts with its colour. */
  function genes(g) {
    const by = new Map(bitGenome.rarity(g).map((t) => [t.gene, t]));
    const gene = (key, ...parts) => {
      const found = parts.map((p) => by.get(p)).filter(Boolean);
      const chance = found.reduce((all, t) => all * (t.chance > 0 ? t.chance : 1), 1);
      return { key, oneIn: Math.round(1 / chance), tier: TIERS[Math.max(0, ...found.map((t) => TIERS.indexOf(t.tier)))] };
    };
    return [
      ...(g.shiny ? [gene('shiny', 'shiny')] : []),
      gene(g.classic ? 'classic' : 'palette', 'palette'),
      gene('pattern', 'pattern', 'patternColor'),
      ...['tip', 'eyes', 'cheeks'].map((key) => gene(key, key)),
    ];
  }
  /** Part of the Bit standing still: that box of its cells. */
  function crop(look, box) {
    const node = svg(box);
    for (const layer of B.renderFrame(B.clip('idle'), 0, { look }).layers) {
      for (const r of layer.rects) draw(node, 'rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: r.fill, opacity: r.o ?? 1 });
    }
    return node;
  }
  const PARTS = { pattern: '1 1.5 10 10', tip: '3.5 -3 6 6', eyes: '2 3 8 4', cheeks: '2 6 8 3' };
  function swatch(key, look) {
    if (PARTS[key]) return crop(look, PARTS[key]);
    const node = svg('0 0 8 8');
    draw(node, 'rect', { x: 1, y: 1, width: 6, height: 6, fill: look.body });
    if (key === 'shiny') for (const [x, y] of [[1, 1], [2, 2], [5, 5]]) draw(node, 'rect', { x, y, width: 1, height: 1, fill: '#ffffff' }); // prettier-ignore
    return node;
  }
  function parts(bit, ground) {
    const look = S.sprites.look(bit.genes, [], ground);
    const list = el('ul', 'sq-genes');
    for (const g of genes(bit.genes)) {
      const li = el('li', `is-${g.tier}`);
      const pic = el('span', 'sq-swatch');
      pic.append(swatch(g.key, look));
      const words = el('span', 'sq-gene');
      words.append(el('span', '', say(g.key)), el('b', '', g.tier === 'c' ? say('tier_c') : say('oneIn', { n: num(g.oneIn) })));
      li.append(pic, words);
      list.append(li);
    }
    return list;
  }

  // ── the whole look ──
  function meter(percent) {
    const node = svg(`0 0 ${ROW * 10 - 2} 11`, { class: 'sq-meter' });
    const passed = Math.max(1, Math.round((percent / 100) * ROW));
    for (let i = 0; i < ROW; i++) draw(node, 'path', { d: BODY, transform: `translate(${i * 10} 0)`, class: i < passed ? 'is-on' : 'is-off' });
    return node;
  }
  /** Rarer than that many in a hundred; 0 when every part is a common one. */
  const rarer = (g) => (genes(g).every((x) => x.tier === 'c') ? 0 : bitGenome.rarerThan(g));
  /** The whole block: the big line, the twenty Bits, the parts. A look with only common parts says so. */
  function block(bit, ground) {
    const p = rarer(bit.genes);
    const box = el('section', 'sq-looks');
    box.append(el('h3', 'sq-big', p > 0 ? say('rarer', { n: num(p) }) : say('common')));
    if (p > 0) box.append(meter(p));
    box.append(parts(bit, ground));
    return box;
  }
  S.rarity = Object.freeze({ block, genes, rarer });
})();
