'use strict';
// Which recording lights a Record key. One recorder runs at a time, and SSE
// `recording` (server/screens/recorder.js) says what it records: a window, or a
// screen by the system's id for it, and whether that screen is the main one.
// A key that records one screen lights only while that screen records, so two
// keys for two screens never light together; a key that records a window lights
// for a window; a key set to the screen in use, or that only stops, lights for
// any recording.
//
// Pure and requireable: the Deck model (js/deck/deck-model.js) uses it on the
// page (window.DeckRecordScope), on the server and in the tests. No DOM use.
(() => {
  const SCREEN_MAX = 256;
  const TRIGGERS = ['tap', 'tapOff', 'double', 'hold', 'press', 'release'];

  // A stored trigger's first action: a bare action, or the first of its steps.
  function firstAction(trigger) {
    if (!trigger || typeof trigger !== 'object') return null;
    if (Array.isArray(trigger.steps)) return trigger.steps[0]?.action || null;
    return trigger;
  }

  // The scope a key's own Record action gives its light: { target: 'window' },
  // { screen }, or {} for any recording. Read from the triggers each time the key
  // is normalized, so changing the key's screen changes what lights it.
  function keyScope(triggers) {
    if (!triggers || typeof triggers !== 'object') return {};
    for (const name of TRIGGERS) {
      const a = firstAction(triggers[name]);
      if (a?.type !== 'record' || a.mode === 'reveal') continue;
      if (a.mode === 'stop') return {};
      if (a.target === 'window') return { target: 'window' };
      const screen = typeof a.screen === 'string' ? a.screen.trim().slice(0, SCREEN_MAX) : '';
      return screen && screen !== 'active' ? { screen } : {};
    }
    return {};
  }

  // SSE `recording` → the live state: one recorder, a timelapse when it carries
  // `every` (a Record key stays dark during a timelapse and back), and what it records.
  function states(d) {
    const on = !!d?.on;
    const lapse = on && !!d.every;
    return {
      recordingOn: on && !lapse,
      timelapseOn: lapse,
      recordingTarget: on && typeof d.target === 'string' ? d.target : '',
      recordingScreen: on && typeof d.screen === 'string' ? d.screen : '',
      recordingPrimary: on && d.primary === true,
    };
  }

  // Whether a Record key with this state binding is lit now.
  function lit(state, snapshot) {
    if (!snapshot.recordingOn) return false;
    if (state.target === 'window') return snapshot.recordingTarget === 'window';
    if (!state.screen) return true;
    if (snapshot.recordingTarget !== 'screen') return false;
    if (state.screen === 'primary') return snapshot.recordingPrimary === true;
    return snapshot.recordingScreen === state.screen;
  }

  const API = Object.freeze({ keyScope, states, lit });
  if (typeof window !== 'undefined') window.DeckRecordScope = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
