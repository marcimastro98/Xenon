;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.starterPresets = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  /* What a new install starts with, by what the person uses Xenon for. Plain data and pure
   * rules, read by the first run (js/usage-ask/preset-step.js), by the server that advises one
   * (server/starter-presets/) and by the tests, so the three can never disagree.
   *
   * A preset is content only: the first page's tiles and the first desktop widgets. It never
   * changes the look. Each stays small on purpose: three places on one row of the 24-column
   * grid, so it reads at a glance on any screen.
   *
   * page: places left to right. { widget } is one tile, { tabs } a tabbed tile; `or` is what
   * leads the place when this PC cannot show its first tab (what is left stays a tab behind it). `x`/`w` in grid columns; `y`/`h` default
   * to the full row. desk: the desktop widgets, in the order they are placed. deck: the keys a
   * Deck tile of the page starts with (see DECKS). */
  const ROW = 8;
  const IDS = Object.freeze(['essentials', 'gaming', 'work', 'streaming', 'monitoring']);
  // Product names: the same in every language.
  const NAMES = Object.freeze({
    essentials: 'Essentials', gaming: 'Gaming', work: 'Work', streaming: 'Streaming', monitoring: 'PC monitoring',
  });

  const PRESETS = Object.freeze({
    essentials: {
      page: [{ tabs: ['media', 'agenda'], x: 0, w: 8, byMedia: true }, { widget: 'chat', x: 8, w: 8 }, { widget: 'system', x: 16, w: 8 }],
      desk: ['weather', 'media', 'system'],
    },
    gaming: {
      page: [
        { widget: 'perf', x: 0, w: 8, h: 4 }, { widget: 'deck', x: 0, y: 4, w: 8, h: 4 },
        { tabs: ['media', 'discord'], x: 8, w: 8 }, { widget: 'chat', x: 16, w: 8 },
      ],
      desk: ['system', 'media'],
      hud: true,
      deck: 'gaming',
    },
    work: {
      page: [{ widget: 'calendar', x: 0, w: 8 }, { tabs: ['tasks', 'notes'], x: 8, w: 8 }, { widget: 'chat', x: 16, w: 8 }],
      desk: ['tasks', 'calendar', 'weather'],
    },
    // OBS always in sight while live; Bit's chat waits behind the stream's own chats.
    streaming: {
      page: [
        { widget: 'obs', x: 0, w: 10 }, { tabs: ['twitch', 'youtubelive', 'chat'], x: 10, w: 8 },
        { widget: 'audio', x: 18, w: 6, y: 0, h: 4 }, { widget: 'mic', x: 18, w: 6, y: 4, h: 4 },
      ],
      desk: ['media', 'system'],
    },
    monitoring: {
      page: [{ widget: 'system', x: 0, w: 8 }, { tabs: ['fans', 'power'], x: 8, w: 8, or: 'weather' }, { tabs: ['disk', 'chat'], x: 16, w: 8 }],
      // The numbers stay in sight; Bit's chat waits behind the disk, to ask what they mean.
      desk: ['system', 'weather'],
    },
  });

  // The keys a preset's Deck starts with: what is pressed in the middle of a game, one tap each.
  // Every action is a real Deck action that DeckActions re-checks before it is saved, and a key
  // this PC cannot run is left out when the Deck is filled (its `requires`). Titles are i18n keys,
  // `en` what a language without them shows.
  // Each family has its colours, so a key is found by colour before its word is read: voice
  // green, Discord's own blue, captures violet, recording red, music blue, the PC amber. `state`
  // is read from the PC, not from the last tap, and `on` is the face while it holds: a muted mic
  // turns red and breathes (and, with Xenon's lighting on, so do the PC's lights), a recording
  // pulses, Play becomes Pause.
  const HUE = Object.freeze({
    voice: ['#22c55e', '#15803d'], discord: ['#5865f2', '#3b44b5'], capture: ['#a855f7', '#6d28d9'],
    rec: ['#f43f5e', '#9f1239'], music: ['#3b82f6', '#1e40af'], pc: ['#f59e0b', '#b45309'], lock: ['#64748b', '#334155'],
  });
  const MUTED = Object.freeze(['#ef4444', '#991b1b']);
  const MUTED_LIGHT = Object.freeze({ when: 'state', color: '#ff2020', style: 'breathing' });
  const DECKS = Object.freeze({
    gaming: Object.freeze({
      profile: 'Gaming', cols: 4, rows: 2, look: Object.freeze({ capStyle: 'lcd', plate: 'glass', litRing: true }),
      keys: Object.freeze([
        { title: 'starter_deck_mic', en: 'Mute mic', icon: 'mic', hue: 'voice', action: { type: 'micMute', mode: 'toggle' },
          state: 'micMuted', on: { icon: 'micOff', label: ['starter_deck_mic_off', 'Mic off'], hue: MUTED, anim: 'breathe' }, light: MUTED_LIGHT },
        { title: 'starter_deck_dc_mute', en: 'Discord mic', icon: 'mic', hue: 'discord', app: 'discord', action: { type: 'discordMute', mode: 'toggle' },
          state: 'discordMuted', on: { icon: 'micOff', label: ['starter_deck_mic_off', 'Mic off'], hue: MUTED } },
        { title: 'starter_deck_dc_deafen', en: 'Deafen', icon: 'headset', hue: 'discord', app: 'discord', action: { type: 'discordDeafen', mode: 'toggle' },
          state: 'discordDeafened', on: { label: ['starter_deck_deafened', 'Deafened'], hue: MUTED } },
        { title: 'starter_deck_clip', en: 'Save clip', icon: 'replay', hue: 'capture', action: { type: 'replay', mode: 'save' }, press: 'flash', state: 'replayOn', on: {} },
        { title: 'starter_deck_record', en: 'Record', icon: 'record', hue: 'rec', action: { type: 'record', target: 'screen', mode: 'toggle' },
          state: 'recordingOn', on: { icon: 'stop', label: ['starter_deck_recording', 'Recording'], anim: 'pulse' } },
        { title: 'starter_deck_shot', en: 'Screenshot', icon: 'screenshot', hue: 'capture', action: { type: 'screenshot', target: 'screen', mode: 'take' }, press: 'flash' },
        { title: 'starter_deck_perf', en: 'Performance', icon: 'bolt', hue: 'pc', action: { type: 'perfMode', mode: 'toggle' } },
        { title: 'starter_deck_stutter', en: 'Find stutter', icon: 'search', hue: 'pc', action: { type: 'stutterWhy' } },
        { title: 'starter_deck_play', en: 'Play/Pause', icon: 'play', hue: 'music', action: { type: 'media', cmd: 'playpause' },
          state: 'mediaPlaying', on: { icon: 'pause', label: ['starter_deck_pause', 'Pause'] } },
        { title: 'starter_deck_next', en: 'Next track', icon: 'next', hue: 'music', action: { type: 'media', cmd: 'next' } },
        { title: 'starter_deck_mute', en: 'Mute sound', icon: 'volOff', hue: 'music', action: { type: 'volume', mode: 'mute' },
          state: 'speakerMuted', on: { label: ['starter_deck_muted', 'Muted'], hue: MUTED } },
        { title: 'starter_deck_mixer', en: 'Mixer', icon: 'music', hue: 'music', action: { type: 'appMixer' } },
        { title: 'starter_deck_bench', en: 'Benchmark', icon: 'gauge', hue: 'pc', action: { type: 'benchmark', mode: 'toggle' },
          state: 'benchmarkRunning', on: { icon: 'stop', label: ['starter_deck_measuring', 'Measuring'], anim: 'pulse' } },
        { title: 'starter_deck_mark', en: 'Mark moment', icon: 'star', hue: 'capture', action: { type: 'captureMarker' }, press: 'flash' },
        { title: 'starter_deck_prev', en: 'Previous track', icon: 'prev', hue: 'music', action: { type: 'media', cmd: 'previous' } },
        { title: 'starter_deck_volup', en: 'Volume up', icon: 'volUp', hue: 'music', action: { type: 'volume', mode: 'up' } },
        { title: 'starter_deck_lock', en: 'Lock PC', icon: 'lock', hue: 'lock', action: { type: 'lockWorkstation' } },
      ]),
    }),
  });

  // The Deck keys as raw Deck keys, in the order they are worth a place, titled in the person's
  // language by `tr(key, english)`. A key for an app this PC has not got (`app`, a sign of
  // `facts.found`) is left out. Actions are copies: the caller validates them and may change them.
  function deckKeys(id, tr, facts) {
    const deck = DECKS[id];
    if (!deck) return null;
    const say = typeof tr === 'function' ? tr : (k) => k;
    const found = cleanFacts(facts).found;
    const word = (key, en) => String(say(key, en) || en).slice(0, 40);
    const keys = deck.keys.filter((k) => !k.app || found.includes(k.app)).map((k) => ({
      kind: 'action', title: word(k.title, k.en), icon: { type: 'builtin', value: k.icon },
      ...keyColours(HUE[k.hue]), press: k.press || 'glow', triggers: { tap: { ...k.action } },
      ...(k.state ? { state: { source: k.state }, stateStyle: litFace(k.on, word) } : {}),
      ...(k.light ? { light: { ...k.light } } : {}),
    }));
    return { profile: deck.profile, cols: deck.cols, rows: deck.rows, look: { ...deck.look }, keys };
  }

  // A key's face in its family's two colours, white on them, its press lit in the lighter one.
  function keyColours(hue) {
    return hue ? { bg: hue[0], bg2: hue[1], iconColor: '#ffffff', labelColor: '#ffffff', pressColor: hue[0] } : {};
  }

  // The face while the key's state is on: its own icon, word and colours if it has them, a lit
  // ring always, and a motion when it says one.
  function litFace(on, word) {
    const face = { ring: true };
    if (on.icon) face.icon = { type: 'builtin', value: on.icon };
    if (on.label) face.label = word(on.label[0], on.label[1]);
    if (on.hue) { face.color = on.hue[0]; face.color2 = on.hue[1]; }
    if (on.anim) face.anim = on.anim;
    return face;
  }

  // The grid for `n` keys in a tile that holds `room` ({cols, rows} at a large key): every slot
  // filled, never an empty one. With fewer keys than room, the grid whose keys (now larger, and
  // square) cover the most of the tile, weighed by how many they are.
  function deckGrid(room, n) {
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

  // A tile that needs something this PC may not have: a capability the server probes
  // (capabilities/index.js), or something it found (starter-presets/facts.js): an app, or watts it
  // really reads. A battery or a power mode (`powerStatus`) gives the Energy tile nothing to show:
  // it opened empty on a new install's first page (25 Dec 2026). Without it the tile is left out.
  const NEEDS = Object.freeze({
    fans: (facts) => facts.can.fanControl === true,
    power: (facts) => facts.found.includes('watts'),
    discord: (facts) => facts.found.includes('discord'),
  });

  // What an installed app says about the person, by its name as the system lists it. Only apps
  // someone chose to install: what ships with the system (Xbox, Teams, Outlook) says nothing.
  // 'streamer' is the strong half of 'streaming': apps made only for going live. OBS alone is
  // also how many players record their games, so it does not outweigh a game launcher.
  const SIGNS = Object.freeze({
    streaming: /^(obs studio|streamlabs|streamer\.bot|twitch studio|xsplit|elgato wave link|wave link)\b/i,
    streamer: /^(streamlabs|streamer\.bot|twitch studio|xsplit)\b/i,
    gaming: /^(steam|epic games launcher|gog galaxy|battle\.net|riot client|ea app|ea|ubisoft connect|lutris|heroic games launcher|heroic)$/i,
    work: /^(visual studio code|code|visual studio \d{4}|intellij idea|pycharm|webstorm|rider|slack|zoom|zoom workplace|notion|obsidian|figma|word|excel|powerpoint|libreoffice writer|libreoffice calc)\b/i,
    discord: /^discord( ptb| canary)?$/i,
  });

  const cleanFacts = (facts) => ({
    can: (facts && typeof facts.can === 'object' && facts.can) || {},
    found: Array.isArray(facts?.found) ? facts.found.filter((s) => typeof s === 'string') : [],
  });

  // The signs a list of app names carries. Names in, sign ids out: a name never travels on.
  function signsOf(names) {
    const list = Array.isArray(names) ? names : [];
    return Object.keys(SIGNS).filter((sign) => list.some((name) => typeof name === 'string' && SIGNS[sign].test(name.trim())));
  }

  // The one to recommend. An app made for going live says the most, then a game launcher, then
  // a recording app (OBS), then work; fans a PC lets Xenon read say "someone who looks after
  // this PC".
  function advise(facts) {
    const f = cleanFacts(facts);
    if (f.found.includes('streamer')) return 'streaming';
    for (const id of ['gaming', 'streaming', 'work']) if (f.found.includes(id)) return id;
    return f.can.fanControl === true ? 'monitoring' : 'essentials';
  }

  const has = (widget, f) => !NEEDS[widget] || NEEDS[widget](f);

  // One place of the page, for this PC: a tabbed tile that lost all but one member is a plain
  // tile, one that lost its first is led by its `or` (the Energy tile alone in a full column is
  // mostly empty), and a place that lost everything goes.
  function place(spot, f) {
    const box = { x: spot.x, y: spot.y || 0, w: spot.w, h: spot.h || ROW };
    const wanted = spot.tabs || [spot.widget];
    const members = wanted.filter((widget) => has(widget, f));
    if (spot.or && members[0] !== wanted[0]) members.unshift(spot.or);
    if (!members.length) return null;
    if (members.length === 1) return { type: 'widget', widget: members[0], ...box };
    return { type: 'group', members, byMedia: spot.byMedia === true, ...box };
  }

  // A place led by its `or` looks different: the name of the picture of the first run that is this
  // PC's (tools/first-run-shots/shoot.mjs makes one of each).
  const PICTURES = Object.freeze({
    monitoring: (tiles) => (tiles.includes('fans') ? 'monitoring' : 'monitoring-weather'),
  });

  // A preset as this PC gets it: { id, page: [places], desk: [widget ids], hud, deck, tiles, picture }.
  // `tiles` is every tile of the page, for the line that names them; `picture` the name of its picture.
  function resolve(id, facts) {
    const preset = PRESETS[id] || PRESETS.essentials;
    const f = cleanFacts(facts);
    const page = preset.page.map((spot) => place(spot, f)).filter(Boolean);
    const tiles = page.flatMap((p) => (p.type === 'group' ? p.members : [p.widget]));
    const known = PRESETS[id] ? id : 'essentials';
    return {
      id: known,
      picture: PICTURES[known] ? PICTURES[known](tiles) : known,
      page,
      desk: preset.desk.filter((widget) => has(widget, f)),
      hud: preset.hud === true && f.can.frameStats === true,
      deck: preset.deck && tiles.includes('deck') ? preset.deck : null,
      tiles,
    };
  }

  // The desktop widgets as the actions the server runs (layerPlace), each beside the last. The
  // frame counter is the one that sits over a game, and only while one runs.
  function deskActions(resolved, spot) {
    const actions = resolved.desk.map((widget) => ({ type: 'layerPlace', widget, ...spot }));
    if (resolved.hud) actions.push({ type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });
    return actions;
  }

  // Puts the places on the first page of a NEW install's layout (mutated): what stood there is
  // hidden, never removed, so every tile is still one tap away in "Add a widget". A layout the
  // person has already arranged is not this function's business (see starter page in Settings).
  function firstPage(layout, places) {
    const pageId = layout && Array.isArray(layout.pages) && layout.pages[0] ? layout.pages[0].id : '';
    if (!pageId || !layout.widgets || !Array.isArray(places) || !places.length) return false;
    Object.keys(layout.widgets).forEach((id) => {
      if (layout.widgets[id].page === pageId) layout.widgets[id] = { ...layout.widgets[id], visible: false };
    });
    const groups = {};
    Object.keys(layout.groups || {}).forEach((gid) => { if (layout.groups[gid].page !== pageId) groups[gid] = layout.groups[gid]; });
    const put = (widget, box) => {
      if (!layout.widgets[widget]) return false;
      layout.widgets[widget] = { ...layout.widgets[widget], x: box.x, y: box.y, w: box.w, h: box.h, visible: true, page: pageId };
      return true;
    };
    places.forEach((p, i) => {
      const box = { x: p.x, y: p.y, w: p.w, h: p.h };
      if (p.type !== 'group') { put(p.widget, box); return; }
      const members = p.members.filter((widget) => put(widget, box));
      if (members.length < 2) return;
      const gid = 'starter-' + i;
      groups[gid] = { id: gid, members, active: members[0], ...box, page: pageId, seeded: true, autoTabByMedia: p.byMedia === true };
    });
    layout.groups = groups;
    return true;
  }

  return Object.freeze({ IDS, NAMES, PRESETS, SIGNS, ROW, DECKS, signsOf, advise, resolve, deskActions, deckKeys, deckGrid, firstPage });
});
