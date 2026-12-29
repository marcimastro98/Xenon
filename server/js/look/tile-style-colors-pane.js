// The colours page of the style window: one swatch per colour the widget really uses, and
// the ones it does not use now in a fold that says so. The panel's own colour is on the
// home page.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const TRIAL = '#ff00aa';
  const FONTS = [['inter', 'Inter'], ['pressstart', 'Press Start 2P'], ['vt323', 'VT323']];
  // [style key, text key, English]
  const ROWS = [
    ['text', 'tile_style_text', 'Text'], ['mutedText', 'tile_style_muted', 'Muted text'],
    ['accent', 'tile_style_accent', 'Accent'], ['accentText', 'tile_style_accent_text', 'Text on accent'],
    ['surfaceAlt', 'tile_style_surface_alt', 'Secondary surface'], ['controlColor', 'tile_style_control', 'Fields & controls'],
    ['lineColor', 'tile_style_line', 'Lines & borders'],
    ['successColor', 'tile_style_success', 'Success'], ['warningColor', 'tile_style_warning', 'Warning'],
    ['dangerColor', 'tile_style_danger', 'Danger'], ['infoColor', 'tile_style_info', 'Information'],
  ];

  const used = (ctx, key) => !!ctx.work[key] || ctx.probe.acts({ mode: 'custom', [key]: TRIAL, contrastGuard: false });

  function colorRow(ctx, [key, labelKey, label]) {
    const { work, commit, pal, tt, tile } = ctx;
    const [paletteKey, token] = window.TileStyleWork.COLORS[key];
    const field = F().colorField({ label: tt(labelKey, label), tt, theme: pal[paletteKey], get: () => work[key], set: (v) => { work[key] = v; }, onChange: commit });
    // What the tile really shows, so a colour the contrast guard moved says so instead
    // of looking like the pick did not take.
    ctx.afterPaint.push(() => { const el = tile(); field.refresh(el ? getComputedStyle(el).getPropertyValue(token).trim() : ''); });
    return field.row;
  }

  function fontRow({ work, commit, tt }) {
    return F().selectField({
      label: tt('tile_style_font', 'Font'), options: [['inherit', tt('tile_font_inherit', 'Default (global)')], ...FONTS],
      get: () => work.font, set: (v) => { work.font = v; }, onChange: commit,
    }).row;
  }

  // The guard only moves colours of the user's own: with none it is a switch that does nothing.
  function guardRow(ctx) {
    const { work, commit, pal, tt } = ctx;
    const { row } = F().toggleField({
      label: tt('tile_style_contrast', 'Keep text readable'),
      get: () => (typeof work.contrastGuard === 'boolean' ? work.contrastGuard : !!pal.guard),
      set: (v) => { work.contrastGuard = v; }, onChange: commit,
    });
    ctx.afterPaint.push(() => { row.hidden = !Object.keys(window.TileStyleWork.COLORS).some((key) => work[key]); });
    return row;
  }

  function colorsPane(ctx) {
    const { work, commit, pal, tt } = ctx;
    const pane = mk('div', 'tile-style-body');
    // A mounted SDK widget paints its own look edge to edge: it receives these colours as
    // its theme and uses them only if its author made it do so.
    if (ctx.tile()?.querySelector('.cw-wrap.cw-mounted')) {
      pane.appendChild(mk('div', 'tile-style-hint', tt('tile_style_sdk_hint', 'This widget draws its own colours. It receives the ones chosen here and uses them if it supports them.')));
    }
    const here = mk('div', 'tsf-section');
    const rest = [];
    ROWS.forEach((row) => { if (used(ctx, row[0])) here.appendChild(colorRow(ctx, row)); else rest.push(row); });
    here.append(fontRow(ctx), guardRow(ctx));
    // The background page has the one gradient offered today; an older style may carry this.
    if (work.panelGrad.c1) here.appendChild(F().gradientField({ label: tt('decor_gradient', 'Gradient'), obj: work.panelGrad, seed1: pal.accent, seed2: pal.surface, onChange: commit, tt }).row);
    pane.appendChild(here);
    if (rest.length) {
      const { fold, body } = F().foldField({ title: tt('tile_style_unseen', 'Not visible on this widget now') });
      rest.forEach((row) => { body.appendChild(colorRow(ctx, row)); });
      pane.appendChild(fold);
    }
    return pane;
  }

  function colorsPage(ctx) {
    const { work, tt } = ctx;
    return {
      title: tt('tile_style_page_colors', 'Colours and text'),
      value: () => {
        const own = ROWS.map(([key]) => work[key]).filter(Boolean);
        if (own.length) return own;
        return work.font !== 'inherit' ? tt('tile_style_changed', 'Changed') : tt('tile_style_from_theme', 'Theme');
      },
      build: () => colorsPane(ctx),
    };
  }

  window.TileStyleColorsPane = { colorsPage };
})();
