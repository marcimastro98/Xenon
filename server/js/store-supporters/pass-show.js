'use strict';
// What the supporter pass opens, on a screen: a list of packs and, large beside it, the one picked.
// The windows of the pass (pass-window.js) open on it. The stills come with the app
// (assets/pass/), so it shows at once and with no network; the Store's moving picture follows for
// the pack being looked at. The packs are checked against the Store's catalog: one that left it, or
// that the free week does not open, is not promised. Every word is set with textContent.
(() => {
  const MAX_ROWS = 6;
  const FEW = 3; // fewer chosen packs than this in the Store: its newest ones fill the list
  const LYRICS = 'feature-lyrics';
  const DEVCLEAN = 'feature-devclean';
  // The packs chosen for the show, each with its still in assets/pass/.
  const PACKS = [
    { id: 'lakeside', name: 'Lakeside', kind: 'theme' },
    { id: 'notte-stellata', name: 'Notte Stellata', kind: 'bundle' },
    { id: 'atelier-78', name: 'Atelier 78', kind: 'bundle' },
    { id: 'nitrato', name: 'Nitrato', kind: 'bundle' },
    { id: 'car-stereo-scene', name: 'Joyride Scene', kind: 'ambient' },
  ];
  // The widgets of the app itself, which the Store has no picture of.
  const FEATURES = {
    [LYRICS]: { id: LYRICS, name: 'layout_widget_lyrics', kind: 'widget', still: 'assets/pass/feature-lyrics.webp' },
    [DEVCLEAN]: { id: DEVCLEAN, name: 'layout_widget_devclean', kind: 'widget', still: 'assets/pass/feature-devclean.webp' },
  };
  const stillOf = (id) => (PACKS.some((p) => p.id === id) ? `assets/pass/${id}.webp` : '');

  /** Pure: does the pass open this catalog entry? */
  const opens = (e) => !!e && !e.limited && (e.locked || e.supportersOnly) && !(e.sparks > 0 && e.supportersOnly !== true);

  const rowOf = (e) => ({ id: e.id, name: e.name, kind: e.kind, still: '' });
  const newest = (known, may, had) => [...known.values()]
    .filter((e) => e.shots > 0 && may(e.id) && !had.some((p) => p.id === e.id))
    .sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || ''))).map(rowOf);

  /**
   * Pure: the packs to show, what the person was looking at first. `entries`: the Store's catalog, or
   * null while it is not known: the chosen packs then stand as they are. `week`: only what the free
   * week opens, by `covers`. `entry`: the id of the pack they came from.
   */
  function rowsFor(entries, { source = '', entry = '', week = false, covers = () => true } = {}) {
    const known = Array.isArray(entries) ? new Map(entries.filter((e) => e?.id).map((e) => [e.id, e])) : null;
    const may = (id) => !known || (opens(known.get(id)) && (!week || covers(known.get(id))));
    const packs = PACKS.filter((p) => may(p.id)).map((p) => ({ ...p, name: known?.get(p.id)?.name || p.name, still: stillOf(p.id) }));
    if (known && packs.length < FEW) packs.push(...newest(known, may, packs).slice(0, MAX_ROWS - 1 - packs.length));
    const rows = [...packs, FEATURES[LYRICS]];
    let first = null;
    if (/^devclean/.test(source) && !week) first = FEATURES[DEVCLEAN];
    else if (/^lyrics/.test(source)) first = FEATURES[LYRICS];
    else if (entry && known && may(entry)) {
      const e = known.get(entry);
      first = rows.find((r) => r.id === entry) || (e.shots > 0 ? rowOf(e) : null);
    }
    if (!first) return rows;
    const rest = rows.filter((r) => r.id !== first.id);
    if (rest.length >= MAX_ROWS) rest.splice(MAX_ROWS - 2, rest.length - MAX_ROWS + 1); // Lyrics, the last, stays
    return [first, ...rest];
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { rowsFor, stillOf, PACKS, FEATURES, MAX_ROWS };
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const CELL = 24;            // the side of a square the old picture leaves in
  const DISSOLVE_MS = 480;
  const MOVING_AFTER_MS = 700; // only for a pack somebody stays on: the moving picture weighs megabytes

  const origin = () => (typeof SERVER === 'string' ? SERVER : '');
  const say = (key) => window.t(key);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = () => document.body.classList.contains('low-power-gpu') || navigator.connection?.saveData === true;
  const shot = (id, ext) => window.CommunityGallery.shotUrl(id, 1, ext);
  const nameOf = (row) => (FEATURES[row.id] ? say(FEATURES[row.id].name) : row.name);
  const KINDS = { theme: 'preset_kind_theme', bundle: 'gallery_kind_bundle', ambient: 'gallery_kind_ambient', bg: 'gallery_kind_bg', widget: 'preset_kind_widget' };
  const kindOf = (row) => say(KINDS[row.kind] || 'gallery_kind_bundle');

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /** A picture of `row`: its still, else the Store's, else the icon of its kind: never a hole. */
  function picture(row) {
    const box = el('span', 'pshow-pic');
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    const gallery = window.CommunityGallery;
    const sources = [row.still, ...(row.shots !== 0 && !FEATURES[row.id] && gallery ? [shot(row.id, 'webp'), shot(row.id, 'png')] : [])].filter(Boolean);
    const next = () => {
      const src = sources.shift();
      if (src) { img.src = src; return; }
      img.remove();
      if (gallery) box.append(gallery.kindIcon(row.kind));
    };
    img.addEventListener('error', next);
    box.append(img);
    next();
    return box;
  }

  // The old picture leaves in square cells, starting from where the Bit stands.
  function dissolve(screen, img) {
    if (!img?.naturalWidth || calm()) return;
    const w = screen.clientWidth;
    const h = screen.clientHeight;
    const canvas = el('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    g.drawImage(img, 0, (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    screen.append(canvas);
    const cells = [];
    for (let y = 0; y < h; y += CELL) for (let x = 0; x < w; x += CELL) cells.push([x, y, (Math.hypot(w * 0.75 - x, h - y) / Math.hypot(w, h)) * 0.8 + Math.random() * 0.2]);
    cells.sort((a, b) => a[2] - b[2]);
    const from = performance.now();
    let gone = 0;
    const step = () => {
      const at = (performance.now() - from) / DISSOLVE_MS;
      for (; gone < cells.length && cells[gone][2] <= at; gone++) g.clearRect(cells[gone][0], cells[gone][1], CELL, CELL);
      if (at < 1 && canvas.isConnected) requestAnimationFrame(step);
      else canvas.remove();
    };
    requestAnimationFrame(step);
  }

  let catalog = null; // the last answer of the Store, asked again at each opening
  async function readCatalog() {
    try { catalog = (await (await fetch(`${origin()}/api/community/catalog`)).json())?.entries || catalog; }
    catch { /* offline: the chosen packs stand as they are */ }
    return catalog;
  }

  /**
   * The screen and its list. `o`: what rowsFor takes, or `rows` ready made ([{ id, name, kind, still, shots }]);
   * `off`: these are not on this PC any more; `onPick(row)` at each pick, the first one too.
   * Returns { root, picked(), mark(id, text) }.
   */
  function make(o = {}) {
    const root = el('div', `pshow${o.off ? ' is-off' : ''}`);
    const list = root.appendChild(el('ul', 'pshow-list'));
    list.setAttribute('aria-label', say('pass_packs'));
    const screen = root.appendChild(el('div', 'pshow-screen'));
    const notes = new Map(); // id -> the word in place of the kind
    let rows = [];
    let at = null;
    let timer = 0;

    // The same pack moving, once it has come: nothing is drawn in its place before.
    function moveLater(row) {
      clearTimeout(timer);
      if (o.off || FEATURES[row.id] || !window.CommunityGallery || calm() || light()) return;
      timer = setTimeout(async () => {
        if (!root.isConnected) return;
        const img = el('img');
        img.src = shot(row.id, 'webp');
        try { await img.decode(); } catch { return; }
        if (at?.id === row.id && root.isConnected) show(img, row);
      }, MOVING_AFTER_MS);
    }
    function show(img, row) {
      img.alt = nameOf(row);
      screen.querySelector('.pshow-pic, img')?.replaceWith(img);
    }

    function pick(row, quiet = false) {
      if (at?.id === row.id) return;
      if (!quiet) dissolve(screen, screen.querySelector('img'));
      at = row;
      const pic = picture(row);
      pic.firstChild.alt = nameOf(row);
      screen.querySelectorAll('.pshow-pic, img').forEach((n) => { n.remove(); });
      screen.prepend(pic);
      list.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.pack === row.id)); });
      moveLater(row);
      o.onPick?.(row, quiet);
    }

    function draw(next) {
      if (next.map((r) => r.id).join() === rows.map((r) => r.id).join()) return;
      const held = list.contains(document.activeElement) ? document.activeElement.dataset.pack : '';
      rows = next;
      root.style.setProperty('--rows', String(Math.max(3, rows.length)));
      list.replaceChildren(...rows.map((row) => {
        const li = el('li');
        const b = li.appendChild(el('button'));
        b.type = 'button';
        b.dataset.pack = row.id;
        const words = el('span', 'pshow-name', nameOf(row));
        words.append(el('small', '', notes.get(row.id) || kindOf(row)));
        b.append(picture(row), words);
        b.addEventListener('click', () => pick(row));
        b.setAttribute('aria-pressed', String(at?.id === row.id));
        return li;
      }));
      if (held) list.querySelector(`[data-pack="${held}"]`)?.focus({ preventScroll: true });
      const still = at && rows.find((r) => r.id === at.id);
      if (!still || !root.isConnected) pick(rows[0], true);
    }

    if (o.rows) draw(o.rows);
    else {
      const rule = { ...o, covers: (e) => window.TrialPass.covers(e) };
      draw(rowsFor(catalog, rule));
      readCatalog().then((entries) => draw(rowsFor(entries, rule)));
    }
    return {
      root,
      picked: () => at,
      mark(id, text) {
        notes.set(id, text);
        const small = list.querySelector(`[data-pack="${id}"] small`);
        if (small) small.textContent = text;
      },
    };
  }

  /** One pack's picture for a card that invites, the one the person came from when the app has its still. */
  function card(source = '') {
    const [row] = rowsFor(null, { source });
    const pic = picture(row);
    pic.classList.add('is-card');
    return pic;
  }

  window.PassShow = Object.freeze({ make, card, nameOf, stillOf });
})();
