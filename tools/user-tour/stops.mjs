// The stops of a user's tour of the dashboard (tour.mjs), and the sizes it is seen at. Each stop
// opens one thing the way the app's own keys do (the same functions they call) and closes it.
// `open` and `close` run inside the page (Playwright sends their source), so they use nothing
// from this file. Tested in server/test/user-tour-tool.test.mjs.
/* global openSettings, closeSettings, XenonPages, CommunityGallery, BitPocket, DashboardOpen */

export const SIZES = Object.freeze({
  edge: { width: 2560, height: 720 },
  monitor: { width: 1920, height: 1080 },
  laptop: { width: 1366, height: 768 },
  mac: { width: 1512, height: 982 },     // a 14-inch MacBook's built-in screen, in points
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
});

// Smallest comfortable target, in CSS px: a finger on a touch screen, a pointer elsewhere.
export const MIN_TARGET = Object.freeze({ touch: 40, pointer: 24 });

/** @typedef {{ id: string, area: string, arg?: string, open: (arg?: string) => Promise<void>, close: (() => Promise<void>) | 'escape' }} Stop */

const closeStore = async () => { CommunityGallery.close(); await new Promise((r) => setTimeout(r, 400)); };

/** Every page of Xenon's one place (js/menu/xenon-pages.js), in the rail's order. @returns {Stop[]} */
export function placeStops(pages) {
  return pages.map((page) => ({
    id: 'xenon-' + page,
    area: 'xenon',
    arg: page,
    open: async (p) => { openSettings(p); await new Promise((r) => setTimeout(r, 1400)); },
    close: async () => { closeSettings(); await new Promise((r) => setTimeout(r, 300)); },
  }));
}

/** @type {Stop[]} */
export const STORE_STOPS = [
  { id: 'store-home', area: 'store', open: async () => { CommunityGallery.open(); await new Promise((r) => setTimeout(r, 3500)); }, close: closeStore },
  { id: 'store-widgets', area: 'store', open: async () => { CommunityGallery.open('widget'); await new Promise((r) => setTimeout(r, 2500)); }, close: closeStore },
  { id: 'store-installed', area: 'store', open: async () => { CommunityGallery.open('__installed'); await new Promise((r) => setTimeout(r, 2500)); }, close: closeStore },
  { id: 'store-supporters', area: 'store', open: async () => { CommunityGallery.openSupporters(); await new Promise((r) => setTimeout(r, 2500)); }, close: closeStore },
  { id: 'store-sparks', area: 'store', open: async () => { CommunityGallery.openSparks(); await new Promise((r) => setTimeout(r, 2500)); }, close: closeStore },
];

// Bit's screens and the other things the dashboard opens by name (js/grid/dashboard-open.js), as
// Bit, a Deck key or the shell ask for them. 'escape' closes with the Escape key, in the page.
const byName = async (name) => { DashboardOpen.run({ open: name }); await new Promise((r) => setTimeout(r, 2000)); };
/** @type {Stop[]} */
export const BIT_STOPS = [
  { id: 'bit-pocket', area: 'bit', arg: 'pocket', open: byName, close: async () => { if (window.BitPocket) BitPocket.close(); await new Promise((r) => setTimeout(r, 400)); } },
  { id: 'bit-room', area: 'bit', arg: 'bitroom', open: byName, close: 'escape' },
  { id: 'bit-chat', area: 'bit', arg: 'chat', open: byName, close: 'escape' },
  { id: 'mixer', area: 'bit', arg: 'mixer', open: byName, close: 'escape' },
  { id: 'whats-new', area: 'bit', arg: 'whatsnew', open: byName, close: 'escape' },
];

/** The pages of the rail, read in the page. */
export function readPages() {
  return typeof XenonPages === 'object' && Array.isArray(XenonPages.PAGES) ? XenonPages.PAGES.slice() : [];
}

/** The stops a run makes: every one, or only the areas named. */
export function pick(stops, areas) {
  return areas.length ? stops.filter((s) => areas.includes(s.area)) : stops;
}
