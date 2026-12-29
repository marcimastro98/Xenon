'use strict';

// A tile that says one thing, large, in the shape it was given (style.shape.face): a round one with a
// ring that turns (dial-knob.js), triangles pointing down and up, a diamond with a key in each point.
// What each shape makes of a widget is in dial-model.js. A tap opens the whole widget, which waits
// underneath as it is.
(() => {
  const { make, paint, place, live } = window.CombDraw;
  const { dialOf, across, TURNS } = window.DialModel;
  const GAP = 0.02;         // between two triangles, of the box's height
  const dials = new Map();  // tile -> { layer, preset, faces, parts }

  const widgetOf = (tile) => window.DashboardInstances?.baseWidgetOf(tile?.getAttribute?.('gs-id') || '') || '';
  /** What this tile says large in the shape `preset`: 'knob' (turned), 'keys' (a diamond), 'dial' (read), or ''. */
  function kindOf(tile, preset) {
    const dial = dialOf(preset, widgetOf(tile));
    if (!dial) return '';
    if (dial.pieces === 'circles' && TURNS.includes(dial.faces[0])) return 'knob';
    return dial.pieces === 'diamonds' ? 'keys' : 'dial';
  }

  // ── How many, and where ──
  function fit(tile) {
    const dial = dials.get(tile);
    const { clientWidth: width, clientHeight: height } = dial.layer;
    if (!width || !height) return;
    const count = dial.pieces === 'triangles' ? across(dial.faces.length, width, height) : 1;
    for (const parts of dial.parts.splice(count)) parts.root.remove();
    while (dial.parts.length < count) {
      const parts = make({ face: dial.faces[dial.parts.length], pieces: dial.pieces }, dial.layer, () => {
        if (!document.body.classList.contains('layout-editing')) window.CombView.openTile(tile, parts.key);
      });
      dial.parts.push(parts);
      paint(parts);
    }
    dial.layer.style.setProperty('--comb-gap', count > 1 ? Math.round(height * GAP) + 'px' : '0px');
    place(dial.layer, dial.parts.map((parts) => parts.root), { width, height, pieces: dial.pieces });
    follow();
  }
  const sizes = new ResizeObserver((entries) => {
    for (const [tile, { layer }] of dials) if (entries.some((entry) => entry.target === layer)) fit(tile);
  });

  function take(tile) {
    const dial = dials.get(tile);
    if (!dial) return;
    dials.delete(tile);
    sizes.unobserve(dial.layer);
    dial.layer.remove();
    tile.classList.remove('has-dial');
  }

  /** Put the dial on a tile, or take it off, as its style asks. Called whenever a tile is styled. */
  function dress(tile, style) {
    const preset = style?.shape?.preset;
    const wanted = style?.shape?.face ? dialOf(preset, widgetOf(tile)) : null;
    const had = dials.get(tile);
    if (!wanted) { take(tile); return; }
    if (had?.layer.isConnected && had.preset === preset) return;
    take(tile);
    const layer = document.createElement('div');
    layer.className = 'tile-dial';
    tile.querySelector(':scope > .grid-stack-item-content')?.append(layer);
    dials.set(tile, { layer, preset, ...wanted, parts: [] });
    tile.classList.add('has-dial');
    fit(tile);
    sizes.observe(layer);
  }

  const shown = () => {
    for (const tile of [...dials.keys()]) if (!tile.isConnected) take(tile);
    return document.hidden ? [] : [...dials].filter(([tile]) => tile.closest('.pager-page')).flatMap(([, dial]) => dial.parts);
  };
  const { follow } = live('tile-dial', shown);

  window.TileDial = { dress, kindOf };
})();
