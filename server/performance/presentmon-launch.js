'use strict';
// Where the frame rows come from: the sensor service's PresentMon when it offers
// one (fps-service-source.js), this install's own PresentMon otherwise.
//
// The service runs as SYSTEM, so it reads without Performance Log Users, without
// the sign-in that group needs, and while a game refuses new traces. The engine's
// own PresentMon needs all three (the engine never runs elevated since 5.1.0).

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const serviceSource = require('./fps-service-source.js');
const { ETW_SESSION_NAME, GAME_SESSION_NAME } = require('./presentmon-session.js');
const { PRESENTMON_SHA256 } = require('./presentmon-download.js');

// Where the single-binary PresentMon CLI is expected to live.
const PRESENTMON_CANDIDATES = [
  path.join(__dirname, '..', 'presentmon', 'PresentMon.exe'),
  path.join(__dirname, '..', 'PresentMon.exe'),
];

function presentMonPath() {
  for (const candidate of PRESENTMON_CANDIDATES) {
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* ignore */ }
  }
  return 'PresentMon.exe'; // last resort: rely on PATH (spawn errors → fallback)
}

// True when a PresentMon can read here: this install's binary (vs. relying on
// PATH), or the sensor service's reader.
function isAvailable() {
  return PRESENTMON_CANDIDATES.some(c => { try { return fs.existsSync(c); } catch { return false; } })
    || !!serviceSource.instance().current();
}

// Whether the file is the reviewed release: enable-sensors.ps1 gives the service
// server\presentmon\PresentMon.exe only then, so only then can "Update sensors"
// give it a frame reader. Hashed again only when the file changes.
let pinSeen = { key: '', pinned: false };
async function isPinnedAt(file, sha256) {
  try {
    const st = await fs.promises.stat(file);
    const key = [file, sha256, st.size, st.mtimeMs].join('|');
    if (key !== pinSeen.key) {
      const hash = crypto.createHash('sha256').update(await fs.promises.readFile(file)).digest('hex');
      pinSeen = { key, pinned: hash === sha256 };
    }
    return pinSeen.pinned;
  } catch { return false; }
}

const bundledIsPinned = () => isPinnedAt(PRESENTMON_CANDIDATES[0], PRESENTMON_SHA256);

// Every presenter on the machine, with display tracking (fpsmon.js).
function launchMain() {
  const svc = serviceSource.instance().current();
  if (svc) return serviceSource.instance().open('main', '', svc);
  return spawn(presentMonPath(), ['-output_stdout', '-stop_existing_session', '-no_top', '-session_name', ETW_SESSION_NAME], { windowsHide: true });
}

// One composed game, present side only (fps-game-session.js).
function launchGame(pid) {
  const svc = serviceSource.instance().current();
  if (svc) return serviceSource.instance().open('game', pid, svc);
  return spawn(presentMonPath(), [
    '-output_stdout', '-stop_existing_session', '-no_top', '-session_name', GAME_SESSION_NAME,
    '-process_id', pid, '-no_track_display', '-terminate_on_proc_exit',
  ], { windowsHide: true });
}

// Read the service's heartbeat now, so the first reader a dashboard starts
// already knows whether the service offers one.
if (process.platform === 'win32') serviceSource.instance().current();

module.exports = { isAvailable, launchMain, launchGame, presentMonPath, isPinnedAt, bundledIsPinned };
