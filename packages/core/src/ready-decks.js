;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.readyDecks = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* Decks made and ready to press: the "Ready-made Decks" window of the Deck widget
   * (js/deck/ready-made.js) and the Deck of a starter page (js/starter-presets/starter-page.js).
   * Plain data and pure rules.
   *
   * `large` are the live keys that stand in front when the tile has room for them; `keys` the one-tap
   * keys around them, in the order they are worth a place. `in` names the live card (or the large
   * slider) that already does the same: the small one goes when that is there. `app` is a sign of the apps found on this PC
   * (starter-presets.js SIGNS): without that app the key is left out. Every action is a real Deck
   * action that DeckActions re-checks before it is saved. Titles are i18n keys, `en` what a language
   * without them shows. */

  // Each family has its colour, so a key is found by colour before its word is read. `state` is read
  // from the PC, not from the last tap, and `on` is the face while it holds: a muted mic turns red
  // and breathes (and, with Xenon's lighting on, so do the PC's lights), a recording pulses.
  const HUE = Object.freeze({
    voice: '#22c55e', discord: '#5865f2', capture: '#a855f7', rec: '#f43f5e', music: '#1db954',
    sound: '#3b82f6', pc: '#f59e0b', lock: '#64748b', twitch: '#9146ff', bit: '#10b981', time: '#f59e0b', day: '#4f7cff',
  });
  const MUTED = '#ef4444';
  const MUTED_LIGHT = Object.freeze({ when: 'state', color: '#ff2020', style: 'breathing' });
  const LOOK = Object.freeze({ capStyle: 'studio', plate: 'studio', litRing: false });
  const OFF_AIR = Object.freeze({ source: 'obsStreaming', not: true });
  const ON_AIR = Object.freeze({ source: 'obsStreaming' });

  const KEY = Object.freeze({
    player: { title: 'deck_show_music', en: 'Music', icon: 'music', hue: 'music', show: 'music', w: 2, h: 2, action: { type: 'media', cmd: 'playpause' } },
    song: { title: 'deck_show_music', en: 'Music', icon: 'music', hue: 'music', show: 'music', w: 2, action: { type: 'media', cmd: 'playpause' } },
    pc: { title: 'deck_show_pc', en: 'PC readings', icon: 'gauge', show: 'pc', w: 2 },
    call: { title: 'deck_show_discord', en: 'Discord call', icon: 'headset', hue: 'discord', app: 'discord', show: 'discord', w: 2, action: { type: 'discordMute', mode: 'toggle' } },
    mic: { title: 'starter_deck_mic', en: 'Mute mic', icon: 'mic', hue: 'voice', action: { type: 'micMute', mode: 'toggle' },
      state: 'micMuted', on: { icon: 'micOff', label: ['starter_deck_mic_off', 'Mic off'], hue: MUTED, anim: 'breathe' }, light: MUTED_LIGHT },
    callMic: { title: 'starter_deck_dc_mute', en: 'Discord mic', icon: 'mic', hue: 'discord', app: 'discord', in: 'discord', action: { type: 'discordMute', mode: 'toggle' },
      state: 'discordMuted', on: { icon: 'micOff', label: ['starter_deck_mic_off', 'Mic off'], hue: MUTED } },
    deafen: { title: 'starter_deck_dc_deafen', en: 'Deafen', icon: 'headset', hue: 'discord', app: 'discord', action: { type: 'discordDeafen', mode: 'toggle' },
      state: 'discordDeafened', on: { label: ['starter_deck_deafened', 'Deafened'], hue: MUTED } },
    clip: { title: 'starter_deck_clip', en: 'Save clip', icon: 'replay', hue: 'capture', action: { type: 'replay', mode: 'save' }, press: 'flash', state: 'replayOn', on: {} },
    record: { title: 'starter_deck_record', en: 'Record', icon: 'record', hue: 'rec', action: { type: 'record', target: 'screen', mode: 'toggle' },
      state: 'recordingOn', on: { icon: 'stop', label: ['starter_deck_recording', 'Recording'], anim: 'pulse' } },
    shot: { title: 'starter_deck_shot', en: 'Screenshot', icon: 'screenshot', hue: 'capture', action: { type: 'screenshot', target: 'screen', mode: 'take' }, press: 'flash' },
    captures: { title: 'starter_deck_captures', en: 'Captures', icon: 'image', hue: 'capture', action: { type: 'gallery' } },
    perf: { title: 'starter_deck_perf', en: 'Performance', icon: 'bolt', hue: 'pc', action: { type: 'perfMode', mode: 'toggle' } },
    stutter: { title: 'starter_deck_stutter', en: 'Find stutter', icon: 'search', hue: 'pc', action: { type: 'stutterWhy' } },
    play: { title: 'starter_deck_play', en: 'Play/Pause', icon: 'play', hue: 'music', in: 'music', action: { type: 'media', cmd: 'playpause' },
      state: 'mediaPlaying', on: { icon: 'pause', label: ['starter_deck_pause', 'Pause'] } },
    next: { title: 'starter_deck_next', en: 'Next track', icon: 'next', hue: 'music', in: 'music', action: { type: 'media', cmd: 'next' } },
    prev: { title: 'starter_deck_prev', en: 'Previous track', icon: 'prev', hue: 'music', in: 'music', action: { type: 'media', cmd: 'previous' } },
    mute: { title: 'starter_deck_mute', en: 'Mute sound', icon: 'volOff', hue: 'sound', action: { type: 'volume', mode: 'mute' },
      state: 'speakerMuted', on: { label: ['starter_deck_muted', 'Muted'], hue: MUTED } },
    mixer: { title: 'starter_deck_mixer', en: 'Mixer', icon: 'music', hue: 'sound', action: { type: 'appMixer' } },
    volume: { title: 'starter_deck_volume', en: 'Volume', icon: 'volUp', hue: 'sound', w: 2, slider: { target: 'volume', orient: 'h' } },
    volup: { title: 'starter_deck_volup', en: 'Volume up', icon: 'volUp', hue: 'sound', in: 'volume', action: { type: 'volume', mode: 'up' } },
    bench: { title: 'starter_deck_bench', en: 'Benchmark', icon: 'gauge', hue: 'pc', action: { type: 'benchmark', mode: 'toggle' },
      state: 'benchmarkRunning', on: { icon: 'stop', label: ['starter_deck_measuring', 'Measuring'], anim: 'pulse' } },
    mark: { title: 'starter_deck_mark', en: 'Mark moment', icon: 'star', hue: 'capture', action: { type: 'captureMarker' }, press: 'flash' },
    lock: { title: 'starter_deck_lock', en: 'Lock PC', icon: 'lock', hue: 'lock', action: { type: 'lockWorkstation' } },
    // One key for the whole stream: it starts it when off air and ends it when live, at a second tap.
    air: { title: 'starter_deck_live', en: 'Go live', icon: 'broadcast', hue: 'rec', show: 'obs', w: 2, h: 2, confirm: true,
      steps: [{ action: { type: 'obsStream', mode: 'start' }, when: OFF_AIR }, { action: { type: 'obsStream', mode: 'stop' }, when: ON_AIR }] },
    airSmall: { title: 'starter_deck_live', en: 'Go live', icon: 'broadcast', hue: 'rec', in: 'obs', confirm: true,
      steps: [{ action: { type: 'obsStream', mode: 'start' }, when: OFF_AIR }, { action: { type: 'obsStream', mode: 'stop' }, when: ON_AIR }],
      state: 'obsStreaming', on: { label: ['deck_card_live', 'LIVE'], anim: 'pulse' } },
    scene: { title: 'starter_deck_scene', en: 'Next scene', icon: 'next', hue: 'day', action: { type: 'obsSceneNext' } },
    obsRecord: { title: 'starter_deck_record', en: 'Record', icon: 'record', hue: 'rec', action: { type: 'obsRecord', mode: 'toggle' },
      state: 'obsRecording', on: { icon: 'stop', label: ['starter_deck_recording', 'Recording'], anim: 'pulse' } },
    twitchClip: { title: 'starter_deck_tw_clip', en: 'Twitch clip', icon: 'video', hue: 'twitch', action: { type: 'twitchClip' }, press: 'flash' },
    twitchMark: { title: 'starter_deck_tw_mark', en: 'Stream marker', icon: 'star', hue: 'twitch', action: { type: 'twitchMarker', description: '' }, press: 'flash' },
    clock: { title: 'deck_show_clock', en: 'Clock', icon: 'timelapse', show: 'clock', w: 2 },
    weather: { title: 'deck_show_weather', en: 'Weather', icon: 'cloud', show: 'weather', w: 2 },
    agenda: { title: 'deck_show_agenda', en: 'Next events', icon: 'check', hue: 'day', show: 'agenda', w: 2 },
    bit: { title: 'starter_deck_bit', en: 'Ask Bit', icon: 'chat', hue: 'bit', action: { type: 'ai', mode: 'open', prompt: '' } },
    focus: { title: 'starter_deck_focus', en: 'Focus 25 min', icon: 'timelapse', hue: 'time', action: { type: 'timerStart', minutes: '25' }, named: 'label' },
    like: { title: 'starter_deck_like', en: 'Like', icon: 'heart', hue: 'music', action: { type: 'spotifyLike', mode: 'toggle' }, press: 'flash' },
    shuffle: { title: 'starter_deck_shuffle', en: 'Shuffle', icon: 'refresh', hue: 'music', action: { type: 'spotifyShuffle', mode: 'toggle' } },
  });

  const deck = (profile, cols, rows, large, keys) => Object.freeze({ profile, cols, rows, look: LOOK, large: Object.freeze(large), keys: Object.freeze(keys) });
  const DECKS = Object.freeze({
    gaming: deck('Gaming', 4, 2, ['player', 'pc', 'call'],
      ['mic', 'callMic', 'deafen', 'clip', 'record', 'shot', 'perf', 'stutter', 'play', 'next', 'mute', 'mixer', 'bench', 'mark', 'prev', 'volup', 'lock']),
    streaming: deck('Streaming', 4, 2, ['air', 'song', 'call'],
      ['airSmall', 'mic', 'scene', 'obsRecord', 'twitchClip', 'twitchMark', 'mute', 'clip', 'callMic', 'deafen', 'mixer', 'play', 'next', 'shot', 'bit', 'lock']),
    desk: deck('Desk', 4, 2, ['clock', 'agenda', 'weather', 'player'],
      ['bit', 'focus', 'mic', 'shot', 'captures', 'mute', 'lock', 'play', 'next', 'mixer', 'record', 'prev', 'volup']),
    music: deck('Music', 4, 2, ['player', 'volume', 'pc'],
      ['play', 'next', 'prev', 'like', 'shuffle', 'mute', 'volup', 'mixer', 'mic', 'bit', 'shot', 'lock']),
  });
  const IDS = Object.freeze(Object.keys(DECKS));

  // Fewer cells than this are all for one-tap keys. From here the live keys come in, in their order, while
  // they leave a third of the tile to the others.
  const LARGE_FROM = 9;
  const LARGE_SHARE = 2 / 3;

  const cellsOf = (keys) => keys.reduce((sum, k) => sum + (k.w || 1) * (k.h || 1), 0);

  // One key of the table as a raw Deck key, worded by `word(key, english)`.
  function rawKey(k, word) {
    const title = word(k.title, k.en);
    const key = { kind: k.slider ? 'slider' : 'action', title, icon: { type: 'builtin', value: k.icon } };
    if (k.hue) { key.bg = HUE[k.hue]; key.pressColor = HUE[k.hue]; }
    if (k.w > 1) key.w = k.w;
    if (k.h > 1) key.h = k.h;
    if (k.slider) return { ...key, slider: { ...k.slider } };
    key.press = k.press || 'glow';
    if (k.show) key.show = k.show;
    if (k.confirm) key.confirm = true;
    key.triggers = {};
    if (k.steps) key.triggers.tap = { steps: k.steps.map((s) => ({ action: { ...s.action }, delayMs: 0, when: { ...s.when } })) };
    else if (k.action) key.triggers.tap = { ...k.action, ...(k.named && { [k.named]: title }) };
    if (k.state) { key.state = { source: k.state }; key.stateStyle = litFace(k.on, word); }
    if (k.light) key.light = { ...k.light };
    return key;
  }

  // The face while the key's state is on: its own icon, word and colour if it has them, and a
  // motion when it says one.
  function litFace(on, word) {
    const face = {};
    if (on.icon) face.icon = { type: 'builtin', value: on.icon };
    if (on.label) face.label = word(on.label[0], on.label[1]);
    if (on.hue) face.color = on.hue;
    if (on.anim) face.anim = on.anim;
    return face;
  }

  /**
   * A Deck of the table for one tile of this PC.
   * `found`: the signs of the apps found; left out = offer them all. `runs`: whether this PC can run a
   * key. `room`: the tile at a large key; the table's grid without. `lay`: DeckKeySize.lay.
   * @param {string} id
   * @param {{ tr?: (key: string, english: string) => string, found?: string[], runs?: (key: object) => boolean, room?: { cols: number, rows: number }, lay: (keys: object[], cols: number, rows: number) => object[][] }} opts
   * @returns {{ profile: string, cols: number, rows: number, look: object, keys: object[] } | null}
   */
  function fill(id, { tr, found, runs, room, lay }) {
    const table = Object.hasOwn(DECKS, id) ? DECKS[id] : null;
    if (!table) return null;
    const word = (key, en) => String((typeof tr === 'function' && tr(key, en)) || en).slice(0, 40);
    const here = (names) => names.filter((n) => !KEY[n].app || !found || found.includes(KEY[n].app))
      .map((name) => ({ name, key: rawKey(KEY[name], word) })).filter(({ key }) => !runs || runs(key));
    const tile = room || { cols: table.cols, rows: table.rows };
    const cells = tile.cols * tile.rows;
    const large = [];
    for (const live of cells >= LARGE_FROM && Math.min(tile.cols, tile.rows) > 1 ? here(table.large) : []) {
      if (cellsOf([...large, live].map(({ key }) => key)) <= cells * LARGE_SHARE) large.push(live);
    }
    const small = here(table.keys).filter(({ name }) => !large.some((l) => (KEY[l.name].show || l.name) === KEY[name].in));
    const all = [...large, ...small].map(({ key }) => key);
    if (!all.length) return null;
    const { cols, rows } = grid(tile, cellsOf(all));
    const shown = new Set(lay(all, cols, rows)[0]);
    return { profile: word('deck_ready_' + id, table.profile), cols, rows, look: { ...table.look }, keys: all.filter((key) => shown.has(key)) };
  }

  // The grid for `n` cells of keys in a tile that holds `room` ({cols, rows} at a large key): every
  // slot filled, never an empty one. With fewer keys than room, the grid whose keys (now larger, and
  // square) cover the most of the tile, weighed by how many they are.
  function grid(room, n) {
    const most = Math.max(1, Math.floor(Number(n) || 0));
    const cols = Math.max(1, Math.min(8, Math.floor(Number(room?.cols) || 1)));
    const rows = Math.max(1, Math.min(8, Math.floor(Number(room?.rows) || 1)));
    if (cols * rows <= most) return { cols, rows };
    // How much of the tile the keys cover, times how many there are; then more keys; then shape.
    const rank = (c, r) => [((c * r) ** 2 * Math.min(cols / c, rows / r) ** 2) / (cols * rows), c * r, -Math.abs(Math.log((c / r) / (cols / rows)))];
    const beats = (a, b) => {
      for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] > b[i];
      return false;
    };
    let best = { cols: 1, rows: 1 };
    for (let r = 1; r <= rows; r += 1) {
      for (let c = 1; c <= cols && c * r <= most; c += 1) if (beats(rank(c, r), rank(best.cols, best.rows))) best = { cols: c, rows: r };
    }
    return best;
  }

  return Object.freeze({ IDS, DECKS, fill, grid });
});
