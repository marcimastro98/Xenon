'use strict';
// What goes on each output of a board Xenon drives: a device's LED colours as one frame per
// output, the colours of the board's own zones, and how many LEDs to darken when the PC goes off.

const layoutsLib = require('../lights/lighting-layouts');

const UNCONFIGURED_FILL = 120;     // LEDs painted on an output nobody has set up yet
const OFF = { r: 0, g: 0, b: 0 };

// colors[i] is the colour of ledIds[i]. Becomes one frame per output; `preview` (the guided
// setup lighting one output) replaces that output's frame.
function framesFor(entry, layout, ledIds, colors, preview) {
  const frames = Array.from({ length: entry.ctl.headers }, (_, o) => {
    const l = layout['h' + o];
    if (l?.empty) return null;
    const n = l && !l.empty ? layoutsLib.layoutLeds(l) : UNCONFIGURED_FILL;
    return n ? new Array(n).fill(OFF) : null;
  });
  ledIds.forEach((luid, i) => {
    const o = layoutsLib.outputOfLuid(luid);
    const f = frames[o];
    if (!f) return;
    const idx = layoutsLib.indexOfLuid(luid);
    if (idx === layoutsLib.WHOLE_OUTPUT) f.fill(colors[i] || OFF);
    else if (idx < f.length) f[idx] = colors[i] || OFF;
  });
  if (preview && preview.id === entry.id) frames[preview.output] = preview.frame;
  return frames;
}

// The colours of the board's own lights, in the controller's zone order.
function zoneColorsFor(entry, ledIds, colors) {
  const zones = entry.ctl.zones || [];
  const out = new Array(zones.length).fill(null);
  ledIds.forEach((luid, i) => {
    if (layoutsLib.outputOfLuid(luid) !== layoutsLib.BOARD_OUTPUT) return;
    const k = zones.indexOf(layoutsLib.indexOfLuid(luid));
    if (k >= 0) out[k] = colors[i] || OFF;
  });
  return out;
}

// LEDs to darken on each output: what the layout says, or the unconfigured fill
// (an output marked empty may still have something plugged in).
function blackoutLengths(entry, layout) {
  return Array.from({ length: entry.ctl.headers }, (_, o) => {
    const l = layout['h' + o];
    return (l && !l.empty && layoutsLib.layoutLeds(l)) || UNCONFIGURED_FILL;
  });
}

module.exports = { framesFor, zoneColorsFor, blackoutLengths };
