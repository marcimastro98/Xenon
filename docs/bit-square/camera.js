// docs/bit-square/camera.js: the view that goes along the square. The landscape has no end: past its last
// pixel it begins again, so positions are counted without ever starting again from zero. Held, an arrow
// makes it go by; left alone it goes round by itself, a stop at a time. Needs life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const { CALM } = V;
  const { W, H } = L;

  const SEEN_ROWS = 196; // how many pixels of the landscape fit in height, at least
  const LOW = 280; // on a picture lower than this its pixels are smaller, or the stage would be cut
  // Pixels a second, by hand and by itself; the least an arrow goes, as a share of the view.
  const FAST = 460;
  const TOUR = 130;
  const STEP = 0.4;
  // How firmly the view is drawn to where it goes.
  const SOFT = 4;
  const SLOW = 1.5;
  const BRAKING = 8;
  // Seconds alone before it goes by itself: after a touch, after choosing a Bit; and at each place.
  const ALONE = 10;
  const WITH = 40;
  const STAY = 13;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mod = (v, n) => ((v % n) + n) % n;

  // x and to: where the left edge is and where it is going. cell: screen pixels in one of the landscape's.
  const cam = { x: 0, v: 0, k: SOFT, y: 0, to: 0, cell: 3, css: 1, vw: 100, vh: 100, follow: null, ready: false, held: false, alone: true };
  let push = 0;
  let began = 0;
  let touched = 0;
  let until = 0;
  let touring = false;
  let now = 0;

  /** The canvas has this size: how much of the landscape is in it. */
  function fit(w, h, dpr) {
    const middle = cam.ready ? cam.x + cam.vw / 2 : L.STAGE.x;
    cam.cell = Math.max(Math.ceil((h / dpr < LOW ? 1 : 1.6) * dpr), Math.floor(h / SEEN_ROWS));
    cam.vw = w / cam.cell;
    cam.vh = h / cam.cell;
    cam.css = cam.cell / dpr;
    cam.y = cam.rest = H - cam.vh;
    cam.x = cam.to = middle - cam.vw / 2;
    cam.v = 0;
    cam.ready = true;
  }
  /** The shortest way from the middle of the view to x, either way round. */
  const way = (x) => mod(x - cam.x - cam.vw / 2 + W / 2, W) - W / 2;
  function look(x) {
    cam.k = SOFT;
    cam.to = cam.x + way(x);
    if (CALM) cam.x = cam.to;
  }
  function brake() {
    cam.k = BRAKING;
    cam.to = cam.x + cam.v / BRAKING;
  }
  /** Somebody is there: the view stops going by itself. */
  function human() {
    touched = now;
    if (!touring) return;
    touring = false;
    cam.follow = null;
    brake();
  }

  // ── the arrows: held, the landscape goes by and stops where one lets go, but never before a good step ──
  function press(dir) {
    if (push === dir) return;
    human();
    const going = !cam.follow && (cam.to - cam.x) * dir > 0; // one tap after another: they add up
    cam.follow = null;
    if (CALM) {
      cam.x = cam.to = cam.x + dir * cam.vw * 0.6;
      return;
    }
    push = dir;
    cam.k = SOFT;
    began = cam.to = going ? cam.to : cam.x;
  }
  function release() {
    if (!push) return;
    const least = began + push * cam.vw * STEP;
    const { k } = cam;
    brake();
    if ((least - cam.to) * push > 0) Object.assign(cam, { to: least, k });
    push = 0;
    human();
  }
  /** alone: whether it goes round by itself. Told not to, it stops where it is and goes only where a hand takes it. */
  function wander(alone) {
    cam.alone = alone;
    if (!alone) Object.assign(cam, { follow: null, to: cam.x, v: 0 });
  }
  const moving = () => !!push || cam.held || cam.v !== 0 || cam.to !== cam.x;
  /** Dragged there. */
  function move(x) {
    human();
    Object.assign(cam, { follow: null, to: x, x, v: 0 });
  }
  /** Let go while moving: it glides on. speed: in pixels a second. */
  function fling(speed) {
    cam.v = clamp(speed, -FAST, FAST);
    cam.to = cam.x + cam.v * 0.5;
  }
  function follow(a) {
    human();
    cam.follow = a;
    if (a) look(a.x);
  }

  // ── by itself: where something is happening a little further on, or simply there, and something begins ──
  function tour() {
    if (!cam.alone || push || cam.held || now - touched < (cam.follow && !touring ? WITH : ALONE) || now < until) return;
    const ahead = (e) => mod(e.a.x - cam.x - cam.vw / 2, W);
    const next = V.events
      .filter((e) => e.grand && e.end > V.t + 3 && !e.a.aboard && ahead(e) > cam.vw * 0.4 && ahead(e) < cam.vw * 1.3)
      .sort((p, q) => ahead(p) - ahead(q))[0];
    touring = true;
    until = now + STAY;
    cam.k = SLOW;
    cam.follow = next?.a || null;
    if (!next) cam.to = cam.x + cam.vw * 0.85;
  }
  function travel(dt) {
    if (push)
      cam.to += push * clamp(cam.vw * 0.65, 130, 300) * dt; // on a narrow screen the same speed would be too much
    else if (cam.follow) {
      if (V.crowd.includes(cam.follow)) cam.to = cam.x + way(cam.follow.x);
      else cam.follow = null;
    }
    // A spring that never swings past: it starts softly and stops softly.
    const { k } = cam;
    const most = touring ? TOUR : FAST;
    cam.v = clamp(cam.v + (k * k * (cam.to - cam.x) - 2 * k * cam.v) * dt, -most, most);
    cam.x += cam.v * dt;
    if (!push && Math.abs(cam.to - cam.x) < 0.05 && Math.abs(cam.v) < 0.5) Object.assign(cam, { x: cam.to, v: 0 });
  }
  function step(dt) {
    now += dt;
    tour();
    travel(dt);
    V.eye = { x: mod(cam.x + cam.vw / 2, W), half: cam.vw / 2 - 16 };
  }

  S.camera = Object.assign(cam, { fit, look, human, press, release, move, fling, step, chase: follow, wander, moving });
})();
