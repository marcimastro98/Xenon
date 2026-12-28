// docs/bit-square/solo.js: what a Bit does with a thing that costs something: a show on the stage, a run
// down the hill on its sled, a walk with a supporter's thing that makes the others bow, a flight with the
// balloon, a snowfall it vanishes in. Every scene is a generator that yields what it waits for (life.js).
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const P = S.sprites;
  const V = S.life;
  const { crowd, sparks, WALK, between, pick, wear, owns, free, play, boxOf, spot, begin, finish, tell, run, wait, go, does, near } = V;
  const { release, burst, flurry, ground, zoneAt } = V;
  const wardrobe = globalThis.Xenon.bitWardrobe;

  const G = 150;
  const CLIMB = 30;
  const PULL = 197; // how the hill pulls a sled, and how the snow holds back a sled and a cardboard box
  const DRAG_SLED = 34;
  const DRAG_BOX = 43;
  // A free thing that goes on the stage too: it presents the evening.
  const HOST = 'bowtie';
  // What the others do while they watch.
  const WATCHES = ['cheer', 'giggle', 'hop', 'nod', 'surprised'];
  const CROWD_DOES = {
    guitar: ['dance', 'headbang', 'shuffle', 'sway', 'cheer', 'dance'],
    topHat: ['surprised', 'cheer', 'giggle', 'surprised', 'hop'],
  };
  const PARTY = ['#ff5a6e', '#ffd75e', '#7ad7ff', '#6ee787', '#b98bea'];

  function perform(a, id) {
    a.task = 'stage';
    a.legs = [];
    V.onStage = a;
    run(a, show(a, id));
  }
  function confetti(cx) {
    for (let i = 0; i < 90; i++) {
      const y = L.GY - between(66, 78);
      sparks.push({
        x: cx + between(-70, 70),
        y,
        vx: between(-9, 9),
        vy: between(4, 18),
        g: 9,
        s: 2,
        life: 0,
        max: between(1.6, 3.2),
        c: pick(PARTY),
      });
    }
  }
  // A Bit goes up on the stage; the ones nearby come to see, and dance if it is music.
  function* show(a, id) {
    const { x: cx, y, stairs, half } = L.STAGE;
    const high = L.STAGE.high - 6; // its feet a little inside the boards
    const far = a.x < stairs - 160 || a.x > cx + 160;
    yield go(
      a,
      { x: stairs - 6, y: 15, run: far },
      { x: stairs + 24, y, alt: high, speed: a.me ? 40 : WALK },
      { x: cx + between(-10, 10), y, alt: high, speed: a.me ? 60 : WALK },
    );
    const event = begin(a, `act:${id}`);
    const guests = near(cx, 330).slice(0, 15);
    V.playing = id;
    for (const g of guests) {
      const legs = [{ ...spot([cx - half - 8, cx + half + 8, 34, 74]), run: true }];
      Object.assign(g, { task: 'guest', legs, moves: CROWD_DOES[id] || WATCHES });
    }
    const until = V.t + (a.me ? 15 : 17);
    while (V.t < until) {
      yield does(a, P.actOf(id));
      if (id === 'guitar' && V.t < until) yield does(a, 'headbang');
    }
    V.playing = null;
    finish(event);
    V.party = V.t;
    confetti(cx);
    for (const g of guests) {
      if (g.task !== 'guest') continue;
      g.moves = null;
      play(g, pick(['cheer', 'celebrate', 'cheer', 'hop']));
    }
    yield does(a, 'bowThanks');
    guests.forEach(release);
    yield go(a, { x: stairs + 24, y, alt: high }, { x: stairs - 4, y: 15, alt: 0 }, spot([700, 846, 24, 70]));
    Object.assign(a, { task: '', zone: 'stage', rest: V.t + 25 });
    V.onStage = null;
  }

  // Up the hill and down again: on its sled, or on a cardboard box if it has none.
  function* ride(a) {
    const sled = owns(a, 'sled');
    a.task = 'ride';
    wear(a, 'ride');
    const up = { x: 122, y: 64, speed: CLIMB };
    const top = { x: between(80, 126), y: a.me ? 64 : between(18, 42) }; // one's own in front of everyone
    if (a.me) yield go(a, { ...top, speed: 60 });
    else yield go(a, a.x > 408 ? { x: 408, y: 64, run: true } : { x: a.x, y: 64 }, up, top);
    a.dir = 1;
    if (sled) wear(a);
    else a.box = true;
    yield does(a, 'lookAround', 900);
    const event = begin(a, sled ? 'act:sled' : 'box');
    const drag = (sled ? DRAG_SLED : DRAG_BOX) * between(0.94, 1.03);
    a.slide = { v: 10, drag, up: 0, step: (dt) => slide(a, dt) };
    play(a, 'walk', 1e9);
    yield () => !a.slide;
    finish(event);
    for (const b of near(a.x, 70).slice(0, 5)) play(b, pick(['cheer', 'giggle', 'hello']));
    yield does(a, sled ? 'cheer' : 'giggle');
    Object.assign(a, { box: false, task: '', zone: 'hill', rest: V.t + between(4, 12) });
  }
  function slide(a, dt) {
    const s = a.slide;
    const slope = L.hill(a.x - 1) - L.hill(a.x + 1);
    if (!a.alt && !s.up) s.v += ((slope / 2) * PULL - s.drag) * dt;
    if (a.x < L.HILL.from + 45) s.v = Math.max(s.v, 26); // the top is flat: it pushes itself to the edge
    const before = L.hill(a.x);
    a.x += Math.max(s.v, 0) * dt;
    a.y += ((a.me ? 64 : 38) - a.y) * dt * 0.3;
    if (!s.jumped && s.v > 58 && a.x > L.HILL.bump) {
      s.up = s.v * 0.62;
      s.jumped = true;
    }
    if (s.up || a.alt) {
      a.alt = Math.max(0, a.alt + s.up * dt + before - L.hill(a.x));
      s.up -= G * dt;
      if (!a.alt) {
        s.up = 0;
        burst(a, '#ffffff', 14);
      }
    } else if (Math.random() < dt * s.v * 0.5) {
      const size = Math.random() < 0.3 ? 2 : 1;
      sparks.push({
        x: a.x - 12,
        y: ground(a) - 1,
        vx: between(-14, 4),
        vy: between(-26, -8),
        g: 60,
        s: size,
        life: 0,
        max: between(0.3, 0.7),
        c: '#ffffff',
      });
    }
    if (s.v < 6 && a.x > 160) {
      a.slide = null;
      play(a, 'idle', 300);
    }
  }

  // Who wears a supporter's thing goes for a walk; whoever it passes bows.
  function* parade(a) {
    a.task = 'parade';
    const id = a.worn.findLast((w) => wardrobe.item(w)?.source === 'supporter');
    const event = begin(a, 'parade');
    for (const x of a.x > 900 ? [1010, 850, 690, 540] : [690, 850, 1010, 1170]) {
      if (V.t - event.from > 40) break;
      yield go(a, { x, y: between(44, 58), speed: 15 });
      if (Math.random() < 0.6) yield does(a, P.actOf(id) || 'pose');
    }
    finish(event);
    Object.assign(a, { task: '', zone: zoneAt(a.x), rest: V.t + 20 });
  }
  function bow() {
    for (const a of crowd) {
      if (a.task !== 'parade') continue;
      for (const b of near(a.x, 34)) {
        if (b.me || V.t - b.bowed <= 25) continue;
        b.bowed = V.t;
        play(b, 'bowThanks');
      }
    }
  }

  // Up with the balloon, always beside the stage: it never hides who is playing.
  function* fly(a) {
    a.task = 'fly';
    const edge = L.STAGE.half + 34;
    const left = a.x < L.STAGE.x;
    const x = left ? Math.min(a.x, L.STAGE.x - edge) : Math.max(a.x, L.STAGE.x + edge);
    yield go(a, { ...spot(left ? [x - 30, x, 30, 66] : [x, x + 30, 30, 66]), run: Math.abs(x - a.x) > 30 });
    const event = begin(a, 'balloon');
    const way = left ? (x < 700 ? 1 : -1) : x > 1250 ? -1 : 1;
    const drift = way * between(50, 120);
    const high = L.hill(a.x) * 0.8; // from the hill it needs less to be over the roofs
    play(a, 'wave', 1e9);
    for (const b of near(a.x, 60).slice(0, 4)) play(b, pick(['surprised', 'wave', 'cheer']));
    yield go(a, { x: a.x + drift * 0.3, y: a.y, alt: 88 - high, speed: 17, air: true });
    yield go(a, { x: a.x + drift, y: a.y, alt: 80 - high, speed: 13, air: true });
    yield go(a, { x: a.x + drift * 0.2, y: a.y, alt: 0, speed: 20, air: true });
    finish(event);
    burst(a, '#ffffff', 8);
    Object.assign(a, { task: '', zone: zoneAt(a.x), rest: V.t + between(12, 25) });
  }

  // Gone in a flurry, and out of another one somewhere else.
  function* vanish(a) {
    a.task = 'vanish';
    yield does(a, 'twirl');
    a.fade = 1;
    flurry(a);
    yield wait(0.7);
    const zone = a.me ? 'pond' : pick(['hill', 'houses', 'stage', 'pond'].filter((z) => z !== a.zone));
    const at = spot(boxOf(zone));
    if (a.me) at.y = 72; // in front of everyone
    Object.assign(a, at, { zone, fade: -1 });
    flurry(a);
    tell(a, 'snowflakes', 6, true);
    yield wait(0.7);
    yield does(a, 'celebrate');
    Object.assign(a, { fade: 0, task: '', rest: V.t + between(14, 26) });
  }

  const SCENES = { sled: ride, balloon: fly, snowflakes: vanish };
  /** The scene this thing makes: { stage: true }, { scene } or null when it makes none. */
  function sceneOf(id) {
    if (Object.hasOwn(SCENES, id)) return { scene: SCENES[id] };
    if (wardrobe.item(id)?.source === 'supporter') return { scene: parade };
    return P.actOf(id) && (id === HOST || S.crowd.isPaid(id)) ? { stage: true } : null;
  }
  const rested = (a) => free(a) && !a.me && a.rest < V.t;

  S.solo = Object.freeze({ perform, ride, bow, sceneOf, rested });
})();
