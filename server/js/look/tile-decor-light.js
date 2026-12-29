// The light and the measures of a tile's decorations (tile-decor-layers.js draws them):
// how a glow falls off, and how big a drawn frame's corners are. Pure strings and numbers.
(() => {
  'use strict';

  const b64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s).toString('base64'));

  // One chevron, drawn as a line: the four gradients it was made of could only fill it.
  function zigzagUrl(size, weight) {
    const h = size / 2;
    return 'data:image/svg+xml;base64,' + b64(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 ${size} ${h}">`
      + `<path d="M${-h} ${h * 1.25}L0 ${h * 0.25}L${h} ${h * 0.75}L${size} ${h * 0.25}L${size + h} ${h * 1.25}" fill="none" stroke="#fff" stroke-width="${weight}"/></svg>`);
  }

  // Light, not paint: one shadow of a full colour filled the tile's edge like a border as
  // thick as the glow. A bright rim and two soft falls read as light coming from the edge.
  const glowMix = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;
  function innerGlowShadow(size, color) {
    return `inset 0 0 1px 1px ${glowMix(color, 45)}, inset 0 0 ${Math.round(size * 0.4)}px ${glowMix(color, 32)}, inset 0 0 ${Math.round(size * 1.5)}px ${glowMix(color, 26)}`;
  }

  // The glow of a drawing: a tight one that keeps its line bright and a wide one for the
  // light around it. A single wide blur of a thin line spread it until nothing showed.
  function artGlowFilter(size, color) {
    return `drop-shadow(0 0 ${Math.max(1, Math.round(size * 0.25))}px ${color}) drop-shadow(0 0 ${size}px ${glowMix(color, 70)})`;
  }

  // The corners of our own drawings are this many times the frame's width: at the width
  // itself they were squeezed into 16px and every frame looked like the same thin line.
  // They lie on the panel's edge. A picture of the user's keeps its band as wide as asked,
  // and the widget steps inside it, by this share of the band.
  const FRAME_CORNER = 2.5;
  const FRAME_BAND = 0.6;

  // How far the content steps in, inside a panel that keeps its size: past the usual
  // width a frame's lines would run over it, and rich corners (`pad`) reach it sooner.
  const FRAME_LINES = 0.63;
  function frameStep(width, pad = 0) {
    return Math.round(Math.max(0, width - 16) * FRAME_LINES + pad * width / 16);
  }

  // The nine-slice mask out of plain ones, for Firefox: each piece is a window on the same
  // drawing (SVG fragment views, so only for our own art). Three layers, the styles of each:
  // the corners, the sides across and the sides down. A side keeps clear of the corners by
  // a border as wide as them, or its dashes would run on over theirs.
  const ART = 120;
  const CUT = ART / 3;
  const ENDS = ['0%', '50%', '100%'];
  function nineSliceLayers(src, width, repeat) {
    const w = `${width}px`;
    const round = repeat === 'round';
    const layer = (border, pieces, size, flow) => ({
      'border-width': border,
      'mask-origin': 'padding-box', 'mask-clip': 'padding-box',
      'mask-image': pieces.map(([col, row]) => `url("${src}#svgView(viewBox(${col * CUT},${row * CUT},${CUT},${CUT});preserveAspectRatio(none))")`).join(', '),
      'mask-position': pieces.map(([col, row]) => `${ENDS[col]} ${ENDS[row]}`).join(', '),
      'mask-size': size,
      'mask-repeat': flow,
    });
    return [
      layer('0', [[0, 0], [2, 0], [0, 2], [2, 2]], `${w} ${w}`, 'no-repeat'),
      layer(`0 ${w}`, [[1, 0], [1, 2]], `${round ? w : '100%'} ${w}`, round ? 'round no-repeat' : 'no-repeat'),
      layer(`${w} 0`, [[0, 1], [2, 1]], `${w} ${round ? w : '100%'}`, round ? 'no-repeat round' : 'no-repeat'),
    ];
  }

  const api = { b64, nineSliceLayers, zigzagUrl, innerGlowShadow, artGlowFilter, FRAME_CORNER, FRAME_BAND, frameStep };
  if (typeof window !== 'undefined') window.TileDecorLight = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
