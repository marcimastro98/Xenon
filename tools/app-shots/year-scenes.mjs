// The story of Xenon's 2026 (js/year-story/), opened at one of its screens and left there `wait` ms: the
// thank-you's heart (`-play` from its first beat, for strip.mjs), the names on it, the own Bit's place and
// the last screen, with a Bit, without one yet (`none`) and with Bit switched off (`off`). scenes.mjs
// spreads these in. Run inside the page, so it takes its options as the scene's `arg`. Every value is made up.
/* global BitApp, XenonYear, hubSettings, openSettings */

async function story({ to = 0, wait = 0, off = false } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 20 && !BitApp.state(); i++) await pause(100);
  if (off) hubSettings.bitAi = false;
  await XenonYear.open();
  const next = document.querySelector('.ys-nav .is-main');
  for (let i = 0; i < to; i++) { await pause(i === to - 1 ? 1500 : 60); next.click(); }
  await pause(wait);
  return '.ys';
}

const BIT = {
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, setup: true, met: true, desk: 'off', deskScreens: [] },
  seed: '0123456789abcdef', number: 384, local: false, born: '2026-11-27T09:00:00.000Z', name: 'Nova', worn: [], owned: [], days: 3, traits: [], items: [],
};
const BITS = {
  own: { bit: BIT },
  none: { bit: { ok: true, hatched: false, prefs: { ...BIT.prefs, setup: false } } },
  off: { ok: false, error: 'bit_off', bit: { ok: false, off: true } },
};
const HEART = 4;
const YOU = 7;
const END = 8;
const ALL = ['desk', 'phone', 'small-phone', 'phone-side', 'small-side', 'tablet', 'laptop', 'edge', 'monitor'];
const scene = (to, wait, who = 'own', sizes = ALL) => ({ sizes, routes: { '/api/bit': BITS[who] }, open: story, arg: { to, wait, off: who === 'off' } });

export const yearScenes = {
  'year-heart-play': scene(HEART, 0),
  'year-heart': scene(HEART, 4000),
  'year-names-play': scene(HEART + 1, 0),
  'year-names': scene(HEART + 1, 4500),
  'year-you-none': scene(YOU, 2600, 'none'),
  'year-you-off': scene(YOU, 2600, 'off'),
  'year-end': scene(END, 2500),
  'year-end-off': scene(END, 2500, 'off'),
  // Settings → About with the row that opens the story again: shown while it is told (year.js).
  'year-settings': {
    open: async () => {
      openSettings('about');
      document.getElementById('settings-year').hidden = false;
      await new Promise((r) => setTimeout(r, 900));
      return '.settings-about-group';
    },
  },
};
