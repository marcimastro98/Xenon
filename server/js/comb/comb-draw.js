'use strict';

// Draws one hexagon of a honeycomb and keeps it current. Shared by the honeycomb page
// (comb-view.js) and the honeycomb on the desktop (comb-desk.js), so the two never differ.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const TICK_MS = 1000;
  const EDGE = 'M50 2.6 97.8 28.9V86.6L50 112.9 2.2 86.6V28.9Z';   // the outline, a little inside a 100 x 115.5 box
  // What each topic of the stream changes (js/deck/live-data.js).
  const TOPICS = { pc: ['cpu', 'gpu', 'ram'], media: ['music'], weather: ['weather'], agenda: ['agenda'], timer: ['timer'], timers: ['timer'], audio: ['volume'] };
  const ASKS = { weather: 'weather', agenda: 'agenda', timer: 'timers', volume: 'audio' };
  const TICKING = ['clock', 'timer', 'music', 'agenda'];
  const ICONS = {
    play: 'M8 5v14l11-7L8 5Z', pause: 'M7 5h4v14H7V5Zm6 0h4v14h-4V5Z',
    close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z',
    volume: 'M4 9v6h4l5 5V4L8 9H4Zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Z',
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
    warmth: (c) => (typeof toDisplayTemp === 'function' ? Math.round(toDisplayTemp(c)) : Math.round(c)) + '°',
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
  function edge() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 115.5');
    svg.setAttribute('class', 'comb-edge');
    svg.setAttribute('aria-hidden', 'true');
    for (const name of ['comb-edge-rest', 'comb-edge-lit']) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', EDGE);
      path.setAttribute('class', name);
      path.setAttribute('pathLength', '100');
      svg.append(path);
    }
    return svg;
  }

  /** @param {any} cell { face, member, widget }  @param {(parts: any) => void} [onTap] what a tap on it does */
  function make(cell, layer, onTap) {
    const root = el('div', 'comb-cell is-' + cell.face.split(':')[0], layer);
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
    key.append(edge());
    parts.lit = key.querySelector('.comb-edge-lit');
    const quick = QUICK[cell.face];
    if (quick) {
      parts.quick = el('button', 'comb-quick', root);
      parts.quick.type = 'button';
      parts.quick.setAttribute('aria-label', t(quick.words));
      parts.quick.addEventListener('click', quick.run);
    }
    if (onTap) key.addEventListener('click', () => onTap(parts));
    return parts;
  }

  function paint(parts) {
    const { face, member } = parts.cell;
    const name = nameOf(face, member);
    put(parts.name, name);
    if (!parts.big) { parts.key.setAttribute('aria-label', name); return; }
    const position = typeof currentMediaPositionMs === 'function' ? currentMediaPositionMs() / 1000 : Number(window.DeckLiveData.last.media?.position) || 0;
    const now = window.CombRead.read(face, { last: window.DeckLiveData.last, now: Date.now(), position }, SAY);
    put(parts.big, now.big);
    put(parts.small, now.small);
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
  }

  /** Put the hexagons in a box as wide and tall as `room` allows; answers how tall they stand. */
  function place(layer, nodes, room) {
    const { cell, cells, height } = window.CombModel.layout(nodes.length, room);
    layer.style.setProperty('--comb-w', cell.w.toFixed(2) + 'px');
    nodes.forEach((node, i) => {
      node.style.setProperty('--comb-x', cells[i].x.toFixed(2) + 'px');
      node.style.setProperty('--comb-y', cells[i].y.toFixed(2) + 'px');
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
