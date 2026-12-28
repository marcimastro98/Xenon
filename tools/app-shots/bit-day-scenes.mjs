// The one thing Bit tells a day (server/bit-daily/): the line beside Bit by the clock (js/bit-companion/day-line.js),
// its row in the pocket for each kind of thing, done, with the pictures it found and under a more pressing sign (pocket-now.js), what the pocket
// says on Bit's first day, the disk screen its button opens in a window (js/disk-widget/disk-window.js), and its
// switch in Bit's room. scenes.mjs spreads these in. Run inside the page, so it takes its options as the scene's
// `arg`; SHOT_LOOK=liquid|light|sky picks the look. Every value is made up.
/* global BitApp, BitDay, BitSignals, BitCompanion, DashboardOpen, hubSettings, setAppearance, applyHubSettings, updateTopbarStyle */

const LOOK = process.env.SHOT_LOOK || '';
const HOUR = 3600 * 1000;
const midnight = () => new Date().setHours(24, 0, 0, 0);

const KINDS = {
  games: { vars: { minutes: 552, since: false, nights: 3, diff: 130 } },
  more: { kind: 'games', vars: { minutes: 720, since: false, nights: 0, diff: 190 } },
  code: { vars: { minutes: 1330, since: true, diff: 0 } },
  pc: { vars: { minutes: 1860, since: false } },
  hot: { vars: { part: 'gpu', temp: 84, diff: 12 } },
  fps: { vars: { game: 'StarHarbor.exe', fps: 92, pct: -18 } },
  space: { vars: { bytes: 38 * 1024 ** 3 }, can: 'disk' },
  full: { vars: { days: 23, drive: 'C:' }, can: 'disk' },
  memory: { vars: { app: 'chrome', mb: 5320, pct: 33 } },
  quiet: { vars: {}, can: 'quiet' },
  unplayed: { vars: { count: 7, game: 'Paper Lantern' }, can: 'play' },
  forgotten: { vars: { game: 'Copper Tide: The Long Way Home', days: 420, bytes: 61 * 1024 ** 3 }, can: 'play' },
  back: { vars: { years: 1, game: 'Night Harbor', shots: true }, can: 'look' },
  oldest: { vars: { year: 2009 }, can: 'reveal' },
  met: { vars: { days: 1204 } },
};
const today = (id, more = {}) => ({ day: '2026-12-28', kind: id, can: '', open: false, did: false, undo: false, until: midnight(), ...KINDS[id], ...more });

const bit = (born) => ({
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, setup: true, met: true, daily: true, desk: 'off', deskScreens: [], keys: [] },
  seed: '0123456789abcdef', number: 1284, local: false, born: new Date(born).toISOString(), name: 'Nova', worn: [], owned: [], days: 9, traits: [], items: [],
});
const KEYS = [['timer', 'timer', 'mybit_pocket_timer'], ['mic', 'mic', 'deck_act_micMute'], ['shot', 'camera', 'xmenu_shot'], ['dnd', 'moon', 'deck_act_dnd']]
  .map(([id, icon, label]) => ({ id, icon, label, act: { run: { type: id } } }));

// The page's side of a scene: `open` is what to show.
async function show({ open, look, sign, comes }) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (ready) => { for (let i = 0; i < 60 && !ready(); i++) await pause(100); };
  if (look === 'light') setAppearance('light');
  if (look === 'liquid') { hubSettings.styleMode = 'liquid'; applyHubSettings(); }
  await until(() => BitApp.state() && window.BitDay);
  updateTopbarStyle('minimal');
  if (open === 'line') { BitDay.heard(comes); await until(() => document.querySelector('.bitd')); await pause(600); return 'body'; }
  if (open === 'disk') { DashboardOpen.run({ open: 'disk' }); await pause(1500); return 'body'; }
  if (open === 'room') {
    window.BitSheet.open();
    await until(() => document.querySelector('.broom-top .broom-icon'));
    document.querySelector('.broom-top .broom-icon').click();
    await pause(800);
    document.querySelector('.bitc-prefs').scrollIntoView();
    await pause(400);
    return 'body';
  }
  if (sign) BitSignals.heard('timer_done', { label: 'Tea' });
  await pause(300);
  document.querySelector('.bitd-close')?.click();
  BitCompanion.pocket({ anchor: BitCompanion.spots().chip });
  await until(() => document.querySelector('.bitp-key'));
  if (open === 'over') {
    document.querySelector('.bitp-ask-field').value = t('bitday_safe');
    document.querySelector('.bitp-ask').requestSubmit();
    await until(() => document.querySelector('.bitp-choices'));
    await pause(300);
  }
  if (open === 'press') { document.querySelector('.bitp-now.is-day .bitp-btn').click(); await pause(500); }
  return '.bitp-card';
}

