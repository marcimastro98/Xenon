// The person's own Bit in the dashboard's top bar, by the clock (js/bit-companion/companion.js), in the full bar
// and in the minimal one: the one place it has on the dashboard since its corner went. The pictures the talk and
// the room offer come from tools/bit-bar-shots instead. scenes.mjs spreads these in. Run inside the page, so it
// takes its options as the scene's `arg`. Every value here is made up.
/* global BitApp, updateTopbarStyle */

async function bar({ style = 'minimal' } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && !BitApp.state(); i++) await pause(100);
  updateTopbarStyle(style);
  await pause(1200);
  return 'body';
}

const BIT = {
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, setup: true, met: true, desk: 'off', deskScreens: [] },
  seed: '0123456789abcdef', number: 1284, local: false, born: '2026-11-27T09:00:00.000Z', name: '', worn: [], owned: [], days: 1, traits: [], items: [],
};
const scene = (style) => ({ sizes: ['desk', 'phone', 'edge'], crop: true, routes: { '/api/bit': { bit: BIT } }, open: bar, arg: { style } });

export const bitBarScenes = {
  'bit-bar-full': scene('full'),
  'bit-bar-minimal': scene('minimal'),
};
