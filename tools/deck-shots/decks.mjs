// The Decks our pictures show, and the invented data that fills their live keys. Nothing here is real:
// no people, channels, songs or anything read from a PC.

import { dataUri, portrait, skyIslands } from '../tile-previews/art.mjs';
import { bit as inventedBit } from '../tile-previews/fixtures-pc.mjs';

const key = (id, title, icon, bg, action, extra = {}) => ({
  id, kind: 'action', title, icon: { type: 'builtin', value: icon }, ...(bg ? { bg } : {}), labelPos: 'bottom',
  triggers: action ? { tap: action } : {}, ...extra,
});
const big = (w, h, k) => ({ ...k, ...(w > 1 ? { w } : {}), ...(h > 1 ? { h } : {}) });
const on = (source, more) => ({ state: { source, ...more } });

const music = key('music', 'Spotify', 'music', '#1db954', { type: 'media', cmd: 'playpause' });
const obs = key('obs', 'Go live', 'broadcast', '#e0233a', { type: 'obsStream', mode: 'toggle' });
const call = key('call', 'Discord', 'headset', '#5865f2', { type: 'discordMute', mode: 'toggle' });
const pc = key('pc', 'PC', 'gauge', '', null, { show: 'pc' });
const weather = key('sky', 'Weather', 'sun', '', null, { show: 'weather' });
const agenda = key('day', 'Agenda', 'folder', '#4f7cff', null, { show: 'agenda' });
const clock = key('now', 'Clock', 'timelapse', '', null, { show: 'clock' });
const desk = key('desk', 'Desk lamp', 'brightness', '#f0b43c', { type: 'haToggle', entity: 'light.desk' }, on('haEntity', { entity: 'light.desk' }));
const mic = key('mic', 'Mute mic', 'mic', '#e5484d', { type: 'micMute', mode: 'toggle' });
const replay = key('replay', 'Save replay', 'replay', '#8b5cf6', { type: 'replay' }, on('replayOn'));
const shot = key('shot', 'Screenshot', 'screenshot', '#3b82f6', { type: 'screenshot' });
const rec = key('rec', 'Record', 'record', '#e5484d', { type: 'record' });
const lock = key('lock', 'Lock PC', 'lock', '#64748b', { type: 'lockPc' });
const bit = key('bit', 'Ask Bit', 'chat', '#10b981', { type: 'ai' });
const files = key('files', 'Captures', 'folder', '#eab308', { type: 'captureGallery' });
const night = key('night', 'Night mode', 'moon', '#6366f1', { type: 'lightingEffect' });
const volume = { id: 'vol', kind: 'slider', title: 'Volume', icon: { type: 'builtin', value: 'volUp' }, bg: '#14b8a6', slider: { target: 'volume', orient: 'h' } };

// rows of cells; a large key sits in its top left one, the rest it covers are null
const page = (cols, rows, placed) => {
  const keys = new Array(cols * rows).fill(null);
  for (const [x, y, k] of placed) keys[y * cols + x] = k;
  return keys;
};
const OTHERS = ['Game', 'Stream', 'Desk'];   // the profiles beside the one shown

/** A saved Deck with one page of keys. */
export const deckOf = (name, cols, rows, keys, look = {}) => ({
  version: 1, cols, rows, keySize: 'md', autoFit: false, showMedia: true, capStyle: 'studio', keyShape: 'rounded', plate: 'studio',
  transparency: 0, wellImage: null, mediaStyle: null, activeProfile: 'p1', autoSwitch: { enabled: false, revert: 'default', rules: [] }, ...look,
  profiles: [name, ...OTHERS.filter((other) => other !== name)].map((title, i) => ({ id: `p${i + 1}`, name: title, cols, rows, root: { pages: [{ keys: i ? [] : keys }] } })),
});

