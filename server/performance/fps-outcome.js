'use strict';
// The last thing the Game performance tile said about a game's frame rate, kept in
// DATA_DIR/fps-outcome.json as one word from STATES. The Windows uninstaller adds
// that word to the goodbye page (uninstall.rs bye_page), which sends it to the hub
// only if the person answers there (docs/bye.js, /feedback/leave): how many people
// leave with FPS that never showed, and why. No game name, no time, nothing else.

const path = require('path');
const { writeFileAtomic } = require('../files/atomic-write.js');

const FILE = 'fps-outcome.json';
// Frames read through the sensor service / the engine's own PresentMon; then the
// tile's reasons for none (perf-stream.js `unreadable`, `quiet`).
const STATES = ['service', 'own', 'nopm', 'signin', 'rights', 'stopping', 'behind', 'quiet'];
const READ = ['service', 'own'];

function outcomeOf(p, viaService) {
  if (!p) return null;
  if (p.active) return viaService ? 'service' : 'own';
  if (!p.game) return null;
  if (p.reader === false) return 'nopm';
  if (p.access === 'signin' || p.access === 'rights') return p.access;
  if (p.stopping) return 'stopping';
  if (p.behind) return 'behind';
  if (p.quiet) return 'quiet';
  return null;
}

// deps: { dataDir, viaService(), write?(file, text) }
function createFpsOutcome({ dataDir, viaService, write = writeFileAtomic }) {
  let kept = null;
  function seen(payload) {
    let via = false;
    try { via = !!viaService(); } catch { via = false; }
    const state = outcomeOf(payload, via);
    if (!state || state === kept || !dataDir) return;
    // Another app in front of a game that was read is the person's choice, not a failure.
    if (state === 'behind' && READ.includes(kept)) return;
    kept = state;
    Promise.resolve()
      .then(() => write(path.join(dataDir, FILE), JSON.stringify({ v: 1, state })))
      .catch(() => { if (kept === state) kept = null; });
  }
  return { seen };
}

let shared = null;
function instance() {
  if (shared) return shared;
  if (process.platform === 'win32') {
    const { DATA_DIR } = require('../engine/paths.js');
    const serviceSource = require('./fps-service-source.js');
    shared = createFpsOutcome({ dataDir: DATA_DIR, viaService: () => !!serviceSource.instance().current() });
  } else {
    shared = { seen() {} };
  }
  return shared;
}

module.exports = { outcomeOf, createFpsOutcome, instance, STATES, FILE };
