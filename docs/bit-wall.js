// docs/bit-wall.js: the wall on the Bit page (bit.html#every). One square for every Bit the hub
// has hatched, in order of birth: a Bit its owner shows is drawn alive on a ground of its own hue
// (as the app's card, server/js/bit-companion/card-dna.js) and moves as it does in its owner's
// Xenon; one kept private is the shadow every Bit shares, with its number. After the last one, an
// egg: the next number, for whoever installs next. PAGE numbers at a time, then "Show more".
// Reads GET /bit/stats (how many were born, through BitPage.stats) and GET /bit/list?from=&to= (the
// shown ones in a range). A hub without the list (an older deploy) leaves the last ones shown from
// stats: every shown Bit while they are all among them, else the rest carry only their number.
// Needs /create/bit-kit.js and /bit-page.js (BitPage: the page's words and the hub reader) first.
// Names from the hub go in as text, never markup.
(() => {
  'use strict';
  const P = window.BitPage;
  const X = globalThis.Xenon;
  if (!P || !P.ready || !X) return;
  const { say, num, clean, colors, getJson, stats } = P;

  const PAGE = 60;           // numbers per page: the hub answers up to 120 (LIST_SPAN)
  const REACT_GAP_MS = 1200; // a Bit pointed at again this soon keeps doing what it does
  const REACTIONS = ['hello', 'giggle', 'twirl', 'cheer', 'nod', 'wobble', 'bowThanks', 'wave', 'hop', 'spin', 'dance'];
  const SVG_NS = 'http://www.w3.org/2000/svg';
  // The body every Bit shares (bit-clips.js BODY), on the player's own stage, for a Bit kept private.
  const BODY = 'M6 0h1v2H6zM3 2h6v1H3zM2 3h8v6H2zM3 9h6v1H3zM3 10h2v1H3zM7 10h2v1H7z';

  const wall = document.getElementById('bit-wall');
  const more = document.getElementById('bit-more');
  const note = document.getElementById('bit-wall-note');
  const count = document.getElementById('bit-count');
  const find = document.getElementById('bit-find');
  if (!wall || !more || !note || !count) return;

  const players = new Map(); // number -> { api, last }
  let born = 0;
  let upTo = 0;
  let fallback = null; // the last ones shown, by number, when the hub has no list
  let exact = true;    // false: a Bit missing from the fallback may be shown all the same

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const setNote = (text) => { note.textContent = text || ''; note.hidden = !text; };

  function shadow() {
    const { STAGE } = X.bit;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `${STAGE.x} ${STAGE.y} ${STAGE.w} ${STAGE.h}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', BODY);
    svg.append(path);
    return svg;
  }

  function react(n) {
    const p = players.get(n);
    const now = Date.now();
    if (!p || now - p.last < REACT_GAP_MS) return;
    const pool = REACTIONS.filter((id) => X.bit.clip(id) && id !== p.clip);
    if (!pool.length) return;
    p.clip = pool[Math.floor(Math.random() * pool.length)];
    p.last = now;
    p.api.play(p.clip);
  }

  function shownSlot(bit) {
    const li = el('li', 'bitw-slot is-shown');
    const number = say('number', { n: num(bit.number) });
    const a = el('a', 'bitw-card');
    a.href = '#' + bit.number;
    a.setAttribute('aria-label', bit.name ? `${bit.name}, ${number}` : number);
    const tones = colors(bit.genes);
    if (tones) for (const [k, v] of Object.entries(tones)) a.style.setProperty('--bit-' + k, v);
    const stage = el('span', 'bitw-stage');
    a.append(stage, el('b', 'bitw-name', bit.name || '#' + num(bit.number)), el('span', 'bitw-sub', bit.name ? '#' + num(bit.number) : say(bit.stage)));
    li.append(a);
    try {
      const api = globalThis.XenonBit.mount(stage, {});
      api.set({ ok: true, hatched: true, genes: bit.genes, worn: bit.worn });
      players.set(bit.number, { api, last: 0, clip: '' });
      const poke = () => react(bit.number);
      a.addEventListener('pointerenter', poke);
      a.addEventListener('focus', poke);
    } catch { stage.append(shadow()); }
    return li;
  }

  function privateSlot(n) {
    const li = el('li', 'bitw-slot is-private');
    const card = el('div', 'bitw-card');
    const stage = el('span', 'bitw-stage');
    stage.append(shadow());
    card.append(stage, el('b', 'bitw-name', '#' + num(n)), el('span', 'bitw-sub', exact ? say('private') : ''));
    li.append(card);
    return li;
  }

  // After the last Bit: the next number, still an egg, for whoever installs Xenon next.
  function nextSlot(n) {
    const li = el('li', 'bitw-slot is-next');
    const a = el('a', 'bitw-card');
    a.href = '/download.html';
    a.setAttribute('data-track', 'download_click');
    a.setAttribute('data-track-location', 'bit_wall');
    const stage = el('span', 'bitw-stage');
    a.append(stage, el('b', 'bitw-name', '#' + num(n)), el('span', 'bitw-sub', say('next')));
    li.append(a);
    try { globalThis.XenonBit.mount(stage, {}); } catch { /* the words carry it */ }
    return li;
  }

  async function shownIn(from, to) {
    let out = null;
    try { out = await getJson(`/bit/list?from=${from}&to=${to}`); } catch { out = null; }
    const body = out && out.body;
    if (body && body.ok === true && Array.isArray(body.bits)) { exact = true; return body.bits.map(clean).filter(Boolean); }
    if (fallback) { exact = fallback.exact; return fallback.bits.filter((b) => b.number >= from && b.number <= to); }
    throw new Error('offline');
  }

  async function page() {
    const from = upTo + 1;
    const to = Math.min(born, upTo + PAGE);
    more.hidden = true;
    wall.setAttribute('aria-busy', 'true');
    let bits;
    try { bits = await shownIn(from, to); } catch {
      setNote(say('offline'));
      more.hidden = false;
      wall.setAttribute('aria-busy', 'false');
      return;
    }
    setNote('');
    const byNumber = new Map(bits.filter((b) => b.number >= from && b.number <= to).map((b) => [b.number, b]));
    const slots = [];
    for (let n = from; n <= to; n++) slots.push(byNumber.has(n) ? shownSlot(byNumber.get(n)) : privateSlot(n));
    upTo = to;
    if (upTo >= born) slots.push(nextSlot(born + 1));
    wall.append(...slots);
    wall.setAttribute('aria-busy', 'false');
    more.hidden = upTo >= born;
    mark();
  }

  // The Bit open at the top of the page is marked on the wall too.
  function mark() {
    const m = /^#([1-9]\d{0,8})$/.exec(location.hash);
    for (const a of wall.querySelectorAll('a[aria-current]')) a.removeAttribute('aria-current');
    const open = m && wall.querySelector(`a[href="#${m[1]}"]`);
    if (open) open.setAttribute('aria-current', 'true');
  }

  async function start() {
    const s = await stats();
    if (!s) {
      count.textContent = say('offline');
      setNote(say('offline'));
      wall.setAttribute('aria-busy', 'false');
      return;
    }
    born = s.born;
    fallback = { bits: s.recent, exact: s.shown <= s.recent.length };
    count.textContent = s.shown ? say('count', { born: num(born), shown: num(s.shown) }) : say('none');
    if (born) await page();
    else { wall.append(nextSlot(1)); wall.setAttribute('aria-busy', 'false'); }
  }

  more.addEventListener('click', () => { page(); });
  window.addEventListener('hashchange', mark);
  if (find) {
    find.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const n = Number(new FormData(find).get('n'));
      if (Number.isSafeInteger(n) && n >= 1) location.hash = '#' + n;
    });
  }
  start();
})();
