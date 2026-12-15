'use strict';
// SteelSeries GG Sonar mixer tile, drawn like the Wave Link tile: a fader and a
// mute per channel Sonar reports, the master under them, the chat mix while Sonar
// can change it, the mode in the head and, in streamer mode, which of the two
// mixes the faders edit. What to show is decided by sonar-model.js; every change
// goes through /actions/run like a Deck key, so the tile can do nothing a key
// cannot. Fed by the `sonar` stream (data-stream.js, layer pages) and seeded from
// GET /api/sonar/state.
(() => {
  const M = window.SonarModel;
  const ICONS = {
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>',
    speakerOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 9v-3a3 3 0 0 1 6 0v5M6 11a6 6 0 0 0 9.3 5M12 17v4M4 4l16 16"/></svg>',
  };
  const THROTTLE_MS = 110;
  const DRAG_HOLD_MS = 350;

  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));
  const el = makeEl;          // shared DOM factory from utils.js
  const api = apiJson;        // shared fetch-JSON helper from utils.js

  let st = null;              // the last state heard; null until the first one
  let activeMix = '';         // client-only: which streamer mix the faders edit
  let seedInflight = null;
  // Sonar is read about once a second, so a frame must not snap a fader back
  // while a finger still holds it. Keyed by "channel:mix".
  let dragKey = '';
  let dragClearTimer = null;
  const sendTimers = new Map();
  const sendLast = new Map();
  let chatRows = 0;           // ids for each tile's ChatMix reason, named by its slider

  // Only tiles placed on a page count (an unplaced one sits in #widget-pool).
  function tiles() { return Array.from(document.querySelectorAll('[data-dashboard-widget="sonar"]')).filter((x) => x.closest('.pager-page, .layer-slot')); }

  // A change Sonar refused (a mode switched meanwhile, the chat mix gone) leaves
  // the tile showing what Sonar has, read again at once.
  async function dispatch(action) {
    const r = await api('/actions/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
    if (!r || r.ok === false) loadState(true).then(paint);
  }

  // Throttled absolute send with a trailing flush, so the value the finger rests on lands.
  function sendThrottled(action, key) {
    const now = Date.now();
    const last = sendLast.get(key) || 0;
    const fire = () => { sendLast.set(key, Date.now()); dispatch(action); };
    const pending = sendTimers.get(key);
    if (pending) { clearTimeout(pending); sendTimers.delete(key); }
    if (now - last >= THROTTLE_MS) fire();
    else sendTimers.set(key, setTimeout(() => { sendTimers.delete(key); fire(); }, THROTTLE_MS - (now - last)));
  }

  function markDragging(key) {
    dragKey = key;
    if (dragClearTimer) clearTimeout(dragClearTimer);
    dragClearTimer = setTimeout(() => { dragKey = ''; dragClearTimer = null; }, DRAG_HOLD_MS);
  }

  const currentMix = () => M.mixOf(st, activeMix);
  const channelName = (id) => t('sonar_ch_' + id);

  function slider(min, max) {
    const s = document.createElement('input');
    s.type = 'range'; s.min = String(min); s.max = String(max); s.step = '1'; s.className = 'snw-slider';
    return s;
  }

  function segment(role, values, labelKey, onPick) {
    const seg = el('div', 'snw-seg'); seg.dataset.role = role;
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', t(labelKey));
    values.forEach((v) => {
      const b = el('button', 'snw-seg-btn'); b.type = 'button'; b.dataset.value = v;
      b.addEventListener('click', () => onPick(v));
      seg.appendChild(b);
    });
    return seg;
  }

  // ── skeleton ─────────────────────────────────────────────────────────────
  function buildRow(id) {
    const row = el('div', 'snw-row'); row.dataset.ch = id;
    if (id === 'master') row.classList.add('snw-row--master');
    const mute = el('button', 'snw-mute'); mute.type = 'button';
    mute.addEventListener('click', () => dispatch(M.muteAction(id, currentMix())));
    const col = el('div', 'snw-col');
    col.appendChild(el('span', 'snw-name', channelName(id)));
    const s = slider(0, 100);
    s.setAttribute('aria-label', channelName(id));
    const onInput = () => {
      const mix = currentMix();
      const key = id + ':' + mix; markDragging(key);
      setPct(row, Number(s.value));
      sendThrottled(M.volumeAction(id, Number(s.value), mix), key);
    };
    s.addEventListener('input', onInput); s.addEventListener('change', onInput);
    col.appendChild(s);
    row.append(mute, col, el('span', 'snw-pct'));
    return row;
  }

  function buildChatMix() {
    const row = el('div', 'snw-chat'); row.dataset.role = 'chat';
    row.appendChild(el('span', 'snw-name', t('sonar_chatmix', 'ChatMix')));
    const line = el('div', 'snw-chat-line');
    const s = slider(-100, 100);
    s.setAttribute('aria-label', t('sonar_chatmix', 'ChatMix'));
    const onInput = () => {
      markDragging('chat');
      setChatText(s);
      sendThrottled(M.chatMixAction(Number(s.value)), 'chat');
    };
    s.addEventListener('input', onInput); s.addEventListener('change', onInput);
    line.append(el('span', 'snw-chat-end', channelName('game')), s, el('span', 'snw-chat-end', channelName('chatRender')));
    // While Sonar does not offer it the row stays, disabled, with the reason under it.
    const why = el('p', 'snw-chat-why'); why.id = 'snw-chat-why-' + (++chatRows);
    row.append(line, why);
    return row;
  }

  function ensureSkeleton(mount) {
    if (mount.dataset.snwBuilt === '1' && mount.firstChild) return;
    mount.dataset.snwBuilt = '1';
    const wrap = el('div', 'snw-wrap');
    const head = el('div', 'snw-head');
    head.appendChild(el('span', 'snw-logo', 'Sonar'));
    head.appendChild(segment('mode', M.MODES, 'sonar_mode_label', (mode) => {
      if (!st || st.mode === mode) return;
      st = { ...st, mode };     // shown at once; the next frame says what Sonar did
      paint();
      dispatch(M.modeAction(mode));
    }));
    wrap.appendChild(head);
    const state = el('div', 'snw-state'); state.dataset.role = 'state';
    const words = el('p', 'snw-state-text'); words.setAttribute('role', 'status');
    const step = el('button', 'snw-state-btn'); step.type = 'button'; step.hidden = true;
    step.addEventListener('click', () => {
      const s = M.stepOf(M.statusOf(st).kind);
      if (s && s.step === 'gg') window.open(M.GG_PAGE, '_blank', 'noopener');
      else if (s && s.step === 'settings' && typeof window.openSettings === 'function') window.openSettings('streaming');
    });
    state.append(words, step);
    wrap.appendChild(state);
    const body = el('div', 'snw-body'); body.dataset.role = 'body';
    const notice = el('p', 'snw-notice'); notice.dataset.role = 'notice';
    notice.setAttribute('role', 'status');
    body.appendChild(notice);
    body.appendChild(segment('mixes', M.MIXES, 'sonar_mix_label', (mix) => { if (activeMix !== mix) { activeMix = mix; paint(); } }));
    const list = el('div', 'snw-list');
    for (const id of M.CHANNELS) list.appendChild(buildRow(id));
    body.append(list, buildChatMix(), buildRow('master'));
    wrap.appendChild(body);
    mount.replaceChildren(wrap);
  }

  // ── paint ────────────────────────────────────────────────────────────────
  function setPct(row, v) { const p = row.querySelector('.snw-pct'); if (p) p.textContent = Math.round(v) + '%'; }

  function setChatText(s) {
    const chat = Math.round((100 + Number(s.value)) / 2);
    s.setAttribute('aria-valuetext', channelName('game') + ' ' + (100 - chat) + '%, ' + channelName('chatRender') + ' ' + chat + '%');
  }

  function paintSeg(wrap, role, active) {
    const seg = wrap.querySelector(`[data-role="${role}"]`);
    seg.hidden = !active;
    seg.querySelectorAll('.snw-seg-btn').forEach((b) => {
      const v = b.dataset.value;
      const label = t(role === 'mode' ? 'sonar_mode_' + v : 'sonar_mix_' + v);
      if (b.textContent !== label) b.textContent = label;
      const on = v === active;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function paintRow(row, ch, mix) {
    row.hidden = !ch;
    if (!ch) return;
    const id = row.dataset.ch;
    row.classList.toggle('is-muted', ch.muted);
    const mute = row.querySelector('.snw-mute');
    const isMic = id === 'chatCapture';
    mute.innerHTML = ch.muted ? (isMic ? ICONS.micOff : ICONS.speakerOff) : (isMic ? ICONS.mic : ICONS.speaker);
    mute.setAttribute('aria-pressed', ch.muted ? 'true' : 'false');
    mute.setAttribute('aria-label', t(ch.muted ? 'sonar_unmute_ch' : 'sonar_mute_ch').replace('{name}', channelName(id)));
    mute.title = mute.getAttribute('aria-label');
    const name = row.querySelector('.snw-name');
    if (name.textContent !== channelName(id)) name.textContent = channelName(id);
    const s = row.querySelector('.snw-slider');
    s.setAttribute('aria-label', channelName(id));
    const dragging = dragKey === id + ':' + mix;
    if (!dragging) s.value = String(ch.volume);
    setPct(row, dragging ? Number(s.value) : ch.volume);
  }

  function paintBody(wrap) {
    const status = M.statusOf(st);
    const notice = wrap.querySelector('[data-role="notice"]');
    notice.hidden = !status.notApplied;
    notice.textContent = status.notApplied ? t(M.messageKey('notApplied')) : '';
    const mix = currentMix();
    paintSeg(wrap, 'mixes', mix);
    const faders = M.fadersOf(st, activeMix);
    const byId = new Map(faders.channels.map((c) => [c.id, c]));
    for (const row of wrap.querySelectorAll('.snw-list .snw-row')) paintRow(row, byId.get(row.dataset.ch) || null, mix);
    paintRow(wrap.querySelector('.snw-row--master'), faders.master, mix);
    paintChatMix(wrap.querySelector('[data-role="chat"]'));
  }

  function paintChatMix(chat) {
    const balance = M.chatMixOf(st);
    const reasonKey = M.chatMixReasonKey(st);
    const s = chat.querySelector('.snw-slider');
    const why = chat.querySelector('.snw-chat-why');
    chat.classList.toggle('is-off', balance === null);
    s.disabled = balance === null;
    why.hidden = !reasonKey;
    why.textContent = reasonKey ? t(reasonKey) : '';
    if (reasonKey) s.setAttribute('aria-describedby', why.id);
    else s.removeAttribute('aria-describedby');
    if (dragKey !== 'chat') s.value = String(M.chatMixBalanceOf(st));
    setChatText(s);
    chat.querySelector('.snw-name').textContent = t('sonar_chatmix', 'ChatMix');
  }

  function paint() {
    const status = M.statusOf(st);
    tiles().forEach((tile) => {
      const mount = tile.querySelector('.sonar-widget-mount');
      if (!mount) return;
      ensureSkeleton(mount);
      const wrap = mount.querySelector('.snw-wrap');
      const connected = status.kind === 'connected';
      wrap.classList.toggle('snw-disconnected', !connected);
      wrap.classList.toggle('is-stream', connected && M.modeOf(st) === 'stream');
      const state = wrap.querySelector('[data-role="state"]');
      state.hidden = connected;
      state.querySelector('.snw-state-text').textContent = connected ? '' : t(M.messageKey(status.kind));
      const step = connected ? null : M.stepOf(status.kind);
      const btn = state.querySelector('.snw-state-btn');
      btn.hidden = !step;
      if (step) btn.textContent = t(step.key);
      wrap.querySelector('[data-role="body"]').hidden = !connected;
      paintSeg(wrap, 'mode', connected ? M.modeOf(st) : '');
      if (connected) paintBody(wrap);
    });
  }

  // ── data flow ────────────────────────────────────────────────────────────
  function absorb(d) {
    if (d && typeof d === 'object') st = d;
  }

  function loadState(force) {
    if (seedInflight) return seedInflight;
    if (st && !force) return Promise.resolve();
    seedInflight = api('/api/sonar/state').then(absorb).finally(() => { seedInflight = null; });
    return seedInflight;
  }

  function renderWidgets() {
    if (!tiles().length) return;
    paint();
    if (!st) loadState().then(paint);
  }

  // SSE `sonar` frame: sent only when something changed. Nothing to draw while
  // the tab is in the background; the frame is kept for when it comes back.
  function onSSE(d) {
    absorb(d);
    if (document.hidden) return;
    if (tiles().length) paint();
  }

  window.SonarWidget = { renderWidgets, onSSE };
})();
