'use strict';

// Every built-in tile, and what a light layer page (layer-lite.html) needs to
// draw it: one row per tile of index.html. The server composes the page from it
// (layer-page.js), the model decides light or full page by it (layers-model.js)
// and the page feeds the tiles by it (layer-lite-tiles.js), so the three can
// never disagree. A test fails when a dashboard tile has no row here: a new
// tile is born light, or says why it needs the whole dashboard.
//
// A row:
//   css, js   files the tile needs, in load order (shared ones are added once)
//   markup    elements cut from index.html: a tile by name, anything else by
//             '#id'; without a tile name the page builds the tile (createCopyAtom)
//   global    window object whose renderWidgets() draws every copy of the tile
//   streams   SSE event -> method of `global` that takes its data
//   copies    true when a copy of the tile is a clone of its markup (no ids
//             inside), so the light page can draw copies too
//   layerOnly true when it is no tile of the dashboard: layer-host.js asks its global for it
//   full      instead of all the above: why only the whole dashboard can draw it
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.LayerTiles = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  // A tile cut from index.html by name and drawn by one widget object; its
  // stylesheet is components/<Css>/<Css>.css.
  function tile(name, global, js, streams, cssName, moreCss) {
    const css = ['components/' + (cssName || global) + '/' + (cssName || global) + '.css'].concat(moreCss || []);
    return { css, js, markup: [name], global, streams };
  }

  // What keeps the readings, the weather, the timers and the volume current (js/deck/live-data.js).
  const LIVE_DATA = ['js/deck/deck-shortcuts.js', 'js/deck/record-scope.js', 'js/deck/key-size.js', 'js/deck/live-cards-model.js', 'js/deck/page-edits.js', 'js/deck/deck-model.js', 'js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/weather/weather-glyphs.js', 'js/deck/live-data.js'];

  const SYSTEM = {
    css: ['components/SystemPanel/SystemPanel.css', 'components/SystemPanel/SystemPanelSparkline.css', 'components/SystemPanel/SystemPanelShort.css', 'components/DashboardLayout/DashboardLayout.css', 'components/DashboardLayout/DashboardLayoutEditor.css', 'components/DashboardLayout/DashboardLayoutBars.css',
      'components/AudioSection/AudioSection.css', 'components/AudioSection/AudioSectionAppMixer.css', 'components/MicPanel/MicPanel.css', 'components/MicPanel/MicPanelAppMixer.css',
      'components/DevicePicker/DevicePicker.css', 'components/GuardianHistory/GuardianHistory.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css',
      'components/AudioSection/LiquidMixer.css', 'components/AudioSection/LiquidMixerMicrophone.css'],
    js: ['js/grid/fit-row.js', 'js/store-supporters/spark-path.js', 'js/dialog-focus.js', 'js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/system/sensor-access.js', 'js/system/network.js', 'js/topbar/status.js', 'js/ai/audio-feedback.js',
      'js/volume/speaker-and-apps.js', 'js/volume/mic-and-watch.js', 'js/volume/volume.js', 'js/audio/mic.js', 'js/audio/picker.js', 'js/history-chart/numbers.js', 'js/history-chart/words.js', 'js/history-chart/history-chart.js', 'js/guardian-history/charts.js', 'js/guardian-history/guardian-history.js'],
  };
  const AGENDA = {
    css: ['components/CustomSelect/CustomSelect.css', 'components/CalendarView/CalendarView.css', 'components/CalendarView/CalendarViewDays.css', 'components/DayModal/DayModal.css', 'components/DayModal/DayModalTimePicker.css',
      'components/TasksPanel/TasksPanel.css', 'components/TasksPanel/TasksPanelList.css', 'components/TimerPanel/TimerPanel.css', 'components/TimerPanel/TimerPanelCards.css', 'components/NotesPanel/NotesPanel.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css'],
    js: ['js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/dialog-focus.js', 'js/list-sync.js', 'js/calendar/month-grid.js', 'js/calendar/upcoming-and-day-window.js', 'js/calendar/events-sync.js', 'js/calendar/calendar.js', 'js/notes/render.js', 'js/notes/sync-and-edits.js', 'js/notes/notes.js', 'js/tasks/list.js', 'js/tasks/placement.js', 'js/tasks/tasks.js', 'js/timer/render.js', 'js/timer/actions.js', 'js/timer/timer.js'],
  };

  const TILES = {
    // The System tile brings its tabs: Volume, Microphone (its content lives in
    // the Microphone tile until moved into the tab), History, and the device
    // picker they open. Fed by layer-lite-tiles.js (cards, tabs, language).
    system: { ...SYSTEM, markup: ['system', 'mic', '#picker-overlay'] },
    // Volume and Microphone as tiles of their own: their content is the System
    // tile's tab, pulled out by layer-lite-tiles.js as the Agenda's tabs are.
    mic: { ...SYSTEM, markup: ['system', 'mic', '#picker-overlay'] },
    audio: { ...SYSTEM, markup: ['system', 'mic', 'audio', '#picker-overlay'] },
    // The page builds the tile itself; a tap opens its details, cut from index.html.
    weather: { css: ['components/WeatherModal/WeatherModal.css', 'components/WeatherModal/WeatherModalBlocks.css', 'components/WeatherTile/WeatherTile.css', 'components/WeatherTile/WeatherTileDetails.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css'], js: ['js/dialog-focus.js', 'js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/weather/weather-art.js', 'js/weather/weather-outlook.js', 'js/weather-tile/parts.js', 'js/weather-tile/facts-and-render.js', 'js/weather-tile/weather-tile.js', 'js/weather/weather-look.js', 'js/weather/weather-window.js'], markup: ['#weather-overlay'], copies: true },
    // The Media tile with what draws inside it: Spotify extras, lyrics, the
    // waveform and its cover tint. Not the Lyrics widget's stage or translation.
    media: {
      css: ['components/MediaPanel/MediaPanel.css', 'components/MediaPanel/MediaPanelBackdrop.css', 'components/MediaPanel/MediaPanelTitles.css', 'components/MediaPanel/MediaPanelSpotify.css', 'components/MediaPanel/MediaPanelSizes.css', 'components/MediaPanel/LiquidPlayer.css', 'components/MediaPanel/LiquidPlayerSpotify.css', 'components/LyricsView/LyricsView.css'],
      js: ['js/media/album-theme.js', 'js/media/source-and-tabs.js', 'js/media/chat-and-album-color.js', 'js/media/now-playing.js', 'js/media/source-apps.js', 'js/media/media.js', 'js/media/media-spotify.js', 'js/media/media-progress.js', 'js/lyrics-core/timing.js', 'js/lyrics-core/lyrics-core.js',
        'js/media/lyrics-view.js', 'js/media/media-lyrics.js', 'js/media/media-viz.js'],
      markup: ['media'],
    },
    // The Game performance tile; system.js for the GPU temperature in the user's unit,
    // sensor-access.js for the key that turns the frame rate on,
    // alert-toasts.js for the "why does it stutter?" line's words, perf-hud.js for the parts shown.
    perf: {
      css: ['components/PerfWidget/PerfWidget.css'],
      js: ['js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/system/sensor-access.js', 'js/alerts/alert-toasts.js', 'js/performance/perf-hud.js', 'js/perf-widget/says.js', 'js/perf-widget/perf-widget.js'],
      markup: ['perf'],
      global: 'PerfWidget',
      streams: { perf: 'onPerf', system: 'onSystem', perf_net: 'onNet' },
    },
    battery: tile('battery', 'BatteryWidget', ['js/system/battery-widget.js'], { battery: 'onSSE' }),
    // readings.js (and the files split from it, loaded in a row) for the coolant in the user's unit.
    fans: tile('fans', 'FansWidget', ['js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/system/sensor-access.js', 'js/fans-widget/readings.js', 'js/fans-widget/fans-widget.js'], { system: 'onSSE' }),
    power: tile('power', 'PowerWidget', ['js/store-supporters/spark-path.js', 'js/history-chart/numbers.js', 'js/history-chart/words.js', 'js/history-chart/history-chart.js', 'js/guardian-history/charts.js', 'js/guardian-history/guardian-history.js', 'js/system/sensor-access.js', 'js/system/power-widget.js'],
      { system: 'onSSE', homeassistant: 'onHaSSE' }, null, ['components/GuardianHistory/GuardianHistory.css']),
    stocks: tile('stocks', 'StockWidget', ['js/custom-select/float-box.js', 'js/ticker/stock-widget.js'], { stocks: 'onSSE' }, 'StockWidget'),
    football: tile('football', 'FootballWidget', ['js/grid/tile-tab-memory.js', 'js/custom-select/float-box.js', 'js/football-widget/match-time.js', 'js/football-widget/match-pieces.js', 'js/football-widget/football-widget.js'], { football: 'onSSE' }),
    news: tile('news', 'NewsWidget', ['js/custom-select/float-box.js', 'js/ticker/news-widget.js'], { news: 'onSSE' }),
    slideshow: tile('slideshow', 'SlideshowWidget', ['js/windows-tiles/slideshow-widget.js'], {}),
    notifications: tile('notifications', 'NotificationsWidget', ['js/notifications/notification-open.js', 'js/notifications/notification-remove.js', 'js/notifications/muted-apps.js', 'js/notifications/notifications-widget.js'], { windows_notifications: 'onState', windows_notification: 'onItem' }),
    wavelink: tile('wavelink', 'WaveLinkWidget', ['js/audio/wavelink-widget.js'], { wavelink: 'onSSE' }),
    sonar: tile('sonar', 'SonarWidget', ['js/audio/sonar-model.js', 'js/audio/sonar-widget.js'], { sonar: 'onSSE' }),
    obs: tile('obs', 'ObsWidget', ['js/streaming/obs-widget.js'], { obs: 'onObs', obs_preview: 'onObsPreview' }),
    discord: tile('discord', 'DiscordWidget', ['js/grid/tile-tab-memory.js', 'js/discord-widget/tab-row.js', 'js/discord-widget/permission.js', 'js/discord-widget/call-keys.js', 'js/discord-widget/leave-key.js', 'js/discord-widget/device-picks.js', 'js/discord-widget/chat-store.js', 'js/discord-widget/chat-extras.js', 'js/discord-widget/chat-messages.js', 'js/discord-widget/chat-tab.js', 'js/discord-widget/lists.js', 'js/discord-widget/tabs.js', 'js/discord-widget/member-state.js', 'js/discord-widget/icons.js', 'js/discord-widget/skeleton.js', 'js/discord-widget/call-people.js', 'js/discord-widget/channel-list.js', 'js/discord-widget/sound-tiles.js', 'js/discord-widget/notification-feed.js', 'js/discord-widget/discord-widget.js'], { discord: 'onSSE', discord_notification: 'onNotification', discord_chat: 'onChat' }, null, ['components/DiscordWidget/DiscordWidgetMembers.css', 'components/DiscordWidget/DiscordWidgetSoundboard.css', 'components/DiscordWidget/DiscordWidgetChat.css', 'components/DiscordWidget/DiscordWidgetControls.css']),
    streamerbot: tile('streamerbot', 'StreamerbotWidget', ['js/grid/tile-tab-memory.js', 'js/streaming/streamerbot-widget.js'], { streamerbot: 'onState', streamerbot_event: 'onEvent' }),
    youtube: tile('youtube', 'YouTubeWidget', ['js/grid/tile-tab-memory.js', 'js/streaming/watch-view.js', 'js/streaming/youtube-widget/look.js', 'js/streaming/youtube-widget/tiles.js', 'js/streaming/youtube-widget/blocked-overlay.js', 'js/streaming/youtube-widget/library-card.js', 'js/streaming/youtube-widget/tile-body.js', 'js/streaming/youtube-widget.js'], {}, null, ['components/YouTubeWidget/YouTubeWidgetLayouts.css']),
    youtubelive: tile('youtubelive', 'YouTubeLiveWidget', ['js/streaming/youtubelive-widget.js'], {}),
    twitchwatch: tile('twitchwatch', 'TwitchWatchWidget', ['js/grid/tile-tab-memory.js', 'js/streaming/twitch-chat.js', 'js/streaming/watch-view.js', 'js/custom-select/float-box.js', 'js/streaming/twitchwatch-widget/known.js', 'js/streaming/twitchwatch-widget/labels.js', 'js/streaming/twitchwatch-widget/library-card.js', 'js/streaming/twitchwatch-widget.js'], {}, null, ['components/TwitchWatchWidget/TwitchWatchWidgetChat.css']),
    spotify: tile('spotify', 'SpotifyWidget', ['js/grid/tile-tab-memory.js', 'js/media/spotify-widget/look.js', 'js/media/spotify-widget/tiles.js', 'js/media/spotify-widget.js'], {}, null, ['components/SpotifyWidget/SpotifyWidgetTabs.css']),
    claude: tile('claude', 'ClaudeWidget', ['js/deck/approval-keys.js', 'js/dialog-focus.js', 'js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/claude-code/claude-history.js', 'js/claude-code/claude-thread.js', 'js/claude-code/claude-roadmap.js', 'js/claude-code/claude-ident.js',
      'js/claude-code/claude-clawd.js', 'js/claude-code/claude-rail.js', 'js/claude-code/claude-console.js', 'js/claude-code/claude-agents.js', 'js/claude-widget/words.js', 'js/claude-widget/model-words.js', 'js/claude-widget/known.js', 'js/claude-widget/lines.js', 'js/claude-widget/composer-parts.js', 'js/claude-widget/ticker.js', 'js/claude-widget/figures.js', 'js/claude-widget/markdown.js', 'js/claude-widget/decision-sheet.js', 'js/claude-widget/link-panel.js', 'js/claude-widget/budget-editor.js', 'js/claude-widget/session-parts.js', 'js/claude-widget/small-controls.js', 'js/claude-widget/decision-keys.js', 'js/claude-widget/decisions-shown.js', 'js/claude-widget/run-options.js', 'js/claude-widget/topbar.js', 'js/claude-widget/console-state.js', 'js/claude-widget/tile-header.js', 'js/claude-widget/side-panel.js', 'js/claude-widget/slash-picker.js', 'js/claude-widget/composer-card.js', 'js/claude-widget/card-keys.js', 'js/claude-widget/claude-widget.js'], { claude: 'onSSE' },
      'ClaudeWidget', ['components/ClaudeWidget/ClaudeWidgetDecisions.css', 'components/ClaudeWidget/ClaudeWidgetHeader.css', 'components/ClaudeWidget/ClaudeWidgetConsole.css', 'components/ClaudeWidget/ClaudeWidgetComposer.css', 'components/ClaudeWidget/ClaudeWidgetPanels.css', 'components/CustomSelect/CustomSelect.css', 'components/AskSheet/AskSheet.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css']),
    openaicodex: tile('openaicodex', 'CodexWidget', ['js/deck/approval-keys.js', 'js/dialog-focus.js', 'js/codex-widget/lines.js', 'js/codex-widget/codex-widget.js'], { codex: 'onSSE' },
      'CodexWidget', ['components/AskSheet/AskSheet.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css']),
    antigravity: tile('antigravity', 'AntigravityWidget', ['js/deck/approval-keys.js', 'js/dialog-focus.js', 'js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/antigravity-widget/parts.js',
      'js/antigravity-widget/cards.js', 'js/antigravity-widget/antigravity-widget.js'], { antigravity: 'onSSE' },
      'AntigravityWidget', ['components/CustomSelect/CustomSelect.css', 'components/AskSheet/AskSheet.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css']),
    chatgpt: tile('chatgpt', 'ChatGPTWidget', ['js/deck/approval-keys.js', 'js/codex/chatgpt-widget.js'], { chatgpt: 'onSSE', codex: 'onCodex' }),
    transfer: tile('transfer', 'TransferWidget', ['js/transfer-widget/says.js', 'js/transfer-widget/known.js', 'js/transfer-widget/sheet-steps.js', 'js/transfer-widget/window-drops.js', 'js/transfer-widget/tile-body.js', 'js/transfer-widget/phone-sheet.js', 'js/transfer-widget/settings-page.js', 'js/transfer-widget/transfer-widget.js'], { transfer: 'onState', transfer_progress: 'onProgress' }, null, ['components/TransferWidget/TransferWidgetList.css', 'components/TransferWidget/TransferWidgetRows.css', 'components/TransferWidget/TransferWidgetSheet.css']),
    phone: tile('phone', 'PhoneWidget', ['js/grid/tile-tab-memory.js', 'js/phone/phone-widget.js'], { phone: 'onSSE' }),
    // The person's own Bit; it moves with the same moments as on the dashboard.
    bit: tile('bit', 'BitTile', ['shared/src/bit-clips.js', 'shared/src/bit-color.js', 'shared/src/bit-genes.js', 'shared/src/bit-genome.js', 'shared/src/bit-look.js', 'shared/src/bit-art-head.js', 'shared/src/bit-art-body.js', 'shared/src/bit-art-hand.js', 'shared/src/bit-wardrobe.js', 'shared/src/bit-props.js', 'shared/src/bit-stage-art.js', 'shared/src/bit.js', 'shared/src/bit-clips-life.js', 'shared/src/bit-acts-kit.js', 'shared/src/bit-acts-art-head.js', 'shared/src/bit-acts-art-body.js', 'shared/src/bit-acts-art-hand.js', 'shared/src/bit-acts-head.js', 'shared/src/bit-acts-body.js', 'shared/src/bit-acts-hand.js', 'shared/src/bit-director.js', 'shared/src/bit-player.js', 'shared/src/bit-icon.js', 'shared/src/format.js', 'js/ai/bit-app.js', 'js/store-supporters/supporter-pass.js', 'js/bit-companion/wardrobe-keep.js', 'js/bit-companion/wardrobe-tabs.js', 'js/bit-companion/wardrobe.js', 'js/dialog-focus.js', 'js/bit-companion/card-dna.js', 'js/bit-companion/room-scenery.js', 'js/bit-companion/room-panels.js', 'js/bit-companion/room-site.js', 'js/bit-companion/room.js', 'js/bit-companion/sheet.js', 'js/bit-companion/tile.js', 'js/bit-companion/moments.js'],
      { bit: 'onBit', bit_play: 'onPlay', bit_talk: 'onTalk', status: 'onStatus', system: 'onSystem', media: 'onMedia' }, 'BitCompanion', ['components/BitCompanion/BitTile.css', 'components/SupporterPass/SupporterPass.css']),
    search: tile('search', 'SearchWidget', ['shared/src/bit-clips.js', 'shared/src/bit-color.js', 'shared/src/bit-genes.js', 'shared/src/bit-genome.js', 'shared/src/bit-look.js', 'shared/src/bit-art-head.js', 'shared/src/bit-art-body.js', 'shared/src/bit-art-hand.js', 'shared/src/bit-wardrobe.js', 'shared/src/bit-props.js', 'shared/src/bit-stage-art.js', 'shared/src/bit.js', 'shared/src/bit-clips-life.js', 'shared/src/bit-acts-kit.js', 'shared/src/bit-acts-art-head.js', 'shared/src/bit-acts-art-body.js', 'shared/src/bit-acts-art-hand.js', 'shared/src/bit-acts-head.js', 'shared/src/bit-acts-body.js', 'shared/src/bit-acts-hand.js', 'shared/src/bit-director.js', 'shared/src/bit-player.js', 'shared/src/bit-icon.js', 'js/ai/bit-app.js', 'js/search/spotlight-bit.js', 'js/spotlight/result-words.js', 'js/spotlight/file-kinds.js', 'js/spotlight/pull-gesture.js', 'js/spotlight/icons.js', 'js/spotlight/spotlight.js', 'js/search/search-widget.js'], {}, 'SearchWidget', ['components/Spotlight/Spotlight.css', 'components/Spotlight/SpotlightResults.css']),
    disk: tile('disk', 'DiskWidget', ['js/first-run/xenon-loader.js', 'js/grid/tile-tab-memory.js', 'js/dialog-focus.js', 'js/disk/disk-intelligence.js', 'js/disk-widget/treemap.js', 'js/disk-widget/wording.js', 'js/disk-widget/known.js', 'js/disk-widget/presentation.js', 'js/disk-widget/pieces.js', 'js/disk-widget/advisor-report.js', 'js/disk-widget/header.js', 'js/disk-widget/capacity-and-advice.js', 'js/disk-widget/advisor-dialog.js', 'js/disk-widget/space-map.js', 'js/disk-widget/cleanup-views.js', 'js/disk-widget/explore-views.js', 'js/disk-widget/disk-widget.js'],
      { disk_clean: 'onCleanProgress', disk_update: 'onDiskUpdate' }, 'DiskWidget', ['components/DiskWidget/DiskWidgetCapacity.css', 'components/DiskWidget/DiskWidgetMap.css', 'components/DiskWidget/DiskWidgetCleanup.css', 'components/DiskWidget/DiskWidgetConfirm.css', 'components/DiskWidget/DiskWidgetExplorer.css', 'components/DiskWidget/DiskWidgetAnalysis.css', 'components/DiskWidget/DiskWidgetAnalysisText.css', 'components/XenonLoader/XenonLoader.css', 'styles/liquid-sheets.css', 'styles/liquid-sheets-windows.css']),
    devclean: tile('devclean', 'DevCleanWidget', ['shared/src/format.js', 'js/store-supporters/supporter-pass.js', 'js/store-supporters/devclean-pitch.js', 'js/devclean-widget/says.js', 'js/devclean-widget/devclean-widget.js'], { devclean: 'onProgress' }, 'DevClean', ['components/DevClean/DevCleanPitch.css', 'components/SupporterPass/SupporterPass.css']),
    lyrics: tile('lyrics', 'LyricsWidget', ['js/lyrics-core/timing.js', 'js/lyrics-core/lyrics-core.js', 'js/media/lyrics-view.js', 'js/media/lyrics-translation.js', 'js/media/lyrics-stage.js',
      'shared/src/format.js', 'js/store-supporters/supporter-pass.js', 'js/store-supporters/lyrics-pitch.js', 'js/media/lyrics-widget-options.js', 'js/media/lyrics-widget.js'], {}, 'LyricsWidget', ['components/LyricsWidget/LyricsWidgetStage.css', 'components/LyricsWidget/LyricsPitch.css', 'components/LyricsView/LyricsView.css', 'components/SupporterPass/SupporterPass.css']),
    smarthome: tile('smarthome', 'SmartHome', ['js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/smart-home/smart-home-order.js', 'js/smart-home/smart-home-dashboard-tile.js', 'js/smart-home/state-words.js', 'js/smart-home/units.js', 'js/smart-home/pieces.js', 'js/smart-home/glow.js', 'js/smart-home/sheet-controls.js', 'js/smart-home/sheet-bodies.js', 'js/smart-home/sheet.js', 'js/smart-home/tile-items.js', 'js/smart-home/settings-picker.js', 'js/smart-home/board.js', 'js/smart-home/smart-home.js'],
      { homeassistant: 'onSSE' }, 'SmartHomePanel', ['components/SmartHomePanel/SmartHomePanelControls.css', 'components/CustomSelect/CustomSelect.css']),
    // Seeds itself from /api/lighting/status when drawn; no stream.
    lighting: tile('lighting', 'LightingWidget', ['js/lighting/lighting-widget.js'], {}),
    unifi: tile('unifi', 'UnifiProtect', ['js/unifi-widget/camera-layout.js', 'js/unifi-widget/shown-cameras.js', 'js/unifi-widget/settings-sections.js', 'js/unifi-widget/unifi-widget.js'], { unifi_event: 'onNotification' }, 'UnifiPanel'),
    // The Agenda with its tabs (Calendar, Tasks, Timer, Notes), and each tab as
    // a tile of its own: its content is the Agenda's tab, pulled out by
    // layer-lite-tiles.js, which also loads their data and feeds the stream.
    agenda: { ...AGENDA, markup: ['agenda', '#day-modal'] },
    calendar: { ...AGENDA, markup: ['agenda', 'calendar', '#day-modal'] },
    tasks: { ...AGENDA, markup: ['agenda', 'tasks'] },
    timer: { ...AGENDA, markup: ['agenda', 'timer'] },
    notes: { ...AGENDA, markup: ['agenda', 'notes'] },
    remote: tile('remote', 'RemoteControl', ['js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/remote-control/status.js', 'js/remote-control/page-pieces.js', 'js/remote-control/remote-control.js'], {}, 'RemoteControlSettings',
      ['components/CustomSelect/CustomSelect.css']),
    twitch: tile('twitch', 'StreamingPage', ['js/streaming/twitch-chat.js', 'js/streaming-page/login-words.js', 'js/streaming-page/discord-notifications.js', 'js/streaming-page/streaming-page.js'],
      { status: 'onStatus', obs: 'onObs', obs_preview: 'onObsPreview' }, 'TwitchPanel'),
    // The Deck with its edit mode, but no key editor (deck-editor.js is not here):
    // a key opens in the Xenon menu's window, which takes typing (deck.js openSlot).
    // deck.js draws it by itself; js/deck/deck-feed.js gives it the stream
    // (layer-lite-tiles.js attaches it).
    deck: {
      css: ['components/CustomSelect/CustomSelect.css', 'components/DeckPanel/DeckPanel.css', 'components/DeckPanel/DeckPanelKeys.css', 'components/DeckPanel/DeckPanelKeyStates.css', 'components/DeckPanel/DeckPanelShapes.css', 'components/DeckPanel/DeckPanelWindows.css', 'components/DeckPanel/DeckPanelKeyEditor.css', 'components/DeckPanel/DeckPanelPresetsEffects.css', 'components/DeckPanel/DeckPanelFaceControls.css', 'components/DeckPanel/DeckPanelCaps.css', 'components/DeckPanel/DeckPanelCapsLit.css', 'components/DeckPanel/DeckPanelPlates.css', 'components/DeckPanel/DeckPanelLookCards.css', 'components/DeckPanel/DeckPanelSizes.css', 'components/DeckPanel/DeckPanelEdit.css', 'components/DeckPanel/DeckPanelLiveCards.css', 'components/DeckPanel/DeckPanelComicCards.css', 'components/DeckPanel/DeckPanelLiveSmall.css', 'components/DeckPanel/DeckPanelStudio.css', 'components/DeckPanel/DeckPanelNow.css', 'components/DeckPanel/DeckPanelFit.css'],
      js: ['shared/src/format.js', 'js/custom-select/float-box.js', 'js/custom-select/closing.js', 'js/custom-select.js', 'js/store-supporters/spark-path.js', 'js/deck/deck-shortcuts.js', 'js/deck/record-scope.js', 'js/deck/key-size.js', 'js/deck/live-cards-model.js', 'js/deck/page-edits.js', 'js/deck/deck-model.js', 'js/vitals/vitals-core.js', 'js/store-catalog/deck-store.js',
        'js/deck/deck-icons.js', 'js/capabilities/catalog-pump.js', 'js/capabilities/catalog-airflow.js', 'js/capabilities/catalog-bit.js', 'js/capabilities/catalog-home.js', 'js/capabilities/catalog-pc.js', 'js/capabilities/capability-catalog.js', 'js/deck/trigger-steps.js', 'js/deck/deck-actions.js', 'js/deck/deck-error-text.js', 'js/look/decor-bg.js', 'js/system/readings.js', 'js/system/weather.js', 'js/system/weather-state.js', 'js/system/system.js', 'js/weather/weather-glyphs.js', 'js/deck/page-grid.js', 'js/deck/size-handle.js', 'js/deck/edit-key.js', 'js/deck/live-data.js', 'js/deck/live-faces-pc.js', 'js/deck/live-faces-apps.js', 'js/deck/now-strip.js', 'js/deck/live-cards.js', 'js/audio/sonar-model.js', 'js/grid/wheel-push.js', 'js/deck/page-swipe.js', 'js/deck/made-decks.js', 'js/deck/ready-made.js', 'js/deck/profile-tabs.js', 'js/deck/look-cards.js', 'js/deck/key-face.js', 'js/deck/look-stamps.js', 'js/deck/store-reads.js', 'js/deck/press-feedback.js', 'js/deck/grid-fit.js', 'js/deck/key-actions.js', 'js/deck/profile-names.js', 'js/deck/parts.js', 'js/deck/live-state.js', 'js/deck/nav.js', 'js/deck/edit-tools.js', 'js/deck/style-preview.js', 'js/deck/key-cap.js', 'js/deck/deck.js',
        'js/deck/deck-feed.js'],
      markup: ['deck'],
    },
    // Not a tile of the dashboard: the honeycomb of the screen (js/comb/comb-desk.js), which builds itself.
    comb: {
      layerOnly: true, css: ['components/Comb/Comb.css'], global: 'CombDesk',
      js: [...LIVE_DATA, 'js/comb/comb-faces.js', 'js/comb/comb-model.js', 'js/comb/comb-read.js', 'js/comb/comb-draw.js', 'js/comb/dial-model.js', 'js/comb/dial-knob.js', 'js/comb/comb-desk.js'],
    },
    chat: { full: 'the Xenon AI chat is ai.js, which a light page never loads; on the screen Bit opens in the alerts window instead' },
    browser: { full: 'its tabs and favourites are saved into the settings, and a layer page only reads them' },
    vitals: { full: "Bit's meters save their refills into the settings, and a layer page only reads them" },
    // Never placed on a layer (server.js LAYER_TILE_EXCLUDED): a Store widget is
    // placed by its package, and the mirror of the second screen is pointless there.
    custom: { full: 'never placed as a tile: a Store widget is placed by its package' },
    secondscreen: { full: 'never placed: it mirrors the second screen' },
    screen: { full: 'never placed: it is the Xenon menu of the main screen, which the screen opens with its own key' },
  };

  for (const row of Object.values(TILES)) {
    for (const k of Object.keys(row)) if (Array.isArray(row[k])) Object.freeze(row[k]);
    if ('streams' in row && row.streams) Object.freeze(row.streams);
    Object.freeze(row);
  }
  Object.freeze(TILES);

  const has = (name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(TILES, name);
  // The row of a tile the light page carries, or null.
  function lite(name) {
    return has(name) && !TILES[name].full ? TILES[name] : null;
  }
  // The hexagons of a honeycomb nobody has chosen for yet; what each name draws is js/comb/comb-faces.js's.
  const COMB_FACES = Object.freeze(['cpu', 'gpu', 'music', 'clock', 'weather', 'timer', 'volume']);
  const MOST_FACES = 24;
  const COMB_PIECES = Object.freeze(['circles', 'triangles', 'diamonds']);   // instead of hexagons
  // What a placed tile keeps besides its name and place (layers-model.js normalizeRef).
  function ownOf(name, raw) {
    if (name !== 'comb') return {};
    const faces = [...new Set((Array.isArray(raw.faces) ? raw.faces : []).filter((face) => /^[a-z]{2,16}$/.test(face)))].slice(0, MOST_FACES);
    return { faces: faces.length ? faces : [...COMB_FACES], ...(COMB_PIECES.includes(raw.pieces) ? { pieces: raw.pieces } : {}) };
  }

  // What a widget on the screen can wear (js/layers/layer-wear.js), by the look of the dashboard it is, and the
  // files a light page takes along when one of its widgets wears something.
  const WEARS = Object.freeze({ timer: 'timer-edge', heat: 'heat-alarm', rain: 'rain-umbrella' });
  const WEAR_FILES = Object.freeze({
    css: ['components/DecorLive/DecorLive.css'],
    js: [...LIVE_DATA, 'js/comb/comb-read.js', 'js/look/tile-decor-presets.js', 'js/look/tile-decor-light.js', 'js/look/tile-decor-layers.js', 'js/look/decor-live-model.js', 'js/look/decor-live.js', 'js/layers/layer-wear.js'],
  });
  const filesOf = (name) => (name === 'wear' ? WEAR_FILES : lite(name));

  const LITE = Object.freeze(Object.keys(TILES).filter((n) => !TILES[n].full).sort());
  const COPIES = Object.freeze(LITE.filter((n) => TILES[n].copies === true));

  return Object.freeze({ TILES, LITE, COPIES, COMB_FACES, WEARS, lite, filesOf, ownOf });
});
