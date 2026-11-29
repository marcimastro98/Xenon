'use strict';
// What the apps installed on this PC say about what the person uses it for, as the signs of
// packages/core/src/starter-presets.js ('streaming', 'gaming', 'work', 'discord'). App names
// are read here and never leave: only the signs do. Reading the list can take seconds the
// first time (the Start menu and the Store are walked), and the first run must not wait for
// it: past the deadline the answer is "nothing found", and the list keeps loading for later.

const presets = require('../shared/src/starter-presets.js');

const DEADLINE_MS = 1500;

function createFacts({ listApps, deadlineMs = DEADLINE_MS }) {
  async function found() {
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), deadlineMs); });
    try {
      const apps = await Promise.race([Promise.resolve().then(listApps).catch(() => null), late]);
      return presets.signsOf((Array.isArray(apps) ? apps : []).map((app) => app?.name));
    } finally {
      clearTimeout(timer);
    }
  }
  return { found };
}

module.exports = { createFacts, DEADLINE_MS };
