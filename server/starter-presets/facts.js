'use strict';
// What this PC says about what the person uses it for, as the signs of
// packages/core/src/starter-presets.js: 'streaming', 'gaming', 'work', 'discord' from the apps
// installed, and 'watts' when a power draw is really read here (the Energy tile has nothing to show
// without one). App names are read here and never leave: only the signs do. Reading the list can
// take seconds the first time (the Start menu and the Store are walked), and so can the sensors,
// and the first run must not wait: what is not in by the deadline is "not found", and it keeps
// loading for later.

const presets = require('../shared/src/starter-presets.js');

const DEADLINE_MS = 1500;

// null is a sensor that gave nothing; 0 W is a reading.
const readsWatts = (power) => [power?.cpu, power?.gpu, power?.psu].some((watts) => Number.isFinite(watts));

/** @param {{ listApps: () => any, readPower?: () => any, deadlineMs?: number }} deps */
function createFacts({ listApps, readPower = () => null, deadlineMs = DEADLINE_MS }) {
  async function found() {
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), deadlineMs); });
    const inTime = (read) => Promise.race([Promise.resolve().then(read).catch(() => null), late]);
    try {
      const [apps, power] = await Promise.all([inTime(listApps), inTime(readPower)]);
      const signs = presets.signsOf((Array.isArray(apps) ? apps : []).map((app) => app?.name));
      return readsWatts(power) ? [...signs, 'watts'] : signs;
    } finally {
      clearTimeout(timer);
    }
  }
  return { found };
}

module.exports = { createFacts, DEADLINE_MS };
