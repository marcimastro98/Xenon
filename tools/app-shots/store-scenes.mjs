// The Store's first page (js/community-gallery/community-gallery.js) on public catalog entries,
// with their real pictures: the spotlight with its featured column, then the shelves. Shot on
// the Xeneon Edge, a desk monitor, a big monitor and a phone. `store-home` is someone with no
// supporter code who never used the free week; `store-home-supporter` has a code saved.
// scenes.mjs spreads these in.
/* global CommunityGallery */

import { readFileSync } from 'node:fs';

const CATALOG = JSON.parse(readFileSync(new URL('./store-catalog.json', import.meta.url), 'utf8'));

async function storeHome() {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open();
  for (let i = 0; i < 60 && !document.querySelector('.cst-hero img'); i++) await pause(150);
  const pics = [...document.querySelectorAll('.cst-spot img')];
  for (let i = 0; i < 60 && pics.some((p) => !p.complete); i++) await pause(150);
  await pause(600);
  return null;
}

const SIZES = ['edge', 'desk', 'monitor', 'phone'];
const routes = (saved) => ({
  '/api/community/catalog': CATALOG,
  '/api/community/supporter': { saved },
  '/api/community/trial': { ok: true, used: saved },
});

export const storeScenes = {
  'store-home': { sizes: SIZES, routes: routes(false), open: storeHome },
  'store-home-supporter': { sizes: ['edge', 'desk'], routes: routes(true), open: storeHome },
};
