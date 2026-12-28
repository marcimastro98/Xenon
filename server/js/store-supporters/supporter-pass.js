'use strict';
// The supporter pass, the picture every invitation to support Xenon shares: a gold ticket with the
// person's own Bit on its stage in this month's supporters' item, its name and its number (`pass`),
// and what a supporter gets, each thing beside its real picture (`gets`). Every place that asks
// draws these two and one short line for each thing, so joining looks the same wherever it is met,
// and its keys are one kind too (`key`): what the key does, its price or its terms small under it.
// A Bit not born yet is the classic one; with Bit switched off the pass keeps its heart. Nothing
// here opens, asks or counts anything, and every word is set with textContent.
(() => {
  const DROPS_MAX = 3;
  const TRIAL_DAYS = 7;

  // What somebody was looking at when they asked comes first.
  const LEADS = [[/^(store|import)/, 'drops'], [/^(ai|sparks|welcome)/, 'sparks']];
  /** Pure: the rows of what a supporter gets, in order, for the place the person came from. The free week has no Sparks. */
  function rowsFor(source, week = false) {
    const lead = LEADS.find(([from]) => from.test(String(source || '')))?.[1] || 'widgets';
    return [lead, ...['widgets', 'drops', 'sparks'].filter((row) => row !== lead)].filter((row) => !week || row !== 'sparks');
  }

  /** Pure: the newest Store drops the pass opens, those with a picture. */
  function newest(entries) {
    const forSparksOnly = (e) => e.sparks > 0 && e.supportersOnly !== true;
    return (Array.isArray(entries) ? entries : [])
      .filter((e) => e && typeof e.id === 'string' && e.shots > 0 && !e.limited && (e.locked || e.supportersOnly) && !forSparksOnly(e))
      .sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')))
      .slice(0, DROPS_MAX);
  }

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

  // The stage in Bit's own cells: its light, its floor, and where the Bit stands on it.
  const STAGE = { w: 20, h: 20, floor: 17 };
  const BIT_BOX = [-3, -5, 18, 16]; // the Bit from its hat to the floor
  // [x, y] of the glints on the wall around it: the first two are crosses of five cells, the others one cell.
  const GLINTS = [[2, 4], [16, 2], [3, 10], [17, 8], [5, 1]];
  // [x, y, width] of each row of the heart, 9 cells by 8.
  const HEART = [[1, 0, 3], [5, 0, 3], [0, 1, 9], [0, 2, 9], [0, 3, 9], [1, 4, 7], [2, 5, 5], [3, 6, 3], [4, 7, 1]];

  // The drawing goes out too: tools/brand/pass.mjs makes the site's and the emails' pictures from it.
  if (typeof module !== 'undefined' && module.exports) module.exports = { rowsFor, newest, daysIn, longestWord, STAGE, BIT_BOX, GLINTS, HEART };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const NS = 'http://www.w3.org/2000/svg';
  const ICON = { gold: '#ecbf5a', wall: '#1f1b14' }; // the pass's own two colours (SupporterPass.css), for a picture no style reaches

  const langCode = () => (typeof lang === 'string' && lang ? lang : 'en');
  const say = (key, vars = {}) => String(window.t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const num = (n) => Number(n).toLocaleString(langCode());
  const ctx = { say, num };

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

  // The person's Bit in the month's item; the classic Bit before it is born; the heart when it is off.
  function figure(bit, item) {
    const look = bit && window.BitWardrobe && window.BitApp.dressed(item ? [item.id] : bit.worn || []);
    if (look) return { svg: window.BitWardrobe.figure(look, BIT_BOX), box: { x: 1, y: 1, width: BIT_BOX[2], height: BIT_BOX[3] } };
    const host = el('span');
    if (bitOn()) window.BitApp?.showIcon(host, 'idle');
    return { svg: host.querySelector('svg') || heart(), box: { x: 3, y: 3, width: 14, height: 14 } };
  }

  function stage(bit, item) {
    const box = el('span', 'spass-stage'); // its wall and light go on above the cells when the words make the ticket taller
    const svg = cells(STAGE.w, STAGE.h, '');
    // The light opens a cell on each side every four rows, down to the floor.
    for (let half = 4, y = 0; y < STAGE.floor; half++, y += 4) row(svg, STAGE.w / 2 - half, y, half * 2, Math.min(4, STAGE.floor - y), 'spass-light');
    GLINTS.forEach(([x, y], i) => {
      row(svg, x, y, 1, 1, 'spass-glint');
      if (i < 2) { row(svg, x - 1, y, 3, 1, 'spass-glint is-arm'); row(svg, x, y - 1, 1, 3, 'spass-glint is-arm'); }
    });
    row(svg, 0, STAGE.floor, STAGE.w, 1, 'spass-edge');
    row(svg, 0, STAGE.floor + 1, STAGE.w, STAGE.h - STAGE.floor - 1, 'spass-floor');
    const who = figure(bit, item);
    for (const [k, v] of Object.entries({ ...who.box, preserveAspectRatio: 'xMidYMax meet' })) who.svg.setAttribute(k, String(v));
    who.svg.classList.add('spass-who');
    svg.append(who.svg);
    box.append(svg);
    return box;
  }

  function words(bit, item) {
    const box = el('span', 'spass-words');
    const number = bit?.number ? say('mybit_number', { n: num(bit.number) }) : '';
    const name = bit?.name || number;
    if (name) box.append(el('span', 'spass-kind', say('pass_name')));
    const title = el('b', 'spass-name', name || say('pass_name'));
    title.style.setProperty('--longest', String(longestWord(title.textContent)));
    box.append(title);
    if (item) box.append(el('span', 'spass-item', say('mybit_band_title', { item: window.BitKeep.name(item, ctx) })));
    return box;
  }

  function stub(kind) {
    const box = el('span', 'spass-stub');
    if (kind !== 'week') { box.append(heart()); return box; }
    const { number, word } = daysIn(TRIAL_DAYS, langCode());
    box.append(el('b', '', number), el('span', '', word));
    return box;
  }

  /**
   * The ticket, in a box that measures its room (SupporterPass.css makes its cells smaller in a narrow one).
   * `kind`: 'offer' to join, 'week' for the seven free days, 'over' once they ended: its stub is torn off.
   */
  function pass(kind = 'offer') {
    const bit = ownBit();
    const item = monthItem(bit);
    const root = el('div', `spass is-${kind}`);
    const ticket = el('div', 'spass-ticket');
    const tones = bit && window.BitScenery?.colours(bit);
    if (tones) for (const [name, tone] of [['wall', 'wall'], ['light', 'glow'], ['floor', 'stand'], ['edge', 'standTop'], ['gold', 'brass']]) root.style.setProperty(`--pass-${name}`, tones[tone]);
    ticket.append(stage(bit, item), words(bit, item), el('span', 'spass-holes'));
    if (kind !== 'over') ticket.append(stub(kind));
    root.append(ticket);
    return root;
  }

  // ── What a supporter gets ──────────────────────────────────────────
  function picture(src, spare) {
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', () => { if (spare) { img.src = spare; spare = ''; } else img.remove(); });
    img.src = src;
    return img;
  }

  // The newest drops of the Store, once the catalog answers, over the heart: with none to show, or none
  // that loads, the heart is what is seen.
  async function fillDrops(frame) {
    const gallery = window.CommunityGallery;
    const origin = typeof SERVER === 'string' ? SERVER : '';
    let drops = [];
    try { drops = newest((await (await fetch(`${origin}/api/community/catalog`)).json())?.entries); } catch { /* offline: the heart stays */ }
    if (!drops.length || typeof gallery?.shotUrl !== 'function') return;
    frame.append(...drops.map((d) => picture(gallery.shotUrl(d.id, 1, 'webp'), gallery.shotUrl(d.id, 1, 'png'))));   // SupporterPass.css shows them one by one, the newest stays
  }

  const ROWS = {
    widgets: ['support_sheet_perk_widgets', (frame, tile) => frame.append(picture(`assets/tile-previews/${tile}.webp`))],
    drops: ['support_sheet_perk_store', (frame) => { frame.append(heart()); fillDrops(frame); }],
    sparks: ['support_perk_sparks', (frame) => { for (let i = 0; i < 3 && window.XenonCredits; i++) frame.append(window.XenonCredits.spark({ still: true })); }],
  };

  /** What a supporter gets, each thing beside its picture. `week`: what the seven free days open, where Lyrics is the one widget. */
  function gets(source = '', { week = false } = {}) {
    const tile = !week && /^devclean/.test(source) ? 'devclean' : 'lyrics';
    const list = el('ul', 'spass-gets');
    for (const id of rowsFor(source, week)) {
      const [key, draw] = ROWS[id];
      const li = el('li', `is-${id}`);
      const frame = el('span', 'spass-pic');
      if (id === 'widgets') frame.classList.add(`is-${tile}`);
      draw(frame, tile);
      li.append(frame, el('span', '', say(week && id === 'widgets' ? 'lyrics_pitch_lead' : key)));
      list.append(li);
    }
    return list;
  }

  /** The rest of it in one line: the Discord role, the name on the site, what stays. */
  const also = () => el('p', 'spass-also', say('support_sheet_also'));

  // ── The keys ───────────────────────────────────────────────────────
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

  /** Makes `node`, a button or a link with its label, a key of an invitation: `terms`, its price or how it ends, small under it. */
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

  window.SupporterPass = Object.freeze({ pass, gets, also, price, key, codeForm, icon });
})();
