// Decor tab, part 1 (tile-style-decor-panes.js composes the tab): the ready-made
// looks and the frame. `ctx` is the editor's: { work, commit, tt, TDP, pal,
// busyPick }; `rerender` rebuilds the whole tab after a look replaced it.
(() => {
  'use strict';

  const mk = (tag, cls, text) => makeEl(tag, cls, text);
  const F = () => window.TileStyleFields;
  const pct = (v) => `${Math.round(v)}%`;
  const px = (v) => `${v} px`;
  const THUMB_FRAME = 7;

  const frameEntry = (TDP, id) => (TDP.TILE_DECOR_FRAMES || []).find((f) => f.id === id) || {};

  // A frame, small: the same drawing the tile gets.
  function frameArt(TDP, frame) {
    const entry = frameEntry(TDP, frame.preset);
    const small = Object.assign({}, frame, { width: THUMB_FRAME, glow: 0 });
    return window.TileDecorLayers.buildFrameLayer(small, TDP.tileFramePresetUrl(frame.preset), cssUrl, entry).node;
  }

  // A look's thumbnail: its light, its first sticker and its frame, the look's name
  // under it.
  function lookThumb(ctx, look) {
    const { TDP, tt } = ctx;
    const b = mk('button', 'decor-look');
    b.type = 'button';
    b.dataset.look = look.id;
    const art = mk('span', 'decor-look-art');
    const d = look.decor || {};
    if (d.glow) {
      const glow = mk('span', 'decor-look-glow');
      glow.style.boxShadow = window.TileDecorLight.innerGlowShadow(THUMB_FRAME, window.TileDecorLayers.decorColorCss(d.glow.color, 'var(--accent)'));
      art.appendChild(glow);
    }
    if (d.overlays && d.overlays[0]) {
      const sticker = mk('img', 'decor-look-sticker');
      sticker.alt = '';
      sticker.src = TDP.tileOverlayPresetUrl(d.overlays[0].preset);
      art.appendChild(sticker);
    }
    if (d.frame) art.appendChild(frameArt(TDP, d.frame));
    if (d.bar) art.appendChild(mk('span', `decor-look-edge is-${d.bar.follow}`));
    b.append(art, mk('span', 'decor-look-name', tt(look.labelKey, look.label)));
    return b;
  }

  function looksRow(ctx, pane, rerender) {
    const { work, commit, tt, TDP } = ctx;
    const Model = window.TileStyleDecorModel;
    const looks = TDP.TILE_DECOR_LOOKS || [];
    if (!looks.length || !Model) return;
    const row = mk('div', 'decor-looks');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', tt('decor_looks', 'Ready-made looks'));
    const none = mk('button', 'decor-look none');
    none.type = 'button';
    none.append(mk('span', 'decor-look-art'), mk('span', 'decor-look-name', tt('decor_none', 'None')));
    const dress = (decor, look) => {
      Model.applyLook(decor, look);
      if (ctx.covered) Model.raise(decor);
      return decor;
    };
    const entries = [{ btn: none, look: null }, ...looks.map((look) => ({ btn: lookThumb(ctx, look), look }))];
    entries.forEach(({ btn, look }) => {
      btn.addEventListener('click', () => { dress(work.decor, look); commit(); rerender(); });
      row.appendChild(btn);
    });
    // The one worn as it is; any change to it makes it the person's own.
    const mark = () => {
      const now = JSON.stringify(work.decor);
      entries.forEach(({ btn, look }) => {
        const on = JSON.stringify(dress(JSON.parse(now), look)) === now;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    };
    mark();
    ctx.afterPaint.push(mark);
    pane.appendChild(row);
  }

  function frameThumbs(ctx, sync) {
    const { work, commit, tt, TDP } = ctx;
    const frame = work.decor.frame;
    const thumbs = mk('div', 'decor-thumbs decor-frames');
    const addThumb = (preset, art, label) => {
      const b = mk('button', 'decor-thumb'); b.type = 'button'; b.dataset.preset = preset; b.title = label || '';
      b.setAttribute('aria-label', label || '');
      if (art) b.appendChild(frameArt(TDP, { preset }));
      else b.classList.add('none');
      b.addEventListener('click', () => { frame.preset = preset === '__none' ? '' : preset; frame.src = ''; sync(); commit(); });
      thumbs.appendChild(b);
    };
    addThumb('__none', null, tt('decor_none', 'None'));
    (TDP.TILE_DECOR_FRAMES || []).forEach((f) => addThumb(f.id, f, tt(f.labelKey, f.label)));
    const file = mk('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    const useCustom = (u) => { frame.src = u; frame.preset = ''; mine.style.backgroundImage = cssUrl(u); sync(); commit(); };
    // The person's own picture sits among the others once there is one.
    const mine = mk('span', 'decor-thumb upload');
    mine.dataset.preset = '__upload';
    if (frame.src) mine.style.backgroundImage = cssUrl(frame.src);
    file.addEventListener('change', () => {
      const f = file.files && file.files[0]; file.value = '';
      if (f) ctx.busyPick(up, async () => useCustom(await uploadTileAsset(f, 512)));
    });
    const up = mk('button', 'tile-style-btn', tt('decor_upload', 'Upload')); up.type = 'button';
    up.addEventListener('click', () => file.click());
    const svg = mk('button', 'tile-style-btn', tt('svg_paste', 'Paste SVG')); svg.type = 'button';
    svg.addEventListener('click', async () => { const uri = await openSvgPasteDialog(); if (uri) useCustom(uri); });
    const own = mk('div', 'decor-btnrow');
    own.append(up, svg, file);
    thumbs.appendChild(mine);
    return { thumbs, own, mine };
  }

  // A frame is a rectangle, so a shaped tile shows none: said here, with the way out,
  // instead of sixteen buttons that do nothing.
  function shapedHint(ctx) {
    const { work, commit, tt } = ctx;
    const hint = mk('div', 'tile-style-hint');
    const fix = mk('button', 'tsf-link', tt('tile_style_frame_shaped_go', 'Use the rectangle'));
    fix.type = 'button';
    fix.addEventListener('click', () => { work.shape.preset = ''; work.shape.path = ''; commit(); });
    hint.append(mk('span', '', tt('tile_style_frame_shaped', 'A picture of yours only frames a rectangular widget.')), fix);
    const sync = () => { hint.hidden = !work.decor.frame.src || !(work.shape.preset || work.shape.path); };
    sync();
    ctx.afterPaint.push(sync);
    return hint;
  }

  function frameSection(ctx, pane) {
    const { work, commit, tt } = ctx;
    const frame = work.decor.frame;
    const adjust = mk('div', 'tsf-section');
    let thumbs = null;
    const second = F().decorColorField({
      label: tt('decor_tint2', 'Second colour'), get: () => frame.tint2, set: (v) => { frame.tint2 = v === 'accent' ? '' : v; },
      onChange: commit, tt, accentHex: ctx.pal.accent, emptyText: tt('decor_none', 'None'),
    });
    // A gradient needs a first colour, and 'accent' is not a hex the second can take.
    second.row.querySelector('.tsf-chip').hidden = true;
    const sync = () => {
      thumbs.querySelectorAll('.decor-thumb').forEach((el) => {
        el.classList.toggle('active', el.dataset.preset === (frame.preset || (frame.src ? '__upload' : '__none')));
      });
      picker.mine.hidden = !frame.src;
      adjust.hidden = !(frame.preset || frame.src);
      second.row.hidden = !frame.tint;
    };
    const picker = frameThumbs(ctx, sync);
    ({ thumbs } = picker);
    [
      F().decorColorField({
        label: tt('decor_tint', 'Colour'), get: () => frame.tint, set: (v) => { frame.tint = v; },
        onChange: () => { sync(); commit(); }, tt, accentHex: ctx.pal.accent, emptyText: tt('decor_tint_own', 'Its own'),
        ownHex: () => { const { ink } = frameEntry(ctx.TDP, frame.preset); return ink === 'text' ? ctx.pal.text : ink; },
      }),
      second,
      F().amountField({ label: tt('decor_frame_width', 'Frame width'), min: 2, max: 40, step: 1, get: () => frame.width, set: (v) => { frame.width = v; }, format: px, onChange: commit }),
      F().amountField({ label: tt('decor_opacity', 'Opacity'), min: 10, max: 100, step: 1, get: () => frame.opacity, set: (v) => { frame.opacity = v; }, format: pct, onChange: commit }),
      F().amountField({ label: tt('decor_glow', 'Glow'), min: 0, max: 24, step: 1, get: () => frame.glow, set: (v) => { frame.glow = v; }, format: px, onChange: commit }),
      F().amountField({ label: tt('decor_inset', 'Inset'), min: 0, max: 24, step: 1, get: () => frame.inset, set: (v) => { frame.inset = v; }, format: px, onChange: commit }),
      F().toggleField({ label: tt('decor_anim_pulse', 'Pulse slowly'), get: () => frame.anim === 'pulse', set: (v) => { frame.anim = v ? 'pulse' : ''; }, onChange: commit }),
      F().whenField({ part: frame, onChange: commit, tt }),
    ].forEach((f) => adjust.appendChild(f.row));
    pane.append(shapedHint(ctx), thumbs, picker.own, adjust);
    sync();
  }

  window.TileStyleDecorFrame = { looksRow, frameSection };
})();
