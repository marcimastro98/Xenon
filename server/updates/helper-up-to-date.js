// Keeps the helper program in step with the engine: fetches it on a carried install's first
// start and replaces an old one after an update.

const startupLog = require('../engine/startup-log.js');
const fs = require('node:fs');
const path = require('node:path');
const audioLevels = require('../audio/audio-levels.js');
const {
  createHelperUpdate, HELPER_ASSET, HELPER_ASSET_MAC, MIN_MAC_HELPER,
} = require('./helper-update.js');
const { runHelperFirstInstall } = require('./helper-first-install.js');
const { APP_VERSION } = require('./app-version.js');
const { HELPER_REFRESH_MAX_TRIES, HELPER_REFRESH_RETRY_MS } = require('./check-values.js');
const { HELPER_EXE } = require('../engine/paths.js');
const { DATA_DIR } = require('../engine/paths.js');
const { writeFileAtomic } = require('../files/atomic-write.js');
const { refreshAudioLevelsWatch } = require('../audio/levels-wanted.js');
const { _hotkey } = require('../deck/hotkey-state.js');
const { broadcastSSE } = require('../http/sse-clients.js');

const HELPER_CHECK_MARKER = path.join(DATA_DIR, 'helper-checked.txt');

// A shortcut refresh that found no helper leaves itself in `_hotkey.wake` (server.js
// refreshHotkeyListener): a setup that carries no helper fetches it some seconds after the
// shortcuts were first asked for, and nothing else would look again.
function wakeHotkeys() {
  const wake = _hotkey.wake;
  _hotkey.wake = null;
  if (typeof wake === 'function') { try { wake(); } catch { /* the next settings save retries */ } }
}

// A helper that just arrived: this version counts as checked, and meters that gave up start fresh
// now, and so do the global shortcuts (Alt+Shift+X on a new install's first run). A disk tile
// drawn before it arrived still says "Serve Xenon Helper" until told.
function helperArrived() {
  writeFileAtomic(HELPER_CHECK_MARKER, APP_VERSION).catch(() => {});
  audioLevels.reset();
  refreshAudioLevelsWatch();
  wakeHotkeys();
  try { broadcastSSE('disk_update', { helper: true }); } catch { /* a tile reloaded later asks again */ }
}
function ensureHelperUpToDate(attempt = 1) {
  const asset = { win32: HELPER_ASSET, darwin: HELPER_ASSET_MAC }[process.platform]; // Linux has no helper
  if (!asset || !APP_VERSION) return;
  try {
    if (!fs.existsSync(HELPER_EXE)) { // declined or never arrived: never surprise-download, except a carried install's first start
      if (attempt === 1) runHelperFirstInstall({ dataDir: DATA_DIR, install: () => createHelperUpdate({ helperExe: HELPER_EXE, appVersion: APP_VERSION, asset }).install(), log: (l) => startupLog.write(l), onInstalled: helperArrived }).catch(() => {});
      return;
    }
    let marked = '';
    try { marked = fs.readFileSync(HELPER_CHECK_MARKER, 'utf8').trim(); } catch { /* first run */ }
    if (marked && marked === APP_VERSION) return; // already ensured for this version
    createHelperUpdate({ helperExe: HELPER_EXE, appVersion: APP_VERSION, asset, minVersion: asset === HELPER_ASSET_MAC ? MIN_MAC_HELPER : '' }).refresh().then(status => {
      // Terminal for this app version → record it so we don't re-check until the next
      // update. 'skip-not-latest' = the app isn't on the latest release, so pulling
      // latest's helper could pair a newer helper with an older server; leave it.
      const done = status === 'up-to-date' || status === 'installed'
        || status === 'skip-not-latest' || status === 'no-helper';
      if (done) { writeFileAtomic(HELPER_CHECK_MARKER, APP_VERSION).catch(() => {}); return; }
      // Transient (assets not attached yet, network, hash mismatch): retry this session,
      // then at the next boot (the marker stays unwritten).
      if (attempt < HELPER_REFRESH_MAX_TRIES) {
        setTimeout(() => { try { ensureHelperUpToDate(attempt + 1); } catch { /* ignore */ } }, HELPER_REFRESH_RETRY_MS).unref();
      }
    }).catch(() => { /* best-effort */ });
  } catch { /* best-effort */ }
}

module.exports = { HELPER_CHECK_MARKER, helperArrived, ensureHelperUpToDate };
