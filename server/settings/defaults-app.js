// What a new install starts with, third part: the app's gestures and zoom, starting with the
// system, updates, anonymous counts and the cards already seen.

const HUB_DEFAULTS_APP = Object.freeze({
  // Native app only: quick up-swipe from the bottom of the screen collapses the
  // kiosk to a slim strip and reveals the Windows desktop (native-bridge.js).
  swipeHomeGesture: true,
  // Native app only: the handle at the bottom that shows the desktop. The swipe works without it.
  homeHandle: true,
  // Native app only: interface scale (in-page CSS zoom) applied by native-bridge.js,
  // independent of the Windows display scale. 1 = 100%.
  nativeZoom: 1,
  // Native app only: hide the kiosk window while the machine is used over RDP
  // (monitor.rs watches SM_REMOTESESSION; native-bridge.js relays the toggle).
  coverButton: false,
  hideOnRdp: false,
  // Windows keeps a separate default for calls (Discord, Teams): true = moving
  // the output or input moves that one too, as Xenon always did.
  audioSetCommunications: true,
  // Open the dashboard in the default browser when the user signs in. The
  // switch in Settings (default on), shown only to a dashboard in a real browser.
  autoOpenBrowser: true,
  // The other half of that switch, and the engine's own: true once a dashboard
  // in a real browser at the PC asked for the tab (POST /startup/auto-open, its
  // only writer besides the move from the old scheduled task). The switch alone
  // cannot say it, being on for everyone by default: the app and a screen that
  // embeds the dashboard never ask, so they never get a browser tab at sign-in.
  autoOpenArmed: false,
  // The person chose the browser for the dashboard in the first question, and the app shows
  // widgets only: the tab at sign-in opens though the app starts too (browser-auto-open.js).
  // Engine-owned like autoOpenArmed: POST /api/starter/browser is its only writer.
  browserDashboard: false,
  // Anonymous version ping — ON by default for installs made from v4.8.0 onwards;
  // the switch is in Settings → Generale → Aggiornamenti. Sends only {version, os}
  // on the update check the app already makes; never the install id. See
  // server/updates/version-ping.js and docs/privacy.html.
  //
  // These defaults are read ONLY when settings.json does not exist yet (see the
  // `|| { ...DEFAULT_HUB_SETTINGS }` fallbacks), so this reaches a fresh install
  // and nothing else. `normalizeHubSettings` deliberately keeps the strict
  // `=== true` test, which means an existing install whose blob predates the key
  // stays OFF instead of being switched on by an update — it was documented to
  // those users as off-unless-you-choose. Do not relax that test to `!== false`.
  versionPing: true,
  // Announcements (js/store-supporters/hub-messages.js) and the paid-drop card (js/store-catalog/catalog-drop.js).
  // ON by default and normalized with `!== false`, which is the OPPOSITE of
  // versionPing above and deliberate: these are not a data opt-in, they are a
  // preference about being interrupted, and the honest default for a channel the
  // user can switch off in one tap is on. Both were localStorage-only before
  // v4.9.0 — per surface, and with no way back once muted (see the migration in
  // each module).
  hubMessages: true,
  catalogDrops: true,
  monthlyDrops: true,
  // Automatic updates (server/updates/auto-update.js). ON by default and normalized
  // with `!== false`, so existing installs get it with this update as well: it
  // sends nothing anywhere new (the release check already runs), it only
  // installs what the user would otherwise be asked to install, at a moment
  // they are not using the PC. One tap in Settings -> General turns it off.
  autoUpdate: true,
  // Which releases the updates follow: '' = this build's own track (a beta build
  // gets the next betas, a stable build only stable releases), 'stable' or 'beta'
  // when the user picked one in Settings -> General (server/updates/update-channel.js).
  updateChannel: '',
  // Store widgets update themselves (server/store-catalog/widget-auto-update.js). Same posture
  // as autoUpdate: ON, normalized with `!== false`, sends nothing anywhere new (it
  // reads the catalog the Store already reads). It never raises a widget's
  // permissions and never touches a theme, a page or a Deck: a version that asks
  // for more than was approved waits for the user, as an update always did.
  autoUpdateWidgets: true,
  // Counts an install of a catalog entry, with NO identifier attached: the hub
  // bumps a per-entry counter and discards the request (see community-installs.js).
  // Normalized `=== true` like versionPing, NOT `!== false` like the two above:
  // this is a new outbound report, so a fresh install starts on and an existing
  // one stays off until its owner chooses. Turning it on for everyone during an
  // update is the move that costs trust.
  catalogStats: true,
  // Bit may ask for a vote on something in real use (rating-votes.js).
  ratingAsks: true,
  // Anonymous feature counts (server/engine/usage-stats.js): which built-in features
  // run, as counters with no identifier, at most one report a day. Same posture
  // as catalogStats: `=== true`, so a fresh install starts on and an existing
  // one stays off until its owner chooses. Changed only from the PC itself (the
  // settings save below keeps the stored value for a paired device).
  usageStats: true,
  // Reading the charge of a device on a dongle means sending it a request. Same rule
  // as usageStats for a paired device: this is the PC owner's choice.
  batteryAskDevices: true,
  // The two startup cards' "don't show again": the What's New modal (the release
  // id the user dismissed) and the Discord invite card (a plain flag).
  //
  // Both lived ONLY in localStorage until v4.11.6, which made a permanent choice
  // exactly as durable as the browser's site data — a browser set to clear it on
  // exit, or a cleanup tool, put both cards back at every boot with the
  // dismissal gone. They also never crossed surfaces: the native WebView and a
  // browser tab are separate stores on the same URL, so each had to be told.
  // Reported on Discord. Same move hubMessages/catalogDrops made in v4.9.0.
  //
  // Empty/false on a fresh install: nobody has dismissed anything yet, and the
  // legacy key is promoted into these by the client on first hydrate (see
  // promoteLegacySeenFlags in server/js/settings/startup-cards.js), so an existing user does not have
  // to answer either card a second time.
  whatsNewSeen: '',
  releaseNotesSeen: '',
  notesAtBirth: '',   // written once, by a new install's first settings (updates/notices-at-birth.js)
  updateFailSeen: '',
  discordInviteSeen: false,
  // Voice channels pinned to the top of the Discord widget's Channels tab, as
  // Discord channel ids. Server-side rather than per-device on purpose: which
  // channels you care about is a fact about YOU, so it should follow you to the
  // phone and the Edge. Contrast the tile layout, which is per-device precisely
  // because the right answer differs from screen to screen.
  // Which servers the user has collapsed in the Discord widget's Channels tab,
  // by guild id. Remembered rather than reset per visit: someone with a dozen
  // servers collapses the ones they never join once, and a list that forgets
  // makes them do it again at every sign-in (asked for on Discord, Sep 2026 —
  // "so your not forever scrolling"). Guild ids, not names, so a renamed server
  // stays collapsed and two servers with the same name are told apart.
  discordFavChannels: Object.freeze([]),
  discordCollapsedGuilds: Object.freeze([]),
  discordFavOnly: false,
  // Whole servers starred in the Channels tab: every channel of one counts as a favourite.
  discordFavGuilds: Object.freeze([]),
  discordFavChats: Object.freeze([]),
  discordFavSounds: Object.freeze([]),
  // The System tile's Network card shows this PC's address on the local network. Off by default:
  // it is only shown on screens the user turns it on for (server/system/lan-address.js).
  networkShowIp: false,
});

module.exports = { HUB_DEFAULTS_APP };
