// docs/bit-square/director.js: who is next on the square: when each scene with a paid thing starts, when
// Bits take turns, and what happens when somebody tries a thing on or wakes the Bit in the cave.
// Needs solo.js, together.js and train.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const { perform, ride, bow, sceneOf, rested } = S.solo;
  const { crowd, between, pick, put, wear, owns, free, play, spot, run, go, does, drop, hop, burst, ground } = V;
  const wardrobe = globalThis.Xenon.bitWardrobe;

  // When each kind of scene can start again, in seconds from the last (from, to), and up to where along the
  // square it can start: from further on it would take too long to get there.
  const PACE = {
    sled: { first: 1, from: 6, to: 10, reach: 1300 },
    parade: { first: 4, from: 16, to: 28, reach: 1300 },
    balloon: { first: 6, from: 16, to: 26, reach: 2050 },
    snowflakes: { first: 9, from: 14, to: 24, reach: L.W },
    box: { first: 3, from: 7, to: 13 },
    swap: { first: 8, from: 4, to: 7 },
    show: { first: 0, from: 5, to: 8 },
  };
  const NEAR_STAGE = 560;
  const later = Object.fromEntries(Object.entries(PACE).map(([id, p]) => [id, p.first]));
  const rest = (what) => {
    later[what] = V.t + between(PACE[what].from, PACE[what].to);
  };
  const due = (what) => V.t >= later[what];

  /** The last thing it wears that makes a scene of this kind. */
  const forStage = (a) => a.worn.findLast((id) => sceneOf(id)?.stage);
  const forParade = (a) => a.worn.findLast((id) => !(id in PACE) && sceneOf(id)?.scene);

  function nextShow() {
    if (V.onStage || !due('show')) return;
    rest('show');
    const able = crowd.filter((a) => rested(a) && Math.abs(a.x - L.STAGE.x) < NEAR_STAGE && forStage(a));
    const a = pick(able.flatMap((b) => (b.bit.star ? Array(S.crowd.STAR_WEIGHT).fill(b) : [b])));
    if (a) perform(a, forStage(a));
  }
  function nextScenes() {
    for (const what of ['sled', 'parade', 'balloon', 'snowflakes']) {
      if (!due(what) || (what === 'parade' && crowd.some((b) => b.task === 'parade'))) continue;
      const id = what === 'parade' ? forParade : (a) => owns(a, what) && what;
      const a = pick(crowd.filter((b) => rested(b) && b.x < PACE[what].reach && id(b)));
      if (!a) continue;
      rest(what);
      run(a, sceneOf(id(a)).scene(a));
    }
    if (!due('box')) return;
    rest('box');
    const a = pick(crowd.filter((b) => free(b) && !b.me && !b.bit.star && b.zone === 'hill'));
    if (a) run(a, ride(a));
  }
  V.turns.push(() => {
    nextShow();
    nextScenes();
    if (due('swap')) {
      rest('swap');
      S.crowd.swap();
    }
    S.together.entertain();
    bow();
  });

  // ── what the page asks ──
  /** Everyone in place, and the square already in full swing, with music on the stage. */
  function start() {
    const skip = (steps) => {
      for (let i = 0; i < steps; i++) V.step(0.05);
    };
    S.crowd.fill();
    const band = crowd.find((a) => owns(a, 'guitar'));
    later.show = Infinity;
    S.train.start();
    skip(500);
    later.show = V.t;
    if (band && !band.task) {
      Object.assign(band, { x: L.STAGE.stairs - 10, y: 16, legs: [] });
      perform(band, 'guitar');
    }
    skip(170);
    if (V.CALM) return; // nothing moves by itself: they are there
    for (const a of crowd) a.seen = 0; // they come up gently, the page is already open
  }

  const FROM = { sled: { x: 100, y: 64 }, parade: { x: 690, y: 52 } };
  /** Whoever is on the stage comes down, for the person's own Bit. */
  function clearStage() {
    const other = V.onStage;
    if (!other) return;
    const { x, half } = L.STAGE;
    drop(other);
    hop(other, spot([x - half, x + half, 34, 74]));
    Object.assign(other, { zone: 'stage', rest: V.t + 25 });
  }
  /** Its owner tries a thing on it: whatever was going on stops, and its scene starts at once.
   *  worn: all it goes out with, when it was dressed in the shop. */
  function tryOn(a, id, worn = null) {
    const { slot } = wardrobe.item(id);
    const away = a.alt || a.aboard;
    drop(a);
    a.worn = worn || [...a.bit.worn.filter((w) => wardrobe.item(w)?.slot !== slot), id];
    wear(a);
    const act = sceneOf(id);
    if (act?.stage) {
      clearStage();
      hop(a, { x: L.STAGE.stairs - 4, y: 15 });
      perform(a, id);
      return;
    }
    if (away) hop(a, { y: 60 });
    const from = FROM[id] || (act && !(id in PACE) && FROM.parade);
    if (from) hop(a, from);
    if (act) run(a, act.scene(a));
    else play(a, S.sprites.actOf(id) || 'pose');
  }
  // Out of the cave, a yawn, and up the wall in one jump.
  function* wake(a) {
    a.task = 'cave';
    yield does(a, 'yawn');
    play(a, 'cheer', 1e9);
    yield go(a, { x: 134, y: 66, alt: 0, air: true, speed: 62 });
    burst(a, '#ffffff', 10);
    a.task = '';
    play(a, 'hello');
  }
  /** The Bit asleep in the cave under the hill comes out; null when nobody is there. */
  function openCave() {
    const bit = V.cave;
    if (!bit) return null;
    V.cave = null;
    const a = put(bit, L.CAVE.x, L.DEPTH, 'hill');
    Object.assign(a, { since: V.t, fade: -1, alt: ground(a) - (L.FACE - 2) }); // at the mouth, under the hill
    run(a, wake(a));
    return a;
  }

  S.director = Object.freeze({ start, tryOn, openCave });
})();
