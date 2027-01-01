'use strict';
// Bit's messages on this screen. The server keeps the inbox and the one-a-day
// limit (server/ai/bit-messages.js); this asks it what may be shown now, waits for a
// moment nobody is busy, and hands the message to the card (js/bit-message-card/bit-message-card.js).
// Filing goes through here too, for every channel: hub-messages.js, catalog-drop.js,
// sparks-mail.js, store-update-mail.js, support-card.js, share-nudge.js.
//
// It runs on the dashboard and on a phone, and in the alerts window of "widgets
// only" (js/alerts/screen-alerts.js starts it there). A layer page or a sheet shows
// nothing, but the chat there still reads what Bit said and runs its buttons.
//
// Why a card that waits, and never a dialog on arrival: interruptions cost least at
// a break in the task (Iqbal & Bailey, CHI 2008), and most of what arrives at a bad
// moment is dismissed unread (Mehrotra et al., CHI 2016).
(function () {
  const SCREEN = document.documentElement.hasAttribute('data-screen-alerts');
  const SURFACE = SCREEN ? 'screen' : 'dashboard';
  const FIRST_LOOK_MS = 12000;
  const RETRY_MS = 15000;
  const LOOK_EVERY_MS = 30 * 60 * 1000;   // a new day opens a new message
  const VOICE_CLASSES = ['ai-voice-mode', 'ai-listening'];
  const LINE_MAX = 100;
  const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number']);
  const WAIT_FOR = '.rn-corner, .rn-overlay, .wn-stage, .bm-ask';
  const K_OLD_MAIL = 'xeneonedge.bitMail';
  const K_IMPORTED = 'xeneonedge.bitMessagesImported';

  const kinds = new Map();     // kind -> what it adds to the opened card
  const later = new Set();     // stages sent to the corner this session
  let tr = (key) => (typeof window.t === 'function' ? window.t(key) : key);
  let ready = () => true;
  let started = false;
  let up = null;               // { id, remove }
  let retry = 0;
  let loop = 0;
  let previewSeq = 0;

  const base = () => (typeof SERVER === 'string' ? SERVER : '');

  // `keepalive`: it arrives even from a page that is leaving (a small body only: the browser's limit is 64 KB).
  async function post(path, body, keepalive = false) {
    try {
      const res = await fetch(base() + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive,
      });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  async function view() {
    try {
      const surface = window.__xenonRemote ? 'phone' : SURFACE;
      const res = await fetch(`${base()}/bit/messages?surface=${surface}`, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  // ── What a button does on this screen ──────────────────────────
  async function sheet(req) {
    const out = await post('/screen-menu', { sheet: req });
    if (out && out.where === 'screen') return;
    window.location.href = (window.__xenonSignal || String)('xenon-app:open-dashboard?open=dashboard');
  }

  const ON_SCREEN = {
    store: (msg) => sheet({ open: 'store', entry: msg.entryId }),
    installed: () => sheet({ open: 'store', kind: '__installed' }),
    sparks: () => sheet({ open: 'sparks' }),
    url: (msg) => post('/actions/run', { type: 'openUrl', url: msg.action.url }),
  };

  // Every Store button funnels into the Store's own detail view, never an import.
  const ON_DASHBOARD = {
    store: (msg) => window.CommunityGallery && window.CommunityGallery.openEntryById(msg.entryId),
    installed: () => window.CommunityGallery && window.CommunityGallery.open('__installed'),
    sparks: () => window.XenonCredits && window.XenonCredits.openShop(),
    share: () => window.ShareCard && window.ShareCard.open({ source: 'setup' }),
    bit: () => window.BitSheet?.open(),
    year: () => window.XenonYear?.open(),
    url: (msg) => window.open(msg.action.url, '_blank', 'noopener,noreferrer'),
  };

  function run(msg) {
    const go = msg.action && (SCREEN ? ON_SCREEN : ON_DASHBOARD)[msg.action.type];
    if (go) go(msg);
  }

  function offSwitch(msg) {
    const own = kinds.get(msg.kind)?.off;
    if (own) return own();
    if (msg.kind !== 'hub' && msg.kind !== 'drop') return null;
    if (SCREEN) return { label: tr('drop_where_off'), run: () => sheet({ open: 'settings', cat: 'general' }) };
    if (msg.kind === 'hub' && window.HubMessages) return { label: tr('hubmsg_optout'), run: window.HubMessages.mute };
    if (msg.kind === 'drop' && window.CatalogDrop) return { label: tr('drop_where_off'), run: window.CatalogDrop.openSwitch };
    return null;
  }

  // ── When ───────────────────────────────────────────────────────
  function typing() {
    const a = document.activeElement;
    if (!a) return false;
    if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
    return a.tagName === 'INPUT' && TEXT_INPUTS.has(String(a.type).toLowerCase());
  }

  // Not now: the arbiter's busy (a game, a scene, the lock screen, any dialog), a
  // voice session, a caret in a text field, the news of an update on screen, or a
  // question waiting for its answer.
  function quiet(msg) {
    const I = window.XenonInterrupts;
    // The Store's news waits to be seen, so it also shows on a screen nobody is touching.
    if (I?.busy({ away: msg?.kind === 'drop' })) return true;
    if (window.BitCompanion?.meeting?.() === true) return true;   // Bit is still to be born: nothing of its own before
    if (VOICE_CLASSES.some((k) => document.body.classList.contains(k))) return true;
    if (document.querySelector(WAIT_FOR)) return true;
    // In the alerts window "hidden" may only be the Mac shell's park: asked back, and looked at again once seen.
    if (document.hidden) window.ScreenAlerts?.wake();
    return typing() || document.hidden;
  }

  const canShow = (msg) => ready() && !quiet(msg);

  function stop() {
    clearTimeout(retry);
    clearTimeout(loop);
    retry = 0;
    loop = 0;
    started = false;
    if (up) up.remove();
    up = null;
  }

  // ── Showing one ────────────────────────────────────────────────
  function finish(msg, answer) {
    up = null;
    if (msg.preview) return;
    // A kind may have told others in the same card (catalog-drop.js): they are read with it.
    const kind = kinds.get(msg.kind);
    const rest = kind?.along ? kind.along(msg) : [];
    Promise.all([post('/bit/messages/read', { id: msg.id, answer }), ...rest.map((id) => post('/bit/messages/read', { id }))]).then(check);
  }

  // Read at once, but the thank-you stays up until it has been seen.
  function answerPoll(msg, option) {
    up.pinned = true;
    if (msg.preview) return;
    // A kind may answer its own question (usage-marks/checkin.js); the rest are the hub's polls.
    const kind = kinds.get(msg.kind);
    if (kind && typeof kind.answer === 'function') kind.answer(msg, option);
    else post('/api/community/poll', { messageId: msg.id.replace(/^hub:/, ''), optionId: option.id });
    post('/bit/messages/read', { id: msg.id, answer: option.id });
  }

  function hands(msg) {
    const kind = kinds.get(msg.kind);
    return {
      tr,
      bit: window.XenonReleaseNotes.bit,
      read: () => finish(msg),
      run: () => { count(msg, 'open'); finish(msg); run(msg); },
      answer: (option) => answerPoll(msg, option),
      done: () => { up = null; check(); },
      later: () => { later.add(msg.id); up = null; present(msg); },
      off: offSwitch(msg),
      extra: kind?.extra && ((body, foot, close) => kind.extra(body, foot, close, msg)),
      after: kind?.after && !msg.preview ? (option, card) => kind.after(msg, option, card) : undefined,
      card: kind?.card,
    };
  }

  const calm = () => !(typeof hubSettings === 'object' && hubSettings?.notifications?.quiet === 'always')
    && !window.CaptureToast?.recording?.() && !document.body.classList.contains('ambient-idle');
  // Anonymous counts of the Store's news (usage-marks): each one the first time it is seen, and opened.
  const count = (msg, what) => { if (msg.kind === 'drop' && !msg.preview && (what === 'open' || !msg.shownAt)) window.XenonUsageMarks?.mark('drop.' + what); };

  function showStage(msg) {
    const h = hands(msg);
    up = { id: msg.id, remove: window.XenonBitCard.stage(msg, h) };
  }

  function present(msg) {
    if (msg.kind === 'rate') {
      const R = window.XenonRatingCard;
      up = { id: msg.id, remove: R.card(msg, R.hands(msg, { tr, post, finish, pin: () => { if (up) up.pinned = true; } })) };
      return;
    }
    // The stage opens by itself once in an install's life (shownAt is the engine's) and only
    // in front of somebody, never over Do not disturb or a recording: otherwise it is a
    // card whose button opens it.
    const big = msg.where === 'stage';
    if (big && !SCREEN && !later.has(msg.id) && !msg.shownAt && calm()) { count(msg, 'stage'); showStage(msg); return; }
    count(msg, 'card');
    const h = hands(msg);
    // In "widgets only" the stage starts from the corner, and opens when asked.
    if (big) h.openStage = () => { up.remove(); showStage(msg); };
    up = { id: msg.id, remove: window.XenonBitCard.card(msg, h) };
  }

  async function check() {
    if (!started) return;
    clearTimeout(retry);
    retry = 0;
    const data = await view();
    if (!started || !data) return;
    const next = data.next;
    if (up && up.pinned) return;
    if (up && (!next || next.id !== up.id)) { up.remove(); up = null; }
    if (up || !next) return;
    if (!canShow(next)) { retry = setTimeout(check, RETRY_MS); return; }
    if (!next.shownAt) post('/bit/messages/shown', { id: next.id });
    present(next);
  }

  function lookLater() {
    loop = setTimeout(() => { check(); lookLater(); }, LOOK_EVERY_MS);
  }

  function start(opts) {
    if (started) return;
    if (opts && opts.tr) tr = opts.tr;
    if (opts && opts.ready) ready = opts.ready;
    started = true;
    lookLater();
    setTimeout(check, FIRST_LOOK_MS);
  }

  // ── The old mail ───────────────────────────────────────────────
  function fromLetter(letter) {
    const entryId = letter.data && letter.data.entryId;
    const msg = { id: letter.id, kind: letter.kind, at: letter.at, title: letter.title, line: letter.line };
    if (entryId) Object.assign(msg, { entryId, action: { type: 'store', label: tr('bm_store_open') } });
    return msg;
  }

  // Once, on each device that had a mailbox: its letters go to the chat, read.
  async function importOldMail() {
    let box = null;
    try {
      if (localStorage.getItem(K_IMPORTED) === '1') return;
      box = JSON.parse(localStorage.getItem(K_OLD_MAIL) || 'null');
    } catch { return; }
    const letters = box && Array.isArray(box.letters) ? box.letters.map(fromLetter) : [];
    const I = window.XenonInterrupts;
    const out = await post('/bit/messages/import', { letters, gone: box && box.gone, seen: I ? I.readSeen() : [] });
    if (!out) return;   // the server is restarting: next load
    try {
      localStorage.setItem(K_IMPORTED, '1');
      localStorage.removeItem(K_OLD_MAIL);
    } catch { /* imported ids are skipped by the server anyway */ }
  }

  // ── For the channels and the chat ──────────────────────────────
  // The card's one line from a longer text: its first sentence, or its start.
  function firstLine(text) {
    const words = String(text || '').trim();
    const sentence = /^.{12,}?(?:[.!?](?=\s|$)|[。！？])/.exec(words);
    const line = sentence ? sentence[0] : words;
    if (line.length <= LINE_MAX) return line;
    return `${line.slice(0, LINE_MAX).replace(/\s+\S*$/, '')}…`;
  }

  const file = async (messages, live, leaving = false) => !!(await post('/bit/messages/file', { messages, live }, leaving));
  // null when the engine did not answer: not the same as nothing told.
  const told = async () => { const data = await view(); return Array.isArray(data?.messages) ? data.messages : null; };
  const kind = (name, parts) => { kinds.set(name, parts); };

  // A card that draws more than its words (a kind's `again`): the chat asks whether there is still something to do
  // in it, and opens it again. False where this screen does not know the kind.
  const still = async (msg) => (await kinds.get(msg.kind)?.again?.(msg)) === true;
  async function reopen(msg) {
    if (!await still(msg)) return false;
    if (up) up.remove();
    up = { id: msg.id, pinned: true, remove: window.XenonBitCard.card(msg, { ...hands(msg), opened: true }) };
    return true;
  }

  // On screen right now, not through the inbox: HubMessages._preview and app-shots.
  function preview(raw) {
    if (up) up.remove();
    const msg = { kind: 'hub', title: 'Preview', ...raw, id: `preview-${++previewSeq}`, preview: true };
    present(msg);
    up.pinned = true;
    return msg;
  }

  window.BitMessages = Object.freeze({ start, stop, check, file, told, kind, run, still, reopen, preview, firstLine, openSheet: sheet, surface: SURFACE });

  if (SCREEN || (typeof isLayerPage === 'function' && isLayerPage())) return;
  window.addEventListener('load', () => {
    importOldMail();
    start();
    if (window.XenonInterrupts) for (const sel of ['.bm-stage', '.bm-scrim']) window.XenonInterrupts.registerOverlay(sel);
  }, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
