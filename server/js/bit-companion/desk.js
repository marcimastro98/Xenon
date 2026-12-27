'use strict';
// Bit on the desktop: the person's own Bit standing on the taskbar of a screen (on a Mac with a notch, in the
// notch), drawn by the shell's own small window (apps/native/src-tauri/src/layers/bit_desk.rs), not a webview.
// This page keeps the brain: desk-frames.js turns the clips (and its ways of going and coming) into
// cells, sent a whole clip at a time as `xenon-app:bit-desk?d=<json>`; the shell plays the frames on
// its own timer and moves the window only while Bit walks. It comes in a beam of light, crumbles away
// when turned off, and with desk 'all' it goes now and then and comes together on the next screen, the
// person's way (prefs.warp). It shows idle (asleep: sleep), a fidget now and then at the director's pace,
// every move the dashboard's own Bits play (moments.js), a poke when tapped, and its strolls along the
// bar (desk-stroll.js; not with reduced motion). Dropped somewhere it lives there:
// along the bar, or still where it was left away from it, on that screen (desk-spot.js). Sent again
// every 20 s while it is out, so the shell's own timeout (60 s) only fires when this page is gone.
// Loaded by companion.js only in the shell that can draw it (caps().bitDesk), on the main window.
(() => {
  const KEEPALIVE_MS = 20000;
  const SEND_DELAY_MS = 50;
  const SPEED_PX_S = 26;
  const RIDE_SPEED = 2.2; // on a ride (a worn item of place 'ride') it glides this much faster
  const ONCE_MARGIN_MS = 1000;
  const QUIET_RETRY_MS = 30000; // a pace with no fidgets is asked again after this
  const TRAVEL_EVERY_MS = [600000, 1800000]; // with desk 'all': a hop to the next screen

  let sent = '';
  let resend = false; // a drop the shell may already show: its place is told again even when unchanged
  let monitor = ''; // the screen it stands on, as the shell names them ('' the main one)
  let gone = false; // crumbled away: nothing in its loop until it comes back
  let leaving = 0; // the timer that ends a going
  let out = false; // the shell has Bit on screen
  let timer = 0;
  let keepalive = 0;
  let fidgetTimer = 0;
  let travelTimer = 0;
  let seq = 0; // walks and clips played once share one counter: a new number plays it
  let once = null; // { id, seq, until }: a clip, or { kind, seq, until, cells } a way of going or coming
  const recent = [];

  const caps = () => window.__XENON_NATIVE_CAPS__ || {};
  const supported = () => window.__XENON_NATIVE__ === true && caps().bitDesk === true
    && !(typeof isLayerPage === 'function' && isLayerPage());
  const engine = () => window.Xenon || {};
  const frames = () => window.BitDeskFrames;
  const app = () => window.BitApp;
  const state = () => app()?.state() || null;
  const prefs = () => state()?.prefs || {};
  const pace = () => window.BitMoments?.pace(undefined, true) || 'live'; // a sheet open over the dashboard is nothing to it
  const resting = () => window.BitMoments?.rest?.() || 'idle';
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const between = ([lo, hi]) => lo + Math.random() * (hi - lo);
  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const screens = () => window.BitDeskScreens;
  const spots = () => window.BitDeskSpot;
  // With 'all', a screen among those it goes to: one taken off the list sends it to the first left.
  function travelling() {
    const ids = screens()?.list() || [];
    if (ids.length && !ids.some((id) => screens().same(id, monitor))) monitor = ids[0];
    return monitor;
  }
  const here = () => (prefs().desk === 'all' ? travelling() : spots().own());
  const spot = () => spots().place(here(), frames().COLS, spots().cell());
  const ways = () => engine().bitCellsWarp?.way(prefs().warp) || ['crumble', 'assemble']; // out, then in
  // On a Mac's notch, the person's way unless turned off (prefs.deskNotch): it lives in the black around the
  // camera (bit_desk/island.rs), where the shell keeps it in a wing, never dragged; a bigger Bit grows the black.
  const inNotch = () => prefs().deskNotch !== false && screens()?.notch(here()) === true;
  const still = () => !inNotch() && spot().y !== null; // left away from the bar: it stays put
  const wanted = () => supported() && !!state()?.hatched && prefs().desk !== 'off' && !!app()?.personal() && !window.BitBirth?.showing(); // born on its stage first (birth.js)

  const playing = () => (once && Date.now() < once.until ? once : null);
  const lookNow = () => window.BitDeskTry?.look() || app()?.personal(); // desk-try.js: ten minutes in something tried on
  const riding = () => (lookNow()?.worn || []).some((w) => w.slot === 'ride');
  const loopId = () => (stroller.walk() ? 'walk' : stroller.sitting() ? 'sit' : pace() === 'asleep' ? 'sleep' : resting());

  /** What the shell is asked to show now. */
  function message() {
    if (!wanted() && !leaving) return { on: false };
    const look = lookNow();
    const shown = playing();
    const mic = !gone && window.BitMic?.showing(); // the microphone just muted or live, for a moment (mic-now.js)
    const left = !gone && window.BitTimer?.showing(); // the time left on its timer, in its place now and then (timer-now.js)
    const f = look && ((mic && frames()?.micSign(mic.muted)) || (left && frames()?.countdown(left.left, left.until, window.BitTimer.clock, reduced()))
      || frames()?.picture({ look, loopId: loopId(), once: shown, gone, reduced: reduced(), sign: window.BitSigns?.kind() }));
    if (!f) return { on: false };
    const at = spot();
    const msg = { on: true, monitor: here(), cell: spots().cell(), per: frames().per(), body: frames().BODY, pal: f.pal, loop: f.loop, home: stroller.away() ?? at.x };
    if (inNotch()) msg.island = true; else if (at.y !== null) msg.rise = at.y;
    if (f.once) msg.once = { seq: shown.seq, frames: f.once };
    const walk = stroller.walk();
    if (walk) msg.walk = { seq: walk.seq, to: walk.to, pxs: Math.round(SPEED_PX_S * (riding() ? RIDE_SPEED : 1)) };
    return msg;
  }

  function signal(json) {
    // With this launch's nonce, or the shell drops it (native-bridge.js).
    try { window.location.href = (window.__xenonSignal || String)('xenon-app:bit-desk?d=' + encodeURIComponent(json)); } catch { /* not native */ }
  }

  function send(force) {
    timer = 0;
    if (out && !wanted() && !leaving && !gone) return leave(schedule); // turned off: its bits fly off first
    if (gone && !leaving) gone = false; // it went: to another screen, or off (then message() says so)
    if (!out && wanted() && !playing() && !reduced()) once = warp('beam'); // it comes in a beam of light
    let msg;
    try { msg = message(); } catch (err) {
      console.warn('[bit] desktop:', err.message);
      msg = { on: false };
    }
    const json = JSON.stringify(msg);
    if (json === sent && !force && !resend) return;
    resend = false;
    const was = out;
    sent = json;
    out = msg.on;
    if (out && !keepalive) keepalive = setInterval(() => send(true), KEEPALIVE_MS);
    if (!out) { clearInterval(keepalive); keepalive = 0; }
    if (out && !was) stroller.arm();
    if (was && !out) stroller.settle(); // gone off: back at its own place next time, no stroll half done or coming
    if (out || was) signal(json);
  }

  function schedule() {
    if (!timer) timer = setTimeout(() => send(false), SEND_DELAY_MS);
  }

  /** A way of going or coming, played once like a clip. */
  function warp(kind) {
    const n = engine().bitCellsWarp?.KINDS[kind];
    return n ? { kind, seq: ++seq, until: Date.now() + n.n * n.ms } : null;
  }

  /** It goes (crumbles away unless told another way), then `then` runs; with reduced motion it just goes. */
  function leave(then, kind = 'crumble') {
    const w = reduced() ? null : warp(kind);
    once = w;
    gone = true;
    leaving = setTimeout(() => {
      leaving = 0;
      then();
    }, w ? w.until - Date.now() : 0);
    schedule();
  }

  function armTravel() {
    clearTimeout(travelTimer);
    travelTimer = setTimeout(travel, between(TRAVEL_EVERY_MS));
  }

  /** One Bit for every screen: it goes here and comes together on the next one (the shell moves the
   *  window when the screen in the message changes). False when it can't: fewer than two screens to
   *  go to (desk-screens.js), not desk 'all', or busy walking or going. */
  function hop() {
    const next = prefs().desk === 'all' ? screens()?.next(monitor) : '';
    if (!next || !out || stroller.busy() || leaving || spots().busy()) return false;
    teleport(() => {
      monitor = next;
      spots().leave();
      armTravel();
    });
    return true;
  }

  /** It goes the person's way (prefs.warp); `moved()` puts it somewhere else, and it comes back together
   *  there (or, when moved() returns false, it just stops being gone). */
  function teleport(moved) {
    const [goOut, comeIn] = ways();
    leave(() => {
      if (moved() !== false && !reduced()) once = warp(comeIn);
      schedule();
    }, goOut);
  }

  function travel() {
    const calm = pace() === 'live' || pace() === 'slow';
    if (!calm || !hop()) armTravel();
  }

  /** A clip once on the desktop, then its loop again. False when it can't (off, walking, on its way, too
   *  long): on its way, until its first message there, it would take the place of coming together. */
  function play(id) {
    if (!out || stroller.walk() || leaving || gone || !frames()?.cellsOf(id, lookNow())) return false;
    const ms = engine().bit.duration(id);
    once = { id, seq: ++seq, until: Date.now() + ms + ONCE_MARGIN_MS };
    recent.push(id);
    if (recent.length > 4) recent.shift();
    schedule();
    return true;
  }

  // Its own fidgets, at the pace of the person's own Bit (bit-director.js idleGap/idleFidget).
  function armFidget() {
    clearTimeout(fidgetTimer);
    const D = engine().bitDirector;
    const rhythm = app()?.director() || D?.CLASSIC;
    const ctx = { ...app()?.context(), worn: lookNow()?.ids || [] };
    const gap = D && rhythm ? D.idleGap(rhythm, pace(), ctx) : 0;
    fidgetTimer = setTimeout(() => {
      const id = gap && !reduced() ? D.idleFidget(rhythm, ctx, recent) : null;
      if (id) play(id);
      armFidget();
    }, gap || QUIET_RETRY_MS);
  }

  // Its strolls (desk-stroll.js): it may start one when out and idle, on the bar, at a calm pace.
  const stroller = window.BitDeskStroll.create({
    free: () => out && !leaving && !still() && !spots().busy() && !reduced() && (pace() === 'live' || pace() === 'slow')
      && (resting() === 'idle' || window.BitMoments.takesBreaks?.(resting()) === true), // from its desk too, never gaming or talking
    roam: () => prefs().roam,
    from: () => spot().x,
    bounds: () => spots().bounds(spot().x),
    wings: inNotch, // in the notch: from wing to wing
    canJump: () => !!engine().bitCellsWarp,
    seq: () => ++seq,
    changed: schedule,
    teleport,
  });

  /** Tapped: a poke, and what the person chose for a tap (prefs.tap) alone in the Xenon menu's window, where
   *  they are; with no window to show it (the server says 'closed'), on the dashboard. The pocket opens in a
   *  little window of its own just over Bit, where the shell has one (caps.bitPocket, pocket_window.rs). One
   *  key of the pocket runs at once (tap-key.js); a key this PC no longer has opens the pocket. */
  async function tapped() {
    const pokes = (engine().bit?.POKES || []).filter((id) => id !== recent[recent.length - 1]);
    if (pokes.length) play(pokes[Math.floor(Math.random() * pokes.length)]);
    if (prefs().tap === 'key' && await window.BitTapKey?.run(prefs().tapKey)) return;
    const open = { chat: 'chat', room: 'bitroom' }[prefs().tap] || 'pocket';
    if (open === 'pocket' && caps().bitPocket === true) {
      try { window.location.href = (window.__xenonSignal || String)('xenon-app:bit-pocket'); return; } catch { /* the menu's window, below */ }
    }
    const r = await fetch(SERVER + '/screen-menu', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sheet: { open } }),
    }).then((res) => res.json()).catch(() => null);
    if (r?.where !== 'screen') window.BitCompanion?.tap(null);
  }

  /** The wheel over it (bit_desk.rs wheel_call): one size up (1) or down (-1), kept in its prefs. */
  function resize(step) {
    if (out && spots().resize(Number(step))) schedule();
  }

  const third = (n) => clamp01(Math.round(n * 1000) / 1000);

  /** Dropped: x along the bar, y how high (-1 on the bar), mx, my the corner of the screen it landed on.
   *  It lives there (desk-spot.js), or goes back where it was when it may not (the dashboard's screen). */
  async function drop(x, y, mx, my) {
    const along = Number(x);
    if (!Number.isFinite(along)) return;
    stroller.settle();
    stroller.arm();
    const high = Number(y);
    const went = spots().drop(here(), { x: third(along), y: Number.isFinite(high) && high >= 0 ? third(high) : null, mx: Number(mx), my: Number(my) }, prefs().desk === 'all');
    if (went && prefs().desk === 'all') monitor = went.screen;
    resend = true;
    schedule();
    if (!went?.saved) return;
    await went.saved;
    resend = true;
    schedule();
  }

  function start() {
    addEventListener('xenon-bit', schedule);
    addEventListener('xenon-bit-signals', schedule); // a sign on its antenna and screen comes or goes (signs.js)
    addEventListener('xenon-bit-desk-try', schedule); // something from the room put on, or its ten minutes over
    addEventListener('xenon-bit-work', schedule); // Claude Code or Codex start or stop working (moments.js)
    addEventListener('xenon-bit-birth', schedule); // the stage of its birth opened or closed (birth.js)
    addEventListener('xenon-bit-timer-show', schedule); // its timer's time left takes its place or gives it back (timer-now.js)
    addEventListener('xenon-bit-mic-show', schedule); // the microphone, the same (mic-now.js)
    schedule();
    armFidget();
    armTravel();
  }

  if (supported()) window.XenonNative?.afterLoad(start);

  window.BitDesk = Object.freeze({
    on: () => out,
    play,
    // The shell's words (bit_desk/window_win32.rs tell()).
    tapped,
    dropped: drop,
    resize,
    ground: (a, b) => { if (spots().ground(Number(a), Number(b))) schedule(); },
    arrived: () => stroller.arrived(),
    hop,
    screens: () => screens()?.list() || [],
  });
})();
