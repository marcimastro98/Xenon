'use strict';
// The timer the person started and is waiting on, for their own Bit: the pocket's timer key says how
// long is left and stops it (pocket.js), and Bit on the desktop, or in a Mac's notch, gives its place to
// the time left now and then (desk.js, drawn by desk-frames.js). A timer started from the pocket shows
// nowhere else when no dashboard is open, so without this a press looked like nothing happened.
// Fed by the stream's 'timer_update' (moments.js hands it on), and read when loaded and when the pocket
// opens (its own window has no stream). The time left is counted here, never asked again: no poll.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root?.document) root.BitTimer = api.live(root);
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const SHOW_FIRST_MS = 6000; // shown this long once it starts
  const SHOW_EVERY_MS = 60000; // then once a minute
  const SHOW_FOR_MS = 5000; // for this long
  const LAST_MS = 10000; // and all through its last seconds

  /** The running countdown that ends first: { label, startedAt, endsAt }, or null. */
  function soonest(timers, now) {
    let best = null;
    for (const t of Array.isArray(timers) ? timers : []) {
      if (t?.status !== 'running' || t.kind === 'stopwatch') continue;
      const left = Math.max(0, (Number(t.durationSecs) || 0) - (Number(t.pausedElapsed) || 0));
      const endsAt = (Number(t.startedAt) || now) + left * 1000;
      if (endsAt > now && (!best || endsAt < best.endsAt)) best = { label: String(t.label || ''), startedAt: Number(t.startedAt) || 0, endsAt };
    }
    return best;
  }

  /**
   * Whether the time left takes Bit's place now, and until when that holds.
   * `from` is when this timer was first heard: it shows at once, then a while every minute, then to the end.
   */
  function phase(now, from, endsAt) {
    if (now >= endsAt) return { show: false, until: Infinity };
    const lastFrom = endsAt - LAST_MS;
    if (now >= lastFrom) return { show: true, until: endsAt };
    const since = now - from;
    if (since < SHOW_FIRST_MS) return { show: true, until: Math.min(from + SHOW_FIRST_MS, lastFrom) };
    const k = Math.floor(since / SHOW_EVERY_MS);
    const shownAt = from + k * SHOW_EVERY_MS;
    if (k >= 1 && now < shownAt + SHOW_FOR_MS) return { show: true, until: Math.min(shownAt + SHOW_FOR_MS, lastFrom) };
    return { show: false, until: Math.min(from + (k + 1) * SHOW_EVERY_MS, lastFrom) };
  }

  /** Seconds as the clock reads them: 9:05, 18:32, 1h05 from an hour up, and 10h from ten (Bit's screen is 20 cells). */
  function clock(secs) {
    const s = Math.max(0, Math.ceil(secs));
    if (s >= 36000) return `${Math.floor(s / 3600)}h`;
    if (s >= 3600) return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // What makes it another timer, or the same one moved (paused, resumed): what shows changes.
  const key = (c) => (c ? `${c.label}|${c.startedAt}|${c.endsAt}` : '');

  function live(w) {
    let timers = [];
    let current = null; // { label, endsAt, from }
    let wake = 0;
    let shown = false;

    // 'xenon-bit-timer': another timer, or none (the pocket's key); '-show': its time takes Bit's place or gives it back (desk.js).
    const tell = (what = '') => w.dispatchEvent(new w.CustomEvent('xenon-bit-timer' + what));

    // One timeout to the next change of what shows; none while no timer runs.
    function arm() {
      w.clearTimeout(wake);
      wake = 0;
      const now = Date.now();
      if (current && now >= current.endsAt) current = null;
      const p = current ? phase(now, current.from, current.endsAt) : { show: false, until: Infinity };
      if (p.show !== shown) { shown = p.show; tell('-show'); }
      if (current) wake = w.setTimeout(arm, Math.max(50, Math.min(p.until, current.endsAt) - now));
    }

    function heard(d) {
      timers = Array.isArray(d?.timers) ? d.timers : [];
      const now = Date.now();
      const next = soonest(timers, now);
      // Started again under the same name is a new timer: it shows at once again.
      const same = current && next && current.label === next.label && current.startedAt === next.startedAt;
      const changed = key(current) !== key(next);
      current = next ? { ...next, from: same ? current.from : now } : null;
      if (changed) tell(); // only a change: the pocket redraws its keys on it
      arm();
    }

    // A page opened while a timer runs has no 'timer_update' yet, and the pocket's own window has no
    // stream at all: it reads them when it opens. SERVER is js/state.js's page-wide const where there is one.
    function load() {
      if (typeof w.fetch !== 'function') return;
      w.fetch((typeof SERVER === 'string' ? SERVER : '') + '/api/timers').then((r) => r.json()).then(heard).catch(() => { /* none shown, as before */ });
    }
    load();

    return Object.freeze({
      heard,
      load,
      /** The timer it waits on, with the seconds left: { label, left } or null. */
      now: () => (current && current.endsAt > Date.now() ? { label: current.label, left: (current.endsAt - Date.now()) / 1000 } : null),
      /** The time left takes Bit's place now: { left, until } in seconds and ms, or null. */
      showing: () => {
        if (!current || !shown) return null;
        const now = Date.now();
        return { left: (current.endsAt - now) / 1000, until: phase(now, current.from, current.endsAt).until };
      },
      clock,
    });
  }

  return Object.freeze({ soonest, phase, clock, live });
});
