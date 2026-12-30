'use strict';
// The pump screens Xenon knows by their USB ids: facts about the hardware, each with where it was
// read. `shape` is the glass ('round' | 'square'), `route` the program that puts Xenon on it:
// CORSAIR iCUE (a widget) or NZXT CAM (a web page). Which of them Xenon can draw on by itself is
// lcd-corsair.js's to say. An id nobody could confirm in two places is left out: a CORSAIR
// screen that names itself an LCD is still found by that (detect.js).

const CORSAIR = 0x1b1c;
const NZXT = 0x1e71;

const corsair = (productId, model) => Object.freeze({ vendorId: CORSAIR, productId, brand: 'corsair', route: 'icue', shape: 'round', model });
const nzxt = (productId, model, shape) => Object.freeze({ vendorId: NZXT, productId, brand: 'nzxt', route: 'cam', shape, model });

const MODELS = Object.freeze([
  // Seen on a real PC.
  corsair(0x0c4e, 'CORSAIR iCUE LINK LCD'),
  // linux-hardware.org, OpenLinkHub, opencue. The Elite LCD family shares ids between a cooler
  // and its upgrade kit, so the name says the family.
  corsair(0x0c39, 'CORSAIR Elite LCD'),
  corsair(0x0c33, 'CORSAIR Elite LCD'),
  // OpenLinkHub.
  corsair(0x0c42, 'CORSAIR XC7 Elite LCD'),
  corsair(0x0c43, 'CORSAIR iCUE LINK XD5 LCD'),
  corsair(0x0c55, 'CORSAIR Nautilus LCD'),
  corsair(0x0c57, 'CORSAIR Nautilus LCD'),
  // liquidctl.
  nzxt(0x3008, 'NZXT Kraken Z', 'round'),
  nzxt(0x300c, 'NZXT Kraken Elite', 'round'),
  nzxt(0x300e, 'NZXT Kraken', 'square'),
  nzxt(0x3012, 'NZXT Kraken Elite RGB', 'round'),
  nzxt(0x3014, 'NZXT Kraken Plus', 'square'),
]);

/** @returns {{ vendorId: number, productId: number, brand: string, route: string, shape: string, model: string } | null} */
const modelOf = (vendorId, productId) => MODELS.find((m) => m.vendorId === vendorId && m.productId === productId) || null;

module.exports = { MODELS, modelOf, CORSAIR, NZXT };
