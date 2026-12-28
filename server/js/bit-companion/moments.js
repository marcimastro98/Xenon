'use strict';
// What makes the person's own Bit move by itself, and how much it moves.
// Moments of the live stream: a game starts or ends, the PC runs hot or stutters, a new track, a
// ring at the door, a return after a while away, Claude Code or Codex starting, finishing or
// asking, a calendar reminder, an update, a file from the phone, something new from the Store, a
// notification opening on the island (the class js/alerts/toast.js sets, not each place that shows one);
// and of its life (it hatches, it reaches a new stage, the first look of the day, its birthday).
// Each goes through BitApp's director, which may let it pass, and plays on every own Bit of the
// page: the elements marked data-own-bit (the clock chip in the top bar, the Bit tile). A moment that
// comes while those Bits can't play (held, hidden, asleep) waits, the last one only, without
// counting against the hourly cap, and plays when one can.
// pace(): how much those Bits move (bitDirector.PACES), which BitApp asks on every change.
// No poll and no timer of its own: only what the stream and the page already carry.
(() => {
  const HOT_C = 85;
  const VERY_HOT_C = 92;
  const COOL_C = 78; // under this a hot chip counts as cooled down again
  const AWAY_S = 600; // input idle this long, then back: Bit says welcome back
  const BACK_S = 5;
  const ASLEEP_S = 300; // input idle this long and Bit falls asleep; at night sooner
  const ASLEEP_NIGHT_S = 60;
  const NIGHT_UNTIL = 6;
  const SLOW = ['ambient-idle', 'low-power-gpu', 'perf-mode'];
  const WAIT_MS = 10 * 60000; // a moment that waited longer is no longer news
  const HELLO_KEY = 'xenon.bit.hello';
  const SIGNAL_EVENTS = ['claude', 'codex', 'calendar_reminder', 'timer_done', 'system']; // signals.js, loaded later

  const seen = { gaming: null, hot: false, veryHot: false, track: '', away: false, idleSec: 0, pace: '', greeted: false };
  const agents = { claude: null, codex: null }; // source -> Map(session id -> 'running' | 'idle' | 'asks')
  let shelf = null; // ids of the files that came in from the phone, from the first 'transfer' event on
  let waiting = null; // { name, at }: the last moment that came while no own Bit could play
  let last = null; // the server's previous word on the Bit
  let played = null; // the last clip played, for the SDK `bit` stream: { clip, at }

  const app = () => window.BitApp;
  const hatched = () => !!app()?.state()?.hatched;
  const events = () => window.Xenon?.bitDirector?.EVENTS || {};

  function players() {
    const A = app();
    if (!A || typeof document === 'undefined') return [];
    return [...document.querySelectorAll('[data-own-bit]')].map((host) => A.playerFor(host)).filter(Boolean);
  }

  /** How much the own Bits move now: still under a frosted overlay, game while one runs, asleep
   *  with the person away (not on a phone, which is in someone's hand), slow while the dashboard
   *  rests or saves the GPU, else live. `outside`: for the desktop Bit, which no overlay covers. */
  function pace(now = new Date(), outside = false) {
    const c = document.body.classList;
    if (!outside && c.contains('overlay-frozen')) return 'still';
    if (c.contains('game-mode')) return 'game';
    const phone = document.documentElement.classList.contains('is-phone');
    if (!phone && seen.idleSec >= (now.getHours() < NIGHT_UNTIL ? ASLEEP_NIGHT_S : ASLEEP_S)) return 'asleep';
    return SLOW.some((name) => c.contains(name)) ? 'slow' : 'live';
  }

  /** A clip asked for by a moment or by the sheet, on every own Bit of the page. */
  function play(clipId) {
    played = { clip: clipId, at: Date.now() };
    for (const p of players()) p.play(clipId);
    window.BitDesk?.play(clipId); // and on the desktop when it is out there (desk.js)
  }

  // Own Bits that can't show it now: held or hidden (unless the desktop's is out), or asleep for anything short of important.
  function cantPlay(name) {
    const own = players();
    if (!own.length) return false;
    if (!own.some((p) => p.running) && window.BitDesk?.on() !== true) return true;
    return pace() === 'asleep' && (events()[name]?.priority || 0) < 3;
  }

  /** Something happened: the director picks the clip, or lets it pass. */
  function react(name) {
    if (!hatched()) return null;
    if (name === 'claudeWorking' && rest() !== 'idle') return null; // already at its desk: that says it
    if (cantPlay(name)) { waiting = { name, at: Date.now() }; return null; }
    const A = app();
    const d = A?.director();
    const id = d ? d.react(name, A.context()) : null;
    if (id) play(id);
    return id;
  }

  /** An own Bit can play again: the moment that waited, if it is still news. */
  function woke() {
    const w = waiting;
    if (!w || cantPlay(w.name)) return false;
    waiting = null;
    return Date.now() - w.at < WAIT_MS && !!react(w.name);
  }

  // The first look of the day, once per browser: a hello, or on its birthday the party.
  function greet() {
    if (seen.greeted || !hatched()) return;
    seen.greeted = true;
    const day = new Date().toDateString();
    try { if (localStorage.getItem(HELLO_KEY) === day) return; localStorage.setItem(HELLO_KEY, day); } catch { return; }
    react(app().context().season === 'birthday' ? 'birthday' : 'hello');
  }

  // After every listener of the same event: the places draw the hatched Bit
  // first (companion.js, tile.js), then it plays.
  function heard(next) {
    const was = last;
    last = next;
    const born = was?.ok && !was.hatched && next.hatched && !window.BitBirth?.showing(); // its stage shows that (birth.js)
    const moment = born ? () => play('hatch')
      : was?.hatched && was.stage && next.stage && next.stage !== was.stage ? () => react('stage')
        : null;
    if (moment) queueMicrotask(moment);
  }

  function onStatus(d) {
    if (d.gaming != null || d.gameRunning != null) {
      const gaming = !!d.gaming;
      const changed = seen.gaming !== null && gaming !== seen.gaming;
      seen.gaming = gaming;
      if (changed) { react(gaming ? 'gameStart' : 'gameEnd'); atWork(); }
    }
    const idle = Number(d.idleSec);
    if (Number.isFinite(idle)) {
      seen.idleSec = idle;
      if (idle >= AWAY_S) seen.away = true;
      else if (seen.away && idle <= BACK_S) { seen.away = false; if (!woke()) react('welcomeBack'); }
    }
    const now = pace();
    if (now !== seen.pace) {
      const wasAsleep = seen.pace === 'asleep';
      seen.pace = now;
      if (app()) app().sweep();
      if (wasAsleep) woke();
    }
    greet();
  }

  function onSystem(d) {
    const top = Math.max(Number(d.cpuTemp) || 0, Number(d.gpuTemp) || 0);
    if (top >= VERY_HOT_C && !seen.veryHot) { seen.veryHot = true; seen.hot = true; react('veryHot'); }
    else if (top >= HOT_C && !seen.hot) { seen.hot = true; react(Number(d.gpuTemp) >= HOT_C ? 'gpuHot' : 'cpuHot'); }
    else if (top > 0 && top < COOL_C) { seen.hot = false; seen.veryHot = false; }
  }

  function onMedia(d) {
    const playing = !!(d?.active && d.playbackStatus === 'Playing');
    const track = playing ? `${d.title || ''}\u0000${d.artist || ''}` : '';
    if (track && seen.track && track !== seen.track) react('trackChange');
    if (track) seen.track = track;
  }

  // Claude Code and Codex sessions (payload.live.sessions of the 'claude' and 'codex' events),
  // read like the Claude tile reads them (claude-widget/topbar.js): only a real change of a
  // session already seen counts, and one killed is no finish. One moment per update, the most
  // telling: a session asking, then one done, then one starting.
  const agentState = (s) => (s.waitFor || s.state === 'waiting' ? 'asks' : s.state === 'running' ? 'running' : 'idle');
  function agentMoment(source, d) {
    const list = Array.isArray(d.live?.sessions) ? d.live.sessions.filter((s) => s && s.id != null) : null;
    if (!list) return;
    const before = agents[source];
    agents[source] = new Map(list.map((s) => [String(s.id), agentState(s)]));
    if (!before) return;
    const moves = new Set();
    for (const s of list) {
      const was = before.get(String(s.id));
      const is = agentState(s);
      if (!was || was === is) continue;
      if (is === 'asks') moves.add('notification');
      else if (is === 'running') moves.add('claudeWorking');
      else if (was === 'running' && !(s.ended && s.endedReason === 'gone')) moves.add('claudeDone');
    }
    return ['notification', 'claudeDone', 'claudeWorking'].find((n) => moves.has(n)) || null;
  }

  // While Claude Code or Codex work, Bit works with them at its own computer (the 'code' loop); while the
  // person plays it games beside them ('gamer'); while it has something to tell it waits there ('tell',
  // bit-signs.js). While the person talks with Bit in the chat or by voice (ai-bit-chat.js, 'bit_talk')
  // every Bit listens, thinks and talks with it, first of all. Every own Bit at rest takes it, a new one
  // from its first frame (bit-app.js mount), and the desktop Bit too (desk.js asks rest()); it gets up
  // when it ends.
  let working = false;
  let resting = 'idle';
  const RESTS = ['idle', 'code', 'gamer', 'tell', 'listen', 'think', 'talk'];
  const TALKS = ['listen', 'think', 'talk'];
  // An agent may work, or a sign wait, all day: from these rests Bit still gets up now and then, for a
  // fidget (bit-app.js) or a stroll (desk.js), and sits down again.
  const takesBreaks = (mood) => mood === 'code' || mood === 'tell';
  // A talk whose end never came (the chat's page closed on a turn) lets go by itself.
  const TALK_MS = 120000;
  let talking = '';
  let talkEnd = 0;
  function onTalk(d) {
    talking = TALKS.includes(d.state) ? d.state : '';
    clearTimeout(talkEnd);
    if (talking) talkEnd = setTimeout(() => { talking = ''; atWork(); }, TALK_MS);
    atWork();
  }
  const AGENT_NAMES = Object.freeze({ claude: 'Claude Code', codex: 'Codex' }); // product names, never translated
  // Who Bit codes with now (pocket.js says it), '' when none works.
  const workingWith = () => Object.keys(agents).filter((k) => !!agents[k] && [...agents[k].values()].includes('running')).map((k) => AGENT_NAMES[k]).join(' + ');
  const coding = () => workingWith() !== '';
  function rest() {
    const X = window.Xenon?.bit;
    if (!hatched()) return 'idle';
    if (talking && X?.clip(talking)) return talking;
    if (seen.gaming && X?.clip('gamer')) return 'gamer';
    if (working && X?.clip('code')) return 'code';
    // Something to tell (signals.js): it waits at its computer, whose screen says what.
    return window.BitSignals?.top() && X?.clip('tell') ? 'tell' : 'idle';
  }
  function atWork() {
    working = coding();
    const want = rest();
    for (const p of players()) if (RESTS.includes(p.mood) && p.mood !== want) p.setMood(want);
    if (want === resting) return;
    resting = want;
    if (typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('xenon-bit-work'));
  }

  function onTransfer(d) {
    const ids = (Array.isArray(d.items) ? d.items : []).filter((it) => it && it.direction !== 'out').map((it) => String(it.id));
    const fresh = !!shelf && ids.some((id) => !shelf.has(id));
    shelf = new Set(ids);
    if (fresh) react('download');
  }

  // A data object from the stream, or nothing when the event is broken.
  const guarded = (fn) => (d) => { if (d && typeof d === 'object') fn(d); };

  // The dashboard's live stream (grid/data-stream.js) hands its EventSource here;
  // a layer page feeds the same handlers through the Bit tile (tile.js).
  function listen(es) {
    // One listener and one parse per event name, however many hear it ('system' comes every second).
    const heardBy = new Map();
    const on = (name, fn) => {
      if (heardBy.has(name)) { heardBy.get(name).push(fn); return; }
      const fns = [fn];
      heardBy.set(name, fns);
      es.addEventListener(name, (e) => {
        let d;
        try { d = JSON.parse(e.data); } catch { return; } // a broken event changes nothing
        for (const f of fns) { try { f(d); } catch { /* one hearer's fault is not the next one's */ } }
      });
    };
    on('status', api.onStatus);
    on('system', api.onSystem);
    on('media', api.onMedia);
    on('bit_play', api.onPlay);
    on('bit_talk', api.onTalk);
    on('home_ring', () => react('doorbell'));   // someone at the door (server/smart-home/doorbell.js)
    // To its desk first, then the moment: a start it already sits at needs no laptop on top (react).
    const agent = (source) => guarded((d) => { const name = agentMoment(source, d); atWork(); if (name) react(name); });
    on('claude', agent('claude'));
    on('codex', agent('codex'));
    on('calendar_reminder', () => react('calendarSoon'));
    on('update_auto', guarded((d) => { if (d.phase === 'countdown') react('update'); }));
    on('widget_auto_updated', () => react('update'));
    on('transfer', guarded(onTransfer));
    on('stutter_why', () => react('fpsDrop'));
    // What Bit keeps to tell until it is seen (signals.js), from the same stream.
    for (const name of SIGNAL_EVENTS) on(name, (d) => window.BitSignals?.heard(name, d));
    on('timer_update', (d) => window.BitTimer?.heard(d)); // the timer it waits on (timer-now.js)
    on('bit_day', guarded((d) => window.BitDay?.heard(d.today))); // the one thing it tells today (day.js)
    on('status', (d) => window.BitMic?.heard(d)); // the microphone muted or live (mic-now.js)
  }

  if (typeof addEventListener === 'function') {
    addEventListener('xenon-bit', (e) => { if (e.detail) heard(e.detail); });
    addEventListener('xenon-content-installed', () => react('storeDrop')); // something new from the Store is in
    addEventListener('xenon-bit-signals', () => atWork()); // a sign comes or goes: to its computer, or up again
  }
  last = app()?.state() || null;

  // The island taking a notification (body.xtoast-island): Bit, by the clock beside it, reacts.
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver((list) => {
      const was = /\bxtoast-island\b/.test(list[0]?.oldValue || '');
      if (!was && document.body.classList.contains('xtoast-island')) react('notification');
    }).observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  }

  // A move asked from the chat, a Deck key or a phone (server/bit/actions.js): played as asked, past the hourly cap.
  const onPlay = (d) => { if (typeof d.clip === 'string') play(d.clip); };
  const api = {
    listen, react, play, pace, woke, rest, takesBreaks, working: () => working, workingWith, gaming: () => seen.gaming === true, lastPlayed: () => played,
    onStatus: guarded(onStatus), onSystem: guarded(onSystem), onMedia: guarded(onMedia), onPlay: guarded(onPlay), onTalk: guarded(onTalk),
  };
  window.BitMoments = api;
})();
