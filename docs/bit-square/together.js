// docs/bit-square/together.js: what several Bits do together: a snowball fight, a ring dance (on the snow,
// round the fire, on the ice), a dancing line, two who make friends. Where the person is looking something
// is always going on: when it goes quiet there, the ones around begin (entertain). Needs life.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const { crowd, sparks, between, pick, play, begin, finish, run, wait, scratch, ground, zoneAt } = V;

  const TAU = Math.PI * 2;
  const PLAYFUL = ['idle', 'hop', 'giggle', 'lookAround', 'cheer'];
  const QUIET = 2; // seconds with nothing to see before something begins
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function gather(a, others) {
    const all = [a, ...others];
    for (const b of all) Object.assign(b, { task: 'group', leader: b === a ? null : a, legs: [], moves: PLAYFUL });
    return all;
  }
  /** Who is still in it: a touch, a search or a scene of its own can take one away. */
  const still = (all) => all.filter((b) => b.task === 'group');
  const inPlace = (all, seconds) => {
    const end = V.t + seconds;
    return () => V.t > end || still(all).every((b) => !b.legs.length);
  };
  function part(all, ice) {
    for (const b of still(all)) Object.assign(b, { task: '', leader: null, moves: null, zone: ice ? 'ice' : zoneAt(b.x) });
  }
  const mean = (all) => clamp(all.reduce((s, b) => s + b.x, 0) / all.length, 70, L.W - 70);
  const settle = (all, clip) => {
    for (const b of still(all)) {
      Object.assign(b, { moves: null, legs: [] });
      play(b, clip, 1e9);
    }
  };

  // ── snowballs ──
  function throwBall(from, to) {
    const x = from.x;
    const y = ground(from) - 18;
    const ty = ground(to) - 14;
    const time = clamp(Math.abs(to.x - x) / 130, 0.45, 0.9);
    const g = 190;
    const hit = () => {
      for (let i = 0; i < 9; i++) {
        const s = Math.random() < 0.4 ? 2 : 1;
        sparks.push({ x: to.x, y: ty, vx: between(-34, 34), vy: between(-40, 6), g: 120, s, life: 0, max: between(0.25, 0.6), c: '#ffffff' });
      }
      if (to.task === 'group') play(to, pick(['surprised', 'wobble', 'giggle']), 900);
    };
    sparks.push({ x, y, vx: (to.x - x) / time, vy: (ty - y) / time - (g * time) / 2, g, s: 3, ball: true, life: 0, max: time, c: '#ffffff', hit });
  }
  function* snowballs(a, others) {
    const event = begin(a, 'snowballs');
    const all = gather(a, others);
    const x = mean(all);
    const side = new Map();
    [...all]
      .sort((p, q) => p.x - q.x)
      .forEach((b, i) => {
        side.set(b, i < all.length / 2 ? -1 : 1);
        b.legs = [{ x: x + side.get(b) * between(34, 60), y: 22 + (i % 3) * 20 + between(-4, 4), run: true }];
      });
    yield inPlace(all, 6);
    const end = V.t + 15;
    while (V.t < end) {
      const from = pick(still(all));
      const foes = from && still(all).filter((b) => side.get(b) !== side.get(from));
      if (!foes?.length) break;
      play(from, 'wave', 600);
      throwBall(from, pick(foes));
      yield wait(between(0.18, 0.55));
    }
    for (const b of still(all)) play(b, pick(['giggle', 'cheer', 'celebrate']));
    yield wait(1.3);
    finish(event);
    part(all);
  }

  // ── hand in hand, round and round ──
  function circle(all, a, ice) {
    if (ice) return { say: 'ice', x: L.POND.x, y: L.POND.y + 2, rx: 82, ry: 16 };
    if (Math.abs(a.x - L.FIRE.x) < 150) return { say: 'fire', ...L.FIRE, rx: 46, ry: 19 };
    return { say: 'ring', x: mean(all), y: 47, rx: 26 + all.length * 2, ry: 16 };
  }
  function* ring(a, others, ice) {
    const all = gather(a, others);
    const c = circle(all, a, ice);
    const event = begin(a, c.say);
    const at = (i, turn) => {
      const v = turn + (i / all.length) * TAU;
      return { x: c.x + Math.cos(v) * c.rx, y: c.y + Math.sin(v) * c.ry };
    };
    const angle = (b) => Math.atan2(b.y - c.y, b.x - c.x);
    all.sort((p, q) => angle(p) - angle(q));
    all.forEach((b, i) => {
      b.legs = [{ ...at(i, -Math.PI), run: !ice, glide: ice }];
    });
    yield inPlace(all, 7);
    const from = V.t;
    settle(all, ice ? 'idle' : 'dance');
    yield () => {
      const gone = V.t - from;
      const turn = -Math.PI + (ice ? 0.62 : 0.95) * (gone - 1.2 * (1 - Math.exp(-gone / 1.2))); // it gathers speed
      all.forEach((b, i) => {
        if (b.task !== 'group') return;
        const p = at(i, turn);
        b.dir = Math.sign(p.x - b.x) || 1;
        Object.assign(b, p);
        if (ice && Math.random() < 0.08) scratch(b);
      });
      return gone > (ice ? 20 : 15);
    };
    for (const b of still(all)) play(b, pick(['cheer', 'giggle', 'celebrate', 'twirl']));
    yield wait(1.4);
    finish(event);
    part(all, ice);
  }

  // ── a dancing line ──
  const GAP = 18;
  const LINE = 230;
  function* line(a, others) {
    const all = gather(a, others);
    const awayFromEye = V.eye && a.x > V.eye.x && a.x - LINE > 440;
    const way = a.x + LINE > 1690 || awayFromEye ? -1 : 1;
    const x0 = a.x;
    const event = begin(a, 'line');
    all.forEach((b, i) => {
      b.legs = [{ x: x0 - way * GAP * i, y: 48, run: true }];
    });
    yield inPlace(all, 6);
    const from = V.t;
    settle(all, 'dance');
    for (const b of still(all)) b.dir = way;
    yield () => {
      const d = (V.t - from) * 21;
      all.forEach((b, i) => {
        if (b.task !== 'group') return;
        const own = d - i * GAP;
        b.x = x0 + way * own;
        b.y = 48 + 15 * Math.sin(Math.max(own, 0) / 30);
      });
      return d > LINE;
    };
    for (const b of still(all)) play(b, pick(['cheer', 'celebrate', 'giggle']));
    yield wait(1.4);
    finish(event);
    part(all);
  }

  // ── two who make friends ──
  function* meet(a, [b]) {
    const all = gather(a, [b]);
    const left = a.x < b.x ? a : b;
    const x = mean(all);
    const y = clamp((a.y + b.y) / 2, 26, 70);
    const event = begin(a, 'meet', { other: b });
    for (const c of all) c.legs = [{ x: x + (c === left ? -13 : 13), y, run: Math.abs(c.x - x) > 60 }];
    yield inPlace(all, 6);
    for (const c of still(all)) play(c, 'hello');
    yield wait(1.5);
    for (let i = 0; i < 5 && still(all).length === 2; i++) {
      const c = pick(['#ff5a7e', '#ff8fb0']);
      const from = L.GY - L.hill(x) + y - 30;
      sparks.push({ x: x + between(-9, 9), y: from, vx: between(-5, 5), vy: between(-17, -10), g: 0, s: 1, heart: true, life: 0, max: 1.7, c });
      if (i === 1) for (const one of all) play(one, pick(['cheer', 'giggle', 'twirl']));
      yield wait(0.35);
    }
    yield wait(1.6);
    finish(event);
    part(all);
  }

  // ── where the person is looking ──
  let busy = 0;
  let before = '';
  const half = L.W / 2;
  const apart = (a, x) => Math.abs(((((a.x - x + half) % L.W) + L.W) % L.W) - half);
  /** What can begin among the ones in view: [id, how it starts]. */
  function ideas(around) {
    const snow = around.filter((a) => a.zone !== 'ice' && a.x > 40);
    const skaters = around.filter((a) => a.zone === 'ice' && L.inside(L.POND, a.x, a.y) < 1);
    const bank = around.filter((a) => a.zone === 'pond');
    const a = pick(snow.filter((b) => b.bit.fresh)) || pick(snow);
    const others = a
      ? snow.filter((b) => b !== a && !b.bit.star && Math.abs(b.x - a.x) < 170).sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x))
      : [];
    const able = [];
    if (skaters.length && skaters.length + bank.length > 4)
      able.push(['ice', () => run(skaters[0], ring(skaters[0], [...skaters.slice(1), ...bank].slice(0, 7), true))]);
    if (others.length > 3) {
      able.push(['snowballs', () => run(a, snowballs(a, others.slice(0, 7)))]);
      able.push(['ring', () => run(a, ring(a, others.slice(0, 7), false))]);
      if (a.x > 460 && a.x < 1680) able.push(['line', () => run(a, line(a, others.slice(0, 6)))]);
    }
    if (others.length && (!able.length || Math.random() < 0.4)) able.push(['meet', () => run(a, meet(a, others.slice(0, 1)))]);
    return able;
  }
  function entertain() {
    const { eye } = V;
    if (!eye) return;
    const seen = (a) => apart(a, eye.x) < eye.half;
    if (V.events.some((e) => e.grand && e.end > V.t && seen(e.a))) {
      busy = V.t;
      return;
    }
    if (V.t - busy < QUIET) return;
    const able = ideas(crowd.filter((a) => !a.task && !a.held && !a.me && seen(a)));
    const next = pick(able.filter(([id]) => id !== before)) || able[0];
    if (!next) return;
    before = next[0];
    busy = V.t;
    next[1]();
  }

  S.together = Object.freeze({ entertain });
})();
