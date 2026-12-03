'use strict';
// Antigravity (`agy`) tile: Google's coding agent on this PC, in three faces.
//
//   LIVE   cards for the tool calls an agy session waits on (js/antigravity-widget/cards.js),
//          the sessions agy's hooks report, and a conversation: a new one, one agy listed, or
//          the next turn of one the tile started. A turn runs on the PC only.
//   USAGE  tokens per day from agy's own transcripts: today, 7 and 30 days, by model.
//   CHATS  the conversations `agy conversations list` names, newest first.
//
// Where the data comes from: GET /api/antigravity once the tile shows and on refresh; then the
// SSE `antigravity` push carries what moves (sessions, cards, the tile's turns). No polling.
// The hooks feed the live part only once the person linked them (server/antigravity/link.js).
(() => {
  const { el, t, toolLabel, errText, usageFace, chatsFace, messages } = window.AntigravityWidgetParts;
  const AK = window.ApprovalKeys;
  const FACE_KEY = 'xeneonedge.antigravity.face.v1';
  const FACES = ['live', 'usage', 'chats'];
  const SCROLLERS = ['.agy-msgs', '.agy-list', '.agy-decs'];

  let payload = null;
  let seeded = false;
  let loading = false;
  let face = FACES.includes(readFace()) ? readFace() : 'live';
  let open = null;            // { threadId } | { conversationId, title } | null: a new conversation
  let draft = '';
  let sending = false;
  let linking = false;
  let notice = '';
  const choice = { model: '', mode: 'accept-edits', effort: '' };
  const history = new Map();  // conversationId -> { loading, messages }
  const deciding = new Set();
  const press = AK.createPressGuard('.antigravity-widget-mount, .agy-overlay', () => renderNow());
  const cards = window.AntigravityCards.createCards({ decide, deciding, repaint: () => renderNow() });

  function readFace() { try { return localStorage.getItem(FACE_KEY); } catch { return null; } }
  function tiles() {
    return Array.from(document.querySelectorAll('[data-dashboard-widget="antigravity"]')).filter((n) => n.closest('.pager-page, .layer-slot'));
  }
  function inView(tile) {
    const page = tile.closest('.pager-page');
    return !(page?.classList.contains('is-parked') && !document.body.classList.contains('layout-editing'));
  }
  const live = () => payload?.live || { sessions: [], approvals: [] };
  const runs = () => (Array.isArray(payload?.runs) ? payload.runs : []);
  const approvals = () => (Array.isArray(live().approvals) ? live().approvals : []);

  async function post(path, body) {
    try {
      const r = await fetch(SERVER + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      if (r.status === 403) return { ok: false, error: 'pc_only' };
      return (await r.json().catch(() => null)) || { ok: false };
    } catch { return { ok: false, error: 'offline' }; }
  }

  async function load(fresh) {
    if (loading) return;
    loading = true;
    renderNow();
    try {
      const r = await fetch(SERVER + '/api/antigravity' + (fresh ? '?refresh=1' : ''), { cache: 'no-store' });
      if (r.ok) payload = await r.json();
    } catch { /* keep what is on screen */ } finally { loading = false; renderNow(); }
  }

  async function decide(id, behavior) {
    if (deciding.has(id)) return;
    deciding.add(id);
    renderNow();
    const d = await post('/api/antigravity/decide', { id, behavior });
    deciding.delete(id);
    // agy stopped waiting (Ctrl-C, its own timeout) or another screen answered first.
    if (!d.ok && window.XenonToast) window.XenonToast.show({ type: 'warn', title: t('codex_decide_late', 'That request is no longer waiting') });
    if (payload?.live) payload.live.approvals = approvals().filter((a) => a.id !== id);
    renderNow();
  }

  function thread() {
    if (!open) return null;
    return runs().find((r) => r.id === open.threadId || (open.conversationId && r.conversationId === open.conversationId)) || null;
  }

  async function send() {
    const prompt = draft.trim();
    if (!prompt || sending) return;
    sending = true;
    notice = '';
    const th = thread();
    const body = { prompt, threadId: th ? th.id : '', conversationId: th?.conversationId || open?.conversationId || '', ...choice };
    draft = '';
    renderNow();
    const d = await post('/api/antigravity/ask', body);
    sending = false;
    if (d.ok) open = { threadId: d.threadId };
    else { draft = prompt; notice = d.error === 'pc_only' ? t('agy_err_pc_only', 'This works only at the PC.') : errText(d.error); }
    renderNow();
  }

  async function openConversation(c) {
    open = { conversationId: c.id, title: c.title || '' };
    setFace('live');
    if (thread() || history.has(c.id)) return;
    history.set(c.id, { loading: true, messages: [] });
    renderNow();
    let d = null;
    try { d = await (await fetch(SERVER + '/api/antigravity/history?id=' + encodeURIComponent(c.id), { cache: 'no-store' })).json(); } catch { /* shown as empty */ }
    history.set(c.id, { loading: false, messages: d && Array.isArray(d.messages) ? d.messages : [] });
    renderNow();
  }

  async function toggleLink() {
    if (linking || !payload) return;
    linking = true;
    renderNow();
    const d = await post(payload.link.linked ? '/api/antigravity/unlink' : '/api/antigravity/link');
    linking = false;
    if (d && typeof d.linked === 'boolean') payload.link = { linked: d.linked, current: !!d.current, unreadable: !!d.unreadable };
    notice = d.error === 'pc_only' ? t('agy_err_pc_only', 'This works only at the PC.')
      : d.error === 'unreadable' ? t('agy_link_unreadable', 'agy\'s hooks file could not be read, so Xenon left it as it is.') : '';
    renderNow();
  }

  function setFace(next) {
    face = FACES.includes(next) ? next : 'live';
    try { localStorage.setItem(FACE_KEY, face); } catch { /* private mode */ }
    renderNow();
  }

  function select(options, value, onChange, label) {
    const s = el('select', 'agy-sel');
    s.setAttribute('aria-label', label);
    for (const [v, text] of options) {
      const o = el('option', '', text);
      o.value = v;
      s.appendChild(o);
    }
    s.value = value;
    s.addEventListener('change', () => onChange(s.value));
    if (typeof initCustomSelect === 'function') requestAnimationFrame(() => { if (s.isConnected) initCustomSelect(s); });
    return s;
  }

  function controls(th) {
    const row = el('div', 'agy-pills');
    const models = (Array.isArray(payload.models) ? payload.models : []).map((m) => [m.id, m.label || m.id]);
    row.append(
      select([['', t('agy_model_default', 'Default model')], ...models], choice.model, (v) => { choice.model = v; }, t('claude_models', 'Models')),
      select([['accept-edits', t('agy_mode_edits', 'Ask before commands')], ['plan', t('agy_mode_plan', 'Plan only')]], choice.mode, (v) => { choice.mode = v; }, t('agy_mode', 'Mode')),
      select([['', t('agy_effort_default', 'Usual effort')], ['low', t('agy_effort_low', 'Low effort')], ['medium', t('agy_effort_medium', 'Medium effort')], ['high', t('agy_effort_high', 'High effort')]], choice.effort, (v) => { choice.effort = v; }, t('claude_agent_effort', 'Effort')),
    );
    if (th?.status === 'running') row.appendChild(button('agy-stop', t('agy_stop', 'Stop'), () => post('/api/antigravity/cancel', { threadId: th.id })));
    return row;
  }

  function button(cls, label, onClick, keep) {
    const b = el('button', cls, label);
    b.type = 'button';
    if (keep) b.dataset.keep = keep;
    b.addEventListener('click', onClick);
    return b;
  }

  function sessionStrip(box) {
    const mine = new Set(runs().map((r) => r.conversationId).filter(Boolean));
    const others = (Array.isArray(live().sessions) ? live().sessions : []).filter((s) => !mine.has(s.id));
    const all = runs().map((r) => ({ id: r.id, label: r.title, working: r.status === 'running', on: !!open && open.threadId === r.id, pick: () => { open = { threadId: r.id }; renderNow(); } }))
      .concat(others.map((s) => ({ id: s.id, label: (s.tool ? toolLabel(s.tool) + ' · ' : '') + (s.project || s.id.slice(0, 8)), working: s.state === 'working', on: !!open && open.conversationId === s.id, pick: () => openConversation({ id: s.id, title: s.project }) })));
    if (!all.length) return;
    const strip = el('div', 'agy-strip');
    for (const c of all) {
      const chip = button('agy-chip' + (c.on ? ' is-on' : ''), '', c.pick);
      chip.append(el('span', 'agy-chip-t', c.label), el('span', 'agy-chip-s' + (c.working ? ' is-working' : ''), c.working ? t('agy_working', 'Working') : t('agy_idle', 'Idle')));
      strip.appendChild(chip);
    }
    box.appendChild(strip);
  }

  function liveFace(box) {
    cards.inTile(box, approvals());
    sessionStrip(box);
    const th = thread();
    box.appendChild(controls(th));
    const msgs = el('div', 'agy-msgs');
    const past = !th && open && open.conversationId ? history.get(open.conversationId) : null;
    if (th) messages(msgs, th.messages || [], th.status === 'running');
    else if (past?.loading) msgs.appendChild(el('div', 'agy-state', t('agy_loading', 'Reading the conversation…')));
    else if (past) messages(msgs, past.messages, false);
    // With a card waiting, the card is the page: the hint would only be squeezed under it.
    else if (!approvals().length) msgs.appendChild(el('div', 'agy-state', t('agy_empty', 'Ask Antigravity something, or open a conversation from Chats.')));
    if (th?.status === 'error') msgs.appendChild(el('div', 'agy-run-err', errText(th.error)));
    if (th?.status === 'error' && th.note) msgs.appendChild(el('div', 'agy-run-note', th.note));
    box.appendChild(msgs);
    box.appendChild(composer(th));
  }

  function composer(th) {
    const row = el('div', 'agy-composer');
    if (open) row.appendChild(button('agy-target', t('agy_new_chat', 'New chat'), () => { open = null; renderNow(); }));
    const input = el('input', 'agy-input');
    input.type = 'text';
    input.value = draft;
    input.dataset.keep = 'agy-input';
    input.placeholder = t('agy_placeholder', 'Ask Antigravity…');
    input.setAttribute('aria-label', input.placeholder);
    input.addEventListener('input', () => { draft = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
    const go = button('agy-send', t('agy_send', 'Send'), send, 'agy-send');
    go.disabled = sending || th?.status === 'running';
    row.append(input, go);
    return row;
  }

  function head() {
    const top = el('div', 'agy-top');
    top.appendChild(el('div', 'agy-title', 'Antigravity'));
    if (payload?.installed && payload.loggedIn !== false) {
      const faces = el('div', 'agy-faces');
      faces.setAttribute('role', 'tablist');
      for (const [id, key, fb] of [['live', 'agy_live', 'Live'], ['usage', 'agy_usage', 'Usage'], ['chats', 'agy_chats', 'Chats']]) {
        const b = button('agy-face' + (face === id ? ' is-on' : ''), t(key, fb), () => setFace(id));
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(face === id));
        faces.appendChild(b);
      }
      top.appendChild(faces);
      const l = payload.link || {};
      const linkBtn = button('agy-link-btn' + (l.linked ? ' is-on' : ''), l.linked ? t('agy_live_on', 'Live on') : t('agy_connect_live', 'Connect live'), toggleLink);
      linkBtn.title = t('agy_link_hint', 'Shows agy\'s sessions here and asks you before a tool runs');
      linkBtn.disabled = linking;
      top.appendChild(linkBtn);
    }
    const r = button('agy-refresh', '', () => load(true));
    r.title = t('apps_refresh', 'Refresh');
    r.setAttribute('aria-label', r.title);
    r.disabled = loading;
    top.appendChild(r);
    return top;
  }

  function stateLine() {
    if (!payload) return t('agy_checking', 'Checking Antigravity…');
    if (!payload.installed) return t('agy_not_installed', 'Antigravity (agy) is not installed on this computer.');
    if (payload.loggedIn === false) return t('agy_not_logged_in', 'Run agy in a terminal once to sign in.');
    return '';
  }

  function paintOne(mount) {
    const focus = AK.keepFocus(mount);
    const kept = AK.keepScroll(mount, SCROLLERS);
    const msgs = mount.querySelector('.agy-msgs');
    const atBottom = !msgs || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 24;
    const wrap = el('div', 'agy-wrap');
    wrap.appendChild(head());
    const line = stateLine();
    if (line) wrap.appendChild(el('div', 'agy-state', line));
    else {
      const body = el('div', 'agy-body');
      if (face === 'usage') usageFace(body, payload.usage);
      else if (face === 'chats') chatsFace(body, payload.conversations, openConversation);
      else liveFace(body);
      if (notice) body.appendChild(el('div', 'agy-run-err', notice));
      wrap.appendChild(body);
    }
    mount.replaceChildren(wrap);
    AK.restoreScroll(mount, SCROLLERS, kept);
    const next = mount.querySelector('.agy-msgs');
    if (next && atBottom) next.scrollTop = next.scrollHeight;
    focus();
  }

  function renderNow() {
    if (press.pressing) { press.defer(); return; }
    const shown = tiles();
    shown.forEach((tile) => {
      const mount = tile.querySelector('.antigravity-widget-mount');
      if (mount && !mount.querySelector('.cs-wrap.cs-open')) paintOne(mount);
    });
    cards.syncSheet(approvals(), shown.some(inView));
  }

  // ── public ──
  function renderWidgets() {
    if (!tiles().length) { seeded = false; if (!approvals().length) cards.close(); return; }
    renderNow();
    if (!seeded) { seeded = true; load(false); }
  }
  function onSSE(d) {
    if (d?.part !== 'live') return;
    const wasRunning = runs().some((r) => r.status === 'running');
    payload = payload ? { ...payload, live: d.live, runs: d.runs } : null;
    if (!payload) { if (d.live?.approvals?.length) load(false); return; }
    renderNow();
    // A turn that just ended changed agy's own list and usage.
    if (wasRunning && !runs().some((r) => r.status === 'running')) load(false);
  }
  window.addEventListener('xenon:page-change', () => renderNow());

  window.AntigravityWidget = { renderWidgets, onSSE };
})();
