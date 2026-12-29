// The background and decorations pages of the per-tile style editor
// (tile-style-editor.js): a picture or gradient behind the widget, and the
// decorations composed from tile-style-decor-frame/-overlays/-extras.js.
//
// Both build on `ctx`: { work, commit, tt, TDP, toast, busyPick, seedAccent }.
// `work.decor` is the editor's loose working copy; normalizeTileStyle() cleans
// it on commit, so nothing here validates sources or clamps numbers.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const pct = (v) => `${Math.round(v)}%`;

  function backgroundPane(ctx) {
    const { work, commit, tt } = ctx;
    const bg = work.decor.bg;
    const pane = mk('div', 'tile-style-body');
    const prev = mk('div', 'decor-preview');
    const adjust = mk('div', 'tsf-section');
    const emptyHint = mk('div', 'tile-style-hint', tt('tile_style_bg_empty', 'Choose a picture or a gradient to adjust it here.'));
    const fields = [];
    // Dim, blur and opacity act on the picture: with nothing to act on they
    // would be three sliders that do nothing, so they wait for one.
    const refresh = () => {
      const g = tileGradCss(bg.grad);
      prev.style.backgroundImage = [g, cssUrl(bg.src)].filter(Boolean).join(', ');
      prev.classList.toggle('empty', !bg.src && !g);
      const any = !!(bg.src || g);
      adjust.hidden = !any;
      // A gradient fills the tile and is soft already.
      if (fields.length) [fields[0], fields[3]].forEach((f) => { f.row.hidden = !bg.src; });
      emptyHint.hidden = any;
      clear.hidden = !bg.src;
    };
    const change = () => { refresh(); commit(); };

    const btns = mk('div', 'decor-btnrow');
    const file = mk('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    const up = mk('button', 'tile-style-btn', tt('decor_choose_image', 'Choose image')); up.type = 'button';
    up.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files && file.files[0]; file.value = '';
      if (f) ctx.busyPick(up, async () => { bg.src = await uploadTileAsset(f, 1600); change(); });
    });
    const svg = mk('button', 'tile-style-btn', tt('svg_paste', 'Paste SVG')); svg.type = 'button';
    svg.addEventListener('click', async () => { const uri = await openSvgPasteDialog(); if (uri) { bg.src = uri; change(); } });
    const clear = mk('button', 'tile-style-btn', tt('decor_remove', 'Remove')); clear.type = 'button';
    clear.addEventListener('click', () => { bg.src = ''; change(); });
    btns.append(up, svg, clear, file);

    const grad = F().gradientField({ label: tt('decor_gradient', 'Gradient'), obj: bg.grad, seed1: ctx.seedAccent, seed2: '#101216', onChange: change, tt });
    fields.push(
      F().selectField({
        label: tt('decor_fit', 'Fit'),
        options: [['cover', tt('decor_fit_cover', 'Cover')], ['contain', tt('decor_fit_contain', 'Contain')], ['tile', tt('decor_fit_tile', 'Tile')]],
        get: () => bg.fit, set: (v) => { bg.fit = v; }, onChange: commit,
      }),
      F().amountField({ label: tt('decor_opacity', 'Opacity'), min: 0, max: 100, step: 1, get: () => bg.opacity, set: (v) => { bg.opacity = v; }, format: pct, onChange: commit }),
      F().amountField({ label: tt('decor_dim', 'Dim'), min: 0, max: 100, step: 1, get: () => bg.dim, set: (v) => { bg.dim = v; }, format: pct, onChange: commit }),
      F().amountField({ label: tt('decor_blur', 'Blur'), min: 0, max: 20, step: 1, get: () => bg.blur, set: (v) => { bg.blur = v; }, format: (v) => `${v} px`, onChange: commit }),
    );
    fields.forEach((f) => adjust.appendChild(f.row));
    pane.append(prev, btns, grad.row, emptyHint, adjust);
    refresh();
    return pane;
  }

  function backgroundPage(ctx) {
    const { work, tt } = ctx;
    const bg = work.decor.bg;
    return {
      title: tt('tile_style_tab_bg', 'Background'),
      available: () => !ctx.cased || !!(bg.src || bg.grad.c1),
      value: () => {
        if (bg.src) return tt('tile_style_changed', 'Changed');
        return bg.grad.c1 ? [bg.grad.c1, bg.grad.c2] : tt('decor_none', 'None');
      },
      build: () => backgroundPane(ctx),
    };
  }

  const presetName = (list, id, tt) => { const entry = (list || []).find((e) => e.id === id); return entry ? tt(entry.labelKey, entry.label) : ''; };

  // The parts of a decor, each a row that says what it is now and opens on its settings.
  function decorParts({ work, tt, TDP }) {
    const Frame = window.TileStyleDecorFrame, Extras = window.TileStyleDecorExtras;
    const none = tt('decor_none', 'None'), changed = tt('tile_style_changed', 'Changed');
    const d = work.decor;
    return [
      { id: 'frame', title: tt('decor_frame', 'Frame'), fill: Frame.frameSection, value: () => presetName(TDP.TILE_DECOR_FRAMES, d.frame.preset, tt) || (d.frame.src ? changed : none) },
      { id: 'overlays', title: tt('decor_overlays', 'Overlays'), fill: window.TileStyleDecorOverlays.overlaySection, value: () => (d.overlays.length ? String(d.overlays.length) : none) },
      { id: 'pattern', title: tt('decor_pattern', 'Pattern'), fill: Extras.patternSection, value: () => (d.pattern.kind ? tt(`decor_pattern_${d.pattern.kind}`, d.pattern.kind) : none) },
      { id: 'glow', title: tt('decor_glow_tile', 'Glow'), fill: Extras.glowSection, value: () => (d.glow.inner || d.glow.outer ? changed : none) },
      { id: 'bar', title: tt('decor_bar', 'Edge bar'), fill: Extras.barSection, value: () => (d.bar.side ? tt(`decor_side_${d.bar.side}`, d.bar.side) : none) },
    ];
  }

  // A look replaces most of the working copy, so the page fills itself again after one
  // and keeps open what was open.
  function decorPane(ctx) {
    const pane = mk('div', 'tile-style-body');
    let folds = [];
    // What a filling asks to be told after a change goes away with that filling.
    let painters = [];
    const render = () => {
      const open = folds.filter(({ fold }) => fold.open).map(({ id }) => id);
      painters = [];
      const own = Object.assign({}, ctx, { afterPaint: painters });
      pane.replaceChildren();
      window.TileStyleDecorFrame.looksRow(own, pane, render);
      const parts = mk('div', 'tsp-rows');
      folds = decorParts(ctx).map((part) => {
        const field = F().foldField(part);
        part.fill(own, field.body);
        field.fold.open = open.includes(part.id);
        parts.appendChild(field.fold);
        return Object.assign(field, { id: part.id });
      });
      pane.appendChild(parts);
      window.TileStylePages.upgradeSelects(pane);
    };
    render();
    ctx.afterPaint.push(() => { folds.forEach((field) => { field.refresh(); }); painters.forEach((fn) => { fn(); }); });
    return pane;
  }

  function decorPage(ctx) {
    const { work, tt } = ctx;
    const none = tt('decor_none', 'None');
    return {
      title: tt('tile_style_page_decor', 'Frame and decorations'),
      value: () => decorParts(ctx).map((part) => part.value()).find((value) => value !== none && !/^\d+$/.test(value))
        || (work.decor.overlays.length ? tt('decor_overlays', 'Overlays') : none),
      build: () => decorPane(ctx),
    };
  }

  window.TileStyleDecorPanes = { backgroundPage, decorPage };
})();
