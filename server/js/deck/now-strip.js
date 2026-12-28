// The strip under the keys of a Deck: what is playing, with its buttons, and what is going on now: the
// stream and its recording, the Discord call, a timer, the next appointment, Claude waiting for an
// answer. With nothing playing it shows the output and its volume.
'use strict';

window.DeckNowStrip = ({ el, tr, safeIconSrc, stateSnapshot }, { say, nextEvents, locale }, { elapsed }, watch) => {
  const SHOWN = 3;                         // a strip is one line: the first ones matter most
  const SOON_MS = 60 * 60 * 1000;          // an appointment shows from an hour before

  // The buttons.
  const NP_SVG = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7L8 5Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z"/></svg>',
  };
  // The output, when nothing plays.
  const SPK_SVG = {
    on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77 0-4.28-2.99-7.86-7-8.77Z"/></svg>',
    off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63Zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71ZM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3ZM12 4 9.91 6.09 12 8.18V4Z"/></svg>',
  };

  function build(mediaStyle, themeColors) {
    const np = el('div', 'deck-np is-idle');   // always mounted; idle until media plays
    // Theme colours tint the strip with the accent unless it has a colour of its own.
    if (themeColors && !mediaStyle?.accent) {
      np.style.setProperty('--deck-np-accent', 'var(--accent, #7aa2ff)');
      np.classList.add('has-accent');
    }
    // Optional user styling of the strip: an accent tint and/or a custom backdrop
    // picture (an underlay behind the album backdrop, so it shows in standby too).
    if (mediaStyle) {
      if (mediaStyle.accent) { np.style.setProperty('--deck-np-accent', mediaStyle.accent); np.classList.add('has-accent'); }
      const g = tileGradCss(mediaStyle.grad);
      if (mediaStyle.src || g) {
        np.classList.add('has-userbg');
        const ub = el('div', 'deck-np-userbg');
        const img = cssUrl(mediaStyle.src);
        ub.style.backgroundImage = [g, img].filter(Boolean).join(', ');   // gradient over image
        if (g && img) { ub.style.backgroundSize = 'cover, cover'; ub.style.backgroundPosition = 'center'; }
        const dim = (mediaStyle.dim != null) ? mediaStyle.dim : (mediaStyle.src ? 40 : 0);
        ub.style.setProperty('--deck-np-userdim', String(dim / 100));
        np.appendChild(ub);
      }
    }
    np.appendChild(el('div', 'deck-np-bg'));   // blurred album backdrop = the "screen" colour
    const cover = el('div', 'deck-np-cover');
    const spk = el('div', 'deck-np-spk');      // speaker glyph shown in the idle/standby face
    spk.innerHTML = SPK_SVG.on;
    cover.appendChild(spk);
    np.appendChild(cover);
    const info = el('div', 'deck-np-info');
    info.appendChild(el('div', 'deck-np-title', tr('deck_np_standby', 'Standby')));
    info.appendChild(el('div', 'deck-np-artist', ''));
    np.appendChild(info);
    const actions = el('div', 'deck-np-actions');
    const mk = (cls, svg, action, title) => {
      const b = el('button', 'deck-np-btn' + cls); b.type = 'button'; b.title = title; b.innerHTML = svg;
      b.addEventListener('click', (e) => { e.stopPropagation(); if (typeof mediaAction === 'function') mediaAction(action); });
      return b;
    };
    actions.appendChild(mk('', NP_SVG.prev, 'previous', tr('tip_prev', 'Precedente')));
    const playBtn = mk(' primary', NP_SVG.play, 'playpause', tr('tip_play', 'Play/Pausa'));
    playBtn.dataset.npPlay = '1';
    actions.appendChild(playBtn);
    actions.appendChild(mk('', NP_SVG.next, 'next', tr('tip_next', 'Successivo')));
    const now = el('div', 'deck-now');
    np.append(now, actions);
    watch(now, 'now');
    // Standby-only volume meter (the output device's master level).
    const vol = el('div', 'deck-np-vol');
    vol.appendChild(el('div', 'deck-np-vol-fill'));
    np.appendChild(vol);
    window.DeckStripBit?.join(np);
    return np;
  }

  // Fill one deck instance's now-playing screen from the global media + audio state.
  // The screen is always mounted (so the cap grid never reflows); it shows the track
  // when playing and a Standby face (output device + volume) when nothing plays.
  function fill(tile) {
    const np = tile.querySelector('.deck-np');
    if (!np) return;
    // A key of this page that shows the music says it better: the strip then keeps the output.
    const playing = typeof hasActiveMedia === 'function' && hasActiveMedia() && !tile.querySelector('.deck-grid .is-music');
    const cover = np.querySelector('.deck-np-cover');
    const bg = np.querySelector('.deck-np-bg');
    const title = np.querySelector('.deck-np-title');
    const artist = np.querySelector('.deck-np-artist');
    const playBtn = np.querySelector('[data-np-play]');
    // The screen stays mounted (so the cap grid never reflows); when nothing plays it
    // drops to a useful "standby" face showing the active output device + its volume.
    np.classList.toggle('is-idle', !playing);
    window.DeckStripBit?.heard(np);
    if (!playing) {
      np.classList.remove('has-cover');
      if (cover) { cover.classList.remove('has-image'); cover.style.backgroundImage = ''; }
      if (bg) bg.style.backgroundImage = '';
      const ad = (typeof audioData !== 'undefined' && audioData && audioData.speaker) ? audioData.speaker : null;
      const muted = ad ? !!ad.muted : false;
      const v = ad && Number.isFinite(Number(ad.volume)) ? Math.max(0, Math.min(100, Math.round(Number(ad.volume)))) : null;
      const devName = (ad && (ad.name || ad.label)) || tr('deck_np_standby', 'Standby');
      np.classList.toggle('is-muted', muted);
      const spk = np.querySelector('.deck-np-spk');
      if (spk) spk.innerHTML = muted ? SPK_SVG.off : SPK_SVG.on;
      if (title) title.textContent = devName;
      if (artist) artist.textContent = muted ? tr('deck_np_muted', 'Muto') : (v != null ? v + '%' : tr('deck_np_standby', 'Standby'));
      const fill = np.querySelector('.deck-np-vol-fill');
      if (fill) fill.style.width = (muted || v == null ? 0 : v) + '%';
      if (playBtn) playBtn.innerHTML = NP_SVG.play;
      return;
    }
    np.classList.remove('is-muted');
    const md = (typeof mediaData !== 'undefined' && mediaData) || {};
    const thumb = safeIconSrc(md.thumbnail);
    np.classList.toggle('has-cover', !!thumb);
    if (cover) { cover.classList.toggle('has-image', !!thumb); cover.style.backgroundImage = thumb ? 'url("' + thumb + '")' : ''; }
    if (bg) bg.style.backgroundImage = thumb ? 'url("' + thumb + '")' : '';
    if (title) title.textContent = (typeof cleanTitle === 'function' ? cleanTitle(md.title) : md.title) || tr('media_unknown_title', '');
    if (artist) artist.textContent = md.artist || md.album || '';
    if (playBtn) playBtn.innerHTML = md.playbackStatus === 'Playing' ? NP_SVG.pause : NP_SVG.play;
  }
  function fillAll() {
    document.querySelectorAll('[data-dashboard-widget="deck"]').forEach(fill);
  }

  // ── What is going on now ──
  // The most pressing first: someone waits, then what others can see or hear, then the clock.
  // What a card of this page already shows is left to it.
  const ICON_OF = { claude: 'chat', live: 'broadcast', rec: 'record', call: 'headset', muted: 'micOff', timer: 'timelapse', event: 'bell' };
  const CARD_OF = { claude: 'claude', live: 'obs', rec: 'obs', call: 'discord', muted: 'discord', timer: 'timer', event: 'agenda' };
  function goingOn({ last, since }, page) {
    const out = [];
    // name: the words, cut first where room is short; figure: a number or a time, always whole.
    const add = (id, name, figure, run) => { if (!page?.querySelector('.deck-grid .is-' + CARD_OF[id])) out.push({ id, name, figure, run }); };
    const live = last.claude?.live || {};
    if (live.approvals?.length || (live.sessions || []).some((s) => !s.ended && s.waitFor)) add('claude', 'Claude: ' + tr('claude_state_waiting', ''));
    const obs = last.obs || {};
    if (obs.obsStreaming) add('live', tr('deck_card_live', 'IN ONDA'), since.live && elapsed(since.live));
    if (obs.obsRecording) add('rec', 'REC', since.rec && elapsed(since.rec));
    const voice = last.discord?.voice;
    const channel = typeof voice?.channel === 'string' ? voice.channel : voice?.channel?.name;
    if (channel) add(voice.mute || voice.deaf ? 'muted' : 'call', channel, '', { type: 'discordMute', mode: 'toggle' });
    const { timers } = stateSnapshot;
    const name = Object.keys(timers).filter((n) => timers[n].status === 'running').sort((a, b) => timers[a].endsAt - timers[b].endsAt)[0];
    if (name) add('timer', name, window.DeckModel.formatLiveValue({ source: 'timer', name }, { timers }).text);
    const now = Date.now();
    const next = nextEvents(last.agenda, now).find((e) => !e.allDay && e.at - now < SOON_MS);
    if (next) add('event', next.title, new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(next.at));
    return out.slice(0, SHOWN);
  }

  function chip(item) {
    const node = el(item.run ? 'button' : 'span', 'deck-now-chip');
    node.dataset.now = item.id;
    node.append(window.DeckIcons.el(ICON_OF[item.id]), el('span'), el('b'));
    if (item.run) {
      node.type = 'button';
      node.addEventListener('click', (e) => { e.stopPropagation(); window.Deck.runAction(item.run); });
    }
    return node;
  }
  const face = {
    tick: true,
    make() {},
    paint(box, _key, data) {
      const items = goingOn(data, box.closest('.deck-device'));
      const ids = items.map((item) => item.id).join();
      if (box.dataset.ids !== ids) {
        box.dataset.ids = ids;
        box.replaceChildren(...items.map(chip));
        const np = box.closest('.deck-np');
        np?.classList.toggle('has-now', !!items.length);
        if (np) window.DeckStripBit?.heard(np, items.map((item) => item.id));
      }
      items.forEach((item, i) => {
        const node = box.children[i];
        say(node.children[1], item.name);
        say(node.lastChild, item.figure || '');
        const words = [item.name, item.figure, item.run && (item.id === 'muted' ? tr('deck_card_muted', '') : tr('deck_card_talking', ''))].filter(Boolean).join(' ');
        if (node.title !== words) { node.title = words; node.setAttribute('aria-label', words); }   // on a narrow strip only the mark is drawn
      });
      const strip = box.closest('.deck-np');
      if (strip) window.DeckStripBit?.fit(strip);
    },
  };

  return { build, fill, fillAll, face };
};
