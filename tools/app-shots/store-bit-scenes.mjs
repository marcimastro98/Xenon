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
export const CROWN = {
  id: 'crown', slot: 'head', source: 'supporter', month: '2026-12', offered: true,
  layers: [{ fill: '#ffd75e', cells: [[3, 1], [5, 1], [7, 1], [8, 1], [3, 2, 6]] }, { fill: '#ff5a6e', cells: [[4, 2]] }, { fill: '#5eead4', cells: [[7, 2]] }],
  fine: [
    { fill: '#ffd44f', cells: [[2, -0.5, 0.5, 0.5], [5, -0.5, 2], [9.5, -0.5, 0.5, 0.5], [2, 0, 1, 0.5], [9, 0, 1, 0.5], [2, 0.5, 1.5, 0.5], [4.5, 0.5, 3, 0.5], [8.5, 0.5, 1.5, 0.5], [2, 1, 8, 2]] },
    { fill: '#c98a1c', cells: [[5, -0.5, 2, 0.5], [2, 2.5, 8, 0.5]] },
    { fill: '#ee4b52', cells: [[3, 1.5, 1, 0.5], [8, 1.5, 1, 0.5], [3.5, 2, 0.5, 0.5], [8.5, 2, 0.5, 0.5]] },
    { fill: '#5fd6e0', cells: [[5.5, 1.5, 1, 0.5], [6, 2, 0.5, 0.5]] },
    { fill: '#ffffff', cells: [[2, -0.5, 0.5, 0.5], [9.5, -0.5, 0.5, 0.5]] },
    { fill: '#ffd9e6', cells: [[5.5, 0.5, 1, 0.5]] },
    { fill: '#a3263c', cells: [[3, 2, 0.5, 0.5], [8, 2, 0.5, 0.5]] },
    { fill: '#2588a6', cells: [[5.5, 2, 0.5, 0.5]] },
  ],
  names: { en: 'Crown', it: 'Corona' },
};
wardrobe.addItems([CROWN]);
const NOW = new Date('2026-12-03T10:00:00Z');
const owned = wardrobe.ITEMS.filter((it) => it.source === 'shop').slice(0, 3).map((it) => it.id);
export const BIT = model.view(model.normalize({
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

// The room with one tab open (`tab`: its word's index among the tabs), with `place` one place on the
// body chosen in the row of what it wears, and with `item` the card at that place on the rail tapped:
// a shop item tried on, with the bar that keeps it.
async function bitPicked({ tab = 0, place = '', item = -1 } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open('__bit'); // runs in the page on its own, so bitView's steps are written out here
  for (let i = 0; i < 60 && !document.querySelector('.cgal-view svg'); i++) await pause(150);
  await pause(900);
  document.querySelectorAll('.broom-tab')[tab]?.click();
  await pause(500);
  if (place) { document.querySelector(`.broom-place[data-place="${place}"]`)?.click(); await pause(500); }
  if (item >= 0) document.querySelectorAll('.broom-card')[item]?.click();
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

// Its room on its own, over the dashboard (BitCompanion.room), with `item` the card at that place tried on.
async function bitRoom({ item = -1 } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 60 && !window.BitCompanion?.state(); i++) await pause(150);
  window.BitCompanion?.room();
  for (let i = 0; i < 60 && !document.querySelector('.bitc-overlay .broom-bit svg'); i++) await pause(150);
  await pause(900);
  if (item >= 0) document.querySelectorAll('.bitc-overlay .broom-card')[item]?.click();
  await pause(900);
  return null;
}

// Every size a person may open it on, from a small phone to the Edge.
const EVERY = ['small-phone', 'phone', 'phone-side', 'small-side', 'tablet', 'laptop', 'desk', 'monitor', 'edge'];

const routes = {
  '/api/bit': { bit: BIT },
  '/api/community/catalog': CATALOG,
  '/api/community/supporter': { saved: false },
  '/api/community/trial': { ok: true, used: false },
};
// The same, with Sparks on this PC: the keep bar says how many are left.
const withSparks = { ...routes, '/api/ai/xenon/balance': { ok: true, balance: 320 } };

export const storeBitScenes = {
  'store-bit': { sizes: ['edge', 'desk', 'monitor', 'phone'], routes, open: bitView },
  'store-bit-shelf': { sizes: ['desk', 'phone'], routes, open: shelf },
  'store-bit-try': { sizes: ['edge', 'desk', 'phone'], routes: withSparks, open: bitPicked, arg: { tab: 0, item: 9 } },
  'store-bit-place': { sizes: ['edge', 'desk', 'phone'], routes, open: bitPicked, arg: { place: 'head' } },
  'store-bit-supporters': { sizes: ['desk', 'phone'], routes, open: bitPicked, arg: { tab: 2 } },
  // The shop's tab: its sets first (wardrobe-looks.js), the second one tried on.
  'store-bit-sets': { sizes: ['edge', 'desk', 'phone'], routes: withSparks, open: bitPicked, arg: { tab: 3, item: 1 } },
  'store-bit-every': { sizes: EVERY, routes: withSparks, open: bitPicked, arg: { tab: 0, item: 9 } },
  'bit-room-every': { sizes: EVERY, routes: withSparks, open: bitRoom, arg: { item: 9 } },
};
