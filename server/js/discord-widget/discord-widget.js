'use strict';
// Discord dashboard widget: live voice presence (current channel, its members +
// who's speaking, self mute / deafen / voice mode) with one-tap controls — mute,
// deafen, push-to-talk toggle, leave, mic & output volume — a voice-channel JOIN
// list grouped by server, and the audio-processing toggles. Every control goes
// through the allowlisted /actions/run dispatcher (the same discord* actions the
// Deck uses); the widget only READS state.
//
// EVENT-DRIVEN: instead of polling, the server SUBSCRIBEs to Discord's voice
// events and pushes fresh state over SSE (event: 'discord') → onSSE(). The widget
// only fetches once on mount (an instant first paint) and then idles until Discord
// actually changes — near-zero cost at rest. The Discord DESKTOP app must be
// running and the account linked in Settings → Streaming. Renders into
// .discord-widget-mount.
(function () {
  const { ICONS } = window.DiscordWidgetIcons;
  const { t, tiles, tabOf, anyTabOpen, applyLabels } = window.DiscordWidgetTabs;

  const el = makeEl;   // shared DOM factory from utils.js
  const api = apiJson; // shared fetch-JSON helper from utils.js

  const discordState = {
    connected: null,      // null = unknown, from /stream/discord/status
    username: '',
    voice: null,          // last voice state (from the mount fetch or an SSE push)
    channels: null,       // cached voice-channel list
    servers: null,        // the servers with their text channels, read with it
    channelsInflight: null,
    sounds: null,         // cached soundboard list (lazy: fetched when the tab opens)
    soundsInflight: null,
    previewAudio: null,   // shared <audio> for local sound auditions (one at a time)
    seeded: false,        // did the one-shot mount fetch run yet?
    // Roster: who's currently connected in each voice channel (Channels tab). Unlike
    // the event-driven voice state, this needs a GET_CHANNEL per channel, so it's
    // polled ONLY while the Channels tab is open and the page is visible (see
    // syncRosterPolling) — near-zero cost otherwise. Map<channelId, members[]>.
    roster: null,
    rosterInflight: null,
    rosterTimer: null,
    // Notification mirroring (opt-in): the feed's flags + a bounded item list.
    // Seeded lazily from GET /stream/discord/notifications the first time the tab
    // opens; new items then arrive over the `discord_notification` SSE event.
    notif: { enabled: false, hide: false, state: 'off' },  // state: 'off'|'ok'|'scope_missing'
    notifItems: null,        // null = not seeded yet
    notifInflight: null,
    notifUnread: 0,               // arrivals while another tab is open → red badge on the tab
    // Discord lets you set the volume of one person in your channel, and mute them
    // for yourself only — the thing you reach for when one friend is twice as loud
    // as everyone else. It has been available to community widgets since 4.11 and
    // had no control of its own here, so the only way to use it was to write a
    // widget. Someone asked where the setting was, which is a fair question to ask
    // about a feature with no setting.
    //
    // Tapping a name opens the controls under the list rather than in a popover: a
    // popover needs positioning, a dismiss rule and a z-index on a surface that is
    // often a touchscreen, and this widget already speaks in rows.
    openMember: '',       // id of the person whose controls are open, '' for none
    dragging: false,       // true while a finger/pointer is on the slider
  };

  const ROSTER_MS = 6000;


  const NOTIF_MAX = 30;
  const notifRevealed = new Set();   // ids tapped open while "hide content" is on
  // Avatar URLs that did not load. Discord hands one out for accounts with no
  // picture of their own and it does not always resolve, so a remembered URL is
  // never turned back into an <img>: without this every rebuild of the feed drew
  // the circle and then hid it again. Bounded — the feed itself is capped, and a
  // long session that somehow collects more than this starts the list over.
  const notifIconBad = new Set();
  // Member avatars that failed to load: the chip keeps the initial instead of
  // asking the CDN again on every rebuild. Bounded like notifIconBad.
  const avatarBad = new Set();
  const NOTIF_ICON_BAD_MAX = 200;

  // Open Settings → Streaming (from the widget's "not linked" notice).
  function openStreamingSettings() {
    openSettingsCategory('streaming');
  }

  // POST an allowlisted Deck action and flash the button. Refreshes the voice
  // state right after so the control reflects Discord immediately (before the SSE push).
  async function runAction(btn, action) {
    btn.disabled = true; btn.classList.remove('ok', 'err');
    const r = await api('/actions/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
    const ok = !!(r && r.ok);
    btn.classList.add(ok ? 'ok' : 'err');
    setTimeout(() => { btn.classList.remove('ok', 'err'); btn.disabled = false; }, 1200);
    if (tiles().length) { await pullVoice(); paint(); }
    return r;
  }

  const {
    ensure,
  } = window.DiscordWidgetSkeleton({ el, discordState, runAction, paint, openStreamingSettings, openDiscord });

  // Launch the Discord desktop app, then re-check a few times so the overlay clears
  // itself the moment the app becomes reachable (each /voice read re-arms the watch).
  async function openDiscord(btn) {
    btn.disabled = true;
    await api('/stream/discord/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    let tries = 0;
    const recheck = () => {
      if (!tiles().length) { btn.disabled = false; return; }
      pullVoice().then(() => {
        paint();
        tries += 1;
        if ((!discordState.voice || !discordState.voice.ok) && tries < 6) setTimeout(recheck, 2000);
        else btn.disabled = false;
      });
    };
    setTimeout(recheck, 2500);
  }

  // ── Favourite voice channels ───────────────────────────────────────────────
  const {
    splitFavourites, favIds, collapsedIds, isCollapsed, listStale, fmtNotifTime,
  } = window.DiscordWidgetLists;

  // Appended rather than prepended: a new favourite goes to the BOTTOM of the
  // pinned group, so starring a second channel never moves the first one out
  // from under the pointer that is about to click it.
  function toggleFav(id) {
    const key = String(id);
    if (typeof saveTileSetting !== 'function') return;
    const cur = favIds();
    const next = cur.includes(key) ? cur.filter((x) => x !== key) : cur.concat([key]);
    // Also from a widget on the screen, where the settings are read-only (utils.js).
    saveTileSetting({ discordFavChannels: next }).then((ok) => { if (!ok) renderWidgets(); });
    renderWidgets();
  }

  // ── Collapsing a server ────────────────────────────────────────────────────
  function saveCollapsed(next) {
    if (typeof saveTileSetting !== 'function') return;
    saveTileSetting({ discordCollapsedGuilds: next }).then((ok) => { if (!ok) renderWidgets(); });
    renderWidgets();
  }

  function toggleGuild(guildId) {
    const key = String(guildId || '');
    if (!key) return;
    const cur = collapsedIds();
    saveCollapsed(cur.includes(key) ? cur.filter(x => x !== key) : cur.concat([key]));
  }

  // One control for both halves of the request ("collapse all" and "expand
  // all"): while anything is open it closes everything, and once everything is
  // closed it opens everything. Two buttons would mean one of them is always
  // the no-op you just pressed.
  function toggleAllGuilds(ids) {
    const known = (ids || []).filter(Boolean).map(String);
    if (!known.length) return;
    const anyOpen = known.some(id => !isCollapsed(id));
    if (!anyOpen) { saveCollapsed(collapsedIds().filter(id => !known.includes(id))); return; }
    const cur = collapsedIds();
    saveCollapsed(cur.concat(known.filter(id => !cur.includes(id))));
  }

  const {
    memberChip, memberShape, fillMembers, fillMemberCtl, callTitle,
  } = window.DiscordWidgetCallPeople({ el, discordState, runAction, paint, avatarBad, NOTIF_ICON_BAD_MAX });

  const {
    paintChannels,
  } = window.DiscordWidgetChannelList({ el, discordState, runAction, toggleFav, toggleGuild, toggleAllGuilds, memberChip, memberShape });

  // Audition a sound locally from Discord's public CDN, without broadcasting it to
  // a voice channel. Guild sounds stream from the CDN; a built-in default sound or
  // a network hiccup simply no-ops. One shared <audio>, replaced on each play.
  function previewSound(id) {
    if (!/^\d+$/.test(String(id))) return;
    try {
      if (discordState.previewAudio) discordState.previewAudio.pause();
      discordState.previewAudio = new Audio('https://cdn.discordapp.com/soundboard-sounds/' + id);
      discordState.previewAudio.volume = 0.8;
      discordState.previewAudio.play().catch(() => { /* autoplay/network blocked → ignore */ });
    } catch { /* ignore */ }
  }

  const {
    paintSoundboard,
  } = window.DiscordWidgetSoundTiles({ el, discordState, runAction, previewSound, paint });

  function replyTo(from, id) { chatTab.replyTo(from, id); }

  const {
    paintNotifs,
  } = window.DiscordWidgetNotificationFeed({ el, discordState, paint, openStreamingSettings, notifIconBad, notifRevealed, NOTIF_ICON_BAD_MAX, replyTo });

  const { paintTabRow } = window.DiscordWidgetTabRow({ tabOf });
  const permission = window.DiscordWidgetPermission({ t, api, discordState, paint });
  const callKeys = window.DiscordWidgetCallKeys({ el, t, ICONS, discordState, paint, runAction, permission });
  const { paintLeave } = window.DiscordWidgetLeaveKey({ t, ICONS, discordState, runAction, say: callKeys.say });
  const { paintDevices } = window.DiscordWidgetDevicePicks({ el, t, ICONS, api, discordState, tabOf, paint, runAction });
  const store = window.DiscordWidgetChatStore({ tiles, tabOf, api, discordState, paint, permission });
  const chatTab = window.DiscordWidgetChatTab({ el, t, ICONS, fmtNotifTime, discordState, paint, store, permission });

  // Seed the feed (flags + recent buffer) — once, lazily, when the tab first
  // opens. Newest first; live items then prepend via onNotification().
  function loadNotifs() {
    if (discordState.notifInflight) return discordState.notifInflight;
    discordState.notifInflight = api('/stream/discord/notifications').then(d => {
      if (d && d.ok) {
        discordState.notif = { enabled: !!d.enabled, hide: !!d.hide, state: d.state || 'off' };
        discordState.notifItems = Array.isArray(d.items) ? d.items.slice(-NOTIF_MAX).reverse() : [];
      } else if (discordState.notifItems === null) discordState.notifItems = [];
    }).catch(() => { if (discordState.notifItems === null) discordState.notifItems = []; })
      .finally(() => { discordState.notifInflight = null; });
    return discordState.notifInflight;
  }

  function syncNotifsLoad() {
    // The Chat tab lists who wrote lately from the same feed.
    if ((anyTabOpen('notifs') || anyTabOpen('chat')) && discordState.connected === true && discordState.notifItems === null && !discordState.notifInflight) {
      loadNotifs().then(paint);
    }
  }

  // Live push (SSE `discord_notification`): prepend + cap. An arriving item also
  // proves the subscription is live, whatever the last seeded flags said.
  function onNotification(item) {
    if (!item || typeof item !== 'object') return;
    if (discordState.notifItems === null) discordState.notifItems = [];
    discordState.notifItems.unshift(item);
    if (discordState.notifItems.length > NOTIF_MAX) discordState.notifItems.length = NOTIF_MAX;
    discordState.notif.enabled = true;
    discordState.notif.state = 'ok';
    if (!anyTabOpen('notifs')) discordState.notifUnread += 1;   // no badge while a tile is showing the feed
    if (tiles().length) paint();
  }

  // Soundboard list — fetched once (lazily, the first time the tab is opened while
  // Discord is reachable), then cached. Degrades to [] when Discord is offline.
  function loadSounds() {
    if (discordState.soundsInflight) return discordState.soundsInflight;
    discordState.soundsInflight = api('/stream/discord/sounds').then(d => {
      discordState.sounds = (d && d.ok && Array.isArray(d.sounds)) ? d.sounds : [];
    }).catch(() => { discordState.sounds = []; }).finally(() => { discordState.soundsInflight = null; });
    return discordState.soundsInflight;
  }

  // Lazily load the soundboard the first time its tab is opened while Discord is up.
  // One-shot (no polling): once `sounds` is an array it never refetches until reset.
  function syncSoundsLoad() {
    if (anyTabOpen('soundboard') && discordState.connected === true && discordState.voice && discordState.voice.ok && discordState.sounds === null && !discordState.soundsInflight) {
      loadSounds().then(paint);
    }
  }

  function paint() {
    const linked = discordState.connected === true;
    const live = !!(discordState.voice && discordState.voice.ok);
    const inChan = live && discordState.voice.channel;
    tiles().forEach(tile => {
      const mount = tile.querySelector('.discord-widget-mount');
      if (!mount) return;
      ensure(mount);
      applyLabels(mount);   // keep static labels in the current UI language
      mount.querySelector('.dc-wrap').classList.toggle('dc-off', !linked);
      mount.querySelector('.dc-user').textContent = linked ? (discordState.username || '') : '';

      const pill = mount.querySelector('.dc-pill');
      pill.classList.toggle('in-voice', !!inChan);
      mount.querySelector('.dc-pill-txt').textContent =
        !linked ? t('twitch_notlinked', 'Not linked')
          : inChan ? callTitle()
            : t('discord_w_idle', 'Not in a channel');

      const notice = mount.querySelector('.dc-notice');
      if (notice) notice.hidden = linked;

      // "Open Discord" overlay: linked, but the desktop app isn't reachable (a
      // loaded voice state that came back not-ok). Not shown until voice is known,
      // so it doesn't flash before the first read resolves.
      const launch = mount.querySelector('.dc-launch');
      if (launch) launch.hidden = !(linked && discordState.voice && discordState.voice.ok === false);

      // Tabs: each tile reflects ITS OWN open tab, so two Discord tiles can show
      // two different ones at the same time.
      const tab = tabOf(mount);
      mount.querySelectorAll('.dc-tab').forEach(tb => tb.classList.toggle('is-active', tb.dataset.dtab === tab));
      mount.querySelectorAll('.dc-panel').forEach(p => { p.hidden = p.dataset.dtab !== tab; });
      const badge = mount.querySelector('.dc-tab-badge');
      if (badge) {
        badge.hidden = discordState.notifUnread <= 0;
        badge.textContent = discordState.notifUnread > 9 ? '9+' : String(discordState.notifUnread);
      }

      // Mute
      const mute = mount.querySelector('.dc-mute');
      const muted = !!(live && discordState.voice.mute);
      mute.classList.toggle('is-on', muted);
      mute.querySelector('.dc-btn-ico').innerHTML = muted ? ICONS.micOff : ICONS.micOn;
      mute.querySelector('.dc-btn-lbl').textContent = muted ? t('twitch_mic_unmute', 'Unmute') : t('twitch_mic_mute', 'Mute');
      // Deafen
      const deaf = mount.querySelector('.dc-deaf');
      const deafened = !!(live && discordState.voice.deaf);
      deaf.classList.toggle('is-on', deafened);
      deaf.querySelector('.dc-btn-ico').innerHTML = deafened ? ICONS.deafOff : ICONS.deafOn;
      deaf.querySelector('.dc-btn-lbl').textContent = deafened ? t('discord_w_undeafen', 'Undeafen') : t('discord_w_deafen', 'Deafen');
      // Push-to-talk / voice activity (label shows the CURRENT mode)
      const ptt = mount.querySelector('.dc-ptt');
      const isPtt = !!(live && discordState.voice.mode === 'PUSH_TO_TALK');
      ptt.classList.toggle('is-on', isPtt);
      ptt.querySelector('.dc-btn-ico').innerHTML = isPtt ? ICONS.ptt : ICONS.vad;
      ptt.querySelector('.dc-btn-lbl').textContent = isPtt ? t('deck_opt_ptt', 'Push-to-talk') : t('deck_opt_vad', 'Voice activity');
      paintLeave(mount);
      paintDevices(mount);

      // Volumes
      const inVal = mount.querySelector('.dc-vol-in .dc-vol-val');
      if (inVal) inVal.textContent = (live && discordState.voice.inputVolume != null) ? String(discordState.voice.inputVolume) : '—';
      const outVal = mount.querySelector('.dc-vol-out .dc-vol-val');
      if (outVal) outVal.textContent = (live && discordState.voice.outputVolume != null) ? String(discordState.voice.outputVolume) : '—';

      // Audio effects
      mount.querySelectorAll('.dc-effect').forEach(row => {
        const on = !!(live && discordState.voice.features && discordState.voice.features[row.dataset.feature]);
        row.setAttribute('aria-checked', String(on));
      });

      // Current call (Controls tab): title + members with live speaking. Hidden when
      // not in a call.
      const call = mount.querySelector('.dc-call');
      if (call) {
        call.hidden = !inChan;
        if (inChan) {
          call.querySelector('.dc-call-label').textContent = callTitle();
          fillMembers(call.querySelector('.dc-call-members'));
          fillMemberCtl(call.querySelector('.dc-call-mctl'));
        } else {
          discordState.openMember = '';   // left the call: nothing to point at any more
        }
      }

      paintTabRow(mount);
      callKeys.paintCallKeys(mount);
      paintChannels(mount);
      paintSoundboard(mount);
      paintNotifs(mount);
      chatTab.paintChat(mount);
    });
    syncRosterPolling();   // start/stop the Channels-tab roster poll to match the current view
    syncSoundsLoad();      // lazily load the soundboard the first time its tab is opened
    store.syncChats();     // read the chats on screen, and keep them current
    syncNotifsLoad();      // lazily seed the notification feed the first time its tab is opened
  }

  // Voice-channel list, deduped across the multi-pass layout init ([] when Discord is offline).
  function loadChannels() {
    if (discordState.channelsInflight) return discordState.channelsInflight;
    discordState.channelsInflight = api('/stream/discord/channels').then(d => {
      discordState.channels = (d && d.ok && Array.isArray(d.channels)) ? d.channels : [];
      discordState.servers = Array.isArray(d?.guilds) ? d.guilds : [];
    }).catch(() => { discordState.channels = []; discordState.servers = []; }).finally(() => { discordState.channelsInflight = null; });
    return discordState.channelsInflight;
  }

  async function pullVoice() {
    const v = await api('/stream/discord/voice');
    discordState.voice = (v && typeof v === 'object') ? v : null;
  }

  // Fetch the per-channel roster (who's in each voice channel) into a Map. Keeps the
  // previous roster on a transient failure so the strip doesn't flicker empty.
  function loadRoster() {
    if (discordState.rosterInflight) return discordState.rosterInflight;
    discordState.rosterInflight = api('/stream/discord/roster').then(d => {
      if (d && d.ok && Array.isArray(d.channels)) {
        const map = new Map();
        d.channels.forEach(c => { if (c && c.id) map.set(String(c.id), Array.isArray(c.members) ? c.members : []); });
        discordState.roster = map;
      }
    }).catch(() => { /* keep last roster on a transient blip */ })
      .finally(() => { discordState.rosterInflight = null; });
    return discordState.rosterInflight;
  }

  // Poll the roster ONLY while the Channels tab is open, Discord is linked, the page
  // is visible and a tile is placed — so the per-channel GET_CHANNEL reads never run
  // when nobody's looking (keeps the integration lightweight).
  function rosterWanted() {
    return anyTabOpen('channels') && discordState.connected === true && !document.hidden && tiles().some(onVisiblePage);
  }

  function syncRosterPolling() {
    if (rosterWanted()) {
      if (discordState.rosterTimer) return;                          // already polling
      discordState.rosterTimer = setInterval(() => { loadRoster().then(paint); }, ROSTER_MS);
      loadRoster().then(paint);                         // instant first fill on open
    } else if (discordState.rosterTimer) {
      clearInterval(discordState.rosterTimer); discordState.rosterTimer = null;
      discordState.roster = null;                                    // drop stale membership; reopening refetches
    }
  }

  // One-shot seed on mount: status + voice + channels for an instant first paint.
  // After this, live changes arrive via onSSE() — the widget never polls.
  async function seed() {
    if (!tiles().length) return;
    const s = await api('/stream/discord/status');
    if (s) { discordState.connected = !!s.connected; discordState.username = s.login || ''; permission.learnScopes(s); }
    if (discordState.connected) {
      await pullVoice();
      // Load the channel list once Discord is actually reachable (voice.ok). If it
      // drops (app closed), forget the cached list so it reloads when it returns.
      if (discordState.voice?.ok) { if (listStale(discordState)) await loadChannels(); }
      else { discordState.channels = null; discordState.sounds = null; }
    } else {
      discordState.voice = null; discordState.channels = null; discordState.sounds = null;
    }
    paint();
  }

  // Live push from the server's voice-event watch: fresh {connected, login, voice}.
  // Zero work happens here until Discord actually changes something.
  function onSSE(data) {
    if (!data || typeof data !== 'object') return;
    discordState.connected = !!data.connected;
    discordState.username = data.login || '';
    const wasIn = discordState.voice?.channel?.id;   // tells a move into another channel from any other push
    discordState.voice = (data.voice && typeof data.voice === 'object') ? data.voice : null;
    // Feed health rides the same event ('off' | 'ok' | 'scope_missing') so the
    // Notifications tab can point at the one-time re-link without polling.
    if (typeof data.notif === 'string') discordState.notif.state = data.notif;
    if (discordState.connected && discordState.voice?.ok) { if (listStale(discordState, wasIn)) loadChannels().then(paint); }
    else if (!discordState.connected) { discordState.channels = null; discordState.sounds = null; discordState.notifItems = null; notifRevealed.clear(); discordState.notifUnread = 0; }
    paint();
  }

  function renderWidgets() {
    // No tiles placed → park state so a later re-add re-seeds from scratch, and stop
    // the roster poll (syncRosterPolling sees no tiles → clears its timer).
    if (!tiles().length) { discordState.seeded = false; syncRosterPolling(); store.syncChats(); return; }
    paint();                                       // instant paint from cache
    if (!discordState.seeded) { discordState.seeded = true; seed(); }        // deduped across the multi-pass layout init
  }

  // Re-evaluate the roster poll when the page is hidden/shown (stop while hidden).
  document.addEventListener('visibilitychange', syncRosterPolling);

  // splitFavourites is published for the tests: this file cannot be required in
  // node (it reaches for browser globals at IIFE top level, unlike
  // js/phone/phone-view.js), so the suite lifts that one pure function out of the
  // source and runs it instead. Reaching the rendered list would need a linked
  // Discord account, which no test has.
  window.DiscordWidget = { renderWidgets, onSSE, onNotification, onChat: store.onChat, splitFavourites };
})();
