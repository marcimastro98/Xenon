// What the Deck's keys read from the PC as it is now: the last state heard, the value a slider
// shows from it, and whether any key shows a given state.
'use strict';

(() => {
  const { readStore } = window.DeckStoreReads;
  const HELD_DEADLINE_MS = 5000;   // the PC itself gives up on a reader after 3 s (server/deck/state-now.js)

  // Latest known live state; key nodes bound via data-state-bound reflect it.
  const stateSnapshot = { benchmarkRunning: false, recordingOn: false, recordingTarget: '', recordingScreen: '', recordingPrimary: false, timelapseOn: false, stepsOn: false, replayOn: false, gameRunning: false, micMuted: false, speakerMuted: false, obsRecording: false, obsStreaming: false, obsScene: '', obsMutes: {}, remoteConnected: false, remoteActive: false, sbGlobals: {}, sdkStates: {}, sdkStateMeta: {}, scriptStates: {}, discordMuted: false, discordDeafened: false, discordCameraOn: false, discordScreenOn: false, mediaPlaying: false, mediaSource: '', haStates: {}, timers: {}, masterVolume: NaN, discordInputVolume: NaN, discordOutputVolume: NaN, sonarState: null, lightsOn: false, outputDevice: '' };

  // Whether a key on any Deck shows one of these live states, in view or not.
  function usesState(sources) {
    const all = readStore();
    return Object.keys(all).some((id) => window.DeckStore.isInstanceKey(id) && window.DeckModel.deckUsesState(all[id], sources));
  }

  // Current live value for a slider's target from the state snapshot (0–100),
  // or null when the target has NO live feed (per-app/Spotify/OBS volumes
  // aren't broadcast) — null means "leave the fader where the user put it"
  // instead of faking a value and snapping their drag back.
  function sliderLiveValue(slider) {
    const sonarChannel = window.SonarModel.faderChannelOf(slider.target);
    if (sonarChannel) return window.SonarModel.channelVolumeOf(stateSnapshot.sonarState, sonarChannel);
    switch (slider.target) {
      case 'volume':        return Number.isFinite(stateSnapshot.masterVolume) ? stateSnapshot.masterVolume : null;
      case 'haLight': {
        const entry = slider.entity && stateSnapshot.haStates ? stateSnapshot.haStates[slider.entity] : null;
        if (!entry) return null;
        if (typeof entry.brightness === 'number') return Math.round((entry.brightness / 255) * 100);
        return entry.state === 'on' ? 100 : 0;
      }
      case 'discordInput':  return Number.isFinite(stateSnapshot.discordInputVolume) ? stateSnapshot.discordInputVolume : null;
      case 'discordOutput': return Number.isFinite(stateSnapshot.discordOutputVolume) ? Math.min(100, stateSnapshot.discordOutputVolume) : null;
      default: return null;   // appVolume / spotifyVolume / obsInput: write-only targets
    }
  }

  /** The steps of a key that run at this press, or null when the PC cannot tell what one of them waits on. */
  async function heldSteps(steps) {
    const { whenSources, stepsNow } = window.DeckTriggerSteps;
    const sources = whenSources(steps);
    if (!sources.length) return steps;
    try {
      const res = await fetch((typeof SERVER === 'string' ? SERVER : '') + '/deck/states-now?of=' + sources.join(','), { cache: 'no-store', signal: AbortSignal.timeout(HELD_DEADLINE_MS) });
      return stepsNow(steps, (await res.json()).states || {});
    } catch (err) {
      console.warn('[deck] what the key waits on was not read:', err?.message);
      return null;
    }
  }

  window.DeckLiveState = { stateSnapshot, usesState, sliderLiveValue, heldSteps };
})();
