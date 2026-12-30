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
   * grid, so it reads at a glance on any screen, and a place holds what fills it on the first day
   * (tools/first-run-journey/tiles.mjs says which tiles are left half empty).
   *
   * page: places left to right. { widget } is one tile, { tabs } a tabbed tile; `or` is what
   * leads the place when this PC cannot show its first tab (what is left stays a tab behind it). `x`/`w` in grid columns; `y`/`h` default
   * to the full row. desk: the desktop widgets, in the order they are placed. deck: the Deck a
   * Deck tile of the page starts with (ready-decks.js). */
  const ROW = 8;
  const IDS = Object.freeze(['essentials', 'gaming', 'work', 'streaming', 'monitoring', 'friends', 'cooling', 'coding', 'study', 'music', 'news', 'football', 'home']);
  // In English, as the docs and Bit call them; the person reads `starter_name_<id>` in their language.
  const NAMES = Object.freeze({
    essentials: 'Essentials', gaming: 'Gaming', work: 'Work', streaming: 'Streaming', monitoring: 'PC monitoring',
    friends: 'Gaming with friends', cooling: 'Cooling', coding: 'Coding', study: 'Study', music: 'Music', news: 'News and markets', football: 'Football', home: 'Home',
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
    friends: {
      page: [
        { tabs: ['discord', 'audio'], x: 0, w: 8 }, { widget: 'perf', x: 8, w: 8, h: 4 }, { widget: 'deck', x: 8, y: 4, w: 8, h: 4 },
        { tabs: ['media', 'chat'], x: 16, w: 8 },
      ],
      desk: ['discord', 'media'],
      hud: true,
      deck: 'gaming',
    },
    cooling: {
      page: [
        { widget: 'fans', x: 0, w: 9, or: 'weather' }, { widget: 'system', x: 9, w: 8 }, { tabs: ['power', 'chat'], x: 17, w: 7 },
      ],
      desk: ['fans', 'system'],
    },
    coding: {
      page: [{ tabs: ['tasks', 'notes'], x: 0, w: 8 }, { widget: 'chat', x: 8, w: 8 }, { tabs: ['system', 'media'], x: 16, w: 8 }],
      desk: ['tasks', 'system'],
    },
    study: {
      page: [
        { widget: 'calendar', x: 0, w: 8, h: 4 }, { widget: 'tasks', x: 0, y: 4, w: 8, h: 4 }, { tabs: ['chat', 'notes'], x: 8, w: 8 },
        { tabs: ['media', 'timer'], x: 16, w: 8 },
      ],
      desk: ['timer', 'tasks', 'calendar'],
    },
    music: {
      page: [{ widget: 'media', x: 0, w: 9 }, { widget: 'lyrics', x: 9, w: 8 }, { tabs: ['audio', 'chat'], x: 17, w: 7 }],
      desk: ['media', 'lyrics'],
    },
    news: {
      page: [{ widget: 'news', x: 0, w: 9 }, { widget: 'stocks', x: 9, w: 8, h: 4 }, { widget: 'weather', x: 9, y: 4, w: 8, h: 4 }, { tabs: ['calendar', 'chat'], x: 17, w: 7 }],
      desk: ['news', 'stocks'],
    },
    football: {
      page: [
        { tabs: ['football', 'calendar'], x: 0, w: 9, h: 4 }, { widget: 'weather', x: 0, y: 4, w: 9, h: 4 }, { widget: 'news', x: 9, w: 8 },
        { tabs: ['media', 'chat'], x: 17, w: 7 },
      ],
      desk: ['football', 'news'],
    },
    home: {
      page: [{ widget: 'weather', x: 0, w: 8 }, { widget: 'calendar', x: 8, w: 8 }, { tabs: ['media', 'notes', 'chat'], x: 16, w: 8 }],
      desk: ['weather', 'calendar', 'media'],
    },
  });

  // A tile that needs something this PC may not have: a capability the server probes
  // (capabilities/index.js), or something it found (starter-presets/facts.js): an app, or watts it
  // really reads. A battery or a power mode (`powerStatus`) gives the Energy tile nothing to show:
  // it opened empty on a new install's first page (25 Dec 2026). Without it the tile is left out.
  const NEEDS = Object.freeze({
    fans: (facts) => facts.can.fanControl === true,
    power: (facts) => facts.found.includes('watts'),
    discord: (facts) => facts.found.includes('discord'),
  });

  // A layout made around one of those tiles is not offered where the tile cannot be, nor Coding to
  // somebody with no program to write code in: the rest suits anyone.
  const OFFERED = Object.freeze({
    friends: NEEDS.discord,
    cooling: NEEDS.fans,
    coding: (facts) => facts.found.includes('code'),
  });
  // The first ones a person sees, after the advised one and what their apps say; the rest is one tap away.
  const FIRST = Object.freeze(['gaming', 'monitoring', 'essentials', 'work']);

  // What an installed app says about the person, by its name as the system lists it. Only apps
  // someone chose to install: what ships with the system (Xbox, Teams, Outlook) says nothing.
  // 'streamer' is the strong half of 'streaming': apps made only for going live. OBS alone is
  // also how many players record their games, so it does not outweigh a game launcher.
  const SIGNS = Object.freeze({
    streaming: /^(obs studio|streamlabs|streamer\.bot|twitch studio|xsplit|elgato wave link|wave link)\b/i,
    streamer: /^(streamlabs|streamer\.bot|twitch studio|xsplit)\b/i,
    gaming: /^(steam|epic games launcher|gog galaxy|battle\.net|riot client|ea app|ea|ubisoft connect|lutris|heroic games launcher|heroic)$/i,
    work: /^(visual studio code|code|visual studio \d{4}|intellij idea|pycharm|webstorm|rider|slack|zoom|zoom workplace|notion|obsidian|figma|word|excel|powerpoint|libreoffice writer|libreoffice calc)\b/i,
    code: /^(visual studio code|code|visual studio \d{4}|intellij idea|pycharm|webstorm|rider|cursor|windsurf|zed|codex)\b/i,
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
    for (const id of ['gaming', 'streaming']) if (f.found.includes(id)) return id;
    if (f.found.includes('code')) return 'coding';
    if (f.found.includes('work')) return 'work';
    return f.can.fanControl === true ? 'monitoring' : 'essentials';
  }

  // Every layout this PC can have, the ones that suit it most first: the advised one, those its apps
  // speak of, the ones most people choose, then the others as the table has them.
  function offered(facts) {
    const f = cleanFacts(facts);
    const signs = [
      ...(f.found.includes('gaming') && f.found.includes('discord') ? ['friends'] : []),
      ...['streaming', 'coding'].filter((id) => f.found.includes(id === 'coding' ? 'code' : id)),
    ];
    return [...new Set([advise(f), ...signs, ...FIRST, ...IDS])].filter((id) => !OFFERED[id] || OFFERED[id](f));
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

  return Object.freeze({ IDS, NAMES, PRESETS, SIGNS, ROW, signsOf, advise, offered, resolve, deskActions, firstPage });
});
