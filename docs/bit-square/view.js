// docs/bit-square/view.js: the square on screen: the small picture blown up in whole pixels at every frame,
// while it is in view, and the hand that moves it: drag, wheel, arrows, keys, a tap on a Bit.
// What happens is life.js's work; what is written beside it is page.js's. Needs painter.js and tags.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const cam = S.camera;
  const { tags, painter } = S;
  const { CALM } = V;
  const { W } = L;
  const mod = (v, n) => ((v % n) + n) % n;
  const rnd = Math.round;

  const $ = (id) => document.getElementById(id);
  const cv = $('sq-scene');
  const out = cv.getContext('2d');
  const arrows = [
    [$('sq-left'), -1],
    [$('sq-right'), 1],
  ].filter(([arrow]) => arrow); // none on the home; prettier-ignore
  const NIGHTFALL = 1.6; // seconds from day to night
  const DRAGGED = 5; // screen pixels before a press is a drag
  const TOUCH = 5; // how much wider a finger's aim is, in the landscape's pixels
  const on = { sky: null, frame: null, touch: null }; // what the page listens to
  const sky = { night: 0, goal: 0 };
  let t = 0;
  let last = 0;
  let raf = 0;
  let onScreen = true;
  let paused = false;

  // ── time ──
  function draw(dt = 0) {
    const low = painter.paint({ t, dt, night: sky.night, onsky: on.sky });
    out.imageSmoothingEnabled = false;
    const { cell } = cam;
    out.drawImage(low, -rnd((cam.x - Math.floor(cam.x)) * cell), -rnd((cam.y - Math.floor(cam.y)) * cell), low.width * cell, low.height * cell);
    tags.paint(cv.clientWidth);
    on.frame?.();
  }
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (!paused) t += dt;
    if (sky.night !== sky.goal) {
      const next = sky.night + (Math.sign(sky.goal - sky.night) * dt) / NIGHTFALL;
      V.night = sky.night = Math.max(0, Math.min(1, next));
    }
    if (!paused) V.step(dt);
    cam.step(dt);
    draw(paused ? 0 : dt);
    wake();
  }
  function wake() {
    if (CALM || !cam.ready) return;
    if (!raf && !document.hidden && onScreen && (!paused || cam.moving())) raf = requestAnimationFrame(tick);
  }
  const again = () => {
    last = performance.now();
    wake();
  };
  /** With reduced motion, or paused, nothing moves by itself: a frame is drawn when something was asked. */
  const still = () => {
    if (CALM && cam.ready) draw();
    else if (paused) wake();
  };
  function fit() {
    const dpr = window.devicePixelRatio || 1;
    if (!cv.clientWidth || !cv.clientHeight) return;
    cv.width = rnd(cv.clientWidth * dpr);
    cv.height = rnd(cv.clientHeight * dpr);
    cam.fit(cv.width, cv.height, dpr);
    painter.fit();
    tags.fit(arrows[0]?.[0]);
    draw();
  }

  // ── the hand ──
  const point = (e) => {
    const r = cv.getBoundingClientRect();
    return [mod(cam.x + (e.clientX - r.left) / cam.css, W), cam.y + (e.clientY - r.top) / cam.css];
  };
  /** Who is there: a Bit, 'cave', or null. */
  function hit(x, y, reach) {
    const over = (a) => {
      const feet = V.ground(a) - a.alt;
      return Math.abs(x - a.x) < 9 + reach && y > feet - 26 - reach && y < feet + 3 + reach;
    };
    const near = V.crowd.filter((a) => a.seen > 0.5 && !tags.hidden(a) && over(a));
    if (near.length) return near.sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x) + (b.y - a.y) * 0.3)[0];
    const c = L.CAVE;
    return V.cave && Math.abs(x - c.x) < c.w / 2 && y > c.y - c.h && y < c.y + 2 ? 'cave' : null;
  }
  const capture = (node, e) => {
    try {
      node.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer already left */
    }
  };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    cam.human();
    drag = { x: e.clientX, cam: cam.x, moved: false, v: 0, at: e.timeStamp };
    cam.held = true;
    capture(cv, e);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (e.pointerType === 'mouse') cam.human();
      const h = hit(...point(e), 0);
      tags.hover = h === 'cave' ? null : h;
      cv.style.cursor = h ? 'pointer' : 'grab';
      still();
      return;
    }
    if (Math.abs(e.clientX - drag.x) > DRAGGED) drag.moved = true;
    if (!drag.moved) return;
    const to = drag.cam - (e.clientX - drag.x) / cam.css;
    drag.v = (to - cam.x) / Math.max(8, e.timeStamp - drag.at);
    drag.at = e.timeStamp;
    cam.move(to);
    still();
  });
  const letGo = () => {
    const d = drag;
    drag = null;
    cam.held = false;
    return d;
  };
  cv.addEventListener('pointerup', (e) => {
    const d = letGo();
    if (!d) return;
    if (d.moved) {
      if (!CALM && e.timeStamp - d.at < 60) cam.fling(d.v * 1000);
      return;
    }
    const h = hit(...point(e), e.pointerType === 'mouse' ? 0 : TOUCH);
    if (h) on.touch?.(h);
  });
  cv.addEventListener('pointercancel', letGo);
  cv.addEventListener('pointerleave', () => {
    tags.hover = null;
  });
  const sideways = (e) => {
    const d = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
    if (!d || (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY))) return;
    e.preventDefault();
    cam.move(cam.x + d / cam.css);
    still();
  };
  cv.addEventListener('wheel', sideways, { passive: false });

  // ── the keyboard ──
  // Enter goes from one Bit to the next, left to right, until everyone who is out has been met.
  const met = new Set();
  function nextBit() {
    const all = V.crowd.filter((a) => a.seen > 0.5 && !tags.hidden(a));
    const from = met.size && tags.chosen ? tags.chosen.x : cam.to;
    if (all.every((a) => met.has(a))) met.clear();
    const a = all.filter((b) => !met.has(b)).sort((p, q) => mod(p.x - from, W) - mod(q.x - from, W))[0];
    if (!a) return;
    met.add(a);
    on.touch?.(a);
  }
  const DIR = { ArrowLeft: -1, ArrowRight: 1, Enter: 0 };
  cv.addEventListener('keydown', (e) => {
    if (!(e.key in DIR) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (e.key === 'Enter') nextBit();
    else if (!CALM || !e.repeat) cam.press(DIR[e.key]);
    still();
  });
  for (const end of ['keyup', 'blur']) cv.addEventListener(end, () => cam.release());
  for (const [arrow, dir] of arrows) {
    const press = () => {
      cam.press(dir);
      still();
    };
    arrow.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      capture(arrow, e);
      press();
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) arrow.addEventListener(end, () => cam.release());
    arrow.addEventListener('contextmenu', (e) => e.preventDefault());
    arrow.addEventListener('click', (e) => {
      if (e.detail) return; // from the keyboard only: a finger already did it
      press();
      cam.release();
    });
  }

  // ── what the page asks ──
  /** Day (0) or night (1); at once before the start and with reduced motion. */
  function night(goal) {
    sky.goal = goal;
    if (!CALM && cam.ready) return;
    V.night = sky.night = goal;
    still();
  }
  function follow(a) {
    cam.chase(a);
    still();
  }
  function choose(a) {
    tags.chosen = a;
    still();
  }
  /** With reduced motion what was asked is shown already done: these seconds go by at once, up to a while after `done`. */
  function skip(seconds, done, after = 2) {
    if (!CALM) return;
    let more = after * 20;
    for (let i = 0; i < seconds * 20 && more > 0; i++) {
      V.step(0.05);
      if (done?.()) more--;
    }
    if (cam.follow) cam.look(cam.follow.x);
    still();
  }
  /** Stopped, everybody stays where they are; the arrows and the hand still move the view. */
  function pause(stop) {
    paused = stop;
    cam.wander(!stop);
    again();
  }
  /** The landscape is there at once; the Bits come when the page has them. */
  function start() {
    fit();
    new ResizeObserver(fit).observe(cv);
    document.addEventListener('visibilitychange', again);
    new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      again();
    }).observe(cv);
    again();
  }

  S.view = Object.freeze({ on, start, night, isNight: () => !!sky.goal, follow, choose, skip, still, pause });
})();
