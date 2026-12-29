// The dashboard's live data: one connection to the engine's /sse stream, every event handed to the
// tile, widget or Deck key that shows it, a poll in its place while the stream is down, and the reload
// when the engine was updated under the page. One job, apart from the start-up in main.js, so it is a
// script of its own. It loads right after main.js and reads `need`, `alertToastCtx`, `showAlertToast`
// and `onAutoUpdate` from it.
'use strict';

// Real-time data (status, media, system, audio) uses Server-Sent Events.
// Falls back to conventional polling if EventSource is unavailable or the
// connection fails (e.g. older server build without /sse support).
(function initDataStream() {
  if (typeof EventSource === 'undefined') {
    startPollingFallback();
    return;
  }

  let es = null;
  let pollFallbackTimers = [];
  let reconnectDelay = 2000;
  let streamDropped = false;   // the stream errored since it last opened
  // The version this page was built for (the `?v=` of its scripts), else the first one reported. A
  // newer one in a status means the server updated under this page (typical for the Edge screen) or it
  // is the copy the app showed while the PC did not answer (sw.js): the stale JS must reload, or its
  // old normalizers can corrupt shared state on its next save (the v3.7→v4 layout corruption).
  let serverVersionSeen = '';
  try { serverVersionSeen = (new URL(document.currentScript.src).searchParams.get('v') || '').replace(/-[0-9a-z]+-[0-9a-z]+$/, ''); } catch { /* no version on the URL */ }
  // Reload FORWARD only, once per version, per tab session. A duplicate/stale
  // OLD server still answering the port (e.g. left running after an update)
  // makes the reported version flip-flop old↔new; reloading toward it would
  // loop forever — the symptom behind issue #78 in the iCUE iframe (whose SSE
  // reconnects often, so the fence is re-evaluated constantly). The
  // sessionStorage floor survives the reload so we never re-act on a jump we
  // already handled; the in-memory flag stops a double reload from several
  // status events arriving in the same tick.
  let versionReloadFired = false;
  const versionParts = (v) => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
  const versionIsNewer = (a, b) => {
    const pa = versionParts(a), pb = versionParts(b);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return true;
      if ((pa[i] || 0) < (pb[i] || 0)) return false;
    }
    return false;
  };
  const versionReloadFloor = () => {
    try { return sessionStorage.getItem('xenon.versionReloadedTo') || ''; } catch { return ''; }
  };

  function stopPollFallback() {
    if (pollFallbackTimers.length === 0) return;
    for (const id of pollFallbackTimers) clearInterval(id);
    pollFallbackTimers = [];
  }

  function startPollingFallback() {
    if (pollFallbackTimers.length > 0) return;
    if (need.status) { pollStatus();  pollFallbackTimers.push(setInterval(pollStatus,  3000)); }
    if (need.audio)  { fetchAudio();  pollFallbackTimers.push(setInterval(fetchAudio,  5000)); }
    if (need.media)  { fetchMedia();  pollFallbackTimers.push(setInterval(fetchMedia,  2000)); }
    if (need.system) { fetchSystem(); pollFallbackTimers.push(setInterval(fetchSystem, 7000)); }
  }

  function connect() {
    if (es) { try { es.close(); } catch {} }
    es = new EventSource('/sse');
    // Layer windows follow the widget layers' edit mode; MCP pairings and questions; the person's own Bit, its moves and the controls in its replies.
    for (const host of [window.LayerHost, window.McpDev, window.BitApp, window.BitCompanion, window.BitMoments, window.BitControls, window.DeckLiveData]) if (host) host.listen(es);

    let lastFgProcess = null;
    es.addEventListener('status', e => {
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      // Each consumer is isolated: a throw in one (e.g. Performance Mode) must NOT
      // skip the others below it (the Game Companion pill stopped updating because
      // it sat after PerfMode in a shared try/catch).
      const step = (fn) => { try { fn(); } catch (err) { /* one consumer's error must not block the rest */ } };
      // applyUI is the mic.js function for mic mute state; setOnline marks connectivity.
      step(() => { if (typeof applyUI === 'function') applyUI(data.muted); });
      // Relay to sandboxed SDK widgets (the bridge forwards only granted streams).
      step(() => { if (window.CustomWidget) window.CustomWidget.onData('status', data); });
      step(() => { if (window.StreamingPage && typeof window.StreamingPage.onMic === 'function') window.StreamingPage.onMic(data.muted); });
      step(() => { if (typeof setOnline === 'function') setOnline(); });
      // A partial status event (e.g. a bare {muted} from an older server's SSE
      // connect-seed) carries NO game info — reading `gaming`/`activity` from it
      // would register as "game ended" and hide the Companion pill / confuse
      // Performance Mode. Only feed the game-driven consumers from full payloads.
      const hasGameInfo = (data.gaming != null) || (data.gameRunning != null);
      // Pause ambient FX while a game / intensive app is presenting frames.
      step(() => { if (hasGameInfo) window.Deck?.refreshStates?.({ gameRunning: data.gameRunning === true }); if (hasGameInfo && typeof applyGameMode === 'function') applyGameMode(!!data.gaming); });
      // Performance Mode: suggest optimizing on a foreground-activity change.
      step(() => {
        if (!hasGameInfo || !window.PerfMode) return;
        if (typeof window.PerfMode.onStatus === 'function') window.PerfMode.onStatus(data.activity, data.process, data.gameRunning === true, data.gameProcess);
        else if (typeof window.PerfMode.onGaming === 'function') window.PerfMode.onGaming(!!data.gaming);
      });
      // Game Companion (opt-in): the pill follows the game being RUNNING (alive in
      // foreground OR background), not focused — so tapping the touchscreen doesn't
      // drop it, and it vanishes when the game exits. The name is the game process,
      // never a bystander like iCUE. Falls back to the old field for an older server.
      step(() => {
        if (!hasGameInfo || !window.GameCompanion) return;
        const running = (data.gameRunning != null) ? !!data.gameRunning : !!data.gaming;
        window.GameCompanion.onStatus(running, data.gameProcess || data.process);
      });
      // Bit (vitals pet): gaming truce + system-idle presence (idleSec rides the
      // status payload only while the pet is enabled server-side).
      step(() => { if (window.VitalsPet && typeof window.VitalsPet.onStatus === 'function') window.VitalsPet.onStatus(data); });
      // Ambient screensaver: whole-PC idle (idleSec) decides auto-start/dismiss so
      // it never fires while the user is active on another screen (only the
      // dashboard window's own events would otherwise be seen).
      step(() => { if (window.AmbientMode && typeof window.AmbientMode.onStatus === 'function') window.AmbientMode.onStatus(data); });
      // The same idle time and game state open or close the Ambient scene on
      // the other screens (wallpaper, screensaver: js/layers-shell/layers-shell.js).
      step(() => { if (window.LayersShell && typeof window.LayersShell.onStatus === 'function') window.LayersShell.onStatus(data); });
      // Greeting splash: same whole-PC idle signal decides PRESENCE, so a
      // day-part boundary crossed while nobody is there holds the greeting
      // instead of spending it on an empty room.
      step(() => { if (window.Ambient && typeof window.Ambient.onStatus === 'function') window.Ambient.onStatus(data); });
      // Deck Smart Profiles: auto-switch the shown profile to match the app in
      // focus. Guarded on change here so the 3s status beat costs nothing idle.
      step(() => {
        if (!hasGameInfo || data.process === undefined || data.process === lastFgProcess) return;
        lastFgProcess = data.process;
        if (window.Deck && typeof window.Deck.onForegroundProcess === 'function') window.Deck.onForegroundProcess(data.process);
      });
      // Vitals meters: bootAt is the boot fence — a last-refill stamp older than
      // the server's start reseeds to full (PC-off downtime is not neglect).
      step(() => { if (window.VitalsWidget && typeof window.VitalsWidget.onStatus === 'function') window.VitalsWidget.onStatus(data); });
      // Version fence: reload once when the server updated under this page (see
      // serverVersionSeen above). Deferred — not dropped — while the layout
      // editor is open or the user is typing (notes, chat, a settings field):
      // a reload would kill the gesture / lose the un-flushed text. Status
      // events keep coming every few seconds, so the reload lands as soon as
      // the user pauses.
      step(() => {
        if (!data.version || typeof data.version !== 'string') return;
        if (!serverVersionSeen) { serverVersionSeen = data.version; return; }
        if (data.version === serverVersionSeen) return;
        // Only ever reload toward a strictly NEWER version. A downgrade means a
        // stale/duplicate old server is answering — ignore it (and don't lower
        // the tracked version), or old↔new flip-flops would reload us forever (#78).
        if (!versionIsNewer(data.version, serverVersionSeen)) return;
        serverVersionSeen = data.version;
        // Already reloaded to this version (or newer) earlier this tab session?
        // Then this forward jump is the one we already acted on — don't reload
        // again (this is what actually breaks the iCUE dual-server loop).
        const floor = versionReloadFloor();
        if (floor && !versionIsNewer(data.version, floor)) return;
        if (versionReloadFired) return;
        if (document.body && document.body.classList.contains('layout-editing')) return;
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
        versionReloadFired = true;
        try { sessionStorage.setItem('xenon.versionReloadedTo', data.version); } catch { /* best-effort */ }
        location.reload();
      });
    });
    es.addEventListener('media', e => {
      try {
        const d = JSON.parse(e.data);
        applyMedia(d);
        // Deck keys bound to mediaPlaying/spotifyPlaying follow the live stream.
        if (window.Deck) window.Deck.refreshStates({
          mediaPlaying: !!(d && d.active && d.playbackStatus === 'Playing'),
          mediaSource: (d && d.app) || '',
        });
        // The waveform runs only while something is actually playing — paused
        // music is a still strip, not a dancing one.
        if (window.MediaViz) window.MediaViz.setPlaying(!!(d && d.active && d.playbackStatus === 'Playing'));
        // Relay to sandboxed SDK widgets (the bridge forwards only granted streams).
        if (window.CustomWidget) window.CustomWidget.onData('media', d);
      } catch {}
    });
    es.addEventListener('system', e => {
      try {
        const d = JSON.parse(e.data);
        applySystem(d);
        if (window.BootSplash) window.BootSplash.ready('data');
        if (window.FansWidget) window.FansWidget.onSSE(d);
        if (window.PowerWidget) window.PowerWidget.onSSE(d);
        if (window.PerfWidget) window.PerfWidget.onSystem(d);
        // Deck keys with a live 'sensor' badge (fan RPM / watts / temps).
        if (window.Deck && window.DeckModel && window.DeckModel.sensorsFromSystem) {
          window.Deck.refreshStates({ sensors: window.DeckModel.sensorsFromSystem(d) });
        }
        if (window.CustomWidget) window.CustomWidget.onData('system', d);
      } catch {}
    });
    // The live frame rate (server/performance/perf-stream.js): only while a game runs and a
    // perf tile is in use or a package holds the `perf` grant.
    es.addEventListener('perf', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.PerfWidget) window.PerfWidget.onPerf(d);
        if (window.CustomWidget) window.CustomWidget.onData('perf', d);
      } catch {}
    });
    // Ping and packet loss, when the tile was told to show them (server/performance/perf-net.js).
    es.addEventListener('perf_net', e => {
      try {
        if (window.PerfWidget) window.PerfWidget.onNet(JSON.parse(e.data));
      } catch {}
    });
    // A benchmark started or ended (server/performance/benchmark.js): one toast each.
    es.addEventListener('benchmark', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates({ benchmarkRunning: !!(d && d.running) });
        if (window.PerfWidget && !d.seed) window.PerfWidget.onBenchmark(d);
      } catch {}
    });
    // Drawing on the screen opened or closed (macOS, Linux): the shell's sheet.
    es.addEventListener('screen_draw', e => {
      try { if (window.LayersShell && typeof window.LayersShell.onDraw === 'function') window.LayersShell.onDraw(JSON.parse(e.data)); } catch {}
    });
    // The Xenon menu opened or closed over the screen: the shell's /menu window.
    // Each hears it alone: one that fails never keeps it from the others.
    es.addEventListener('screen_menu', e => {
      ['XenonSheet', 'LayersShell', 'UsageAskKey'].forEach((name) => { try { window[name]?.onMenu?.(JSON.parse(e.data)); } catch {} });
    });
    // Bit's vitals popup on this PC (macOS, Linux): the on-screen alerts window.
    es.addEventListener('vitals_nag', e => {
      try { if (window.LayersShell && typeof window.LayersShell.onVitalsPopup === 'function') window.LayersShell.onVitalsPopup(JSON.parse(e.data)); } catch {}
    });
    // What the Xenon menu shows changed: its panel, the "Main screen" tile and the Fans tile's line
    // read it again (js/menu/xenon-menu-panel.js, js/alerts/screen-tile.js, js/fans-widget/airflow-line.js).
    ['settings', 'captures', 'replay', 'recording', 'deck', 'airflow'].forEach((name) => {
      es.addEventListener(name, (e) => window.dispatchEvent(new CustomEvent('xenon-menu-changed', { detail: { name, data: e.data } })));
    });
    // The Xenon menu asked for with no shell to draw it over the screen (a
    // browser, a phone's dashboard): the same section, a page of Settings here. Never on a
    // layer page; a phone opens it only from its own Deck key (js/deck/deck.js
    // runClientAction) or tile.
    es.addEventListener('xenon_menu_panel', e => {
      try {
        if (!window.XenonMenuPanel || window.__xenonRemote || isLayerPage()) return;
        window.XenonMenuPanel.open((JSON.parse(e.data) || {}).section);
      } catch {}
    });
    // "Why does it stutter?" answered (Deck key or Bit): one toast.
    es.addEventListener('stutter_why', e => {
      try { if (window.PerfWidget) window.PerfWidget.onStutterWhy(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('exclusive_hint', e => {
      try { if (window.PerfWidget) window.PerfWidget.onExclusiveHint(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('fps_access', e => {
      try { if (window.PerfWidget) window.PerfWidget.onFpsAccess(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('game_guess', e => {
      try { if (window.PerfWidget) window.PerfWidget.onGameGuess(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('capture', e => {
      try { if (window.CaptureToast) window.CaptureToast.onCapture(JSON.parse(e.data)); } catch {}
      if (window.CaptureGallery) window.CaptureGallery.changed();
    });
    es.addEventListener('capture_marker', e => {
      try { if (window.CaptureToast && window.CaptureToast.onMarker) window.CaptureToast.onMarker(JSON.parse(e.data)); } catch {}
    });
    // A capture deleted or trimmed (from this screen, the phone or the voice):
    // an open gallery shows it.
    es.addEventListener('captures', () => {
      if (window.CaptureGallery) window.CaptureGallery.changed();
    });
    // A video being written down (capture-transcripts.js): ids and numbers only.
    es.addEventListener('transcript', e => {
      try { if (window.CaptureGallery) window.CaptureGallery.onTranscript(JSON.parse(e.data)); } catch {}
    });
    // A copy of a video being made (capture-export.js): ids and numbers only.
    es.addEventListener('capture_export', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.CaptureGallery) window.CaptureGallery.onExport(d);
        if (window.CaptureToast && window.CaptureToast.onExport) window.CaptureToast.onExport(d);
      } catch {}
    });
    // "Open the gallery" from Xenon AI or a Virtual Deck key. It opens on the
    // PC's screens: a paired phone opens it from its own Deck key instead of
    // having it pop up while the voice is used at the PC.
    es.addEventListener('gallery_open', e => {
      try {
        if (!window.CaptureGallery || window.__xenonRemote) return;
        const d = JSON.parse(e.data) || {};
        window.CaptureGallery.open({ filter: d.filter, id: d.id });
      } catch {}
    });
    // "Open the Game Companion" from a Deck key, its shortcut or the voice. On
    // the PC's screens only, like the gallery.
    es.addEventListener('game_companion', e => {
      try {
        if (!window.GameCompanion || window.__xenonRemote || isLayerPage()) return;
        window.GameCompanion.show(JSON.parse(e.data) || {});
      } catch {}
    });
    // A recording started or ended (server/screens/recorder.js): the Deck key lights, the
    // "Recording" card shows while it runs.
    es.addEventListener('recording', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck && window.DeckModel) window.Deck.refreshStates(window.DeckModel.recordingStates(d));
        if (window.CaptureToast) window.CaptureToast.onRecording(d);
      } catch {}
    });
    // The steps recorder started, counted a step or ended (server/screens/steps-recorder.js):
    // the Deck key lights, the "Recording steps" card shows while it runs.
    es.addEventListener('steps', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates({ stepsOn: !!(d && d.on) });
        if (window.CaptureToast) window.CaptureToast.onSteps(d);
      } catch {}
    });
    // Instant Replay on or off, saving, or failing (server/screens/replay.js): the Deck
    // key lights while it keeps; Settings shows the line under the switch.
    es.addEventListener('replay', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates({ replayOn: !!(d && d.on) });
        if (window.CaptureToast) window.CaptureToast.onReplay(d);
        window.dispatchEvent(new CustomEvent('xenon:replay', { detail: d }));
      } catch {}
    });
    es.addEventListener('battery', e => {
      // Wireless peripheral battery (Corsair via iCUE + Bluetooth) → the
      // Battery widget and the Deck's live 'sensor:battery:<name>' badges.
      try {
        const d = JSON.parse(e.data);
        if (window.BatteryWidget) window.BatteryWidget.onSSE(d);
        if (window.Deck && window.DeckModel && window.DeckModel.batteriesByName) {
          window.Deck.refreshStates({ batteries: window.DeckModel.batteriesByName((d && d.devices) || []) });
        }
        if (window.CustomWidget) window.CustomWidget.onData('battery', d);
      } catch {}
    });
    // Which apps are using the CPU / memory / GPU right now. Widget-only and
    // demand-driven: the server does not collect this at all unless some
    // installed package has been granted the `processes` stream, so on a normal
    // dashboard this event simply never arrives.
    es.addEventListener('processes', e => {
      try {
        if (window.CustomWidget) window.CustomWidget.onData('processes', JSON.parse(e.data));
      } catch {}
    });
    // Every hardware sensor by name. Widget-only and demand-driven like
    // `processes`: sent only while some package holds the `sensors` grant.
    es.addEventListener('sensors', e => {
      try {
        if (window.CustomWidget) window.CustomWidget.onData('sensors', JSON.parse(e.data));
      } catch {}
    });
    es.addEventListener('audio', e => {
      try {
        const d = JSON.parse(e.data);
        applyAudio(d);
        // Deck volume sliders track the live master volume while idle.
        if (window.Deck && d && d.speaker && Number.isFinite(Number(d.speaker.volume))) {
          window.Deck.refreshStates({ masterVolume: Number(d.speaker.volume) });
        }
        // ...and output-device keys follow which output is the default.
        if (window.Deck && d && !d.unavailable) {
          window.Deck.refreshStates({ outputDevice: (d.speaker && d.speaker.id) || '' });
        }
        if (window.CustomWidget) window.CustomWidget.onData('audio', d);
      } catch {}
    });
    // Real per-app peak meters from the native helper (opt-in in Settings, so this
    // event simply never arrives when the feature is off). Widget-only: nothing in
    // the built-in dashboard draws meters, so there is no applyX() here.
    es.addEventListener('audiolevels', e => {
      try {
        const d = JSON.parse(e.data);
        // `problem` rides the same event so a widget can explain a feed that
        // never starts (helper too old) instead of just showing dead meters.
        if (window.CustomWidget) {
          window.CustomWidget.onData('audioLevels', d && d.problem
            ? { peaks: {}, problem: d.problem, minVersion: d.minVersion || '' }
            : ((d && d.peaks) || {}));
        }
        // ...and the Media tile's waveform, a consumer of our own beside the granted SDK widgets.
        if (window.MediaViz) window.MediaViz.onLevels(d);
      } catch {}
    });
    es.addEventListener('discord', e => {
      // Live Discord voice state (event-driven, not polled) → the dashboard widget
      // and the Deck snapshot (keys bound to discordMuted/discordDeafened).
      try {
        const d = JSON.parse(e.data);
        if (window.DiscordWidget) window.DiscordWidget.onSSE(d);
        if (window.Deck) window.Deck.refreshStates({
          discordMuted: !!(d && d.voice && d.voice.mute),
          discordDeafened: !!(d && d.voice && d.voice.deaf), discordCameraOn: d?.voice?.camera === true, discordScreenOn: d?.voice?.screen === true,
          discordInputVolume: (d && d.voice && Number.isFinite(d.voice.inputVolume)) ? d.voice.inputVolume : NaN,
          discordOutputVolume: (d && d.voice && Number.isFinite(d.voice.outputVolume)) ? d.voice.outputVolume : NaN,
        });
        if (window.CustomWidget) window.CustomWidget.onData('discord', d);
      } catch {}
    });
    es.addEventListener('discord_notification', e => {
      // A single mirrored Discord notification (DM/mention) → the widget's feed.
      try {
        const d = JSON.parse(e.data);
        if (window.DiscordWidget && typeof window.DiscordWidget.onNotification === 'function') window.DiscordWidget.onNotification(d);
        if (window.CustomWidget && typeof window.CustomWidget.onDiscordNotification === 'function') window.CustomWidget.onDiscordNotification(d);
      } catch {}
    });
    es.addEventListener('discord_chat', e => { try { window.DiscordWidget?.onChat(JSON.parse(e.data)); } catch {} });   // a tile may be showing that chat
    es.addEventListener('homeassistant', e => {
      // Live Home Assistant state (event-driven, not polled) → the Smart Home
      // tile and the Energy widget (its `energy` selection rides the same event).
      try { const d = JSON.parse(e.data); if (window.SmartHome) window.SmartHome.onSSE(d); if (window.PowerWidget) window.PowerWidget.onHaSSE(d); if (window.CustomWidget) window.CustomWidget.onData('homeassistant', d); } catch {}
    });
    es.addEventListener('script_states', e => {
      // States any local script set over POST /state/set — a Deck key bound to
      // 'scriptState' (and its second face) follows them. Seeded on connect, so
      // a surface that opens after the script ran still draws the right face.
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates({ scriptStates: (d && d.states) || {} });
        // ...and to sandboxed SDK widgets granted the `scriptStates` stream, so a
        // widget can react to a state a script set (read-only: a widget publishes
        // its OWN states with deck.states instead).
        if (window.CustomWidget) window.CustomWidget.onData('scriptStates', d);
      } catch {}
    });
    es.addEventListener('ha_states', e => {
      // Live states for the HA entities Deck keys are bound to (the server
      // watches only the entity set the deck subscribed via /ha/deck-watch).
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates({ haStates: (d && d.states) || {} });
      } catch {}
    });
    es.addEventListener('wavelink', e => {
      // Live Wave Link mixer state → the Wave Link tile AND sandboxed SDK widgets
      // (the bridge forwards it only to packages granted the `wavelink` stream).
      try {
        const d = JSON.parse(e.data);
        if (window.WaveLinkWidget) window.WaveLinkWidget.onSSE(d);
        if (window.CustomWidget) window.CustomWidget.onData('wavelink', d);
      } catch {}
    });
    // Voicemeeter mixer state → SDK widgets granted that stream (no built-in tile draws it); Sonar → its tile and SDK widgets.
    es.addEventListener('voicemeeter', e => {
      try { if (window.CustomWidget) window.CustomWidget.onData('voicemeeter', JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('sonar', e => { try { const d = JSON.parse(e.data); if (window.SonarWidget) window.SonarWidget.onSSE(d); if (window.Deck) window.Deck.refreshStates({ sonarState: d }); if (window.CustomWidget) window.CustomWidget.onData('sonar', d); } catch {} });
    es.addEventListener('stocks', e => {
      // Live stock quotes → the Borsa widget and the ticker bar.
      try {
        const d = JSON.parse(e.data);
        if (window.StockWidget) window.StockWidget.onSSE(d);
        if (window.Ticker) window.Ticker.onStocks(d);
        if (window.CustomWidget) window.CustomWidget.onData('stocks', d);
      } catch {}
    });
    // Alerts that are only a pop-up, gated by the master Notifiche switch like every other
    // (the server handles any LED): a watched symbol past ±alertPercent, a followed team's
    // goal or full time, Airflow raising the fans enough to be heard (sent only while kept on; a tap opens Fans).
    const openFans = () => window.XenonMenuPanel && window.XenonMenuPanel.open('airflow');
    [['stocks_alert', 'stocks'], ['football_alert', 'football'], ['airflow_rise', 'airflowRise', openFans]].forEach(([name, build, open]) => {
      es.addEventListener(name, e => {
        try { showAlertToast(window.AlertToasts && window.AlertToasts[build](JSON.parse(e.data), alertToastCtx(), open)); } catch {}
      });
    });
    // A ring at the door (its card, under the Notifiche switch like every pop-up) and a Deck key's camera over the page: js/alerts/door-card.js.
    for (const type of ['home_ring', 'home_camera']) es.addEventListener(type, e => { try { window.DoorCard.onEvent(type, JSON.parse(e.data), alertToastCtx(), { ask: window.aiAsk, view: true, show: showAlertToast }); } catch {} });
    es.addEventListener('unifi_event', e => {
      // A UniFi Protect camera detected something: the tile badge flashes regardless (the server
      // only emits this when the user enabled camera notices), the pop-up follows Notifiche.
      try {
        const d = JSON.parse(e.data);
        if (window.UnifiProtect && typeof window.UnifiProtect.onNotification === 'function') window.UnifiProtect.onNotification(d);
        showAlertToast(window.AlertToasts && window.AlertToasts.unifi(d, alertToastCtx()));
      } catch {}
    });
    es.addEventListener('football', e => {
      // Live fixtures/results for the favorite teams → the Calcio widget. The
      // widget feeds the ticker itself (it composes the score chips).
      try { const d = JSON.parse(e.data); if (window.FootballWidget) window.FootballWidget.onSSE(d); if (window.CustomWidget) window.CustomWidget.onData('football', d); } catch {}
    });
    es.addEventListener('claude', e => {
      // Local Claude Code usage aggregate → the Xenon Pulse reactor widget.
      try { const d = JSON.parse(e.data); if (window.ClaudeWidget) window.ClaudeWidget.onSSE(d); if (window.CustomWidget) window.CustomWidget.onData('claude', d); } catch {}
    });
    // Ask ChatGPT (its conversation list, what is answering, the one conversation that changed) and
    // Antigravity (its sessions, approval cards and the tile's turns): each feed goes to its tile alone.
    es.addEventListener('chatgpt', e => { try { if (window.ChatGPTWidget) window.ChatGPTWidget.onSSE(JSON.parse(e.data)); } catch {} });
    es.addEventListener('antigravity', e => { try { if (window.AntigravityWidget) window.AntigravityWidget.onSSE(JSON.parse(e.data)); } catch {} });
    es.addEventListener('codex', e => {
      // OpenAI Codex: plan windows, usage, live sessions and approval cards. SDK
      // widgets get ONLY `sdk`, the server-built allowlist of numbers
      // (codex-bridge.js sdkProjection), never the tile payload.
      try {
        const d = JSON.parse(e.data);
        if (window.CodexWidget) window.CodexWidget.onSSE(d);
        if (window.ChatGPTWidget) window.ChatGPTWidget.onCodex(d);
        if (window.CustomWidget && d && d.sdk) window.CustomWidget.onData('codex', d.sdk);
      } catch {}
    });
    es.addEventListener('news', e => {
      // Merged headlines → the News widget (which feeds the ticker itself).
      try { const d = JSON.parse(e.data); if (window.NewsWidget) window.NewsWidget.onSSE(d); if (window.CustomWidget) window.CustomWidget.onData('news', d); } catch {}
    });
    // Tasks / calendar events: broadcast on save, consumed only by granted SDK
    // widgets (the dashboard's own tiles keep their local state). Notes ALSO
    // live-sync the real notes widget: without it a long-lived surface (the
    // Xeneon Edge kiosk) showed its boot-time snapshot forever (GitHub #72).
    // The Tasks tile and the calendar repaint from these too: a task or event
    // added on a phone, another screen or by the assistant shows up here, and
    // this screen's next edit no longer works from an old list.
    es.addEventListener('tasks', e => {
      try {
        const d = JSON.parse(e.data);
        if (typeof applyServerTasks === 'function' && d && Array.isArray(d.tasks)) applyServerTasks(d.tasks, d.seq);
        if (window.CustomWidget) window.CustomWidget.onData('tasks', d);
      } catch {}
    });
    es.addEventListener('notes', e => {
      try {
        const d = JSON.parse(e.data);
        if (typeof onNotesServerPush === 'function') onNotesServerPush(d);
        if (window.CustomWidget) window.CustomWidget.onData('notes', d);
      } catch {}
    });
    es.addEventListener('agenda', e => {
      try {
        const d = JSON.parse(e.data);
        if (typeof applyServerEvents === 'function' && d && Array.isArray(d.events)) applyServerEvents(d.events, d.seq);
        if (window.CustomWidget) window.CustomWidget.onData('agenda', d);
      } catch {}
    });
    if (need.events && !isLayerPage()) {
      es.addEventListener('calendar_reminder', e => { try { showReminder(JSON.parse(e.data)); } catch {} });
    }
    es.addEventListener('transfer', e => {
      // The whole transfer list, not a delta: a surface that reconnects is then
      // correct with no replay, and a file that arrives while this tile is
      // hidden still shows up the moment it is looked at.
      try { if (window.TransferWidget && window.TransferWidget.onState) window.TransferWidget.onState(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('transfer_progress', e => {
      // Progress for an upload happening on ANOTHER surface. The sender uses
      // its own XHR progress, which is ahead of the network.
      try { if (window.TransferWidget && window.TransferWidget.onProgress) window.TransferWidget.onProgress(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('disk_clean', e => {
      // Live progress for a background disk cleanup — real advancement, and a
      // page reloaded mid-cleanup re-attaches to it (the widget also re-reads
      // status.clean on its own poll).
      try { if (window.DiskWidget && window.DiskWidget.onCleanProgress) window.DiskWidget.onCleanProgress(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('devclean', e => {
      // Dev cleanup job progress (prune / model removal / .vhdx compaction).
      try { if (window.DevCleanWidget && window.DevCleanWidget.onProgress) window.DevCleanWidget.onProgress(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('disk_update', e => {
      // A disk overview learned something after it was drawn (the background
      // duplicate check finished): the widget refetches that drive.
      try { if (window.DiskWidget && window.DiskWidget.onDiskUpdate) window.DiskWidget.onDiskUpdate(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('guardian_alert', e => {
      // Guardian (opt-in): server-side threshold alert → friendly toast.
      try {
        if (typeof aiFeatureEnabled === 'function' && !aiFeatureEnabled('guardian')) return;
        const toast = window.AlertToasts && window.AlertToasts.guardian(JSON.parse(e.data), alertToastCtx());
        if (toast && window.XenonToast) window.XenonToast.show(toast);
        if (toast && window.Ambient && typeof window.Ambient.onGuardianAlert === 'function') window.Ambient.onGuardianAlert(toast.title);
      } catch {}
    });
    es.addEventListener('briefing', e => {
      // Proactive moment (game-session recap / sustained-thermal alert). The
      // server gates each type on its Settings toggle before broadcasting.
      try {
        if (window.Ambient && typeof window.Ambient.onBriefingMoment === 'function') window.Ambient.onBriefingMoment(JSON.parse(e.data));
      } catch {}
    });
    // A device was just paired. Shown on every open screen of the PC, so a
    // pairing nobody here asked for does not go unnoticed (the code alone
    // decides who pairs, and whoever types it first wins).
    // A file with the user's setup could not be read at this boot and was put
    // back from its daily copy (store-snapshots.js), or could not be put back.
    // Told once per boot on each screen.
    es.addEventListener('store_recovery', e => {
      try {
        const d = JSON.parse(e.data) || {};
        const seenKey = 'xenonStoreRecoverySeen';
        let seen = '';
        try { seen = localStorage.getItem(seenKey) || ''; } catch { /* storage off: show it */ }
        if (String(d.at) === seen || !Array.isArray(d.stores) || !d.stores.length) return;
        try { localStorage.setItem(seenKey, String(d.at)); } catch { /* best effort */ }
        const tr = (k, fb) => (typeof t === 'function' && t(k)) || fb;
        const lost = d.stores.find((s) => s.state === 'unrecoverable');
        const back = d.stores.find((s) => s.state === 'restored');
        if (typeof showHubToast !== 'function') return;
        if (back) {
          const m = String(back.from || '').match(/(\d{4})-(\d{2})-(\d{2})\.json$/);
          let day = m ? m[3] + '/' + m[2] + '/' + m[1] : '';
          try { if (m) day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(tr('locale', undefined) || undefined, { day: 'numeric', month: 'long' }); } catch { /* keep the plain date */ }
          showHubToast('Xenon', tr('store_restored_title', 'A saved copy was put back'), tr('store_restored', '').replace('{day}', day));
        }
        if (lost) showHubToast('Xenon', tr('store_unreadable_title', 'A file could not be read'), tr('store_unreadable', ''));
        const aside = d.stores.find((s) => s.state === 'set_aside');
        if (aside) showHubToast('Xenon', tr('store_unreadable_title', 'A file could not be read'), tr('store_set_aside', ''));
      } catch {}
    });
    // A device paired: the toast, and the first time where it is now (js/xenon-hints.js).
    es.addEventListener('remote_paired', e => {
      try { window.XenonHints?.paired(JSON.parse(e.data) || {}); } catch {}
    });
    es.addEventListener('deck', e => {
      // Another open dashboard saved a Deck change — adopt the server copy live,
      // so two clients can never drift apart between reloads.
      try {
        const d = JSON.parse(e.data);
        if (window.Deck && typeof window.Deck.onServerDeckRev === 'function') window.Deck.onServerDeckRev(d.rev);
      } catch {}
    });
    es.addEventListener('bit-messages', () => {
      if (window.BitMessages) window.BitMessages.check();
      if (window.BitTold) window.BitTold.sync();
    });
    es.addEventListener('settings', e => {
      // Another surface (Edge screen / browser / native app) saved the settings —
      // re-hydrate when the rev is newer than ours, so surfaces stay in sync live
      // instead of clobbering each other's whole-blob saves between reloads.
      try {
        const d = JSON.parse(e.data);
        if (typeof window._onServerSettingsRev === 'function') window._onServerSettingsRev(d.rev);
      } catch {}
    });
    es.addEventListener('obs', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.refreshStates(d);
        if (window.StreamingPage && typeof window.StreamingPage.onObs === 'function') window.StreamingPage.onObs(d);
        if (window.ObsWidget && typeof window.ObsWidget.onObs === 'function') window.ObsWidget.onObs(d);
        // Performance Mode: a live OBS stream/recording counts as a streaming session.
        if (window.PerfMode && typeof window.PerfMode.onObs === 'function') window.PerfMode.onObs(d);
        if (window.CustomWidget) window.CustomWidget.onData('obs', d);
      } catch {}
    });
    es.addEventListener('streamerbot', e => {
      // Live Streamer.bot global variables — Deck keys bound with an 'sbGlobal'
      // state reflect these (on/off follows the real value). Full map each push, so
      // a wholesale replace of the snapshot's sbGlobals is correct.
      try {
        const d = JSON.parse(e.data);
        if (window.Deck && typeof window.Deck.refreshStates === 'function') window.Deck.refreshStates({ sbGlobals: (d && d.globals) || {} });
        if (window.StreamerbotWidget && typeof window.StreamerbotWidget.onState === 'function') window.StreamerbotWidget.onState(d);
        if (window.CustomWidget) window.CustomWidget.onData('streamerbot', d);
      } catch {}
    });
    es.addEventListener('streamerbot_event', e => {
      // A single new Streamer.bot activity item (follow/sub/raid/cheer/…) → feed.
      try { if (window.StreamerbotWidget && typeof window.StreamerbotWidget.onEvent === 'function') window.StreamerbotWidget.onEvent(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('sdk_hook', e => {
      // An SDK widget's local webhook (POST /sdk/hook/<pkg>/<id>), for its package's granted frames only.
      try { if (window.CustomWidget && typeof window.CustomWidget.onHook === 'function') window.CustomWidget.onHook(JSON.parse(e.data)); } catch {}
    });
    // A widget's socket to a program on this PC; only the page that opened it delivers.
    es.addEventListener('sdk_socket', e => { try { window.CustomWidget?.onSocket?.(JSON.parse(e.data)); } catch {} });
    es.addEventListener('sdk_handler', e => {
      // A Deck key bound to a widget handler: to the package's frames; the first ack resolves the press.
      try { if (window.CustomWidget && typeof window.CustomWidget.onHandler === 'function') window.CustomWidget.onHandler(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('sdk_store', e => {
      // A widget's persistent store was written on another surface — re-mount this
      // surface's frames of that package so they re-read it (GitHub #109).
      try { if (window.CustomWidget && typeof window.CustomWidget.onStoreChanged === 'function') window.CustomWidget.onStoreChanged(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('sdk_options', e => {
      // A widget's own options were changed in the Xenon menu: its frames get the values.
      try { if (window.CustomWidget && typeof window.CustomWidget.onOptionsChanged === 'function') window.CustomWidget.onOptionsChanged(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('update_auto', e => { try { onAutoUpdate(JSON.parse(e.data)); } catch {} });
    es.addEventListener('widget_auto_updated', e => {
      // The server updated Store widgets by itself, or found one that needs the
      // user's approval (server/store-catalog/widget-auto-update.js).
      try { if (window.CustomWidget && typeof window.CustomWidget.onAutoUpdated === 'function') window.CustomWidget.onAutoUpdated(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('calls', e => {
      // Incoming calls: the whole ringing list, replaced wholesale, so a call
      // answered on another surface closes the card here too. A layer window
      // has no card to show and would ring a second time.
      if (isLayerPage()) return;
      try { if (window.CallModal && typeof window.CallModal.onCalls === 'function') window.CallModal.onCalls(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('phone', e => {
      // The paired phone's live call state. The ringing CARD comes over the
      // 'calls' event above; this one is what lets the widget say "in call"
      // and refresh its log once a call is over.
      try { if (window.PhoneWidget && typeof window.PhoneWidget.onSSE === 'function') window.PhoneWidget.onSSE(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('windows_notifications', e => {
      // Windows notification mirror: reader state change / full feed replacement.
      try { if (window.NotificationsWidget && typeof window.NotificationsWidget.onState === 'function') window.NotificationsWidget.onState(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('windows_notification', e => {
      // A single new Windows toast → prepend to the Notifications tile feed.
      try { if (window.NotificationsWidget && typeof window.NotificationsWidget.onItem === 'function') window.NotificationsWidget.onItem(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('obs_preview', e => {
      try {
        const d = JSON.parse(e.data);
        if (window.Deck) window.Deck.setScenePreview(d);
        if (window.StreamingPage && typeof window.StreamingPage.onObsPreview === 'function') window.StreamingPage.onObsPreview(d);
        if (window.ObsWidget && typeof window.ObsWidget.onObsPreview === 'function') window.ObsWidget.onObsPreview(d);
      } catch {}
    });
    es.addEventListener('obs_launching', e => {
      try { if (window.Deck) window.Deck.setObsLaunching(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('stt_silence', e => {
      // Server detected the user finished speaking — stop recording right away.
      try {
        const data = JSON.parse(e.data);
        if (typeof window._aiOnSttSilence === 'function') window._aiOnSttSilence(data.id);
      } catch {}
    });
    es.addEventListener('wake', () => {
      // The server heard "Hey Bit" — open the voice session (no-op when one
      // is already live; the server-side 409 guard covers multi-tab races).
      // Never from a layer window: the main dashboard opens it.
      if (isLayerPage()) return;
      if (typeof window._aiHandleWake === 'function') window._aiHandleWake();
    });
    es.addEventListener('page_hotkey', (e) => {
      // A global page shortcut was pressed on the PC. The server broadcasts the
      // target rather than resolving it: pages belong to a device's own layout,
      // so every dashboard watching decides for itself — a phone with different
      // pages, or none, ignores an id it does not have instead of jumping
      // somewhere arbitrary.
      try {
        const pager = window.DashboardPager;
        if (!pager) return;
        pager.navigate(JSON.parse(e.data).target);
      } catch {}
    });
    es.addEventListener('deck_shortcut', (e) => {
      // A step only a dashboard can do (sound, AI chat, mixer). The first one on this PC to
      // claim it runs it; the server refuses the claim to paired devices. A layer window is
      // a second copy of this PC's dashboard, so it never claims.
      if (isLayerPage() || typeof window.DeckClientRun !== 'function') return;
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      if (data?.action?.type === 'showDesktop' && !window.XenonNative?.isNative) return;   // the app's window alone can step aside
      const base = typeof SERVER !== 'undefined' ? SERVER : '';
      fetch(base + '/deck/shortcut-claim', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce: data && data.nonce }),
      }).then((r) => (r.ok ? r.json() : null)).then((r) => {
        if (r && r.ok) window.DeckClientRun(data.action);
      }).catch(() => { /* another dashboard, or nobody: the server reports it */ });
    });
    // What Bit asked to play in a Twitch, YouTube or Browser tile (js/windows-tiles/tile-play.js).
    // Layer windows take part: the tile may live on the screen, not the dashboard.
    if (window.TilePlay) window.TilePlay.listen(es);
    es.addEventListener('xenon_menu_failed', (e) => {
      if (isLayerPage() || typeof window.XenonMenuFailed !== 'function') return;
      try { window.XenonMenuFailed(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('deck_shortcut_failed', (e) => {
      if (isLayerPage() || typeof window.DeckShortcutFailed !== 'function') return;
      try { window.DeckShortcutFailed(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('spotlight_hotkey', () => {
      // Global search hotkey. Only the NATIVE kiosk can host the frameless
      // Tauri Spotlight window: it claims the hotkey (suppressing the server's
      // Edge-popup fallback) and asks the shell to open it via the same
      // scheme channel every other shell interaction uses. Browser tabs
      // ignore the event — the fallback popup covers them.
      // A layer window runs inside the shell too, but only the main window may
      // claim the hotkey, or the shell is asked to open Spotlight twice.
      const isNative = window.__XENON_NATIVE__ === true || window.isTauri === true;
      if (!isNative || isLayerPage()) return;
      try {
        // keepalive: the scheme navigation below starts (then gets cancelled
        // by the shell hook) — a plain fetch could be aborted by that race and
        // the server would open the Edge fallback ON TOP of the native window.
        fetch('/spotlight/claimed', { method: 'POST', keepalive: true }).catch(() => {});
        // With this launch's nonce, or the shell drops it (see native-bridge.js).
        window.location.href = (window.__xenonSignal || String)('xenon-app:spotlight-open');
      } catch { /* the Edge fallback fires */ }
    });
    es.addEventListener('speak_start', () => {
      // The server's voice playback actually began — switch the UI to "speaking".
      if (typeof window._aiOnSpeakStart === 'function') window._aiOnSpeakStart();
    });
    es.addEventListener('timer_update', e => {
      try {
        const data = JSON.parse(e.data);
        if (typeof onTimerUpdate === 'function') onTimerUpdate(data.timers);
        // Deck snapshot: timers keyed by label (shared projection in deck-model,
        // so the dashboard and the Virtual Deck popup count down identically).
        if (window.Deck && window.DeckModel && window.DeckModel.timersByLabel) {
          window.Deck.refreshStates({ timers: window.DeckModel.timersByLabel(data.timers) });
        }
      } catch {}
    });
    es.addEventListener('timer_done', e => {
      try {
        const data = JSON.parse(e.data);
        if (typeof onTimerDone === 'function') onTimerDone(data.id, data.label);
      } catch {}
    });
    es.addEventListener('timer_chime', e => {
      try {
        const data = JSON.parse(e.data);
        if (typeof onTimerChime === 'function') onTimerChime(data.id, data.label, data.every);
      } catch {}
    });

    es.onopen = () => {
      reconnectDelay = 2000;
      stopPollFallback();
      // A `settings` broadcast may have fired while we were disconnected — SSE
      // has no replay, so pull the current server rev and reconcile if we fell
      // behind. Fixes the native app showing stale/default settings (and a dead
      // ticker) after its stream dropped during a backend restart (issue #72).
      if (typeof window._reconcileSettingsAfterReconnect === 'function') {
        window._reconcileSettingsAfterReconnect();
      }
      if (window.LayersShell && typeof window.LayersShell.onStream === 'function') window.LayersShell.onStream();
      // The native app: it claims the search shortcut (spotlight-hotkey/claim.js) and says if the screens are off.
      if ((window.__XENON_NATIVE__ === true || window.isTauri === true) && !isLayerPage()) {
        fetch('/spotlight/claimed', { method: 'POST' }).catch(() => {});
        if (window.ambientFreeze && typeof window.ambientFreeze.reportScreens === 'function') window.ambientFreeze.reportScreens();
      }
      // Back after a drop: background widget frames mounted while the engine was
      // away hold an error page, so they are mounted again now.
      if (streamDropped && window.CustomWidget && typeof window.CustomWidget.onStreamBack === 'function') window.CustomWidget.onStreamBack();
      streamDropped = false;
    };

    es.onerror = () => {
      streamDropped = true;
      // On error EventSource auto-reconnects, but if we get repeated failures
      // fall back to polling so the UI never stays stale.
      if (es.readyState === EventSource.CLOSED) {
        startPollingFallback();
        setTimeout(() => { stopPollFallback(); connect(); }, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 30000);
      }
    };
  }

  // Trigger an immediate fetch for each needed data type so the UI is populated
  // before the first SSE push arrives.
  if (need.status) pollStatus();
  if (need.audio)  fetchAudio();
  if (need.media)  fetchMedia();
  if (need.system) fetchSystem();

  connect();
}());
