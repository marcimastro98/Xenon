'use strict';
// The free week asked from the app, with no code to copy. One key starts it: the server asks
// the hub for this PC's trial (POST /trial/tap) and the code goes where a pasted one goes.
// When the hub has no room for taps the sheet takes an email instead (trial-first-views.js);
// the server (trial-link/trial-link.js) asks the hub to send it with a random claim. The email's "Start the trial" button confirms the address, and
// this sheet, which asks the server now and then, gets the trial code back once.
// It redeems that code where a pasted code goes (POST /api/features/lyrics/unlock,
// the Lyrics tile's paste path), and a caller with its own field (the unlock
// dialog) gets the code to paste there too. "Paste the code instead" is always one
// tap away, so the email's code keeps working as before.
//
// The asking: only while a request waits, every 5 s growing to every 30 s, for
// at most 30 minutes, then "Check again". Closing the sheet with a request still
// waiting keeps that quiet asking (the email's page says the trial starts by
// itself); "Use another address", the end of the page or the limit stop it. A
// request waiting from before a reload is picked up at start. On a paired phone
// the hub's own /trial page opens instead (the server refuses these routes there).
// Everything shown is built with textContent.
(() => {
  const FIRST_DELAY_MS = 5000;
  const GROWTH = 1.5;
  const MAX_DELAY_MS = 30000;
  const LIMIT_MS = 30 * 60 * 1000;
  const BOOT_DELAY_MS = 8000;

  // Pure: the wait before the next look.
  function nextDelay(prev) { return prev > 0 ? Math.min(MAX_DELAY_MS, Math.round(prev * GROWTH)) : FIRST_DELAY_MS; }

  // Pure but for the timers it is given: one loop of looks. It stops by itself on
  // an answer that ends the wait ('ready', 'started', 'none') or at the limit.
  function createPoller({ poll, onAnswer, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, limitMs = LIMIT_MS }) {
    let timer = null;
    let delay = 0;
    let startedAt = 0;
    let running = false;
    function stop() { running = false; if (timer) clearTimer(timer); timer = null; }
    function arm() { delay = nextDelay(delay); timer = setTimer(tick, delay); }
    async function tick() {
      timer = null;
      if (!running) return;
      let out = null;
      try { out = await poll(); } catch { out = null; }
      if (!running) return;
      const state = out?.state;
      if (state === 'ready' || state === 'started' || state === 'none') { stop(); onAnswer(out); return; }
      if (now() - startedAt >= limitMs) { stop(); onAnswer({ state: 'limit' }); return; }
      arm();
    }
    function start() { stop(); running = true; delay = 0; startedAt = now(); arm(); }
    return { start, stop, isRunning: () => running };
  }

  // Pure: the words for a code that did not start the trial.
  const REDEEM_ERRORS = {
    trial_used: 'trial_err_used', limit: 'trial_err_other_pc', expired: 'trial_err_over', rate_limited: 'devclean_unlock_rate',
    bad_code: 'preset_redeem_bad', wrong_code: 'preset_redeem_bad', bad_request: 'preset_redeem_bad',
  };
  const redeemErrorKey = (error) => REDEEM_ERRORS[error] || 'preset_redeem_offline';
  // The three lines of the wait, in order.
  const WAIT_LINES = ['trial_sheet_wait_1', 'trial_sheet_wait_2', 'trial_sheet_wait_3'];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { nextDelay, createPoller, redeemErrorKey, WAIT_LINES, FIRST_DELAY_MS, MAX_DELAY_MS, LIMIT_MS };
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const t = (k, fb) => { const v = (typeof window.t === 'function') ? window.t(k) : k; return (v === k && fb != null) ? fb : v; };
  const origin = () => (typeof SERVER === 'string' ? SERVER : '');
  const langCode = () => (typeof lang === 'string' && lang ? lang : 'en');
  const remote = () => !!window.__xenonRemote;
  const dateText = (ms) => (window.TrialPass ? window.TrialPass.dateText(ms) : new Date(ms).toLocaleDateString());
  const webPage = () => { try { window.open(window.Xenon.constants.trialUrl(langCode()), '_blank', 'noopener,noreferrer'); } catch { /* popup blocked */ } };

  async function call(path, body) {
    try {
      const res = await fetch(origin() + path, body === undefined ? undefined : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return await res.json();
    } catch { return null; }
  }

  function el(tag, cls, text) {   // `text`: words, or the one thing it holds
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.append(text);
    return node;
  }
  function key(cls, label, onClick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  let current = null;   // { win, onCode, view, match }
  const poller = createPoller({ poll: () => call('/api/community/trial/poll', {}), onAnswer: answered });

  // ── Views, in the window of the pass (pass-window.js) ──────────────
  function step(view, title, nodes, focus) {
    if (!current) return;
    current.view = view;
    current.win.step(title, nodes);
    focus?.focus();
  }
  function first(view, focus) {
    if (!current) return;
    current.view = 'tap';
    current.win.view(view);
    focus.focus({ focusVisible: false, preventScroll: true });
  }

  // "Paste the code instead": a field and a key in place of the link, here.
  function pasteBlock(prefill, label) {
    const wrap = el('div', 'trial-sheet-paste');
    const link = window.PassWindow.quiet(label || t('trial_sheet_paste'), () => { link.hidden = true; box.hidden = false; field.focus(); });
    const box = el('div', 'trial-sheet-paste-box');
    const name = el('label', 'trial-sheet-label', t('trial_sheet_code'));
    const field = el('input', 'trial-sheet-input spass-field');
    field.type = 'text'; field.autocomplete = 'off'; field.spellcheck = false; field.setAttribute('autocapitalize', 'characters');
    field.id = 'trial-sheet-code'; name.htmlFor = field.id;
    const error = el('p', 'trial-sheet-error');
    error.setAttribute('aria-live', 'polite');
    const go = key('support-sheet-go spass-key', t('trial_sheet_start'), () => startWith(field.value, { error, go }));
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    box.append(name, field, error, go);
    field.value = prefill; box.hidden = !prefill; link.hidden = !!prefill;
    wrap.append(link, box);
    return wrap;
  }

  // The first view: one key that starts the week, or the email's form (trial-first-views.js).
  const ui = {
    t, el, key, call, step, first, startWith, lang: langCode, web: webPage, paste: (label) => pasteBlock('', label),
    sent: (out) => { waitingView(out.match); poller.start(); },
  };
  const tapView = () => window.TrialFirstViews.tap(ui);

  // `note`: why the code the email gave did not start the trial; its field comes filled.
  function waitingView(match, still, note, code) {
    const steps = el('ul', 'trial-sheet-steps');
    for (const k of WAIT_LINES) steps.appendChild(el('li', null, t(k)));
    const nodes = [steps];
    if (match) {
      const box = el('div', 'trial-sheet-match-box');
      box.append(el('p', 'trial-sheet-note', t('trial_sheet_match')), el('p', 'trial-sheet-match', match));
      nodes.push(box);
    }
    const status = el('p', 'trial-sheet-status', note || t(still ? 'trial_sheet_still' : 'trial_sheet_waiting'));
    status.setAttribute('aria-live', 'polite');
    nodes.push(status);
    if (still) nodes.push(key('support-sheet-go spass-key', t('trial_sheet_check'), () => { waitingView(match, false); poller.start(); }));
    const other = key('support-sheet-alt spass-key', t('trial_sheet_other'), async () => { poller.stop(); await call('/api/community/trial/forget', {}); window.TrialFirstViews.mail(ui); });
    nodes.push(pasteBlock(code || ''), other);
    step('waiting', t('trial_sheet_wait_title'), nodes, null);
    if (current) current.match = match;
  }

  // The week is on: the stub comes off the ticket, and the next thing to do is put a pack on the
  // screen, here. A caller with its own field (the unlock dialog) is already opening what was asked for.
  async function startedView(endsAt) {
    const { win, onCode, view } = current;
    current.view = 'started';
    const P = window.SupporterPass;
    const pressed = view === 'tap' && win.sheet.querySelector('.spass-ticket');
    if (pressed) await P.play(pressed, 'tear');
    if (current?.win !== win) return;
    const ticket = P.ticket(el('div', '', t('pass_on')), { kind: 'on', terms: t('pass_on_until').replace('{date}', dateText(endsAt)) });
    if (typeof onCode !== 'function') {
      window.PassWindow.choose(win, { title: t('pass_pick_title'), lead: t('pass_pick_lead'), verb: 'pass_add', ticket });
    } else {
      const done = key('support-sheet-go spass-key', t('trial_sheet_done'), close);
      win.view({ title: t('trial_sheet_on_title'), words: [done], ticket });
      done.focus({ focusVisible: false });
    }
    P.play(ticket, 'leap');
  }

  // ── Starting the trial with a code ─────────────────────────────────
  // The Lyrics tile's paste path: one /redeem with the code, which remembers the
  // trial on this PC. Then the caller's own field, when it gave one.
  async function startWith(code, ui) {
    const text = String(code || '').trim();
    if (!text) { if (ui) ui.error.textContent = t('preset_redeem_bad'); return false; }
    if (ui) { ui.go.disabled = true; ui.error.textContent = ''; }
    const out = await call('/api/features/lyrics/unlock', { code: text });
    if (ui) ui.go.disabled = false;
    let endsAt = out && Number.isFinite(out.trialEndsAt) ? out.trialEndsAt : 0;
    if (out && out.ok === true && !endsAt && window.TrialPass) {
      const st = await window.TrialPass.refresh();
      if (st && st.state === 'active') endsAt = st.endsAt;
    }
    if (!(out && out.ok === true && endsAt)) {
      const message = t(out && out.ok === true ? 'trial_sheet_err_start' : redeemErrorKey(out?.error));
      if (ui) ui.error.textContent = message;
      else if (current) waitingView(current.match, false, message, text);
      else toast('error', message);
      return false;
    }
    poller.stop();
    await call('/api/community/trial/forget', {});
    if (window.TrialPass) window.TrialPass.refresh();
    const onCode = current?.onCode;
    if (current) startedView(endsAt);
    else toast('success', t('trial_sheet_on').replace('{date}', dateText(endsAt)));
    if (typeof onCode === 'function') { try { onCode(text); } catch (e) { console.warn('trial sheet: caller', e); } }
    return true;
  }

  function toast(type, message) {
    if (window.XenonToast) window.XenonToast.show({ type, title: type === 'success' ? t('trial_sheet_on_title') : t('trial_sheet_title'), message, duration: 8000, important: true });
  }

  async function answered(out) {
    const state = out?.state;
    if (state === 'ready') { await startWith(out.code, null); return; }
    if (state === 'started') {
      const st = window.TrialPass ? await window.TrialPass.refresh() : null;
      if (current && st && st.state === 'active') startedView(st.endsAt);
      return;
    }
    if (current?.view !== 'waiting') return;
    if (state === 'none') tapView();
    else if (state === 'limit') waitingView(current.match, true);
  }

  // ── Open and close ─────────────────────────────────────────────────
  // `opts.onCode(code)`: the caller's own paste path, given the code once the trial is on.
  // `opts.entry`: the Store's pack they were looking at, shown first.
  async function open(source, opts) {
    if (remote()) { webPage(); return false; }
    if (current) close();
    const win = window.PassWindow.open({ cls: 'trial-sheet', source: String(source || 'other'), show: { week: true, entry: opts?.entry }, onClose: closed });
    current = { win, onCode: opts?.onCode, view: '', match: '' };
    const waiting = await call('/api/community/trial/pending');
    if (current?.win !== win) return true;
    if (waiting?.pending) { waitingView(waiting.match, false); poller.start(); }
    else tapView();
    return true;
  }

  const close = () => current?.win.close();
  // A request still waiting keeps its quiet asking; anything else stops it.
  function closed() {
    if (current.view !== 'waiting') poller.stop();
    current = null;
  }

  window.addEventListener('pagehide', () => poller.stop());
  setTimeout(async () => {
    if (remote() || poller.isRunning()) return;
    const waiting = await call('/api/community/trial/pending');
    if (waiting?.pending && !poller.isRunning()) poller.start();
  }, BOOT_DELAY_MS);

  window.TrialSheet = Object.freeze({ open, close, isOpen: () => !!current });
})();
