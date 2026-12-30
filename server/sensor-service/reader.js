'use strict';
// The engine's side of the sensor service (server/sensor-service.ps1, copied to
// "%ProgramFiles%\Xenon Sensors" and run elevated by the "Xenon Sensors" task;
// see enable-sensors.ps1). The engine itself never runs elevated, so the kernel
// sensors (CPU temperature, fans, CPU and PSU watts, CPU clock) come from the
// readings that service writes to "%ProgramData%\Xenon Sensors".
//
// The service reads only while asked: the engine touches
// "%ProgramData%\Xenon Sensors\want\want-<ms>" (the name is the refresh
// interval) each time it wants a reading, at most every few seconds. The
// service, which runs as SYSTEM, only lists that folder and never opens a file
// in it. No dashboard looking, no touch, no hardware reads.
//
// When the service is not installed or not running (heartbeat older than a
// minute), every function answers null and the caller reads the sensors itself
// with the user's rights, exactly as before.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SERVICE_NAME = 'Xenon Sensors';
const SCRIPTS = ['sensor-service.ps1', 'cpu-temp.ps1', 'sensors.ps1', 'fan-hands.ps1', 'fan-hands-lhm.ps1', 'fps-relay.ps1'];
// The frame reader's pipe as service.json names it (fps-relay.ps1): fixed prefix, a 32-hex nonce.
const FPS_PIPE_RE = /^XenonFps-[0-9a-f]{32}$/;
const FPS_KINDS = new Set(['main', 'game']);
const ALIVE_MS = 60000;      // the service writes its heartbeat every 15 s
const FRESH_MS = 15000;      // a reading older than this is not shown as current
const STALE_OK_MS = 60000;   // ...but bridges the seconds the service takes to wake
const WANT_EVERY_MS = 5000;
const RAM_FRESH_MS = 30000;  // RAM is asked for every 10 s
const MAX_FILE_BYTES = 2 * 1024 * 1024;

// What cpu-temp.ps1 answers while the service is waking: nothing read yet, so nothing to say
// about the access either (no "Turn on" key, and no "Done!" from the one just pressed).
const WAKING = Object.freeze({ cpuTemp: null, cpuTempSource: null, fans: [], cpuWatts: null, psuWatts: null, cpuClockMHz: null, sensorAccess: null });

/** A reading the service wrote ({ at, data }), as long as it is recent: its data, or null. */
function freshData(o, maxAgeMs, nowMs) {
  if (!o || !Number.isFinite(o.at) || nowMs - o.at > maxAgeMs || !o.data || typeof o.data !== 'object') return null;
  return o.data;
}

/**
 * A JSON object from a file the service wrote; null when it is missing, not a file, over
 * MAX_FILE_BYTES, broken or not an object.
 * @param {string} file @param {typeof fs.promises} [fsp] @returns {Promise<Record<string, any>|null>}
 */
