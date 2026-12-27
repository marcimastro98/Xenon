// How many keys fit a Deck's well at the chosen key size, whether two configs have the same grid,
// and where the profile menu opens so it stays on the screen.
'use strict';

(() => {
  const FLOW_GAIN = 1.08;   // another shape only for keys clearly bigger, so a near tie never flips it
  function keyMinFor(cfg) {
    const sizes = (window.DeckModel && window.DeckModel.KEY_SIZES) || { sm: 56, md: 76, lg: 104 };
    return sizes[cfg.keySize] || sizes.md || 76;
  }

  // True while the dashboard Layout editor is open. The deck must NOT auto-fit its
  // key grid then: the tile is mid-resize (GridStack hasn't applied its final cell
  // height yet, and the user is actively dragging the corner), so measuring it now
  // would compact the deck to a sliver and re-rendering mid-drag fights GridStack's
  // resize. We let it settle once editing ends (the ResizeObserver re-fits then).
  // Not while its text size is being chosen (tile-arrange/text-size.js): nothing moves then, and
  // the keys must follow each tap.
  function isLayoutEditing() {
    return typeof document !== 'undefined' && document.body && document.body.classList.contains('layout-editing') && !document.body.classList.contains('sizing-text');
  }

  const keySide = (w, h, gap, c, r) => Math.min((w - (c - 1) * gap) / c, (h - (r - 1) * gap) / r);

  // More keys than fit at the chosen size: the grid that keeps them biggest in this tile. Growing by
  // rows alone turned ten keys in a wide, short tile into 3 columns of 18px keys, where 5x2 gives
  // them more than twice that (Discord, 26 Dec 2026). The fewest slots among equals. Pure.
  function growForTile(w, h, gap) {
    const max = window.DeckModel?.DECK_MAX || 8;
    return (cols, rows, need) => {
      if (cols * rows >= need) return { cols, rows };
      let best = { cols: max, rows: max };
      for (let c = 1; c <= max; c += 1) {
        const r = Math.ceil(need / c);
        if (r > max) continue;
        const gain = keySide(w, h, gap, c, r) - keySide(w, h, gap, best.cols, best.rows);
        if (gain > 0.01 || (gain > -0.01 && c * r < best.cols * best.rows)) best = { cols: c, rows: r };
      }
      return best;
    };
  }

  // Measure the live key grid and reshape `cfg` to the column/row count that fits
  // at its key size. Returns the (possibly) reshaped config; a no-op when auto-fit
  // is off or the grid isn't measurable yet. Uses { preserve:true } so a user's
  // intentional empty slots are kept and a key is NEVER repacked — the grid grows
  // to fit the highest occupied slot, so even a transient/smaller first-paint
  // measurement can't compact the saved layout.
  //
  // Auto-fit fills the tile with keys at the SELECTED PHYSICAL SIZE (S/M/L →
  // KEY_SIZES), Stream-Deck style — NOT by inflating a few keys to fill the space.
  // gridForSize() does exactly this (and expands columns/rows so the caps reach the
  // edges, like a Stream Deck XL), so S = many small keys, L = fewer larger keys,
  // none oversized. The previous "largest-cap" heuristic produced 3 giant caps on a
  // wide tile with few keys. Pure: no DOM.
  function computeAutoGrid(cfg, w, h, gap) {
    const DM = window.DeckModel;
    if (!(w > 20 && h > 20) || !(DM?.gridForSize && DM.fitDeckGrids)) return cfg;
    const { cols, rows } = DM.gridForSize(w, h, cfg.keySize);
    // The tile size fits the same target for every profile, but each profile grows
    // independently to hold its own keys — grids are per-profile now.
    const grid = DM.fitDeckGrids(cfg, cols, rows, growForTile(w, h, gap ?? DM.KEY_GAPS?.[cfg.keySize] ?? 10));
    if (sameGridShape(grid, cfg)) return cfg;   // identity return = "no change" for callers
    return grid;
  }

  // A starter Deck (profile.flow) is a full run of keys, not an arrangement: on each screen they keep
  // their order and take the grid with the biggest keys, every slot a key. The Gaming Deck sat as a 4x3
  // block in the middle of the Edge's wide tile; there it is 6x2. Render-only, like auto-fit. Pure.
  function flowShape(cfg, w, h) {
    const DM = window.DeckModel;
    const prof = cfg.profiles.find((p) => p.id === cfg.activeProfile) || cfg.profiles[0];
    const keys = prof?.flow && prof.root.pages.length === 1 ? prof.root.pages[0].keys : null;
    if (!keys?.length || keys.some((k) => !k) || DM.isArranged(prof) || !(w > 20 && h > 20) || !DM?.reshapeDeckConfig) return cfg;
    const gap = (DM.KEY_GAPS && DM.KEY_GAPS[cfg.keySize]) || 10;
    const side = (c, r) => keySide(w, h, gap, c, r);
    let best = { cols: prof.cols, rows: prof.rows };
    for (let c = 1; c <= 8; c += 1) {
      const r = keys.length / c;
      if (Number.isInteger(r) && r <= 8 && side(c, r) > side(best.cols, best.rows) * FLOW_GAIN) best = { cols: c, rows: r };
    }
    if (best.cols === prof.cols && best.rows === prof.rows) return cfg;
    return DM.reshapeDeckConfig(cfg, best.cols, best.rows, { preserve: true, profileId: prof.id });
  }
  function flowFor(cfg, well) {
    if (!well) return cfg;
    const { w, h } = wellContentSize(well);
    return flowShape(cfg, w, h);
  }

  // True when every profile has the same cols/rows in both configs — the per-profile
  // replacement for the old top-level cols/rows comparison.
  function sameGridShape(a, b) {
    if (a === b) return true;
    if (!a || !b || a.profiles.length !== b.profiles.length) return false;
    return a.profiles.every((p, i) => {
      const q = b.profiles[i];
      return q && q.id === p.id && q.cols === p.cols && q.rows === p.rows;
    });
  }

  // The well's CONTENT box — the same box the CSS square-cap formula reads via
  // container-query units (container-type:size queries the content box). A bare
  // clientWidth/Height also counts the well padding (up to 13px per side), which
  // made gridForSize see a bigger area than the CSS and fit an extra column/row
  // the caps then had to shrink for — the classic "grid sfasata" at some sizes.
  function wellContentSize(well) {
    const cs = getComputedStyle(well);
    const w = well.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const h = well.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    return { w: Math.max(0, w), h: Math.max(0, h), gap: parseFloat(cs.paddingLeft) || 0 }; // the well's padding is the gap between keys
  }

  // Place the portaled popover just under its anchor (the crumb button), clamped
  // to the viewport so it never spills off-screen on a small panel.
  function positionProfileMenu(menu, anchor) {
    const r = anchor.getBoundingClientRect();
    // On the Xeneon Edge, <html> carries CSS `zoom` (fractional-DPR compensation),
    // which magnifies the inline px of a body-portaled fixed element. getBoundingClientRect
    // is in visual (zoomed) space, while offsetWidth/innerWidth and the written inline px
    // are in layout space — so convert the anchor rect to layout coords by dividing by the
    // zoom (mirrors the drag-clone). On desktop (zoom = 1) this is a no-op.
    const z = (window.__pageZoom && window.__pageZoom > 0) ? window.__pageZoom : 1;
    const rLeft = r.left / z, rTop = r.top / z, rBottom = r.bottom / z;
    menu.style.visibility = 'hidden';     // measure before painting to avoid a flash at 0,0
    const mw = menu.offsetWidth || 200, mh = menu.offsetHeight || 0;
    const margin = 8;
    // The room to clamp inside, in the same layout space as the numbers above.
    // Normally the window; under the Xeneon Edge preview NOT the window, because
    // that mode makes <body> a fixed 2560x720 stage and hides anything outside
    // it. This popover is portaled to that body, so its own containing block is
    // the stage and the window's height is a promise of space that does not
    // exist — the menu lands in the letterbox and is cut off. Same fault as the
    // dropdown panel in js/custom-select.js, reported from the same screen.
    const stage = document.documentElement.classList.contains('edge-preview') ? document.body : null;
    // The window's size reads in screen px under the zoom, as the anchor rect does.
    const roomW = stage ? stage.offsetWidth : window.innerWidth / z;
    const roomH = stage ? stage.offsetHeight : window.innerHeight / z;
    let left = rLeft;
    left = Math.max(margin, Math.min(left, roomW - mw - margin));
    let top = rBottom + 6;
    if (top + mh > roomH - margin) top = Math.max(margin, rTop - mh - 6);  // flip above if no room below
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.style.visibility = '';
  }

  window.DeckGridFit = {
    keyMinFor, isLayoutEditing, computeAutoGrid, flowFor, sameGridShape, wellContentSize,
    positionProfileMenu,
  };
})();
