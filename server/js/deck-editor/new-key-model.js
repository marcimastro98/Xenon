// What a new Deck key starts from: the first choices offered, and the name, icon and missing part of
// a key from what it does. No page in here; the window is js/deck-editor/new-key.js.
'use strict';

(() => {
  // What people put on a Deck first. An entry with everything set makes the key at once.
  const FIRST = [
    { type: 'openApp' }, { type: 'openUrl' }, { type: 'hotkey' },
    { type: 'media', params: { cmd: 'playpause' }, labelKey: 'deck_opt_playpause' },
    { type: 'micMute', params: { mode: 'toggle' } },
    { type: 'screenshot', params: { target: 'screen', mode: 'take' } },
    { kind: 'folder', labelKey: 'deck_edit_kind_folder', icon: 'folder' },
    { kind: 'slider', labelKey: 'deck_edit_kind_slider', icon: 'volUp' },
  ];
  // Keys that show something live, ready to place. The home is not here: it starts from the device.
  const LIVE = ['music', 'pc', 'clock', 'weather', 'agenda', 'timer', 'discord', 'obs', 'claude'];
  const LIVE_FIRST = ['music', 'pc', 'weather'];

  /** The key for a live card: its size, its icon, and what a tap does when it has a natural one. */
  function liveKey(id, t) {
    const { icon, size: [w, h], does } = window.DeckLiveCardsModel.CARDS[id];
    return { kind: 'action', title: t('deck_show_' + id).slice(0, 40), icon: { type: 'builtin', value: icon }, show: id, w, h, triggers: does ? { tap: { ...does } } : {} };
  }

  // The icon a new key starts with: its action's, or its category's.
  const ICONS = {
    openApp: 'computer', openStoreApp: 'computer', openFile: 'folder', openUrl: 'globe', openAppLink: 'arrowRight', launchSteamGame: 'gamepad',
    hotkey: 'keyboard', typeText: 'keyboard', lockWorkstation: 'lock', closeApp: 'close', powerMode: 'power', dnd: 'moon',
    media: 'play', micMute: 'mic', appMixer: 'headset', audioDevice: 'headset', audioDeviceToggle: 'headset',
    screenshot: 'screenshot', record: 'record', replay: 'replay', timelapse: 'timelapse', gallery: 'image',
    obsScene: 'video', discordMute: 'mic', discordDeafen: 'headset', discordJoin: 'headset', homeCamera: 'camera',
    dashboardPage: 'arrowRight', showDesktop: 'computer', gameMode: 'gamepad', phoneCall: 'phone', phoneMessage: 'chat',
  };
  const GROUP_ICONS = {
    launch: 'computer', system: 'settings', xenon: 'home', media: 'play', audio: 'volUp', soundboard: 'music', timer: 'timelapse',
    vitals: 'heart', capture: 'camera', screen: 'computer', perf: 'gauge', phone: 'phone', ai: 'star', claude: 'chat',
    lighting: 'brightness', obs: 'broadcast', stream: 'broadcast', streamerbot: 'bolt', discord: 'chat', spotify: 'music',
    homeassistant: 'home', chroma: 'brightness', wavelink: 'volUp', sonar: 'headset', voicemeeter: 'volUp', remote: 'computer', sdk: 'star',
  };
  const MEDIA_ICONS = { next: 'next', previous: 'prev' };
  // Free text these actions cannot do without; every other text field may stay empty.
  const NEEDS_TEXT = new Set(['timerStart:minutes', 'spotifyPlaylist', 'spotifyPlayUri', 'twitchTitle', 'hotkey', 'typeText', 'launchSteamGame', 'openAppLink', 'phoneCall', 'phoneMessage', 'claudeAsk', 'twitchChat', 'sbSendMessage', 'haCallService']);
  // Where in Settings a service is set up.
  const SETUP_IN = {
    obs: 'streaming', stream: 'streaming', streamerbot: 'streaming', discord: 'streaming', spotify: 'streaming',
    homeassistant: 'smarthome', lighting: 'lighting', chroma: 'lighting', remote: 'remote', wavelink: 'streaming', sonar: 'streaming', voicemeeter: 'streaming',
  };
  // A slider that moves something of its own choosing has to be told which: the whole editor asks.
  const SLIDER_ASKS = new Set(['appVolume', 'haLight', 'obsInput']);
  const FREE_KINDS = new Set(['select', 'hidden', 'color', 'captureScreen']);

  /** The name a key gets from what it does, when nobody typed one. */
  function autoTitle(spec, params, picked, t) {
    if (picked) return picked;
    if (spec.type === 'openUrl') {
      try { return new URL(/^\w+:/.test(params.url) ? params.url : 'https://' + params.url).hostname.replace(/^www\./, ''); } catch { /* not an address yet */ }
    }
    if (spec.type === 'openAppLink') {
      const app = /^\s*([a-z][a-z0-9+.-]+):/i.exec(params.link || '')?.[1];
      if (app) return app[0].toUpperCase() + app.slice(1);
    }
    if (spec.type === 'hotkey' && params.keys) return params.keys;
    if (spec.type === 'media' && params.cmd) return t('deck_opt_' + params.cmd);
    if ((spec.type === 'openApp' || spec.type === 'openFile') && params.path) return String(params.path).split(/[\\/]/).pop().replace(/\.\w+$/, '');
    return t(spec.labelKey);
  }

  function autoIcon(spec, params, appIcon) {
    if (appIcon) return { type: 'image', value: appIcon, fit: 'contain' };
    const value = (spec.type === 'media' && MEDIA_ICONS[params.cmd]) || ICONS[spec.type] || GROUP_ICONS[spec.group] || 'star';
    return { type: 'builtin', value };
  }

  /** The name of the first thing still missing, or ''. */
  function missingParam(spec, params) {
    const miss = spec.params.find((p) => !p.optional && !FREE_KINDS.has(p.kind)
      && (p.kind !== 'text' || NEEDS_TEXT.has(spec.type) || NEEDS_TEXT.has(spec.type + ':' + p.name)) && !String(params[p.name] || '').trim());
    if (miss) return miss.name;
    const level = spec.params.some((p) => p.name === 'value' && p.optional);
    return level && params.mode === 'set' && !String(params.value || '').trim() ? 'value' : '';
  }

  window.DeckNewKeyModel = { FIRST, LIVE, LIVE_FIRST, liveKey, SETUP_IN, SLIDER_ASKS, autoTitle, autoIcon, missingParam };
})();
