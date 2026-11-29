// A new Bit is born on a stage of its own (js/bit-companion/birth.js, birth-fx.js): its little computer
// switched off before, then the boot with its lines, the flash, its white shape changing into the Bit's, its first
// words and its talk (birth-talk.js): its name, the bar it stands in, and in the app the other screens and how it
// moves there (`talk`: how far the scene answers). Each is shot `at` ms after the tap (shoot.mjs waits 400 ms more before the
// picture); `bit-birth-play` is for strip.mjs, its frame 0 the tap. scenes.mjs spreads these in. Run
// inside the page, so it takes its options as the scene's `arg`. Every value here is made up.
/* global BitApp, BitBirth */

// shell: as in the Xenon app, so where it lives offers the desktop and its screens (room-desk.js).
async function birth({ at = -1, shell = false, talk = '' } = {}) {
  if (shell) {
    Object.assign(window, { __XENON_NATIVE__: true, __XENON_NATIVE_CAPS__: { ...window.__XENON_NATIVE_CAPS__, bitDesk: true } });
    window.__XENON_BIT_SCREENS__ = { active: 'edge', displays: [{ id: 'edge', x: 0, y: 0, label: 'Edge' }, { id: 'a', x: -2560, y: 0, primary: true, label: 'Monitor 1' }, { id: 'b', x: 2560, y: 0, label: 'Monitor 2' }] };
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && !BitApp.state(); i++) await pause(100);
  for (let i = 0; i < 40 && !window.BitBirth; i++) await pause(100); // it comes with a Bit not yet born
  if (!document.querySelector('.bbirth')) BitBirth.open();
  await pause(600);
  if (at < 0) return '.bbirth';
  document.querySelector('.bbirth [data-hatch]').click();
  await pause(at);
  const steps = ['name', 'bar', 'desk', 'how'];
  const upTo = steps.indexOf(talk);
  if (upTo >= 0) { // its hello stays as long as it takes to read: Next under it goes on
    document.querySelector('.bbirth-words .bitc-acts .is-main').click();
    await pause(500);
  }
  if (upTo >= 1) {
    document.querySelector('.bbirth-name-input').value = 'Nova';
    document.querySelector('.bbirth-name').requestSubmit();
    await pause(900);
  }
  if (upTo >= 2) {
    document.querySelector('.bbirth .bitc-bar-card[data-value="full"]').click();
    await pause(1200);
  }
  if (upTo >= 3) {
    document.querySelector('.bbirth-talk .bitc-acts .is-main').click();
    await pause(900);
  }
  return '.bbirth';
}

const BORN = {
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, setup: false, met: true, desk: 'all', deskScreens: [] },
  seed: '0123456789abcdef', number: 1284, local: false, born: '2026-11-27T09:00:00.000Z', name: '', worn: [], owned: [], days: 1, traits: [], items: [],
};
const EGG = { ...BORN, hatched: false, stage: 'egg', number: 0 };
const routes = { '/api/bit': { bit: EGG }, '/api/bit/hatch': { ok: true, bit: BORN }, '/api/bit/name': { ok: true, bit: { ...BORN, name: 'Nova' } }, '/api/bit/prefs': { ok: true, bit: { ...BORN, prefs: { ...BORN.prefs, setup: true } } } };
const scene = (at, sizes = ['desk', 'phone'], more = {}, shell = false, talk = '') => ({ sizes, crop: true, routes: { ...routes, ...more }, open: birth, arg: { at, shell, talk } });
// No hub yet: its computer stands switched off again, says why, and only now can the stage be closed.
const OFFLINE = { '/api/bit/hatch': { ok: false, error: 'waiting' } };

export const bitBirthScenes = {
  'bit-birth': scene(-1, ['desk', 'phone', 'edge']),
  'bit-birth-play': scene(0),
  'bit-birth-boot': scene(1500),
  'bit-birth-flash': scene(2400),
  'bit-birth-change': scene(2750),
  'bit-birth-hello': scene(4600, ['desk', 'phone', 'edge']),
  'bit-birth-name': scene(4600, ['desk', 'phone', 'edge'], {}, false, 'name'),
  'bit-birth-bar': scene(4600, ['desk', 'phone', 'edge'], {}, false, 'bar'),
  'bit-birth-desk': scene(4600, ['desk', 'edge', 'phone'], {}, true, 'desk'),
  'bit-birth-how': scene(4600, ['desk', 'edge'], {}, true, 'how'),
  'bit-birth-offline': scene(3400, ['desk', 'phone'], OFFLINE),
};
