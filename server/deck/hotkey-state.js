// The global shortcut listener as the engine holds it: the helper process, the keys it was
// handed, and how it is stopped.

// Global Spotlight hotkey (helper-gated, opt-in). The helper's hotkey-serve
// owns a RegisterHotKey + message loop and pushes a line per press; the server
// opens/refocuses the /spotlight Edge app-mode window on the main PC. State is
// surfaced to Settings via GET /search/hotkey-status; 'taken' means another
// app (PowerToys Run on Alt+Space, typically) owns the combo.
const _hotkey = { proc: null, combo: '', combos: '', state: 'off', diedAt: 0, failures: 0, bindings: [], slots: {}, recheck: false, takenChecks: 0, leaving: 0, afterLeave: null, wake: null };

// The table the helper is handed, in the order it is handed it: the helper
// addresses a combo by its POSITION, so this array IS the wire format and the
// index of a press is an index into it.
//
// Spotlight goes first when it is on, which is also the compatibility story: a
// helper too old to understand a list registers only the first combo and
// reports a press with no index, which reads as index 0 — so on a stale binary
// the search shortcut still works and the page ones are simply absent, rather
// than the whole feature failing.
const MAX_HOTKEY_BINDINGS = 16;

// One pending retry at a time. Without it a single helper crash disabled the
// global shortcut until the user re-saved settings or restarted the app:
// refreshHotkeyListener() is only called from settings writes and at boot.
const HOTKEY_RETRY_MS = 15000;
const HOTKEY_RETRY_MAX_MS = 5 * 60 * 1000;

// Stops the helper. `then` runs once every helper stopped so far has exited: one started
// before that finds its combos still held, by us, reads them as taken and leaves the key dead
// until the next look (15 s), which is what a first run's "press the key" met.
function _stopHotkeyListener(then) {
  const p = _hotkey.proc;
  _hotkey.proc = null;
  if (p) {
    _hotkey.leaving++;
    try { p.stdin.end(); } catch {}
    const force = setTimeout(() => { try { p.kill(); } catch {} }, 2000);
    force.unref();
    p.once('exit', () => {
      clearTimeout(force);
      _hotkey.leaving = Math.max(0, _hotkey.leaving - 1);
      const next = _hotkey.leaving === 0 ? _hotkey.afterLeave : null;
      if (next) { _hotkey.afterLeave = null; next(); }
    });
  }
  if (!then) return;
  if (_hotkey.leaving > 0) _hotkey.afterLeave = then;
  else then();
}

// A refresh that found no helper leaves itself in `_hotkey.wake`: a new install fetches the
// helper some seconds after the shortcuts were first asked for, and nothing else would look again
// (updates/helper-up-to-date.js helperArrived calls it).
function wakeHotkeys() {
  const wake = _hotkey.wake;
  _hotkey.wake = null;
  if (typeof wake === 'function') { try { wake(); } catch { /* the next settings save retries */ } }
}

module.exports = {
  wakeHotkeys,
  _hotkey, MAX_HOTKEY_BINDINGS, HOTKEY_RETRY_MS, HOTKEY_RETRY_MAX_MS, _stopHotkeyListener,
};
