// Runs in the page: opens every list and small menu there is in one tile or on the screen, and says which one a
// person cannot read whole. readBox only sees what is already open. It came from the Deck's new key window,
// December 2026: a list cut after two rows, because the pane around it fades at its end with a mask.
//   cut      a corner or a side of the open list is not there: a box, a tile or a mask around it takes it away
//   outside  it reaches past the window
//   low      so little of it shows that it cannot be scrolled with a finger
//   shut     the press opened nothing

/** @param {{ tile?: string }} what one tile, or everything on screen */
export async function readLists({ tile }) {
  // What opens, what it opens, and how: a press, or words typed in a search field.
  const MENUS = [
    ['.cs-trigger', '.cs-panel'],
    ['.time-picker-display', '.time-picker-dropdown'],
    ['.ai-attach-btn', '.ai-attach-menu'],
    ['.tww-acct', '.tww-acct-pop'],
    ['.sw-add-input', '.sw-results', 'typed'],
    ['.fw-add-input', '.fw-results', 'typed'],
    ['.nw-add-input', '.nw-results', 'typed'],
  ];
  const SLACK = 2, INSET = 6, LEAST = 120, FULL_LIST = 8, SEARCH_MS = 700, OPEN_MS = 220;
  const found = new Set();
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const root = tile ? document.querySelector(`.grid-stack-item[gs-id="${tile}"]`) : document;
  if (!root) return [];

  const inTopLayer = (el) => { try { return !!el.closest(':popover-open'); } catch { return false; } };
  // A mask hides what it covers but a press still lands on it, so elementFromPoint cannot tell.
  const maskedBy = (panel, r) => {
    if (inTopLayer(panel)) return null;
    for (let a = panel.parentElement; a; a = a.parentElement) {
      const style = getComputedStyle(a), q = a.getBoundingClientRect();
      if (style.maskImage !== 'none' && (r.bottom > q.bottom + SLACK || r.top < q.top - SLACK || r.right > q.right + SLACK || r.left < q.left - SLACK)) return a;
    }
    return null;
  };
  const nameOf = (el) => el.id || el.closest('.cs-wrap')?.nextElementSibling?.id || (typeof el.className === 'string' && el.className.trim().split(/\s+/)[0]) || el.localName;
  const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || el.placeholder || '').trim().slice(0, 28);

  const judge = (panel) => {
    const r = panel.getBoundingClientRect();
    if (r.top < -SLACK || r.left < -SLACK || r.right > innerWidth + SLACK || r.bottom > innerHeight + SLACK) return 'outside';
    if (maskedBy(panel, r)) return 'cut';
    const xs = [r.left + INSET, r.left + r.width / 2, r.right - INSET], ys = [r.top + INSET, r.top + r.height / 2, r.bottom - INSET];
    if (ys.some((y) => xs.some((x) => !panel.contains(document.elementFromPoint(x, y))))) return 'cut';
    return panel.clientHeight < Math.min(panel.scrollHeight - 1, LEAST) ? 'low' : '';
  };

  const openOne = async (opener, panelSelector, typed, again) => {
    opener.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    await wait(60); // the scroll event comes a frame later, and a scroll closes lists
    const o = opener.getBoundingClientRect();
    if (!opener.contains(document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2))) return; // under another window
    const near = (el) => el && (el.querySelector(panelSelector) || near(el.parentElement));
    const before = near(opener.parentElement);
    if (typed) { opener.focus(); opener.value = 'an'; opener.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (!before || !shown(before)) opener.click(); // some screens are looked at with a list already open
    await wait(typed ? SEARCH_MS : OPEN_MS);
    if (typed && !opener.isConnected) opener = again() || opener; // new figures came in and the tile was drawn again
    const panel = near(opener.parentElement);
    const line = (kind) => found.add(`${kind} list ${nameOf(opener)} "${labelOf(opener)}"`);
    if (!panel || !shown(panel)) { line('shut'); return; }
    // The demo's searches answer with a row or two: the list is judged as long as it gets.
    const inThePage = getComputedStyle(panel).position === 'static', first = inThePage ? judge(panel) : '';
    if (typed) for (let n = panel.children.length; n > 0 && n < FULL_LIST; n++) panel.append(panel.children[0].cloneNode(true));
    if (inThePage) panel.scrollIntoView({ block: 'nearest' }); // the app brought the rows it had into view, not these
    const wrong = first || judge(panel);
    if (wrong) line(wrong);
    if (typed) { opener.value = ''; opener.dispatchEvent(new Event('input', { bubbles: true })); opener.blur(); }
    else if (opener.isConnected && shown(panel)) opener.click();
    await wait(30);
  };

  for (const [openers, panel, typed] of MENUS) {
    for (const opener of [...root.querySelectorAll(openers)]) if (opener.isConnected && !opener.disabled && shown(opener)) await openOne(opener, panel, typed, () => root.querySelector(openers));
  }
  return [...found];
}
