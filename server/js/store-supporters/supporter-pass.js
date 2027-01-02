'use strict';
// The supporter pass as one key, the same wherever people are invited to support Xenon: a gold
// ticket with what it does, its price or its terms small under it, and a stub that says which pass
// it is (`ticket`). The person's own Bit stands on top of it. The quieter keys beside it are one
// kind too (`key`). What the pass opens is shown by pass-show.js, the window around both is
// pass-window.js. Nothing here opens, asks or counts anything, and every word is set with textContent.
(() => {
  const TRIAL_DAYS = 7;

  /** Pure: "7 days" in a language, its number apart from its word. */
  function daysIn(n, code) {
    const parts = new Intl.NumberFormat(code, { style: 'unit', unit: 'day', unitDisplay: 'long' }).formatToParts(n);
    const of = (types) => parts.filter((p) => types.includes(p.type)).map((p) => p.value).join('').trim();
    return { number: of(['integer']), word: of(['unit']) };
  }

  // A letter as wide as it is tall (Japanese, Chinese, Korean) takes the room of about 1.7 of the others.
  const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;
  const lettersOf = (word) => [...word].reduce((n, letter) => n + (WIDE.test(letter) ? 1.7 : 1), 0);
  /** Pure: how many letters wide the longest piece a line cannot break is: a hyphen stays with what comes before it. */
  const longestWord = (text) => Math.max(1, ...String(text).split(/\s+|(?<=-)/).map(lettersOf));

  const BIT_BOX = [-3, -5, 18, 16]; // the Bit from its hat to the floor, in its own cells
  // [x, y, width] of each row of the heart, 9 cells by 8.
  const HEART = [[1, 0, 3], [5, 0, 3], [0, 1, 9], [0, 2, 9], [0, 3, 9], [1, 4, 7], [2, 5, 5], [3, 6, 3], [4, 7, 1]];

  // What each pass holds, a few words a line: [icon, words]. The same lines wherever it is offered.
  const FACTS = {
    offer: [['pack', 'pass_get_packs'], ['spark', 'pass_get_sparks'], ['keep', 'pass_get_keep']],
    week: [['pack', 'pass_week_packs'], ['none', 'pass_week_sparks'], ['clock', 'pass_week_ends']],
  };
  const LINES = {
    pack: 'M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5', keep: 'M5 12.5l4.5 4.5L19 7.5',
    none: 'M5 12h14', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  };

  // tools/brand/pass.mjs makes the site's and the emails' pictures with the same Bit.
  if (typeof module !== 'undefined' && module.exports) module.exports = { daysIn, longestWord, BIT_BOX, FACTS };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const NS = 'http://www.w3.org/2000/svg';
  const ICON = { gold: '#ecbf5a', wall: '#1f1b14' }; // the pass's own two colours (SupporterPass.css), for a picture no style reaches

  const langCode = () => (typeof lang === 'string' && lang ? lang : 'en');
  const say = (key, vars = {}) => String(window.t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function cells(w, h, cls) {
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of [['viewBox', `0 0 ${w} ${h}`], ['shape-rendering', 'crispEdges'], ['aria-hidden', 'true'], ['class', cls]]) svg.setAttribute(k, v);
    return svg;
  }
  function row(svg, x, y, w, h, cls) {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of [['x', x], ['y', y], ['width', w], ['height', h], ['class', cls]]) r.setAttribute(k, String(v));
    svg.append(r);
  }

  function heart() {
    const svg = cells(9, 8, 'spass-heart');
    for (const [x, y, w] of HEART) row(svg, x, y, w, 1, '');
    return svg;
  }

  const bitOn = () => window.BitAiSwitch?.isOn?.() !== false;
  const ownBit = () => { const bit = bitOn() && window.BitApp?.state?.(); return bit?.hatched ? bit : null; };

  /** This month's supporters' item, or null while the hub's items are not in. */
  function monthItem(bit) {
    const W = window.Xenon?.bitWardrobe;
    if (!bit || !W || !window.BitStoreBand || !window.BitKeep) return null;
    W.addItems(bit.items);
    return window.BitStoreBand.current(W.ITEMS);
  }

  // The person's Bit in the month's item; the classic Bit before it is born; nobody when it is off,
  // or on a page that does not draw it.
  function figure() {
    const bit = ownBit();
    const item = monthItem(bit);
    const look = bit && window.BitWardrobe && window.BitApp.dressed(item ? [item.id] : bit.worn || []);
    const host = el('span', 'spass-bit');
    host.setAttribute('aria-hidden', 'true');
    if (look) host.append(window.BitWardrobe.figure(look, BIT_BOX));
    else if (bitOn()) window.BitApp?.showIcon(host, 'idle');
    const box = host.querySelector('svg')?.getAttribute('viewBox')?.split(' ');
    return box ? { host, wide: box[2], tall: box[3] } : null;
  }

  function factIcon(name) {
    if (name === 'spark' && window.XenonCredits) return window.XenonCredits.spark({ still: true });
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', LINES[name] || LINES.pack);
    svg.append(path);
    return svg;
  }
  /** What the pass holds, in three short lines: 'offer' for who joins, 'week' for the free days. */
  function facts(kind) {
    const list = el('ul', 'spass-facts');
    for (const [name, key] of FACTS[kind]) {
      const icon = el('span', 'spass-fact-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.append(factIcon(name));
      const line = el('li');
      line.append(icon, el('span', '', say(key, { n: window.SparksStore?.MONTHLY || 300 })));
      list.append(line);
    }
    return list;
  }

  function stub(kind) {
    const box = el('span', 'spass-stub');
    box.setAttribute('aria-hidden', 'true'); // the words of the key say it
    if (kind === 'offer') { box.append(heart()); return box; }
    const { number, word } = daysIn(TRIAL_DAYS, langCode());
    box.append(el('b', '', number), el('span', '', word));
    return box;
  }

  /**
   * Makes `node`, a button or a link with its label, the ticket. `kind`: 'offer' to join, 'week' for
   * the seven free days, 'on' once they run: its stub is torn off and it is no key any more.
   * `terms`: small under the label. `small`: the size for a card or a tile. `bit: false`: where
   * nothing may stand on top.
   */
  function ticket(node, { kind = 'offer', terms = '', small = false, bit = true } = {}) {
    const main = el('span', 'spass-main');
    const label = el('b', '', node.textContent);
    label.style.setProperty('--longest', String(longestWord(label.textContent)));
    main.append(label, el('small', '', terms));
    node.classList.add('spass-ticket', `is-${kind}`);
    if (small) node.classList.add('is-small');
    const who = bit ? figure() : null;
    if (who) {
      node.classList.add('has-bit');
      node.style.setProperty('--bit-w', who.wide); // in its own cells
      node.style.setProperty('--bit-h', who.tall);
    }
    node.replaceChildren(...(who ? [who.host] : []), main, el('span', 'spass-holes'), stub(kind));
    return node;
  }

  const MOVES = { hop: 400, leap: 950, tear: 900 };
  /** One move of a ticket: the Bit hops or leaps, or the stub comes off. Resolves when it is over, at once for who asked for less motion. */
  function play(node, move) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    node.classList.remove(`do-${move}`);
    void node.offsetWidth; // the same move twice in a row starts again
    node.classList.add(`do-${move}`);
    return new Promise((done) => { setTimeout(() => { node.classList.remove(`do-${move}`); done(); }, MOVES[move]); });
  }

  /**
   * What joining costs, as every key says it, the year first like the sheet it opens (support-sheet.js):
   * "50 USD a year or 5 USD a month"; '' on a page without the app's prices.
   */
  function price() {
    const prices = window.Xenon?.constants?.SUPPORT_PRICES;
    if (!prices) return '';
    const money = (n) => window.Xenon.format.formatMoney(n, prices.currency, langCode());
    return say('support_sheet_either', { year: money(prices.yearly), month: money(prices.monthly) });
  }

  /** Makes `node`, a button or a link with its label, a quieter key beside the ticket: `terms`, its price or how it ends, small under it. */
  function key(node, terms = '') {
    node.classList.add('spass-key');
    if (terms) node.append(el('small', '', terms));
    return node;
  }

  /**
   * The form that takes the place of a locked tile's keys: the field to paste the pass in, the key that
   * saves and unlocks, and the way back. `kit`: the classes of the tile's own keys, { main, quiet };
   * `s`: { draft, busy, onType(text), onSave(), onCancel() }.
   */
  function codeForm(kit, s) {
    const form = el('form', 'spass-code');
    const label = el('label', '', say('devclean_enter_code'));
    const input = el('input', 'spass-field');
    Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false, placeholder: 'XS-XXXX-XXXX-XXXX', value: s.draft, disabled: s.busy });
    input.addEventListener('input', () => s.onType(input.value));
    label.append(input);
    const save = key(el('button', kit.main, say(s.busy ? 'devclean_unlocking' : 'devclean_code_unlock')));
    const cancel = el('button', kit.quiet, say('devclean_cancel'));
    Object.assign(save, { type: 'submit', disabled: s.busy });
    Object.assign(cancel, { type: 'button', disabled: s.busy });
    cancel.addEventListener('click', () => s.onCancel());
    form.append(label, save, cancel);
    form.addEventListener('submit', (e) => { e.preventDefault(); s.onSave(); });
    return form;
  }

  /** The ticket small, as the picture of a notice (js/alerts/toast.js takes a data: image). */
  function icon() {
    const svg = cells(20, 20, '');
    svg.setAttribute('xmlns', NS);
    const paint = (x, y, w, h, tone) => { row(svg, x, y, w, h, ''); svg.lastChild.setAttribute('fill', tone); };
    paint(0, 0, 20, 20, ICON.wall);
    paint(3, 4, 14, 12, ICON.gold);
    paint(2, 5, 16, 10, ICON.gold);
    for (const [x, y, w] of HEART) paint(x + 5, y + 6, w, 1, ICON.wall);
    return `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  }

  window.SupporterPass = Object.freeze({ facts, ticket, play, price, key, codeForm, icon });
})();
