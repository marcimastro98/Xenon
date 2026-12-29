// The buttons and fields page of the per-tile style editor: the widget's own buttons,
// tabs and chips, their selected state, and its text fields. The preview at the
// top is painted from the same mapping the tile uses (tile-controls.js), and
// the tile itself repaints on every change. `ctx` is the editor's.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const px = (v) => `${v} px`;
  // The sample is a piece of this tile: its colours, not the window's.
  const WORN = ['--accent', '--accent-ink', '--accent-rgb', '--on-accent', '--text', '--line', '--control-bg', '--input-bg', '--hover-bg'];

  function preview(ctx) {
    const { tt } = ctx;
    const box = mk('div', 'tsc-preview');
    const btn = mk('span', 'tsc-btn', tt('tile_style_ctrl_sample_btn', 'Button'));
    const on = mk('span', 'tsc-btn is-on', tt('tile_style_ctrl_sample_on', 'Selected'));
    const hover = mk('span', 'tsc-btn is-hover', tt('tile_style_ctrl_sample_hover', 'Hover'));
    const field = mk('span', 'tsc-field', tt('tile_style_ctrl_sample_field', 'Text field'));
    const row = mk('div', 'tsc-preview-row');
    row.append(btn, hover, on);
    box.append(row, field);
    const TC = window.TileControls;
    const paint = () => {
      if (!TC) return;
      const tile = ctx.tile();
      if (tile) {
        const worn = getComputedStyle(tile);
        WORN.forEach((p) => { box.style.setProperty(p, worn.getPropertyValue(p)); });
      }
      TC.TILE_CONTROL_VARS.forEach((p) => { box.style.removeProperty(p); });
      const { vars } = TC.resolveTileControls(ctx.work.controls);
      Object.keys(vars).forEach((k) => { box.style.setProperty(k, vars[k]); });
    };
    paint();
    return { box, paint };
  }

  // One part of the controls: its keys in the working copy, and a value to try on the
  // tile, so a widget with no text field says so on the row instead of taking colours
  // for nothing.
  const TRIAL = '#ff00aa';
  const PARTS = [
    { id: 'buttons', titleKey: 'tile_style_ctrl_buttons', title: 'Buttons, tabs and chips', keys: ['bg', 'text', 'border', 'hover', 'borderWidth'], trial: { bg: TRIAL } },
    { id: 'active', titleKey: 'tile_style_ctrl_active', title: 'Selected button', keys: ['activeBg', 'activeText'], trial: { activeBg: TRIAL } },
    { id: 'fields', titleKey: 'tile_style_ctrl_fields', title: 'Text fields and menus', keys: ['fieldBg', 'fieldText', 'fieldBorder'], trial: { fieldBg: TRIAL } },
  ];
  const isSet = (c, key) => c[key] != null && c[key] !== '';
  const touched = (c, part) => part.keys.some((key) => isSet(c, key));

  function partFields(ctx, commit) {
    const { work, tt, pal } = ctx;
    const c = work.controls;
    const color = (key, label, theme) => F().colorField({ label, get: () => c[key], set: (v) => { c[key] = v; }, theme, onChange: commit, tt });
    const bg = tt('tile_style_ctrl_bg', 'Background'), text = tt('tile_style_ctrl_text', 'Text and icons'), border = tt('tile_style_ctrl_border', 'Border');
    // A button with no border would take a colour and show nothing: it gets a thin one.
    const edge = F().colorField({
      label: border, get: () => c.border, theme: pal.line, onChange: commit, tt,
      set: (v) => { c.border = v; if (v && c.borderWidth == null) { c.borderWidth = 1; width.refresh(); } },
    });
    const width = F().rangeField({ label: tt('tile_style_ctrl_bw', 'Border width'), min: 0, max: 4, step: 1, theme: 1, themeUnknown: true, get: () => c.borderWidth, set: (v) => { c.borderWidth = v; }, format: px, onChange: commit, tt });
    return {
      buttons: () => [
        color('bg', bg, pal.control), color('text', text, pal.text), edge,
        color('hover', tt('tile_style_ctrl_hover', 'Under the finger or pointer'), pal.control),
        width,
      ],
      active: () => [color('activeBg', bg, pal.accent), color('activeText', text, pal.onAccent)],
      fields: () => [color('fieldBg', bg, pal.control), color('fieldText', text, pal.text), color('fieldBorder', border, pal.line)],
    };
  }

  function controlsPane(ctx) {
    const { work, tt, probe } = ctx;
    const c = work.controls;
    const pane = mk('div', 'tile-style-body');
    const pv = preview(ctx);
    const commit = () => { pv.paint(); ctx.commit(); };
    const look = mk('div', 'tsf-section');
    [
      F().choiceField({
        label: tt('tile_style_ctrl_variant', 'Style'),
        options: [
          ['', tt('tile_style_from_theme', 'Theme')], ['filled', tt('tile_style_ctrl_filled', 'Filled')],
          ['soft', tt('tile_style_ctrl_soft', 'Soft')], ['outline', tt('tile_style_ctrl_outline', 'Outline')],
          ['ghost', tt('tile_style_ctrl_ghost', 'Plain')],
        ],
        get: () => c.variant, set: (v) => { c.variant = v; }, onChange: commit,
      }),
      F().rangeField({ label: tt('tile_style_ctrl_radius', 'Corners'), min: 0, max: 40, step: 1, theme: 8, themeUnknown: true, get: () => c.radius, set: (v) => { c.radius = v; }, format: px, onChange: commit, tt }),
    ].forEach((f) => { look.appendChild(f.row); });

    const parts = mk('div', 'tsp-rows');
    const builders = partFields(ctx, commit);
    PARTS.forEach((part) => {
      const seen = probe.acts({ controls: part.trial });
      const field = F().foldField({
        title: tt(part.titleKey, part.title),
        value: () => {
          if (touched(c, part)) return tt('tile_style_changed', 'Changed');
          return seen ? tt('tile_style_from_theme', 'Theme') : tt('tile_style_unseen_part', 'Not in this widget now');
        },
      });
      builders[part.id]().forEach((f) => { field.body.appendChild(f.row); });
      ctx.afterPaint.push(field.refresh);
      parts.appendChild(field.fold);
    });
    pane.append(pv.box, look, parts);
    return pane;
  }

  function controlsPage(ctx) {
    const { work, tt, probe } = ctx;
    const c = work.controls;
    const variants = { filled: ['tile_style_ctrl_filled', 'Filled'], soft: ['tile_style_ctrl_soft', 'Soft'], outline: ['tile_style_ctrl_outline', 'Outline'], ghost: ['tile_style_ctrl_ghost', 'Plain'] };
    return {
      title: tt('tile_style_page_controls', 'Buttons and fields'),
      // A clock has none: the row would open on a page that does nothing.
      available: () => Object.keys(c).some((key) => isSet(c, key)) || PARTS.some((part) => probe.acts({ controls: part.trial })),
      value: () => {
        if (variants[c.variant]) return tt(...variants[c.variant]);
        return Object.keys(c).some((key) => isSet(c, key)) ? tt('tile_style_changed', 'Changed') : tt('tile_style_from_theme', 'Theme');
      },
      build: () => controlsPane(ctx),
    };
  }

  window.TileStyleControlsPane = { controlsPage };
})();
