'use strict';
// Where Sonar listens on this PC. SteelSeries GG writes its own address into coreProps.json, and
// GG's /subApps says whether Sonar runs and on which port (a new one at every Sonar start).

const fsp = require('node:fs').promises;
const path = require('node:path');
const { parseGgAddress, parseSonarAddress, loopbackRequest } = require('./sonar-http.js');

const CORE_PROPS_MAX_BYTES = 64 * 1024;

// %PROGRAMDATA%\SteelSeries\GG\coreProps.json. Only Windows has that folder: elsewhere there is
// no such variable, no file, and so no Sonar, with no OS test anywhere a caller can see.
function corePropsPath(env = process.env) {
  const base = env.PROGRAMDATA || env.ProgramData;
  return base ? path.join(base, 'SteelSeries', 'GG', 'coreProps.json') : '';
}

// GG's loopback address, or null when GG is not installed or the file names anything else. The
// file stays after GG quits, so an address here does not mean GG runs.
async function readGgAddress(file) {
  if (!file) return null;
  try {
    const stat = await fsp.stat(file);
    if (!stat.isFile() || stat.size > CORE_PROPS_MAX_BYTES) return null;
    const props = JSON.parse(await fsp.readFile(file, 'utf8'));
    return parseGgAddress(props?.ggEncryptedAddress);
  } catch {
    return null;
  }
}

/**
 * Sonar's address now: { ok: true, base } or { ok: false, error } with
 * sonar_gg_missing (no GG here: no coreProps.json naming a loopback address), sonar_gg_not_running (nothing answers at GG's address,
 * the file is stale) or sonar_not_running (GG runs, Sonar is off or still starting).
 * @param {string} file coreProps.json
 * @param {typeof loopbackRequest} [request]
 */
async function findSonar(file, request = loopbackRequest) {
  const gg = await readGgAddress(file);
  if (!gg) return { ok: false, error: 'sonar_gg_missing' };
  let reply;
  try {
    reply = await request(gg, { tls: true, path: '/subApps' });
  } catch (e) {
    return { ok: false, error: e && e.code === 'refused' ? 'sonar_gg_not_running' : 'sonar_unavailable' };
  }
  const apps = reply.status === 200 && reply.body && typeof reply.body === 'object' ? reply.body.subApps : null;
  const sonar = apps && typeof apps === 'object' ? apps.sonar : null;
  if (!sonar || typeof sonar !== 'object') return { ok: false, error: 'sonar_unavailable' };
  // `metadata` is null while Sonar is off; it carries the address once Sonar runs.
  if (sonar.isRunning !== true || !sonar.metadata || typeof sonar.metadata !== 'object') return { ok: false, error: 'sonar_not_running' };
  const base = parseSonarAddress(sonar.metadata.webServerAddress);
  return base ? { ok: true, base } : { ok: false, error: 'sonar_unavailable' };
}

// Whether GG is installed here (what /actions/catalog reports): its file names a loopback address.
async function ggInstalled(file = corePropsPath()) {
  return (await readGgAddress(file)) !== null;
}

module.exports = { corePropsPath, readGgAddress, findSonar, ggInstalled };