async function readJsonFile(file, fsp = fs.promises) {
  try {
    const st = await fsp.stat(file);
    if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
    const o = JSON.parse(await fsp.readFile(file, 'utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch { return null; }
}

function createSensorService({ env = process.env, serverDir = path.join(__dirname, '..'), platform = process.platform, now = Date.now, fsp = fs.promises } = {}) {
  const enabled = platform === 'win32' && !!env.ProgramData;
  const readingsDir = path.join(env.ProgramData || 'C:\\ProgramData', SERVICE_NAME);
  const wantDir = path.join(readingsDir, 'want');
  let wantedAt = 0;
  let wantedFile = null;
  let localHash;
  let lastCpu = null;

  const readJson = (/** @type {string} */ leaf) => readJsonFile(path.join(readingsDir, leaf), fsp);

  async function heartbeat() {
    if (!enabled) return null;
    const beat = await readJson('service.json');
    if (!beat || beat.v !== 1 || !Number.isFinite(beat.at) || now() - beat.at > ALIVE_MS) return null;
    return beat;
  }

  async function scriptsHash() {
    if (localHash !== undefined) return localHash;
    try {
      const sha = crypto.createHash('sha256');
      for (const f of SCRIPTS) sha.update(await fsp.readFile(path.join(serverDir, f)));
      localHash = sha.digest('hex');
    } catch { localHash = null; }
    return localHash;
  }

  // Whole seconds, so at most ten names ever exist; the service takes the newest.
  const wantFile = (rateMs) => path.join(wantDir, 'want-' + Math.min(10000, Math.max(1000, Math.round((Number(rateMs) || 5000) / 1000) * 1000)));

  async function want(rateMs) {
    const file = wantFile(rateMs);
    if (now() - wantedAt < WANT_EVERY_MS && file === wantedFile) return;
    wantedAt = now();
    wantedFile = file;
    // The folder is the service's (enable-sensors.ps1 makes it, letting this
    // user add files): never created here.
    try { await fsp.writeFile(file, ''); } catch { /* the service then idles, and the caller sees stale readings */ }
  }

  // A reading the service wrote, as long as it is recent: { data } or null.
  async function reading(leaf, maxAgeMs) {
    return freshData(await readJson(leaf), maxAgeMs, now());
  }

  // cpu-temp.ps1's answer from the service, or null when the service is not there.
  async function cpu(rateMs) {
    if (!(await heartbeat())) return null;
    await want(rateMs);
    const data = await reading('cpu.json', FRESH_MS);
    if (data) { lastCpu = { data, at: now() }; return data; }
    if (lastCpu && now() - lastCpu.at < STALE_OK_MS) return lastCpu.data;
    return WAKING;
  }

  // sensors.ps1's RAM answer from the service, or null when the service is not there.
  // While it wakes, or runs older scripts, there is simply no reading yet.
  async function ram() {
    if (!(await heartbeat())) return null;
    try { await fsp.writeFile(path.join(wantDir, 'ram-temp'), ''); } catch { /* no service folder: nothing is read */ }
    return (await reading('ram.json', RAM_FRESH_MS)) || { ramTemp: null };
  }

  // The service's sensor rows merged into sensors.ps1's own answer (`raw`, which
  // still carries the GPU, read with the user's rights). The service wins on a
  // shared id. `ids` null = the whole list.
  async function mergeSensors(raw, ids) {
    if (!(await heartbeat())) return raw;
    const svc = await reading('sensors.json', FRESH_MS);
    if (!svc || svc.ok !== true) return raw;
    const pick = ids ? new Set(ids) : null;
    const rows = (Array.isArray(svc.sensors) ? svc.sensors : (svc.sensors ? [svc.sensors] : []))
      .filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && (!pick || pick.has(r.id)));
    const base = raw && raw.ok === true ? raw : { ok: true, lhm: false, sensors: [] };
    const own = (Array.isArray(base.sensors) ? base.sensors : (base.sensors ? [base.sensors] : []));
    const seen = new Set(rows.map((r) => r.id));
    return { ok: true, lhm: base.lhm === true || svc.lhm === true, sensors: rows.concat(own.filter((r) => !(r && seen.has(r.id)))) };
  }

  // Where the service's frame reader answers (fps-relay.ps1): { pipe } while the
  // service runs this engine's scripts and has PresentMon, otherwise null.
  async function fpsPipe() {
    const beat = await heartbeat();
    const fps = beat?.fps;
    if (fps?.v !== 1 || typeof fps.pipe !== 'string' || !FPS_PIPE_RE.test(fps.pipe)) return null;
    const mine = await scriptsHash();
    if (!mine || beat.hash !== mine) return null;
    return { pipe: fps.pipe, error: typeof fps.error === 'string' ? fps.error.slice(0, 300) : null };
  }

  // Asks the service for a frame reader: 'main', or 'game' on one process id.
  // The name is the request, as with want-<ms>; touched again while it is wanted.
  async function wantFps(kind, pid) {
    if (!FPS_KINDS.has(kind)) return;
    const id = String(pid || '');
    if (kind === 'game' && !/^\d{1,10}$/.test(id)) return;
    const leaf = kind === 'main' ? 'fps-main' : 'fps-game-' + id;
    try { await fsp.writeFile(path.join(wantDir, leaf), ''); } catch { /* no service folder: the reader never opens */ }
  }

  // null = no service running; otherwise whether its scripts are older than
  // this engine's (an update changed them: one more prompt brings it level).
  // `pinnedPresentMon`: this engine has the pinned PresentMon while the service
  // has none to run, so the same prompt also gives the service its frame reader.
  async function state({ pinnedPresentMon = false } = {}) {
    const beat = await heartbeat();
    if (!beat) return null;
    const mine = await scriptsHash();
    const older = !!mine && typeof beat.hash === 'string' && beat.hash !== mine;
    return { running: true, outdated: older || (pinnedPresentMon && beat.fps?.v !== 1) };
  }

  return { cpu, ram, mergeSensors, state, reading, fpsPipe, wantFps, readingsDir, wantDir, wantFile };
}

// The one the engine uses: server.js reads through it, routes.js reports its state.
let shared = null;
const instance = () => (shared = shared || createSensorService());

module.exports = { createSensorService, instance, freshData, readJsonFile, SERVICE_NAME, SCRIPTS, MAX_FILE_BYTES, FPS_PIPE_RE };
