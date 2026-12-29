'use strict';
// Bit's honeycomb_page (ai/core-tools-appearance.js), checked here before the dashboard runs it
// (js/comb/comb-ask.js): a hexagon that does not exist is answered with the ones that do, instead of
// "done" for one that never came.

const { IDS } = require('../js/comb/comb-faces.js');

/** @param {{ hexagons?: unknown }} [args] what the model sent */
function requestMiss(args) {
  const asked = args?.hexagons;
  if (asked == null) return null;
  if (Array.isArray(asked) && asked.every((face) => IDS.includes(face))) return null;
  return { ok: false, error: 'unknown_hexagon', hexagons: [...IDS] };
}

/** "cpu,gpu" as the names of hexagons; undefined when nothing was asked, null when one does not exist. */
function parseFaces(text) {
  if (text == null || String(text).trim() === '') return undefined;
  const faces = String(text).toLowerCase().split(',').map((face) => face.trim()).filter(Boolean);
  return faces.length && faces.every((face) => IDS.includes(face)) ? faces : null;
}

module.exports = { requestMiss, parseFaces, IDS };
