// Runs in the page: what a person cannot read or press in one tile, one dialog or the page. Self-contained, it is sent as text.
//   side / below  words cut by their box, with nothing to scroll
//   dots          a key, a tab, a label or a number shortened with dots (a song or a name may be)
//   covered       a line of words, or a key, with something else drawn over its middle
//   gone          words with no part on screen and nothing to scroll to them
//   outside       words or a key past the edge of the tile, or of the window
//   touching      a key with a ground of its own that sticks to the picture, the ticket or the other key above or below it

/** @param {{ tile?: string, layers?: boolean, page?: boolean }} what one tile, the layers opened since markLayers, or the page around the tiles */
export function readBox({ tile: tileId, layers, page }) {
  const KEYS = 'button, [role="button"], [role="tab"], a[href], input:not([type="hidden"]), select, textarea';
  const SKIP = `.sr-only, .visually-hidden, style, script, option, noscript, .ui-resizable-handle${page ? ', .grid-stack-item' : ''}`;
  const SLACK = 2;
  const KEY_SLACK = 7; // a key's hover ground may reach past its line; its words are read on their own
  const found = new Set();
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const nameOf = (el) => {
    const own = typeof el.className === 'string' ? el.className : el.className?.baseVal || '';
    const cls = own.trim().split(/\s+/)[0];
    return cls ? `.${cls}` : el.parentElement && el !== document.body ? `${nameOf(el.parentElement)} ${el.localName}` : el.localName;
  };
  const scrolls = (style, el, axis) => /auto|scroll/.test(axis === 'x' ? style.overflowX : style.overflowY)
    && (axis === 'x' ? el.scrollWidth > el.clientWidth + 1 : el.scrollHeight > el.clientHeight + 1);
  const namesAKey = (el, words) => { const key = el.closest(`${KEYS}, label`); return !!key && key.textContent.trim() === words; };
  // The outermost fixed box an element sits in: a dialog, a sheet, a toast.
  const layerOf = (el) => { let layer = null; for (let a = el; a; a = a.parentElement) if (getComputedStyle(a).position === 'fixed') layer = a; return layer; };

  // Something opened over the window it belongs to: a list, a viewer, a sheet, with a ground of its own.
  const standsOver = (top, el) => {
    for (let a = top; a && !a.contains(el); a = a.parentElement) {
      const style = getComputedStyle(a);
      if (/absolute|fixed/.test(style.position) && (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none' || a.getBoundingClientRect().height > innerHeight * 0.6)) return true;
    }
    return false;
  };

  // The part of `t` a box still shows: words shortened on purpose are judged by what is left of them.
  const boxOf = ({ left, top, right, bottom }) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  const keepInside = (t, q) => Object.assign(t, boxOf({ left: Math.max(t.left, q.left), top: Math.max(t.top, q.top), right: Math.min(t.right, q.right), bottom: Math.min(t.bottom, q.bottom) }));

  // How a box around `el` cuts the rectangle `t`: '' when it does not, 'away' when it can be scrolled to.
  const cutOf = (el, t, words, slack = SLACK) => {
    let a = el;
    for (; a && a !== document.documentElement; a = a.parentElement) {
      const style = getComputedStyle(a);
      const q = a.getBoundingClientRect();
      if (style.display !== 'contents') {
        // Whatever the slack, a box that scrolls brings the rest up.
        if ((t.bottom > q.bottom + SLACK || t.top < q.top - SLACK) && scrolls(style, a, 'y')) return 'away';
        if (q.width < 2 || q.height < 2) { if (style.overflowX !== 'visible') return 'away'; }
        else if (style.overflowX !== 'visible' && (t.right > q.right + slack || t.left < q.left - slack)) {
          if (scrolls(style, a, 'x')) return 'away';
          if (t.left >= q.right || t.right <= q.left) return 'gone';
          if (style.textOverflow !== 'ellipsis') return 'side';
          if (namesAKey(el, words) || el.closest('h1, h2, h3, h4') || /^[\d.,:%°+-]+\D{0,4}$/.test(words)) return 'dots';
          keepInside(t, q);
        }
        if (style.overflowY !== 'visible' && (t.bottom > q.bottom + slack + 1 || t.top < q.top - slack - 1)) {
          if (style.webkitLineClamp === 'none') return t.top >= q.bottom || t.bottom <= q.top ? 'gone' : 'below';
          keepInside(t, q);
        }
      }
      if (style.position === 'fixed') break;
    }
    if (tileId) return '';
    return t.right > innerWidth + slack || t.left < -slack || (a && a !== document.documentElement && (t.bottom > innerHeight + slack + 1 || t.top < -slack - 1)) ? 'outside' : '';
  };
  const coveredBy = (el, t) => {
    const top = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
    if (!top || top === el || top.contains(el) || el.contains(top)) return null;
    // The initial that stands in for a face until its picture is there: decoration, under the picture on purpose.
    if (top.tagName === 'IMG' && top.parentElement === el.parentElement && el.closest('[aria-hidden="true"]')) return null;
    const key = el.closest(KEYS);
    if (key && (key === top || key.contains(top))) return null;
    if (tileId ? !el.closest('.grid-stack-item').contains(top) : layerOf(top) !== layerOf(el) || standsOver(top, el)) return null;
    return top.closest('label')?.contains(el) ? null : top;
  };

  // Each line on its own, as far as it is shown: a control over the second line hides words too.
  const linesOf = (range, t) => [...range.getClientRects()].map((q) => keepInside(boxOf(q), t)).filter((q) => q.width > 1 && q.height > 1);

  // A box the eye sees as one thing: with a ground, an edge or a picture of its own.
  const painted = (el) => {
    if (/^(img|svg|canvas|video|progress)$/i.test(el.tagName)) return !el.closest(KEYS);
    const style = getComputedStyle(el);
    return style.backgroundImage !== 'none' || !/^rgba\(.*, 0\)$|^transparent$/.test(style.backgroundColor) || parseFloat(style.borderTopWidth) > 0 && !/^rgba\(.*, 0\)$/.test(style.borderTopColor);
  };
  const AIR = 3;        // less than this between two boxes and they read as one
  const TALL = 26;
  // A list of rows, or a row of a table, is close on purpose: its boxes are of one kind.
  const alike = (a, b) => a.className === b.className || a.parentElement === b.parentElement && a.localName === b.localName && nameOf(a) === nameOf(b);
  // What scrolls passes close to what stays: only boxes that move together can stick together.
  const moverOf = (el) => { let a = el.parentElement; while (a && !scrolls(getComputedStyle(a), a, 'y')) a = a.parentElement; return a; };
  const onTop = ({ el, t }) => { const top = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); return !!top && (el.contains(top) || top.contains(el)); };
  const touching = (root) => {
    const boxes = [...root.querySelectorAll('*')].filter((el) => !el.closest(SKIP) && shown(el) && !(page && layerOf(el)) && painted(el))
      .map((el) => ({ el, t: el.getBoundingClientRect() })).filter(({ t }) => t.height >= TALL && t.width >= TALL);
    for (const key of boxes.filter(({ el }) => el.matches(KEYS))) for (const other of boxes) {
      if (key.el === other.el || key.el.contains(other.el) || other.el.contains(key.el) || alike(key.el, other.el) || [key, other].some(({ el }) => !/static|relative/.test(getComputedStyle(el).position))) continue;
      const gap = Math.max(key.t.top - other.t.bottom, other.t.top - key.t.bottom);
      const shared = Math.min(key.t.right, other.t.right) - Math.max(key.t.left, other.t.left);
      if (gap > -2 && gap < AIR && shared > 0.5 * Math.min(key.t.width, other.t.width)
        && moverOf(key.el) === moverOf(other.el) && onTop(key) && onTop(other)) found.add(`touching ${nameOf(key.el)} "${key.el.textContent.trim().slice(0, 28)}" and ${nameOf(other.el)}`);
    }
  };

  const read = (root) => {
    touching(root);
    const box = root.getBoundingClientRect();
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const words = n.data.trim(), el = n.parentElement;
      if (!words || el.closest(SKIP) || !shown(el) || (page && layerOf(el))) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const t = boxOf(range.getBoundingClientRect());
      if (t.width < 1 || t.height < 1) continue;
      const cut = cutOf(el, t, words);
      if (cut === 'away') continue;
      if (cut) { found.add(`${cut} ${nameOf(el)} "${words.slice(0, 28)}"`); continue; }
      if (getComputedStyle(el).pointerEvents === 'none') continue;
      const over = linesOf(range, t).map((line) => coveredBy(el, line)).find(Boolean);
      if (over) found.add(`covered ${nameOf(el)} "${words.slice(0, 28)}" by ${nameOf(over)}`);
    }
    for (const el of root.querySelectorAll(KEYS)) {
      if (el.closest(SKIP) || !shown(el) || (page && layerOf(el))) continue;
      const t = boxOf(el.getBoundingClientRect());
      if (t.width < 2 || t.height < 2) continue;
      const cut = cutOf(el, t, '', KEY_SLACK);
      if (cut === 'away') continue;
      const name = `${nameOf(el)} "${(el.getAttribute('aria-label') || el.title || el.textContent || '').trim().slice(0, 28)}"`;
      if (cut) { found.add(`${cut} key ${name}`); continue; }
      if (tileId && (t.right > box.right + SLACK || t.bottom > box.bottom + SLACK || t.left < box.left - SLACK || t.top < box.top - SLACK)) { found.add(`outside key ${name}`); continue; }
      if (getComputedStyle(el).pointerEvents === 'none') continue;
      const over = coveredBy(el, t);
      if (over) found.add(`covered key ${name} by ${nameOf(over)}`);
    }
    return [Math.round(box.width), Math.round(box.height)];
  };

  if (tileId) {
    const tile = document.querySelector(`.grid-stack-item[gs-id="${tileId}"]`);
    return tile ? { size: read(tile), found: [...found] } : { missing: true, found: [] };
  }
  if (page) return { size: read(document.body), found: [...found] };
  const opened = [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).position === 'fixed' && layerOf(el) === el && shown(el) && el.getBoundingClientRect().height > 1 && !window.__fitBefore?.has(el));
  if (layers && !opened.length) return { missing: true, found: [] };
  const sizes = opened.map(read);
  return { size: sizes[0], found: [...found] };
}

/** Runs in the page before something opens: what is already on screen is not what opened. */
export function markLayers() {
  window.__fitBefore = new Set([...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).position === 'fixed' && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
}

// Runs in the page: the tile alone, at x,y 0,0, this many cells of a page `rows` high; on a phone the page stacks it by itself.
export async function placeTile({ id, cells: [w, h], rows, wait }) {
  const layout = getDashboardLayout();
  for (const other in layout.widgets) layout.widgets[other].visible = false;
  layout.copies = [];
  layout.groups = {};
  delete layout.portrait;
  const page = layout.pages[0].id;
  layout.pages = [{ id: page, name: '', rows }];
  Object.assign(layout.widgets[id], { visible: true, page, x: 0, y: 0, w, h });
  saveDashboardLayout(layout, { status: false, server: false });
  applyDashboardLayout();
  await new Promise((done) => setTimeout(done, wait));
}
