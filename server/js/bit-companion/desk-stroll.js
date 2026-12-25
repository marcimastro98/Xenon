'use strict';
// Bit on the desktop, its strolls: every few minutes a short way along the bar and back, on foot, or
// with roam 'mix' every other one by teleport, the person's way (prefs.warp), with a sit at the far
// end; none with roam 'stay'. desk.js says when one may start and draws it (the loop 'walk' or 'sit',
// the walk in its message, `home` moved while it is away); the shell walks the window and says when
// it arrived. Loaded with desk.js, only where the shell draws the desktop Bit (companion.js loadDesk).
(() => {
  const EVERY_MS = [120000, 300000];
  const PAUSE_MS = [5000, 14000]; // it sits this long at the far end
  const REACH = [0.04, 0.12]; // how far it walks, in lengths of the bar
  const JUMP = [0.15, 0.35]; // and how far a teleport takes it
  const WALK_GUARD_MS = 90000; // no word from the shell by then: it counts as arrived

  const between = ([lo, hi]) => lo + Math.random() * (hi - lo);
  const clamp01 = (n) => Math.min(1, Math.max(0, n));

  /**
   * The strolls of the desktop Bit. desk.js hands it: free() (may one start now), roam(), from() (its
   * place along the bar), bounds() (how far along it a stroll may go, [lo, hi]), wings() (only its two ends can be stood
   * on: a Mac's notch), canJump(), seq() (the next number for a walk), changed() (draw it again) and
   * teleport(moved) (it goes the person's way, moved() puts it somewhere else or returns false to stay
   * gone no longer, then it comes back together).
   */
  function create(desk) {
    let walk = null; // { seq, to, out }
    let sitting = false;
    let away = null; // along the bar, where a teleport left it for a while (null: its own place)
    let count = 0;
    let trip = 0; // settle() ends a teleport on its way
    let timer = 0;
    let guard = 0;

    function arm() {
      clearTimeout(timer);
      timer = setTimeout(stroll, between(EVERY_MS));
    }

    function setWalk(to, out) {
      walk = { seq: desk.seq(), to: clamp01(to), out };
      clearTimeout(guard);
      guard = setTimeout(arrived, WALK_GUARD_MS);
      desk.changed();
    }

    function stroll() {
      const roam = desk.roam() || 'mix';
      if (walk || sitting || roam === 'stay' || !desk.free()) return arm();
      const jumps = roam === 'mix' && ++count % 2 === 0 && desk.canJump();
      const from = desk.from();
      // In a notch the shell takes any place behind the camera back to the nearer wing (island.rs seen()),
      // so a short way would end where it began: it goes to the other wing.
      if (desk.wings?.()) { const other = from > 0.5 ? 0 : 1; return jumps ? jump(other) : setWalk(other, true); }
      const [lo, hi] = desk.bounds?.() || [0, 1]; // the empty part of the bar, never over its icons
      const d = between(jumps ? JUMP : REACH) * (hi - lo);
      const to = Math.min(hi, Math.max(lo, from + d <= hi && (from - d < lo || Math.random() < 0.5) ? from + d : from - d));
      if (jumps) jump(clamp01(to)); else setWalk(to, true);
    }

    // There by teleport, a sit, then back to its place the same way.
    function jump(to) {
      const mine = ++trip;
      const land = (at, then) => desk.teleport(() => {
        if (mine !== trip) return false; // dropped or gone off on the way
        away = at;
        then();
        return true;
      });
      land(to, () => {
        sitting = true; // it goes standing, and comes together sitting
        timer = setTimeout(() => land(null, () => { sitting = false; arm(); }), between(PAUSE_MS));
      });
    }

    /** The shell's word: the walk reached its end. Out there it sits a while, then walks back. */
    function arrived() {
      clearTimeout(guard);
      if (!walk) return;
      const wasOut = walk.out;
      walk = null;
      if (wasOut) {
        sitting = true;
        timer = setTimeout(() => { sitting = false; setWalk(desk.from(), false); }, between(PAUSE_MS));
      } else {
        arm();
      }
      desk.changed();
    }

    /** No walk, sit or teleport under way, and no stroll coming: Bit at its own place. arm() starts them again. */
    function settle() {
      clearTimeout(guard);
      clearTimeout(timer);
      walk = null;
      sitting = false;
      away = null;
      trip += 1;
    }

    return Object.freeze({
      arm, arrived, settle,
      walk: () => walk,
      sitting: () => sitting,
      away: () => away,
      busy: () => !!walk || sitting,
    });
  }

  window.BitDeskStroll = Object.freeze({ create });
})();
