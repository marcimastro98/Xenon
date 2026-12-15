'use strict';
// What the engine answers about SteelSeries GG Sonar: the mixer as it is now, for a first paint
// before the `sonar` stream ticks. Stopping the engine stops the watch (feature-routes stop()).

const { buildSonarState, stopSonarWatch } = require('./sonar-watch.js');
const { ggInstalled } = require('./sonar-discovery.js');

// Read-only, like /api/wavelink/state: a paired phone shows the same dashboard. Never an error
// message, which could carry an address: a failed read is the state with its error code.
// `installed` (GG's own file names a loopback address here, read whether Sonar is on or off) lets
// Settings say "GG is not installed on this computer" instead of offering a switch that cannot work.
async function readSonarState(_req, _res, { json }) {
  const installed = await ggInstalled().catch(() => false);
  try { json({ ...(await buildSonarState()), installed }); } catch { json({ enabled: true, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' }, error: 'sonar_unavailable', installed }); }
}

module.exports = { routes: { 'GET /api/sonar/state': readSonarState }, stop: stopSonarWatch };
