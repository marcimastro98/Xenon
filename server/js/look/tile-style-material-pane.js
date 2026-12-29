// The home of the style window: what the tile is made of. Six named materials in one
// tap, how solid the panel is and the colour of the glass (tile-material.js holds the
// lists); the numbers behind them wait in a fold for whoever wants them. Every card is a real
// sample of glass over a picture, so nobody has to guess what a value will do.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const M = () => window.TileMaterial;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  // A card is about a fifth of a tile: the tile's own blur would wipe the picture out.
  const SAMPLE_BLUR = 0.4;

  // What a tile takes when it sets nothing of its own. Blur belongs to Liquid Glass:
  // the other looks paint their tiles without it.
  function themeValues(hs) {
    const liquid = document.documentElement.dataset.style === 'liquid';
    return {
      panelAlpha: num(hs.panelAlpha, 0.94),
      glassBlur: liquid ? num(hs.glassBlur, 22) : 0,
      glassSaturate: num(hs.glassSaturate, 160),
    };
  }

  function sampleArt(look) {
    const art = mk('span', 'tsm-art');
    const sheet = mk('span', 'tsm-sheet');
    sheet.classList.toggle('is-glass', look.glassBlur > 0 && look.panelAlpha > 0.02);
    sheet.style.setProperty('--tsm-alpha', String(look.panelAlpha));
    sheet.style.setProperty('--tsm-blur', `${look.glassBlur * SAMPLE_BLUR}px`);
    sheet.style.setProperty('--tsm-sat', `${look.glassSaturate == null ? 100 : look.glassSaturate}%`);
    sheet.append(mk('i'), mk('i'));
    art.appendChild(sheet);
    return art;
  }

  function materialCards(ctx) {
    const { work, commit, tt, hs, pal } = ctx;
    const grid = mk('div', 'tsm-cards');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', tt('tile_style_group_material', 'Material'));
    const theme = themeValues(hs);
    const cards = M().MATERIALS.map((material) => {
      const btn = mk('button', 'tsm-card');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.append(sampleArt(material.id === 'theme' ? theme : material), mk('span', 'tsm-name', tt(material.labelKey, material.label)));
      btn.addEventListener('click', () => { M().applyMaterial(work, material.id); commit(); });
      grid.appendChild(btn);
      return { btn, id: material.id };
    });
    ctx.afterPaint.push(() => {
      const on = M().materialOf(work);
      cards.forEach(({ btn, id }) => {
        btn.classList.toggle('active', id === on);
        btn.setAttribute('aria-checked', String(id === on));
      });
      grid.style.setProperty('--tsm-panel', work.panel || pal.surface || '');
    });
    return grid;
  }

  function tintRow(ctx) {
    const { work, commit, tt, pal } = ctx;
    const sec = F().section(tt('tile_style_tint', 'Colour of the glass'));
    const row = mk('div', 'tsm-tints');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', tt('tile_style_tint', 'Colour of the glass'));
    const chip = (value, title, paint) => {
      const btn = mk('button', 'tsm-tint');
      btn.type = 'button';
      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.style.setProperty('--tsm-tint', paint);
      btn.addEventListener('click', () => { work.panel = value; commit(); });
      row.appendChild(btn);
      return { btn, value };
    };
    const chips = [chip('', tt('tile_style_from_theme', 'Theme'), pal.surface || 'transparent')];
    M().tintsFor(pal.tone).forEach((hex) => chips.push(chip(hex, hex, hex)));
    const custom = mk('input', 'tsf-swatch tsm-any');
    custom.type = 'color';
    custom.setAttribute('aria-label', tt('tile_style_panel', 'Panel background'));
    if (window.ColorPicker) window.ColorPicker.bind(custom);
    custom.addEventListener('input', () => { work.panel = custom.value; commit(); });
    row.appendChild(custom);
    sec.appendChild(row);
    ctx.afterPaint.push(() => {
      chips.forEach(({ btn, value }) => {
        btn.classList.toggle('active', value === work.panel);
        btn.setAttribute('aria-pressed', String(value === work.panel));
      });
      custom.value = work.panel || pal.surface || '#000000';
      custom.classList.toggle('active', !!work.panel && !chips.some(({ value }) => value === work.panel));
    });
    return sec;
  }

  // Two things that can make a card look like it did nothing, said only where true.
  function truthHints(ctx) {
    const { tt, leaveFor } = ctx;
    const wrap = mk('div', 'tsm-hints');
    const hint = (text, link, category) => {
      const row = mk('div', 'tile-style-hint');
      row.appendChild(mk('span', '', text));
      const go = mk('button', 'tsf-link', link);
      go.type = 'button';
      go.addEventListener('click', () => leaveFor(category));
      row.appendChild(go);
      wrap.appendChild(row);
    };
    if (document.body.classList.contains('low-power-gpu')) {
      hint(tt('tile_style_hint_low_power', 'Blur is off on this screen, to keep the graphics card free.'), tt('tile_style_hint_low_power_go', 'Change'), 'appearance');
    } else if (typeof window.backdropIsPlain === 'function' && window.backdropIsPlain()) {
      hint(tt('tile_style_hint_plain', 'Glass shows what is behind it, and here that is a plain colour.'), tt('tile_style_hint_plain_go', 'Choose a background'), 'background');
    }
    return wrap;
  }

  const pct = (v) => `${Math.round(v * 100)}%`;
  const TRANSLUCENT = 0.55;

  function opacityRow({ work, commit, hs, tt, afterPaint }) {
    const field = F().rangeField({
      label: tt('tile_style_opacity', 'Panel opacity'), tt, min: 0, max: 1, step: 0.01, theme: themeValues(hs).panelAlpha, format: pct,
      get: () => work.panelAlpha, set: (v) => { work.panelAlpha = v; }, onChange: commit,
    });
    afterPaint.push(field.refresh);
    return field.row;
  }

  // Blur and saturation act on what shows THROUGH the panel: on a solid one, or where the
  // blur is off, they are two sliders that do nothing, so they wait for glass.
  function fineTune(ctx) {
    const { work, commit, hs, tt } = ctx;
    const theme = themeValues(hs);
    const { fold, body } = F().foldField({ title: tt('tile_style_fine_tune', 'Fine tune') });
    const fields = [
      ['glassBlur', tt('tile_style_glass_blur', 'Blur'), 0, 40, 1, theme.glassBlur, (v) => `${Math.round(v)} px`],
      ['glassSaturate', tt('tile_style_glass_saturate', 'Saturation'), 100, 220, 5, theme.glassSaturate, (v) => `${Math.round(v)}%`],
    ].map(([key, label, min, max, step, value, format]) => F().rangeField({
      label, tt, min, max, step, theme: value, format, get: () => work[key], set: (v) => { work[key] = v; }, onChange: commit,
    }));
    fields.forEach((f) => { body.appendChild(f.row); });
    // Blur shows only THROUGH the panel. Rather than lowering the opacity behind the
    // user's back, the hint offers to do it.
    const hint = mk('div', 'tile-style-hint');
    hint.appendChild(mk('span', '', tt('tile_style_glass_hint', 'Blur only shows through a translucent panel.')));
    const fix = mk('button', 'tsf-link', tt('tile_style_glass_fix', 'Make the panel translucent'));
    fix.type = 'button';
    fix.addEventListener('click', () => { work.panelAlpha = TRANSLUCENT; commit(); });
    hint.appendChild(fix);
    body.appendChild(hint);
    ctx.afterPaint.push(() => {
      fields.forEach((f) => { f.refresh(); });
      const alpha = work.panelAlpha != null ? work.panelAlpha : theme.panelAlpha;
      const solid = alpha >= 0.95;
      hint.hidden = !(work.glassBlur > 0 && solid);
      fields[1].row.hidden = !(work.glassBlur != null ? work.glassBlur : theme.glassBlur);
      fold.hidden = document.body.classList.contains('low-power-gpu') || (solid && !(work.glassBlur > 0));
    });
    // Numbers no card makes stay in sight: nothing the user set may look lost.
    fold.open = M().materialOf(work) === '';
    return fold;
  }

  // A widget that paints its own case (the Deck) has no panel to change here.
  function materialPane(ctx) {
    const pane = mk('div', 'tile-style-body tsm-home');
    const alpha = num(ctx.work.panelAlpha, themeValues(ctx.hs).panelAlpha);
    if (ctx.probe.acts({ panelAlpha: alpha > 0.5 ? 0.2 : 1 })) pane.append(materialCards(ctx), truthHints(ctx), opacityRow(ctx), fineTune(ctx), tintRow(ctx));
    else pane.appendChild(mk('div', 'tile-style-hint', ctx.tt('tile_style_own_panel', 'This widget draws its own background: change it from the widget itself. The rest is here.')));
    return pane;
  }

  window.TileStyleMaterialPane = { materialPane };
})();
