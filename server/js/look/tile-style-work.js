// A tile's stored style and the loose working copy the style window (tile-style-editor.js)
// and Bit (tile-dress.js) edit. The round trip is exact: what nobody touched is not stored.
(() => {
  'use strict';

  // Style field → the palette key it overrides and the token the tile paints.
  const COLORS = Object.freeze({
    panel: ['surface', '--surface'], surfaceAlt: ['surfaceAlt', '--surface-alt'],
    controlColor: ['control', '--control-bg'], text: ['text', '--text'],
    mutedText: ['muted', '--muted-text'], accentText: ['onAccent', '--on-accent'],
    accent: ['accent', '--accent'], lineColor: ['line', '--line'],
    successColor: ['success', '--color-success'], warningColor: ['warning', '--color-warn'],
    dangerColor: ['danger', '--color-danger'], infoColor: ['info', '--color-info'],
  });
  const EFFECTS = ['panelAlpha', 'radius', 'glassBlur', 'glassSaturate', 'borderStrength', 'shadowStrength', 'scale'];
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const Model = (typeof window !== 'undefined' && window.TileStyleDecorModel)
    || (typeof require === 'function' ? require('./tile-style-decor-model.js') : null);

  // The stored style → the editor's working copy. Colours saved without
  // mode "custom" were never painted, so they are not shown as the tile's.
  function workingCopy(cur) {
    const custom = cur.mode === 'custom';
    const work = {
      contrastGuard: custom && typeof cur.contrastGuard === 'boolean' ? cur.contrastGuard : null,
      panelGrad: {
        c1: (custom && cur.panelGrad?.c1) || '', c2: (custom && cur.panelGrad?.c2) || '',
        angle: num(cur.panelGrad?.angle, 135),
      },
      font: (custom && cur.font) || 'inherit',
      shape: {
        preset: cur.shape?.preset || '', path: cur.shape?.path || '',
        fit: cur.shape?.fit === 'fit' ? 'fit' : 'stretch',
        inset: (cur.shape && typeof cur.shape.inset === 'number') ? cur.shape.inset : null,
        face: cur.shape?.face === true,
      },
      decor: Model.decorWorkingCopy(cur.decor),
      controls: Model.controlsWorkingCopy(cur.controls),
      tabs: tabsWorkingCopy(cur.tabs),
    };
    Object.keys(COLORS).forEach((k) => { work[k] = (custom && cur[k]) || ''; });
    EFFECTS.forEach((k) => { work[k] = typeof cur[k] === 'number' ? cur[k] : null; });
    return work;
  }

  // A tab group's tab colours: every tab gets an entry as its fields are built.
  function tabsWorkingCopy(t) {
    const items = {};
    const src = t?.items || {};
    Object.keys(src).forEach((mid) => { items[mid] = Object.assign({}, src[mid]); });
    return { barBg: t?.barBg || '', items };
  }

  function buildStyle(work) {
    const raw = {};
    Object.keys(COLORS).forEach((k) => { if (work[k]) raw[k] = work[k]; });
    if (work.panelGrad.c1 && work.panelGrad.c2) raw.panelGrad = work.panelGrad;
    if (work.font && work.font !== 'inherit') raw.font = work.font;
    const custom = Object.keys(raw).length > 0;
    raw.mode = custom ? 'custom' : 'inherit';
    if (custom && typeof work.contrastGuard === 'boolean') raw.contrastGuard = work.contrastGuard;
    EFFECTS.forEach((k) => { if (work[k] != null) raw[k] = work[k]; });
    if (work.shape.preset || work.shape.path) {
      const s = work.shape.preset ? { preset: work.shape.preset } : { path: work.shape.path };
      if (work.shape.fit === 'fit') s.fit = 'fit';
      if (work.shape.inset != null) s.inset = work.shape.inset;
      if (work.shape.face) s.face = true;
      raw.shape = s;
    }
    raw.decor = Model.compactDecor(work.decor);
    raw.controls = work.controls;
    if (work.tabs) raw.tabs = work.tabs;
    const DI = window.DashboardInstances || {};
    return DI.normalizeTileStyle ? DI.normalizeTileStyle(raw) : raw;
  }

  const api = { COLORS, workingCopy, buildStyle };
  if (typeof window !== 'undefined') window.TileStyleWork = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