export const DECKS = {
  game: () => deckOf('Game', 8, 3, page(8, 3, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 2, obs)], [4, 0, big(2, 1, pc)], [6, 0, big(2, 2, call)], [4, 1, big(2, 1, weather)],
    [0, 2, mic], [1, 2, replay], [2, 2, shot], [3, 2, rec], [4, 2, big(2, 1, volume)], [6, 2, big(2, 1, desk)],
  ])),
  square: () => deckOf('Game', 4, 4, page(4, 4, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 1, pc)], [2, 1, big(2, 1, agenda)],
    [0, 2, mic], [1, 2, replay], [2, 2, big(2, 2, call)], [0, 3, big(2, 1, desk)],
  ])),
  // One for each screen of the site's scenes (tools/site-shots/scenes.mjs), at the shape its tile has there.
  edge: () => deckOf('Game', 4, 6, page(4, 6, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 1, pc)], [2, 1, replay], [3, 1, shot], [0, 2, big(2, 2, obs)], [2, 2, big(2, 2, call)],
    [0, 4, mic], [1, 4, rec], [2, 4, big(2, 1, desk)], [0, 5, big(2, 1, volume)], [2, 5, bit], [3, 5, lock],
  ]), { plate: 'theme' }),   // the scenes that wear a theme show it on the Deck too
  vertical: () => deckOf('Game', 4, 7, page(4, 7, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 2, obs)], [0, 2, big(2, 1, pc)], [2, 2, replay], [3, 2, shot], [0, 3, mic], [1, 3, rec],
    [2, 3, big(2, 2, call)], [0, 4, big(2, 1, desk)], [0, 5, big(4, 1, volume)], [0, 6, bit], [1, 6, files], [2, 6, night], [3, 6, lock],
  ])),
  tablet: () => deckOf('Game', 5, 4, page(5, 4, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 2, obs)], [4, 0, mic], [4, 1, replay], [0, 2, big(2, 1, pc)], [2, 2, shot], [3, 2, rec], [4, 2, bit],
    [0, 3, big(3, 1, volume)], [3, 3, files], [4, 3, lock],
  ])),
  phone: () => deckOf('Game', 4, 3, page(4, 3, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 1, pc)], [2, 1, mic], [3, 1, replay], [0, 2, shot], [1, 2, bit], [2, 2, big(2, 1, volume)],
  ])),
  tile: () => deckOf('Game', 6, 4, page(6, 4, [
    [0, 0, big(2, 2, music)], [2, 0, big(2, 2, obs)], [4, 0, big(2, 2, call)],
    [0, 2, big(2, 1, pc)], [2, 2, mic], [3, 2, replay], [4, 2, shot], [5, 2, rec],
    [0, 3, big(2, 1, volume)], [2, 3, big(2, 1, desk)], [4, 3, bit], [5, 3, lock],
  ]), { showMedia: false }),
  day: () => deckOf('Desk', 6, 3, page(6, 3, [
    [0, 0, big(2, 1, clock)], [0, 1, big(2, 2, agenda)], [2, 0, big(2, 2, weather)], [4, 0, big(2, 2, music)],
    [2, 2, bit], [3, 2, files], [4, 2, night], [5, 2, lock],
  ])),
  fresh: () => deckOf('Keys', 5, 3, page(5, 3, [[0, 0, mic]]), { plate: 'theme' }),
  empty: () => deckOf('Deck', 5, 3, page(5, 3, []), { plate: 'theme' }),
  small: () => deckOf('Keys', 4, 3, [mic, replay, shot, rec, bit, files, night, lock, desk, call, music, obs]),
};

const face = (wall, skin, hair, shirt) => dataUri(portrait({ wall, skin, hair, shirt }));
const people = () => [
  { id: 'u1', name: 'nova', speaking: true, avatar: face('#3d4f8a', '#d9a06b', '#2a1d1a', '#14161f') },
  { id: 'u2', name: 'kite', avatar: face('#7a3055', '#f0c39a', '#c26b2d', '#22304a') },
  { id: 'u3', name: 'ember', mute: true, avatar: face('#1f5a44', '#8a5a3c', '#14100e', '#d9a441') },
  { id: 'me', name: 'you', avatar: face('#a3552a', '#e8b48c', '#4a2c1f', '#1b2a3d') },
];

// The person's own Bit, there for the strip under the keys alone (js/deck/strip-bit.js).
function stripBit() {
  const { bit } = inventedBit(Date.now()).events;
  return { ...bit, everywhere: false, prefs: { ...bit.prefs, place: 'off' } };
}

/** Answers and live events for one of the Decks (its name, or a saved Deck), in the shape of tools/tile-previews/fixtures.mjs. */
export function deckData(which) {
  const ours = typeof which === 'string';   // a Deck handed over is a new install's, whose Bit is still an egg
  const saved = ours ? DECKS[which]() : which;
  const bit = ours ? stripBit() : null;
  return {
    answers: { '/deck-config': { configs: { deck: saved }, rev: 2, savedAt: null, instanceRevs: {}, presets: [], keyPresets: [] }, ...(bit && { '/api/bit': { ok: true, bit } }) },
    events: {
      ...(bit && { bit }),
      discord: { connected: true, login: 'you', voice: { ok: true, channel: { id: 'c1', name: 'Squad' }, members: people(), selfId: 'me', mute: false, deaf: false, inputVolume: 88, outputVolume: 100, features: {} } },
      obs: { obsScene: 'Gameplay', obsStreaming: true, obsRecording: true, obsMutes: {} },
      obs_preview: { scene: 'Gameplay', image: dataUri(skyIslands({})) },
      ha_states: { states: { 'light.desk': { state: 'on', brightness: 166 } } },
      replay: { on: true },
      claude: { live: { sessions: [{ id: 's1', state: 'running' }, { id: 's2', state: 'running' }], approvals: [], limits: { fiveHour: { pct: 42 }, sevenDay: { pct: 18 } } } },
    },
  };
}
