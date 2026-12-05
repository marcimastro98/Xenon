'use strict';
// A radiator that breathes room air (options.roomAir: its own chamber, a front or side intake), never the case air
// the board reads. Kept on the case air, a radiator in its own chamber held its coolant at 39 in Middle with its fans
// still (a tester's AIR 5400, 4 Dec 2026); with only its comfort lowered, the model, fitted on the warmer air, saw 36
// out of reach under a game and stopped correcting, and the die ran 5 degrees over its target (simulator, 5 Dec
// 2026). So the CPU on it is modelled and planned on L.ROOM_AIR, or the case air when cooler (readings.airOf.cpu).
//
// A room warmer than ROOM_AIR: the air the liquid's comfort is reckoned from (readings.airOf.liquid) is lifted by
// ROOM_LIFT.up K/s while the CPU is out of reach and comes back by ROOM_LIFT.down, the lift never past the case air
// (so a long stretch out of reach leaves no hours of it to come back down). With the comfort on ROOM_AIR a 32 C room
// under a game read the slider's target as out of reach from the first second, the correction was held and the
// liquid ran up to 2.5 K warmer than with the case air. The model keeps its air: lifted with the comfort, it relearned
// mid-game and a 30 C room ran 2 K warmer than with the option off (verifier, simulator, 5 Dec 2026).
//
// Turned on while the brain runs, the CPU's air comes down from the case air by ROOM_EASE K/s (7 K in about 35
// minutes), the comfort's with it: taken at once, a model fitted on the case air read 7 K of headroom, halved the
// radiator in a hot room's game and the liquid ran 3.4 K over the switch left off for five minutes; at 1 K/min,
// 1.3 K. On from the brain's first tick, it is the room at once.
const L = require('./limits.js');

const ROOM_LIFT = Object.freeze({ up: 1 / 60, down: 2 / 3600 });
const ROOM_EASE = 1 / 300;

function createRoomAir() {
  /** @type {number|null|undefined} the CPU's air while on; undefined before the first tick, null while off */
  let at;
  let lift = 0;
  return {
    /**
     * The airs for this tick, or null when the option is off or there is no radiator.
     * @param {boolean} on @param {number} caseAir the case air, smoothed @param {number} dt ms
     * @returns {{ cpu: number, liquid: number } | null}
     */
    air(on, caseAir, dt) {
      const room = Math.min(caseAir, L.ROOM_AIR);
      at = !on ? null : at === undefined ? room : Math.max(room, Math.min(caseAir, (at ?? caseAir) - (ROOM_EASE * dt) / 1000));
      return at == null ? null : { cpu: at, liquid: Math.min(caseAir, at + lift) };
    },
    /**
     * The air the CPU's model observes, from the case air now: never under it while the room is cooler, where
     * `at` follows the smoothed case air (min(now, smoothed) read a jittery board low and ran a cold room's
     * liquid 1.5 K warmer than off, verifier, 5 Dec 2026). @param {number} caseNow @returns {number}
     */
    modelAir: (caseNow) => (at == null ? caseNow : Math.min(caseNow, Math.max(at, L.ROOM_AIR))),
    /** After the plan. @param {boolean} outOfReach the CPU @param {number} caseAir @param {number} dt ms */
    step(outOfReach, caseAir, dt) {
      if (at == null) return;
      lift = outOfReach ? Math.min(lift + (ROOM_LIFT.up * dt) / 1000, Math.max(0, caseAir - L.ROOM_AIR))
        : Math.max(0, lift - (ROOM_LIFT.down * dt) / 1000);
    },
  };
}

module.exports = { createRoomAir };
