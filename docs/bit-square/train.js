// docs/bit-square/train.js: the little train of the last Bits shown on the site. It goes round the whole
// landscape behind everything, disappears into the hill and stops at the station: who is aboard gets
// off, others who came lately get on. So wherever one looks, who arrived last comes by.
// Needs crowd.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const { W, GY, STATION } = L;
  const { R, mix, disc, piece } = S.pixels;
  const { between, pick, play, run, go, wait, does, near, spot, boxOf, drop, burst, tell, turns, hop, zoneAt, ROW } = V;

  const CARS = 4;
  const LOCO = 46;
  const CAR = 36;
  const LONG = LOCO + CARS * CAR;
  const HIGH = 40;
  const SPEED = 52;
  const BRAKE = 80;
  const REST = 9; // seconds at the station
  const STOP = STATION.to + 20; // where the front of the engine stops
  const CALLS = 1300; // how far the train still is when the next ones go to the platform
  const PAINT = ['#d9484f', '#f2b53a', '#4f9fd8', '#8a63c9'];
  const RIDING = ['wave', 'cheer', 'lookAround', 'idle'];
  const train = { x: 1800, v: SPEED, rest: 0, aboard: [], next: [], puffs: [], puff: 0, called: false };
  const seat = (i) => train.x - LOCO - CAR * i - CAR / 2;
  const mod = (v) => ((v % W) + W) % W;

  const picture = () =>
    piece({
      x: 0,
      y: 0,
      w: LONG,
      h: HIGH,
      draw(g) {
        const e = LONG;
        const wheel = (x) => {
          disc(g, x, 35, 4, '#2a1430');
          disc(g, x, 35, 2, '#98a5bb');
        };
        for (let i = 0; i < CARS; i++) {
          const x = e - LOCO - (i + 1) * CAR;
          const c = PAINT[i];
          R(g, x + 33, 29, 5, 2, '#3b2230');
          R(g, x + 2, 18, 32, 13, c);
          R(g, x + 1, 17, 34, 2, '#ffffff');
          R(g, x + 2, 28, 32, 3, mix(c, '#2a1430', 0.35));
          for (let k = 9; k < 34; k += 8) R(g, x + k, 19, 1, 9, mix(c, '#2a1430', 0.25));
          R(g, x + 13, 21, 10, 5, '#fff3e2');
          R(g, x + 15, 23, 6, 1, c);
          wheel(x + 9);
          wheel(x + 27);
        }
        R(g, e - 46, 9, 17, 22, '#b5304b');
        R(g, e - 48, 6, 21, 3, '#7a1b37');
        R(g, e - 47, 4, 19, 2, '#ffffff');
        R(g, e - 43, 12, 10, 9, '#fff3e2');
        R(g, e - 42, 13, 8, 7, '#8fc3da');
        R(g, e - 29, 16, 24, 15, '#2f8f66');
        R(g, e - 29, 16, 24, 2, '#62bd92');
        R(g, e - 29, 27, 24, 4, '#237552');
        R(g, e - 22, 16, 2, 15, '#ffd75e');
        R(g, e - 11, 16, 2, 15, '#ffd75e');
        R(g, e - 5, 18, 2, 11, '#1d5c42');
        R(g, e - 4, 19, 3, 4, '#ffe99a');
        R(g, e - 27, 12, 6, 4, '#ffd75e');
        R(g, e - 16, 7, 6, 9, '#3b2230');
        R(g, e - 18, 4, 10, 4, '#544a6b');
        R(g, e - 46, 31, 43, 2, '#3b2230');
        R(g, e - 4, 31, 4, 5, '#b5304b');
        wheel(e - 38);
        wheel(e - 24);
        wheel(e - 12);
      },
      lights(g) {
        R(g, LONG - 42, 13, 8, 7, '#ffcf70');
        R(g, LONG - 4, 19, 3, 4, '#fffbe8');
      },
    });

  // ── who gets on and off ──
  function sit(a, i) {
    Object.assign(a, { aboard: i + 1, task: 'train', legs: [], dir: 1 });
    train.aboard[i] = a;
    play(a, pick(RIDING), between(2000, 4000));
  }
  function* leave(a, here) {
    a.aboard = 0;
    a.task = 'arrive';
    play(a, 'cheer', 1e9);
    yield go(a, { x: a.x + between(-6, 6), y: 12, alt: 0, air: true, speed: 34 });
    burst(a, '#ffffff', 8);
    tell(a, 'arrived', 9, true);
    for (const b of near(a.x, 70).slice(0, 3)) play(b, pick(['hello', 'wave', 'cheer']));
    yield does(a, pick(['hello', 'celebrate', 'wave']));
    yield does(a, 'lookAround');
    if (here) a.zone = zoneAt(a.x);
    else {
      // Each one goes where there are fewest of the new ones.
      const many = (zone) => V.crowd.filter((b) => b.bit.fresh && b.zone === zone).length;
      a.zone = [...ROW].sort((p, q) => many(p) - many(q))[0];
    }
    a.task = '';
  }
  /** Off at once, wherever it is: a jump down, or out of the snow when the train is inside the hill. */
  function off(a) {
    const inside = L.hill(a.x) > 6;
    drop(a);
    if (!inside) {
      run(a, leave(a, true));
      return;
    }
    hop(a, { y: 50 });
    a.zone = zoneAt(a.x);
  }
  function* board(a, i) {
    a.task = 'platform';
    yield go(a, { x: STOP - LOCO - CAR * i - CAR / 2 + between(-5, 5), y: between(8, 16), run: true });
    a.dir = -1;
    yield () => {
      if (a.ct > a.hold) play(a, pick(['lookAround', 'idle', 'wave', 'hop']));
      return train.rest > 0 && train.rest < REST - 1.6 - i * 0.4;
    };
    yield go(a, { x: seat(i), y: 1, speed: 30 });
    sit(a, i);
  }
  function call() {
    train.next = V.crowd
      .filter((a) => a.bit.fresh && !a.me && !a.task && !(a.stay > V.t))
      .sort((p, q) => (p.rode || 0) - (q.rode || 0))
      .slice(0, CARS);
    train.next.forEach((a, i) => {
      drop(a);
      a.rode = V.t;
      run(a, board(a, i));
    });
  }

  // ── the ride ──
  function atStation(dt) {
    train.rest = Math.max(0, train.rest - dt);
    if (train.rest) return;
    train.x = STOP + 1;
    for (const a of train.next) if (a.task === 'platform') drop(a); // too late: it stays
    train.called = false;
  }
  function onTheWay(dt) {
    const left = mod(STOP - train.x);
    if (!train.called && left < CALLS) {
      train.called = true;
      call();
    }
    train.v = left < BRAKE ? Math.max(5, SPEED * Math.sqrt(left / BRAKE)) : Math.min(SPEED, train.v + 16 * dt);
    if (left > train.v * dt) {
      train.x = mod(train.x + train.v * dt);
      return;
    }
    Object.assign(train, { x: STOP, v: 0, rest: REST });
    const riders = train.aboard;
    train.aboard = [];
    for (const a of riders) if (a?.aboard) run(a, leave(a));
  }
  function step(dt) {
    if (train.rest) atStation(dt);
    else onTheWay(dt);
    train.aboard.forEach((a, i) => {
      if (a?.aboard !== i + 1) return;
      a.x = mod(seat(i));
      a.y = 0;
      a.alt = V.ground(a) - (GY - 8);
      if (a.ct > a.hold) play(a, pick(RIDING), between(1800, 4000));
    });
    train.puff -= dt * (train.v ? 1 : 0.25);
    if (train.puff < 0) {
      train.puff = 0.3;
      train.puffs.push({ x: train.x - 13, y: GY - 34, life: 0 });
    }
    for (const p of train.puffs) {
      p.life += dt;
      p.y -= dt * 11;
      p.x += dt * 5;
    }
    if (train.puffs[0]?.life > 2.2) train.puffs.shift();
  }

  /** At the opening some are already aboard. */
  function start() {
    V.crowd
      .filter((a) => a.bit.fresh)
      .slice(0, CARS)
      .forEach((a, i) => {
        drop(a);
        a.rode = 1;
        sit(a, i);
      });
  }
  let art = null;
  /** The train, its smoke and who is aboard (figure draws a Bit, both a picture by day and by night). */
  function paint(g, { both, figure, night }) {
    art ||= picture();
    for (const p of train.puffs) {
      g.globalAlpha = 0.75 * (1 - p.life / 2.2);
      disc(g, Math.round(p.x), Math.round(p.y), 2 + Math.round(p.life * 3), night > 0.5 ? '#8fa0c8' : '#ffffff');
    }
    g.globalAlpha = 1;
    const front = Math.round(train.x);
    const shake = train.v && Math.floor(V.t * 7) % 4 === 0 ? 1 : 0;
    train.aboard.forEach((a, i) => {
      if (a?.aboard) figure(a, front - LOCO - CAR * i - CAR / 2, GY - 8 - shake);
    });
    both(art.day, art.night, (img) => g.drawImage(img, front - LONG, GY + 2 - HIGH - shake));
  }
  turns.push(step);
  S.train = Object.assign(train, { start, paint, off });
})();
