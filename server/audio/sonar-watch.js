'use strict';
// Watching the SteelSeries Sonar mixer while someone looks at it. Sonar has no push channel, so
// it is read about once a second and sent on (SSE `sonar`) when it changes, faster for a moment
// after an action. Nothing is read while Sonar is off in Settings, no dashboard is open, or
// nothing shows it: no Sonar tile placed, no widget granted the `sonar` stream, no Deck key or
// fader on a Sonar action; the timer stops with the engine (routes-sonar.js stop).

const { offState } = require('./sonar-shape.js');
const { sseClients, broadcastSSE } = require('../http/sse-clients.js');
const { hub } = require('../settings/current.js');
const { sdkStreamGranted } = require('../widget-sdk/grants.js');
const { _widgetPlaced } = require('../grid/widget-placed.js');
const { createSonar } = require('./sonar-client.js');
const { readHubSettings } = require('../settings/read.js');

const SONAR_POLL_MS = 1000;
const SONAR_FAST_MS = 250;
const SONAR_FAST_WINDOW_MS = 3000;

// isOn: the setting. listening: a dashboard is open and something wants the stream.
/**
 * @param {{
 *   client: { read: () => Promise<object>, runAction: (op: object) => Promise<object> },
 *   isOn: () => boolean,
 *   listening: () => boolean,
 *   broadcast: (state: object) => void,
 *   pollMs?: number, fastMs?: number, fastWindowMs?: number,
 * }} deps
 */
function createSonarWatch(deps) {
  const { client, isOn, listening, broadcast } = deps;
  const pollMs = deps.pollMs || SONAR_POLL_MS;
  const fastMs = deps.fastMs || SONAR_FAST_MS;
  const fastWindowMs = deps.fastWindowMs || SONAR_FAST_WINDOW_MS;
  const w = { timer: null, running: false, busy: false, last: null, lastJson: '', forceNext: false, fastUntil: 0 };

  const wanted = () => isOn() && listening();

  function schedule(ms) {
    if (w.timer) clearTimeout(w.timer);
    w.timer = setTimeout(tick, ms);
  }

  async function tick() {
    w.timer = null;
    if (!w.running) return;
    if (!wanted()) { stop(); return; }
    if (w.busy) { schedule(fastMs); return; }
    w.busy = true;
    try {
      const state = await client.read();
      if (!w.running) return;
      const json = JSON.stringify(state);
      if (json !== w.lastJson || w.forceNext) {
        w.last = state; w.lastJson = json; w.forceNext = false;
        broadcast(state);
      }
    } catch { /* read() never throws; a failed tick waits for the next one */ } finally {
      w.busy = false;
    }
    if (w.running) schedule(Date.now() < w.fastUntil ? fastMs : pollMs);
  }

  function start() {
    w.running = true;
    w.forceNext = true;
    schedule(0);
  }

  function stop() {
    w.running = false;
    if (w.timer) { clearTimeout(w.timer); w.timer = null; }
    w.last = null; w.lastJson = ''; w.forceNext = false; w.fastUntil = 0;
  }

  // Called when a dashboard connects or leaves and when the settings are saved (the switch, a
  // grant). A dashboard that connects while the watch runs gets the mixer as it is now.
  function refresh() {
    const want = wanted();
    if (want && !w.running) start();
    else if (!want && w.running) {
      stop();
      if (!isOn()) broadcast(offState());
    } else if (want) w.forceNext = true;
  }

  // What GET /api/sonar/state answers: the last read while the watch runs, otherwise one read.
  async function buildState() {
    if (!isOn()) return offState();
    if (w.running && w.last) return w.last;
    return client.read();
  }

  // The registry's `sonar` dep: run a checked operation, then read quickly for a moment so a
  // fader on screen follows the change.
  async function act(op) {
    const result = await client.runAction(op);
    w.fastUntil = Date.now() + fastWindowMs;
    if (w.running && !w.busy) schedule(fastMs);
    return result;
  }

  return { refresh, stop, buildState, act, isRunning: () => w.running };
}

// Whether a Deck key runs a Sonar action or a fader moves a Sonar channel (sonarVolume,
// sonarGame...): its fader then shows the volume Sonar has. Any unexpected shape counts as yes.
const SONAR_IN_DECK = /"(?:type|target)":"sonar[A-Z]/;
function deckUsesSonar(configs) {
  try { return SONAR_IN_DECK.test(JSON.stringify(configs)); } catch { return true; }
}
const deckState = { usesSonar: false };

// The engine's one Sonar client. Opt-in like Wave Link: an action reads the switch from the saved
// settings, and nothing asks GG for Sonar's port until something reads.
const sonarClient = createSonar(async () => ({ enabled: (await readHubSettings().catch(() => null))?.sonar?.enabled === true }));

const sonarWatch = createSonarWatch({
  client: sonarClient,
  isOn: () => hub.settings?.sonar?.enabled === true,
  listening: () => sseClients.size > 0 && (_widgetPlaced('sonar') || sdkStreamGranted('sonar') || deckState.usesSonar),
  broadcast: (state) => broadcastSSE('sonar', state),
});

// Called with the Deck's configs at boot and after every Deck save (server.js _refreshDeckShortcuts).
function noteDeckSonar(configs) {
  const uses = deckUsesSonar(configs);
  if (uses === deckState.usesSonar) return;
  deckState.usesSonar = uses;
  sonarWatch.refresh();
}

module.exports = {
  createSonarWatch, deckUsesSonar, noteDeckSonar,
  refreshSonarWatch: sonarWatch.refresh,
  stopSonarWatch: sonarWatch.stop,
  buildSonarState: sonarWatch.buildState,
  sonarAction: sonarWatch.act,
  SONAR_POLL_MS, SONAR_FAST_MS, SONAR_FAST_WINDOW_MS,
};
