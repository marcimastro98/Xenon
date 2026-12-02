// The Store sorted by what things are for (js/community-gallery/topics.js): Discover with a
// shelf per topic and the side list in groups (`store-topics`, scrolled to the shelves in
// `store-topic-shelves`), and a kind's list with the
// topic chips over it (`store-topic-chips`). On the site's catalog (docs/community/catalog.json)
// with its real pictures. Entries the hub has not filed under a topic yet take one from
// XENON_TOPICS_MAP, a JSON file of { "<topic>": ["<entry id>", ...] }, when it is set. The
// paid packs' translations (docs/catalog/text.json) go on as the server puts them on.
// scenes.mjs spreads these in.
/* global CommunityGallery, innerHeight */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { normalizeTexts, withTranslations } = createRequire(import.meta.url)('../../server/store-catalog/catalog-text.js');
const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

export function siteCatalog() {
  // The app's wire shape: the file's own, with ok.
  const cat = readJson('../../docs/community/catalog.json');
  const texts = normalizeTexts(readJson('../../docs/catalog/text.json'));
  const file = process.env.XENON_TOPICS_MAP;
  const topicOf = new Map();
  if (file) for (const [topic, ids] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) for (const id of ids) topicOf.set(id, topic);
  const entries = cat.entries.map((e) => (e.topic || !topicOf.has(e.id) ? e : { ...e, topic: topicOf.get(e.id) }));
  return { ok: true, ...cat, entries: withTranslations(entries, texts) };
}

// Runs in the page: opens the Store on `view` (Discover when empty) and waits for its pictures.
async function openStore(view) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open(view || undefined);
  for (let i = 0; i < 60 && !document.querySelector('.cst-card img, .cst-hero img'); i++) await pause(150);
  const pics = [...document.querySelectorAll('.cst-card img, .cst-spot img')].slice(0, 12);
  for (let i = 0; i < 60 && pics.some((p) => !p.complete); i++) await pause(150);
  await pause(600);
  return null;
}

// Runs in the page: Discover, scrolled to its first shelf of a topic.
async function openTopicShelves() {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  CommunityGallery.open();
  const T = window.CommunityGalleryTopics;
  const names = new Set(T.TOPICS.map((x) => T.label(x.id)));
  let first = null;
  for (let i = 0; i < 60 && !first; i++) {
    first = [...document.querySelectorAll('.cst-shelf')].find((s) => names.has(s.querySelector('h2')?.textContent));
    if (!first) await pause(150);
  }
  if (first) first.scrollIntoView({ block: 'start' });
  const pics = [...document.querySelectorAll('.cst-card img')].filter((p) => p.getBoundingClientRect().top < innerHeight);
  for (let i = 0; i < 60 && pics.some((p) => !p.complete); i++) await pause(150);
  await pause(600);
  return null;
}

// The Store's own calls, answered as for a visitor who is not a supporter (serve.mjs --catalog too).
export const storeRoutes = () => ({
  '/api/community/catalog': siteCatalog(),
  '/api/community/supporter': { saved: false },
  '/api/community/trial': { ok: true, used: false },
});

export const storeTopicScenes = {
  'store-topics': { sizes: ['desk', 'phone', 'edge'], get routes() { return storeRoutes(); }, open: openStore, arg: '' },
  'store-topic-shelves': { sizes: ['desk', 'phone', 'edge'], get routes() { return storeRoutes(); }, open: openTopicShelves },
  'store-topic-chips': { sizes: ['desk', 'phone'], get routes() { return storeRoutes(); }, open: openStore, arg: 'widget' },
};
