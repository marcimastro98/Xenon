// Watching Voicemeeter while a dashboard shows a key or a tile bound to it, and stopping when
// none does.

const { sseClients, broadcastSSE } = require('../http/sse-clients.js');
const { deckVoicemeeter } = require('./mixer-clients.js');
const { VM_POLL_MS } = require('./voicemeeter-timing.js');
const { vmWatch } = require('./voicemeeter-watch-state.js');

function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || !sameValue(a[k], b[k])) return false;
  }
  return true;
}

function refreshVoicemeeterWatch() {
  const want = sseClients.size > 0 && deckVoicemeeter.state().available === true;
  if (want && !vmWatch.pollTimer) {
    vmWatch.pollTimer = setInterval(() => {
      try {
        if (!deckVoicemeeter.dirty()) return;
        const v = deckVoicemeeter.values();
        if (!v) return;
        // The dirty flag also fires for things this frame does not carry (a
        // level meter, a window move), so the payload is compared before it is
        // sent without allocating JSON strings on every unchanged tick.
        if (sameValue(v, vmWatch.lastVal)) return;
        vmWatch.lastVal = v;
        broadcastSSE('voicemeeter', v);
      } catch { /* a mixer that went away is not worth a log line per tick */ }
    }, VM_POLL_MS);
    if (vmWatch.pollTimer.unref) vmWatch.pollTimer.unref();
  } else if (!want && vmWatch.pollTimer) {
    clearInterval(vmWatch.pollTimer); vmWatch.pollTimer = null; vmWatch.lastJson = ''; vmWatch.lastVal = null;
  }
}

module.exports = { refreshVoicemeeterWatch };
