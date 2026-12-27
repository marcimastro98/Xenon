'use strict';
// Typed-action catalog (metadata only) + validator, shared by the Deck editor (browser,
// window.DeckActions) and the server action registry (require). No DOM, no execution here.
// param.kind: 'text' | 'path' | 'url' | 'color' | 'select' (carries `options`) | 'hidden' (no control:
// another param's picker sets it) | the name of an editor picker ('audioApp', 'obsScene', 'wlChannel', ...).

const ACTION_CATALOG = [
  { type: 'openApp',  group: 'launch', labelKey: 'deck_act_openApp',  params: [{ name: 'path', kind: 'path' }, { name: 'args', kind: 'text', optional: true, maxLen: 500, labelKey: 'deck_param_app_args' }] },
  { type: 'openFile', group: 'launch', labelKey: 'deck_act_openFile', params: [{ name: 'path', kind: 'path' }] },
  { type: 'runScript', group: 'launch', labelKey: 'deck_act_runScript', params: [{ name: 'path', kind: 'path' }, { name: 'window', kind: 'select', options: ['visible', 'hidden'] }] },
  { type: 'openStoreApp', group: 'launch', requires: 'powershell', labelKey: 'deck_act_openStoreApp', params: [{ name: 'appId', kind: 'storeApp' }] },
  // Launch a Steam game by its numeric AppID via the steam://rungameid/<id> deep
  // link (the canonical launcher route — goes through the Steam client/overlay,
  // unlike a raw steam.exe -applaunch, which openApp can't pass args to anyway).
  // The id is validated to digits-only in the server registry before use.
  { type: 'launchSteamGame', group: 'launch', labelKey: 'deck_act_launchSteamGame', params: [{ name: 'gameId', kind: 'text' }] },
  { type: 'openUrl',  group: 'launch', labelKey: 'deck_act_openUrl',  params: [{ name: 'url',  kind: 'url'  }] },
  // `keys`, not `powershell`: sending a combo is a CAPABILITY, and since v4.11.0
  // it exists on macOS (helper `keys`) and on X11/ydotool Linux too. Spelling it
  // `powershell` hid a working key on two platforms — the exact trap the
  // collector-seam rule warns about.
  { type: 'hotkey',   group: 'system', requires: 'keys', labelKey: 'deck_act_hotkey',   params: [{ name: 'keys', kind: 'text' }] },
  // Type a literal snippet into the app the user was last using (same focus
  // machinery as hotkey; KEYEVENTF_UNICODE so any character/emoji works).
  { type: 'typeText', group: 'system', requires: 'powershell', labelKey: 'deck_act_typeText', params: [{ name: 'text', kind: 'text' }] },
  // The paired phone. `requires: 'phone'` names a CAPABILITY — "is there a
  // phone this machine can dial through" — rather than an OS by proxy, so the
  // key disappears where the answer is no instead of failing when pressed.
  { type: 'phoneCall', group: 'phone', requires: 'phone', labelKey: 'deck_act_phoneCall', params: [{ name: 'number', kind: 'text', maxLen: 40 }] },
  { type: 'phoneMessage', group: 'phone', requires: 'phone', labelKey: 'deck_act_phoneMessage', params: [{ name: 'number', kind: 'text', maxLen: 40 }, { name: 'text', kind: 'text', maxLen: 1000 }] },
  { type: 'lockWorkstation', group: 'system', labelKey: 'deck_act_lockWorkstation', params: [] },
  // Turn the dashboard to one of its own pages: a page id, or next / prev / back.
  // Runs in the browser that pressed the key (deck.js) so only THAT screen turns;
  // a surface with no pager (the Virtual Deck window) falls through to the server
  // registry, which relays it to every dashboard like a global page shortcut.
  { type: 'dashboardPage', group: 'xenon', labelKey: 'deck_act_dashboardPage', params: [{ name: 'page', kind: 'dashboardPage', maxLen: 64 }] },
  // A named on/off the Deck itself owns (the same map /state/set writes): keys
  // bound to it light up on every screen, so one key can switch another, and
  // keys sharing a name with different values work as a radio group.
  { type: 'deckState', group: 'xenon', labelKey: 'deck_act_deckState', params: [{ name: 'name', kind: 'text', maxLen: 64, labelKey: 'deck_param_state_name' }, { name: 'mode', kind: 'select', options: ['toggle', 'set', 'clear'] }, { name: 'value', kind: 'text', optional: true, maxLen: 200, labelKey: 'deck_param_state_value' }] },
  { type: 'webhook',  group: 'launch', labelKey: 'deck_act_webhook',  params: [{ name: 'url', kind: 'url' }, { name: 'method', kind: 'select', options: ['GET', 'POST'] }, { name: 'body', kind: 'text' }] },
  { type: 'media',    group: 'media',  requires: 'media', labelKey: 'deck_act_media',    params: [{ name: 'cmd',  kind: 'select', options: ['playpause', 'next', 'previous'] }] },
  // SDK-only absolute timeline seek. A separate hidden type keeps the Deck
  // editor's ordinary transport control free of a position field while still
  // routing widget actions and manifest macros through this shared validator.
  { type: 'mediaSeek', group: 'media', requires: 'media', hidden: true, labelKey: 'deck_act_mediaSeek', params: [{ name: 'position', kind: 'text', maxLen: 32 }] },
  // Soundboard: its own picker category since sound packs made it a full
  // feature (v4.5.3). Group is picker taxonomy only — the action TYPE strings
  // are unchanged, so existing keys and shared profiles keep working.
  { type: 'playSound', group: 'soundboard', labelKey: 'deck_act_playSound', params: [{ name: 'file', kind: 'sound' }, { name: 'mode', kind: 'select', options: ['play', 'toggle', 'stop'] }, { name: 'volume', kind: 'text', optional: true }] },
  { type: 'soundStopAll', group: 'soundboard', labelKey: 'deck_act_soundStopAll', params: [] },
  // Countdown timers — the same list the Timers tile shows, addressed by label.
  // timerStart creates (or restarts) a timer; toggle pauses/resumes; cancel removes.
  { type: 'timerStart',  group: 'timer', labelKey: 'deck_act_timerStart',  params: [{ name: 'label', kind: 'text' }, { name: 'minutes', kind: 'text' }] },
  // A stopwatch, started by name. Pausing and cancelling need no second action:
  // timerToggle and timerCancel already work by label and a stopwatch keeps the
  // same clock underneath, so the key you bind to stop one is the one you
  // already have.
  { type: 'stopwatchStart', group: 'timer', labelKey: 'deck_act_stopwatchStart', params: [{ name: 'label', kind: 'text' }, { name: 'everyMinutes', kind: 'text', optional: true, labelKey: 'deck_param_every_minutes' }] },
  { type: 'timerToggle', group: 'timer', labelKey: 'deck_act_timerToggle', params: [{ name: 'label', kind: 'text' }] },
  { type: 'timerCancel', group: 'timer', labelKey: 'deck_act_timerCancel', params: [{ name: 'label', kind: 'text' }] },
  // Vitals: mark a meter done from a key. The server writes it with the same
  // math as a tap on the bar or telling Bit (js/vitals/vitals-core.js refillPatch).
  { type: 'vitalsRefill', group: 'vitals', labelKey: 'deck_act_vitalsRefill', params: [{ name: 'vital', kind: 'select', options: ['hydration', 'energy', 'stamina', 'focus', 'posture', 'all'], strict: true,
    optionKeys: { hydration: 'vitals_hydration', energy: 'vitals_energy', stamina: 'vitals_stamina', focus: 'vitals_focus', posture: 'vitals_posture' } }] },
  { type: 'micMute',  group: 'audio',  labelKey: 'deck_act_micMute',  params: [{ name: 'mode', kind: 'select', options: ['toggle', 'mute', 'unmute'] }] },
  // 'set' (+ value 0–100) is appended LAST: options[0] stays the legacy default.
  { type: 'volume',   group: 'audio',  labelKey: 'deck_act_volume',   params: [{ name: 'mode', kind: 'select', options: ['mute', 'up', 'down', 'set'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'appVolume', group: 'audio', requires: 'appAudio', labelKey: 'deck_act_appVolume', params: [{ name: 'app', kind: 'audioApp' }, { name: 'mode', kind: 'select', options: ['up', 'down', 'set'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'appMute',   group: 'audio', requires: 'appAudio', labelKey: 'deck_act_appMute',   params: [{ name: 'app', kind: 'audioApp' }, { name: 'mode', kind: 'select', options: ['toggle', 'mute', 'unmute'] }] },
  { type: 'appMixer',  group: 'audio', requires: 'appAudio', labelKey: 'deck_act_appMixer',  params: [] },
  // The device is PICKED, never typed. What the server needs is the output
  // device's id from the live enumeration — an opaque SoundVolumeView
  // command-line id, not anything a person would call their speakers — and it
  // refuses everything else, deliberately: that same id namespace also names
  // microphones, so accepting an unmatched string would hand out "change the
  // default mic" along with "change the speakers".
  //
  // This was a `text` field until 4.11.10, which made it a field nobody could
  // fill in: asked on Discord after trying the Sound control panel name, the
  // sound-processor name ("NVIDIA HD Audio", "Realtek HD Audio"), both, and the
  // PowerShell device names — every one of them an `unknown_device`, because
  // none of them is an id. `requires` hides the key where there is no audio
  // control to enumerate with, rather than offering one that always fails.
  { type: 'audioDevice', group: 'audio', requires: 'soundVolumeView', labelKey: 'deck_act_audioDevice', params: [{ name: 'device', kind: 'audioDevice' }] },
  // One key that flips between two outputs: speakers and headphones, a monitor
  // and a DAC. Asked for on Discord by someone doing it with a shell script,
  // SwitchAudioSource and a curl to /state/set for the icon. Same picker and
  // the same live-list check as the key above; the key's state follows which
  // output is really active (deck-model 'outputDevice'), so its second face
  // is right even when the output is changed from the OS instead.
  // An ordered list of outputs: the key lands on the first one connected right
  // now (headphones when they are on, speakers otherwise). Same picker and live
  // check; the third choice is optional. Its face lights while the first choice
  // is the output in use.
  { type: 'audioDeviceFirst', group: 'audio', requires: 'soundVolumeView', labelKey: 'deck_act_audioDeviceFirst', params: [{ name: 'device1', kind: 'audioDevice' }, { name: 'device2', kind: 'audioDevice' }, { name: 'device3', kind: 'audioDevice', optional: true }] },
  { type: 'audioDeviceToggle', group: 'audio', requires: 'soundVolumeView', labelKey: 'deck_act_audioDeviceToggle', params: [{ name: 'deviceA', kind: 'audioDevice' }, { name: 'deviceB', kind: 'audioDevice' }] },
  { type: 'obsScene',  group: 'obs', labelKey: 'deck_act_obsScene',  params: [{ name: 'scene',  kind: 'obsScene' }] },
  { type: 'obsSceneNext', group: 'obs', labelKey: 'deck_act_obsSceneNext', params: [] },
  { type: 'obsRecord', group: 'obs', labelKey: 'deck_act_obsRecord', params: [{ name: 'mode', kind: 'select', options: ['toggle', 'start', 'stop'] }] },
  { type: 'obsStream', group: 'obs', labelKey: 'deck_act_obsStream', params: [{ name: 'mode', kind: 'select', options: ['toggle', 'start', 'stop'] }] },
  { type: 'obsMute',   group: 'obs', labelKey: 'deck_act_obsMute',   params: [{ name: 'source', kind: 'obsSource' }, { name: 'mode', kind: 'select', options: ['toggle', 'mute', 'unmute'] }] },
  { type: 'obsInputVolume', group: 'obs', labelKey: 'deck_act_obsInputVolume', params: [{ name: 'source', kind: 'obsSource' }, { name: 'value', kind: 'text' }] },
  { type: 'twitchClip',   group: 'stream', labelKey: 'deck_act_twitchClip',   params: [] },
  { type: 'twitchMarker', group: 'stream', labelKey: 'deck_act_twitchMarker', params: [{ name: 'description', kind: 'text' }] },
  { type: 'twitchAd',     group: 'stream', labelKey: 'deck_act_twitchAd',     params: [{ name: 'length', kind: 'select', options: ['30', '60', '90', '120', '150', '180'] }] },
  { type: 'twitchTitle',  group: 'stream', labelKey: 'deck_act_twitchTitle',  params: [{ name: 'title', kind: 'text' }] },
  { type: 'twitchGame',   group: 'stream', labelKey: 'deck_act_twitchGame',   params: [{ name: 'game', kind: 'text' }] },
  { type: 'twitchChat',   group: 'stream', labelKey: 'deck_act_twitchChat',   params: [{ name: 'message', kind: 'text' }] },
  { type: 'twitchShoutout', group: 'stream', labelKey: 'deck_act_twitchShoutout', params: [{ name: 'login', kind: 'text' }] },
  { type: 'twitchChatMode', group: 'stream', labelKey: 'deck_act_twitchChatMode', params: [{ name: 'mode', kind: 'select', options: ['emoteonly', 'followers', 'subscribers', 'slow', 'off'] }] },
  { type: 'ytBroadcast',  group: 'stream', labelKey: 'deck_act_ytBroadcast',  params: [{ name: 'mode', kind: 'select', options: ['toggle', 'start', 'stop'] }] },
  { type: 'sbDoAction', group: 'streamerbot', labelKey: 'deck_act_sbDoAction', params: [{ name: 'action', kind: 'sbAction' }, { name: 'args', kind: 'text' }] },
  { type: 'sbSendMessage', group: 'streamerbot', labelKey: 'deck_act_sbSendMessage', params: [{ name: 'platform', kind: 'select', options: ['twitch', 'youtube', 'kick', 'trovo'] }, { name: 'message', kind: 'text' }, { name: 'sendAs', kind: 'select', options: ['bot', 'broadcaster'] }] },
  { type: 'sbCodeTrigger', group: 'streamerbot', labelKey: 'deck_act_sbCodeTrigger', params: [{ name: 'trigger', kind: 'sbCodeTrigger' }, { name: 'args', kind: 'text' }] },
  { type: 'discordMute',        group: 'discord', labelKey: 'deck_act_discordMute',        params: [{ name: 'mode', kind: 'select', options: ['toggle', 'mute', 'unmute'] }] },
  { type: 'discordDeafen',      group: 'discord', labelKey: 'deck_act_discordDeafen',      params: [{ name: 'mode', kind: 'select', options: ['toggle', 'deafen', 'undeafen'] }] },
  { type: 'discordPtt',         group: 'discord', labelKey: 'deck_act_discordPtt',         params: [{ name: 'mode', kind: 'select', options: ['toggle', 'ptt', 'vad'] }] },
  { type: 'discordCamera',      group: 'discord', labelKey: 'deck_act_discordCamera',      params: [] },
  { type: 'discordScreen',      group: 'discord', labelKey: 'deck_act_discordScreen',      params: [] },
  { type: 'discordJoin',        group: 'discord', labelKey: 'deck_act_discordJoin',        params: [{ name: 'channel', kind: 'discordChannel' }] },
  { type: 'discordLeave',       group: 'discord', labelKey: 'deck_act_discordLeave',       params: [] },
  { type: 'discordInputVol',    group: 'discord', labelKey: 'deck_act_discordInputVol',    params: [{ name: 'mode', kind: 'select', options: ['up', 'down', 'set'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'discordOutputVol',   group: 'discord', labelKey: 'deck_act_discordOutputVol',   params: [{ name: 'mode', kind: 'select', options: ['up', 'down', 'set'] }, { name: 'value', kind: 'text', optional: true }] },
  // Per-user LOCAL playback for someone in your voice channel — Discord's own
  // right-click volume slider and local mute, reachable without alt-tabbing.
  // Hidden like mediaSeek: a user id means something only while that person is here, and discordDevice's id only on this PC.
  { type: 'discordUserVol',  group: 'discord', hidden: true, labelKey: 'deck_act_discordUserVol',  params: [{ name: 'user', kind: 'text', maxLen: 25 }, { name: 'mode', kind: 'select', options: ['up', 'down', 'set'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'discordDevice', group: 'discord', hidden: true, labelKey: 'deck_act_discordDevice', params: [{ name: 'side', kind: 'select', options: ['input', 'output'] }, { name: 'device', kind: 'text', maxLen: 200 }] },
  { type: 'discordUserMute', group: 'discord', hidden: true, labelKey: 'deck_act_discordUserMute', params: [{ name: 'user', kind: 'text', maxLen: 25 }, { name: 'mode', kind: 'select', options: ['toggle', 'mute', 'unmute'] }] },
  // Show one conversation in the Discord app. SDK-only (hidden): a mirrored message carries the channel id.
  { type: 'discordOpenChat', group: 'discord', hidden: true, labelKey: 'deck_act_discordOpenChat', params: [{ name: 'channel', kind: 'text', maxLen: 25 }] },
  { type: 'discordAudioToggle', group: 'discord', labelKey: 'deck_act_discordAudioToggle', params: [{ name: 'feature', kind: 'select', options: ['noise_suppression', 'echo_cancellation', 'automatic_gain_control', 'qos'] }] },
  { type: 'discordSoundboard',  group: 'discord', labelKey: 'deck_act_discordSoundboard',  params: [{ name: 'sound', kind: 'discordSound' }] },
  { type: 'spotifyPlay',     group: 'spotify', labelKey: 'deck_act_spotifyPlay',     params: [{ name: 'mode', kind: 'select', options: ['toggle', 'play', 'pause'] }] },
  { type: 'spotifyNext',     group: 'spotify', labelKey: 'deck_act_spotifyNext',     params: [] },
  { type: 'spotifyPrev',     group: 'spotify', labelKey: 'deck_act_spotifyPrev',     params: [] },
  { type: 'spotifySave',     group: 'spotify', labelKey: 'deck_act_spotifySave',     params: [] },
  { type: 'spotifyLike',     group: 'spotify', labelKey: 'deck_act_spotifyLike',     params: [{ name: 'mode', kind: 'select', options: ['toggle', 'like', 'unlike'] }] },
  { type: 'spotifyShuffle',  group: 'spotify', labelKey: 'deck_act_spotifyShuffle',  params: [{ name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'spotifyRepeat',   group: 'spotify', labelKey: 'deck_act_spotifyRepeat',   params: [{ name: 'mode', kind: 'select', options: ['toggle', 'off', 'context', 'track'] }] },
  { type: 'spotifyVolume',   group: 'spotify', labelKey: 'deck_act_spotifyVolume',   params: [{ name: 'mode', kind: 'select', options: ['up', 'down', 'set'] }, { name: 'value', kind: 'text' }] },
  { type: 'spotifySeek',     group: 'spotify', labelKey: 'deck_act_spotifySeek',     params: [{ name: 'value', kind: 'text' }] },
  { type: 'spotifyPlaylist', group: 'spotify', labelKey: 'deck_act_spotifyPlaylist', params: [{ name: 'playlist', kind: 'text' }] },
  { type: 'spotifyPlayUri',  group: 'spotify', labelKey: 'deck_act_spotifyPlayUri',  params: [{ name: 'uri', kind: 'text' }, { name: 'contextUri', kind: 'text', optional: true, labelKey: 'deck_param_context_uri' }] },
  { type: 'spotifyDevice',   group: 'spotify', labelKey: 'deck_act_spotifyDevice',   params: [{ name: 'device', kind: 'text' }] },
  { type: 'haToggle',      group: 'homeassistant', labelKey: 'deck_act_haToggle',      params: [{ name: 'entity', kind: 'haEntity' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'haLight',       group: 'homeassistant', labelKey: 'deck_act_haLight',       params: [{ name: 'entity', kind: 'haEntity', domain: 'light' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off', 'brighter', 'dimmer', 'brightness', 'kelvin'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'haMedia',       group: 'homeassistant', labelKey: 'deck_act_haMedia',       params: [{ name: 'entity', kind: 'haEntity', domain: 'media_player' }, { name: 'cmd', kind: 'select', strict: true, options: ['playpause', 'next', 'previous', 'stop', 'volume_up', 'volume_down', 'mute', 'unmute', 'volume_set', 'on', 'off', 'source', 'sound_mode', 'seek', 'shuffle', 'repeat'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'haCover',       group: 'homeassistant', labelKey: 'deck_act_haCover',       params: [{ name: 'entity', kind: 'haEntity', domain: 'cover' }, { name: 'cmd', kind: 'select', options: ['open', 'close', 'stop', 'toggle', 'position'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'haClimate',     group: 'homeassistant', labelKey: 'deck_act_haClimate',     params: [{ name: 'entity', kind: 'haEntity', domain: 'climate' }, { name: 'mode', kind: 'select', strict: true, options: ['off', 'heat', 'cool', 'auto', 'dry', 'fan_only', 'heat_cool', 'temperature', 'range', 'fan_mode', 'swing_mode', 'preset', 'humidity'] }, { name: 'value', kind: 'text', optional: true }] },
  { type: 'haFan',         group: 'homeassistant', labelKey: 'deck_act_haFan',         params: [{ name: 'entity', kind: 'haEntity', domain: 'fan' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'haVacuum',      group: 'homeassistant', labelKey: 'deck_act_haVacuum',      params: [{ name: 'entity', kind: 'haEntity', domain: 'vacuum' }, { name: 'cmd', kind: 'select', options: ['start', 'pause', 'stop', 'return', 'locate'] }] },
  { type: 'haLock',        group: 'homeassistant', labelKey: 'deck_act_haLock',        params: [{ name: 'entity', kind: 'haEntity', domain: 'lock' }, { name: 'mode', kind: 'select', options: ['lock', 'unlock'] }] },
  { type: 'haAlarm',       group: 'homeassistant', labelKey: 'deck_act_haAlarm',       params: [{ name: 'entity', kind: 'haEntity', domain: 'alarm_control_panel' }, { name: 'mode', kind: 'select', options: ['disarm', 'arm_home', 'arm_away', 'arm_night'] }, { name: 'code', kind: 'text' }] },
  { type: 'haScene',       group: 'homeassistant', labelKey: 'deck_act_haScene',       params: [{ name: 'entity', kind: 'haEntity', domain: 'scene' }] },
  { type: 'haScript',      group: 'homeassistant', labelKey: 'deck_act_haScript',      params: [{ name: 'entity', kind: 'haEntity', domain: 'script' }] },
  { type: 'haButton',      group: 'homeassistant', labelKey: 'deck_act_haButton',      params: [{ name: 'entity', kind: 'haEntity', domain: 'button' }] },
  { type: 'haCallService', group: 'homeassistant', labelKey: 'deck_act_haCallService', params: [{ name: 'service', kind: 'text' }, { name: 'entity', kind: 'text' }, { name: 'data', kind: 'text' }] },
  { type: 'windowMove',    group: 'system', requires: 'powershell', labelKey: 'deck_act_windowMove', params: [{ name: 'dir', kind: 'select', options: ['next-monitor', 'prev-monitor', 'left', 'right', 'maximize', 'minimize', 'center'] }] },
  { type: 'closeApp',      group: 'system', requires: 'appWindows', labelKey: 'deck_act_closeApp', params: [{ name: 'app', kind: 'runningApp' }, { name: 'mode', kind: 'select', strict: true, options: ['close', 'minimize'] }] },
  { type: 'remoteDisconnect',  group: 'remote', labelKey: 'deck_act_remoteDisconnect',  params: [] },
  { type: 'remoteBlock',       group: 'remote', labelKey: 'deck_act_remoteBlock',       params: [{ name: 'mode', kind: 'select', options: ['toggle', 'block', 'unblock'] }] },
  { type: 'remoteScreenCycle', group: 'remote', labelKey: 'deck_act_remoteScreenCycle', params: [] },
  { type: 'ai', group: 'ai', labelKey: 'deck_act_ai', params: [{ name: 'mode', kind: 'select', options: ['prompt', 'voice', 'open'] }, { name: 'prompt', kind: 'text' }] },
  // Razer Chroma — direct per-device lighting through the local Chroma SDK
  // (host-mediated; see actions/chroma.js). Per-key CHROMA_CUSTOM grids aren't
  // exposed here because validateAction only carries scalar params.
  { type: 'chromaColor', group: 'chroma', labelKey: 'deck_act_chromaColor', params: [{ name: 'device', kind: 'select', options: ['all', 'keyboard', 'mouse', 'mousepad', 'headset', 'keypad', 'chromalink'] }, { name: 'color', kind: 'color' }] },
  { type: 'chromaOff',   group: 'chroma', labelKey: 'deck_act_chromaOff',   params: [{ name: 'device', kind: 'select', options: ['all', 'keyboard', 'mouse', 'mousepad', 'headset', 'keypad', 'chromalink'] }] },
  // Elgato Wave Link — mixer volume/mute + monitoring, through the local Wave
  // Link JSON-RPC (host-mediated; see actions/wavelink.js). `value` is 0–100.
  // `mix` is a wlMix picker rather than a fixed select because Wave Link 3 lets
  // the user name their own mixes and have any number of them. The picker still
  // OFFERS local/stream/all, so a key configured under Wave Link 2 keeps its
  // stored value and keeps working — those three resolve by position (see
  // resolveMixTargets in server/actions/wavelink-shape.js).
  { type: 'wlInputVolume',  group: 'wavelink', labelKey: 'deck_act_wlInputVolume',  params: [{ name: 'mixId', kind: 'wlChannel' }, { name: 'mix', kind: 'wlMix' }, { name: 'value', kind: 'text' }] },
  { type: 'wlInputMute',    group: 'wavelink', labelKey: 'deck_act_wlInputMute',    params: [{ name: 'mixId', kind: 'wlChannel' }, { name: 'mix', kind: 'wlMix' }] },
  { type: 'wlOutputVolume', group: 'wavelink', labelKey: 'deck_act_wlOutputVolume', params: [{ name: 'mix', kind: 'wlMix' }, { name: 'value', kind: 'text' }] },
  { type: 'wlOutputMute',   group: 'wavelink', labelKey: 'deck_act_wlOutputMute',   params: [{ name: 'mix', kind: 'wlMix' }] },
  // Wave Link 3 only: the mix master, the per-channel effect chain and the
  // physical output the main mix goes to. On Wave Link 2 these come back
  // {ok:false, error:'wl_unsupported'} rather than doing something approximate.
  { type: 'wlMixVolume',    group: 'wavelink', labelKey: 'deck_act_wlMixVolume',    params: [{ name: 'mixId', kind: 'wlMix' }, { name: 'value', kind: 'text' }] },
  { type: 'wlMixMute',      group: 'wavelink', labelKey: 'deck_act_wlMixMute',      params: [{ name: 'mixId', kind: 'wlMix' }] },
  { type: 'wlEffect',       group: 'wavelink', labelKey: 'deck_act_wlEffect',       params: [{ name: 'mixId', kind: 'wlChannel' }, { name: 'effectId', kind: 'wlEffect' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'wlOutputDevice', group: 'wavelink', labelKey: 'deck_act_wlOutputDevice', params: [{ name: 'deviceId', kind: 'wlOutput' }] },
  { type: 'wlSwitchMonitoring', group: 'wavelink', labelKey: 'deck_act_wlSwitchMonitoring', params: [] },
  { type: 'wlSetMonitorMix',    group: 'wavelink', labelKey: 'deck_act_wlSetMonitorMix',    params: [{ name: 'monitorMix', kind: 'text' }] },
  // SteelSeries GG Sonar (server/audio/sonar-*.js), checked again by actions/registry-sonar.js; `mix` (stream mode) is for widgets: a key edits the mix the person hears.
  { type: 'sonarVolume',  group: 'sonar', requires: 'sonar', labelKey: 'deck_act_sonarVolume',  params: [{ name: 'channel', kind: 'select', strict: true, options: ['master', 'game', 'chatRender', 'media', 'aux', 'chatCapture'], optionKeys: { master: 'sonar_ch_master', game: 'sonar_ch_game', chatRender: 'sonar_ch_chatRender', media: 'sonar_ch_media', aux: 'sonar_ch_aux', chatCapture: 'sonar_ch_chatCapture' } }, { name: 'mode', kind: 'select', strict: true, optional: true, options: ['set', 'up', 'down'] }, { name: 'value', kind: 'text', maxLen: 16 }, { name: 'mix', kind: 'hidden', optional: true, maxLen: 16 }] },
  { type: 'sonarMute',    group: 'sonar', requires: 'sonar', labelKey: 'deck_act_sonarMute',    params: [{ name: 'channel', kind: 'select', strict: true, options: ['master', 'game', 'chatRender', 'media', 'aux', 'chatCapture'], optionKeys: { master: 'sonar_ch_master', game: 'sonar_ch_game', chatRender: 'sonar_ch_chatRender', media: 'sonar_ch_media', aux: 'sonar_ch_aux', chatCapture: 'sonar_ch_chatCapture' } }, { name: 'mode', kind: 'select', strict: true, options: ['toggle', 'mute', 'unmute'] }, { name: 'mix', kind: 'hidden', optional: true, maxLen: 16 }] },
  { type: 'sonarChatMix', group: 'sonar', requires: 'sonar', labelKey: 'deck_act_sonarChatMix', params: [{ name: 'value', kind: 'text', maxLen: 16, labelKey: 'deck_param_sonar_balance' }] },
  { type: 'sonarMode',    group: 'sonar', requires: 'sonar', labelKey: 'deck_act_sonarMode',    params: [{ name: 'mode', kind: 'select', strict: true, options: ['toggle', 'classic', 'stream'], optionKeys: { toggle: 'deck_opt_toggle', classic: 'sonar_mode_classic', stream: 'sonar_mode_stream' } }] },
  // Voicemeeter — the mixer's own strips, buses and routing, through the local
  // Remote API DLL (host-mediated; see actions/voicemeeter.js). Windows already
  // shows Voicemeeter's virtual cards, so volume and device selection worked
  // before this; what did not exist was any way to reach INSIDE the mixer.
  //
  // `strip` is an index because that is what the API takes, and `bus` is a
  // LABEL (A1, B2) because that is what the buttons say — and because the index
  // behind a label moves between editions: B1 is Bus[1] on Voicemeeter, Bus[3]
  // on Banana and Bus[5] on Potato. A key that stored the index would quietly
  // point at a different output the day its owner upgrades.
  { type: 'vmStripMute', group: 'voicemeeter', labelKey: 'deck_act_vmStripMute', params: [{ name: 'strip', kind: 'vmStrip', labelKey: 'deck_param_vm_strip' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'vmStripGain', group: 'voicemeeter', labelKey: 'deck_act_vmStripGain', params: [{ name: 'strip', kind: 'vmStrip', labelKey: 'deck_param_vm_strip' }, { name: 'mode', kind: 'select', options: ['set', 'up', 'down'] }, { name: 'value', kind: 'text' }] },
  { type: 'vmStripBus',  group: 'voicemeeter', labelKey: 'deck_act_vmStripBus',  params: [{ name: 'strip', kind: 'vmStrip', labelKey: 'deck_param_vm_strip' }, { name: 'bus', kind: 'vmBus', labelKey: 'deck_param_vm_bus' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'vmBusMute',   group: 'voicemeeter', labelKey: 'deck_act_vmBusMute',   params: [{ name: 'bus', kind: 'vmBus', labelKey: 'deck_param_vm_bus' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'vmBusGain',   group: 'voicemeeter', labelKey: 'deck_act_vmBusGain',   params: [{ name: 'bus', kind: 'vmBus', labelKey: 'deck_param_vm_bus' }, { name: 'mode', kind: 'select', options: ['set', 'up', 'down'] }, { name: 'value', kind: 'text' }] },
  { type: 'vmMacro',     group: 'voicemeeter', labelKey: 'deck_act_vmMacro',     params: [{ name: 'index', kind: 'text', labelKey: 'deck_param_vm_macro' }, { name: 'mode', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  // The escape hatch. Every control in Voicemeeter is a named parameter, so
  // this one action reaches anything the five above do not — EQ, compressor,
  // gate, patch, recorder — without a release per knob.
  { type: 'vmParam',     group: 'voicemeeter', labelKey: 'deck_act_vmParam',     params: [{ name: 'param', kind: 'text', maxLen: 64, labelKey: 'deck_param_vm_param' }, { name: 'mode', kind: 'select', options: ['set', 'toggle', 'up', 'down'] }, { name: 'value', kind: 'text' }] },
  // Personal task list — add / toggle / delete a to-do (the `tasks` category).
  // Kept out of the Deck editor (no 'tasks' entry in its category list) AND flagged
  // hidden; exposed to SDK widgets via SDK_ACTION_CATEGORIES so a granted widget can
  // edit the same list the Tasks tile shows. `text`/`id` are capped by validateAction;
  // writeTasks normalises (caps, drops empties) and broadcasts the updated stream.
  { type: 'taskAdd',    group: 'tasks', hidden: true, labelKey: 'deck_act_taskAdd',    params: [{ name: 'text', kind: 'text' }] },
  { type: 'taskToggle', group: 'tasks', hidden: true, labelKey: 'deck_act_taskToggle', params: [{ name: 'id', kind: 'text' }] },
  { type: 'taskDelete', group: 'tasks', hidden: true, labelKey: 'deck_act_taskDelete', params: [{ name: 'id', kind: 'text' }] },
  // Claude Code — start a run in one of the user's projects, or stop the one
  // going. The key carries the project id (never a path: the server holds the
  // allowlist and the runner is the authority on it), the prompt, and an
  // optional model. Runs start in Claude Code's NORMAL permission mode, so every
  // command and file write still comes back to the Xeneon Edge as a card to
  // approve — a Deck key starts work, it grants nothing. There is deliberately
  // no "approve the pending request" action: a fixed key that answers a prompt
  // without showing it removes the one step the approval flow exists for.
  { type: 'claudeAsk',  group: 'claude', labelKey: 'deck_act_claudeAsk',  params: [{ name: 'projectId', kind: 'claudeProject' }, { name: 'prompt', kind: 'text', maxLen: 2000, labelKey: 'deck_param_claude_prompt' }, { name: 'model', kind: 'text', optional: true, maxLen: 40 }] },
  { type: 'claudeStop', group: 'claude', labelKey: 'deck_act_claudeStop', params: [] },
  // An SDK widget package's macro, "pkg/macroId": resolved against its manifest, every step re-validated (actions/registry.js).
  { type: 'sdkMacro', group: 'sdk', labelKey: 'deck_act_sdkMacro', params: [{ name: 'macro', kind: 'sdkMacro' }] },
  // A handler action answered by the widget package's own code: `handler` is the
  // composite "pkg/handlerId" ref; `args` is a JSON string the editor composes
  // from the handler's manifest-declared params. Grant-gated per handler id.
  // `args` carries serialized JSON, so it gets its own cap: the default 1024
  // would truncate mid-string (4 params × 200-char values + escaping exceeds
  // it) and every press would then fail validateHandlerArgs with bad_args.
  { type: 'sdkHandler', group: 'sdk', labelKey: 'deck_act_sdkHandler', params: [{ name: 'handler', kind: 'sdkHandler' }, { name: 'args', kind: 'text', maxLen: 4096 }] },
  { type: 'lighting', group: 'lighting', hidden: true, labelKey: 'deck_act_lighting', params: [{ name: 'mode', kind: 'select', options: ['set', 'restore'] }, { name: 'color', kind: 'text' }, { name: 'style', kind: 'select', options: ['solid', 'breathing', 'cycle'] }] },
  // Whole-system RGB lighting: the hub Settings -> Lighting drives, persisted like a settings change (unlike the transient
  // `lighting` deck reaction above). Shown in the editor only when lighting is set up. Names saved before the list are kept.
  // The effects are LightFx.LIGHTING, copied (the page loads that engine only with a preview); a test holds the two together.
  { type: 'lightPower',  group: 'lighting', labelKey: 'deck_act_lightPower',  params: [{ name: 'state', kind: 'select', options: ['toggle', 'on', 'off'] }] },
  { type: 'lightColor',  group: 'lighting', labelKey: 'deck_act_lightColor',  params: [{ name: 'color', kind: 'color' }] },
  { type: 'lightAuto',   group: 'lighting', labelKey: 'deck_act_lightAuto',   params: [] },
  { type: 'lightEffect', group: 'lighting', labelKey: 'deck_act_lightEffect', params: [((options) => ({ name: 'style', kind: 'select', strict: true, options, keeps: ['solid', 'breathing', 'cycle', 'wave', 'palette'], optionKeys: { ...Object.fromEntries(options.map((id) => [id, 'light_fx_' + id])), none: 'deck_opt_none', solid: 'deck_lightfx_solid', breathing: 'deck_lightfx_breathing', cycle: 'deck_lightfx_cycle', wave: 'light_fx_rainbow', palette: 'light_fx_turn' } }))(['none', 'still', 'breathe', 'alternate', 'aurora', 'candle', 'starry', 'lava', 'shift', 'spin', 'turn', 'comet', 'orbit', 'scanner', 'chase', 'bands', 'fill', 'ripple', 'sparkle', 'rainbow', 'heartbeat', 'fire', 'rain', 'lighthouse', 'beat', 'meter', 'clock', 'load', 'fans', 'sky', 'weather', 'timer']), { name: 'color', kind: 'color' }] },
  { type: 'lightDevice', group: 'lighting', labelKey: 'deck_act_lightDevice', params: [{ name: 'device', kind: 'lightDevice' }, { name: 'mode', kind: 'select', options: ['follow', 'color', 'animation', 'temperature', 'album', 'off', 'custom'] }, { name: 'color', kind: 'color' }] },
  { type: 'lightPart',   group: 'lighting', labelKey: 'deck_act_lightPart',   params: [{ name: 'device', kind: 'hidden', maxLen: 160 }, { name: 'part', kind: 'lightPart' }, { name: 'color', kind: 'color' }] },
  // SignalRGB scene switcher — separate from the colour-lighting actions above
  // (it applies a named SignalRGB effect via its launcher, not a per-LED colour).
  // Shown only when SignalRGB is enabled in Settings → Lighting (gated in the editor).
  { type: 'signalRgbEffect', group: 'lighting', labelKey: 'deck_act_signalRgbEffect', params: [{ name: 'effect', kind: 'signalRgbEffect' }] },
];

// The single-screen capabilities (js/capabilities/capability-catalog.js) are Deck actions
// too, so they validate here and run through the same server registry. The
// browser loads that file first; an old cached page without it simply has none.
const CAPABILITY_ACTIONS = (typeof module !== 'undefined' && module.exports)
  ? require('../capabilities/capability-catalog.js').CAPABILITIES
  : ((typeof window !== 'undefined' && window.CapabilityCatalog && window.CapabilityCatalog.CAPABILITIES) || []);
ACTION_CATALOG.push(...CAPABILITY_ACTIONS);

function actionSpec(type) {
  return ACTION_CATALOG.find(a => a.type === type) || null;
}

// Params that only mean something on one person's own PC or account: an install
// path (it names their user folder), a phone number, a device id, a webhook (its
// token usually sits in the URL), an alarm code. A shared Deck profile carries
// them empty (preset-share.js), and the FIRST one listed is what the action
// cannot run without; a webhook's body or a third audio device are extras.
const PERSONAL_PARAMS = Object.freeze({
  openApp: ['path'], openFile: ['path'],
  phoneCall: ['number'], phoneMessage: ['number'],
  webhook: ['url', 'body'],
  haAlarm: ['code'],
  audioDevice: ['device'], audioDeviceFirst: ['device1', 'device2', 'device3'], audioDeviceToggle: ['deviceA', 'deviceB'],
  spotifyDevice: ['device'],
  discordUserVol: ['user'], discordUserMute: ['user'],
  claudeAsk: ['projectId'],
  wlOutputDevice: ['deviceId'],
  lightDevice: ['device'], lightPart: ['device'],
});

// True for a validated action that is still waiting for its owner's own app,
// file, number or device, as an imported key arrives. A playSound without a
// file is the same case (a shared key keeps only sound-pack clips).
function needsSetup(action) {
  if (!action || typeof action !== 'object') return false;
  if (action.type === 'playSound') return !String(action.file || '').trim();
  const needed = (PERSONAL_PARAMS[action.type] || [])[0];
  return !!needed && !String(action[needed] || '').trim();
}

// Explorer's "Copy as path" (Shift+right-click, and the Windows 11 context menu)
// puts the path on the clipboard WRAPPED IN DOUBLE QUOTES, and pasting that into
// a key's path field is the most common way an openApp key gets made. The quotes
// are not part of the name: `"…\game.exe"` misses the .exe/.lnk extension test,
// then misses again as a folder, and the key answers bad_app_path forever while
// the field looks exactly right — reported by a user whose Deck app keys never
// launched. A double quote is not a legal character in a Windows filename, so
// dropping a surrounding pair can never take a real path apart there; on POSIX it
// IS legal, so a name carrying any other quote is left untouched rather than
// guessed at. Only double quotes — a single quote is legal everywhere.
function unquotePath(value) {
  const v = String(value == null ? '' : value).trim();
  if (v.length < 2 || v[0] !== '"' || v[v.length - 1] !== '"') return v;
  const inner = v.slice(1, -1).trim();
  return (!inner || inner.includes('"')) ? v : inner;
}

// Return a clean action with ONLY the params its spec allows, or null if the
// type is unknown or a `strict` select holds a value it does not list. select → coerced to a valid option; text/url/path → string,
// capped. This is the single source of truth the server registry will reuse.
function validateAction(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const spec = actionSpec(raw.type);
  if (!spec) return null;
  const out = { type: spec.type };
  for (const p of spec.params) {
    let v = raw[p.name];
    if (p.kind === 'select') {
      // An `optional` select left out stays out: the action reads "not said", which
      // is not the same as its first option.
      if (p.optional && (v == null || v === '')) continue;
      // `strict`: an unknown value makes the whole action invalid instead of
      // falling back to the first option. For a thermostat that option is 'off',
      // and a typo or a newer client's mode must never switch the heating off.
      // `keeps`: values the server's own actions may carry and nobody is offered:
      // not in the Deck editor, not in the AI's list, not in a widget's limits.
      const known = typeof v === 'string' && (p.options.includes(v) || (p.keeps || []).includes(v));
      if (p.strict && !known) return null;
      v = known ? v : p.options[0];
    } else {
      v = String(v == null ? '' : v);
      if (p.kind === 'path') v = unquotePath(v); else if (p.kind === 'captureScreen') v = /^\d+$/.test(v.trim()) ? 'active' : v.trim(); // a bare number is an old index
      v = v.slice(0, p.maxLen || 1024);
      // An `optional` param is omitted when empty, so actions that predate it
      // validate to their exact original shape (no stored-config churn).
      if (p.optional && !v) continue;
    }
    out[p.name] = v;
  }
  return out;
}

// How a key was pressed when it ran a widget's handler: the trigger slot that
// ran, and for a cycle key the state (1-based) whose action it was. Anything
// else is dropped, so a handler only ever sees one of these shapes.
const KEY_GESTURES = ['tap', 'tapOff', 'double', 'hold', 'press', 'release', 'repeat', 'cycle'];
function validateGesture(raw) {
  if (!raw || typeof raw !== 'object' || !KEY_GESTURES.includes(raw.type)) return null;
  if (raw.type !== 'cycle') return { type: raw.type };
  const state = Math.round(Number(raw.state));
  return { type: 'cycle', state: Number.isFinite(state) ? Math.max(1, Math.min(8, state)) : 1 };
}

function clampDelay(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(10000, n));
}

// Canonicalise a trigger (a single Action, or a Multi-Action {steps:[...]}) into
// an ordered list of validated [{action, delayMs}]. Invalid steps are dropped.
function triggerSteps(trigger) {
  if (!trigger || typeof trigger !== 'object') return [];
  if (Array.isArray(trigger.steps)) {
    const out = [];
    for (const s of trigger.steps) {
      const action = validateAction(s && s.action);
      if (action) out.push({ action, delayMs: clampDelay(s && s.delayMs) });
    }
    return out;
  }
  const action = validateAction(trigger);
  return action ? [{ action, delayMs: 0 }] : [];
}

// Inverse of triggerSteps: turn a list of {action, delayMs} into the smallest
// valid trigger value — null if empty, a bare Action for one zero-delay step,
// else { steps:[...] }. Invalid steps are dropped (validated).
function compactTrigger(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const out = [];
  for (const s of list) {
    const action = validateAction(s && s.action);
    if (action) out.push({ action, delayMs: clampDelay(s && s.delayMs) });
  }
  if (!out.length) return null;
  if (out.length === 1 && !out[0].delayMs) return out[0].action;
  return { steps: out };
}

if (typeof window !== 'undefined') {
  window.DeckActions = { ACTION_CATALOG, actionSpec, validateAction, validateGesture, KEY_GESTURES, triggerSteps, clampDelay, compactTrigger, unquotePath, PERSONAL_PARAMS, needsSetup };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ACTION_CATALOG, actionSpec, validateAction, validateGesture, KEY_GESTURES, triggerSteps, clampDelay, compactTrigger, unquotePath, PERSONAL_PARAMS, needsSetup };
}
