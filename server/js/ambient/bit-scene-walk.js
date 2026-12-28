'use strict';
// The walks of the Bit in its Ambient scene (bit-scene.js): every minute or two it gets off its stand, goes
// to its shelves, takes one of its things, does with it what that thing is for (its act) and walks back
// wearing it; the next time it puts it back and picks another. Only here: what the person dressed it in
// stays as they chose. A room too narrow to walk in, a slower pace or reduced motion: it stays on its stand.
// window.BitSceneWalk.
(() => {
  const FIRST_MS = [20000, 35000];
  const EVERY_MS = [60000, 120000];
  const CELLS_A_SECOND = 11; // of the stage: at this pace its feet follow the floor
  const STEP_DOWN = 9; // cells from the top of the stand to the floor
  const LEAST = 18; // a shorter way is not a walk
  const between = ([lo, hi]) => lo + Math.random() * (hi - lo);

  /**
   * @param {{ host: HTMLElement, player: any, free: () => boolean, way: () => number, dress: () => string|null, rest: () => string }} room
   *   way: how far its shelves are, in cells of the stage (0: no way there); dress: puts on another of its
   *   things and gives the clip of its act; rest: what it does when it is back
   */
  function create(room) {
    let timer = 0;
    let stopped = false;
    const wait = (ms) => new Promise((resolve) => { timer = setTimeout(resolve, ms); });

    async function go(x, y, cells) {
      const ms = Math.round((cells / CELLS_A_SECOND) * 1000);
      room.host.style.setProperty('--walk-ms', `${ms}ms`);
      room.host.style.setProperty('--walk-x', String(x));
      room.host.style.setProperty('--walk-y', String(y));
      room.player.setMood('walk');
      await wait(ms);
    }

    async function trip(way) {
      await go(way, STEP_DOWN, way);
      if (stopped) return;
      room.player.setMood('idle');
      const act = room.dress();
      if (act) await room.player.play(act);
      if (stopped) return;
      await go(0, 0, way);
      if (stopped) return;
      room.player.setMood(room.rest());
      if (act) await room.player.play(act); // once more on its stand, where it is seen best
    }

    async function next(gap) {
      await wait(between(gap));
      if (stopped) return;
      const way = room.free() ? room.way() : 0;
      if (way >= LEAST) await trip(way);
      if (!stopped) next(EVERY_MS);
    }
    next(FIRST_MS);

    return { stop() { stopped = true; clearTimeout(timer); } };
  }

  window.BitSceneWalk = Object.freeze({ create });
})();
