// docs/bit-square/life.js: the life of the Bits on the square. Each one wanders, rests and plays by
// itself; what several do together, or with a thing of theirs, is a scene: a generator that yields what
// it waits for (solo.js, together.js, train.js). Who is out is crowd.js; the pictures are view.js.
// Needs sprites.js and places.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const P = S.sprites;
  const wardrobe = globalThis.Xenon.bitWardrobe;

  // Pixels a second.
  const WALK = 18;
  const RUN = 46;
  const GLIDE = 26;
  const TOLD_FOR = 5; // seconds a finished thing stays among what is happening
  // How the crowd shares the places, where one stands in each (x from, to, depth from, to), what it does there.
  const ZONES = {
    hill: {
      share: 0.12,
      boxes: [
        [8, 122, 14, 66],
        [424, 470, 14, 70],
      ],
      clips: ['lookAround', 'wave', 'stretch', 'idle', 'whistle', 'hop'],
    },
    houses: { share: 0.2, boxes: [[450, 802, 14, 73]], clips: ['idle', 'coffee', 'reading', 'lookAround', 'wave', 'snowman', 'yawn', 'sit'] },
    stage: { share: 0.2, boxes: [[846, 1076, 30, 74]], clips: ['idle', 'sway', 'lookAround', 'juggle', 'wave', 'giggle', 'sit'] },
    pond: {
      share: 0.12,
      boxes: [
        [1138, 1226, 20, 73],
        [1500, 1560, 20, 72],
      ],
      clips: ['coffee', 'idle', 'lookAround', 'sneeze', 'sip', 'wave'],
    },
    ice: { share: 0.1, boxes: [], clips: ['spin', 'twirl', 'hop', 'wobble'] },
    station: { share: 0.13, boxes: [[1590, 1880, 18, 73]], clips: ['idle', 'lookAround', 'wave', 'reading', 'coffee', 'hop'] },
    fire: {
      share: 0.13,
      boxes: [
        [1926, 1976, 22, 72],
        [2046, 2170, 16, 72],
      ],
      clips: ['sit', 'sway', 'coffee', 'sip', 'giggle', 'idle', 'reading'],
    },
    slope: { share: 0.08, boxes: [[2190, 2350, 16, 64]], clips: ['lookAround', 'hop', 'wave', 'snowman', 'stretch', 'whistle'] },
  };
  const ROW = ['hill', 'houses', 'stage', 'pond', 'station', 'fire', 'slope']; // from left to right; the ice is inside the pond
  const ENDS = [440, 830, 1110, 1575, 1900, 2180, Infinity];
  const zoneAt = (x) => ROW[ENDS.findIndex((end) => x < end)];
  // The little things worth telling when one does them (words.js, now_*); what it does with a thing of its own is in act-words.js.
  const TOLD = new Set(['snowman', 'juggle', 'coffee', 'reading']);
  const TOLD_SHARE = 0.35;

  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const between = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // eye: what the person is looking at, { x, half }. A turn is something that goes on at every step.
  const world = { t: 0, night: 0, crowd: [], sparks: [], events: [], onStage: null, playing: null, cave: null, eye: null, turns: [] };
  const { crowd, sparks, turns } = world;

  // ── one Bit ──
  function put(bit, x, y, zone) {
    const a = {
      bit,
      worn: bit.worn,
      x,
      y,
      alt: 0,
      dir: 1,
      clip: 'idle',
      ct: between(0, 2000),
      hold: between(200, 2500),
      legs: [],
      zone,
      task: '',
      aboard: 0,
      seen: CALM ? 1 : 0,
      bowed: -99,
      rest: 0,
      kept: bit.fresh || bit.house,
      turn: between(0, 6.28),
      way: Math.random() < 0.5 ? 1 : -1,
    };
    // Who has a scene of its own stays near the place where it is done.
    a.base = bit.star ? (bit.worn.includes('sled') ? 'hill' : 'stage') : '';
    a.look = P.dress(bit, a.worn);
    bit.been = true;
    crowd.push(a);
    return a;
  }
  /** Dressed again, without what it has in one place of the body. */
  const wear = (a, less) => {
    a.look = P.dress(
      a.bit,
      a.worn.filter((id) => wardrobe.item(id)?.slot !== less),
    );
  };
  const owns = (a, id) => a.worn.includes(id);
  const free = (a) => !a.task && !a.legs.length && !a.held;
  function play(a, clip, ms) {
    a.clip = clip;
    a.ct = 0;
    a.hold = ms || Math.max(P.timing(clip).total, 900);
  }
  function boxOf(zone) {
    const { boxes } = ZONES[zone];
    const size = boxes.map((b) => b[1] - b[0]);
    let r = Math.random() * size.reduce((s, v) => s + v, 0);
    return boxes.find((b, i) => (r -= size[i]) <= 0) || boxes[0];
  }
  /** Of a few places picked at random, the one with most room around it. */
  function spot(box) {
    let best = null;
    let room = -1;
    for (let i = 0; i < 9; i++) {
      const x = between(box[0], box[1]);
      const y = between(box[2], box[3]);
      let near = Math.abs(x - L.FIRE.x) < 24 && Math.abs(y - L.FIRE.y) < 12 ? 0 : 1e4;
      for (const b of crowd) {
        const end = b.legs.at(-1) || b;
        near = Math.min(near, Math.abs(end.x - x) + Math.abs(end.y - y) * 1.6);
      }
      if (near > room) {
        room = near;
        best = { x, y };
      }
    }
    return best;
  }
  const onIce = (turn, r = 0.78) => ({ x: L.POND.x + Math.cos(turn) * L.POND.rx * r, y: L.POND.y + 2 + Math.sin(turn) * L.POND.ry * r });

  // The next place is one beside this; who has a scene of its own goes back to where it is done.
  function nextZone(a) {
    const at = ROW.indexOf(a.zone);
    const home = ROW.indexOf(a.base);
    if (home >= 0 && home !== at && Math.random() < 0.75) return ROW[at + Math.sign(home - at)];
    if (a.zone === 'pond' && Math.random() < 0.6) return 'ice';
    return pick([ROW[at - 1], ROW[at + 1]].filter(Boolean));
  }
  function skate(a, clips) {
    const roll = Math.random();
    if (roll < 0.02) {
      a.zone = 'pond';
      a.legs = [spot(boxOf('pond'))];
    } else if (roll < 0.32) play(a, pick(clips));
    else {
      a.turn += a.way * between(0.5, 1.1);
      a.legs = [{ ...onIce(a.turn, between(0.6, 0.86)), glide: true }];
    }
  }
  /** A thing of its own to play with here: its house stays home, one fishes only at the pond, a paid thing has its scene. */
  function toy(a) {
    if (a.bit.star) return '';
    return pick(a.worn.filter((id) => P.actOf(id) && id !== 'hut' && (id !== 'bucketHat' || a.zone === 'pond'))) || '';
  }
  function wander(a) {
    const { clips } = ZONES[a.zone];
    const roll = Math.random();
    const own = roll < 0.36 && a.zone !== 'ice' ? toy(a) : '';
    if (a.zone === 'ice') skate(a, clips);
    else if (world.night > 0.6 && a.zone === 'houses' && roll < 0.5) play(a, 'sleep', between(9000, 16000));
    else if (own) {
      play(a, P.actOf(own));
      if (Math.random() < TOLD_SHARE) tell(a, `act:${own}`, a.hold / 1000);
    } else if (roll < 0.62) a.legs = [spot(boxOf(a.zone))];
    else if (roll < 0.7) {
      a.zone = nextZone(a);
      a.legs = [a.zone === 'ice' ? onIce(a.turn) : spot(boxOf(a.zone))];
    } else {
      const clip = pick(clips);
      play(a, clip);
      if (TOLD.has(clip) && Math.random() < TOLD_SHARE) tell(a, clip, a.hold / 1000);
    }
  }

  // ── what is happening, to be told beside the square; a grand thing is worth going to see ──
  /** say: which sentence tells it (now_* of words.js, or act:<thing>); other: who else is in it. */
  function begin(a, say, { grand = true, other = null } = {}) {
    const e = { a, say, other, grand, from: world.t, end: Infinity };
    world.events.push(e);
    return e;
  }
  const finish = (e) => {
    e.end = world.t;
  };
  function tell(a, say, seconds, grand = false) {
    begin(a, say, { grand }).end = world.t + seconds;
  }

  // ── what scenes are made of ──
  const scripts = [];
  const run = (a, scene) => scripts.push({ a, gen: scene, ready: null });
  const wait = (seconds) => {
    const end = world.t + seconds;
    return () => world.t >= end;
  };
  const go = (a, ...legs) => {
    a.legs = legs.map((l) => ({ ...l }));
    return () => !a.legs.length;
  };
  const does = (a, clip, ms) => {
    play(a, clip, ms);
    return () => a.ct >= a.hold;
  };
  const near = (x, reach) =>
    crowd.filter((a) => free(a) && a.zone !== 'ice' && Math.abs(a.x - x) < reach).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  function release(guest) {
    if (guest.task === 'guest') Object.assign(guest, { task: '', zone: 'stage', moves: null });
  }
  /** Whatever it was doing stops here, and whoever was with it is free again. */
  function drop(a) {
    const at = scripts.findIndex((s) => s.a === a);
    if (at >= 0) scripts.splice(at, 1);
    world.events = world.events.filter((e) => e.a !== a);
    if (world.onStage === a) {
      world.onStage = world.playing = null;
      crowd.forEach(release);
    }
    for (const b of crowd) if (b.leader === a && b !== a) Object.assign(b, { leader: null, task: '', legs: [] });
    Object.assign(a, { task: '', leader: null, aboard: 0, legs: [], moves: null, slide: null, box: false, fade: 0, held: 0 });
  }
  /** Gone from here in a flurry, and there at once. */
  function hop(a, at) {
    flurry(a);
    Object.assign(a, at, { alt: 0, seen: CALM ? 1 : 0, fade: -1 });
    flurry(a);
  }

  // ── moving ──
  function walk(a, dt) {
    const leg = a.legs[0];
    const alt = leg.alt ?? 0;
    const dx = leg.x - a.x;
    const dy = leg.y - a.y;
    const dz = alt - a.alt;
    const dist = Math.hypot(dx, dy, leg.air ? dz : 0);
    const run = a.me ? RUN * 1.6 : RUN;
    const v = (leg.speed || (leg.glide ? GLIDE : leg.run ? run : WALK)) * dt;
    if (Math.abs(dx) > 1) a.dir = Math.sign(dx);
    if (dist <= v) {
      Object.assign(a, { x: leg.x, y: leg.y, alt });
      a.legs.shift();
      if (!a.legs.length && !leg.air) play(a, 'idle', between(100, 800));
      return;
    }
    const k = v / dist;
    a.x += dx * k;
    a.y += dy * k;
    a.alt += dz * k;
    const clip = leg.air ? a.clip : leg.glide ? 'idle' : leg.run ? 'run' : 'walk';
    if (a.clip !== clip) play(a, clip, 1e9);
    if (leg.glide && Math.random() < dt * 5) scratch(a);
  }
  /** The line under its feet. */
  const ground = (a) => L.GY - L.hill(a.x) + a.y;
  const scratch = (a) =>
    sparks.push({ x: a.x - a.dir * 5, y: L.GY + a.y, vx: 0, vy: 0, g: 0, w: 6, s: 1, life: 0, max: 2.4, c: '#f2fcff', flat: true });
  function burst(a, c, n) {
    for (let i = 0; i < n; i++) {
      const s = Math.random() < 0.3 ? 2 : 1;
      sparks.push({
        x: a.x + between(-8, 8),
        y: ground(a),
        vx: between(-26, 26),
        vy: between(-30, -8),
        g: 70,
        s,
        life: 0,
        max: between(0.3, 0.8),
        c,
      });
    }
  }
  function flurry(a) {
    for (let i = 0; i < 26; i++) {
      const c = pick(['#ffffff', '#ffffff', '#5fd6e0']);
      const y = ground(a) - a.alt - between(0, 30);
      sparks.push({
        x: a.x + between(-13, 13),
        y,
        vx: between(-12, 12),
        vy: between(-14, 6),
        g: 0,
        s: 1,
        flake: true,
        life: 0,
        max: between(0.6, 1.4),
        c,
      });
    }
  }

  // ── time ──
  function stepScripts() {
    for (const s of [...scripts]) {
      while (!s.ready || s.ready()) {
        const next = s.gen.next();
        if (next.done) {
          scripts.splice(scripts.indexOf(s), 1);
          break;
        }
        s.ready = next.value;
      }
    }
  }
  function stepOne(a, dt) {
    a.ct += dt * 1000;
    a.seen = a.fade ? Math.min(1, Math.max(0, a.seen - a.fade * dt * 1.8)) : Math.min(1, a.seen + dt * 2);
    if (a.fade === -1 && a.seen === 1 && a.task !== 'vanish') a.fade = 0;
    if (a.slide) a.slide.step(dt);
    else if (a.held) {
      if (world.t > a.held) a.held = 0;
    } else if (a.legs.length) walk(a, dt);
    else if (a.task === 'home') {
      a.fade = 1;
      if (!a.seen) crowd.splice(crowd.indexOf(a), 1);
    } else if (a.moves) {
      if (a.ct > a.hold) play(a, pick(a.moves));
    } else if (!a.task && a.ct > a.hold) {
      if (a.me) play(a, pick(['idle', 'wave', 'lookAround', 'idle', 'giggle']), 2600);
      else wander(a);
    }
  }
  function stepSparks(dt) {
    for (const p of [...sparks]) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.g * dt;
      if (p.life <= p.max) continue;
      sparks.splice(sparks.indexOf(p), 1);
      p.hit?.();
    }
  }
  function step(dt) {
    world.t += dt;
    for (const turn of turns) turn(dt);
    stepScripts();
    for (const a of [...crowd]) stepOne(a, dt);
    stepSparks(dt);
    world.events = world.events.filter((e) => world.t - e.end < TOLD_FOR);
  }
  /** What that Bit is in the middle of, or null. */
  const doing = (a) => world.events.find((e) => e.a === a && e.end > world.t) || null;

  // prettier-ignore
  S.life = Object.assign(world, {
    CALM, WALK, ZONES, ROW, zoneAt, between, pick, put, wear, owns, free, play, boxOf, spot, onIce, begin, finish, tell,
    run, wait, go, does, near, release, drop, hop, scratch, burst, flurry, ground, step, doing,
  });
})();
