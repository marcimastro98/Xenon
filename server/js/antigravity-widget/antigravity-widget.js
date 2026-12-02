'use strict';
/**
 * Antigravity (`agy`) dashboard widget: 3-tab cockpit (`Live` | `Usage` | `Chats`)
 * with multi-turn agent chat, live hook status, quota windows, and resumable history.
 */

(function () {
  const { el, tr, renderQuotaPill, renderUsageFace, renderChatsFace, renderSelect, renderMessages, renderStrip, renderApprovals } = window.AntigravityWidgetParts;
  const FULL_POLL_MS = 30000;
  const RUN_POLL_MS = 1200;
  const FACE_KEY = 'xeneonedge.antigravity.face.v1';
  const FACES = ['live', 'usage', 'chats'];
  const NEW_THREAD = '__new__';
  let state = null;
  let face = (typeof localStorage !== 'undefined' && FACES.includes(localStorage.getItem(FACE_KEY)))
    ? localStorage.getItem(FACE_KEY)
    : 'live';
  let draft = '';
  let activeThreadId = '';
  let targetConv = null;
  let model = 'auto';
  let mode = 'auto';
  let effort = 'medium';
  let loading = false;
  let sending = false;
  let linking = false;
  let askError = '';
  let fullTimer = null;
  let liveTimer = null;
  const historyCache = new Map();

  function setFace(next) {
    face = FACES.includes(next) ? next : 'live';
    try { localStorage.setItem(FACE_KEY, face); } catch { /* ignore */ }
    renderAll();
    if (face === 'chats' && !loading) load({ refresh: true });
  }

  function newSession() {
    activeThreadId = NEW_THREAD;
    targetConv = null;
    setFace('live');
  }

  function mounts() {
    return Array.from(document.querySelectorAll('.antigravity-widget-mount'))
      .filter((m) => document.contains(m) && !m.closest('[data-dashboard-hidden="true"]'));
  }

  async function toggleLink() {
    if (linking || !state) return;
    linking = true;
    renderAll();
    try {
      const endpoint = state.linked ? '/api/antigravity/unlink' : '/api/antigravity/link';
      const r = await fetch(endpoint, { method: 'POST' });
      if (r.ok) { const d = await r.json(); state = { ...state, linked: !!d.linked }; }
    } catch { /* ignore */ }
    finally { linking = false; renderAll(); }
  }

  function currentThread() {
    if (activeThreadId === NEW_THREAD) return null;
    const runs = (state && Array.isArray(state.runs)) ? state.runs : [];
    if (activeThreadId) {
      const hit = runs.find((r) => r.id === activeThreadId || r.conversationId === activeThreadId);
      if (hit) return hit;
    }
    return (!targetConv && runs.length) ? runs[0] : null;
  }

  async function sendPrompt() {
    const prompt = draft.trim();
    if (!prompt || sending) return;
    sending = true; askError = '';
    const prevDraft = draft; draft = '';
    const sentThread = activeThreadId;
    const sentConv = targetConv ? targetConv.id : '';
    const sameTarget = () => activeThreadId === sentThread && (targetConv ? targetConv.id : '') === sentConv;
    const thread = currentThread();
    const body = { prompt, threadId: thread ? thread.id : '', conversationId: (thread && thread.conversationId) || sentConv, model: model === 'auto' ? '' : model, mode, effort };
    renderAll();
    try {
      const r = await fetch('/api/antigravity/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const res = await r.json().catch(() => null);
      if (!r.ok || (res && res.ok === false)) {
        if (sameTarget()) {
          draft = prevDraft;
          const code = (res && res.error) || `HTTP ${r.status}`;
          askError = code === 'link_required' ? tr('agy_link_required', 'Enable "Connect live" to approve commands, or use plan mode.') : String(code);
        }
      } else if (res && res.threadId && sameTarget()) activeThreadId = res.threadId;
      await load({ live: true });
    } catch (e) { if (sameTarget()) { draft = prevDraft; askError = String((e && e.message) || 'Network error'); } }
    finally { sending = false; renderAll(); }
  }

  async function postLive(path, payload) {
    try {
      await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      await load({ live: true });
    } catch { /* ignore */ }
  }
  const decideApproval = (id, allow) => postLive('/api/antigravity/decide', { id, allow });
  const cancelRun = (threadId) => postLive('/api/antigravity/cancel', { threadId });

  /** Switches to `Live` on a saved chat and fetches its `transcript.jsonl` history if not cached. */
  async function openChat(conv, force = false) {
    if (!conv || !conv.id) return;
    targetConv = conv;
    activeThreadId = conv.id;
    setFace('live');
    if (currentThread() || (!force && historyCache.has(conv.id))) return;
    if (!force) { historyCache.set(conv.id, { loading: true, messages: [] }); renderAll(); }
    try {
      const r = await fetch('/api/antigravity/history?id=' + encodeURIComponent(conv.id));
      const d = r.ok ? await r.json() : null;
      historyCache.set(conv.id, { loading: false, messages: (d && Array.isArray(d.messages)) ? d.messages : [] });
    } catch {
      if (!force) historyCache.set(conv.id, { loading: false, messages: [] });
    }
    renderAll();
  }

  function renderLiveFace(body) {
    const live = state.live || { sessions: [], approvals: [] };
    const sessions = Array.isArray(live.sessions) ? live.sessions : [];
    const approvals = Array.isArray(live.approvals) ? live.approvals : [];
    const runs = Array.isArray(state.runs) ? state.runs : [];
    const active = currentThread();

    renderApprovals(body, approvals, decideApproval);
    renderStrip(body, runs, sessions, active, targetConv, (id) => { activeThreadId = id; targetConv = null; renderAll(); }, openChat);

    const consoleBox = el('div', 'agy-console');
    const modelOpts = ['auto', ...((Array.isArray(state.models) ? state.models : []).filter((m) => m !== 'auto'))];
    const pills = el('div', 'agy-pills');
    pills.append(
      renderSelect(modelOpts, modelOpts.includes(model) ? model : 'auto', (v) => { model = v; }),
      renderSelect(['auto', 'accept-edits', 'plan'], mode, (v) => { mode = v; }),
      renderSelect(['low', 'medium', 'high'], effort, (v) => { effort = v; }),
      el('span', 'agy-spacer'),
    );
    if (active && active.status === 'running') {
      const stop = el('button', 'agy-stop', tr('agy_stop', 'Stop'));
      stop.type = 'button';
      stop.addEventListener('click', () => cancelRun(active.id));
      pills.appendChild(stop);
    }
    const liveBtn = el('button', state.linked ? 'agy-link-btn is-on' : 'agy-link-btn',
      state.linked ? tr('agy_live_on', 'Live on') : tr('agy_connect_live', 'Connect live'));
    liveBtn.type = 'button';
    liveBtn.disabled = linking;
    liveBtn.addEventListener('click', toggleLink);
    pills.appendChild(liveBtn);
    consoleBox.appendChild(pills);

    const msgs = el('div', 'agy-msgs');
    const hist = (!active && targetConv) ? historyCache.get(targetConv.id) : null;
    if (active && Array.isArray(active.messages) && active.messages.length) renderMessages(msgs, active.messages, active.status === 'running', active.error);
    else if (hist && hist.loading) msgs.appendChild(el('div', 'agy-state', tr('settings_cli_checking', 'Checking Antigravity…')));
    else if (hist && hist.messages.length) renderMessages(msgs, hist.messages, false, '');
    else msgs.appendChild(el('div', 'agy-state', tr('agy_no_live', 'No active Antigravity sessions right now.')));
    if (askError) msgs.appendChild(el('div', 'agy-run-err', askError));
    consoleBox.appendChild(msgs);
    body.appendChild(consoleBox);

    const comp = el('div', 'agy-composer');
    const convLabel = targetConv ? (targetConv.title || targetConv.id.slice(0, 8)) : '';
    if (convLabel) {
      const chip = el('button', 'agy-target', convLabel);
      chip.type = 'button'; chip.title = tr('agy_new_chat', 'New chat');
      chip.addEventListener('click', newSession);
      comp.appendChild(chip);
    }
    const input = el('input', 'agy-input');
    input.type = 'text'; input.value = draft; input.placeholder = tr('agy_placeholder', 'Ask Antigravity…');
    input.addEventListener('input', () => { draft = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendPrompt(); } });
    const send = el('button', 'agy-send', tr('agy_send', 'Send'));
    send.type = 'button'; send.disabled = sending || (active && active.status === 'running');
    send.addEventListener('click', sendPrompt);
    comp.append(input, send);
    body.appendChild(comp);
  }

  /** Re-renders one visible tile while preserving input focus, caret, and scroll positions. */
  function renderOne(mount) {
    const activeInput = mount.querySelector('.agy-input');
    const keepFocus = activeInput && document.activeElement === activeInput;
    const selStart = keepFocus ? activeInput.selectionStart : null;
    const oldMsgs = mount.querySelector('.agy-msgs');
    const oldList = mount.querySelector('.agy-list');
    const active = currentThread();
    const nextKey = `${face}:${(active && active.id) || (targetConv && targetConv.id) || activeThreadId || ''}`;
    const sameView = mount.dataset.agyKey === nextKey;
    const msgAtBottom = !oldMsgs || !sameView || (oldMsgs.scrollHeight - oldMsgs.scrollTop - oldMsgs.clientHeight < 24);
    const savedMsgTop = oldMsgs ? oldMsgs.scrollTop : 0;
    const savedListTop = oldList ? oldList.scrollTop : 0;
    mount.dataset.agyKey = nextKey;

    const wrap = el('div', 'agy-wrap');
    const top = el('div', 'agy-top');
    top.appendChild(el('div', 'agy-title', 'Antigravity'));

    if (state && state.installed && state.loggedIn) {
      const qpill = renderQuotaPill(state, () => setFace('usage'));
      if (qpill) top.appendChild(qpill);
      const faces = el('div', 'agy-faces');
      for (const [id, label] of [['live', tr('agy_live', 'Live')], ['usage', tr('agy_usage', 'Usage')], ['chats', tr('agy_chats', 'Chats')]]) {
        const b = el('button', face === id ? 'agy-face is-on' : 'agy-face', label);
        b.type = 'button';
        b.addEventListener('click', () => setFace(id));
        faces.appendChild(b);
      }
      top.appendChild(faces);
    }

    top.appendChild(el('span', 'agy-spacer'));

    if (state && state.installed && state.loggedIn) {
      const newBtn = el('button', 'agy-new-btn', tr('agy_new_session', '+ New session'));
      newBtn.type = 'button';
      newBtn.addEventListener('click', newSession);
      top.appendChild(newBtn);
    }

    const btn = el('button', 'agy-refresh', '↻');
    btn.type = 'button'; btn.title = tr('refresh', 'Refresh'); btn.disabled = loading;
    btn.addEventListener('click', () => load({ refresh: true }));
    top.appendChild(btn);
    wrap.appendChild(top);

    if (!state) {
      wrap.appendChild(el('div', 'agy-state', tr('settings_cli_checking', 'Checking Antigravity…')));
    } else if (!state.installed) {
      wrap.appendChild(el('div', 'agy-state', tr('agy_not_installed', 'Antigravity CLI (agy) is not installed on this PC.')));
    } else if (!state.loggedIn) {
      wrap.appendChild(el('div', 'agy-state', tr('agy_not_logged_in', 'Run agy in a terminal to sign in.')));
    } else {
      const body = el('div', 'agy-body');
      if (face === 'usage') renderUsageFace(body, state);
      else if (face === 'chats') renderChatsFace(body, state, openChat);
      else renderLiveFace(body);
      wrap.appendChild(body);
    }

    mount.replaceChildren(wrap);
    const nextMsgs = mount.querySelector('.agy-msgs');
    if (nextMsgs) nextMsgs.scrollTop = msgAtBottom ? nextMsgs.scrollHeight : savedMsgTop;
    const nextList = mount.querySelector('.agy-list');
    if (nextList && sameView) nextList.scrollTop = savedListTop;
    if (keepFocus) {
      const nextInput = mount.querySelector('.agy-input');
      if (nextInput) { nextInput.focus(); if (selStart != null) nextInput.setSelectionRange(selStart, selStart); }
    }
  }

  function renderAll() { mounts().forEach((m) => { if (!m.querySelector('.cs-wrap.cs-open')) renderOne(m); }); }
  function hasRunning() { return !!(state && Array.isArray(state.runs) && state.runs.some((r) => r.status === 'running')); }

  async function load({ refresh = false, live = false } = {}) {
    if (loading && !live) return;
    const prevRunning = hasRunning();
    if (!live) { loading = true; renderAll(); }
    try {
      const q = refresh ? '?refresh=1' : (live ? '?live=1' : '');
      const r = await fetch('/api/antigravity' + q);
      if (r.ok) state = await r.json();
    } catch { /* keep last snapshot */ }
    finally {
      if (!live) loading = false;
      renderAll();
      if (live && prevRunning && !hasRunning()) load({ refresh: true });
      if (live && face === 'live' && targetConv && !currentThread()) {
        const s = state && state.live && Array.isArray(state.live.sessions) && state.live.sessions.find((x) => x.id === targetConv.id);
        if (s && s.state === 'working') openChat(targetConv, true);
      }
    }
  }

  function ensurePoll() {
    if (!fullTimer) fullTimer = setInterval(() => { if (!document.hidden && mounts().length) load({ refresh: false }); }, FULL_POLL_MS);
    if (!liveTimer) {
      let tick = 0;
      liveTimer = setInterval(() => {
        if (document.hidden || !mounts().length) return;
        tick++;
        if (hasRunning() || (state && state.linked && tick % 2 === 0)) load({ live: true });
      }, RUN_POLL_MS);
    }
  }

  function renderWidgets() { ensurePoll(); renderAll(); if (!state && !loading) load({ refresh: false }); }
  function init() { ensurePoll(); if (mounts().length) load({ refresh: false }); }
  window.AntigravityWidget = { init, renderWidgets, refresh: () => load({ refresh: true }) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
