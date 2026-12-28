// The toolbar of a Deck being edited: the size of the keys, the strip under them, the button that opens
// its look, and the grid by hand or fitted.
'use strict';

window.DeckEditTools = (wrapper) => {
  const { saveConfig, render, openDeckStyleModal, showDeckToast } = wrapper;

  const { getConfig } = window.DeckStoreReads;
  const { tr, el } = window.DeckParts;
  const { applyAutoGrid } = window.DeckNav;

  // What anyone changes is on the bar: the size of the keys, the strip, the look. The grid by hand
  // waits behind its own button. Each control saves the config and draws the Deck again.
  const gridOpen = new Set();              // the instances whose grid controls are open

  const ICONS = {
    strip: 'M4 4h16a1 1 0 0 1 1 1v7H3V5a1 1 0 0 1 1-1Zm-1 11h18v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4Z',
    look: 'M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.42-4.03-8-9-8Zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z',
    grid: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  };
  /** A button of the bar. pressed: true or false makes it a switch. */
  function tool(cls, icon, words, pressed) {
    const b = el('button', ('deck-tool ' + cls).trim()); b.type = 'button';
    if (icon) b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[icon] + '"/></svg>';
    b.append(el('span', '', words));
    b.title = words;                          // on a small tile the drawing is all there is
    b.setAttribute('aria-label', words);
    if (pressed !== undefined) {
      b.setAttribute('aria-pressed', String(pressed));
      b.append(el('i', 'deck-switch'));
    }
    return b;
  }

  function buildTools(tile, instanceId, cfg, profileId) {
    const tools = el('div', 'deck-tools');
    const rowLayout = el('div', 'deck-tools-row');
    tools.appendChild(rowLayout);

    const sizes = el('div', 'deck-sizes');
    sizes.setAttribute('role', 'group');
    sizes.setAttribute('aria-label', tr('deck_keysize', 'Tasti'));
    for (const [val, label, side] of [['sm', tr('deck_keysize_sm', 'S'), 8], ['md', tr('deck_keysize_md', 'M'), 12], ['lg', tr('deck_keysize_lg', 'L'), 16]]) {
      const b = el('button'); b.type = 'button';
      b.append(el('span', '', label));
      b.style.setProperty('--side', side + 'px');
      b.title = tr('deck_keysize', 'Tasti') + ': ' + label;
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', String(cfg.keySize === val));
      b.addEventListener('click', () => {
        if (cfg.keySize === val) return;
        const next = applyAutoGrid(tile, instanceId, Object.assign({}, getConfig(instanceId), { keySize: val }));
        saveConfig(instanceId, next);
        render(tile, instanceId);
      });
      sizes.appendChild(b);
    }
    // Keys of several sizes stand where they were put: there each key has its own corner to drag.
    const arranged = window.DeckModel.isArranged(window.DeckModel.getProfile(cfg, profileId));
    if (!arranged) rowLayout.appendChild(sizes);
    const rowGrid = el('div', 'deck-tools-row');

    const fit = tool('', '', tr('deck_autofit', 'Auto'), !!cfg.autoFit);
    fit.addEventListener('click', () => {
      // Toggle the per-instance flag only; do NOT bake the current tile fit into the
      // durable grid. Turning auto-fit ON lets render() fit the DISPLAY next frame
      // (render-only); turning it OFF reveals the canonical saved grid as-is. Baking
      // the fit here is what seeded the cross-instance grid drift.
      const next = Object.assign({}, getConfig(instanceId), { autoFit: !cfg.autoFit });
      saveConfig(instanceId, next);
      render(tile, instanceId);
    });
    if (!arranged) rowGrid.appendChild(fit);

    // The numbers are the grid on screen, fitted ones included; taking one by hand ends the fit. On a
    // phone the keys stand in a column of their own, which no number here would change.
    if (window.DeckPageGrid.isAsSaved(instanceId)) {
      const min = window.DeckModel.DECK_MIN, max = window.DeckModel.DECK_MAX;
      // The steppers act on the SHOWN profile's own grid — each profile keeps its
      // own cols/rows, so resizing this one never reflows the others.
      const grid = window.DeckModel.gridOf(cfg, profileId);
      const mkStepper = (dim, label) => {
        const grp = el('div', 'deck-count');
        grp.appendChild(el('span', '', label));
        const dec = el('button', '', '−'); dec.type = 'button'; dec.disabled = grid[dim] <= min;
        const val = el('b', '', String(grid[dim]));
        const inc = el('button', '', '+'); inc.type = 'button'; inc.disabled = grid[dim] >= max;
        const setDim = (n) => {
          const cur = getConfig(instanceId);
          const g = window.DeckModel.gridOf(cur, profileId);
          const cols = dim === 'cols' ? n : g.cols;
          const rows = dim === 'rows' ? n : g.rows;
          const next = window.DeckModel.reshapeDeckConfig(cur, cols, rows, { compact: false, profileId });
          const own = next.profiles.find((p) => p.id === (profileId || next.activeProfile));
          if (own.cols === g.cols && own.rows === g.rows) { showDeckToast(tr('deck_grid_full', '')); return; }
          delete own.flow;   // a grid chosen by hand stays as chosen
          saveConfig(instanceId, { ...next, autoFit: false }, own.id);
          render(tile, instanceId);
        };
        dec.addEventListener('click', () => setDim(grid[dim] - 1));
        inc.addEventListener('click', () => setDim(grid[dim] + 1));
        grp.append(dec, val, inc);
        return grp;
      };
      rowGrid.appendChild(mkStepper('cols', tr('deck_cols', 'Col')));
      rowGrid.appendChild(mkStepper('rows', tr('deck_rows', 'Righe')));
    } else rowGrid.appendChild(el('p', 'deck-tools-note', tr('deck_grid_drawn', '')));

    const media = tool('is-strip', 'strip', tr('deck_now_strip', 'Striscia Adesso'), !!cfg.showMedia);
    media.title += '. ' + tr('deck_now_strip_is', '');
    media.addEventListener('click', () => {
      saveConfig(instanceId, Object.assign({}, getConfig(instanceId), { showMedia: !cfg.showMedia }));
      render(tile, instanceId);
    });
    rowLayout.appendChild(media);

    // Open the appearance modal (theme/shape/plate + background + music, with a
    // live preview of the deck and its music bar).
    const custom = tool('deck-customize', 'look', tr('deck_style_open', 'Personalizza'));
    custom.addEventListener('click', () => openDeckStyleModal(tile, instanceId, profileId));
    rowLayout.appendChild(custom);

    const grid = tool('is-grid', 'grid', tr('deck_grid', 'Griglia'));
    const showGrid = () => {
      const open = gridOpen.has(instanceId);
      grid.setAttribute('aria-expanded', String(open));
      rowGrid.hidden = !open;
    };
    grid.addEventListener('click', () => {
      if (!gridOpen.delete(instanceId)) gridOpen.add(instanceId);
      showGrid();
    });
    showGrid();
    rowLayout.appendChild(grid);
    tools.appendChild(rowGrid);

    return tools;
  }

  return { buildTools };
};
