'use strict';
// Pointing one fan out ("Find this fan" on a fan's card in the Fans tab, Bit's identify_fan):
// the fan asked about runs at full speed for a moment, then goes back to what Airflow asks,
// so the person hears and sees which one it is and can say where it sits. One fan at a time.
// It is only a target put in the brain's plan before the safety layer judges it (loop.js),
// so too hot, a lost sensor, a stall and the clamp still decide. Only up, never down; only a
// fan Xenon drives right now; never a pump, whose speed belongs to the liquid.
// It lives tick by tick: a status published by anything but a tick that put it through (the
// fan check, Airflow switched off or stopping, the safety layer taking over) ends it, so
// there is no timer of its own to clear. The brain goes on reading that fan at the speed it
// asked of it, until it is back there: a spin it never asked for must not move what it learned,
// nor the trim that keeps the fans of one kind turning alike.
const { STALE_MS } = require('./limits.js');

const FULL = 100;
const SPIN_MS = 10000;
// A control whose fans ramp slowly (the iCUE LINK hub: about 45 rpm a second) says how long they
// take to settle: in ten seconds its fan would gain too little to tell. Half of that is enough.
const SLOW_SHARE = 0.5;
// The longest a spin lasts, whatever a driver says of its fans.
const SPIN_MAX_MS = 30000;
// Full speed only stands out on a fan with this share of its range still above it.
const ROOM = 0.25;
// The fan is back once it turns within this share of its top speed of what the brain asks, and
// is taken as back this long after the spin whatever it reads.
const BACK = 0.05;
const BACK_MS = 30000;
const WHYS = Object.freeze(['unknown-fan', 'pump', 'checking', 'not-driving', 'hot', 'not-driven', 'fast']);

const slowOf = (ch) => (Number.isFinite(ch?.settleMs) ? ch.settleMs : 0);

