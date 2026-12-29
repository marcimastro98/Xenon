'use strict';

// What a widget on the screen can wear: the ready looks of the dashboard that follow the PC (the timer
// on the edge, the heat, the rain; WEARS in layer-tiles.js), drawn over it by the same code.
(() => {
  const { buildGlowLayer, buildBarLayer, buildOverlayNode } = window.TileDecorLayers;
  const { TILE_DECOR_LOOKS, tileOverlayPresetUrl } = window.TileDecorPresets;

  const layerOf = (slot) => slot.querySelector(':scope > .layer-decor');
  // While its screen in the menu is open the widget is in sight (data-peek), and so is what it wears.
  const peeks = new MutationObserver(() => window.DecorLive.repaint());

  function build(look) {
    const layer = document.createElement('div');
    layer.className = 'layer-decor tile-decor-above';
    layer.setAttribute('aria-hidden', 'true');
    // These stickers have a place and colours of their own, so nothing else is asked for.
    const stickers = (look.overlays || []).map((ov) => buildOverlayNode(ov, tileOverlayPresetUrl(ov.preset), null, null));
    layer.append(...[buildGlowLayer(look.glow), buildBarLayer(look.bar), ...stickers].filter(Boolean));
    return layer;
  }

  /** Dress the slot of the layer widget `w`, or undress it. Called whenever the page places its widgets. */
  function put(slot, w) {
    const wear = w.wear || '';
    const had = layerOf(slot);
    if ((had?.dataset.wear || '') === wear) return;
    had?.remove();
    if (!wear) { window.DecorLive.repaint(); return; }
    const { decor } = TILE_DECOR_LOOKS.find((look) => look.id === window.LayerTiles.WEARS[wear]);
    const layer = build(decor);
    layer.dataset.wear = wear;
    slot.append(layer);
    window.DecorLive.dress(layer, { glow: { ...decor.glow, outer: 0 } });   // the window is cut at the widget: no room around it
    peeks.observe(slot, { attributes: true, attributeFilter: ['data-peek'] });
  }

  window.LayerWear = { put };
})();
