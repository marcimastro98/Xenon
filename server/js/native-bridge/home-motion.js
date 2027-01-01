// The dashboard on its way to the desktop and back. While a finger drags the bottom edge up, the whole
// dashboard is a card that shrinks and stays under it, with Bit coming up on it. Let go high enough, or
// flick, and the card closes into the round button; short of that it grows back. On the way back it opens
// from the button. The Windows app cuts its window to the same card at every frame (monitor/home_motion.rs).
'use strict';

window.NativeBridgeHomeMotion = ({ EDGE_ZONE, canStart, goHome, face, zoom }) => {
  const REACH = 0.6;       // of the screen's height: the travel that brings the card to its smallest
  const SMALLEST = 0.35;   // the card under the finger, of the whole screen
  const COMMIT = 0.18;     // of the screen's height: let go higher than this and it goes
  const MIN_COMMIT = 56;   // px, on a low screen
  const FLICK = 0.45;      // px per ms: a flick upwards goes from lower down, one downwards stays
  const FLICK_RISE = 24;
  const CORNER = 36;
  const OUT_MS = 420;      // from a tap on the handle
  const FLING_MS = 320;    // from under the finger
  const BACK_MS = 300;
  const IN_MS = 420;
  const HOLD_MS = 60;      // the page lays itself out again behind the button
  const SMALL = 160;       // CSS px: a window this low is the round button
  const BUTTON = 84;       // the round button's side and its gap from the top, as the app draws it
  const GAP = 8;
  const MARK = 128;        // px, Bit at its largest on the card
  const SLOP = 16;         // px: a press that moved less than this is still a click
  const STILL_MS = 600;    // with animations off the swipe is a flick, as nothing shows it is held

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const easeInOut = (t) => t * t * (3 - 2 * t);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const whole = () => ({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, r: 0, veil: 0, mark: 0 });

  // Where the app puts its button. Where it draws none (no compositor, an older app) the button is the
  // window itself, 84 pixels of the screen.
  function button() {
    const caps = window.__XENON_NATIVE_CAPS__;
    const scale = caps?.homeMotion || caps?.returnButton ? zoom() : window.devicePixelRatio || 1;
    const side = BUTTON / scale;
    return { x: (window.innerWidth - side) / 2, y: GAP / scale, w: side, h: side, r: side / 2, veil: 1, mark: 1, circle: true };
  }

  let card = null, cover = null, going = false, turn = 0, frame = 0, late = null, tidy = null;
  let wasSmall = window.innerHeight <= SMALL; // a page loaded as the button still springs out of it
  let arriving = false;
  // Where the finger came down, where it is, where it has just been and how far up it ever got.
  let start = null, at = null, trail = [], far = 0;

  // ── Drawing ──────────────────────────────────────────────────────────────

  // The card as the app has to cut it, in parts of the window; null for all of it.
  function cut(c) {
    if (window.__XENON_NATIVE_CAPS__?.homeMotion !== true) return;
    const W = window.innerWidth, H = window.innerHeight;
    const parts = c && [c.x / W, c.y / H, (c.x + c.w) / W, (c.y + c.h) / H, c.r / H].map((v) => clamp(v));
    // An object, never a string: the shell's own listener takes strings for its commands.
    window.chrome?.webview?.postMessage({ xenonCut: parts });
  }

  // The button's face over the card: its dark ground comes up by `veil`, Bit on it by `mark`.
  function paintCover(c, z) {
    if (!cover) {
      cover = face();
      document.documentElement.appendChild(cover);
    }
    Object.assign(cover.style, {
      left: `${c.x / z}px`, top: `${c.y / z}px`, width: `${c.w / z}px`, height: `${c.h / z}px`, borderRadius: `${c.r / z}px`,
    });
    cover.style.setProperty('--veil', String(c.veil));
    cover.style.setProperty('--mark', String(c.mark));
    cover.style.setProperty('--mark-side', `${Math.min(Math.min(c.w, c.h) * 0.58, MARK) / z}px`);
  }

  // The dashboard shrinks to fill the card, and is clipped to it where their shapes differ.
  function paint(c) {
    card = c;
    const W = window.innerWidth, H = window.innerHeight, z = window.__pageZoom || 1;
    const sx = window.scrollX || 0, sy = window.scrollY || 0;
    const s = Math.max(c.w / W, c.h / H);
    const tx = c.x + c.w / 2 + sx - s * (sx + W / 2);
    const ty = c.y + c.h / 2 + sy - s * (sy + H / 2);
    const left = (sx + W / 2 - c.w / s / 2) / z, top = (sy + H / 2 - c.h / s / 2) / z;
    const right = document.body.offsetWidth - left - c.w / s / z, bottom = document.body.offsetHeight - top - c.h / s / z;
    Object.assign(document.body.style, {
      transformOrigin: '0 0',
      transform: `translate(${tx / z}px, ${ty / z}px) scale(${s})`,
      clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round ${c.r / s / z}px)`,
      opacity: c.veil >= 1 ? '0' : '', // not even a fringe of it around the button
    });
    paintCover(c, z);
    cut(c);
  }

  function halt() {
    turn += 1;
    cancelAnimationFrame(frame);
    clearTimeout(late);
    clearTimeout(tidy);
    going = false;
  }

  // The dashboard as it is.
  function reset() {
    halt();
    arriving = false;
    if (!card) return;
    card = null;
    cover?.remove();
    cover = null;
    Object.assign(document.body.style, { transform: '', transformOrigin: '', clipPath: '', opacity: '' });
    cut(null);
  }

  // Bit and the ground come first, well before the card has finished its way.
  function between(from, to, k, t) {
    const lerp = (a, b, by) => a + (b - a) * by;
    const [x, y, w, h] = ['x', 'y', 'w', 'h'].map((key) => lerp(from[key], to[key], k));
    return {
      x, y, w, h,
      r: lerp(from.r, to.circle ? Math.min(w, h) / 2 : to.r, k),
      veil: lerp(from.veil, to.veil, clamp(t / 0.45)),
      mark: lerp(from.mark, to.mark, clamp(t / 0.25)),
    };
  }

  function glide(to, ms, ease, done) {
    halt();
    const mine = turn, from = card || whole(), start = performance.now();
    const end = () => {
      if (mine !== turn) return;
      paint(to);
      halt();
      done();
    };
    const step = () => {
      if (mine !== turn) return;
      const t = clamp((performance.now() - start) / ms);
      if (t >= 1) { end(); return; }
      paint(between(from, to, ease(t), t));
      frame = requestAnimationFrame(step);
    };
    late = setTimeout(end, ms + 150); // a page that is not being drawn gets no frames
    step();
  }

  // ── Leaving and coming back ──────────────────────────────────────────────

  // `atRest` leaves the page as the button, `send` tells the app to go.
  function out(send, atRest) {
    start = null; // sent off by the Deck under a finger still dragging
    arriving = false; // and while it is still opening, which a later resize must not restart
    if (still()) { reset(); atRest(); send(); return; }
    const held = card !== null;
    glide(button(), held ? FLING_MS : OUT_MS, held ? easeOut : easeInOut, () => {
      atRest();
      send();
      tidy = setTimeout(reset, 600); // an app that stays where it is (a visit) gets its dashboard back
    });
    going = true;
  }

  // The app put its window back while the page was still on its way: it stays the dashboard.
  function cancel() {
    if (going) reset();
  }

  // Also again while it opens: Windows can give the window its size in two steps.
  function arrive() {
    halt();
    if (still()) { reset(); cut(null); return; } // the app opened on the button's circle: whole at once
    arriving = true;
    paint(button());
    late = setTimeout(() => glide(whole(), IN_MS, easeOut, reset), HOLD_MS);
  }

  window.addEventListener('resize', () => {
    const small = window.innerHeight <= SMALL;
    if (small) reset();
    else if (wasSmall || arriving) arrive();
    wasSmall = small;
  });

  // ── The swipe ────────────────────────────────────────────────────────────

  // The card shrinks around the point the finger took hold of, which stays under it.
  function follow() {
    const W = window.innerWidth, H = window.innerHeight;
    const p = clamp((start.y - at.y) / (H * REACH));
    const s = 1 - (1 - SMALLEST) * p;
    paint({
      x: clamp(at.x - start.x * s, 0, W - W * s),
      y: clamp(at.y - start.y * s, 0, H - H * s),
      w: W * s, h: H * s,
      r: CORNER * clamp(p * 5),
      veil: clamp(p / 0.75), // dims as Bit comes up, so the two never fight
      mark: clamp(p / 0.2),
    });
  }

  function begin(x, y, target) {
    if (going || y < window.innerHeight - EDGE_ZONE || !canStart(target)) return;
    if (card) halt(); // a card still falling back is taken again
    const t = performance.now();
    start = at = { x, y, t };
    trail = [{ y, t }];
    far = 0;
  }

  function move(x, y) {
    if (!start) return;
    at = { x, y };
    const now = performance.now();
    trail.push({ y, t: now });
    while (trail.length > 2 && now - trail[0].t > 100) trail.shift();
    const rise = start.y - y, aside = Math.abs(x - start.x);
    far = Math.max(far, rise);
    if (still()) {
      if (rise >= MIN_COMMIT && aside < 90 && now - start.t <= STILL_MS) { start = null; goHome(); }
      return;
    }
    // Only a finger going more up than sideways takes the dashboard with it.
    if (card || (rise > 8 && rise > aside)) follow();
  }

  // The click that ends a drag would press whatever is now under the finger.
  function swallowClick() {
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    document.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 400);
  }

  function goes() {
    const rise = start.y - at.y;
    if (Math.abs(at.x - start.x) > rise) return false; // a swipe across the pages that drifted up
    const first = trail[0], last = trail[trail.length - 1];
    const speed = performance.now() - last.t > 100 ? 0 : (first.y - last.y) / Math.max(1, last.t - first.t);
    if (speed > FLICK) return rise >= FLICK_RISE;
    return speed > -FLICK && rise >= Math.max(MIN_COMMIT, window.innerHeight * COMMIT);
  }

  // `lifted`: the finger left the screen. A drag the browser or a second finger cuts short never goes.
  function release(lifted) {
    if (!start) return;
    const go = lifted && card !== null && goes();
    start = null;
    if (!card) return;
    if (far > SLOP) swallowClick();
    if (go) goHome();
    if (card && !going) glide(whole(), BACK_MS, easeOut, reset);
  }

  // Fingers are read from TOUCH events, not pointer events: once the browser takes a touch drag for
  // panning (the pager's snap, any list) it cancels the pointer and the swipe was lost.
  const passive = { passive: true };
  const mouse = (fn) => (e) => { if (e.pointerType !== 'touch') fn(e); };
  document.addEventListener('pointerdown', mouse((e) => begin(e.clientX, e.clientY, e.target)), passive);
  document.addEventListener('pointermove', mouse((e) => move(e.clientX, e.clientY)), passive);
  document.addEventListener('pointerup', mouse(() => release(true)), passive);
  document.addEventListener('pointercancel', mouse(() => release(false)), passive);
  // One finger only.
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { release(false); return; }
    begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, passive);
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) { release(false); return; }
    move(e.touches[0].clientX, e.touches[0].clientY);
  }, passive);
  document.addEventListener('touchend', () => release(true), passive);
  document.addEventListener('touchcancel', () => release(false), passive);

  return { out, cancel, leaving: () => going };
};
