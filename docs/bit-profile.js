// docs/bit-profile.js: the profile of one shown Bit on the Bit page (bit.html#<number>), under the
// sheet that draws it. On a ground of the Bit's own hue, as the card the app makes of it
// (server/js/bit-companion/card-dna.js): how rare its look is (bitGenome.rarerThan: Bits in a
// hundred with a more common look), gene by gene with its tier and, past common, the true odds
// (bit-kit.js bitGenome.rarity), its character (temperament, favourite move, voice), its stage of
// five, and the traits it picked up from how its person uses the PC. The traits come from the hub
// only when the owner's Xenon sends them (GET /bit/<n> traits: null when it does not say).
// bit-page.js calls show() and hide(); the words are bit-profile-words.js. Text only, never markup.
(() => {
  'use strict';
  const X = globalThis.Xenon;
  const WORDS = window.BitProfileWords;
  const host = document.getElementById('bit-profile');
  if (!X || !X.bit || !X.bitLook || !X.bitGenome || !WORDS || !host) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  // The app's server/bit/traits.js TRAITS: each trait and the item it earns, in its order.
  const TRAITS = Object.freeze([
    ['gamer', 'headset'], ['nightOwl', 'nightcap'], ['musicLover', 'earbuds'],
    ['coder', 'glasses'], ['overclocker', 'headband'], ['earlyBird', 'mug'],
  ]);
  const lang = (document.documentElement.lang || 'en').slice(0, 2);
  const W = WORDS[lang] || WORDS.en;
  const say = (key, vars = {}) => String(W[key] ?? WORDS.en[key] ?? '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const num = (n) => new Intl.NumberFormat(lang).format(n);

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  const TIERS = ['c', 'u', 'r']; // common, uncommon, rare

  // The genes the strip shows, with their true odds and tier, as the card's: the marking counts
  // with its colour.
  function genes(g) {
    const by = new Map(X.bitGenome.rarity(g).map((t) => [t.gene, t]));
    const odds = (...keys) => {
      const chance = keys.map((k) => by.get(k)?.chance).filter((v) => v > 0).reduce((a, b) => a * b, 1);
      return chance < 1 ? Math.round(1 / chance) : 0;
    };
    const tier = (...keys) => TIERS[Math.max(0, ...keys.map((k) => TIERS.indexOf(by.get(k)?.tier)))];
    const gene = (key, ...keys) => ({ key, oneIn: odds(...keys), tier: tier(...keys) });
    const out = [];
    if (g.shiny) out.push(gene('shiny', 'shiny'));
    out.push(gene(g.classic ? 'classic' : 'palette', 'palette'));
    out.push(gene('pattern', 'pattern', 'patternColor'));
    for (const key of ['tip', 'eyes', 'cheeks']) out.push(gene(key, key));
    return out.filter((x) => x.oneIn > 1);
  }

  // Part of the Bit standing still, from cell (x, y), `cells` wide.
  function crop(look, x, y, cells) {
    const svg = svgEl('svg', { viewBox: `${x} ${y} ${cells} ${cells}`, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
    for (const layer of X.bit.renderFrame(X.bit.clip('idle'), 0, { look }).layers) {
      for (const r of layer.rects) {
        svg.append(svgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: r.fill, opacity: typeof r.o === 'number' ? r.o : 1 }));
      }
    }
    return svg;
  }

  // A swatch of one gene, drawn from this Bit's own colours.
  function swatch(key, look) {
    if (key === 'pattern') return crop(look, 1, 1.5, 10); // the whole body: a marking may sit anywhere on it
    if (key === 'tip') return crop(look, 3.5, -3.5, 5);
    const svg = svgEl('svg', { viewBox: '0 0 8 8', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
    const fill = (color, x = 0, y = 0, w = 8, h = 8) => svg.append(svgEl('rect', { x, y, width: w, height: h, fill: color }));
    fill(look.body);
    if (key === 'eyes') { fill(look.eyes, 2, 3, 1, 2); fill(look.eyes, 5, 3, 1, 2); }
    if (key === 'cheeks') { fill(look.cheeks.fill, 1, 4, 2, 1); fill(look.cheeks.fill, 5, 4, 2, 1); }
    if (key === 'shiny') { fill('#ffffff', 1, 1, 1, 1); fill('#ffffff', 2, 2, 1, 1); fill('#ffffff', 5, 5, 1, 1); }
    return svg;
  }

  function lookBlock(bit, ink) {
    const box = el('div', 'bitf-look');
    // A look's "1 in N" repeats on many Bits (every common part has the same odds): say instead how
    // many Bits in a hundred look more common, and for the most common looks just that.
    const p = typeof X.bitGenome.rarerThan === 'function' ? X.bitGenome.rarerThan(bit.genes) : 0;
    box.append(el('h3', 'bitf-kicker', say('look')),
      el('p', 'bitf-big', p > 0 ? say('rarer', { n: num(p) }) : say('common')),
      el('p', 'bitf-line', p > 0 ? say('rarerLine') : say('commonLine')));
    const look = X.bitLook.lookOf(bit.genes, { background: ink });
    const strip = el('ul', 'bitf-genes');
    for (const g of genes(bit.genes)) {
      const li = el('li', 'is-' + g.tier);
      const sw = el('span', 'bitf-sw');
      sw.append(swatch(g.key, look));
      li.append(sw, el('span', 'bitf-gl', say(g.key)), el('b', null, say('tier_' + g.tier)));
      if (g.tier !== 'c') li.append(el('span', 'bitf-odds', say('oneIn', { n: num(g.oneIn) })));
      strip.append(li);
    }
    box.append(strip);
    return box;
  }

  function row(list, label, value, line) {
    const dd = el('dd');
    dd.append(el('b', null, value));
    if (line) dd.append(el('span', null, line));
    list.append(el('dt', null, label), dd);
  }

  function characterBlock(g) {
    const box = el('section', 'bitf-block');
    const list = el('dl', 'bitf-dl');
    row(list, say('temperament'), say('t_' + g.temperament), say('d_' + g.temperament));
    row(list, say('move'), say('q_' + g.quirk), say('moveLine'));
    row(list, say('voice'), say('v_' + g.voice));
    box.append(el('h3', null, say('character')), list);
    return box;
  }

  function growBlock(bit, stageNames) {
    const box = el('section', 'bitf-block');
    const track = el('ol', 'bitf-stages');
    const at = Math.max(0, stageNames.findIndex(([id]) => id === bit.stage));
    stageNames.forEach(([, name], i) => {
      const li = el('li', i <= at ? 'is-done' : '');
      if (i === at) li.setAttribute('aria-current', 'step');
      li.append(el('span', 'bitf-bar'), el('span', null, name));
      track.append(li);
    });
    box.append(el('h3', null, say('grow')), track, el('p', 'bitf-line', say('growLine')));
    return box;
  }

  function traitsBlock(traits) {
    const box = el('section', 'bitf-block bitf-traits');
    box.append(el('h3', null, say('picked')));
    if (!Array.isArray(traits)) {
      box.append(el('p', 'bitf-line', say('unknown')));
      return box;
    }
    const have = new Set(traits);
    const list = el('ul', 'bitf-tr');
    for (const [id, item] of TRAITS) {
      const earned = have.has(id);
      const li = el('li', earned ? 'is-earned' : '');
      li.append(el('b', null, say(id)), el('span', null, earned ? say('earned', { item: say(item) }) : say('h_' + id)));
      list.append(li);
    }
    box.append(el('p', 'bitf-line', say('pickedLine')), list);
    return box;
  }

  /**
   * Show the profile of `bit` (bit-page.js clean()) on its own colours.
   * @param {object} bit
   * @param {{ colors: Record<string, string> | null, title: string, stageNames: [string, string][] }} opts
   */
  function show(bit, { colors, title, stageNames }) {
    if (!bit || !bit.genes) { hide(); return; }
    for (const k of ['ink', 'text', 'muted', 'line']) {
      if (colors && colors[k]) host.style.setProperty('--bit-' + k, colors[k]);
      else host.style.removeProperty('--bit-' + k);
    }
    const wrap = el('div', 'bitf-w');
    const side = el('div', 'bitf-side');
    side.append(characterBlock(bit.genes), growBlock(bit, stageNames));
    const grid = el('div', 'bitf-grid');
    grid.append(lookBlock(bit, colors ? colors.ink : '#0e1116'), side);
    const h = el('h2', null, say('title', { name: title }));
    h.id = 'bitf-h';
    wrap.append(h, grid, traitsBlock(bit.traits));
    host.replaceChildren(wrap);
    host.hidden = false;
  }

  function hide() {
    host.hidden = true;
    host.replaceChildren();
  }

  window.BitProfile = Object.freeze({ show, hide });
})();
