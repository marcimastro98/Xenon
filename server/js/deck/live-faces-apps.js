// The live cards of the apps: what is playing, the scene on air in OBS, the Discord call, a device of
// the smart home and Claude Code. Same shape as js/deck/live-faces-pc.js.
'use strict';

window.DeckLiveFacesApps = ({ el, tr, safeIconSrc, fillGlyphIcon, stateSnapshot }, { say, part }) => {
  const PEOPLE = 9;
  const ICONS = {
    prev: 'M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z', next: 'M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z',
    play: 'M8 5v14l11-7L8 5Z', pause: 'M7 5h4v14H7V5Zm6 0h4v14h-4V5Z',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONS[name]}"/></svg>`;

  // A picture that fills the card; the old one stays until the new one can be drawn.
  function picture(card, src) {
    const img = part(card, 'art');
    const safe = safeIconSrc(src);
    card.classList.toggle('has-art', !!safe);
    if (!safe || img.dataset.src === safe) return;
    img.dataset.src = safe;
    img.src = safe;
  }
  function art() {
    const img = el('img', 'deck-card-art');
    img.alt = ''; img.draggable = false; img.decoding = 'async';
    return img;
  }
  const elapsed = (from) => {
    const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
    const pad = (n) => String(n).padStart(2, '0');
    return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  };

  // ── What is playing ──
  function transport() {
    const box = el('div', 'deck-card-transport');
    for (const [name, action, words] of [['prev', 'previous', 'tip_prev'], ['play', 'playpause', 'tip_play'], ['next', 'next', 'tip_next']]) {
      const b = el('button', 'deck-card-btn is-' + name);
      b.type = 'button';
      b.title = tr(words, '');
      b.setAttribute('aria-label', b.title);
      b.innerHTML = svg(name);
      // Its own press: the key under it must not hear one.
      for (const type of ['pointerdown', 'pointerup']) b.addEventListener(type, (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); if (typeof mediaAction === 'function') mediaAction(action); });
      box.appendChild(b);
    }
    return box;
  }
  const music = {
    tick: true,
    make(card) {
      const words = el('div', 'deck-card-words');
      words.append(el('div', 'deck-card-title'), el('div', 'deck-card-sub'));
      const foot = el('div', 'deck-card-foot');
      const track = el('div', 'deck-card-track');
      track.appendChild(el('i'));
      foot.append(words, track, transport());
      card.append(art(), foot);
    },
    paint(card, key, { last }) {
      const d = last.media;
      const on = !!(d?.active && d.title);
      const playing = on && d.playbackStatus === 'Playing';
      card.classList.toggle('is-quiet', !on);
      card.classList.toggle('is-playing', playing);
      picture(card, on ? d.thumbnail : '');
      say(part(card, 'title'), on ? (typeof cleanTitle === 'function' ? cleanTitle(d.title) : d.title) : tr('media_empty_title', ''));
      say(part(card, 'sub'), on ? d.artist || d.album || '' : key.title || '');
      const button = card.querySelector('.deck-card-btn.is-play');
      const face = playing ? 'pause' : 'play';
      if (button.dataset.face !== face) { button.dataset.face = face; button.innerHTML = svg(face); }
      const total = Number(d?.duration) || 0;
      const at = typeof currentMediaPositionMs === 'function' ? currentMediaPositionMs() / 1000 : Number(d?.position) || 0;
      card.classList.toggle('has-length', on && total > 0);
      card.style.setProperty('--done', total ? Math.min(1, at / total).toFixed(4) : '0');
    },
  };

  // ── OBS ──
  const obs = {
    tick: true,
    make(card) {
      const pills = el('div', 'deck-card-pills');
      pills.append(el('span', 'deck-card-pill is-live'), el('span', 'deck-card-pill is-rec'));
      const foot = el('div', 'deck-card-foot');
      foot.append(el('div', 'deck-card-title'), el('div', 'deck-card-sub'));
      card.append(art(), pills, foot);
    },
    paint(card, key, { last, since }) {
      const d = last.obs || {};
      const scene = d.obsScene || '';
      const quiet = !scene && !d.obsStreaming && !d.obsRecording;
      card.classList.toggle('is-quiet', quiet);
      picture(card, scene && last.preview?.scene === scene ? last.preview?.image : '');
      for (const [cls, on, words, from] of [['live', d.obsStreaming, tr('deck_card_live', 'IN ONDA'), since.live], ['rec', d.obsRecording, 'REC', since.rec]]) {
        const pill = card.querySelector('.deck-card-pill.is-' + cls);
        pill.hidden = !on;
        if (on) say(pill, from ? words + ' ' + elapsed(from) : words);
      }
      say(part(card, 'title'), scene || (d.obsStreaming ? 'OBS' : key.title || 'OBS'));   // on air, a name such as Go live would be false
      say(part(card, 'sub'), quiet ? tr('deck_card_obs_off', 'OBS non è aperto') : scene && !d.obsStreaming && key.title !== scene ? key.title || '' : '');
    },
  };

  // ── Discord ──
  function person(m) {
    const box = el('span', 'deck-card-person', (m.name || '?').trim().charAt(0).toUpperCase());
    const src = safeIconSrc(m.avatar);
    if (src) {
      const img = el('img');
      img.alt = ''; img.draggable = false; img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => img.remove());
      img.src = src;
      box.appendChild(img);
    }
    return box;
  }
  const discord = {
    make(card) {
      const head = el('div', 'deck-card-words');
      head.append(el('div', 'deck-card-title'), el('div', 'deck-card-sub'));
      card.append(el('div', 'deck-card-people'), head);
    },
    paint(card, key, { last }) {
      const v = last.discord?.voice || {};
      const channel = typeof v.channel === 'string' ? v.channel : v.channel?.name || '';
      const people = (v.members || []).slice(0, PEOPLE);
      card.classList.toggle('is-quiet', !channel);
      card.classList.toggle('is-muted', !!(v.mute || v.deaf));
      say(part(card, 'title'), channel || key.title || 'Discord');
      say(part(card, 'sub'), channel ? (v.deaf ? tr('deck_card_deaf', 'Cuffie spente') : v.mute ? tr('deck_card_muted', 'Microfono spento') : tr('deck_card_talking', 'Microfono acceso')) : tr('discord_w_idle', ''));
      const box = part(card, 'people');
      const names = people.map((m) => m.id + (m.avatar || '')).join();
      if (box.dataset.names !== names) { box.dataset.names = names; box.replaceChildren(...people.map(person)); }
      const cols = people.length < 2 ? 1 : people.length < 5 ? 2 : 3;   // as large as they can be, in even rows
      box.style.setProperty('--cols', String(cols));
      box.style.setProperty('--count', String(people.length || 1));
      box.style.setProperty('--rows', String(Math.ceil(people.length / cols)));
      people.forEach((m, i) => {
        box.children[i].classList.toggle('is-speaking', !!m.speaking);
        box.children[i].classList.toggle('is-muted', !!(m.mute || m.deaf));
        box.children[i].title = m.name || '';
      });
    },
  };

  // ── A device of the smart home ──
  const entityOf = (key) => key.state?.entity || key.triggers?.tap?.entity || key.slider?.entity || '';
  const home = {
    make(card, key) {
      const ico = el('div', 'deck-card-glyph');
      fillGlyphIcon(ico, key.icon || { type: 'builtin', value: 'home' });
      const words = el('div', 'deck-card-words');
      words.append(el('div', 'deck-card-title'), el('div', 'deck-card-sub'));
      card.append(ico, words);
    },
    paint(card, key) {
      const entry = stateSnapshot.haStates?.[entityOf(key)];
      const state = String((typeof entry === 'object' ? entry?.state : entry) ?? '');
      const lit = window.DeckModel.evaluateKeyState({ source: 'haEntity', entity: entityOf(key) }, stateSnapshot);
      const level = lit && Number.isFinite(entry?.brightness) ? Math.round((entry.brightness / 255) * 100) : null;
      card.classList.toggle('is-lit', lit);
      card.style.setProperty('--level', String(level ?? (lit ? 100 : 0)));
      say(part(card, 'title'), key.title || entry?.name || '');
      say(part(card, 'sub'), level != null ? level + '%' : state === 'on' || state === 'off' ? tr('deck_card_' + state, state) : state.replace(/_/g, ' '));
    },
  };

  // ── Claude Code ──
  const claude = {
    make(card) {
      const head = el('div', 'deck-card-words');
      head.append(el('div', 'deck-card-title'), el('div', 'deck-card-sub'));
      card.appendChild(head);
      for (const name of ['5h', '7d']) {
        const row = el('div', 'deck-card-limit');
        const track = el('div', 'deck-card-track');
        track.appendChild(el('i'));
        row.append(el('span', '', name), track, el('b'));
        card.appendChild(row);
      }
    },
    paint(card, key, { last }) {
      const live = last.claude?.live || {};
      const open = (live.sessions || []).filter((s) => !s.ended && !s.resting);
      const working = open.filter((s) => s.state === 'running').length;
      const waiting = (live.approvals || []).length || open.filter((s) => s.waitFor).length;
      card.classList.toggle('is-waiting', !!waiting);
      card.classList.toggle('is-working', !!working);
      say(part(card, 'title'), key.title || 'Claude Code');
      say(part(card, 'sub'), waiting ? tr('claude_state_waiting', '') : working ? working + ' ' + tr('claude_state_running', '') : open.length ? tr('claude_state_idle', '') : tr('claude_no_sessions', ''));
      card.querySelectorAll('.deck-card-limit').forEach((row, i) => {
        const pct = [live.limits?.fiveHour, live.limits?.sevenDay][i]?.pct;
        row.hidden = !Number.isFinite(pct);
        if (row.hidden) return;
        row.style.setProperty('--done', (Math.min(100, pct) / 100).toFixed(4));
        row.classList.toggle('is-hot', pct >= 85);
        say(row.lastChild, Math.round(pct) + '%');
      });
    },
  };

  return { faces: { music, obs, discord, home, claude }, elapsed };
};
