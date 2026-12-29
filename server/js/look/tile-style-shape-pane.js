// The shape page of the style window: the tile's silhouette, its corners, its border and
// its shadow. A slider this tile would not follow is left out.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const pct = (v) => `${Math.round(v * 100)}%`;
  const RADIUS_PX = 16;
  const TRIANGLES = 'M 0 0.22 L 0.64 0.22 L 0.32 0.77 Z M 0.36 0.78 L 0.68 0.23 L 1 0.78 Z';
  // What a shape makes of this widget, said under it (js/comb/tile-dial.js).
  const DIAL_NOTES = {
    knob: (tt) => tt('tile_shape_face_note', 'Turn it from the edge, like a knob. Tap the middle to open the widget.'),
    keys: (tt) => tt('tile_shape_face_keys', 'A key in each point: previous, next, volume up and down. Tap the middle to open the widget.'),
    dial: (tt) => tt('tile_shape_face_tap', 'Tap it to open the whole widget.'),
  };

  function shapeThumb(d) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1 1');
    // Keep the shape's own proportions in the chip: squashed flat, a circle, a
    // blob and an arch all read as the same ellipse.
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d || 'M 0 0 L 1 0 L 1 1 L 0 1 Z');
    p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
    return svg;
  }

  // The code door: any closed SVG path in a 0..1 square. A rejected path is named,
  // never swallowed: an ignored path looks like a shape that broke.
  function pathFold(ctx, sync) {
    const { work, commit, tt } = ctx;
    const shape = work.shape;
    const DI = window.DashboardInstances || {};
    const label = tt('tile_shape_path', 'Draw your own (SVG path)');
    const { fold, body } = F().foldField({ title: label });
    const input = mk('input', 'tile-shape-path');
    input.type = 'text';
    input.placeholder = 'M 0.5 0 L 1 0.5 L 0.5 1 L 0 0.5 Z';
    input.value = shape.path || '';
    input.setAttribute('aria-label', label);
    const err = mk('div', 'tile-style-hint tile-style-hint-err', tt('tile_shape_path_bad', 'That is not a usable path: it must start with M, end closed with Z, and contain only path commands and numbers.'));
    err.hidden = true;
    input.addEventListener('input', () => {
      const v = input.value.trim();
      shape.path = v;
      if (v) shape.preset = '';
      const ok = !v || !!(DI.normalizeTileShape?.({ path: v }));
      err.hidden = ok;
      if (ok) { sync(); commit(); }
    });
    body.append(input, err);
    fold.open = !!shape.path;
    return { fold, input };
  }

  function shapeSection(ctx) {
    const { work, commit, tt } = ctx;
    const shape = work.shape;
    const sec = mk('div', 'tsf-section');
    const grid = mk('div', 'tile-shape-grid');
    const chips = [];
    const extra = mk('div', 'tsf-section');
    const kindOf = (id) => window.TileDial?.kindOf(ctx.tile(), id) || '';
    const dial = mk('div', 'tsf-section');
    const note = mk('p', 'tile-style-hint');
    const only = F().toggleField({ label: tt('tile_shape_face', 'One thing only, large'), get: () => shape.face, set: (v) => { shape.face = v; sync(); }, onChange: commit });
    dial.append(only.row, note);
    const sync = () => {
      chips.forEach(({ btn, id }) => {
        const on = shape.preset === id && (!!id || !shape.path);
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      const kind = kindOf(shape.preset);
      dial.hidden = !kind;
      only.row.hidden = shape.preset === 'triangles';   // drawn, never a cut: nothing to give back inside it
      only.refresh();
      note.textContent = DIAL_NOTES[kind]?.(tt) || '';
      extra.hidden = !(shape.preset || shape.path) || (!!kind && shape.face);
    };
    const { fold, input } = pathFold(ctx, sync);
    const chip = (id, label, d) => {
      const btn = mk('button', 'tile-shape-chip');
      btn.type = 'button';
      btn.title = label;
      btn.append(shapeThumb(d), mk('span', '', label));
      btn.addEventListener('click', () => { shape.preset = id; shape.face = !!kindOf(id); if (id) shape.path = ''; input.value = shape.path; sync(); commit(); });
      grid.appendChild(btn);
      chips.push({ btn, id });
    };
    chip('', tt('tile_shape_none', 'Rectangle'), '');
    (window.TileShapePresets?.TILE_SHAPES || []).forEach((s) => { chip(s.id, tt(s.labelKey, s.label), s.d); });
    if (kindOf('triangles')) chip('triangles', tt('shape_triangles', 'Triangles'), TRIANGLES);
    // The Deck fills its tile to the edge: a margin has nothing to move.
    if (!ctx.tile()?.querySelector('.deck-root')) extra.append(
      F().rangeField({ label: tt('tile_shape_inset', 'Safe margin'), tt, min: 0, max: 25, step: 1, theme: 6, format: (v) => `${v}%`, get: () => shape.inset, set: (v) => { shape.inset = v; }, onChange: commit }).row,
    );
    extra.append(
      F().toggleField({ label: tt('tile_shape_fit', 'Keep proportions'), get: () => shape.fit === 'fit', set: (v) => { shape.fit = v ? 'fit' : 'stretch'; }, onChange: commit }).row,
    );
    sec.append(grid, dial, extra, fold);
    // The frame's page can put the rectangle back.
    ctx.afterPaint.push(sync);
    return sec;
  }

  // A shape cuts its own corners and casts no shadow: those two wait for the rectangle.
  function edgeSection(ctx) {
    const { work, commit, hs, tt, probe } = ctx;
    const sec = mk('div', 'tsf-section');
    const fields = [];
    const fx = (key, label, min, max, step, value, format, rectangleOnly) => {
      const now = work[key] != null ? work[key] : value;
      if (work[key] == null && !probe.acts({ [key]: now > 1 ? min : max })) return;
      const field = F().rangeField({ label, tt, min, max, step, theme: value, format, get: () => work[key], set: (v) => { work[key] = v; }, onChange: commit });
      fields.push({ field, rectangleOnly, key });
      sec.appendChild(field.row);
    };
    // What the theme really draws: some looks have corners of their own.
    const rootRadius = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--radius-tile'));
    const themeRadius = Number.isFinite(rootRadius) ? rootRadius / RADIUS_PX : num(hs.uiRoundness, 1);
    // The Deck's case has corners of its own.
    if (!ctx.cased) fx('radius', tt('tile_style_radius', 'Corner radius'), 0, 2, 0.05, themeRadius, (v) => `${Math.round(RADIUS_PX * v)} px`, true);
    fx('borderStrength', tt('tile_style_border', 'Panel border'), 0, 2, 0.05, num(hs.panelBorderStrength, 1), pct);
    fx('shadowStrength', tt('tile_style_shadow', 'Panel shadow'), 0, 2, 0.05, num(hs.tileShadowStrength, 0), pct, true);
    ctx.afterPaint.push(() => {
      const shaped = !!(work.shape.preset || work.shape.path);
      const framed = !shaped && !!work.decor.frame.preset; // it brings its own corners
      fields.forEach(({ field, rectangleOnly, key }) => { field.refresh(); field.row.hidden = (!!rectangleOnly && shaped) || (framed && key === 'radius'); });
    });
    return sec;
  }

  function shapeName({ shape }, tt) {
    if (shape.path) return tt('tile_style_changed', 'Changed');
    if (shape.preset === 'triangles') return tt('shape_triangles', 'Triangles');
    const entry = (window.TileShapePresets?.TILE_SHAPES || []).find((s) => s.id === shape.preset);
    return entry ? tt(entry.labelKey, entry.label) : '';
  }

  function shapePage(ctx) {
    const { work, tt } = ctx;
    return {
      title: tt('tile_style_page_shape', 'Shape and edges'),
      value: () => shapeName(work, tt)
        || (['radius', 'borderStrength', 'shadowStrength'].some((key) => work[key] != null) ? tt('tile_style_changed', 'Changed') : tt('tile_style_from_theme', 'Theme')),
      build: () => {
        const pane = mk('div', 'tile-style-body');
        pane.append(edgeSection(ctx), shapeSection(ctx));
        return pane;
      },
    };
  }

  window.TileStyleShapePane = { shapePage };
})();
