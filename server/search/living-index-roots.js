// Pointing the index at the folders chosen in the settings, and on macOS noticing when the
// permission to read the whole disk is given or taken away.

const { nativeCollectors } = require('../system/native-collectors.js');
const { livingIndex } = require('./living-index-engine.js');
const { macDiskAccess } = require('./mac-disk-access.js');
const { usableIndexRoots } = require('./index-roots.js');
const { hub } = require('../settings/current.js');
const { macFdaAnswer } = require('./mac-fda-answer.js');
const { broadcastSSE } = require('../http/sse-clients.js');

// Ask macOS whether the grant still holds, and re-point the index when the
// answer changes. It can change while Xenon runs: the user turns it on or off
// in System Settings, and a build signed differently from the last one (the
// ad-hoc builds before October 2026) loses it. Polling beats asking once at
// startup because granting the permission then takes effect on its own,
// within a minute, with nothing to restart.
async function refreshMacFdaState() {
  if (process.platform !== 'darwin') return;
  if (!nativeCollectors || typeof nativeCollectors.fullDiskAccess !== 'function') return;
  let granted = true;
  try { granted = await nativeCollectors.fullDiskAccess(); } catch { return; }
  macFdaAnswer.answered = true;
  if (granted === macDiskAccess.granted) return;
  macDiskAccess.granted = granted;
  refreshLivingIndex();
}

// Point the Living Index at the configured roots (idempotent — setRoots
// restarts the host only when they actually changed).
function refreshLivingIndex() {
  const cfg = (hub.settings && hub.settings.searchSettings) || {};
  const hadRoots = livingIndex.available();
  try { livingIndex.setRoots(usableIndexRoots(cfg.indexRoots)); } catch { /* helper absent */ }
  // A disk tile that asked before the index had folders (on Linux, the first
  // seconds after start) polls nothing: this is what tells it to ask again.
  if (!hadRoots && livingIndex.available()) broadcastSSE('disk_update', { indexOn: true });
}

module.exports = { refreshMacFdaState, refreshLivingIndex };
