// The keys tools/fit-check/deck-keys.mjs draws: one of every kind a person can make, with the longest
// words and the busiest look it allows, and the two boards that hold all sixteen sizes of a key.

import { dataUri, skyIslands } from '../tile-previews/art.mjs';
import { deckData } from '../deck-shots/decks.mjs';

export const picture = dataUri(skyIslands({}));
const LONG = 'Start the evening stream';

const key = (title, icon, more = {}) => ({ kind: 'action', title, icon: { type: 'builtin', value: icon }, bg: '#4f8cff', triggers: { tap: { type: 'lockPc' } }, ...more });
const tap = (action, more = {}) => ({ triggers: { tap: action }, ...more });
const shows = (show, title, icon, more = {}) => key(title, icon, { show, triggers: {}, bg: '', ...more });
const slider = (title, icon, target, orient, more = {}) => ({ kind: 'slider', title, icon: { type: 'builtin', value: icon }, bg: '#14b8a6', slider: { target, orient, ...more } });
const lit = { state: { source: 'replayOn' } };

export const KEYS = {
  // Cards: what a key shows when it is large, or when it is asked to.
  music: key('Spotify', 'music', { bg: '#1db954', show: 'music', ...tap({ type: 'media', cmd: 'playpause' }) }),
  obs: key('Go live', 'broadcast', { bg: '#e0233a', show: 'obs', ...tap({ type: 'obsStream', mode: 'toggle' }) }),
  discord: key('Discord', 'headset', { bg: '#5865f2', show: 'discord', ...tap({ type: 'discordMute', mode: 'toggle' }) }),
  home: key('Desk lamp', 'brightness', { bg: '#f0b43c', show: 'home', ...tap({ type: 'haToggle', entity: 'light.desk' }), state: { source: 'haEntity', entity: 'light.desk' } }),
  timer: key('Timer', 'timelapse', { show: 'timer', bg: '#f97316' }),
  claude: key('Claude Code', 'chat', { show: 'claude', bg: '#d97757' }),
  pc: shows('pc', 'PC', 'gauge'),
  clock: shows('clock', 'Clock', 'timelapse'),
  weather: shows('weather', 'Weather', 'sun'),
  agenda: shows('agenda', 'Agenda', 'folder'),
  // Plain keys: an icon and a name, in every way they can be dressed.
  plain: key('Mute mic', 'mic', { bg: '#e5484d' }),
  bare: key('Lock PC', 'lock', { bg: '' }),
  long: key(LONG, 'broadcast'),
  longLarge: key(LONG, 'broadcast', { labelSize: 'lg', labelBold: true, iconSize: 'lg' }),
  small: key('Mail', 'mail', { labelSize: 'sm', iconSize: 'sm' }),
  top: key('Captures', 'folder', { labelPos: 'top', bg: '#eab308' }),
  hidden: key('Browser', 'globe', { labelPos: 'hidden' }),
  nameless: key('', 'star', { bg: '#f0b43c' }),
  gradient: key('Night mode', 'moon', { bg: '#6366f1', bg2: '#ec4899', bgDir: 'r', anim: 'breathe' }),
  painted: key('Games', 'gamepad', { iconColor: '#ffe08a', labelColor: '#ffe08a', bg: '#1f2937' }),
  backdrop: key('Sky Harbor', 'gamepad', { bgImage: { value: picture, dim: 35, blur: 0 } }),
  blurred: key('Sky Harbor', 'gamepad', { bgImage: { value: picture, dim: 10, blur: 12 } }),
  cover: key('Sky Harbor', '', { icon: { type: 'image', value: picture, fit: 'cover' } }),
  contain: key('Sky Harbor', '', { icon: { type: 'image', value: picture, fit: 'contain' } }),
  tiny: key('Sky Harbor', '', { icon: { type: 'image', value: picture, fit: 'small' } }),
  letters: key('Cheer', '', { icon: { type: 'emoji', value: 'GG' } }),
  // Keys that follow something.
  on: key('Save replay', 'replay', { bg: '#8b5cf6', ...lit }),
  onFace: key('Camera', 'camera', { ...lit, stateStyle: { label: 'Camera is on', color: '#22c55e', icon: { type: 'builtin', value: 'video' }, ring: true, anim: 'pulse' } }),
  sensor: key('Graphics', 'gauge', { show: 'none', live: { source: 'sensor', name: 'gpuTemp' }, bg: '#10b981' }),
  liveTimer: key('Pizza', 'timelapse', { show: 'none', live: { source: 'timer' }, bg: '#f97316' }),
  cycle: key('Scene', 'image', { mode: 'cycle', cycle: [{ label: 'Camera', color: '#ec4899' }, { label: 'Break', color: '#22c55e' }], triggers: { tap: { type: 'lockPc' }, cycle1: { type: 'lockPc' }, cycle2: { type: 'lockPc' } } }),
  gestures: key('Desktop', 'computer', { triggers: { tap: { type: 'lockPc' }, double: { type: 'lockPc' }, hold: { type: 'lockPc' } } }),
  folder: { kind: 'folder', title: 'Streaming', icon: { type: 'builtin', value: 'folder' }, bg: '#0ea5e9', folder: { pages: [{ keys: [] }] } },
  faderAcross: slider('Volume', 'volUp', 'volume', 'h'),
  faderUp: slider('Volume', 'volUp', 'volume', 'v'),
  faderLong: slider('Microphone in Discord', 'mic', 'discordInput', 'h'),
  faderLongUp: slider('Microphone in Discord', 'mic', 'discordInput', 'v'),
};

// Eight by eight, every size once: [x, y, w, h].
export const BOARDS = {
  a: [[0, 0, 4, 4], [4, 0, 3, 4], [7, 0, 1, 4], [0, 4, 4, 3], [4, 4, 3, 3], [7, 4, 1, 3], [0, 7, 4, 1], [4, 7, 3, 1], [7, 7, 1, 1]],
  b: [[0, 0, 4, 2], [4, 0, 2, 4], [6, 0, 2, 3], [0, 2, 3, 2], [3, 2, 1, 2], [0, 4, 2, 2], [2, 4, 2, 1], [2, 5, 1, 1], [6, 3, 2, 1]],
};
const SIDE = 8;

/** A Deck with one kind of key at the sizes of a board. */
export function boardOf(kind, board, look = {}) {
  const keys = new Array(SIDE * SIDE).fill(null);
  BOARDS[board].forEach(([x, y, w, h], i) => { keys[y * SIDE + x] = { ...KEYS[kind], id: `k${i}`, w, h }; });
  return {
    version: 1, cols: SIDE, rows: SIDE, keySize: 'md', autoFit: false, showMedia: false, capStyle: 'studio', keyShape: 'rounded', plate: 'studio',
    transparency: 0, wellImage: null, mediaStyle: null, activeProfile: 'p1', autoSwitch: { enabled: false, revert: 'default', rules: [] }, ...look,
    profiles: [{ id: 'p1', name: kind, cols: SIDE, rows: SIDE, root: { pages: [{ keys }] } }],
  };
}

/** Everything the keys show, invented, in the shape of tools/tile-previews/fixtures.mjs. */
export function boardData() {
  const data = deckData('game');
  data.answers['/deck-config'].configs.deck = boardOf('plain', 'a');
  data.events.ha_states.states['light.desk'].attributes = { friendly_name: 'Desk lamp', brightness: 166 };
  return data;
}
