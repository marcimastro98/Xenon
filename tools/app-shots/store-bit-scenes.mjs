// The person's own Bit in the Store: "Your Bit" (js/bit-companion/room.js storeView, the wardrobe
// as its rail) and, on the first page, the shelf of things it can wear (bit-companion/store-band.js).
// The Bit's view is the one the server builds (server/bit/model.js view), from a made-up Bit that
// owns a few things, with this month's supporters' item as the hub lists it. scenes.mjs spreads these in.
/* global CommunityGallery */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const model = require('../../server/bit/model.js');
const wardrobe = require('../../packages/core/src/bit-wardrobe.js');
const CATALOG = JSON.parse(readFileSync(new URL('./store-catalog.json', import.meta.url), 'utf8'));

// This month's supporters' item, as GET /bit/items gives it (the hub's own entry).
const CROWN = {
  id: 'crown', slot: 'head', source: 'supporter', month: '2026-12', offered: true,
  layers: [{ fill: '#ffd75e', cells: [[3, 1], [5, 1], [7, 1], [8, 1], [3, 2, 6]] }, { fill: '#ff5a6e', cells: [[4, 2]] }, { fill: '#5eead4', cells: [[7, 2]] }],
  names: { en: 'Crown', it: 'Corona' },
};
wardrobe.addItems([CROWN]);
const NOW = new Date('2026-12-03T10:00:00Z');
const owned = wardrobe.ITEMS.filter((it) => it.source === 'shop').slice(0, 3).map((it) => it.id);
const BIT = model.view(model.normalize({
  eggAt: '2026-11-20T09:00:00.000Z',
  bit: { seed: '5c1e9a07d3b2f468', number: 1284, born: '2026-11-21T09:00:00.000Z' },
  name: 'Pixel', owned, worn: owned.slice(0, 1),
  days: { count: 12, last: '2026-12-03' },
  prefs: { setup: true, met: true },
}), NOW);

async function bitView() {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open('__bit');
  for (let i = 0; i < 60 && !document.querySelector('.cgal-view svg'); i++) await pause(150);
  await pause(900);
  return null;
}

async function shelf() {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open();
  for (let i = 0; i < 60 && !document.querySelector('.cst-bit-card'); i++) await pause(150);
  document.querySelector('.cst-bit-card')?.closest('section, .cst-shelf, div')?.scrollIntoView({ block: 'center' });
  await pause(1200);
  return null;
}

const routes = {
  '/api/bit': { bit: BIT },
  '/api/community/catalog': CATALOG,
  '/api/community/supporter': { saved: false },
  '/api/community/trial': { ok: true, used: false },
};

export const storeBitScenes = {
  'store-bit': { sizes: ['edge', 'desk', 'monitor', 'phone'], routes, open: bitView },
  'store-bit-shelf': { sizes: ['desk', 'phone'], routes, open: shelf },
};
