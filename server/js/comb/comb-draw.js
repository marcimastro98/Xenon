'use strict';

// Draws one hexagon of a honeycomb and keeps it current. Shared by the honeycomb page
// (comb-view.js) and the honeycomb on the desktop (comb-desk.js), so the two never differ.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const TICK_MS = 1000;
  const SAID_MS = 1500;   // how long what a key just did stays written
  const EDGE = 'M50 2.6 97.8 28.9V86.6L50 112.9 2.2 86.6V28.9Z';   // the outline, a little inside a 100 x 115.5 box
  // The other pieces: the box they are drawn in, their outline, the class that shapes them.
  const PIECES = {
    circles: { box: '0 0 100 100', edge: 'M50 6.5A43.5 43.5 0 1 1 49.99 6.5Z', shape: 'is-round' },
    triangles: { box: '0 0 100 86.6', edge: 'M50 5 95.7 84.1H4.3Z', shape: 'is-triangle' },
    diamonds: { box: '0 0 100 100', edge: 'M50 3.4 96.6 50 50 96.6 3.4 50Z', shape: 'is-diamond' },
  };
  const HEXAGON = { box: '0 0 100 115.5', edge: EDGE, shape: '' };
  // What each topic of the stream changes (js/deck/live-data.js).
  const TOPICS = { pc: ['cpu', 'gpu', 'ram'], media: ['music'], weather: ['weather'], agenda: ['agenda'], timer: ['timer'], timers: ['timer'], audio: ['volume'], lights: ['lights'], network: ['download', 'upload'] };
  const ASKS = { weather: 'weather', agenda: 'agenda', timer: 'timers', volume: 'audio', lights: 'lights', download: 'network', upload: 'network' };
  const TICKING = ['clock', 'timer', 'music', 'agenda'];
  const ICONS = {
    play: 'M8 5v14l11-7L8 5Z', pause: 'M7 5h4v14H7V5Zm6 0h4v14h-4V5Z',
    close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z',
    volume: 'M4 9v6h4l5 5V4L8 9H4Zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Z',
    plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z', minus: 'M5 11h14v2H5v-2Z',
    louder: 'M3 9v6h4l5 5V4L7 9H3Zm14-1h2v3h3v2h-3v3h-2v-3h-3v-2h3V8Z', softer: 'M3 9v6h4l5 5V4L7 9H3Zm11 2h8v2h-8v-2Z',
    next: 'M6 5v14l9-7L6 5Zm10 0h2.4v14H16V5Z', previous: 'M18 5v14l-9-7 9-7ZM5.6 5H8v14H5.6V5Z',
    power: 'M11 3h2v9h-2V3Zm5.8 2.2 -1.4 1.4a7 7 0 1 1-6.8 0L7.2 5.2a9 9 0 1 0 9.6 0Z',
    muted: 'M4 9v6h4l5 5V4L8 9H4Zm17.3.1-1.4-1.4-2.4 2.4-2.4-2.4-1.4 1.4 2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4 2.4-2.4Z',
  };
  // A picture that cannot run anything, as js/deck/key-face.js's safeIconSrc.
  const PICTURE_RE = /^(https?:\/\/|data:image\/|blob:)/i;
  // The desktop's light page has neither the Media nor the Volume widget to ask.
  const post = (path) => fetch(SERVER + path, { method: 'POST' }).catch((err) => console.warn('[comb] not done:', path, err?.message));
  // The small key in a hexagon: does the one thing worth doing without opening it.
  const QUICK = {
    music: { icon: (now) => (now.playing ? 'pause' : 'play'), words: 'tip_play', run: () => (typeof mediaAction === 'function' ? mediaAction('playpause') : post('/media/playpause')), when: (now) => !now.quiet },
    volume: { icon: (now) => (now.muted ? 'muted' : 'volume'), words: 'comb_mute', run: () => (typeof toggleSpeakerMute === 'function' ? toggleSpeakerMute() : post('/speaker/mute')), when: () => true },
    lights: { icon: () => 'power', words: 'comb_lights_switch', run: () => window.DialKnob.light({ enabled: !window.DeckLiveData.last.lights?.enabled }), when: (now) => now.level !== null },
  };

  const el = (tag, className, parent) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    parent?.append(node);
    return node;
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONS[name]}"/></svg>`;
  const put = (node, words) => { if (node.textContent !== words) node.textContent = words; };

  // ── How things are written ──
  const locale = () => document.documentElement.lang || undefined;
  const dated = (parts) => (at) => new Intl.DateTimeFormat(locale(), parts).format(at);
  const SAY = {
    word: (key) => t(key),
    speed: (bytes) => formatBandwidth(bytes),
    warmth: (c) => (typeof toDisplayTemp === 'function' ? Math.round(toDisplayTemp(c)) : Math.round(c)) + '°',
    heat: (c) => (typeof toDisplayHwTemp === 'function' ? Math.round(toDisplayHwTemp(c)) : Math.round(c)) + '°',
    time: (at) => dated(timeParts())(at).replace(/\s?[ap]\.?m\.?$/i, ''),
    day: dated({ weekday: 'short', day: 'numeric', month: 'short' }),
    when(event, now) {
      const today = new Date(event.at).toDateString() === new Date(now).toDateString();
      if (event.at <= now) return t('deck_card_now');
      return dated({ ...(today ? {} : { weekday: 'short' }), ...(event.allDay ? { weekday: 'short' } : timeParts()) })(event.at);
    },
  };

  const NAMES = { cpu: 'CPU', gpu: 'GPU', ram: 'RAM' };
  /** The name of a face, as the person reads it. */
  function nameOf(face, member) {
    if (NAMES[face]) return NAMES[face];
    if (!face.startsWith('tile:')) return t('comb_face_' + face);
    const label = document.createElement('span');
    _applyMemberLabel(label, window.DashboardInstances?.baseWidgetOf(member) || member, member);
    return label.textContent;
  }

  // ── One hexagon ──
  function edge({ box, edge: line }) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', box);
    svg.setAttribute('class', 'comb-edge');
    svg.setAttribute('aria-hidden', 'true');
    for (const name of ['comb-edge-rest', 'comb-edge-lit']) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', line);
      path.setAttribute('class', name);
      path.setAttribute('pathLength', '100');
      svg.append(path);
    }
    return svg;
  }

  /** @param {any} cell { face, member, widget, pieces }  @param {(parts: any) => void} [onTap] what a tap on it does */
  function make(cell, layer, onTap) {
    const piece = PIECES[cell.pieces] || HEXAGON;
    const root = el('div', `comb-cell is-${cell.face.split(':')[0]} ${piece.shape}`.trim(), layer);
    root.dataset.face = cell.face;
    const key = el(onTap ? 'button' : 'div', 'comb-hex', root);
    if (onTap) key.type = 'button'; else key.setAttribute('role', 'img');
    const parts = { root, key, art: el('img', 'comb-art', key) };
    parts.art.alt = '';
    parts.art.decoding = 'async';
    parts.words = el('span', 'comb-words', key);
    parts.name = el('span', 'comb-name', parts.words);
    if (cell.face.startsWith('tile:')) {
      const glyph = _tabIcon(cell.widget, cell.member);
      if (glyph) parts.words.prepend(glyph);
    } else {
      parts.big = el('span', 'comb-big', parts.words);
      parts.small = el('span', 'comb-small', parts.words);
      if (cell.face === 'weather') { parts.sky = el('span', 'comb-sky', null); parts.words.prepend(parts.sky); }
    }
    key.append(edge(piece));
    parts.lit = key.querySelector('.comb-edge-lit');
    const quick = QUICK[cell.face];
    if (quick) {
      parts.quick = el('button', 'comb-quick', root);
      parts.quick.type = 'button';
      parts.quick.setAttribute('aria-label', t(quick.words));
      parts.quick.addEventListener('click', quick.run);
    }
    if (onTap) key.addEventListener('click', () => onTap(parts));
    parts.cell = cell;
    if (cell.pieces === 'circles') window.DialKnob.add(parts, nameOf(cell.face));
    if (cell.pieces === 'diamonds') addTips(parts);
    return parts;
  }

  // A diamond has a key in each of its points.
  const TIPS = {
    music: [
      ['top', 'louder', 'comb_volume_up', (parts) => sayVolume(parts, 5)],
      ['right', 'next', 'tip_next', () => mediaKey('next')],
      ['bottom', 'softer', 'comb_volume_down', (parts) => sayVolume(parts, -5)],
      ['left', 'previous', 'tip_prev', () => mediaKey('previous')],
    ],
  };
  function sayVolume(parts, by) {
    const level = window.DialKnob.nudge('volume', by);
    if (level === null) return;
    parts.said = { words: `${t('comb_face_volume')} ${level}%`, until: Date.now() + SAID_MS };
    paint(parts);
  }
  const mediaKey = (what) => (typeof mediaAction === 'function' ? mediaAction(what) : post('/media/' + what));
  function addTips(parts) {
    for (const [side, picture, words, run] of TIPS[parts.cell.face] || []) {
      const key = el('button', 'comb-tip is-' + side, parts.root);
      key.type = 'button';
      key.setAttribute('aria-label', t(words));
      key.innerHTML = icon(picture);
      key.addEventListener('click', () => run(parts));
    }
    parts.root.classList.toggle('has-tips', parts.cell.face in TIPS);
  }

  function paint(parts) {
    const { face, member } = parts.cell;
    const name = nameOf(face, member);
    put(parts.name, name);
    if (!parts.big) { parts.key.setAttribute('aria-label', name); return; }
    const position = typeof currentMediaPositionMs === 'function' ? currentMediaPositionMs() / 1000 : Number(window.DeckLiveData.last.media?.position) || 0;
    const now = window.CombRead.read(face, { last: window.DeckLiveData.last, now: Date.now(), position, tempFirst: typeof hubSettings === 'object' && hubSettings?.hwTempFirst === true }, SAY);
    put(parts.big, now.big);
    put(parts.small, parts.said?.until > Date.now() ? parts.said.words : now.small);
    parts.key.setAttribute('aria-label', [name, now.big, now.small].filter(Boolean).join(', '));
    for (const [state, on] of [['is-hot', now.hot], ['is-quiet', now.quiet], ['is-wordy', now.words], ['has-level', now.level !== null]]) parts.root.classList.toggle(state, !!on);
    parts.lit.style.setProperty('--lit', ((now.level || 0) * 100).toFixed(1));
    const art = PICTURE_RE.test(now.art || '') ? now.art : '';
    parts.root.classList.toggle('has-art', !!art);
    if ((parts.art.dataset.src || '') !== art) { parts.art.dataset.src = art; if (art) parts.art.src = art; else parts.art.removeAttribute('src'); }
    if (parts.sky) {
      const sky = now.sky ? weatherStateIcon(classifyWeatherState(now.sky)) : '';
      if (parts.sky.dataset.sky !== sky) { parts.sky.dataset.sky = sky; parts.sky.innerHTML = window.WeatherGlyphs?.[sky] || ''; }   // a fixed drawing, never data
    }
    if (parts.quick) {
      const quick = QUICK[face];
      const shown = quick.icon(now);
      parts.quick.hidden = !quick.when(now);
      if (parts.quick.dataset.icon !== shown) { parts.quick.dataset.icon = shown; parts.quick.innerHTML = icon(shown); }
    }
    parts.after?.();
  }

  const WAYS = { download: true, upload: false };   // what goes down points down
  // The same pieces with those two on a triangle that points their way, changing place with the nearest one that can.
  function pointed(nodes, cells) {
    const order = [...nodes];
    const fits = (node, cell) => !(node.dataset.face in WAYS) || cell.down === undefined || WAYS[node.dataset.face] === cell.down;
    order.forEach((node, i) => {
      if (fits(node, cells[i])) return;
      const near = order.map((_, j) => j).filter((j) => fits(node, cells[j]) && fits(order[j], cells[i])).sort((a, b) => Math.abs(a - i) - Math.abs(b - i))[0];
      if (near !== undefined) [order[i], order[near]] = [order[near], order[i]];
    });
    return order;
  }

  /** Put the hexagons in a box as wide and tall as `room` allows; answers how tall they stand. */
  function place(layer, nodes, room) {
    const { cell, cells, height } = window.CombModel.layout(nodes.length, room);
    layer.style.setProperty('--comb-w', cell.w.toFixed(2) + 'px');
    pointed(nodes, cells).forEach((node, i) => {
      node.style.setProperty('--comb-x', cells[i].x.toFixed(2) + 'px');
      node.style.setProperty('--comb-y', cells[i].y.toFixed(2) + 'px');
      node.classList.toggle('is-down', !!cells[i].down);
    });
    return height;
  }

  /** Keeps the hexagons `shown()` gives current. `who` names the asker; answers what to call when they change. */
  function live(who, shown) {
    let timer = 0;
    const repaint = (faces) => { for (const parts of shown()) if (!faces || faces.includes(parts.cell.face)) paint(parts); };
    function follow() {
      window.DeckLiveData.want();
      const ticks = shown().some((parts) => TICKING.includes(parts.cell.face));
      if (ticks && !timer) timer = setInterval(() => repaint(TICKING), TICK_MS);
      if (!ticks) { clearInterval(timer); timer = 0; }
    }
    window.DeckLiveData.askScreen(who, () => shown().map((parts) => ASKS[parts.cell.face]).filter(Boolean));
    window.DeckLiveData.onChange((topic) => { if (TOPICS[topic]) repaint(TOPICS[topic]); });
    document.addEventListener('visibilitychange', () => { repaint(); follow(); });
    return { repaint, follow };
  }

  window.CombDraw = { make, paint, place, live, nameOf, icon };
})();
