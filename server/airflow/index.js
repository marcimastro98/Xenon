'use strict';
// Airflow in the server: one store, one engine (loop.js), the drivers this PC has
// (drivers.js), the names given in the Fans widget, and what the person is doing
// (a game, a call, a recording) from the situations engine, asked for only while
// Airflow is on. Nothing ticks until Airflow is switched on or a fan check is asked
// for. Loading this file starts nothing: routes.js calls start() once.
const { DATA_DIR } = require('../engine/paths.js');
const { PORT } = require('../engine/port.js');
const { REAL_PORT } = require('../engine/real-port.js');
const { broadcastSSE } = require('../http/sse-clients.js');
const Sources = require('../capabilities/situation-sources.js');
const { readHubSettings } = require('../settings/read.js');
const { getCpuName } = require('../system/cpu.js');
const { sensorReads } = require('../system/sensor-reads-state.js');
const { rememberLiquid } = require('../system/liquid-reading.js');
const { createAirflowStore } = require('./store.js');
const { createAirflowLoop } = require('./loop.js');
const { createAirflowLive } = require('./live.js');
const { createRiseNotices } = require('./rise.js');
const { createRiseCause } = require('./rise-cause.js');
const { perfSession } = require('../perf-session/engine-session.js');
const { createEnginePriority } = require('./priority.js');
const { createAirflowActions } = require('./actions.js');
const { driversFor, driverPlatform, linkWanted, idleLinkHub } = require('./drivers.js');
const held = require('../lighting-native/held.js');
const { DEVICE_ID, MODEL, MAKER } = require('./link-lights.js');
const { createSituation, createLabels } = require('./situation.js');

const warn = (msg) => console.warn(msg);
const store = createAirflowStore({ dataDir: DATA_DIR, warn });
const situation = createSituation({ wanted: () => store.peek() });
const leave = Sources.addSource(situation.source);
const labels = createLabels({ read: readHubSettings });
// Called by the drivers only after `loop` exists (from its ticks).
const wantLink = () => linkWanted(store.peek(), loop.checking());
// Only the real Xenon gets drivers (drivers.js driverPlatform), and Airflow never starts in a test process or a copy:
// started, it read and at stop wrote its learning in the checkout's own data folder (a test that stops the routes,
// 5 Dec 2026).
const system = driverPlatform(process.env, process.platform, PORT);
// Said once, so an install moved to another port (XENON_PORT) does not lose its fan control without a word.
if (system === 'none' && PORT !== REAL_PORT && ['win32', 'linux'].includes(process.platform) && !process.env.NODE_TEST_CONTEXT && process.env.XENON_AIRFLOW !== '0') {
  warn(`airflow: only the Xenon on port ${REAL_PORT} drives fans, this one is on ${PORT} (XENON_AIRFLOW=1 lets it)`);
}
const platform = driversFor({ platform: system, dataDir: DATA_DIR, wantLink });
const live = createAirflowLive({ broadcast: broadcastSSE });
// The fans climbed enough to be heard: why and for which program, once, on every screen
// (unless switched off).
const cause = createRiseCause({ read: (o) => perfSession.stats(o), game: () => situation.now(Date.now()).game });
const rise = createRiseNotices({ broadcast: broadcastSSE, cause });
const onStatus = (status) => {
  live.push(status);
  rise.push(status, store.peek());
  // The liquid it reads, for the `system` payload (pump screen, Fans tile, widgets, Bit).
  rememberLiquid(status.liquid, status.at);
  // The fan being pointed out shows on the LINK hub's lights too.
  platform.pointOut(status.identify ?? null);
};
// While it holds the fans the engine never waits behind the work that heats the PC.
const enginePriority = createEnginePriority({ warn });
// The processor's own limit (limits.js tjMax), and which processor and graphics card these
// are: a new one starts its learning again (loop-learning.js). The card's name is known once
// something reads the card (the dashboard).
const cpuName = getCpuName() || '';
const loop = createAirflowLoop({
  drivers: platform.drivers, none: platform.none, store, labels: labels.get, situation: situation.now, warn, onStatus,
  onDriving: enginePriority.holding, cpuName, parts: () => ({ cpu: cpuName, gpu: sensorReads.gpuCache.gpuName }),
});

// The Lighting page says why a LINK hub here is dark and where to start Airflow.
const leaveIdle = held.addIdle(() => {
  const why = idleLinkHub(loop.status(), store.peek());
  return why ? [{ id: DEVICE_ID, name: MODEL, maker: MAKER, why }] : [];
});

let started = null;
const start = () => (started ??= system === 'none' ? Promise.resolve() : loop.start().catch((e) => warn(`airflow: could not start (${e.message})`)));
const actions = createAirflowActions({ store, loop, start, hubLights: platform.hubLights, fanLit: platform.fanLit, lastRise: rise.last });

/**
 * Whether this PC can have its fans driven at all (the capability `fanControl`): not a
 * Mac, not a laptop (its firmware owns its fans; known after the first read at start).
 */
function available() {
  if (!platform.drivers.length) return false;
  const why = loop.status()?.unavailable || {};
  return !platform.drivers.every((d) => why[d.id] === 'laptop');
}

/** What the Xenon menu's Fans section draws, or null on a PC with no fans to drive. */
async function menuState() {
  return available() ? actions.view() : null;
}

/** Server shutdown: every fan back to the PC, what was learned saved. */
async function stop() {
  leave();
  leaveIdle();
  live.stop();
  try { await loop.stop(); } finally { platform.stop(); }
}

module.exports = { store, loop, actions, start, stop, available, menuState };
