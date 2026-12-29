// Does a setting change anything on THIS tile? The style window asks before it offers
// one: half of the colours do nothing on a widget that never uses them, and a control
// that does nothing reads as a broken one. The answer is measured, not listed: the
// setting is tried on the tile and the computed look of what is inside it is compared.
// Nothing is painted in between, so nobody sees the trial.
(() => {
  'use strict';

  const PAINT = ['color', 'background-color', 'background-image', 'box-shadow', 'fill', 'stroke', 'stop-color', 'border-top-left-radius'];
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const PSEUDO = ['::before', '::after'];
  // A tile with thousands of nodes repeats the same few looks: the first ones answer.
  const MAX_NODES = 600;

  function look(cs) {
    const edges = SIDES.map((side) => (parseFloat(cs.getPropertyValue(`border-${side}-width`)) > 0 ? cs.getPropertyValue(`border-${side}-color`) : ''));
    return PAINT.map((prop) => cs.getPropertyValue(prop)).concat(edges).join('|');
  }

  const inSight = (node) => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && (!node.checkVisibility || node.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  };

  function snapshot(nodes) {
    const out = [];
    nodes.forEach((node) => {
      out.push(look(getComputedStyle(node)));
      PSEUDO.forEach((pseudo) => {
        const cs = getComputedStyle(node, pseudo);
        if (cs.content !== 'none' && cs.content !== 'normal') out.push(look(cs));
      });
    });
    return out;
  }

  // `style()` gives the tile's style as it is now. acts(patch) → true when that style
  // with `patch` over it looks different; also true when nothing can be measured (a
  // widget in a frame of its own), because hiding a control that works is worse.
  function probeFor(tile, style) {
    const blind = !tile || !!tile.querySelector('iframe, .cw-wrap.cw-mounted');
    const paint = (value) => applyTileStyle(tile, DashboardInstances.normalizeTileStyle(value), { colorsOnly: true });

    function acts(patch) {
      if (blind) return true;
      const base = style() || {};
      const nodes = [tile, ...tile.querySelectorAll('.grid-stack-item-content *')].filter(inSight).slice(0, MAX_NODES);
      // A transition would still report the old value right after the change.
      tile.classList.add('is-style-probe');
      paint(base);
      const before = snapshot(nodes);
      paint(Object.assign({}, base, patch));
      const after = snapshot(nodes);
      paint(base);
      // Read once more before transitions come back, or each would start from the trial.
      snapshot(nodes.slice(0, 1));
      tile.classList.remove('is-style-probe');
      return before.length !== after.length || before.some((value, i) => value !== after[i]);
    }

    return { blind, acts };
  }

  window.TileStyleProbe = { probeFor };
})();