const scene = (id, { told = today(id), did = { ok: true, first: false }, born = Date.now() - 9 * 24 * HOUR, arg = {}, routes = {}, ...rest } = {}) => ({
  sizes: ['desk', 'phone'], crop: true,
  routes: {
    '/api/bit': { bit: bit(born) }, '/api/bit/pocket': { ok: true, usual: KEYS.map((k) => k.id), choices: KEYS },
    '/api/bit/day': { ok: true, today: told }, '/api/bit/day/did': did, ...routes,
  },
  open: show, arg: { open: 'pocket', look: LOOK, ...arg }, ...rest,
});
const PICTURES = ['3b5b6e', '8a5a44', '4d6b4a', '6a4d73'];
const picture = (url) => { const c = PICTURES[Number(url.slice(-1)) % PICTURES.length]; return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#${c}"/><path d="M0 130 90 60l70 60 60-40 100 60v40H0z" fill="#0006"/></svg>`; };
const found = { ok: true, pics: ['p0', 'p1', 'p2', 'p3'], today: today('back', { open: true }) };
const line = (id) => scene(id, { told: null, did: { ok: true, first: true }, arg: { open: 'line', comes: today(id) }, crop: false, sizes: ['desk', 'phone', 'edge'] });
const pressed = (id) => scene(id, { told: today(id, { open: true }), did: { ok: true, today: today(id, { did: true, undo: id === 'quiet', open: true }) }, arg: { open: 'press' } });

const GB = 1024 ** 3;
const DISK = {
  '/disk/status': {
    ok: true, helper: true, index: { on: true, ready: true, building: false }, scan: null, clean: null,
    roots: [{ i: 0, path: 'C:\\', drive: 'C:', label: 'System', model: '', fileSystem: 'NTFS', volume: { total: 953 * GB, free: 121 * GB } }], driveDetails: [], drives: ['C'],
  },
  '/disk/overview?**': {
    ok: true, i: 0, root: 'C:\\', rootId: 'r', scannedAt: Date.now() - 4 * 60000, total: 832 * GB, volume: { total: 953 * GB, free: 121 * GB },
    kinds: [], tree: [], topFiles: [], topFolders: [], insights: {},
    categories: { temp: { bytes: 21 * GB, count: 8400, items: [] }, browserCache: { bytes: 17 * GB, count: 12000, items: [] } },
  },
};

export const bitDayScenes = {
  'bit-day-line': line('games'),
  'bit-day-line-short': line('oldest'),
  ...Object.fromEntries(Object.keys(KINDS).map((id) => [`bit-day-${id}`, scene(id)])),
  'bit-day-play-done': pressed('unplayed'),
  'bit-day-pictures': scene('back', { told: today('back', { open: true }), did: found, arg: { open: 'press' }, routes: { '/search/thumb?**': picture } }),
  'bit-day-quiet-done': pressed('quiet'),
  'bit-day-under-a-sign': scene('space', { arg: { sign: true } }),
  'bit-day-first': scene('games', { told: null, born: Date.now() }),
  'bit-day-disk': scene('space', { arg: { open: 'disk' }, routes: DISK, crop: false, sizes: ['desk', 'phone', 'edge'] }),
  // The free week is over: what Bit answers to a question asked here.
  'bit-day-over': scene('space', { arg: { open: 'over' }, routes: { '/api/ai/xenon/balance': { ok: false, error: 'no_code', trialEnded: true } } }),
  'bit-day-room': scene('games', { arg: { open: 'room' }, crop: false }),
};
