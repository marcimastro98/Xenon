// docs/bit-peek.js: a glance at one shown Bit on the wall of the Bit page (bit-wall.js), while the
// pointer rests on its square or the keyboard is on it: its name, number and day of hatching, its
// stage of five, how rare its look is, its character and the traits it picked up. The rest is in
// its profile, a click away (bit-profile.js). On a ground of the Bit's own hue, as its square.
// Only where a pointer can hover: a tap on a phone opens the profile itself. The card is beside
// the square, never over it, and takes no pointer, so the square stays the thing to click.
// Words: bit-page.js (BitPage.say) and bit-profile-words.js. Text only, never markup.
(() => {
  'use strict';
  const P = window.BitPage;
  const X = globalThis.Xenon;
  const WORDS = window.BitProfileWords;
  if (!P || !P.ready || !X || !X.bitGenome || !WORDS) return;
  const { say, num, date, colors, STAGES } = P;

  const lang = (document.documentElement.lang || 'en').slice(0, 2);
  const PW = WORDS[lang] || WORDS.en;
  const word = (key, vars = {}) => String(PW[key] ?? WORDS.en[key] ?? '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

  const SHOW_DELAY_MS = 140; // a pointer sweeping across the wall does not flash a card on every square
  const GAP = 12;            // between the square and the card
  const EDGE = 12;           // the card keeps this far from the window's edges
  const BOAST_FROM = 50;     // "Rarer than N% of Bits" from half of them up
  const hover = window.matchMedia('(hover: hover) and (pointer: fine)');

  const card = document.createElement('div');
  card.className = 'bitk';
  card.id = 'bit-peek';
  card.setAttribute('role', 'tooltip');
  card.hidden = true;
  document.body.append(card);

  let timer = 0;
  let owner = null;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  function stageBlock(stage) {
    const at = Math.max(0, STAGES.indexOf(stage));
    const track = el('span', 'bitk-stages');
    track.setAttribute('aria-hidden', 'true');
    STAGES.forEach((_, i) => track.append(el('span', i <= at ? 'is-done' : '')));
    const box = el('div', 'bitk-stage');
    box.append(track, el('span', 'bitk-line', say('stageOf', { stage: say(stage), i: at + 1 })));
    return box;
  }

  // The big line boasts only when there is something to boast of: a look rarer than half of all
  // Bits. Below that it is a common look (the profile gives the exact share).
  function lookBlock(genes) {
    const p = typeof X.bitGenome.rarerThan === 'function' ? X.bitGenome.rarerThan(genes) : 0;
    const box = el('div', 'bitk-look');
    box.append(el('b', 'bitk-big', p >= BOAST_FROM ? word('rarer', { n: num(p) }) : word('common')));
    return box;
  }

  function characterBlock(genes) {
    const list = el('dl', 'bitk-dl');
    const row = (label, value) => list.append(el('dt', null, label), el('dd', null, value));
    row(word('temperament'), word('t_' + genes.temperament));
    row(word('move'), word('q_' + genes.quirk));
    row(word('voice'), word('v_' + genes.voice));
    return list;
  }

  function fill(bit) {
    const number = say('number', { n: num(bit.number) });
    const day = bit.born ? date(bit.born) : '';
    const head = el('div', 'bitk-head');
    head.append(el('b', 'bitk-name', bit.name || number),
      el('span', 'bitk-line', day ? say(bit.name ? 'bornOf' : 'born', { number, date: day }) : (bit.name ? number : '')));
    const parts = [head, stageBlock(bit.stage), lookBlock(bit.genes)];
    if (bit.rare) parts.push(el('p', 'bitk-line', say('trait', { n: num(bit.rare.oneIn) })));
    parts.push(el('p', 'bitk-line bitk-temper', word('d_' + bit.genes.temperament)), characterBlock(bit.genes));
    if (Array.isArray(bit.traits) && bit.traits.length) {
      const picked = el('div', 'bitk-picked');
      picked.append(el('span', 'bitk-label', say('peekPicked')), el('span', null, bit.traits.map((id) => word(id)).filter(Boolean).join(', ')));
      parts.push(picked);
    }
    if (bit.founder) parts.push(el('p', 'bitk-line', say('founder')));
    parts.push(el('span', 'bitk-open', say('peekOpen')));
    card.replaceChildren(...parts);
    const tones = colors(bit.genes);
    for (const k of ['ink', 'text', 'muted', 'line']) {
      if (tones && tones[k]) card.style.setProperty('--bit-' + k, tones[k]);
      else card.style.removeProperty('--bit-' + k);
    }
  }

  // The top of the window the card may use: under whatever stays stuck at the top, the site's
  // header (static on a phone-sized window) and the promo strip above it.
  function ceiling() {
    let bottom = 0;
    for (const bar of document.querySelectorAll('#xh, .xp-strip')) bottom = Math.max(bottom, bar.getBoundingClientRect().bottom);
    return bottom + EDGE;
  }

  // Beside the square: on its right when there is room, else on its left; on a narrow window
  // under it, else over it. Always whole inside the window and never over the square: when no
  // place fits, there is no glance (the click still opens the profile).
  function place(anchor) {
    const r = anchor.getBoundingClientRect();
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const roof = ceiling();
    const floor = window.innerHeight - EDGE;
    let left;
    let top;
    let side;
    if (r.right + GAP + w <= vw - EDGE || r.left - GAP - w >= EDGE) {
      if (h > floor - roof) return false;
      side = r.right + GAP + w <= vw - EDGE ? 'right' : 'left';
      left = side === 'right' ? r.right + GAP : r.left - GAP - w;
      top = Math.min(Math.max(roof, r.top), floor - h);
    } else {
      left = Math.min(Math.max(EDGE, r.left + r.width / 2 - w / 2), vw - EDGE - w);
      if (r.bottom + GAP + h <= floor) { side = 'below'; top = Math.max(roof, r.bottom + GAP); }
      else if (r.top - GAP - h >= roof) { side = 'above'; top = r.top - GAP - h; }
      else return false;
    }
    card.style.left = Math.round(left + window.scrollX) + 'px';
    card.style.top = Math.round(top + window.scrollY) + 'px';
    card.dataset.side = side;
    return true;
  }

  // The whole card where it fits, else its short form (name, stage, rarity: the profile has the
  // rest), else nothing.
  function fit(anchor) {
    card.classList.remove('is-short');
    if (place(anchor)) return true;
    card.classList.add('is-short');
    return place(anchor);
  }

  function open(anchor, bit) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!anchor.isConnected) return;
      if (owner && owner !== anchor) owner.removeAttribute('aria-describedby');
      owner = anchor;
      fill(bit);
      card.hidden = false;
      if (!fit(anchor)) { close(); return; }
      anchor.setAttribute('aria-describedby', card.id);
      card.classList.remove('is-in');
      void card.offsetWidth; // restart the entrance for each square
      card.classList.add('is-in');
    }, SHOW_DELAY_MS);
  }

  function close() {
    clearTimeout(timer);
    if (owner) owner.removeAttribute('aria-describedby');
    owner = null;
    card.hidden = true;
    card.classList.remove('is-in');
  }

  /** Give `anchor` (a square's link) the glance at `bit` (bit-page.js clean()). */
  function attach(anchor, bit) {
    anchor.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse' && hover.matches) open(anchor, bit); });
    anchor.addEventListener('pointerleave', close);
    anchor.addEventListener('focus', () => { if (hover.matches && anchor.matches(':focus-visible')) open(anchor, bit); });
    anchor.addEventListener('blur', close);
    anchor.addEventListener('click', close);
  }

  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !card.hidden) close(); });
  window.addEventListener('scroll', () => { if (owner && !card.hidden && !fit(owner)) close(); }, { passive: true });
  window.addEventListener('resize', close);

  window.BitPeek = Object.freeze({ attach });
})();