/** @param {{ clock?: () => number }} [opts] */
function createIdentify({ clock = Date.now } = {}) {
  // The fan at full now. `seen`: the last tick that put it in the plan; `applied`: that tick when it
  // did; `waited`: the one tick under way at the press was let pass.
  /** @type {{ id: string, since: number, until: number, seen: number, applied: number|null, waited: boolean }|null} */
  let spin = null;
  // The fans the brain does not read by their tachometer, pointed out now or on their way back:
  // `rpm` is the speed the brain asks of the fan, what it reads in its place.
  /** @type {Map<string, { rpm: number, top: number, band: number, backMs: number, until: number }>} */
  const masked = new Map();
  /** @type {Record<string, number>} the share of its top speed the brain last asked of each fan */
  let asked = {};
  /** @type {{ status: any, channels: any[] }|null} the last status published, with its channels */
  let last = null;

  function end(now) {
    if (!spin) return;
    const b = masked.get(spin.id);
    if (b) b.until = now + b.backMs;
    spin = null;
  }

  // An engine that stopped publishing (a tick that hangs or fails) holds no fan: its spin is over.
  function spinning(id) {
    if (spin && clock() - last.status.at > STALE_MS) end(clock());
    return spin != null && spin.id === id;
  }

  /** Why this fan cannot be pointed out now (one of WHYS), or null. */
  function whyNot(id) {
    const s = last?.status;
    const fan = s?.fans?.find((f) => f.id === id);
    if (!fan) return 'unknown-fan';
    if (fan.kind === 'pump') return 'pump';
    if (s.state === 'checking') return 'checking';
    // An old status: the engine is not ticking, so nothing would put the spin through.
    if (s.state !== 'driving' || clock() - s.at > STALE_MS) return 'not-driving';
    if (s.safety === 'full') return 'hot';
    const ch = last.channels.find((c) => c.id === id);
    // A fan on its way back from a spin is judged where the brain asks it, not where the spin left it.
    const rpm = masked.get(id)?.rpm ?? fan.rpm;
    if (!fan.xenon || !(ch?.maxRpm > 0)) return 'not-driven';
    return rpm > ch.maxRpm * (1 - ROOM) ? 'fast' : null;
  }

  // Whether the status just published leaves the spin running: its tick put the fan at full and
  // the safety layer let that through. The one tick already under way when the spin was asked for
  // has not had its turn yet; anything that is not a tick means the fans are no longer held.
  /** @param {{ at: number, verdict?: any }} s what was published: only a tick carries a verdict */
  function holds({ at, verdict }) {
    if (!verdict) return false;
    if (spin.applied === at) return verdict.mode === 'brain' && verdict.channels?.[spin.id]?.action === 'set';
    if (spin.waited || at > spin.since) return false;
    spin.waited = true;
    return true;
  }

  return {
    /**
     * Starts the spin, or the same fan's again; another fan's ends the one running.
     * @param {string} id a fan of the last status
     * @returns {{ ok: boolean, why: string|null, seconds?: number }}
     */
    start(id) {
      const now = clock();
      const why = spinning(id) ? null : whyNot(id);
      if (why) return { ok: false, why };
      const ch = last.channels.find((c) => c.id === id);
      end(now);
      // Read where it turns now, until the brain's next answer says what it asks of the fan.
      const rpm = masked.get(id)?.rpm ?? last.status.fans.find((f) => f.id === id).rpm;
      masked.set(id, { rpm, top: ch.maxRpm, band: ch.maxRpm * BACK, backMs: Math.max(BACK_MS, slowOf(ch)), until: Infinity });
      const ms = Math.min(SPIN_MAX_MS, Math.max(SPIN_MS, slowOf(ch) * SLOW_SHARE));
      spin = { id, since: now, until: now + ms, seen: now, applied: null, waited: false };
      return { ok: true, why: null, seconds: Math.round(ms / 1000) };
    },
    stop() { end(clock()); },
    /** 'on' while this fan spins, 'ready' when it can, else why not (WHYS). @param {string} id */
    state(id) { return spinning(id) ? 'on' : whyNot(id) ?? 'ready'; },
    /**
     * The brain's duties with the fan pointed out at full, for the safety layer to judge.
     * @param {{ duties: Record<string, number>, fractions: Record<string, number> }|null} out the brain's answer
     * @param {boolean} driving the fans run at these @param {number} now
     */
    targets(out, driving, now) {
      const duties = out?.duties || {};
      asked = out?.fractions || {};
      if (!spin) return duties;
      // A clock set back would stretch the spin by as much: it ends there instead.
      if (!driving || now >= spin.until || now < spin.seen || !(spin.id in duties)) { end(now); return duties; }
      spin.seen = spin.applied = now;
      return { ...duties, [spin.id]: FULL };
    },
    /**
     * The speeds as the brain may read them: a fan pointed out turns where the brain asked it to,
     * until it really does again. A reading that is missing stays missing.
     * @param {Record<string, number|null>} rpm @param {number} now
     */
    unseen(rpm, now) {
      if (!masked.size) return rpm;
      const out = { ...rpm };
      for (const [id, b] of masked) {
        if (Number.isFinite(asked[id])) b.rpm = asked[id] * b.top;
        const back = !spinning(id) && (now >= b.until || !(rpm[id] > b.rpm + b.band));
        if (back) masked.delete(id);
        else if (Number.isFinite(rpm[id])) out[id] = b.rpm;
      }
      return out;
    },
    /**
     * Each status the engine publishes: the spin ends unless this tick put it through.
     * @param {any} status @param {{ at: number, channels: any[], verdict?: any }} s
     * @returns {string|null} the fan spinning now
     */
    settle(status, s) {
      last = { status, channels: s.channels };
      if (spin && !holds(s)) end(s.at);
      return spin?.id ?? null;
    },
  };
}

module.exports = { createIdentify, WHYS, SPIN_MS, SPIN_MAX_MS, ROOM, BACK_MS };
