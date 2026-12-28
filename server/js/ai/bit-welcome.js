// Bit's chat when it is empty: Bit at the foot of the chat says hello in its
// bubble (bit-floor.js), and above it wait four things to ask that fit this PC
// right now, on the person's side of the chat, as their own words would sit.
// One tap sends the starter (the click is delegated, so a chat copy, which mirrors
// the log as HTML, works too). Specific starters get used where generic ones
// are ignored (NN/g, "Prompt Suggestions", 2024). starters() is pure, shared
// by the browser (window.BitWelcome) and the unit tests.
(function (root) {
  // Hour of the day -> the hello: from 5 the morning, from 13 the afternoon,
  // from 18 the evening, from 23 the night.
  const HELLO_FROM = [[23, 'night'], [18, 'evening'], [13, 'afternoon'], [5, 'morning'], [0, 'night']];

  function helloKey(hour) {
    const h = Number.isFinite(hour) ? hour : 12;
    return 'bit_hello_' + HELLO_FROM.find(([from]) => h >= from)[1];
  }

  // { icon, key, note, vars, cost, free, pass }: what to ask, from what this PC has and which day it is, so an empty
  // chat is not the same four lines every day. `note` is what the engine tells the AI about that question
  // (server/ai/offered-questions.js). The last one makes something new and says what it costs: Sparks, nothing (the one
  // creation of the free week) or the pass, which it opens. Until the dashboard was edited once the first one opens the
  // editor instead: no message, no AI.
  function starters(ctx = {}) {
    const odd = Math.abs(Math.floor(Number(ctx.day) || 0)) % 2 === 1;
    const roast = { icon: 'roast', key: 'bit_start_roast', note: 'roast_pc' };
    const alive = odd && ctx.lights
      ? { icon: 'lights', key: 'bit_start_lights', note: 'lights' }
      : { icon: 'surprise', key: 'bit_start_surprise', note: 'surprise' };
    const first = ctx.editGuide ? [{ icon: 'edit', key: 'layout_customize', edit: true }, roast] : [roast, alive];
    return [first[0], first[1], ofThisPc(ctx, odd), creation(ctx, odd)];
  }

  function ofThisPc(ctx, odd) {
    if (ctx.unopened && (odd || !ctx.played)) return { icon: 'play', key: 'bit_start_unplayed', note: 'unopened' };
    if (ctx.played) return { icon: 'play', key: 'bit_start_tonight', note: 'tonight' };
    if (ctx.playing) return { icon: 'music', key: 'bit_start_song', note: 'song' };
    return { icon: 'memory', key: 'bit_start_hungry', note: 'hungry' };
  }

  function creation(ctx, odd) {
    const what = odd ? { key: 'bit_start_game', note: 'minigame' }
      : ctx.played ? { key: 'bit_start_dress', note: 'dress', vars: { game: ctx.played } } : { key: 'bit_start_ship', note: 'ship' };
    const price = ctx.week === 'free' ? { free: true } : ctx.week === 'made' ? { pass: true }
      : { cost: Number.isFinite(ctx.widgetCost) ? ctx.widgetCost : null };
    return { icon: 'widget', ...what, ...price };
  }

  const ICONS = {
    edit: '<path d="M4 4h6v3H4zM4 11h6v9H4zM14 4h6v9h-6zM14 17h6v3h-6z"/>',
    roast: '<path d="M12 3c1 3.5 5 5.2 5 10.2A5 5 0 0 1 7 13c0-1.9.8-3.3 2-4.3.2 1.4.8 2.2 1.7 2.6C10.5 8.3 10.9 5.3 12 3z"/>',
    surprise: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5v.01M15.5 8.5v.01M12 12v.01M8.5 15.5v.01M15.5 15.5v.01"/>',
    lights: '<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
    play: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M8 10.5v4M6 12.5h4M15 13.5v.01M17.5 11.5v.01"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    memory: '<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M8 11v2M12 11v2M16 11v2M7 16v2M12 16v2M17 16v2"/>',
    widget: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M17.5 14v7M14 17.5h7"/>',
  };

  function fillVars(text, vars) {
    return Object.entries(vars || {}).reduce((s, [k, v]) => s.replace('{' + k + '}', v), text);
  }

  // ── DOM (browser only) ─────────────────────────────────────────────
  function tr(k) { return typeof t === 'function' ? t(k) : k; }

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function starterButton(s) {
    const ask = fillVars(tr(s.key), s.vars);
    const b = el('button', 'bit-starter');
    b.type = 'button';
    if (s.edit) b.dataset.editDashboard = '';
    else if (s.pass) b.dataset.bitPass = '';
    else { b.dataset.bitAsk = ask; b.dataset.bitNote = s.note; }
    b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[s.icon]}</svg>`);
    const words = el('span', 'bit-starter-words');
    words.append(el('span', '', ask));
    const price = priceOf(s);
    if (price) words.append(el('small', '', price));
    b.append(words);
    return b;
  }

  function priceOf(s) {
    if (s.free) return tr('bit_start_free');
    if (s.pass) return tr('bit_start_pass');
    if (s.cost == null) return '';
    return tr('bit_start_cost').replace('{n}', window.XenonCredits ? XenonCredits.format(s.cost) : String(s.cost));
  }

  // The games and the lights of this PC (GET /api/ai/starters), asked again when they are old: a chat can stay
  // open for days. What comes changes the starters where they stand, the hello stays.
  const OLD_MS = 30 * 60 * 1000;
  let pc = {};
  let pcAt = 0;

  async function askPc() {
    if (Date.now() - pcAt < OLD_MS) return;
    pcAt = Date.now();
    let now = {};
    try { now = await (await fetch(SERVER + '/api/ai/starters', { cache: 'no-store' })).json(); } catch { /* the engine is restarting: the starters that need nothing stay */ }
    if (now.ok !== true || JSON.stringify(now) === JSON.stringify(pc)) return;
    pc = now;
    drawAgain();
  }

  function drawAgain() {
    const list = document.querySelector('#ai-chat [data-bit-welcome] .bit-starters');
    if (!list) return;
    list.replaceWith(starterList(context()));
    if (typeof mirrorChatCopies === 'function') mirrorChatCopies();
    fit();
  }

  // The balance is read after the chat is drawn, and it says what a creation costs here (the free week, the pass).
  let priced = '';
  function pricesChanged() {
    const { week, widgetCost } = context();
    if (priced === `${week} ${widgetCost}`) return;
    priced = `${week} ${widgetCost}`;
    drawAgain();
  }

  const DAY_MS = 24 * 60 * 60 * 1000;

  function context() {
    const credits = window.XenonCredits;
    const onSparks = !!credits?.active();
    const known = onSparks && !['idle', 'loading'].includes(credits.state.status);
    const now = new Date();
    return {
      hour: now.getHours(),
      day: (now.getTime() - now.getTimezoneOffset() * 60000) / DAY_MS,
      played: pc.played || '', unopened: pc.unopened || 0, lights: pc.lights === true,
      playing: typeof hasActiveMedia === 'function' && !!hasActiveMedia(),
      editGuide: !!window.EditDashboard && EditDashboard.guiding(),
      week: known && window.BitTrialEnd ? BitTrialEnd.week() : '',
      widgetCost: known && credits.widgetCost ? credits.widgetCost() : null,
    };
  }

  // Bit's hello: one of its own lines for the time of day, or without them the
  // plain hello and what it does.
  function hello(hour) {
    const line = window.BitApp ? BitApp.greeting() : '';
    return line || tr(helloKey(hour)) + ' ' + tr('bit_welcome_line');
  }

  function starterList(ctx) {
    const list = el('div', 'bit-starters');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', tr('bit_start_label'));
    starters(ctx).forEach((s) => list.appendChild(starterButton(s)));
    return list;
  }

  function build() {
    const ctx = context();
    const box = el('div', 'bit-welcome');
    box.dataset.bitWelcome = '';
    const list = starterList(ctx);
    askPc();
    // Shown only in a tall log (TALL below): the hello and what Bit does, over the starters.
    const head = el('div', 'bit-welcome-head');
    head.append(el('strong', '', tr(helloKey(ctx.hour))), el('span', '', tr('bit_welcome_line')));
    box.append(head, list);
    if (window.BitFloor) BitFloor.hold(hello(ctx.hour));
    return box;
  }

  // A language change: the welcome is built once in words, so swap any shown
  // one for a fresh build (an empty chat stays empty, a talk is never touched).
  function refresh() {
    const old = document.querySelector('#ai-chat [data-bit-welcome]');
    if (!old) return false;
    old.replaceWith(build());
    if (typeof mirrorChatCopies === 'function') mirrorChatCopies();
    fit();
    return true;
  }

  // Never a scroll in an empty chat. A log too short for every starter drops
  // them from the last until the rest fits; what each name hides is in
  // MediaPanel.css. Every log is fitted on its own: a copy mirrors the welcome's
  // markup, not the room it has.
  const FIT_DROPS = ['starter4', 'starter3', 'starter2', 'welcome'];
  // A log at least this big holds the welcome in its middle as cards (AIPanelReplies.css):
  // four lines at the foot of a tall chat tile left it an empty column. Taller logs get
  // bigger cards in steps (m, l), so a monitor's full-height chat is not a band of nothing
  // over and under them.
  const TALL = { width: 320, height: 400 };
  const TALL_STEPS = [[900, 'l'], [600, 'm'], [0, '']];
  const fitWatched = new WeakSet();
  let fitObserver = null;
  let fitQueued = false;

  function fitLog(log) {
    if (!log.isConnected) {
      if (fitObserver) fitObserver.unobserve(log);
      fitWatched.delete(log);
      return;
    }
    if (!log.querySelector('[data-bit-welcome]')) {
      delete log.dataset.welcomeFit;
      delete log.dataset.welcomeTall;
      return;
    }
    if (!log.clientHeight || !root.FitRow) return; // hidden: fitted when it shows
    if (log.clientWidth >= TALL.width && log.clientHeight >= TALL.height) {
      log.dataset.welcomeTall = TALL_STEPS.find(([from]) => log.clientHeight >= from)[1];
    } else delete log.dataset.welcomeTall;
    const dropped = (level) => FIT_DROPS.slice(0, level).join(' ');
    const level = root.FitRow.pick(FIT_DROPS.length + 1, (lv) => {
      log.dataset.welcomeFit = dropped(lv);
      return log.scrollHeight <= log.clientHeight;
    });
    log.dataset.welcomeFit = dropped(level);
  }

  function fitAllNow() {
    fitQueued = false;
    if (!fitObserver && typeof ResizeObserver === 'function') {
      fitObserver = new ResizeObserver((entries) => entries.forEach((e) => fitLog(e.target)));
    }
    document.querySelectorAll('.ai-chat').forEach((log) => {
      if (fitObserver && !fitWatched.has(log)) {
        fitWatched.add(log);
        fitObserver.observe(log);
      }
      fitLog(log);
    });
  }

  // Before the next paint, once for however many callers ask in one turn.
  function fit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(fitAllNow);
  }

  // A voice turn retires the welcome but writes nothing in the chat, so when
  // voice ends with nothing there the welcome comes back.
  function watchVoice() {
    let talking = false;
    new MutationObserver(() => {
      const now = document.body.classList.contains('ai-voice-mode');
      if (talking && !now && typeof _aiRenderWelcomeIfEmpty === 'function') _aiRenderWelcomeIfEmpty();
      talking = now;
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  if (typeof document !== 'undefined') {
    if (document.body) watchVoice();
    else document.addEventListener('DOMContentLoaded', watchVoice);
    root.XenonCredits?.onChange(pricesChanged);
    document.addEventListener('click', (e) => {
      const b = e.target?.closest?.('.bit-starter');
      if (!b) return;
      if ('editDashboard' in b.dataset) { window.EditDashboard?.open(); return; }
      if ('bitPass' in b.dataset) { window.SupportSheet?.open('bit-create'); return; }
      if (b.dataset.bitAsk && typeof aiSendMessage === 'function') aiSendMessage(b.dataset.bitAsk, false, undefined, b.dataset.bitNote);
    });
  }

  const api = { helloKey, starters, fillVars, build, refresh, fit };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BitWelcome = api;
})(typeof window !== 'undefined' ? window : globalThis);
