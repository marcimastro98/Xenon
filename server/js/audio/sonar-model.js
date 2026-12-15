'use strict';
// What the Sonar tile and the Sonar row in Settings make of the `sonar` stream
// (server/audio/sonar-shape.js): which state to say, which faders to draw and the
// actions a fader, a mute, the chat mix or the mode sends. Pure, so the rules are
// tested without a DOM; sonar-widget.js and sonar-settings.js only draw.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SonarModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
  // Sonar's channels in the order its own mixer shows them. The master is drawn
  // apart, under them, as the Wave Link tile draws its mix level.
  const CHANNELS = Object.freeze(['game', 'chatRender', 'media', 'aux', 'chatCapture']);
  const MIXES = Object.freeze(['monitoring', 'streaming']);
  const MODES = Object.freeze(['classic', 'stream']);

  // What is said for each state, by key (server/js/i18n/<lang>.js).
  const MESSAGE_KEYS = Object.freeze({
    loading: 'sonar_state_loading',
    off: 'sonar_state_off',
    missing: 'sonar_state_missing',
    gg: 'sonar_state_gg',
    sonar: 'sonar_state_sonar',
    unavailable: 'sonar_state_unavailable',
    notApplied: 'sonar_state_not_applied',
  });

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /**
   * The state to show: loading (nothing heard yet), off (the switch in Settings),
   * missing (no SteelSeries GG on this computer), gg (GG is not running), sonar
   * (Sonar is off in GG), unavailable (it did not answer), or connected, with
   * `notApplied` when Sonar answered a change without making it.
   * @param {any} state the stream or GET /api/sonar/state; null before the first answer
   * @returns {{ kind: string, notApplied: boolean }}
   */
  function statusOf(state) {
    if (!isObject(state)) return { kind: 'loading', notApplied: false };
    if (state.enabled !== true) return { kind: state.installed === false ? 'missing' : 'off', notApplied: false };
    if (state.connected === true) return { kind: 'connected', notApplied: state.error === 'sonar_not_applied' };
    if (state.error === 'sonar_gg_missing') return { kind: 'missing', notApplied: false };
    if (state.error === 'sonar_gg_not_running') return { kind: 'gg', notApplied: false };
    if (state.error === 'sonar_not_running') return { kind: 'sonar', notApplied: false };
    if (state.installed === false) return { kind: 'missing', notApplied: false };
    return { kind: 'unavailable', notApplied: false };
  }

  // The words for a state other than connected, '' for connected.
  function messageKey(kind) {
    return MESSAGE_KEYS[kind] || '';
  }

  // SteelSeries' own page for Sonar, where GG is downloaded.
  const GG_PAGE = 'https://steelseries.com/gg/sonar';
  // The one step a state leaves to the person, as a button under its words: turning the
  // switch on in Settings, or getting GG. The others wait on GG or Sonar themselves.
  const STATE_STEPS = Object.freeze({ off: { step: 'settings', key: 'sonar_open_settings' }, missing: { step: 'gg', key: 'sonar_get_gg' } });
  function stepOf(kind) {
    return STATE_STEPS[kind] || null;
  }

  // Sonar's mode as the stream names it, or '' when not connected.
  function modeOf(state) {
    return isObject(state) && MODES.includes(state.mode) ? state.mode : '';
  }

  // The mix the faders edit. Only stream mode has two; classic has none to name.
  function mixOf(state, picked) {
    if (modeOf(state) !== 'stream') return '';
    return MIXES.includes(picked) ? picked : 'monitoring';
  }

  function channelOf(raw) {
    if (!isObject(raw) || typeof raw.id !== 'string') return null;
    const volume = Number.isFinite(raw.volume) ? Math.max(0, Math.min(100, Math.round(raw.volume))) : 0;
    return { id: raw.id, volume, muted: raw.muted === true };
  }

  /**
   * The faders for the mix on screen: the channels Sonar reported, in its order,
   * and the master apart (null when Sonar did not report one).
   * @returns {{ channels: { id: string, volume: number, muted: boolean }[], master: { id: string, volume: number, muted: boolean } | null }}
   */
  function fadersOf(state, picked) {
    const mix = mixOf(state, picked);
    const source = mix && isObject(state.mixes) ? state.mixes[mix] : state?.channels;
    const list = (Array.isArray(source) ? source : []).map(channelOf).filter(Boolean);
    const byId = new Map(list.map((c) => [c.id, c]));
    return { channels: CHANNELS.map((id) => byId.get(id)).filter(Boolean), master: byId.get('master') || null };
  }

  // The balance Sonar reports, -100 (all game) to 100 (all chat), whether or not it can be changed now.
  function chatMixBalanceOf(state) {
    const b = isObject(state?.chatMix) ? state.chatMix.balance : null;
    return Number.isFinite(b) ? Math.max(-100, Math.min(100, Math.round(b))) : 0;
  }

  // The chat mix, or null while Sonar cannot change it.
  function chatMixOf(state) {
    return state?.chatMix?.available === true ? chatMixBalanceOf(state) : null;
  }

  // Why Sonar does not offer the chat mix, by key; '' while it does. SteelSeries' own
  // help names one cause: Game and Chat on different playback devices. Every other
  // state (GG 125 also says "noDeviceSelected" in streamer mode) gets the plain words.
  const CHAT_MIX_REASONS = Object.freeze({ differentDeviceSelected: 'sonar_chatmix_different' });
  function chatMixReasonKey(state) {
    if (chatMixOf(state) !== null) return '';
    const said = state?.chatMix?.state;
    return typeof said === 'string' && Object.hasOwn(CHAT_MIX_REASONS, said) ? CHAT_MIX_REASONS[said] : 'sonar_chatmix_not_offered';
  }

  // The actions the tile sends to /actions/run, checked again there.
  const withMix = (action, mix) => (mix ? { ...action, mix } : action);
  function volumeAction(channel, value, mix) {
    return withMix({ type: 'sonarVolume', channel, value: String(Math.round(value)) }, mix);
  }
  function muteAction(channel, mix) {
    return withMix({ type: 'sonarMute', channel, mode: 'toggle' }, mix);
  }
  function chatMixAction(value) {
    return { type: 'sonarChatMix', value: String(Math.round(value)) };
  }
  function modeAction(mode) {
    return { type: 'sonarMode', mode: MODES.includes(mode) ? mode : 'toggle' };
  }

  // The Sonar channel each Deck fader target moves (deck-model.js SLIDER_TARGETS), in the mix
  // the person hears; null for any other target.
  const FADER_CHANNELS = Object.freeze({ sonarMaster: 'master', sonarGame: 'game', sonarChat: 'chatRender', sonarMedia: 'media', sonarAux: 'aux', sonarMic: 'chatCapture' });
  function faderChannelOf(target) {
    return Object.hasOwn(FADER_CHANNELS, target) ? FADER_CHANNELS[target] : null;
  }

  // A channel's volume (0–100) in a stream state, in the mix a Deck fader moves (the channels
  // listed are the personal mix in Streamer mode too). Null when Sonar is not connected or does
  // not list it, so the fader stays where it was instead of showing a value Sonar never gave.
  function channelVolumeOf(state, channel) {
    if (state?.connected !== true || !Array.isArray(state.channels)) return null;
    const found = state.channels.find((c) => c?.id === channel);
    return found && Number.isFinite(found.volume) ? found.volume : null;
  }

  return {
    CHANNELS, MIXES, MODES, GG_PAGE, faderChannelOf, channelVolumeOf, statusOf, messageKey, stepOf, modeOf, mixOf, fadersOf, chatMixOf, chatMixBalanceOf, chatMixReasonKey,
    volumeAction, muteAction, chatMixAction, modeAction,
  };
});
