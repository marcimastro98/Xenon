# Xenon Widget SDK — build your own dashboard widget

**API version 1 · beta**

Anyone can build a widget for the Xenon dashboard: a small folder with a
manifest and an HTML page. Widgets run inside a **sandboxed iframe with no
network access** — everything they can see or do goes through a small,
versioned message bridge, and the user explicitly approves each widget's
permissions before it renders.

## Quick start

1. In Xenon, press **Edit dashboard** and tap **+** on a page. Choose the **Installed**
   filter and tap **Hello Xenon** under *Examples to install*: that installs
   `hello-xenon`, the reference widget this guide is based on (source in
   `server/sdk-example/hello-xenon/`), and puts it on the page. Adding a widget
   switches third-party widgets on (Xenon → Create and share) if they were off.
   Three smaller ones are easier to read first: `my-neon` (two options, no
   permission), `my-countdown` (options and dates) and `my-drink` (one stream).
2. To develop your own: create a folder under `server/data/widgets/<your-id>/`
   with a `manifest.json` and an `index.html`, then open **+** again. The panel
   reads the installed widgets every time it opens, so yours is listed under
   **Installed** and in its group (see `category`).

After editing a widget's files, use the tile's **Reload** button (↻, shown on the
tile in Edit dashboard) to reload the changed files. Each reload cache-busts the
widget's assets, so the edit shows up even on a surface you can't hard-refresh
(e.g. a touchscreen you cannot reach a keyboard on); reload on each surface you want updated.

A package folder looks like:

```text
server/data/widgets/
  my-widget/
    manifest.json
    index.html
    widget.js
    widget.css
    (images, fonts, …)
```

Two filenames are reserved. `__xenon-guard.js` is the first script of every
widget page: it removes WebRTC, because `connect-src` does not cover it and a
widget has no network of its own. `RTCPeerConnection` and the other `RTC*` names
do not exist in a widget, and the same goes for animated backgrounds.

The other is `__xenon-perf.js`. The host serves its own small
performance probe under that name inside every package (it measures long tasks,
and the frame rate for one second out of every twelve, and reports them to the
dashboard, so users can see which widget is using resources, it tells the dashboard what the sandbox refused, see
*From a web page to a widget*, and whether your page settled on a dark
`color-scheme`, see *Transparency and `color-scheme`*). A file with either name inside your package is ignored. The
probe never touches your DOM or globals beyond `window.__xenonPerf`, apart from
wrapping `console.error` so your error lines reach the author tools (your call
still runs as before), and you do not need to do anything to support it.

## Building with Claude Code, Codex or another coding assistant (v5.0)

If you write widget code with a coding assistant, connect it to Xenon and it can
do the whole loop itself: read this reference, write a starter, install the
widget, put it on your dashboard, read the errors it hits while it runs, look at
a picture of its tile, and fix what is wrong.

In Xenon, **Create and share → Build widgets with Claude Code or
Codex** has a **Connect** button for each. By hand:

```sh
claude mcp add --scope user xenon-widgets -- npx -y xenon-mcp   # Claude Code
codex mcp add xenon-widgets -- npx -y xenon-mcp                 # Codex
```

Any other MCP client runs `npx -y xenon-mcp` as a stdio server (Node.js 18+). In
Claude Code, `/plugin install xenon-widgets --marketplace marcimastro98/Xenon`
adds the same server plus a `build-widget` skill and a `build-look` skill for
themes and backgrounds. The first time the assistant
uses a tool, Xenon asks on the dashboard: **Let this tool build widgets?** The
connected tools are listed in that Settings card, where **Remove** ends one.

| Tool | What it does |
|---|---|
| `xenon_status` | Xenon's version, this SDK's version, whether widgets are on and a dashboard is open |
| `sdk_reference` | This document, by section |
| `new_widget` | A working starter in a new or empty folder |
| `check_widget` | The install checks without installing: package rules, sandbox, Store review notes |
| `install_widget` | Install or update from the folder, put it on your dashboard and show its page |
| `widget_issues` | Errors, blocked requests, whether its permissions are approved, how heavy it is, what its tile cuts off |
| `widget_screenshot` | A picture of the tile on screen now |
| `my_widgets` | Your own widgets; with an id and a folder, writes one out to keep working on it |
| `share_widget` | A share code, plus the Store review notes |
| `preset_reference` | Xenon 5.3: the rules of a theme, animated background, package, page, Deck profile, top bar or icon pack, with an example |
| `check_preset` | Xenon 5.3: the import checks, design and performance notes, and the share code |
| `import_preset` | Xenon 5.3: opens it in the import window on the dashboard, where the person confirms it |
| `dashboard_screenshot` | Xenon 5.3: a picture of the whole dashboard on screen now |

The folder's name is the widget id unless the tool is given `id`. Limits are the
same as any package: 40 files, 512 KB each, 3 MB in all.

What it does not do: it never approves a widget's permissions (you still do, on
the dashboard); it reads, changes and shares only widgets you made, never Store
downloads or share codes; it works only from the PC running Xenon, never from a
paired phone. An error thrown in widget code reaches it as `Script error.`,
because the sandbox is another origin: wrap code in `try`/`catch` and
`console.error` the message, which arrives in full. The screenshot is that box of
the screen, so a window over the dashboard shows in it, and it is not available on
Linux under Wayland. A widget placed as a desktop widget (outside the dashboard
window) does not report errors or pictures yet.

## manifest.json

```json
{
  "api": 1,
  "id": "my-widget",
  "name": "My Widget",
  "version": "1.0.0",
  "author": "You",
  "description": "One or two sentences shown in the picker and permission dialog.",
  "entry": "index.html",
  "streams": ["system", "media"],
  "actions": ["media", "volume", "mic"],
  "hosts": ["api.example.com"],
  "userHosts": [{ "id": "nas", "label": "NAS address", "scope": "private" }],
  "hooks": ["my-event"],
  "storage": true,
  "storageGroup": "my-widget-set",
  "secrets": true,
  "shape": { "preset": "hexagon" },
  "icon": ["M3 10h7c3 0 4-8 6-8s2 8 5 8", "M3 16h18", "M3 21h11"],
  "category": "system",
  "size": "wide",
  "deck": {
    "actions": [
      { "id": "quiet", "name": "Quiet mode",
        "steps": [
          { "action": { "type": "volume", "mode": "mute" } },
          { "action": { "type": "micMute", "mode": "mute" }, "delayMs": 200 }
        ] }
    ],
    "states": [{ "id": "alert", "name": "Alert active" }]
  }
}
```

| Field | Required | Notes |
|-------|----------|-------|
| `api` | yes | Must be `1`. The bridge protocol is versioned; future hosts stay compatible with declared versions. |
| `id` | no | If present, must equal the folder name. Folder name rules: `^[a-z0-9][a-z0-9-]{1,40}$`. |
| `name` | yes | ≤ 60 chars. |
| `version`, `author`, `description` | no | Shown to the user (description ≤ 200 chars). |
| `entry` | no | HTML entry document, defaults to `index.html`. Must live in the package root. |
| `streams` | no | Data streams you request: `status`, `system`, `network`, `media`, `audio`, `audioLevels`, `audioSpectrum`, `wavelink`, `voicemeeter`, `sonar`, `stocks`, `football`, `news`, `claude`, `codex`, `obs`, `discord`, `discordChannels`, `discordSoundboard`, `discordNotifications`, `streamerbot`, `homeassistant`, `twitchWatch`, `twitchChat`, `youtubeLive`, `youtube`, `tasks`, `notes`, `agenda`, `weather`, `battery`. *Capability reference* below is generated from the code and is the list that cannot go stale. See *Hardware sensors* for fans/power/battery. |
| `surface` | no | `"tile"` (default) or `"ambient"` — an ambient package renders fullscreen as an Ambient/screensaver scene instead of a dashboard tile (see *Ambient scenes*). |
| `tile` | no | `false` → the widget **lives only in the top bar** (or on Deck keys): it is never offered or placed as a dashboard tile or a widget on the screen, and runs in a hidden service frame instead (`background` is implied). Use it when a tile would only be an empty box, such as a badge that shows device batteries. Honoured only with a capability that runs without a tile (`badge`, `mini`, `topbarButton`, `island: { "dynamic" | "full": true }`, `deck.handlers`), otherwise ignored, so a widget always has somewhere to run. Leave it out (or `true`) for a widget that may also sit on a page. Three choices: page only (no bar capability), bar only (`"tile": false`), both (a bar capability + `"background": true`). A tile already on a page from an older version says where the widget went. Older Xenon ignores the key and still lets it be placed. (v5.3) |
| `actions` | no | Action categories you request: `media`, `volume`, `audioDevice`, `mic`, `lighting`, `chroma`, `wavelink`, `voicemeeter`, `sonar`, `spotify`, `steam`, `obs`, `discord`, `homeassistant`, `twitch`, `youtube`, `youtubePlayer`, `streamerbot`, `url`, `browser`, `watch`, `tasks`, `soundboard`. *Capability reference* below is generated from the code and is the list that cannot go stale. |
| `hosts` | no | Up to 8 exact hostnames the widget may reach **through the host-mediated fetch proxy** (see *Network*). Loopback/link-local names are rejected at install time. |
| `localPorts` | no | Up to 4 ports of **a program on this PC** the widget may read through the host (a game's telemetry, a small server your widget ships): whole numbers from 1024 to 65535, no host name. Read only (GET, or a WebSocket you send short text on). Xenon's own ports and ports where one request can take over the PC are refused. Its own line in the install window. See *A program on this PC*. (v5.5) |
| `localAsApp` | no | `true`, with `localPorts` → your WebSocket to that program connects **as an app**, with no web origin, for a program that turns web pages away (`program_refused`, status 403). The install window says so. See *A program on this PC*. (v5.5.1) |
| `userHosts` | no | Up to 4 addresses **the user types in**, for servers you can't know in advance (a NAS, Docker, a printer). Each is `{ id, label, scope }` — `id` (`^[a-z0-9][a-z0-9-]{0,40}$`) is what you read the value back under, `label` (≤ 60 chars) is the text above the field, `scope` is `"private"` (default — LAN only) or `"any"`. See *User-supplied addresses*. |
| `hooks` | no | Up to 8 hook ids (`^[a-z0-9][a-z0-9-]{0,40}$`) the widget may receive local webhook events on (see *Local webhooks*). |
| `deck` | no | Deck contributions: up to 8 `actions` (macros of ≤ 10 steps, each step restricted to the same low-risk action set as `actions`), up to 8 `states` the widget publishes, and up to 8 `handlers` — Deck keys answered by your own code, with up to 4 declared params each (see *Deck integration* and *Handler actions*). |
| `background` | no | `true` + declared `deck.handlers`, `badge`, `mini`, `topbarButton`, and/or `island: { "dynamic": true }` or `island: { "full": true }` → the host may run your package in a hidden **service frame** so its Deck keys, badge or Dynamic Island activity keep working with no tile on screen. Ignored without one of those capabilities. At most **8** packages run this way at once (4 before v5.1), ranked by need: granted Deck keys first, then a badge, mini slot or bar button, then Dynamic Island activities; within each, a widget with `"tile": false` first, since it has no tile to fall back on. A package the user switched off in Settings → Top bar → Apps and widgets in the bar keeps a frame only for its Deck keys. One left out works only while its tile is on screen, and Settings → Installed says so. |
| `files` | no | (next version) Up to 8 files or folders on this PC the widget may **read**, each `{ "kind": "file" \| "folder", "path": "<Documents>/notes/today.txt" }`, with the `files` stream. The person sees every path before allowing it. See *Files on this PC* (§3c-octies). |
| `storage` | no | `true` → your widget may keep a small persistent key/value store on this PC (its settings, chosen sources, last map view). Survives updates. See *Persistent storage*. |
| `storageGroup` | no | A shared-store id (`^[a-z0-9][a-z0-9-]{0,40}$`). Every widget declaring the same group reads/writes ONE store, so a set of sibling widgets can share config/cache. Implies `storage`. |
| `secrets` | no | `true` → your widget may store API keys in a **write-only** vault and use them via `{{secret:NAME}}` in proxied requests, so a published package ships no keys. See *Secrets & API keys*. |
| `island` | no | `true` keeps the v4.6 **short plain-text line** API. `{ "dynamic": true }` requests the separate advanced permission for host-rendered Live Activities, timed takeovers and action buttons in **Full and Minimal**. `{ "full": true }` requests a third permission on top: activities that span the **whole top bar**. See *Dynamic Island*. |
| `badge` | no | `true` → your widget may show a small **always-on** text chip next to the clock, in both topbar chromes. `{ "action": true }` requests a separate permission on top: the chip becomes a **button** and tapping it tells your widget. Host-rendered, grant-gated — see *Persistent badge*. |
| `mini` | no | `true` → your widget may draw a **mini widget in the top bar's button row**, where the user placed it (Settings → Top bar → bar buttons). Same host-rendered block vocabulary as the Dynamic Island, in a smaller room. See *Mini slot*. |
| `topbarButton` | no | `true` → your widget may add **one button of its own to the top bar**: a label, an optional short glyph and a tooltip, drawn by Xenon. The user places, hides, renames and recolours it like the built-in buttons. See *Bar button*. (v5.0) |
| `clipboard` | no | `true` → your widget may **ask** to copy text to the system clipboard. It can never copy silently and can never read the clipboard: each copy shows a Xenon confirmation the user taps. See *Clipboard*. |
| `ai` | no | `true` → your widget may **ask a question to the AI the user chose for Bit** (Sparks, their own key, Ollama or their Claude/ChatGPT plan) and get the answer as text. One question at a time, a daily number per widget the user chooses, no tools and no history. See *Asking the AI*. (v5.0) |
| `accent` | no | `true` → your widget may tint the **dashboard accent colour** while it runs (the same channel the album-art accent uses). Accent only, never saved, released when your widget goes away. See *Dashboard accent*. |
| `expand` | no | `true` → your widget may **ask to fill the screen**, painting its tile over the whole dashboard, for content that genuinely needs the room (a board, a map, a game). Only in response to the user touching your widget; the way back out is drawn by Xenon. Ignored on an `ambient` package, which is already fullscreen. See *Filling the screen*. |
| `shape` | no | The **silhouette of your own tile**: `{ "preset": "hexagon" }` or your own closed SVG path, `{ "path": "M .5 0 L 1 .5 L .5 1 L 0 .5 Z" }`. Optional `"fit": "fit"` keeps the proportions instead of stretching, and `"inset"` (0–25) is extra safe margin in percent. Not a permission — it cannot reach past your tile — and the user's own shape for that tile always wins. Ignored on an `ambient` package. See *Tile shape*. |
| `category` | no | Where the "+" panel files your widget (v4.11.11): `"productivity"`, `"media"`, `"system"` or `"streaming"`, the same groups as Xenon's own widgets. Without it the panel uses the category of your widget's Store entry, and failing that it goes under *Other*. Every installed widget is also listed under the panel's **Installed** filter. Not a permission; any other value is dropped. |
| `size` | no | The shape your widget is drawn for, so a new tile of it starts in that shape instead of the default span: `"small"` (one value at a glance), `"medium"`, `"wide"` (a short strip), `"tall"` (a full-height column) or `"large"` (the main instrument of a page). Xenon turns it into columns and rows from the screen it lands on: on the 2560x720 Xeneon Edge a `wide` tile is about 750x220 px, on a 1920x1080 monitor it takes more columns. The user can still resize it, so the widget must still recompose at every size. Not a permission; any other value is dropped, and Ambient packages ignore it. (v5.0) |
| `pump` | no | **The pump screens your widget is drawn for** (the small LCD on an AIO cooler's pump): `true` means round and square, or list them, `["round"]`, `["round", "square", "wide"]`. Your widget then appears among the faces the user can give a pump in Xenon → Screens, and Bit can put it there. It runs as on the dashboard, with the permissions the user approved, and `placement` says `{ where: 'pump', shape }`. Draw for a small, often round screen seen from a metre away: one big thing, nothing near the edge of a round one (keep inside the circle), no taps (nobody touches a pump). Not a permission; any other value is dropped. (v5.3) |
| `pumpStyle` | no | **Your widget can be a pump screen's style.** With [`pump`](#manifestjson) as well, it is offered beside Xenon and Gauge in Xenon → Screens → the pump → Look, and then draws every line of that screen that shows the readings, the game, the song or the clock (a picture stays the user's own, and a line with a widget of its own keeps it). [`placement.line`](#4c-quater-where-your-widget-is--placement-host--widget-v500) says which line you are drawing, and [`pumpRing`](#4e-quinquies-the-ring-of-lights-around-a-pump--pumpring-widget--host-v53) moves the lights around the screen. Not a permission; any value but `true` is dropped. (v5.3) |
| `pumpAlerts` | no | **As a pump style, take the pump's alerts your own way.** `"dots"` or `"plain"`: while a notification, a call, a finished timer, a Discord message or a hot PC is on the screen, Xenon draws no card over your widget. It tells you only the kind ([`pumpAlert`](#4e-sexies-the-pumps-alerts-your-way--pumpalert-host--widget-v53)), you show it your way above the band it leaves free at the bottom, and Xenon writes the words there in your line's colours: the title in dots like a lit sign, or in plain type. Kept only with `pumpStyle` and only for a widget that asks for nothing that could take what it learns out of its frame: no `actions`, `hosts`, `localPorts`, `userHosts`, `hooks`, `ai`, `storage`/`storageGroup`, `secrets` or `clipboard` (when a message or a call came is news of its own). Otherwise dropped, and Xenon's own card shows. Not a permission. (v5.3) |
| `icon` | no | **Your widget's own glyph** (v4.11.11), shown on its tab in a tab group and on its result in the "+" panel's search, instead of the generic puzzle. SVG path data in a **24×24 box**, drawn the way every built-in widget icon is drawn: a 2 px round stroke in the text colour. A string, or up to 4 paths as an array; `{ "path": …, "fill": true }` draws a solid glyph instead. Not a permission. A malformed icon is dropped and your package still installs, with the puzzle. See *Widget icon*. |
| `options` | no | **Your widget's own choices, set from the Store (Installed, Options) and the Xenon menu** (v5.0): what to show, which shape, when. Up to 48 entries; each is `{ id, kind, label }` with `kind` `"toggle"` (`default: true\|false`), `"select"` (2 to 32 `choices` of `{ value, label }`, `default` one of their values; up to 8 before the next version), `"color"` (`default: "#rrggbb"`), `"number"` (a slider: `min`, `max`, `step`, an optional `unit` such as `"%"`, `default` in the range), `"text"` (up to 200 characters, `default` a text), `"sensor"` (one of the PC's sensors, `of` one of `temperature`, `load`, `fan`, `pump`, `power`, `voltage`, `clock`; the value is a sensor id from the `sensors` stream, or `""` for your own pick), `"sensors"` (a list of up to 16 of the PC's sensors, each with a color the person picks; `of` as for `"sensor"`; the label is the words on its add button, such as `"Add sensor"`; the value is `[{ sensor, color }]`, or `null` for your own pick), `"media"` (a picture or video the person picks from their files, `accept` `["image"]`, `["video"]` or both; the value is `{ url, type, width, height }` or `null`), `"timezone"` (an IANA zone such as `"Asia/Tokyo"`, picked from a list with search; `""` is the PC's own), `"place"` (a city the person searches by name, from Open-Meteo's places; `""` is where the PC is, given only to a widget the person allowed the `weather` stream, since it says where the PC is; the value is `{ id, name, lat, lon }`, `id` the Open-Meteo id, or `null` while the PC's place is not known or not allowed) or `"group"` (a heading; any other option names it with `group`). The last six come in the next version; an older Xenon leaves them out. `id` and `value` match `^[a-z][a-zA-Z0-9_-]{0,31}$`; `label` is a string or a map by two-letter language (`{ "en": "Memory", "it": "Memoria" }`), cut at 60 characters. The values arrive in `init.options` and again in an `options` message when they change. Not a permission. A wrong entry is left out and the rest are kept. See *Your own options*. |
| `fit` | no | `true` → on the desktop and over everything your **box takes the size you ask for** with a `layer` message, instead of the size the user drew, so a counter is as big as its numbers. The menu then hides the size and the merge-into-tabs rows for your widget. Not a permission; ignored on an `ambient` package. See *Sizing your box*. (v5.0) |
| `canvas` | no | **The fixed sizes your page is drawn at**, for a design made for exact screens: `[{ "width": 840, "height": 344 }, { "width": 480, "height": 480 }]`, whole pixels from 64 to 4096, up to 16. Xenon lays your page out at the size whose shape is nearest the tile's (the nearest in pixels among sizes of the same shape), and scales it to fit inside the tile, centered: your media queries and `100vw`/`100vh` see that exact size, and nothing is cut. Leave it out for a widget that recomposes at any size, which is better on most screens. Widgets imported from iCUE get the Xeneon Edge, pump, pump dashboard and keyboard screen sizes, and those iCUE puts on a pump are offered on Xenon's pump screens (`pump`), fitted there the same way. A tile of another shape keeps a margin on two sides; declare a toggle option with the id `xenon-fill` (see *Your own options*) and, while it is on, your page gets that margin too: the same scale and at least the size's width and height, longer on the side with room. Widgets imported from iCUE have it, off, as *Fill the whole tile*. Not a permission; ignored on an `ambient` package. (next version) |
| `key` | no | **A key combination you suggest for showing your widget** (v5.0): `{ "combo": "ctrl+shift+k", "mode": "toggle" }`, where `mode` is `"toggle"` (press to show or hide it, the default) or `"hold"` (it shows while the keys are held). Xenon only **offers** it in the widget's card of the Xenon menu; nothing is set until the user picks it, and they can choose any other combination. Not a permission. A combination Xenon cannot use or that the system reserves is dropped and your package still installs. Ignored on an `ambient` package. See *Suggested keys*. |

An invalid entry in any of these (a loopback host, an out-of-catalog macro step,
a malformed id) rejects the **whole manifest** — the package shows up as invalid
with a reason rather than silently losing capabilities. A `hosts` entry that names this PC
(`localhost`, `127.x`, `::1`) is refused with its own reason, `loopback_host`:
no widget can reach this PC, so for a program running on it use a hook (section 7).

The user sees exactly what you request in a permission dialog and can decline.
Request only what you need — an empty `streams`/`actions` widget renders with a
"nothing" permission summary, which users trust most.

**Your widget in the Weather tile (v5.1.0).** When the user sets Settings →
Weather → Style to *Your widget*, the Weather tile hosts one of their widgets
instead of Xenon's own. Its chooser lists only packages whose `streams` include
`weather`, so a weather widget needs nothing else: request `weather`, and it
runs there under the same permission dialog, sandbox and paused states as in a
custom tile. The Weather window (the top bar's weather, the lock screen, Ambient)
then shows the same widget, in a second frame that starts when the window opens
and stops when it closes: read `size` rather than assuming the tile's.

## The sandbox (what your widget can and cannot do)

- Your page runs in `<iframe sandbox="allow-scripts">` and every asset is served
  with a strict CSP. That means: **no network access of any kind** (no fetch,
  XHR, WebSocket, EventSource), no cookies/localStorage, no reach into the
  dashboard DOM, no popups, no forms, no top-navigation. (Persistence isn't lost
  — you get a host-mediated key/value store instead; see *Persistent storage*.)
- **Inline `<script>` is blocked, and scripts load only from your widget's own folder.** Put all JS in files and reference them with relative paths (`widget.js`, `js/main.js`, `import './x.js'`). A script from anywhere else on the server is refused, so what a widget reads comes through the permissions it was granted.
  Inline `<style>` is allowed.
- **Your widget is one page (v5.0.0).** If its frame loads a second document
  (`location.href = …`, a link, a form, `location.reload()`, even another page
  of your own package), Xenon stops the widget and shows "This widget tried to
  open another page", with Reload and Choose another. Build multi-view widgets
  as a single page that swaps its own content; to refresh, re-render from data
  instead of reloading. The reason: a page that replaced yours would otherwise
  inherit your permissions without the user ever approving it.
- Images/fonts must be bundled in your package or `data:` URIs.
- **Keyboard events reach you only while your frame has focus.** A `keydown`
  listener inside the iframe hears nothing until the user has clicked or tapped
  inside your widget, and focus goes back to the dashboard as soon as they touch
  anything else. So never make a key the only way to use your widget: pointer and
  touch input must cover the same ground, which is what the touchscreen needs
  anyway.
- **You cannot render a website inside your widget**: not in an iframe, not in an
  `<embed>`, not by fetching it. If your widget's job is to put a web page in front
  of the user, ask for the `browser` action category instead: you name the address
  and the dashboard's Browser tile shows it. See *Opening a page on the dashboard*.
- All data arrives over `postMessage` from the host; all effects go back the
  same way.

## From a web page to a widget (v5.0)

A page that works in a normal browser usually shows up as a **blank tile** the
first time it runs as a widget, because the sandbox refuses the things web pages
take for granted. Nothing is broken: each one has a widget equivalent.

| In a web page | In a widget |
|---|---|
| `<script src="https://cdn…">` (Tailwind, a chart library) | Copy the file into your package and load it with a relative path. For Tailwind, build the CSS once and ship the `.css` file. |
| `<script>…</script>` written inside the HTML | Move the code into a `.js` file in the package. |
| `onclick="…"`, `href="javascript:…"` | `addEventListener` in your `.js` file. |
| `fetch(url)`, `XMLHttpRequest`, `WebSocket` | List the domain in the manifest's `hosts` and ask the host: the `fetch` message (§6). |
| `localStorage`, cookies, IndexedDB | `"storage": true` in the manifest and the `store` message (*Persistent storage*). |
| `<img src="https://…">` for a picture from the web | Declare the host and point the image at `/sdk/asset/<pkgId>?u=<url>` (*Artwork that stays cached*). |
| `<link rel="stylesheet" href="https://…">`, a web font | Ship the file in the package. |
| `<iframe>` of another site | Not possible in a widget. To show a page, use the `browser` action category (§5b). |
| `eval`, `new Function` | Not allowed. Write the code directly. |

**Xenon tells you what it blocked.** Open the Store, **Installed** tab: under a
widget you are developing (a folder you dropped in `server/data/widgets/`, one
you claimed with *I made this*, or a Creator build) a line says how many things
the sandbox blocks, and tapping it lists each one with the file or domain and
the fix. It combines two checks: a read of your package's HTML, JS and CSS when
the tab opens, and what the sandbox actually refused while the widget ran (which
also catches an address your code builds at run time). Widgets installed from
the community never show it, because the person reading the list cannot fix
them. The browser's developer console shows the same refusals in more detail.

**Seeing your widget's console.** Open the dashboard in Chrome or Edge at
`http://127.0.0.1:3030` and press F12. In the Console tab, the context menu at
the top (it starts on `top`) lists every frame on the page: pick your widget's
to see its `console.log` output and errors, and to run code inside it. The
Xenon app window has no developer tools, so debug in the browser.

**A helper for the bridge.** `server/sdk-example/xenon-client.js` wraps the
messages in promises, so code written for a web page needs fewer changes. Copy
it into your package and load it before your own script:

```html
<script src="xenon-client.js"></script>
<script src="widget.js"></script>
```

```js
// widget.js
const init = await xenon.ready;                        // the host's init message
const res = await xenon.fetch('https://site.api.example.com/v2/scores');
const scores = res.json();                             // throws with the host's error if !res.ok
await xenon.store.set('teams', ['NE', 'BOS']);
const teams = await xenon.store.get('teams');          // null when absent
img.src = xenon.assetUrl(team.logoUrl);                // host must be in `hosts`
xenon.on('theme', (theme) => applyTheme(theme));       // also 'data', 'size', 'visibility'…
```

(Top-level `await` needs `<script type="module">`; otherwise use `.then()`.) The
helper sends `hello` for you, so do not send your own. It queues requests one
at a time and spaces them past the host's rate limits (one fetch a second, one
store write every 100 ms), retrying once when the host answers `rate_limited`.
A reply that never comes resolves as `{ ok: false, error: 'timeout' }` after 30
seconds. It gives your widget nothing the bridge does not: every call is a
message you could post yourself, under the same grants.

## Performance (your widget shares the dashboard's CPU)

Your widget renders inside a dashboard that users keep open 24/7 on a secondary
screen — often while gaming. A widget that keeps the browser's main thread busy
raises CPU load and temperatures for the whole machine (this class of bug is
exactly what GitHub issue #99 was about). Rules of thumb:

- **Never run an `infinite` CSS animation on a non-compositable property** —
  `box-shadow`, `text-shadow`, `background-position`, `width`, `top`/`left`,
  colors. These force a style recalc + repaint on every display frame, forever.
  Animate `transform`, `opacity` or `filter` instead: they run on the GPU
  compositor at ~zero main-thread cost. A pulsing glow is a static shadow plus
  a pseudo-element whose opacity blinks.
- **Let `requestAnimationFrame` loops stop.** Run rAF only while something is
  actually moving; when the animation settles, don't schedule the next frame.
  From v5.5.1 Xenon also gives a widget frames at the pace of an ordinary screen:
  between 48 and 95 a second, also on a 144 or 240 Hz monitor, and once for each
  picture however many widgets are on the dashboard. So move things by the time
  the callback receives, never by a fixed amount per frame.
- **Step a small loop that never ends.** A smooth CSS animation, however small,
  has the whole window drawn again at every refresh of the monitor. For a blinking
  dot, a slow glow or a drifting light write `steps(n, end)` with about ten steps a
  second in place of `ease` or `linear`: it looks the same and costs a fraction.
  And stop it when `visibility` says you are not seen.
- **Don't poll with tight timers.** Data arrives as `data` pushes — re-render
  when a message arrives, not on an interval. If you must tick (a clock), tick
  once per second.
- **Batch DOM writes and update only what changed.** Rewriting text or styles
  at display rate forces continuous layout work (we've measured a widget doing
  ~150 layouts/second — that alone can spin fans on a laptop).

The host already helps from the outside: your frame receives no `data` while your
tile is off screen, and the browser throttles off-viewport frames. But the host
cannot stop a timer inside your iframe — only you can. Listen for
[`visibility`](#4c-visibility--host--widget) and stop your own work when you are
told you are hidden. While your widget is visible, its cost is entirely yours.

## Touch (the page swipe crosses your widget)

Dashboard pages turn on a sideways drag, and that drag starts on your tile as
often as anywhere else. Leave it free:

- **A list that scrolls up and down uses `overscroll-behavior-y: contain`,** not
  `overscroll-behavior: contain`. The plain form stops the drag on both axes, so
  the finger can no longer change page over your widget.
- **Keep `touch-action: none` on the control that needs the drag** (a knob, a
  fader, a canvas you draw on), not on the whole widget. Over that area the page
  does not turn, so a widget that covers its tile with it needs a good reason.

## The bridge protocol (v1)

Every message in both directions is an object with `xenonSdk: 1` plus a `type`.
Send to `window.parent` with target origin `'*'` (the host validates the
source, not the origin — your frame's origin is opaque by design).

> **Why `'*'`, and why your listener need not check `event.origin`.** Your frame
> is sandboxed without `allow-same-origin`, so its origin is the opaque string
> `"null"`: there is no stable origin for you to target or to compare against.
> The host does the check that matters on its side: it matches the
> `event.source` against the frame it created, so a message from any other frame
> is dropped before it is read. Nothing you receive can therefore come from
> somewhere else, and nothing you send goes anywhere but the host.
>
> What this does **not** protect is the reverse direction inside your own frame:
> if some other code ends up running in it, it can post messages your handlers
> will treat as host messages. Treat `init`/`theme`/`fetch_result` as data to
> validate, not as trusted state, the same way you would treat a network
> response. Do not build a security decision on having received an `init`.

### 1. Handshake — widget → host

```js
window.parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
```

### 2. `init` — host → widget

Sent after `hello`. Contains what the user actually granted (which may be less
than the manifest requested):

```js
{
  xenonSdk: 1, type: 'init',
  api: 1,
  // Every limit the host enforces on you, so you can size requests without a
  // test fetch (v5.0.0; absent before, when a fetch answer was capped at 1 MB).
  // Read the numbers, never a Xenon version: see "Host limits" under Network.
  limits: {
    fetch:   { maxResponseBytes: 4194304, maxRequestBytes: 262144, minIntervalMs: 1000,
               maxInFlight: 2, timeoutMs: 20000 },
    store:   { maxKeys: 128, maxValueBytes: 16384, maxTotalBytes: 262144 },
    secrets: { maxCount: 16, maxValueBytes: 4096 },
    // A WebSocket to a program on this PC (v5.5.1; before: 64 KB in, 1 KB out, one message a second).
    socket:  { maxMessageBytes: 1048576, maxSendBytes: 8192, sendsPerWindow: 20, sendWindowMs: 5000 }
  },
  theme:  {
    appearance: 'dark'|'light',
    // Which SKIN the dashboard is wearing: 'glass' (Liquid Glass and Classic, the
    // two share one shape language) or 'retro' (Pixel Retro). The palette cannot
    // carry this — Retro differs in SHAPE
    // language, not colour: square corners, 2px borders, hard offset shadows
    // with no blur, and a monospace face. A widget that follows only the palette
    // still renders as a glass card inside a pixel dashboard. See *Following the
    // skin* below. Also present on every `theme` refresh.
    skin: 'glass'|'retro',
    // The look by name (v5.1): 'liquid' (Liquid Glass, the default on new
    // installs), 'glass' (Classic), 'retro' or 'comic'. Use it when Liquid and
    // Classic must differ, for example the edges of your cards. See *Following
    // the skin*. Absent on older Xenon: fall back to `skin`.
    look: 'liquid'|'glass'|'retro'|'comic',
    // true when the user runs a 12-hour clock. The setting is Settings → Clock →
    // Time format (auto / 12 / 24), already resolved for you: `auto` follows the
    // interface language, so you never have to guess from the locale. Use it
    // whenever your widget renders a time of day — since v4.11.7 the whole
    // dashboard honours this, so a widget that formats by locale instead is now
    // the one thing on screen disagreeing with everything around it. Also
    // present on every `theme` refresh, so a live toggle updates without a
    // reload.
    clock12: false,
    // How much of the DATE the user wants spelled out — Settings → Clock →
    // Date format: 'full' (Friday, 11 September), 'medium' (Fri 11 Sep) or
    // 'short' (11/09). A NAME, not a formatted string: ask Intl for that shape
    // in your own locale rather than cutting a long date apart, which produces
    // nonsense in most of the eleven languages Xenon speaks. Since v4.11.8, and
    // re-pushed with every `theme` refresh like clock12:
    //   const SHAPES = {
    //     full:   { weekday: 'long',  day: '2-digit', month: 'long' },
    //     medium: { weekday: 'short', day: 'numeric', month: 'short' },
    //     short:  { day: '2-digit', month: '2-digit' },
    //   };
    //   new Intl.DateTimeFormat(lang, SHAPES[theme.dateFormat] || SHAPES.full).format(d)
    dateFormat: 'full',
    // Explicit per-tile role overrides, empty for the global palette:
    overrides: ['accent', 'panel'],
    // Flat legacy aliases remain available:
    accent: '#6ee787', background: '#070808', text: '#f0f3f1',
    // Complete, contrast-checked semantic palette:
    palette: {
      background: '#070808', surface: '#111314', surfaceAlt: '#16191a', control: '#1c2021',
      text: '#f0f3f1', muted: '#a6b1ad', dim: '#7f8a86', line: '#46504c',
      accent: '#6ee787', onAccent: '#111111',
      success: '#45d483', onSuccess: '#111111',
      warning: '#f0b84f', onWarning: '#111111',
      danger: '#ff6268', onDanger: '#111111',
      info: '#62cbea', onInfo: '#111111',
      // Optional — the nested-card surface at the user's panel opacity, and that
      // alpha as a number. null when unavailable; fall back to surfaceAlt.
      surfaceSoft: 'rgba(22, 25, 26, 0.92)', panelAlpha: 0.92,
      // Optional (v5.1) — the tile's own edge as the user set it (Panel border),
      // ready for `border`, and that alpha as a number. null when unavailable.
      panelBorder: 'rgba(255, 255, 255, 0.12)', panelBorderAlpha: 0.12
    },
    // Optional (v5.0.0): the colours the user picked for THIS tile's buttons
    // in Widget style → Controls. null when the tile sets none. See below.
    controls: null
  },
  // Which copy of the tile this frame is (v4.11.13): 'custom' for the first,
  // 'custom~k3x9' for a copy. Stable across reloads, so key per-copy settings
  // on it and two copies of your widget can show two different things. A
  // storage key allows only [A-Za-z0-9._-], so map the rest first:
  // 'layout.' + instance.replace(/[^A-Za-z0-9._-]/g, '_').
  // null for a background service frame or an ambient scene.
  instance: 'custom~k3x9',
  lang:   'en',                       // active UI language (en/it/ko/ja/zh)
  streams: ['system', 'media'],       // granted data streams
  actions: ['media'],                 // granted action categories
  // Granted boolean capabilities you have to know about because YOU decide
  // whether to use them. See "Clipboard", "Dashboard accent", "Filling the
  // screen", "Asking the AI". `expand` is false in a service or ambient frame, and in a
  // widget attached beside an app (v5.0.0), whatever the grant says, so you can use it
  // directly to decide whether to draw the affordance.
  clipboard: false, accent: true, expand: true, ai: false,
  // Which frame you are. A package declaring `background: true` runs a hidden
  // service frame AND any mounted tile — the same code, twice. Use this to keep
  // side effects (a badge refresh, a scheduled write) in exactly one of them.
  // See "Background service frames".
  service: false,
  // Where this frame is drawn, and whether a dashboard is in use (v5.0.0).
  // See "Where your widget is".
  placement: { where: 'dashboard', dashboard: true },
  // True on a paired phone or tablet (v5.0.0). Some actions only make sense on
  // the PC and are refused from there: hide those buttons. Missing on an older Xenon.
  remote: false,
  // Your manifest `options` with the user's values, keyed by id (v5.0.0): true/false
  // for a toggle, the chosen value for a select. {} without options. See "Your own options".
  options: { form: 'row', fps: true, ram: false },
  // The number of this copy when it was bought with Sparks in the Store (v5.0.0):
  // 1 for the first copy sold, 2 for the next. null for any other copy (yours,
  // a supporter's, a shared code, the trial). See "Your copy number".
  edition: 42,
  // The ports of a program on this PC the person approved (`localPorts`, next
  // version). See "A program on this PC".
  localPorts: [8111],
  // Addresses the user typed into your `userHosts` slots, keyed by slot id.
  // Only slots they actually filled appear. See "User-supplied addresses".
  userHosts: {
    nas: { host: '192.168.1.50', port: 32400, scheme: 'http', base: 'http://192.168.1.50:32400' }
  }
}
```

Immediately after `init`, the host replays the latest cached payload of each
granted live stream as `data` messages, so you paint without waiting for the
next tick. The three richer Discord snapshots are loaded only when a visible
widget explicitly requests them, as described below.

### 3. `data` — host → widget

```js
{ xenonSdk: 1, type: 'data', stream: 'system', data: { …server payload… } }
```

The payloads are the dashboard's own SSE events, unmodified:

- `status` — mic mute, game mode/activity, foreground process; `gameRunning` is true while a detected game is alive (in front or behind another window) and `gameProcess` is its process name in lower case without `.exe` (empty when no game runs)
- `system` — `cpu` (%), `gpu` (%|null), `memory.percent`, temperatures (with `liquidTemp`, an AIO's coolant, v5.3.2, and `ramTemp` and `diskTemp`, v5.5.1), clock speeds, `fps` / `presentFps` / `displayFps`, uptime… see *Clock speeds and frame rate* below
- `diskIo` — `{ ok, disks:[…] }`: **per physical disk** throughput, IOPS, model and the volumes on it. See *Per-disk I/O* below. A **pull** stream, like `network`
- `lighting` — `{ ok, enabled, devices:[{ id, name, maker, mode, parts:[{ index, kind, leds, name? }] }] }`: **the user's lights by name** and what each one shows (`mode`, the same values `lightDevice` takes). `parts` lists, in map order, each fan, the pump, each strip or RAM stick of a device Xenon knows the layout of (`kind`: `fan`, `pump`, `block`, `strip`, `dram`, `zone`, `header` for a motherboard output the user has not set up yet, `pos` for a keyboard); `index` is what `lightPart` takes. Lights with no layout (a WLED strip, a Hue bulb) come with `parts: []`. No colours per LED. A **pull** stream: send a `refresh` for it when your widget opens and after you change something
- `devStorage` — `{ ok, docker, ollama, vscode, vhdx, reclaimable }`: how much space developer tools hold and how much could be freed, **numbers only**. See *Developer storage* below. A **pull** stream
- `netPath` (v5.0.0) — `{ ok, link, linkMbps, signal, dbm, router, provider, internet, traffic }`: **how the way to the internet is doing, stretch by stretch**: delay, jitter and loss to the router, to the provider's first hop and to the internet, with the Wi-Fi signal and this PC's traffic. Numbers only, never an address. See *The way to the internet* below. A **pull** stream
- `energy` (v5.0.0) — `{ ok, enabled, sampleMinutes, now, hours:[…], days:[…] }`: **how much energy this PC used**, in Wh per hour (72 h) and per day (90 days), from the sensor history, with the source of each figure. Numbers only. See *Energy, hour by hour and day by day* below. A **pull** stream
- `airflow` (v5.3) — `{ ok, state, drive, mode, why, fans:[…], check, quieterDb, liquid }`: **how the PC's fans are** with Airflow, Xenon's fan control: each fan's speed and who drives it, the reason behind what Xenon does, and the AIO's coolant temperature (`liquid`, v5.3.2). Read only. See *The fans* below. A **pull** stream
- `bit` (v5.3) — `{ ok, hatched, stage, name, number, founder, genes:{…}, worn:[…], items:[…], played, signal, doing }`: **the person's own Bit**, to draw it with the Bit kit (`bit-kit.js`, copied into the package), play the moves it makes on the dashboard, show the sign it holds up and what it is busy with. Never what it learned about the person. See *Your own Bit* below. A **pull** stream
- `homeEvents` (v5.3) — `{ ok, events:[{ kind, place, at }] }`: **what happened at home** while Xenon was connected to Home Assistant or UniFi Protect: rings at the door, the people, vehicles, parcels and animals the cameras picked out, doors and windows opened. Newest first, never a picture, never who. See *What happened at home* below. A **pull** stream
- `network` — `{ ok, downloadBps, uploadBps, ping, latency, loss, interfaces:[…] }`: **every network adapter the machine has, one entry each**, so a monitoring widget can graph a 10GbE NAS link, the internet link and a VMware VMnet separately. See *Per-adapter network* below. A **pull** stream: send a `refresh` message for it at whatever cadence your graph wants (900ms floor)
- `media` — `title`, `artist`, `album`, playback state, source, plus `position` and `duration` in seconds. A zero/absent `duration` means the current source has no seekable timeline. `position` is a whole number of seconds and can trail the real position by up to a second or two; when you need to time something to the song (lyrics, a beat-synced effect), read `positionMs` instead, the unrounded position in milliseconds as of the moment the event was sent (absent from an older Xenon Helper: fall back to `position * 1000`). Between events, add the time since you received the event to it while `playbackStatus` is `Playing`. `thumbnail` is the cover picture, or `null`/empty when there is none: a `data:image/...` URL you can put straight into an `<img>`, or an `https://` URL (some players give one, and Xenon looks the cover up online when the player gives none), which the sandbox cannot load directly: show it through `/sdk/tile/` (see "Map & radar tiles") with its host in `hosts`. Every update carries the cover of the song playing, and it can change during a song (a cover looked up online first, the player's own a moment later), so redraw it when `thumbnail` changes
- `audio` — volume, mute, output device (`speaker` is the current default output; `speakers[]` lists every connected one, each with an `id` and `isDefault`), and `speakerApps[]` / `micApps[]`: the per-application mixer (one entry per active session, with `proc`, `volume`, `muted` and a resolved `icon`). Polled, so it updates about every 8 seconds
- `audioLevels` — **how loud each app actually is right now**: `{ "discord": 0.42, "spotify": 0.81 }`, peak per process in `0..1`, roughly 12 times a second. See *Real audio levels* below — this one has conditions
- `audioSpectrum` (v5.5.1) — `{ app, state, bands:[32], bass, mid, treble, level, beats }`: **the spectrum and the beat of what the PC plays, or of one app**, about 30 times a second. See *Spectrum and beat* below
- `stocks` — the quotes/indices the user follows (same payload the Stocks tile gets)
- `football` — followed teams' fixtures, live scores and results
- `news` — merged headlines from the user's news sources
- `claude` — local Claude Code usage aggregate (the "Xenon Pulse" data)
- `codex` — OpenAI Codex plan usage: the plan's usage windows, tokens per day and how many sessions are working. Numbers only, never a folder, a project, a conversation or a command. See *OpenAI Codex plan usage* below
- `obs` — OBS state (current scene, recording/streaming flags, audio sources)
- `discord` — Discord voice state (connected, mute/deafen, current channel, speaking; since v5.5.1 also `camera` and `screen`, the user's own camera and screen share: `true`, `false`, or `null` when Discord has not said, read only) plus `members[]` for the channel the user is in: `{ id, name, avatar, mute, deaf, speaking, volume, localMute }`. `avatar` is the public address of that person's Discord avatar (`https://cdn.discordapp.com/...`, never empty for a real member: Discord's default avatar when they have none); to draw it, declare `cdn.discordapp.com` in your manifest `hosts` and load it through the image proxy, like any picture from the web (see *Artwork that stays cached* below). `mute`/`deaf` are that person's own mic state; `volume` (0-200, `null` if unreported) and `localMute` are what THIS machine hears — the pair `discordUserVol` writes
- `discordChannels` — `{ ok, channels:[{ id, name, guild, guildId, members:[] }], guilds:[{ id, name, icon, text:[{ id, name, type }] }] }`; Discord voice-channel catalog merged with the live roster (same `members[]` shape). `guild` is the server's name and `guildId` its snowflake — group by the id, not the name: it survives a rename and tells two servers that share a name apart. `guilds` (v5.4.0) lists the servers in the order Discord gives them, up to 30, each with its `icon` (the server's picture on `cdn.discordapp.com`, or `''` when it has none: declare that host and load it through `/sdk/asset/`, like an avatar) and its `text` channels, up to 100 per server, in Discord's order: `type` is `text`, `announcement`, `forum` or `media`. A text channel's `id` is what [`discordOpenChat`](#5d-bis-replying-to-a-message-discordopenchat-v500) opens, and what `channelId` of a `discordNotifications` item matches, so a widget can mark the channel a message came in. Categories, threads and stage channels are not listed. A server whose channels cannot be read is left out, so build the rail from `guilds` and from `channels`' `guildId` together
- `discordSoundboard` — `{ ok, sounds:[{ id, guildId, name, guild }] }`; the soundboard catalog available to the connected Discord account
- `discordNotifications` — `{ ok, enabled, hide, state, items:[{ id, at, title, body, icon, channelId, messageType }] }`; private DM/mention notifications, with the user's privacy setting preserved. `icon` is the sender's picture on `cdn.discordapp.com` (declare that host to show it), `channelId` is what [`discordOpenChat`](#5d-bis-replying-to-a-message-discordopenchat-v500) opens. Request this grant only when the widget genuinely displays notification content
- `streamerbot` — Streamer.bot connection state, globals, and activity events
- `twitchWatch` — `{ ok, connected, error, live:[…], playing:{…}|null }`; the channels the user follows that are on air, and the one playing in the Twitch tile. See *Watching Twitch and YouTube* below
- `twitchChat` — `{ ok, channel, connected, messages:[…] }`; the chat of the channel being watched, already split into text and emotes. Push-only, see below
- `youtubeLive` — `{ ok, error, live, title, health, privacy, viewers, totalViews, likes }`; the user's own YouTube broadcast
- `homeassistant` — Home Assistant device/entity states (privacy note: this exposes your smart-home state — grant it deliberately)
- `tasks` — `{ tasks: [...] }`, the user's to-do list; pushed on every change
- `notes` — `{ v, activeId, notes: [...] }`, the user's notes (privacy note: this is your private scratchpad text — grant it deliberately); pushed on save
- `agenda` — `{ events: [...] }`, the user's calendar events; pushed on every change. **Every event, not the slice the Upcoming tile shows.** That tile has its own count and horizon in Settings → Calendar, and they are display settings for the tile alone: what reaches you here is unfiltered, so filter and sort it yourself rather than assuming a window. The list holds the events saved in Xenon (`{ id, title, notes, startsAt, endsAt, reminderAt, … }`, ISO times, `endsAt` may be empty) and then the events of the calendars the user subscribed to in Settings → Calendar (Google, Outlook, iCloud and any other `.ics` link): `{ id, title, notes, startsAt, endsAt, allDay, source, color, readOnly: true }`, from a week ago to 90 days ahead, 1000 at most, pushed again when a refresh brings new ones (every 15 minutes while a screen is open). `allDay: true` means a whole-day event: `startsAt` is its first day and `endsAt` its LAST day (inclusive), both written `YYYY-MM-DDT00:00` with no zone, which `new Date()` reads as local midnight; do not show it as "00:00". `source` is the subscribed calendar's opaque id and `color` the colour the user sees for it (`#rrggbb`, empty if unknown). A subscribed event cannot be changed from Xenon
- `weather` — the weather the dashboard shows: `{ ok, code, condition, tempC, feelsC, humidity, windKph, windDir, pressure, visibility, uv, cloudCover, precipMM, location, region, country, lat, lon, sunrise, sunset, hourly:[…], forecast:[…], updatedAt }`. Always Celsius and km/h (show them in the unit `tempUnit` names, §3d-bis); any reading the source lacks is `null`. `condition` is already in the user's language, `code` is one of `113` clear, `116` partly cloudy, `119` cloudy, `248` fog, `266` drizzle, `302` rain, `356` showers, `338` snow, `200` storm. `location`, `region` and `country` name the place the user set; `lat`/`lon` are its coordinates (`null` when the source gave none), so a map or radar can centre on where the user is instead of a place you chose. `hourly` holds the next 8 hours (`time`, `code`, `tempC`, `rain` %), `forecast` the coming days (`date`, `code`, `minC`, `maxC`, `sunrise`, `sunset`). `stale: true` means the last good reading, served while the source is unreachable
- `battery` — wireless peripheral battery levels (see *Hardware sensors*)
- `processes` — **which apps are using the CPU, memory and GPU right now**. See *Which apps are busy* below; like `audioLevels`, this one has conditions
- `sensors` (v5.0.0) — **every hardware sensor by name**: each temperature, fan, power and clock reading the PC exposes. See *Every sensor, and which one the user chose* below

`wavelink` and these last four are read-only data feeds; you also get the latest
cached payload replayed right after `init`, so you paint without waiting.

### Real audio levels (`audioLevels`)

This is the only stream that measures the sound itself rather than a setting.
Peak per process, `0..1`, about 12 times a second:

```js
if (m.type === 'data' && m.stream === 'audioLevels') {
  // { discord: 0.42, spotify: 0.81 } — only apps currently making sound
  for (const [proc, peak] of Object.entries(m.data)) drawMeter(proc, peak);
}
```

Four things to design around, or your widget will look broken on someone else's
machine:

1. **It can be absent, and that is normal.** It needs Xenon Helper, the optional
   native companion, and Windows has no way to read peak levels without it — so
   there is no fallback to degrade to. There is no separate switch to turn it on:
   the user granting your package this stream is what starts the measurement, and
   it stops when no granted package is left (or under safe mode / package pause).
   Treat "no `audioLevels` data" as the ordinary case and draw something sensible
   without it.
2. **Silence sends nothing.** Apps at digital silence are omitted from the map
   instead of being sent as `0`, so a process that vanishes from one tick to the
   next has gone quiet — it has not closed. Decay your meters toward zero rather
   than dropping them.
3. **The keys are process names**, lower-case and without `.exe` (`discord`,
   `chrome`). They match the `proc` field in the `audio` stream, which is how you
   pair a level with the app's name, icon and volume.
4. **It re-renders you continuously.** Twelve payloads a second is a lot of work
   to hand a widget. Keep the paint cheap, and remember the host stops sending
   `data` while your tile is off-screen (see §4c) — resume from the visibility
   message rather than assuming the feed was uninterrupted.

Peak is the same measure the Windows volume mixer draws, already scaled by the
app's own volume: a quiet app reads quiet.

When the measurement is wanted but cannot run — practically always a helper older
than the one that introduced it — the host sends one payload of the shape
`{ peaks: {}, problem: 'helper-too-old', minVersion: '0.7.0' }` on this same
stream. Handle it if you want to explain yourself to the user; ignore it and you
simply get no data, which is the case you already handle.

### Spectrum and beat (`audioSpectrum`) (v5.5.1)

What the sound is made of, for a visualizer, a scene or a light that moves with
the music. By default it is everything the PC plays:

```js
if (m.type === 'data' && m.stream === 'audioSpectrum') {
  const { state, bands, bass, mid, treble, level, beats } = m.data;
  bands.forEach((v, i) => { bars[i].style.transform = `scaleY(${v})`; });
  if (beats !== lastBeats) { lastBeats = beats; pulse(); }
}
```

| Field | What it is |
|---|---|
| `bands` | 32 numbers in `0..1`, low to high, from 40 Hz to 16 kHz. Each slice is the same musical width, so music fills them evenly |
| `bass`, `mid`, `treble` | The average of the slices below 250 Hz, from 250 Hz to 4 kHz, and above |
| `level` | How loud it all is |
| `beats` | How many beats were heard so far. Compare it with the last one you saw: a new number is a beat, and you never lose one. It starts again from a low number when the listening restarts |
| `app` | What you are hearing: `''` for the whole PC, or the app you asked for |
| `state` | `playing`, or why there is nothing to hear (below) |

Heights are on a decibel scale: `1` is full scale, `0` is 60 dB below it. A bar
rises at once and falls gently, so you can draw the numbers as they are.

**To hear one app**, send its process name, the same `proc` the `audio` stream
gives, once `init` has arrived: what a widget says before it is ignored. Spotify
without Discord, for example:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'spectrum', app: 'spotify' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'spectrum', app: '' }, '*');     // the whole PC again
window.parent.postMessage({ xenonSdk: 1, type: 'spectrum', on: false }, '*');   // stop (on: true to go on)
```

Each widget has its own choice. An app that is closed gives `no_app`, and the
readings start by themselves when it opens. Xenon listens to four sources at most
at the same time, across every widget.

Things to design around:

1. **`state` says when there is nothing to hear.** `no_app`: that app is not open
   (on Linux, not playing; on a Mac, without any window). `no_permission`: macOS asks once for Screen Recording,
   the permission that includes the sound of other apps, and the person said no.
   `unsupported`: this computer cannot do it. `failed`: the sound device did not
   answer, or the Mac's screen is off, and Xenon tries again. In all of these every number is `0`.
2. **Silence sends one empty reading, then nothing** until there is sound again.
3. **It runs only while you are on screen.** Xenon stops listening when no widget
   on screen wants it. A background `service` frame never receives it.
4. **Thirty readings a second is a lot.** Move `transform` and `opacity`, or draw
   on one canvas, and ease between two readings in `requestAnimationFrame`.
5. **Only numbers reach you**, never the sound, and never the microphone.

| System | The whole PC | One app |
|---|---|---|
| Windows | Yes | Windows 10 version 2004 and later |
| macOS | macOS 13 and later, with Screen Recording allowed | The same |
| Linux | PulseAudio or PipeWire, with `parec` (package `pulseaudio-utils` or `libpulse`) | The same |

An older Xenon does not have this stream, and the widget just never hears from it.

### Which apps are busy (`processes`)

The per-application view of the machine — the data behind a task-manager widget.
One payload every 2 seconds, every 6 while a game runs:

```js
if (m.type === 'data' && m.stream === 'processes') {
  const { apps, cpu, cores, totalMB, usedMB, gpuAvail, gpus } = m.data;
  // apps: [{ n: 'chrome', c: 2.1, m: 1840, g: 3.4, gs: { 1: 3.4 } }, …]
  //   n = process name, lower-case, no .exe   c = CPU %   m = RAM in MB
  //   g  = GPU % on the app's BUSIEST adapter
  //   gs = GPU % per adapter, keyed by its index in `gpus` (absent when idle)
  // gpus: [{ i: 0, id: '<luid>', name: 'NVIDIA GeForce RTX 5080', t: 12.4 }, …]
  // cpu = total across EVERY process, not just the rows in `apps`
  for (const app of apps) addRow(app);   // app.n is TEXT: use textContent
}
```

Six things to design around:

1. **Nothing runs until you are granted it.** There is no setting and no
   collector running in the background waiting to be asked: the server starts
   sampling because your package holds this grant and a dashboard is open, and
   stops the moment that stops being true (including under safe mode and package
   pause). That is also why you should not request it "just in case" — an unused
   grant here is real CPU on someone else's machine.
2. **`g` is zero on macOS and Linux, and `gpuAvail` tells you so.** Per-process
   GPU exists on Windows through the WDDM performance counters. It does not exist
   on macOS outside private APIs, and on Linux it covers one vendor at a time.
   When `gpuAvail` is `false`, **hide the GPU column** rather than drawing zeros:
   a column of zeros reads as "nothing is using the GPU", which is worse than no
   column at all.
2b. **A PC can have several graphics adapters, and a process runs on ONE of
   them.** `gpus` lists them (busiest first, stable order, named where Windows
   can name them) and `app.gs` gives that app's load per adapter. On a hybrid
   machine this is not a detail: measured on a laptop-style desktop,
   `msedgewebview2` sat at 14.6% on the **integrated** Radeon while the discrete
   RTX genuinely read 0%, so a widget folding the adapters together shows a
   number belonging to no chip and openly contradicting the dashboard's own GPU
   tile, which reads one card. If `gpus.length > 1`, say which adapter your
   figure is for, and let the user pick. `g` is the app's busiest adapter, never
   a sum.
3. **One row per app, not per process.** Twenty `chrome` processes arrive as one
   `chrome` row with their RAM summed, the way a task manager shows them.
4. **You get the union of the top 8 of each metric, not a single top list** —
   typically ~15 rows. A memory hog that uses no CPU is in there, and so is a
   GPU-only process. Sort client-side for whichever column you are drawing;
   the rows arrive sorted by CPU.
5. **`c` is a real delta, and a just-launched app reads 0%.** CPU is measured
   between one poll and the next rather than sampled, which is what makes the
   stream cheap. A process that appeared inside the window contributes its memory
   but no CPU, because charging it its whole lifetime's CPU in one tick would make
   every app you just opened look like it was pinning a core.

6. **Show `cpu` if you show a truncated list.** It is the total across every
   process, including the ones that did not make the cut. Without it your rows
   add up to visibly less than the machine's own CPU figure and the widget reads
   as wrong, when the difference is only the long tail. It is also the number to
   compare against the `system` stream's `cpu`, which additionally counts kernel
   and interrupt time and so runs a little higher.

`totalMB`/`usedMB` are system-wide RAM, so a widget showing this needs no second
grant for the memory total. If the data cannot be collected at all (the sensor
host is down), the host sends `{ problem: 'unavailable', apps: [] }` once on this
stream — say so in your empty state instead of rendering an idle-looking machine.

**The last five minutes arrive at start (v4.11.11).** A widget that draws this
stream over time does not have to open empty and fill up while the user
watches. Right after `init`, and before the latest `data`, the host sends the
readings it kept:

```js
if (m.type === 'history' && m.stream === 'processes') {
  // m.items: [{ t, data }, …] oldest first, at most 5 minutes and 160 items.
  // t is Date.now() time in YOUR frame's clock; data is a normal payload.
  for (const it of m.items) addSample(it.t, it.data);
}
```

The same message comes again when your tile returns to view, covering the
readings you missed while it was hidden, so merge by `t` instead of appending.
The latest `data` that follows is usually the last history item again: drop an
identical payload. On an older Xenon, or on a page that has no readings yet,
there is no `history` message at all, so a chart must still work by
collecting `data` from zero. Readings are only kept while some widget holds this
grant and a dashboard is open, so a gap in `t` is real: draw it as one.

The rich Discord streams are **lazy snapshots**, not polling feeds. Request one
only while its UI is visible:

```js
window.parent.postMessage({
  xenonSdk: 1,
  type: 'refresh',
  id: 7,
  stream: 'discordChannels'
}, '*');
```

The host replies with the usual `data` message and then a
`{ type:'refresh_result', id:7, stream:'discordChannels', ok:true }` result.
Only fixed stream names are accepted: a widget cannot provide a
URL or endpoint. Refreshes require the matching user grant, are rate-limited,
and are rejected for hidden tiles and background service frames. The channel
and notification snapshots are cached for 5 seconds; Soundboard is cached for
60 seconds. `twitchWatch` and `youtubeLive` (below) refresh the same way, at 60
seconds.

Treat every string in them as untrusted display text: render with
`textContent`, never `innerHTML`.

### 3a. Watching Twitch and YouTube (v4.11)

Three streams and one action category cover the Twitch and YouTube tiles. The
rule behind all of them: **the SDK never gets its own connection to Twitch or
YouTube, it gets a copy of the one the builtin tile already has.** When that tile
is on the dashboard your widget costs nothing at all; when it is not, the two
snapshot streams fall back to a same-origin read, and the chat simply has nothing
to give you.

**`twitchWatch`** — who is live and what is playing:

```js
{
  ok: true, connected: true, error: '',
  live: [ { login, name, title, game, viewers, image, live } ],  // channels the user follows
  playing: { login, name, title, game, viewers, image } | null   // in the Twitch tile right now
}
```

`live` is only ever the **Followed** list, and it is empty until the user's Twitch
account has been connected with the follows permission — `connected: false` is a
normal state to draw, not an error. Refreshable (60 s).

The tile re-reads the Followed list every 60 s and pushes the new snapshot, so a
widget that just draws what arrives stays current without asking for anything.
(Before v4.11.7 that list was read once and then held, which meant a widget could
sit on a `live` array that had stopped being true — if you shipped a widget with
its own refresh timer to work around that, you can drop it.) When the read fails,
the previous snapshot stands rather than being replaced by an empty one: `live`
going empty means the user follows nobody who is on air, never that a check
failed.

**`twitchChat`** — the chat of the channel being watched:

```js
{
  ok: true, channel: 'somechannel', connected: true,
  messages: [ { seq, name, text, color, parts: [ … ] } ]
}
```

`parts` is the message already split for you: `{ type:'text', text }` and
`{ type:'emote', id, name, url }` in reading order, so you can draw emotes without
parsing Twitch's index format (which counts code points, not characters, and is a
reliable way to be off by one). `url` points at Twitch's emote CDN, which the
sandbox will not let you load directly — declare `static-cdn.jtvnw.net` in your
manifest `hosts` and fetch it through the proxy (§6), which hands binary back as
base64 for a `data:` URI. Or just draw `name`.

Four things about this stream specifically:

- It is **push-only**. There is no loader behind it: a `refresh` answers
  `not_refreshable`, on purpose. A widget must not be able to make Xenon hold a
  socket open to Twitch on a dashboard nobody is watching.
- It arrives **only while the Twitch tile is playing a channel and its chat card
  is switched on**. No tile, no chat.
- It is a **snapshot, not events**: up to 40 messages, coalesced to about two
  payloads a second. Use `seq`, which only ever increases, to tell what you have
  already drawn. This is deliberate — the host stops feeding off-screen frames
  (§4c), and a snapshot lets you come back to the current conversation instead of
  a hole.
- `connected: false` with messages still in the list means the feed stopped (a
  reconnect, the card switched off). Keep drawing them, do not clear.

Every name, message and colour here was typed by a stranger in a public chat.
`textContent`, always.

**`youtubeLive`** — the user's own broadcast: `live`, `title`, `health`,
`privacy`, `viewers`, `totalViews`, `likes`. Refreshable (60 s), and this one has
a real cost: reading it spends YouTube API quota, so the fallback path is slower
than the tile's own poll and you should not hammer it. The live chat of that
broadcast is deliberately not exposed.

Nothing here lets a widget write: no sending a chat message, no starting or
configuring a broadcast, no stream key. Writing in someone's chat publishes text
in public under the user's name, and that needs a human tap in the tile that owns
it.

### 3b. Hardware sensors — fans, power draw, device battery (v4.5.3)

Fan RPM and power draw need **no extra grant**: they ride the `system` payload
you already get from `streams: ["system"]`.

```js
{ // …the rest of the system payload…
  fans: [
    { name: 'Fan #1', kind: 'mb', rpm: 980 },        // a motherboard fan header
    { name: 'Kraken X63 Pump', kind: 'ctrl', rpm: 2680 }, // an AIO/fan-hub controller channel
    { name: 'GPU Fan 1', kind: 'gpu', rpm: 1450 },   // one entry per fan on the card
    { name: 'GPU Fan 2', kind: 'gpu', rpm: 1470 },
    { name: 'Case', kind: 'psu', rpm: 0 },           // the PSU's own fan, when it reports one
  ],
  power: { cpu: 68.4, gpu: 142.1, psu: 260, total: 210.5 },  // watts; any field may be null
  sensorAccess: 'ok',                          // 'ok' | 'needs_admin' | 'missing'
}
```

Four rules that will bite you if you skip them:

- **A fan carries `rpm` OR `pct`, never both.** LibreHardwareMonitor reports real
  RPM; a card LHM cannot read falls back to nvidia-smi's percentage. Check which
  field is present and label the unit accordingly — never print a percentage as RPM.
- **`name` may be the USER's name, not the hardware's.** A board only ever says
  "Fan #3", so Xenon lets people rename a fan in the Fans widget and forwards that
  name to you — treat it as the label to show, and as your only clue that a header
  drives a pump (match `/pump/i` and scale it against ~4800 RPM, not a fan's
  ~2200, or a healthy AIO pump paints permanent redline). It is still untrusted
  display text: `textContent`, never `innerHTML`.
- **Identify fans by `kind`, not by `name`.** `'mb'` is a motherboard header,
  `'ctrl'` is a channel on an AIO/fan-hub controller (NZXT Kraken, Aquacomputer
  Octo/Quadro, MSI CoreLiquid…), `'psu'` is the power supply's own fan, `'gpu'`
  is on the graphics card. Names come from the hardware, and a motherboard
  header can literally be called "GPU". Treat an unknown `kind` as a motherboard
  header rather than dropping it.
- **`fans` is what the hardware exposes, not every fan in the case.** Fans report
  through a motherboard header or a supported hub/AIO controller: a fan on an
  unsupported controller (e.g. Corsair iCUE Link) bypasses both, and two fans on
  a splitter report as one. Never present the list as a complete inventory —
  users will count their case fans and find fewer here.
- **Every number is nullable, and `Number(null)` is `0`.** A missing sensor must
  render as an empty state, not a confident `0 W`. Guard with `v != null` BEFORE
  `Number.isFinite(Number(v))`, or you will invent readings that don't exist.

`power.total` is strictly CPU+GPU (present only when both are known) — it is not
a whole-system estimate. `power.psu` is the PSU's **measured output** — every
rail, so the real whole-PC draw — and appears only when a PSU that connects over
USB (Corsair HXi/RMi and similar) is present; treat it as absent on most
machines. It is **not** the wall-socket figure: conversion losses put that
roughly 10% higher, and no PSU here reports it, so never label `power.psu` as
"from the wall".

**`psu` already contains `cpu` and `gpu`** — it is the total, not a fourth
component. Adding them together counts the processor and the graphics card
twice and produces a number that describes nothing. Show `psu` as the total and
`cpu`/`gpu` as its parts; `psu - cpu - gpu` is everything else the supply feeds
(motherboard, RAM, drives, fans), and it is worth showing precisely because it
makes the parts add up to the total. Guard it: the PSU's registers are read one
at a time, so a bouncing load can briefly make the parts out-total the whole —
drop the remainder when it comes out `<= 0` rather than rendering a negative
watt. Next to a `psu` reading, `total` is redundant by construction.

`sensorAccess` tells you **why** `fans`/`power.cpu`/`power.psu` are empty, so your
empty state can name the real fix: `needs_admin` means LibreHardwareMonitor is
installed but the host isn't elevated, so its kernel driver never loaded —
telling that user to "install LHM" sends them in circles. `missing` means no LHM
at all. GPU watts come from nvidia-smi and are unaffected by either.

The `battery` stream is separate — it broadcasts on its own ~90s tick:

```js
{ devices: [{ id: 'k100 air', name: 'K100 AIR', percent: 62, charging: null, source: 'corsair', kind: 'keyboard' }],
  sources: { corsair: true, bluetooth: true, peripherals: true } }
```

`kind` (v5.2) says what the device is: `'mouse'`, `'keyboard'`, `'headset'` (headphones and
earbuds too, their case included), `'controller'`, `'system'` (the PC's own battery), `'ups'`,
`'other'` (the hardware says what it is, and it is none of these: a speaker, a phone, a
presenter) or `'unknown'` (the hardware does not say). It comes from what the device or the OS
declares (the iCUE device type, the Logitech device type, the Bluetooth class, the HID usage,
or the model's product id), never from the name, so a renamed mouse is still a mouse. Use it
to pick an icon or to find "my mouse" without matching names, and treat `'unknown'` as "show
it, with a plain battery icon". A device keeps its kind while it is asleep.

`source` is `'corsair'` (via the iCUE bridge), `'bluetooth'`, `'system'` (a laptop
battery pack or a USB-connected UPS), `'logitech'` or `'razer'` (a mouse or keyboard
on its USB dongle or cable, read directly; Razer is Beta), `'dongle'` (another brand's
mouse, keyboard, headset or controller, read directly with no program of that brand; Beta)
or `'usb'` (any other peripheral the Linux kernel reports). `charging` is a real boolean
for `'system'`, `'logitech'`, `'razer'` and `'usb'` entries, a boolean or `null` for
`'dongle'` ones, and `null` when a device cannot say: neither the iCUE SDK v4 nor the
Windows Bluetooth property exposes it. A device that stopped answering (a sleeping mouse, headphones
turned off) stays listed with its last `percent`, and then carries `lastSeen`, the time in
milliseconds of that reading, with `charging: null`. Fresh devices have no `lastSeen`, so show
it as old when it is there. Two devices of one model read `PRO X 2` and `PRO X 2 (2)`. `sources`
tells you whether each backend answered at all, so you can distinguish "no devices"
from "iCUE is off"; `sources.peripherals` is the direct dongle read, which runs
about every 5 minutes. A 2.4GHz dongle has no common standard, so a device Xenon has no
protocol for does not appear. Dongles are read on Windows and Linux, and on macOS in Beta. AirPods and Beats appear as
`'bluetooth'` entries, with a second `'<name> case'` entry when the case level is known;
their levels move in steps of 10. AirPods and Beats are read on Windows, and on macOS and Linux
in Beta.
The person can switch this reading off in Settings: `sources.peripherals` stays true and
only what the OS itself reports is left. When the OS stands in the way the payload also has
`access`: `{ kind: 'input-monitoring' }` on macOS, or `{ kind: 'udev', command }` on Linux
with the one line to paste. It is absent otherwise.

### 3b-bis. Per-adapter network (v4.11.10)

Asked for on Discord by someone building a workstation monitor: *"list all system
network adapters instead of only the currently active/global traffic"* — a 10GbE
NAS link, the internet link and a VMware VMnet, each on its own graph.

`streams: ["network"]` is its own grant, separate from `system`: it is traffic,
not a sensor, and the permission dialog says so in those words.

```js
{
  ok: true,
  downloadBps: 1340221,   // the PHYSICAL adapters, summed — what the Network tile draws
  uploadBps: 88104,
  ping: 12, latency: 3,
  loss: 0,                // percent of the last 60 echoes to 1.1.1.1 that never came back, null until measured
  interfaces: [
    {
      id: '{9F2A…}',            // stable across reboots; key your per-adapter settings on it
      name: 'NAS 10GbE',        // what the adapter is CALLED — your rename in Windows shows up here
      description: 'Intel(R) X550-T1',
      kind: 'physical',         // 'physical' | 'virtual'
      up: true,                 // null where the platform does not say
      speedBps: 10000000000,    // link speed, null when unknown
      rxBytesPerSec: 1220110,   // null until this adapter has two readings of its own
      txBytesPerSec: 41002,
      rxBytes: 84120334455,     // the raw cumulative counters, if you would rather do your own maths
      txBytes: 2210554,
    },
  ],
}
```

- **Every adapter is listed, virtual ones included** — that is the point of the
  request. `downloadBps`/`uploadBps` stay the sum of the **physical** ones,
  because a VPN or a VMnet carries the same packets a second time and adding
  them to the total would double-count.
- **`id` is what you remember, `name` is what you show.** On Windows `id` is the
  adapter GUID and `name` is the label the user typed in *Network Connections*;
  on Linux and macOS both are the interface name, since there is no second one
  to have. Do not key saved settings on `name` — renaming an adapter would lose
  them.
- **`rxBytesPerSec`/`txBytesPerSec` are `null`, not `0`, until there is something
  to measure**: an adapter needs two readings of its own before it has a rate,
  and one that appears mid-session (a VPN coming up) starts at `null` rather
  than reporting a spike the size of its lifetime counter. `Number(null)` is
  `0`, so guard with `v != null` or an unknown will draw as idle.
- **It is a PULL stream.** Send a `refresh` message at the cadence your graph
  wants — the floor is 900ms — and the answer arrives as an ordinary `data`
  frame, followed by a `refresh_result`:

  ```js
  window.parent.postMessage({ xenonSdk: 1, type: 'refresh', id: 1, stream: 'network' }, '*');
  ```

  It is the same message the lazy Discord streams use (see *`data`* above), so
  the same rules apply: the grant is required, and a hidden tile or a background
  service frame is refused — refresh while `visibility` says you are seen, and
  stop when it says you are not. It is pulled rather than pushed because the reading costs a
  collector run (a PowerShell round trip on Windows), and pushing it to every
  dashboard would make every install pay for a widget almost nobody has. While
  no granted widget is on screen asking, nothing runs at all.
- **The list is the machine's, live.** Unplug a dock and the entry is gone on the
  next refresh; plug it back and it returns with its rates at `null` for one
  tick. Draw from `id`, not from an index.

### 3b-ter. Per-disk I/O (v4.11.10)

The other half of the same request: *"let a widget list all detected disks and
allow the user to select which ones to display individually."* `streams:
["diskIo"]`.

```js
{
  ok: true,
  disks: [
    {
      id: 'phys0',               // 'nvme0n1' on Linux, 'disk0' on macOS
      model: 'Samsung SSD 990 PRO 2TB',
      serial: 'S6Z1NJ0T...',     // '' where the platform will not say
      kind: 'ssd',               // 'ssd' | 'hdd' | '' when not known
      sizeBytes: 2000398934016,  // null when not known
      volumes: [{ mount: 'C:', label: 'System', fstype: '' }],
      temperature: 41,           // °C, or null — see below
      readBytesPerSec: 104857600,
      writeBytesPerSec: 2097152,
      readIops: 812,
      writeIops: 44,
      readBytes: 88120334455,    // cumulative, if you would rather do your own maths
      writeBytes: 22105548812,
    },
  ],
}
```

- **Physical disks, not volumes.** A partition's counters are already inside its
  parent's, so listing both would double every number on screen. The volumes
  that live on a disk ride along in `volumes[]` so a row can say *"Samsung 990 —
  C:, D:"* instead of `phys0`.
- **Every rate is `null` until there is something to measure**, exactly like the
  network ones: a disk needs two readings of its own before it has a rate.
  `Number(null)` is `0`, so guard with `v != null` or an idle disk and an
  unknown one will draw the same.
- **`readBytesPerSec` and `readIops` are the same measurement in two units** —
  bytes moved and operations completed. A disk doing many small reads shows high
  IOPS and low throughput; one streaming a file shows the opposite. That
  difference is usually the interesting part.
- **`temperature`** is a number for drives that report it: solid-state ones on
  Windows (from the next version, asked of the drive itself, with no driver and no
  administrator rights), and on Linux wherever the kernel publishes one (nvme's own
  hwmon, the `drivetemp` module for SATA). It is `null` on macOS, for spinning disks
  on Windows (asking could keep them from sleeping) and for drives or USB bridges
  that do not answer. The `system` stream's `disks[]` entries carry the same
  `temperature` by drive letter or mount point, skipping spinning disks everywhere.
- **It is a PULL stream.** Send `{ xenonSdk: 1, type: 'refresh', id, stream:
  'diskIo' }` at your graph's cadence, exactly as for `network` above (900ms
  floor; the reading is cached 2s). On Windows it is three CIM queries,
  which is why nobody who has not asked for it pays for it — nothing runs while
  no granted widget is on screen.
- **`id` is stable enough to key settings on, `model` is what you show.** On
  Windows it is the physical disk index, on Linux the kernel name, on macOS the
  BSD name. `serial` rides along for anyone who wants to be certain across a
  re-plug.

### 3b-quater. Developer storage (v4.11.12)

How much space Docker, Ollama, editor folders and the WSL/Docker virtual disks
take on this machine. `streams: ["devStorage"]`.

```js
{
  ok: true,
  docker: { available: true, bytes: 9800000000, reclaimable: 7200000000 },
  ollama: { available: true, bytes: 14100000000, reclaimable: 9600000000, count: 5 },
  vscode: { available: true, bytes: 1300000000, reclaimable: 640000000, stale: 9 },
  vhdx:   { available: true, bytes: 12700000000, reclaimable: 4100000000, count: 2 },
  reclaimable: 21540000000,   // sum of what the Developer cleanup tile could free
}
```

- **Numbers, never names.** No image, model, project or path is in it: a widget
  learns how much space, never what is on the disk. `count` is how many Ollama
  models or virtual disks there are, `stale` how many editor folders belong to
  projects that no longer exist. Ollama's `reclaimable` leaves out the model
  Xenon's own AI uses.
- **`available: false` means the tool is not there or not running** (Docker
  daemon off, Ollama closed, `vhdx` off Windows), with `bytes` and `reclaimable`
  at 0. Show it as "not available", not as an empty disk.
- **Read-only.** The cleanup itself (prune, delete a model, move folders to the
  Trash, compact a disk) is the built-in Developer cleanup tile, for supporters,
  and there is no action for it: a widget can never delete anything through it.
  The stream is open to every widget that asks for it.
- **It is a PULL stream, and a slow one.** Each reading runs `docker system df`,
  asks Ollama and walks the editor folders, so it is cached for a minute on the
  widget side and 15s on the server. Refresh it when your widget is shown, not on
  a timer. The server answers `{ ok: false, error: 'not_granted' }` while no
  installed package holds the grant.

### 3b-quinquies. The way to the internet, stretch by stretch: `netPath` (v5.0.0)

When a game lags, the useful question is *where*: this PC's Wi-Fi, the router,
the provider, or the internet past it. `streams: ["netPath"]` times each stretch
on its own, from this PC, about once a second.

```js
{
  ok: true,
  link: 'wifi',        // 'wifi' | 'wired' | 'mobile' | 'vpn' | null: the interface the internet goes out on
  linkMbps: 866,       // its link speed, or null
  signal: 78,          // Wi-Fi level 0-100, the scale the OS shows; null off Wi-Fi or where the OS hides it
  dbm: -61,            // the same in dBm, or null
  router:   { now: 2.1, ms: 2.4, min: 1.1, jitter: 0.6, loss: 0, lossNow: 0, n: 30 },
  provider: { now: 9.2, ms: 9.8, min: 8.2, jitter: 1.1, loss: 0, lossNow: 0, n: 15 },
  internet: { now: 14.3, ms: 15.1, min: 12.9, jitter: 1.9, loss: 3.3, lossNow: 0, n: 30 },
  traffic: { downBps: 1250000, upBps: 81000 },  // this PC's bytes per second on that interface, or null
}
```

- **Each stretch is the round trip from this PC to that point**, in
  milliseconds, over its newest 30 echoes: `now` is the median of the newest
  answers (one late echo does not move it), `ms` the median of the window,
  `min` the best, `jitter` the mean change between answers in a row, `loss`
  the percentage lost over the window and `lossNow` over the newest 10 echoes,
  so a burst shows at once. `n` is how many echoes the window holds.
- **`null` means "not measurable here", never 0.** A whole stretch is `null`
  when it cannot be timed on this network: behind a VPN only `internet` means
  anything (the hops are the tunnel's); some routers and provider hops never
  answer; and the provider's hop is looked for in the background, so it arrives
  a few seconds after the first read. A number inside is `null` until there is
  an answer. `Number(null)` is `0`: guard with `v != null`, or a hop that
  cannot be timed draws as a perfect one.
- **Blame a stretch only when the trouble carries through.** A router or a
  provider hop may answer its own echoes late, or not at all, while it forwards
  traffic perfectly: what `internet` shows is what a game feels. A stretch is
  the cause when its delay or loss shows again in every stretch after it.
- **Numbers only.** No address of the PC, the router or the provider is in it,
  and no network name.
- **A pull stream with a cost.** Send `{ xenonSdk: 1, type: 'refresh', id,
  stream: 'netPath' }` about once a second while `visibility` says you are
  seen (900ms floor; the reading is cached 1s). The first refresh starts the
  echoes and everything stops 10 s after the last one, so with no granted widget
  on screen nothing runs. The first answers may carry `router` alone; the rest
  fill in over the next seconds. The server answers `{ ok: false, error:
  'not_granted' }` while no installed package holds the grant and `{ ok: false,
  error: 'unavailable' }` where it cannot measure.
- **What it sends, per platform.** Echoes go to the router, to the provider's
  first hop (timed the way traceroute does: an echo toward the internet that
  expires there) and to 1.1.1.1, or 8.8.8.8 on a network where 1.1.1.1 never
  answers. On Windows they are the system's own echoes and no process starts.
  On Linux and macOS a `ping` runs for the router and one for the internet
  while you read, and the provider's hop is timed with `tracepath` (Linux) or
  `traceroute` (macOS) every 2 s; where that tool is missing, it is `null`.
  `linkMbps` is `null` on macOS and on Wi-Fi under Linux; `signal` is `null`
  on macOS.

### 3b-sexies. Energy, hour by hour and day by day: `energy` (v5.0.0)

`streams: ["energy"]` gives what this PC drew, from the sensor history the
user turns on in Settings, Performance. It is the data for a kWh or cost
widget: the history keeps counting while no widget is on screen, so the day's
total is right even if the widget was closed for hours.

```js
{
  ok: true,
  enabled: true,          // the sensor history is on; false: nothing new is recorded
  sampleMinutes: 5,       // how often it reads (1, 2, 5, 10 or 15)
  now: { cpu: 41.2, gpu: 18.5, psu: 96.0, at: '2026-11-08T17:05:00.000Z' }, // W, last reading, or null
  hours: [ { t: '2026-11-08T17', cpu: 3.4, gpu: 1.6, psu: 8.1, covered: 300 }, … ], // 72 h
  days:  [ { t: '2026-11-08', cpu: 210.5, gpu: 96.1, psu: 512.0, covered: 36000 }, … ], // 90 days
}
```

- **Wh per source.** `cpu` and `gpu` are the processor package and the
  graphics card: only part of the PC. `psu` is what a power supply that reports
  itself (Corsair HXi/RMi and similar) delivers: the whole PC, past the socket's
  losses. `null` means that source never read in the bucket. For a total, take
  `psu` when it is there, else `cpu + gpu`, and **say which one you show**:
  never call CPU + GPU the PC's consumption.
- **`covered`** is the seconds of the bucket the history saw. A day the PC was
  off half of, or one with the history off, covers less; show it rather than
  scaling up.
- **`t`** is the local day (`YYYY-MM-DD`) or hour (`YYYY-MM-DDTHH`) of the PC,
  oldest first. Months are the days that share `YYYY-MM`.
- **The price is yours to ask.** Keep the price per kWh in `storage`; the
  stream has no money in it.
- **When it is empty.** With `enabled: false` and no days, the history was
  never on: say so and point at Settings, Performance, Sensor history. The
  server answers `{ ok: false, error: 'not_granted' }` while no installed
  package holds the grant.
- **Pull it rarely.** It changes once per sample: a `refresh` every minute is
  plenty (the reading is cached 60 s).
- **Out of sight too.** `energy` is the one pulled stream a background service
  frame may `refresh`: with `"background": true` and a granted badge, island
  or mini slot, a kWh chip by the clock keeps counting with no tile anywhere.
  A tile that is not on screen is still refused (`not_visible`), so send the
  chip from the service frame only (`init.service`), or the two frames fight
  over it.

### 3b-septies. The fans: `airflow` (v5.3)

`streams: ["airflow"]` gives how the PC's fans are with Airflow, the fan control
in the Xenon menu, Fans: whether Xenon drives them, in which mode, why, and
every fan with its speed. It is the data for a fan tile, a "why is it loud?"
badge or a pump card. Airflow is in beta in Xenon (new, run on few PCs so far): a widget
that changes the mode may say so too.

```js
{
  ok: true,
  state: 'driving',   // 'off' | 'checking' (the fan check runs) | 'watching' (Xenon only shows what it would do)
                      // | 'driving' | 'pc' (handed back to the PC) | 'unavailable' (Xenon cannot reach the fans)
  drive: 'on',        // the person's switch: 'off' | 'shadow' (watching) | 'on'
  mode: 'auto',       // 'auto' | 'quiet' | 'balanced' | 'cool' | 'pc'
  why: 'heat-gpu',    // the headline reason, a code (below), or null
  fans: [
    { id: 'lhm:chip0:1', name: 'Front', kind: 'fan', place: 'front', rpm: 812, duty: 31,
      xenon: true, leave: false, why: null },
    { id: 'lhm:gpu0:0', name: 'GPU', kind: 'fan', place: 'gpu', rpm: 0, duty: 0,
      xenon: false, leave: false, why: 'readonly' },
  ],
  check: null,        // while the fan check runs: { progress: 0.4 }
  quieterDb: 4.5,     // while watching: how much quieter Xenon would be, in dB (estimated), or null
  liquid: 36.4,       // (v5.3.2) the AIO's liquid in °C, to a tenth, or null
}
```

- **`liquid` is the coolant of an AIO** (all-in-one liquid cooler) as Airflow
  reads it: an iCUE LINK pump through the hub, a cooler LibreHardwareMonitor
  reads on Windows, or one the kernel reads on Linux. It is `null` on a PC
  without one, when the reading went stale or wrong (never `0`), and mostly
  while Airflow is off: it reads the liquid while it watches, drives or runs the
  fan check, and when off only when its fans are read, as each pull of this
  stream does. For reference, Airflow runs every fan it drives at full
  speed from 50 °C. Always °C (§3d-bis). The same number is `liquidTemp` in the
  `system` stream (§3c-sexies), for a widget that has only that.

- **`why` is a code**, translate it yourself: `idle` (nothing to do),
  `learning`, `spike-ignored` (a short spike left alone), `heat-cpu`,
  `heat-gpu`, `game-prepare` (a known game starting), `call-quiet`,
  `night-quiet`, and the warnings `hot` (every fan at full), `stall` (a fan
  stopped), `sensor` (a reading went wrong), `brain` (Xenon went silent and
  the PC took over), `impossible` (the targets cannot hold). Unknown codes may
  come later: show nothing rather than the raw code.
- **A fan's `why`** says why Xenon does not drive it: `readonly` (it can only be
  read), `leave` (the person left it to the PC), `unchecked` (the fan check
  has not measured it, or the fan on that header or a new graphics card's fan
  changed since), `three-pin`, `blind` (no speed reading), `unproven`
  (a model Xenon never tried, until the fan check sees it go back to the PC), `stall`,
  `sensor`, `brain`.
- **`rpm` and `duty`** are whole numbers or `null` (a fan with no speed reading).
  `duty` is the percent the fan is asked for, whoever asks.
- **Nothing here changes a fan.** The mode is the `fans` action (§5c-sexies);
  speeds are never a widget's to set.
- **When it is empty.** `{ ok: false, error: 'unavailable' }` on a Mac, a laptop
  or a PC whose fans Xenon cannot reach: hide the tile or say so.
- **Pull it about every 2 s** (the reading is cached that long), only while
  the widget is on screen.

### 3b-octies. Your own Bit: `bit` (v5.3)

Every Xenon has its own Bit, born on that PC and unlike any other: its colours,
pattern, antenna tip, eyes, cheeks, character and the clothes it wears.
`streams: ["bit"]` gives what a widget needs to draw THAT Bit, and the last move
it made on the dashboard, so a widget's Bit moves with the others.

```js
{
  ok: true,
  hatched: true,
  stage: 'young',      // 'egg' | 'baby' | 'young' | 'adult' | 'veteran' | 'legend'
  name: 'Bit',         // the name the person gave it (up to 24 characters)
  number: 1284,        // its number among every Bit born, or null (born offline)
  founder: false,      // had Xenon before 5.3
  everywhere: true,    // false: the person chose the classic Bit for the rest of the app
  genes: {             // what it looks like: hand it to the Bit kit, never decode it yourself
    classic: false, shiny: false, palette: 'sky-pastel', pattern: 'socks',
    patternColor: 'accent', tip: 'capsule', eyes: 'ink', cheeks: 'rosy',
    temperament: 'shy', quirk: 'juggle', voice: 'chirpy',
  },
  worn: ['scarf', 'hut'], // what it has on, item ids: one per place (see below)
  items: [],           // the items it wears that Xenon's hub made (a month's supporters' item, a newer
                       // shop item): their drawing, which the Bit kit takes in by itself (`layers` in
                       // Bit's own cells and, when there is one, the finer `fine` in half cells)
  played: { clip: 'wave', at: 1764000000000 },  // the last move on the dashboard, or null
  signal: 'done',      // what it has to tell, or null: 'done' | 'ask' | 'soon' | 'bell' | 'disk' | 'day'
  doing: 'code',       // what it does between moves, or null: 'idle' | 'code' | 'gamer' | 'tell'
                       //   | 'listen' | 'think' | 'talk'
}
```

Not hatched yet (or a reply Xenon cannot read as a Bit): `{ ok: true, hatched: false, stage: 'egg' }`.
When the person switched Bit and the AI off (Settings → Bit), or the server cannot be reached:
`{ ok: false, error: 'failed' }`. Show your widget's own empty state then, never an old Bit.

**Draw it with the Bit kit, never by hand.** A widget's frame runs only the
scripts of its own package, so copy `bit-kit.js` into the package (the MCP
`new_widget` with `bit: true` writes one; the same file is on the site,
`docs/create/bit-kit.js`) and load it before your script. A widget Bit makes in
Xenon's chat only needs the `<script>` line: Xenon adds the file (Xenon 5.5.1).

```html
<div id="bit"></div>
<script src="bit-kit.js" defer></script>
<script src="main.js" defer></script>
```

```js
const bit = XenonBit.mount(document.getElementById('bit'), { label: 'Bit' });
// on every data message of the bit stream, and again when the theme changes:
bit.set(m.data, { light: theme.appearance === 'light' });
```

- **The kit is the app's own engine**: the same shape, clips and clothes as the
  dashboard, the egg before it hatches, idle moves in its own character, still
  poses with reduced motion, and it stops while the frame is hidden.
- **Where its feet are.** The drawing is 18 wide by 17 high, with room around Bit for
  what it wears and does, and the floor is at 16/17 of its height. Give the host
  that shape (`aspect-ratio: 18 / 17`) and put that line on your ground, or Bit floats.
- **Your copy draws the clothes it knows.** When a Xenon update adds or redraws
  something Bit wears, copy the kit again to get it: an older copy keeps the
  drawings it came with.
- **Places.** An item's place is where it goes: on the body (`head`, `face`,
  `neck`, `back`, `feet`, `hand`), a `ride` under its feet that lifts it,
  a `prop` on the floor beside it, its `home` behind everything, and a
  `move` (how it teleports on the dashboard: nothing to draw). Every Bit has
  the little house `hut`. The kit draws each in its place, the home only while
  Bit sleeps; mount with `{ home: true }` to keep it behind Bit always (a room,
  a scene about Bit).
- **`played`** makes the kit play a move the dashboard played (a Deck key, Bit
  in the chat, another widget). The first update only says where things stand:
  a move from before the widget opened is not replayed.
- **`signal`** is what Bit has to tell on the dashboard: `done` (a job
  finished, like Claude Code or Codex), `ask` (a question waits for an answer),
  `soon` (an event is near), `bell` (a timer rang), `disk` (a disk is almost
  full), `day` (the one thing it tells a day about the PC, Xenon 5.5.1). Only the kind, never what it is about. Bit never holds anything up:
  the light on its antenna takes the sign's colour, and at its computer the
  screen shows a small picture of it (a check, a "!", a clock, a bell, a floppy
  disk, a light bulb). The kit draws both with the body; mount with `{ signs: false }` to
  draw your own from `signal`. It is `null` with nothing to tell, and on a
  desktop layer.
- **`doing`** is what Bit does on the dashboard between moves: `code` at its own
  computer while Claude Code or Codex work, `gamer` with a pad while the person
  plays a game, `tell` at its computer while it has a sign to tell, `listen`,
  `think` and `talk` while the person talks with Bit in the chat or by voice
  (it follows the talk: listening while they type or speak, thinking on the
  answer, talking while the voice answers), else `idle`. The kit plays the same
  loop (with `{ signs: false }`, `tell` rests as `idle`); a widget that draws
  Bit its own way can read it to put Bit at work in its scene. `null` where the page does not know it (a desktop
  layer). On the pump's screen `signal`, `doing` and `played` (moves asked from
  the chat, a Deck key or a phone) come too, read from the same live data.
- **`everywhere: false`**: the person keeps their own Bit in its own places (by the clock, on the desktop) and chose
  the classic Bit for the rest of the app. A widget where Bit is the subject ("my
  Bit") still draws theirs; one where Bit is a character in a scene (a pump
  style, a game) draws the classic Bit, as the app does:
  `bit.set(m.data, { light, classic: m.data.everywhere === false })`.
- **Never in it**: the seed, what Bit learned about the person (its traits and
  days) and what it owns. The genes draw it, nothing more.
- **Pull it about once a second**, only while the widget is on screen: nothing
  comes until you ask, `{ xenonSdk: 1, type: 'refresh', id, stream: 'bit' }`.
- To make it move, the `bit` action category (§5c-septies).

### 3b-nonies. What happened at home: `homeEvents` (v5.3)

The home log Xenon keeps on the PC while it is connected to Home Assistant or
UniFi Protect. `streams: ["homeEvents"]` gives the last 30 entries, newest first:

```js
{
  ok: true,
  events: [
    { kind: 'ring', place: 'Front door', at: 1764172800000 },   // at: ms since 1970
    { kind: 'person', place: 'Garden', at: 1764171000000 },
    { kind: 'opened', place: 'Kitchen window', at: 1764160000000 },
  ],
}
```

- **`kind`**: `ring` (the doorbell), `person`, `vehicle`, `package`, `animal`
  (what a UniFi Protect camera picked out) or `opened` (a Home Assistant door,
  window or garage door sensor going from closed to open). Plain motion is never
  logged. A new kind may come later: skip one you do not know.
- **`place`**: the camera's or the sensor's name as the person set it (up to 80
  characters, may be empty). Show it with `textContent`.
- **Only what happened while Xenon was running**, up to 100 entries and 48
  hours, one line a minute per kind and place.
- **`{ ok: false, error: 'log_off' }`**: the person switched the home log off in
  Settings (Smart Home or Cameras). Say so rather than showing an empty list.
- **Never in it**: a picture, a face, who it was, a camera id or an address.
- **Pull it every couple of seconds**, only while the widget is on screen.
  Nothing in the SDK opens a door, a lock or a camera.

### 3c. Clock speeds and frame rate (v4.11.7)

Six more numbers ride the `system` payload, so `streams: ["system"]` is the
whole grant — there is nothing extra to request and nothing new to approve.

```js
{ // …the rest of the system payload…
  cpuClockMHz: 4550,     // the fastest core right now, in MHz
  gpuClockMHz: 2610,     // GPU core clock
  vramClockMHz: 10501,   // GPU memory clock
  fps: 152,              // frames per second the person is SEEING
  presentFps: 223,       // frames handed over per second      (v4.11.8)
  displayFps: 152,       // frames the screen actually showed   (v4.11.8)
}
```

- **`cpuClockMHz` is the fastest core, not an average.** An average reads low the
  moment the OS parks half the cores, which on an idle desktop is most of the
  time — so it would show a number nobody recognises. On Apple Silicon it is the
  performance cluster, for the same reason.
- **`fps` is `null` unless a game is actually being measured.** It comes from
  PresentMon on Windows and MangoHud on Linux, and there is no source on macOS,
  so `null` there always. `null` means "nothing to report", never zero.
- **`fps` is the frame rate on the SCREEN** (v4.11.8). Frame generation pulls
  the two apart: DLSS FG at x2 on one game presented 223 frames a second and
  displayed 152, with RTSS and the NVIDIA overlay both reading ~155. `fps`
  follows the display side wherever the capture carries it, so it agrees with
  the other overlays instead of quoting a number no one else shows. Before
  4.11.8 it was the present side, and read high under FG.
- **`presentFps` and `displayFps` are those two halves**, for a monitoring widget
  that wants to show what frame generation is doing — the gap between them *is*
  the generated frames. Either can be null on its own: MangoHud and the DWM
  fallback report one number rather than two, and `displayFps` needs a capture
  with display timing in it. **Draw `fps` unless you specifically want the
  difference** — it is the one that is always the best available answer.
- **Every one of them is nullable**, and on more machines than you would guess:
  a clock needs LibreHardwareMonitor with sensor access (`sensorAccess: 'ok'`),
  `vramClockMHz` has no meaning on Apple Silicon's unified memory, and a card or
  driver that answers `[N/A]` leaves the field null rather than zero. `Number(null)`
  is `0`, so guard with `v != null` before formatting or you will print a
  confident `0 MHz` where the truth is "not readable here".

**On how often they arrive.** `system` is pushed every 5 seconds by default, and
these four are on that tick like everything else. That cadence is deliberate: the
sensor reads underneath it are LibreHardwareMonitor round-trips held in a cache
of the same length, paid continuously on a machine that is often also running the
game being measured.

**The user can raise it** in Settings → Performance → *Sensor refresh rate*: 5
seconds, 2, or 1. It moves the broadcast and the caches together, so 1 second
really is 1 second rather than the same reading sent five times. Each step says
what it costs where it is chosen, because five times the hardware reads is a real
price and it is theirs to accept.

**A widget cannot ask for it, and should not need to.** Write for the default and
interpolate between ticks for a smooth-looking number; if someone has raised the
rate, the same code simply gets fresher values. Never assume an interval — read
the payload when it arrives. A widget that treats 5 seconds as a constant will be
wrong on the machines that care most about it.

**RAM temperature (v5.5.1).** `ramTemp` rides the same payload: the hottest
memory stick in °C. It is `null` until the person turns **RAM temperature** on
(Settings → Performance → Sensor sources), on macOS, on sticks without a sensor,
and on Windows without the hardware sensors turned on. It is read every ten
seconds. Treat `null` as "not readable here", as with the other readings.

**Drive temperature (v5.5.1).** `diskTemp` is the warmest solid-state drive in °C,
and each entry of `disks[]` carries its own `temperature`. Nothing has to be turned
on. Both are `null` on macOS, for spinning disks and for drives that do not answer.
A Deck key shows either number with `{ source: 'sensor', name: 'ramTemp' }` or
`'diskTemp'`.

### 3c-bis. Every sensor, and which one the user chose — `sensors` (v5.0.0)

`system` carries one CPU temperature, one GPU temperature and one wattage of
each. Which physical sensor those come from is now the user's choice, in
Settings → Performance → *Sensor sources*, and `system` says which one it is:

```js
{ // …the rest of the system payload…
  sensorSources: {
    cpuTemp:  { auto: true, name: 'Core (Tctl/Tdie)' },          // Xenon's own pick
    gpuTemp:  { auto: false, id: '/gpu-nvidia/0/temperature/2', name: 'GPU Hot Spot', hw: 'NVIDIA GeForce RTX 4080' },
    cpuWatts: { auto: true, name: '' },
    gpuWatts: { auto: true, id: '/gpu-nvidia/0/power/0', missing: true, name: '' },
  },
}
```

- **Nothing to change in a widget that reads `cpuTemp`/`gpuTemp`/`power`.** The
  choice is applied on the server before the payload is sent, so every number in
  `system` already follows it.
- **`missing: true`** means the user chose a sensor this machine no longer has (a
  swapped card). The reading has gone back to the automatic one; say so if your
  widget names its source.

The `sensors` stream is the whole catalog, for a widget that wants more than the
headline numbers: the liquid temperature of an AIO, a VRM, one fan by name, the
hot spot of a GPU. One payload every 3 seconds. While the PC's screens are off
(and for 15 seconds after they wake) this stream, `system` and `processes` send
nothing, unless a paired device is watching: keep the last values.

```js
if (m.type === 'data' && m.stream === 'sensors') {
  const { sensors, problem, sensorAccess } = m.data;
  // sensors: [{ id: '/lpc/nct6798d/0/temperature/1', hw: 'Nuvoton NCT6798D',
  //             hwKind: 'board', type: 'temperature', name: 'CPU Socket',
  //             value: 41.5, unit: '°C' }, …]
  //   type:   'temperature' | 'fan' | 'power' | 'clock' | 'load'
  //   unit:   '°C' | 'RPM' | 'W' | 'MHz' | '%'
  //   hwKind: 'cpu' | 'gpu' | 'board' | 'storage' | 'cooler' | 'psu' | 'memory' | 'other'
  const liquid = sensors.find((s) => s.hwKind === 'cooler' && s.type === 'temperature');
}
```

1. **Nothing runs until you are granted it**, exactly like `processes`: the
   catalog is read only while a package holds this grant and a dashboard is
   open. On a PC with an NVIDIA card a read may refresh the card through
   LibreHardwareMonitor, which costs 60-80 ms at most every 2 seconds. Do not
   request it to show a CPU temperature: `system` already has that for free.
2. **`id` is stable, not readable.** Store it to remember which sensor the user
   picked in your widget; show `name` and `hw`. On Windows it is
   LibreHardwareMonitor's identifier and survives a reboot; on Linux it names the
   chip and the device it sits on (`hwmon/k10temp@0000:00:18.3/temp1`), because
   the `hwmonN` number changes at every boot.
3. **`value` is nullable.** A sensor that exists but cannot be read right now
   (no administrator rights on Windows, a probe that is not connected) is listed
   with `value: null`. Show "--", not 0.
4. **The list can be empty, and that is an answer.** A Mac reports one
   temperature per chip and no catalog, so `sensors` is `[]` there. On Windows
   without LibreHardwareMonitor it is empty too (Xenon adds its own drive
   entries, `drive/C:`, only to a list that has sensors); `problem: 'unavailable'` means
   no answer could be read at all, and `sensorAccess` (`'ok'`, `'needs_admin'`,
   `'missing'`) says why, as it does on `system`.
5. **`name` and `hw` come from drivers.** Render them with `textContent`.

### 3c-ter. The game you are playing, frame by frame — `perf` (v5.0.0)

`system` has one `fps` number every 5 seconds. `perf` is what the Game
performance tile draws: four readings a second while a game runs, with the lows
and the newest frame times.

```js
if (m.type === 'data' && m.stream === 'perf') {
  const d = m.data;
  if (!d.active) {
    // No game. `last` is the latest game played, or null:
    // { game: 'cyberpunk2077', durationS: 5400, avgFps: 97.2, low1Fps: 61.4,
    //   low01Fps: 48.9, cpuAvg: 41, gpuAvg: 96, cpuTempMax: 78, gpuTempMax: 71,
    //   deltaAvgFps: 12.3, … }   deltaAvgFps = against the time before, same game
    // A game that runs but draws no readable frames comes as
    // { active: false, game: 'Game.exe' }: name it instead of "no game".
    // reader: false means the frame reader (PresentMon) is not installed. On
    // Windows, access: 'rights' means Windows does not let Xenon read frame
    // rates yet, access: 'signin' that it does from the next sign-in (restart
    // the PC). Both of the first two are put right in Xenon: Settings →
    // Performance → Turn on. From Xenon 5.5.1 they also come with no game
    // running, so a tile can say it before the match.
    // From Xenon 5.3.2, past those: stopping: true when the frame reader keeps
    // ending, behind: true when another app is in front of the game, and
    // quiet: true when 20 s went by with none of these and still no frame.
    if (d.game) return showUnreadable(d.game, d.reader === false, d.access);
    return showIdle(d.last);
  }
  // d.process  the game's process name, 'Cyberpunk2077.exe'
  // d.fps      what reaches the screen; d.presentFps what the game hands over
  //            (higher with frame generation), d.displayFps as on `system`
  // d.avgFps, d.low1Fps, d.low01Fps   over the last 2000 frames (about 30 s at 60 FPS)
  // d.p99Ms    99th percentile frame time, in milliseconds
  // d.frames   up to 120 newest frame times in ms, oldest first (for a graph)
  // d.bench    { elapsedS } while a benchmark records, otherwise null
  // d.why      { verdict, reason } once the PC's own rules give the same answer on two
  //            system readings in a row (5 to 10 s at the default refresh), else null:
  //            verdict smooth | stutter | low; reason smooth, capped, vram_full,
  //            ram_full, gpu_hot, cpu_hot, gpu_bound, cpu_bound, mixed,
  //            no_gpu_reading, loading (shaders or streaming: nothing at its limit);
  //            with cpu_bound or mixed `app` { name, cpu } is the program other than
  //            the game and the system using the most of the processor (cpu = % of
  //            the whole CPU, 5 or more), with ram_full `app` { name, ramMB } the one
  //            holding the most memory (1024 MB or more); absent when none (5.0.0).
  //            The name is the process's (lowercase, no .exe): show it as text
  // d.exclusive true when the game runs in exclusive full screen: no window,
  //            yours included, can show over it (borderless or windowed full
  //            screen fixes that); false otherwise, and always false on Linux
}
```

1. **Nothing runs until you are granted it**, like `processes` and `sensors`:
   the stream starts only while a game runs, a dashboard is open and some
   package holds the grant (or the user shows the Game performance tile).
2. **Nothing arrives before the first game.** Until a reading comes, assume no
   game is running. When the game closes, one `{ active: false }` arrives at once,
   so do not wait for a timeout to clear your numbers.
3. **Every number but `fps` is nullable.** The lows need enough frames, and on
   Linux (MangoHud) there is only `fps`: no lows, no frame times, `process` empty. macOS has no
   way to read another app's frames, so there the stream never sends a reading.
4. **`process` and `game` are names from the system.** Render them with
   `textContent`.

### 3c-quater. The games you played — `gameSessions` (v5.0.0)

The list behind Settings → Performance → Games played: one summary per game
session, newest first, plus the newest against the one before it of the same
game. Its own grant, because it is history (which games, when, for how long),
and the dialog says so.

It is a PULL stream: ask for it when you need it, it changes only when a game
ends.

```js
window.parent.postMessage({ xenonSdk: 1, type: 'refresh', id: 1, stream: 'gameSessions' }, '*');

if (m.type === 'data' && m.stream === 'gameSessions') {
  const d = m.data;
  // d.enabled   false when the user turned "Games played" off: sessions is empty
  // d.current   { game: 'cyberpunk2077', start: 1793000000000 } while a game runs, else null
  // d.sessions  up to 20, newest first:
  //   { id: 'gs_m1x2', game: 'cyberpunk2077', start, end, durationS: 5400,
  //     avgFps: 97.2, low1Fps: 61.4, low01Fps: 48.9, frames: 524880,
  //     cpuAvg: 41, gpuAvg: 96, cpuTempMax: 78, gpuTempMax: 71 }
  // d.compare   the newest session against the one before it of the same game:
  //   { game, latestId, previousId, deltaAvgFps: 12.3, deltaLow1Fps, deltaLow01Fps }
  //   previousId and the deltas are null the first time a game is played
}
```

1. **Times are milliseconds since 1970**, as `Date.now()` gives them.
2. **Every number but `avgFps` is nullable.** On Linux (MangoHud) there are no
   lows; macOS has no way to read another app's frames, so the list stays empty.
3. **`game` is the process name without `.exe`, in lower case.** Render it with
   `textContent`.
4. Sessions shorter than two minutes are not kept, and at most 100 are stored.

### 3c-quinquies. Self-care meters — `vitals` (v5.0.0)

The Vitals meters (hydration, energy, stamina, focus, posture): how full each
one that is on is, when it runs out, the self-care level and the daily streak.
The same numbers the Vitals tile and Bit read. Pushed on every change (a
refill, a setting, the return from a break); `refresh` asks for it now.

```js
window.parent.postMessage({ xenonSdk: 1, type: 'refresh', id: 1, stream: 'vitals' }, '*');

if (m.type === 'data' && m.stream === 'vitals') {
  const d = m.data;
  // d.enabled         false when the user turned Vitals off
  // d.meters          only the ones that are on:
  //   { id: 'hydration', name: 'Hydration', percent: 62, everyMinutes: 45, emptyInMinutes: 28 }
  //   (name is in the user's language)
  // d.level           self-care level, from 1
  // d.refillsToday    meters refilled today
  // d.streakDays      days in a row with at least one refill (one missed day is forgiven)
  // d.bestStreakDays
  // d.away            true while the user is away from the PC: the meters are frozen
}
```

1. **`percent` is a snapshot.** Between pushes it drains linearly: one full
   meter lasts `everyMinutes`. Count down from `emptyInMinutes` if you draw a
   live bar, and stop counting while `away` is true.
2. To mark a meter done, ask for the `vitals` **action** category and send
   `{ type: 'vitalsRefill', vital: 'hydration' }` (or `'all'`). It writes
   exactly what a tap on the bar writes, streak and level included.

### 3c-sexies. An AIO's coolant: `liquidTemp` (v5.3.2)

One more number on the `system` payload, so `streams: ["system"]` is again the
whole grant:

```js
{ // …the rest of the system payload…
  liquidTemp: 36.4,   // the AIO's liquid (coolant) in °C, to a tenth, or null
}
```

- **It is Airflow's reading** (the `airflow` stream's `liquid`, §3b-septies):
  an iCUE LINK pump, a cooler LibreHardwareMonitor reads on Windows, or one the
  kernel reads on Linux.
- **Always °C**, like every temperature here: write it in the unit the person
  reads hardware in, `hwTempUnit` (§3d-bis).
- **`null` is the usual answer**: no AIO Xenon can read, Airflow switched off
  (it reads the liquid while it watches, drives or runs the fan check; when off,
  only for a moment when its fans are looked at, as in the menu's Fans tab), or a
  reading older than 10 seconds. Say "no reading" rather than `0`.
- **The scale is lower than a chip's**: an AIO's liquid sits around 30-40 °C,
  and Airflow runs every fan it drives at full speed from 50 °C. A ring that
  fills to 100 °C would hardly move; Xenon's own pump faces fill it to 60 °C.
- On a pump screen it is the reading "Coolant" of the sensor faces; a Deck key
  shows it with the live value `{ source: 'sensor', name: 'liquidTemp' }`.

### 3c-septies. How many notifications wait — `notificationCount` (next version)

The number of notifications waiting in the PC's notification center: a badge
on a bell. The number only: never who sent them or what they say. It is a
**pull** stream: send `refresh` when you want it (every few seconds is fine; the
answer is cached for 2 seconds and only a tile on screen gets one).

```js
window.parent.postMessage({ xenonSdk: 1, type: 'refresh', id: 1, stream: 'notificationCount' }, '*');

if (m.type === 'data' && m.stream === 'notificationCount') {
  const d = m.data;
  // d.count   how many wait now, or null when Xenon cannot tell
  // d.state   'allowed'      reading works, count is the number
  //           'off'          Xenon is not reading the PC's notifications: Settings →
  //                          Notifications → Windows notifications (or Calls) is off
  //           'denied'       Windows refused the access
  //           'starting'     the reader is starting: ask again in a moment
  //           'unavailable'  nothing here can count them (macOS; Linux has no count)
}
```

- **Say why there is no number** when `count` is null: "turn on Windows
  notifications in Settings" for `off` reads better than a bell stuck at 0.
- It counts what Windows still shows, every app included (the apps the person
  hid from Xenon's Notifications tile too), like the badge on the taskbar.

### 3c-octies. Files on this PC — `files` (next version)

A widget may read files and folders the person keeps on this PC: a to-do list
in Documents, a log a game writes, the files a tool drops in a folder. Only
what the manifest names, only after the person allows it, read only.

```json
{
  "streams": ["files"],
  "files": [
    { "kind": "file",   "path": "<Documents>/notes/today.txt" },
    { "kind": "folder", "path": "<Documents>/game/logs" }
  ]
}
```

A path starts with one of the person's own folders, `<Home>`, `<Desktop>`,
`<Documents>`, `<Downloads>`, `<Music>`, `<Pictures>`, `<Movies>` (Videos on
Windows and Linux), `<Temp>`, `<AppData>` or `<Runtime>` (iCUE's names, so an
imported iCUE widget keeps its own), or is a full path (`C:/…` on Windows,
`/…` elsewhere). No `.` or `..` steps. Up to 8 entries; a folder covers every
file inside it, at any depth. A whole home is never a folder (`<Home>`,
`<Runtime>`, `/Users/name`, `C:/Users/name`): name the folder inside it. The
person allows exactly these paths: a version that adds one asks again.

Ask for them (up to 16 paths at once, about once a second at most):

```js
window.parent.postMessage({ xenonSdk: 1, type: 'fileRead', id: 1, items: [
  { path: '<Documents>/notes/today.txt', since: lastMtime },   // since: leave the text out if unchanged
  { path: '<Documents>/game/logs' },
] }, '*');

if (m.type === 'file_result') {
  // m.ok false: error 'not_allowed' (no grant or nothing declared), 'rate_limited', 'offline'
  for (const r of m.items) {
    // r.asked     the path you sent
    // r.ok        false with r.error: 'not_declared', 'bad_path', 'missing', 'not_a_file',
    //             'not_text', 'too_big' (over 1 MB), 'later' (too much text in one answer: ask again)
    // r.kind      'file': r.path (the full path, forward slashes), r.mtimeMs, r.size,
    //                     r.content (UTF-8 text; absent when `since` equals r.mtimeMs)
    //             'folder': r.path, r.entries [{ name, mtimeMs, size }]: its files, not its
    //                     sub-folders, newest first, up to 200; r.more when there were more
  }
}
```

- **Nothing outside what you declared**: a link inside a declared folder that
  leads elsewhere is refused, and so is anything inside Xenon's own folder,
  the folders where apps keep their data (`Library` on macOS, `AppData` on
  Windows, `.config`, `.local`, `.cache` on Linux; `<AppData>`, Corsair's
  own folder, is the one exception, so `<Runtime>` reads nothing outside
  Windows), anything whose name starts with a dot (`.ssh`, `.env`, `.git`…),
  browser profiles, password managers and Xenon's settings backups, whatever
  the manifest says. A declared folder that is a
  link to a home counts as a whole home.
- **Text only**, up to 1 MB a file. Render it with `textContent`.
- **No watching from the PC's side**: ask again on a beat and send `since`;
  an unchanged file costs one look at its date.

### 3d. `lang` — host → widget (v4.11.8)

The `init` payload carries `lang` (the dashboard's language code). It is also
**pushed whenever the user changes the language**, so a widget already on screen
can re-render its own text:

```js
{ xenonSdk: 1, type: 'lang', lang: 'de' }
```

Handle it if your widget shows text of its own. Before v4.11.8 the code arrived
only at mount, so a widget open while its owner switched language stayed in the
old one until something reloaded it — which looked like the widget ignoring the
setting.

Xenon itself ships in eleven languages, so a widget that follows this is one
that feels native to everyone who installs it. A widget with no text of its own
can ignore the message entirely.

### 3d-bis. `tempUnit` — Celsius or Fahrenheit (v4.11.8)

Same shape as `lang`, for the same reason. The `init` payload carries
`tempUnit` — `'c'` or `'f'`, as the user set it in Settings — and a change is
pushed to every widget already on screen:

```js
{ xenonSdk: 1, type: 'tempUnit', tempUnit: 'f', hwTempUnit: 'c' }
```

Since v4.11.12 both carry `hwTempUnit` as well: the unit the user reads CPU and
GPU temperatures in. It is the same as `tempUnit` unless the user set it apart in
Settings (a forecast in °F with the CPU in °C, say), and it is always `'c'` or
`'f'`. A widget that shows hardware temperatures reads `hwTempUnit`; a weather
widget reads `tempUnit`. On an older Xenon the field is missing, so fall back to
`tempUnit`.

**The numbers are not converted, and will not be.** Every temperature Xenon
reports — `cpuTemp`, `gpuTemp`, the weather stream, everything — is Celsius, and
stays Celsius whatever this says. Converting on the way out would leave you
unable to tell 30 °C from 30 °F without reading this field anyway, so the field
is the honest half of the pair: the value is always the same unit, and this tells
you which one to *show*.

```js
const f = (c) => c * 9 / 5 + 32;
draw(unit === 'f' ? Math.round(f(cpuTemp)) + '°F' : Math.round(cpuTemp) + '°C');
```

Worth handling in anything that prints a temperature: a monitor widget showing
°C on a dashboard where the clock, the weather and the lock screen all say °F is
wrong in a way its author cannot see from their own machine. There is no
permission here — it says nothing about the user except which unit they read.

### 3d-ter. States your scripts set — `scriptStates` (v4.11.8)

Xenon has a named-value store any program on the machine can write to with one
HTTP call, so a Deck key can mirror something Xenon has no integration for (see
DEVELOPER.md → *Deck script states*). The user's shell, `.bat`, AppleScript or
Python does this:

```bash
curl -X POST 127.0.0.1:3030/state/set \
     -H 'Content-Type: application/json' \
     -d '{"name":"audio-out","value":"speakers"}'
```

Request the `scriptStates` stream and your widget sees the same values:

```js
// { xenonSdk: 1, type: 'data', stream: 'scriptStates', data: { states: { … } } }
if (m.type === 'data' && m.stream === 'scriptStates') {
  render(m.data.states['audio-out'] || '');   // 'speakers' | 'headphones' | undefined
}
```

Values are strings (≤ 200 chars); a name the script cleared is simply absent.
The map is pushed on every change **and once when your frame is granted the
stream**, empty map included — so an empty `states` means "nothing is set", not
"not told yet", and you never have to guess on a cold start.

**Read-only, by design.** There is no bridge message to WRITE one, and
`/state/set` refuses any call from a page or a sandboxed iframe (its opaque
origin reads as cross-site), so a widget cannot set one even by trying. That
store is shared and unnamespaced: one package writing `audio-out` would silently
fight another package — and the user's own script — over the same name. Your
package publishes **its own** states with `deck.states` instead (see §8), which
are declared in the manifest, namespaced `your-pkg/state-id`, and bindable to a
Deck key in exactly the same way.

So: `deck.states` to publish what *your widget* knows; `scriptStates` to react to
what the *user's scripts* know.

### 3e. Reading Spotify — `spotifyQuery` (v4.11.8)

A widget that browses a library needs authenticated reads. It gets them by
naming one, never by holding a token:

```js
addEventListener('message', (e) => {
  const m = e.data;
  if (m && m.xenonSdk === 1 && m.type === 'spotifyQueryResult' && m.id === 7) {
    if (m.ok) render(m.data); else showError(m.error);
  }
});

window.parent.postMessage({
  xenonSdk: 1, type: 'spotifyQuery', id: 7,
  op: 'savedAlbums', params: { limit: 50, offset: 0 },
}, '*');
```

`id` is yours and comes back on the reply, so several reads can be in flight at
once. Requires the **`spotify` stream** grant (`"streams": ["spotify"]`).

| `op` | params | reads |
| --- | --- | --- |
| `player` | — | current playback state |
| `queue` | — | what is playing and what is next |
| `devices` | — | the account's playback devices, each with `this_computer` (v5.5.1) |
| `playlists` | `limit`, `offset` | the user's playlists |
| `savedAlbums` | `limit`, `offset` | saved albums |
| `savedTracks` | `limit`, `offset` | Liked Songs |
| `recent` | `limit`, `before` | recently played |
| `followedArtists` | `limit`, `after` | followed artists |
| `artistAlbums` | `id`, `limit`, `offset` | an artist's albums |
| `albumTracks` | `id`, `limit`, `offset` | an album's tracks |
| `playlistTracks` | `id`, `limit`, `offset` | a playlist's tracks |
| `search` | `q`, `types`, `limit`, `offset` | search (`track,album,artist,playlist`) |

`id` takes a bare id, a `spotify:` URI or an `open.spotify.com` link — whichever
you happen to be holding.

**Two ops page by cursor, not by `offset`** (v4.11.8). Spotify does not offer
`offset` on either, and it does not use the same cursor for both:

- `followedArtists` continues from the last artist it gave you. Read
  `data.artists.cursors.after` off a page and send it back as `after`; when it
  is absent you are at the end.
- `recent` walks backwards in time. Read `data.cursors.before` and send it back
  as `before`.

```js
{ xenonSdk: 1, type: 'spotifyQuery', id: 8,
  op: 'followedArtists', params: { limit: 50, after: page1.artists.cursors.after } }
```

A cursor that is sent but unreadable comes back `error: 'bad_params'` rather
than quietly answering page 1 again — a "load more" cannot tell that apart from
a real page, so it would append the same rows and ask again forever.

**The data is Spotify's own, passed through unshaped.** Reshaping it would drop
fields your widget wants and would make Xenon the owner of a schema it does not
control, so the objects you get are the ones Spotify's Web API documents.

**One exception, and it is a removal rather than a reshaping** (v4.11.8): `queue`
comes back with the context wrap cut off. Spotify pads that endpoint by looping
the album or playlist — a five-track album sitting on the third track answers
with the two that are left and then the whole thing again, and again — and with
repeat off none of it will play. The rows are still Spotify's own objects; what
is gone is the part of the list that does not exist. It is only cut when repeat
and shuffle are both off and the repetition closes on the track playing now,
which is what tells padding apart from a queue that genuinely repeats a run of
songs; nothing is ever removed for merely being a duplicate, and nothing is
reordered. The same normalization the built-in Spotify tile uses.

Four things to expect:

- **`limit` and `offset` are clamped** (50 per page, 100 for `playlistTracks`).
  A library is paged — ask for the next page rather than a bigger one.
- **`error: 'insufficient_scope'`** means the user connected Spotify before
  `recent` and `followedArtists` existed. Their token is fine for everything
  else; tell them to reconnect Spotify in Settings, and only for those two.
- **`error: 'rate_limited'`** is your own budget, not Spotify's. These calls
  spend the *user's* Spotify quota, which the dashboard's own Spotify tile
  shares — search on a debounce, not on every keystroke, or you will stop their
  music working and it will look like Xenon broke. When the refusal came from
  Spotify the reply carries **`status: 429`** and **`retryAfterMs`**: wait that
  long. Retrying sooner keeps the whole account — the user's Spotify tile
  included — in the penalty box for longer. When it came from Xenon's own
  per-widget budget instead there is no `status`, and a second or two is enough.
  (Before 4.11.8 both fields were dropped on the way into the sandbox, so every
  widget had to guess.)
- **`error: 'not_connected'`** means no Spotify account is linked at all. Say so
  rather than showing an empty library.

**The host already absorbs bursts, so don't build a cache of your own** (v4.11.8).
Two identical reads still in flight share one call to Spotify, and a repeat
within a few seconds is answered from memory: 10 s for library pages and search
results, 3 s for `player`, `queue` and `devices`. So a re-render, a remount, a
tile coming back from hidden, or two tiles of the same widget cost nothing extra
— write the straightforward thing and let the host collapse it.

What that does *not* cover is paging: page 2 is a different read from page 1, and
scrolling a large library still spends one call per page. Fetch a page when it is
about to be seen rather than pre-loading the whole library, and keep what you
have drawn. Only answers are cached, never failures, so an error is always the
current state and a retry (after `retryAfterMs`) is always a real attempt.
Starting playback drops what was cached about playback, so the read you do right
after `spotifyPlayUri` sees the new queue.

**Playing something you found** is an action, under the separate `spotify`
action grant:

```js
{ xenonSdk: 1, type: 'action', action: { type: 'spotifyPlayUri', uri: 'spotify:album:…' } }
```

`track`, `album`, `artist` and `playlist` URIs only, validated before use.

**Add `contextUri` when the track came from somewhere** (v4.11.8) — an album, a
playlist, a list the person was looking down:

```js
action: {
  type: 'spotifyPlayUri',
  uri: 'spotify:track:…',            // the track they tapped
  contextUri: 'spotify:playlist:…',  // what they tapped it inside
}
```

Without it, Xenon plays the track inside its own album, starting at that track
(since 5.0.0), and the rest of that album follows. Spotify's desktop app shows a
lone track as playing and then loads nothing, so a track is never sent on its
own unless its album cannot be read or refuses it. Before 5.0.0 a track played
this way was a queue of exactly one song: it played and then everything
stopped. With `contextUri`, the same tap means *play this playlist, starting
here*, and the rest of the list follows, which is what Spotify's own clients
do. There is no separate offset: the track in `uri` is where the context starts.

`contextUri` takes an `album` or `playlist` URI and is used only when `uri` is a
track. Anything else (an artist URI, since Spotify cannot start an artist at a
chosen song, a malformed URI, a `uri` that is not a track) is ignored, and the
named track plays as it would with no `contextUri`, rather than a *different*
song than the one that was tapped. A context that refuses the track (a song
added with "add to queue" belongs to no playlist) falls back the same way. So
it is always safe to send.

**Opening Spotify when it is closed** (v5.5.1) — `spotifyLaunch`, in the same
`spotify` action grant. It starts the desktop app on the PC Xenon runs on:

```js
window.parent.postMessage({
  xenonSdk: 1, type: 'action', id: 12,
  action: { type: 'spotifyLaunch', mode: 'play' },   // 'open' (the default) | 'play'
}, '*');
// { xenonSdk: 1, type: 'action_result', id: 12, ok: true }
```

- `open` answers as soon as the app has started. It is not signed in yet: it
  joins `devices` a few seconds later.
- `play` waits for Spotify to sign in, starts the music on this PC and answers
  then, so it can take up to about 30 seconds. Keep your button busy until
  `action_result` comes. It needs Premium, like every playback action.
- Errors: `launch_failed` (the app is not installed, or did not start),
  `not_started` (`play` only: the app opened but was not ready in time, so offer
  Play again), `not_connected`, `premium_required`.
- It opens minimized when the user chose so in Settings. With Spotify already
  open, it brings it to the front.

**Which device is this PC** (v5.5.1): every row of `devices` carries
`this_computer`, `true` on the PC Xenon runs on. The rest of the row is
Spotify's own. Use it to transfer the music here, or to say "this PC". It is
`false` on every row when Spotify is closed here, or when two computers on the
account have the same name and Xenon cannot tell which is which. On an older
Xenon the field is missing. The computer's name is not given to widgets on its
own: it often holds the person's name.

```js
const here = data.devices.find((d) => d.this_computer);
if (here) act({ type: 'spotifyDevice', device: here.name });
else act({ type: 'spotifyLaunch', mode: 'play' });
```

**Why two grants.** Reading is the `spotify` **stream**; controlling playback is
the `spotify` **action** category, and they are asked for separately on purpose.
"Control Spotify playback" is play, pause and skip — someone's listening
history, saved music and followed artists are a different thing to hand over,
and a permission already granted for the first must not quietly become the
second. A widget that only controls playback still cannot read anything.

### 3f. Reading YouTube — `youtubeQuery` (v4.11.8)

The same shape as `spotifyQuery`, for a widget that browses YouTube. Requires the
**`youtube` stream** grant (`"streams": ["youtube"]`).

```js
addEventListener('message', (e) => {
  const m = e.data;
  if (m && m.xenonSdk === 1 && m.type === 'youtubeQueryResult' && m.id === 12) {
    if (m.ok) render(m.data.videos, m.data.nextPageToken); else showError(m.error);
  }
});

window.parent.postMessage({
  xenonSdk: 1, type: 'youtubeQuery', id: 12,
  op: 'channelVideos', params: { id: 'UC…', pageToken: '' },
}, '*');
```

| `op` | params | answers |
| --- | --- | --- |
| `subscriptionFeed` | — | `{ videos }` — the latest uploads from the channels the user follows |
| `subscriptionChannels` | `order`, `pageToken` | `{ channels }` — the channels themselves |
| `searchVideos` | `q`, `pageToken` | `{ videos }` |
| `channelVideos` | `id`, `pageToken` | `{ videos }` — a channel's uploads |
| `channelPlaylists` | `id`, `pageToken` | `{ playlists }` |
| `playlistVideos` | `id`, `pageToken` | `{ videos }` |

`subscriptionChannels` takes an **`order`**: `alphabetical` (the default),
`relevance` — YouTube's own ranking, which is what its apps show — or `unread`.
Anything else is refused as `bad_order` rather than quietly served in the default
order, so a widget offering "YouTube order" cannot end up showing A–Z under that
label. There is no descending order in the API; reverse a page yourself if you
offer Z–A, and say so if your list is paged, since reversing one page is not
reversing the list.

Every answer also carries **`nextPageToken`**: pass it back as `params.pageToken`
for the next page, and stop when it comes back `''`. Tokens are opaque — hand
back exactly what you were given. `subscriptionFeed` never pages (it is built
from several channels at once, not read from one list).

**The rows are Xenon's, not Google's** — the opposite call from the Spotify
reads, and for a reason worth knowing: these are the same rows the built-in
YouTube tile draws, so you get the fields a list needs and one place stays
responsible for reading Google's shape.

```js
video    { id, title, channel, channelId, image, seconds, embeddable, published }
channel  { id, title, image }
playlist { id, title, count, image }
```

`channelId` is the channel that **uploaded** the video, not the owner of the
playlist it was read from (v4.11.8) — hand it straight to `channelVideos` or
`channelPlaylists` to make the channel name on a row clickable. It is `''` when
the API did not give one, so test it before drawing a link.

`embeddable: false` means the owner does not allow the video to play outside
youtube.com — mark it in your list rather than letting someone tap it and find
out. `seconds` is `null` when the duration could not be read; draw no chip rather
than a wrong one.

**Quota is the thing to design around.** YouTube gives the account 10,000 units a
day, shared with Xenon's own YouTube tile, and **one `searchVideos` costs 100 of
them** while every other op costs 1 per page. So search on an explicit action,
never as-you-type. The host caches: search for 30 minutes per query and per page,
the subscription reads for 15 minutes, playlists and channel videos for 5, and a
channel's uploads-playlist id for half a day. Repeating a read you have already
made inside those windows costs nothing, so page forward and back freely — it is
new queries that cost.

Errors: `not_connected` (no YouTube account linked — say so, don't draw an empty
library), `bad_id`, `bad_page`, `bad_op`, `rate_limited` (the per-widget gate),
`quotaExceeded` and Google's other reasons passed through by name.

### 3f-bis. Reading Home Assistant history and cameras — `haQuery` (v4.11.13)

The `homeassistant` stream gives you the current state of the entities the user
picked in Settings → Home Assistant. Two more reads cover what a state alone
cannot draw: the last hours of a sensor, and a camera frame. Requires the
**`homeassistant` stream** grant, and works only for entities in that same
selection; anything else answers `not_selected` without Home Assistant being
asked.

```js
// The last 24 hours of up to 12 entities (1 to 72 hours).
window.parent.postMessage({
  xenonSdk: 1, type: 'haQuery', id: 21,
  op: 'history', params: { ids: ['sensor.outside_temp', 'binary_sensor.patio_door'], hours: 24 },
}, '*');

// One camera frame.
window.parent.postMessage({
  xenonSdk: 1, type: 'haQuery', id: 22, op: 'camera', params: { id: 'camera.gate' },
}, '*');

// A media player's cover art (v5.0.0), when its stream entity has `art: true`.
window.parent.postMessage({
  xenonSdk: 1, type: 'haQuery', id: 23, op: 'artwork', params: { id: 'media_player.living_room' },
}, '*');

addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.xenonSdk !== 1 || m.type !== 'haQueryResult') return;
  if (m.id === 21 && m.ok) {
    // m.series['sensor.outside_temp'] = { source: 'statistics', points: [{ t, avg, max }, …] }
    // m.skipped = ids the user no longer has selected (v5.0.0)
    drawTrace(m.series);
  }
  if (m.id === 22 && m.ok) img.src = m.src;   // a data:image/jpeg URL; m.at = when it was taken
  if (m.id === 23 && m.ok) cover.src = m.src; // a data: URL (JPEG, PNG, WebP or GIF)
});
```

- **History** uses Home Assistant's hourly statistics when the sensor has them
  (it has a `stateClass` in the stream), otherwise the recorded states in 48
  even buckets. On/off style states (`on`, `open`, `home`, `detected`) read as
  1 and their opposites as 0, so a door or a motion sensor draws a trace too.
  Answers are cached for five minutes: ask once when shown, not on a timer.
  Since v5.0.0 an id the user has since unticked is left out and listed in
  `skipped`, and the rest of the answer still comes back; only a request with
  no selected id at all answers `not_selected`.
- **Camera** returns one JPEG (at most 2 MB) as a `data:` URL, the only image
  your frame can show without network. Ask for a new one every few seconds
  while visible, and stop on `visibility: false`.
- **Artwork** (v5.0.0) returns the cover of what a selected media player is
  playing, at most 2 MB, through Home Assistant's own image proxy. The server
  keeps it until the track changes, so asking again when `title` changes is
  cheap. A player with `art: false` answers `no_artwork`.

Errors: `not_configured` (Home Assistant not set up), `not_selected`,
`bad_ids`, `too_many_ids`, `bad_hours`, `bad_camera`, `no_frame`,
`frame_too_large`, `bad_media_player`, `no_artwork`, `artwork_too_large`,
`bad_image`, `rate_limited`, `not_allowed`, and Home Assistant's own timeouts
(`ha_timeout`, `ha_request_timeout`).

The stream itself carries a little more since v4.11.13: `weather.*` entities
have `temperature`, `tempUnit`, `humidity`, `windSpeed`, `windUnit`; sensors
have `stateClass`; `person.*` and `device_tracker.*` carry only their state
(`home`, `not_home`, a zone name), never coordinates. Every entity has `changed`, the epoch ms of its last state change (not of every attribute update), so a widget can say "open for 12 minutes".

Since v5.0.0: `climate.*` entities add `targetLow` and `targetHigh` (the two
setpoints of `heat_cool`), `targetHumidity`, `minHumidity`, `maxHumidity`;
`media_player.*` entities add `art` (true when there is cover art to ask for)
and `group` (the ids of a multiroom group, only when it has two or more). The
stream is only sent when something in the user's selection changed, so a busy
home with sensors nobody picked no longer wakes your widget. The payload also
carries `areaOrder`, the room order the user set in Settings → Smart Home (room
names, top first; rooms not listed come after, devices with no room last), and
`entities` is in the user's own order inside each room: follow both if your
widget groups by room.

### 3g. A YouTube player inside your widget — `youtubePlayer` (v4.11.8)

`ytWatchPlay` (§ action categories) plays a video in **Xenon's** YouTube tile.
This is the other thing: a player **inside your own widget**, at a rectangle you
choose. Requires the **`youtubePlayer` action** grant (`"actions": ["youtubePlayer"]` —
the category name, like every other entry in `actions`).

Your frame cannot embed YouTube — it has an opaque origin and a CSP that blocks
all network, which is what makes installing a widget safe. So Xenon owns the
player and places it over your frame; you send commands and receive state.

```js
// Show it over the top half of your widget, then drive it.
send({ op: 'show', params: { video: 'dQw4w9WgXcQ', x: 0, y: 0, w: 320, h: 180 } });
send({ op: 'pause' });
send({ op: 'seek', params: { seconds: 90 } });
send({ op: 'hide' });

function send(m) {
  window.parent.postMessage({ xenonSdk: 1, type: 'youtubePlayer', id: ++n, ...m }, '*');
}
```

| `op` | params | does |
| --- | --- | --- |
| `show` | `video`, `x`, `y`, `w`, `h` | put a player there and start it |
| `load` | `video`, `x`, `y`, `w`, `h` | swap the video in the player you already have |
| `rect` | `x`, `y`, `w`, `h` | move/resize it |
| `play` / `pause` | — | |
| `mute` | `muted` (default `true`) | |
| `seek` | `seconds` | |
| `hide` | — | take it away |

Each reply is `{ type: 'youtubePlayerResult', id, ok, error }`. State arrives
unasked, as `{ type: 'youtubePlayerEvent', event, video, state, position,
duration, muted }` — `event` is `state`, `position`, `ended`, `error` (with
`code`) or `closed` (with `reason`), and `state` is one of `unstarted`,
`playing`, `paused`, `buffering`, `cued`, `ended`. Position updates arrive about
once a second; state changes arrive immediately.

Seven things the host decides, not you:

- **The rectangle is in YOUR viewport**, the same pixels the `size` message
  reports, with `0,0` at your top-left. It is clamped into your tile, so a
  rectangle reaching past the edge is trimmed rather than refused.
- **A player has a floor of 96×54 px** (`too_small` under that, and on a tile
  too small to hold one at all). A player nobody can see is a speaker, and a
  widget does not get one of those.
- **Re-send `rect` when your layout moves** — after a `size` message, after
  expand, after scrolling the player out of place. The host does not track your
  DOM; it cannot see inside your frame.
- **One player exists on a dashboard.** A second widget asking takes it over, and
  the first gets `closed` with `reason: 'replaced'` — so two videos can never
  talk at once. Handle `closed` and draw your fallback.
- **Your tile must be on screen.** Off-screen (another page, hidden, another tab)
  the player is torn down with `closed`/`gone`, and `show` answers `not_visible`.
  Ask again when `visibility` says you are back.
- **A video id is a video id.** `dQw4w9WgXcQ`, never a URL — `bad_video`
  otherwise. `seek` takes seconds, `bad_seconds` otherwise.
- **`error` code 101 or 150** means the owner disallowed embedding: that video
  will not play anywhere but youtube.com, so offer `openUrl` instead of retrying.
  Other codes are about this player or this PC, not about the video.

Fullscreen is deliberately withheld from the embed (it breaks the kiosk surface),
so YouTube's own fullscreen button does not appear. Make the player bigger with
`rect` — or, if the user expanded your tile, with `rect` again at the new size.

### 3h. OpenAI Codex plan usage — `codex` (v5.0)

The same numbers the built-in Codex tile shows about the user's OpenAI Codex
plan, which Codex shares across the ChatGPT desktop app, the editor extension
and the `codex` command. Xenon reads them from Codex itself, so the stream is
pushed only while something uses it (your widget counts once it is granted).

```js
{
  available: true,          // Codex is installed and answering
  signedIn: true,           // null while Xenon does not know yet
  plan: 'plus',             // Codex's own plan id, '' when unknown
  limits: [{                // one entry per limit bucket, the main one first
    id: 'codex', label: '',
    primary:   { usedPct: 42, windowMins: 300,   resetsAt: 1800000000000 },
    secondary: { usedPct: 7,  windowMins: 10080, resetsAt: 1800500000000 },
    reached: false,
  }],
  credits: { has: false, unlimited: false },   // or null
  usage: { today: 0, last7: 0, last30: 0, days: [{ date: '2026-10-06', tokens: 0 }] },  // or null
  activity: { running: 1, waiting: 0, approvals: 0 },
}
```

- **Name a window from `windowMins`, never from its position.** Paid plans
  read 5 hours (300) and one week (10080); the Free plan has a single 30-day
  window (43200) in `primary` and `secondary: null`. A window Codex did not
  report is `null`, never `0`.
- `resetsAt` is milliseconds since the epoch. `usage.days` is always the last
  30 local days, oldest first, with zeros on days without work; the tokens are
  the whole account's, as Codex reports them, not this PC's alone.
- **What it never contains:** a folder, a project or conversation name, a
  prompt, a command or patch, a session id or the account's email. The live
  approval cards stay in the built-in tile; a widget sees only their count.

### 4. `theme` — host → widget

Sent whenever the dashboard theme changes: `{ type: 'theme', theme: {…} }`.
Use `theme.palette` for new widgets. `surface` is the tile/modal surface,
`surfaceAlt` is a nested row/card, and `control` is an input or button well.
Use every `on…` value on top of its matching filled colour. The host derives
missing theme roles and applies its contrast guard before this payload is sent.
The palette is computed for this widget's own tile, so per-widget overrides
already appear in these values even though the widget runs in an iframe.
`theme.overrides` lists the role keys explicitly changed on that tile; most
theme-reactive widgets can ignore the list and apply the complete palette.

**Follow the user's panel opacity (optional).** Native tiles and their inner
cards get more see-through as the user lowers **Opacità pannelli** (Settings →
Aspetto → Superficie), so a background image shows through them. Two optional
palette values let your widget match that instead of looking heavier than the
rest of the dashboard:

- `palette.surfaceSoft` — the same colour as `surfaceAlt` but already carrying
  the current panel alpha, as an `rgba(…)` string. Use it as the background of a
  card/row you want to turn glassy with the dashboard.
- `palette.panelAlpha` — that alpha as a plain `0..1` number, if you would rather
  build your own colour from it.

Both are `null` on older hosts, or when the tile's tokens can't be read — always
fall back to the solid `surfaceAlt`. Keep using the solid `surfaceAlt` for any
surface you want to stay opaque no matter what the user sets.

Every colour role is a solid `#rrggbb`. Where the tile paints a role
see-through (on Liquid Glass the `line`, the cards and the keys are white or
black at 8-16%), the host lays it over the tile's `surface` first, so the hex
looks like what the tile shows. Before v5.1 the alpha was dropped instead, and
on Liquid Glass `line` and `control` arrived as pure white.

**Follow the user's panel edge (optional, v5.1).** Every tile has a 1px edge
whose strength the user sets with **Panel border** (Settings → Appearance), and
whose colour the look decides (white on Liquid Glass and Classic, the accent on
Pixel Retro, ink on Comic). Your frame inherits none of it, so two values carry it:

- `palette.panelBorder` — the edge colour exactly as the tile draws it, an
  `rgba(…)` string ready for `border: 1px solid …`.
- `palette.panelBorderAlpha` — the user's alpha alone, `0..1`, if you build
  your own colour from it.

Both are `null` on older hosts. A widget that draws a frame like a tile's uses
these instead of a guessed alpha. Cards **inside** a tile are another matter:
on Liquid Glass native cards have no edge at all (see `look` below).

**Follow the user's button colours (optional, v5.0.0).** In Widget style →
Controls the user can restyle a tile's own buttons, tabs, chips, the selected
button and text fields. Native tiles change by themselves; your widget runs in
its own document, so Xenon sends the same choice as `theme.controls`, on `init`
and on every `theme` push:

```js
controls: {
  variant: 'soft',                        // 'filled' | 'soft' | 'outline' | 'ghost' | null
  bg: 'color-mix(in srgb, #ff5fa2 18%, transparent)',
  text: 'rgb(255, 95, 162)', border: 'transparent', hover: '…',
  activeBg: '#1b0b14', activeText: '#ffffff',       // the selected button
  fieldBg: '…', fieldText: '…', fieldBorder: '…',   // inputs, selects, textareas
  radius: 14, borderWidth: 1                        // px numbers
}
```

Every key is optional: only what the user set is there, and `controls` itself is
`null` when they set nothing, so keep your own look in that case. The colours are
ready-to-use CSS values (hex, `rgb(…)` or `color-mix(…)`), never a `var(…)`. Put
them on your root as variables and let your stylesheet fall back to your own:

```js
function applyControls(c) {
  const root = document.documentElement.style;
  const map = { bg: '--btn-bg', text: '--btn-text', border: '--btn-border', hover: '--btn-hover',
    activeBg: '--btn-on-bg', activeText: '--btn-on-text',
    fieldBg: '--field-bg', fieldText: '--field-text', fieldBorder: '--field-border' };
  Object.values(map).concat(['--btn-radius', '--btn-bw']).forEach((v) => root.removeProperty(v));
  if (!c) return;
  Object.entries(map).forEach(([k, v]) => { if (c[k]) root.setProperty(v, c[k]); });
  if (typeof c.radius === 'number') root.setProperty('--btn-radius', c.radius + 'px');
  if (typeof c.borderWidth === 'number') root.setProperty('--btn-bw', c.borderWidth + 'px');
}
// button { background: var(--btn-bg, var(--my-button)); color: var(--btn-text, inherit); }
```

### Transparency and `color-scheme`

A widget with `background: transparent` shows what is behind it: the tile's panel,
or, when the person takes the panel away ("Remove background" in the Xenon menu),
the desktop or the game. That is how a widget becomes words alone on the screen.

A sandboxed iframe is composited transparently only while its used `color-scheme`
**matches the one of the frame element**. When they disagree the engine paints an
**opaque canvas** under your transparent backgrounds, white or black, and your own
CSS is blameless. From 5.0.0 the host matches the frame element to your page, on load
and whenever your root element changes, so a transparent widget stays transparent
whatever it declares.

Keep declaring one all the same, in step with the theme: it sets the look of form
controls and scrollbars, and on Xenon 4.11.13 and earlier a widget that declares none
is a solid **white block** on the dark dashboard.

```css
:root { color-scheme: dark; }          /* sensible default */
```
```js
document.documentElement.style.colorScheme =
  theme.appearance === 'light' ? 'light' : 'dark';   // on init AND on theme
```

The same mechanism, in the opposite direction, is documented in
`server/spotlight.html` for the frameless native window: setting a scheme there
*creates* the opaque backdrop it must not have.

### Following the skin (`theme.skin`)

`appearance` tells you light or dark; `skin` tells you which of Xenon's two visual
languages is on. Reacting to it is what separates a widget that *matches* the
dashboard from one that merely uses its colours.

```js
document.documentElement.classList.toggle('retro', theme.skin === 'retro');
```

What Pixel Retro actually is, so you can mirror it rather than invent it (the
source of truth is `server/styles/themes-retro.css`): **zero border radius**
everywhere, **2px** borders instead of hairlines, **hard offset shadows** with no
blur (`3px 3px 0 rgba(0,0,0,.55)`), no top-light wash or glass sheen, uppercase
micro-labels, and the `'VT323', 'Courier New', monospace` stack. VT323 is loaded
by the host document and will **not** resolve inside your sandboxed frame, which
is fine: name it first and let Courier New take over, exactly as the app does on
a machine without the font. Do not bundle a pixel font for this.

`skin` folds Liquid Glass and Classic into `'glass'`, so a widget written before
Liquid Glass keeps working. From v5.1 `theme.look` names the look itself:
`'liquid'`, `'glass'` (Classic), `'retro'` or `'comic'`. What Liquid Glass does
inside a tile (source of truth: `server/styles/liquid-tiles.css`): **cards and
rows have no outline**, they are soft wells a few percent darker than the sheet;
buttons are a soft fill with no border; separators are a faint line. So on
`look === 'liquid'` drop the outline from your cards and let the fill carry them:

```js
const root = document.documentElement;
root.dataset.look = theme.look || theme.skin || 'glass';  // older Xenon: no look
/* [data-look="liquid"] .row { box-shadow: none; border: 0; } */
```

Two things worth not getting wrong. Any transition or easing should be dropped or
stepped under Retro — a CRT console does not glide. And if you set sizes through a
container query, remember the query can only style **descendants** of the
container element, so `container-type` on your root plus `@container { :root {…} }`
is a silent no-op: put the container on `body` and the variables on the element
below it.

A dual-palette theme (one that ships both a light and a dark half — see
[THEME_SYSTEM.md](THEME_SYSTEM.md#dual-palette-themes)) is resolved before the
payload is built, so `appearance` and `palette` always describe the tone actually
on screen. A widget that reacts to `theme` messages needs no special handling: it
receives a fresh one when the user switches mode, and when Windows flips scheme
while they are on Auto.

```js
function applyTheme(theme) {
  const p = theme && (theme.palette || theme); // fallback for older hosts
  if (!p) return;
  const vars = {
    background: '--bg', surface: '--surface', surfaceAlt: '--surface-alt', control: '--control-bg',
    text: '--text', muted: '--muted-text', dim: '--dim-text', line: '--line',
    accent: '--accent', onAccent: '--on-accent', success: '--success',
    warning: '--warning', danger: '--danger', info: '--info'
  };
  for (const [key, cssVar] of Object.entries(vars)) if (p[key]) document.documentElement.style.setProperty(cssVar, p[key]);
  // Optional: a card surface that follows the user's panel opacity. Fall back to
  // the solid surfaceAlt when the host didn't send it.
  document.documentElement.style.setProperty('--surface-soft', p.surfaceSoft || p.surfaceAlt);
}
/* …then style your cards with it: .card { background: var(--surface-soft); } */
```

### 4b. `size` — host → widget

Your tile's current pixel box and device pixel ratio, sent right after `init`
and again on every resize (dragging the tile, or a different surface):

```js
{ xenonSdk: 1, type: 'size', width: 480, height: 120, dpr: 2 }
```

Why it matters: a widget always fills its tile (`width/height: 100%`), and it
**does not auto-scale its content**. A desktop browser, a short wide touchscreen and a phone give
the same tile a *different* pixel size and DPR, and `vw/vh` inside the sandboxed
iframe resolve against the iframe's own box — so a layout built from viewport
units **reflows** and looks different on each surface (this is the usual "it's not
1:1" surprise). The fix is to design at a **fixed reference size** and scale the
whole thing to fit, using `size`:

```html
<div id="stage"><!-- your content, laid out for exactly REF_W × REF_H --></div>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; }
  #stage { width: 400px; height: 100px; transform-origin: top left; }
</style>
<script src="fit.js"></script>
```

```js
// fit.js
const REF_W = 400, REF_H = 100;
const stage = document.getElementById('stage');
addEventListener('message', (e) => {
  const m = e.data;
  if (m && m.xenonSdk === 1 && m.type === 'size') {
    const scale = Math.min(m.width / REF_W, m.height / REF_H);  // contain; use max() to cover
    stage.style.transform = 'scale(' + scale + ')';
  }
});
parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
```

Now the widget renders **identically** on the browser and the Edge — same
proportions, just scaled to whatever tile it's placed in. (You can read your own
size from `window.innerWidth`/`innerHeight` too, but `size` also carries `dpr` and
fires on tile resize.) Size the tile itself by dragging its corner in layout-edit
mode — that's the only thing that sets a widget's height.

The user can enlarge or shrink one widget's text and keys (Edit dashboard, **Aa**, 80% to
200%). Your frame is then laid out in a smaller or larger box and drawn to fill the same
tile: `width`, `height` and your window's own size follow, and `dpr` includes the
enlargement. A layout that follows its size needs nothing more.

**Try every size before you publish.** A tile can be as small as 200 × 116 px and as wide as
the whole screen, and people run the interface at 100, 130 or 150%, which leaves your frame
fewer pixels. Text that is cut or a key that cannot be reached is the most common complaint
about widgets. If your layout follows its size instead of scaling:

- let the body scroll when it runs out of height (`overflow: hidden auto`), and keep rows from
  shrinking under their text (`flex-shrink: 0`);
- in a low, wide tile put things side by side instead of squeezing a column;
- drop decoration first, then a chart, never a number, a name or a key;
- let a row of keys wrap or narrow together (`flex-wrap: wrap`);
- ask your own box with `@container` or the `size` message, never the screen;
- test with your longest name, and with German or Russian words if you translate.

A coding assistant can ask `widget_issues` what your tile cuts off, and Bit tells you too.

**What `dpr` is for, and what it is not.** `width` and `height` are already the
tile's real CSS pixels; `dpr` never multiplies them. It exists for one job:
sizing a `<canvas>` **backing store** so your drawing isn't blurry on a
high-density surface.

```js
const CSS_W = 600, CSS_H = 400;             // the canvas' CSS box
canvas.style.width  = CSS_W + 'px';         // CSS px, never multiplied by dpr
canvas.style.height = CSS_H + 'px';
canvas.width  = Math.round(CSS_W * dpr);    // device px, the backing store
canvas.height = Math.round(CSS_H * dpr);
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);     // keep drawing in CSS px coordinates
```

Multiply a **CSS** size by `dpr` and your content comes out 1.25× to 2× bigger
than the tile on a Windows desktop at 125–200% scaling, while looking perfectly
fine on the Edge, where `dpr` is 1. The overflow is clipped, so whatever lives at
the edges of your layout (a paddle, a sidebar, a button) is simply not there on
the browser. If a widget looks right on one surface and cropped on the other,
this is the first thing to check.

### 4c. `visibility` — host → widget (v4.9)

Whether your tile is on screen right now. Sent immediately after `init`, then
again every time the answer changes:

```js
{ xenonSdk: 1, type: 'visibility', visible: false }
```

**You cannot work this out for yourself, so do not try.** `document.hidden`
inside your iframe follows the whole *browser* tab. It stays `false` when your
tile is behind another tab in a tab group, or on a dashboard page the user has
scrolled away from — cases where nobody can see you, which on an always-on
display is most of the time.

While `visible` is `false`: you receive no `data` pushes, `refresh` is refused
with `not_visible`, and the browser has already stopped your
`requestAnimationFrame` loop. What keeps running is **every `setInterval` and
`setTimeout` you started**, and that is CPU spent on a tile nobody is looking at.
Stop them:

```js
let timer = null;
addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.xenonSdk !== 1) return;
  if (m.type === 'visibility') {
    if (m.visible) { if (!timer) timer = setInterval(tick, 1000); tick(); }
    else { clearInterval(timer); timer = null; }
  }
});
```

When you come back, the host replays the current value of every stream you were
granted, so you do not need to re-request anything — just render what arrives.
Background **service frames** never receive this message: they exist precisely to
keep running out of sight.

### 4c-bis. Tile shape — `shape` (host → widget) (v4.11)

A tile does not have to be a rectangle. Either the user gives one a silhouette
from the style editor, or your package declares one for its own tile in the
manifest:

```json
{ "shape": { "preset": "hexagon" } }
{ "shape": { "path": "M .5 0 L 1 .5 L .5 1 L 0 .5 Z", "fit": "fit", "inset": 4 } }
```

The curated presets are `squircle`, `circle`, `hexagon`, `diamond`, `cut-corner`,
`parallelogram`, `ticket`, `arch`, `shield`, `wave` and `blob`. A `path` is your
own outline **drawn in a unit square**: x and y both run 0 → 1, so the same path
fits a 2×2 tile and a 12×4 one. It must start with `M`, be closed with `Z`, and
contain nothing but path commands and numbers — anything else is dropped, and
your package still installs. `"fit": "fit"` keeps the outline's proportions
instead of stretching it with the tile.

This is **not a permission**. It changes your own tile and nothing else, so there
is no dialog and no grant. Two things follow from that: a shape the *user* picked
for that tile always wins over yours, and you cannot shape anybody else's tile.

**Your content is clipped by the silhouette, so the host tells you where the
inside is.** You cannot measure this yourself — introspection stops at the iframe
boundary — so right after `init`, and whenever the shape changes, you receive:

```js
{ xenonSdk: 1, type: 'shape', path: 'M .12 0 L .88 0 …Z', fit: 'stretch',
  safe: { t: 2, r: 13, b: 2, l: 13 } }
```

`safe` is the margin to keep clear, in **percent of the tile**, per side. A tile
with no shape reports an empty `path` and zeros. Xenon already insets your frame
by that much, so a widget that ignores the message is simply laid out inside the
safe box; read it when you want to place something against the real edge (a
background, a full-bleed image) or to change layout inside a narrow silhouette:

```js
addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.xenonSdk !== 1 || m.type !== 'shape') return;
  document.body.classList.toggle('shaped', !!m.path);
  document.body.style.setProperty('--safe-x', m.safe.l + '%');
});
```

### 4c-ter. Widget icon — `icon` (v4.11.11)

Every widget has an icon: on its tab when the user groups tiles into tabs, and
beside its name when they search for it in the "+" panel. A built-in widget has
its own; a package without an `icon` gets the generic puzzle. Declare yours in
the manifest:

```json
{ "icon": "M4 18 8 11l4 3 4-7 4 5" }
{ "icon": ["M3 10h7c3 0 4-8 6-8s2 8 5 8", "M3 16h18", "M3 21h11"] }
{ "icon": { "path": "M12 3 3 21h18Z", "fill": true } }
```

Draw it **in a 24×24 box** (x and y run 0 → 24), the same grid as the built-in
icons, and keep a 2 px margin: the host draws it with a 2 px round stroke in the
current text colour, so it sits in the tab bar as one of the family and follows
the theme with no colour of its own. `"fill": true` fills the paths instead, for
a glyph that is a solid shape. Up to 4 paths of up to 600 characters each; path
commands and numbers only (the same allowlist as a tile `shape`). Anything else
drops the icon, your package still installs, and it shows the puzzle.

It reads at 15 px in a tab and 18 px in the "+" panel, so draw for that size:
three or four strokes, no detail thinner than the stroke, no text. Test it next
to the built-in icons before you publish.

This is **not a permission**: it changes your own entries and nothing else. The
host never parses it as markup; each path is set with `setAttribute('d', …)` on an
SVG `<path>`. Older Xenon versions ignore the field.

### 4c-quater. Where your widget is — `placement` (host → widget) (v5.0.0)

The same widget can sit on the dashboard, on the desktop, over a game or beside
another app's window. `init` says which, and a change is pushed:

```js
{ xenonSdk: 1, type: 'placement', placement: { where: 'overlay', dashboard: false } }
```

- `where`: `'dashboard'` (a dashboard page, on any screen or a paired phone),
  `'desktop'` (under the windows, on the desktop), `'overlay'` (above
  everything, games included), `'anchor'` (following one app's window),
  `'background'` (a service frame) or `'ambient'` (an Ambient scene on the
  dashboard). An Ambient scene the user also shows on the PC itself says
  `'wallpaper'` (the animated wallpaper, behind the desktop icons: nothing on
  it can be clicked) or `'screensaver'` (full screen after the PC sits idle; any
  input ends it, so never ask for a tap there). Both fill whole monitors that
  nobody is touching: keep motion slow and draw a few frames a second, not one
  per screen refresh. Xenon steps its own scenes' endless CSS animations to
  12 fps there; your frame's loop is yours to pace.
  A widget with [`pump`](#manifestjson) the user put on an AIO pump's screen says
  `'pump'`, with `shape`: `'round'`, `'square'` or `'wide'` (a 480 x 480 round
  screen is the common one). Nobody touches it: draw one big readout, keep a
  round one inside the circle, and ask for no taps. (v5.3)
  It also brings `look`, what the user chose for that line of the pump in
  Xenon → Screens: `{ colors: ['#6ee787', '#8ab4f8', '#ffd75e', '#b4a0ff'],
  warn: '#ff5a5f', background: '#000000', size: 'normal', units: 'f' }`.
  `colors` is four `#rrggbb`, the first one leading (rings, hands, glow);
  `warn` is the `#rrggbb` for a reading that runs hot; `background` is the
  `#rrggbb` behind everything; `size` is `'normal'` or `'big'` (bigger
  numbers); `units`, `'c'` or `'f'`, is there only when the user picked a
  unit for that line: show every temperature in it then, else follow
  `init.tempUnit` / `hwTempUnit` as anywhere. `live` is there when the user
  left the line's colours to follow what it shows (Colours → Live, the default):
  four `#rrggbb` from a calm reading to a hot one (cool blue, green, amber,
  red). `colors` are then Xenon's own; to match the screens Xenon draws, tint
  each reading along `live` as it works harder. Use
  them when they fit your design; they change when the user changes them, and
  the frame reloads. Missing on an older Xenon: keep your own colours. (v5.3)
  As the screen's style ([`pumpStyle`](#manifestjson)) it also brings `line`,
  the line you are drawing: `{ face: 'sensors', moment: 'base', readings: ['cpuTemp', 'gpu'] }`.
  `face` is `'sensors'` (the readings, from the `system` stream), `'game'` (the
  FPS, `fps` in `system`, and the readings picked for it), `'music'` (the song,
  `media`) or `'clock'` (the time): draw your own take on it. `readings` are the
  ones the user picked for that line, the first one leading (`[]` for music and
  the clock): ids from `cpuTemp`, `cpu`, `gpuTemp`, `gpu`, `ram`, `vram`, `power`,
  `fps`, `cpuClock`, `gpuClock`, `liquidTemp` (the AIO's coolant, `liquidTemp` in
  `system`: null while Airflow reads none), `ramTemp`, `diskTemp` (v5.5.1, the
  `system` fields of the same names). `moment` says why the line is on show, only its
  kind: `'game'`, `'music'`, `'time'`, `'app'`, a situation, or `'base'` for
  the rest of the time; never which app or which hours. Each line is a new
  frame. While your widget cannot show (removed, Store widgets off, not
  approved) Xenon draws those lines itself. Ask for the streams you draw. (v5.3)
- `dashboard`: `false` when the user runs Xenon as widgets only, with no
  dashboard. Leave out anything that says "open it on the dashboard" then.

Use it for layout, not for permission: over a game, keep to the essentials and
leave the middle of the screen alone, and let the clicks reach the game with
[`layer`](#4e-bis-letting-clicks-through--layer-widget--host-v500). No grant is needed, it says nothing about
the user, and you cannot move yourself: where a widget goes is the user's
choice. On an older Xenon the field is missing: treat that as
`{ where: 'dashboard', dashboard: true }`.

The same goes for when it shows. The user can give any placed widget a rule (only
during music, except during a call, between two times...), and the widget then
leaves the screen and returns like a hidden tab: keep no state that depends on being
seen. There is no SDK call to read or set the rule.

On the screen a widget can be as small as 48 x 48 px, enough for one button
that stays in a corner. Design for it if that is what your widget is: fill the
frame, keep the whole of it clickable, and set a transparent background so the
user can take the card away. While it waits for the user's permission the box
grows to 220 x 140 px by itself, then goes back. A built-in tile stays at
160 x 120 px or more, and so does a tab group.

### 4d. `notice` — host → widget (v4.10)

Whether a Xenon pop-up is on screen right now. Sent immediately after `init`,
then again every time the answer changes:

```js
{ xenonSdk: 1, type: 'notice', active: true }
```

A pop-up does not hide your tile, so `visibility` never fires for one — but it
does cover part of the screen for a few seconds. This exists for widgets where
that matters: a game, a teleprompter, anything the user is actively following.
Pause on `active: true`, carry on when it goes back to `false`.

```js
addEventListener('message', (e) => {
  const m = e.data;
  if (m && m.xenonSdk === 1 && m.type === 'notice') {
    if (m.active) game.pause(); else game.resume();
  }
});
```

**It carries no content, and it never will.** You learn that something is
showing, never what it says: Xenon mirrors Windows notifications, which means
real message text, and a sandboxed widget has no business reading it. For the
same reason there is nothing to grant here — "a pop-up is up" is UI state, like
`visibility`.

There is also no way for a widget to suppress a pop-up. Whether an interruption
is worth showing is the user's call, not a widget's, and it is theirs to make in
Settings → Notifiche → **Non disturbare**, which can hold routine pop-ups back
while a full-screen scene or game mode is running. Errors, warnings, reminders
and timers always come through, on every setting.

Background **service frames** never receive this message.

### 4e. Filling the screen — `expand` (widget → host) (v4.11)

Declare `"expand": true` and — once granted — your widget may ask to paint its
tile over the **whole dashboard**. This is for content that a tile genuinely
cannot hold: a board, a map, a full-size game. It is the same thing the Browser
tile's `expand` does, for your own package.

```js
// Inside a click/tap handler on your own button:
parent.postMessage({ xenonSdk: 1, type: 'expand', id: 1, on: true }, '*');
// → { xenonSdk: 1, type: 'expand_result', id: 1, ok: true }
//   { xenonSdk: 1, type: 'expand_result', id: 1, ok: false, error: 'no_gesture' }

// Give the screen back:
parent.postMessage({ xenonSdk: 1, type: 'expand', on: false }, '*');
```

And the host tells you the current state — right after `init`, and again every
time it changes, including when the **user** collapsed you:

```js
{ xenonSdk: 1, type: 'expand_state', expanded: true }
```

**Always render from `expand_state`, never from your own request.** You can be
collapsed by things you never hear about otherwise: Escape, the ✕, a swipe to
another dashboard page, the user entering layout edit mode. Your tile also
receives the usual [`size`](#4b-size--host--widget) message when the box
changes, which is what you re-lay-out against.

Rules the host enforces, and why:

- **A live user gesture is required.** A tap inside your (sandboxed) frame
  carries user activation to the host for a few seconds, and that is the signal
  Xenon checks. Without it, `ok: false, error: 'no_gesture'` — so a widget can
  never take the screen while the user is reading something else. Send the
  request straight from the tap handler, not after an `await`.
- **One at a time, tiles only.** A second package asking replaces the first.
  Service frames are refused (`not_allowed` — there is nothing to show) and so
  is an `ambient` package, which already owns the screen.
- **Off-screen widgets are refused** (`not_visible`), and so is any request
  while the user is arranging the layout (`busy`).
- **Collapsing always works.** `on: false` is never rate-limited and never
  refused, whatever state the grant is in.
- **The way out is Xenon's, not yours.** The host draws a ✕ over your
  **top-right corner** (~20 px inset, ~38 px) and closes on Escape. Keep that
  corner clear of anything interactive while expanded, the same rule Ambient
  scenes follow.
- **You are not reloaded.** The tile is expanded in place, so your page keeps
  running with everything it held in memory, both ways.

Off the dashboard (v5.0.0): on the desktop or over everything, the widget fills
the screen its window covers and takes every click there until it closes. Those
windows never take the keyboard, so Escape does nothing: the ✕ is the way out. A
widget attached beside an app is its own small window and has nowhere bigger to
go: `init.expand` is `false` there, and a request gets `unavailable`.

Errors: `not_allowed` (not granted, or a service/ambient frame), `no_gesture`,
`not_visible`, `busy`, `unavailable`.

### 4e-bis. Letting clicks through — `layer` (widget → host) (v5.0.0)

On the desktop, over everything or beside an app (`placement.where` is
`'desktop'`, `'overlay'` or `'anchor'`), your widget can let the mouse pass
through its box to whatever is under it, and take it back. It is still drawn;
only the clicks go past. Over a game that is the difference between a counter
the player can forget about and one that eats the shot they fire at that corner.

```js
parent.postMessage({ xenonSdk: 1, type: 'layer', id: 1, through: true }, '*');
// → { xenonSdk: 1, type: 'layer_result', id: 1, ok: true }
//   { xenonSdk: 1, type: 'layer_result', id: 1, ok: false, error: 'not_in_layer' }

// Take the clicks back, for instance when the game has ended:
parent.postMessage({ xenonSdk: 1, type: 'layer', through: false }, '*');
```

No grant is needed: a widget can only give clicks away from itself, never take
them from another window. What the user keeps, whatever you ask:

- **Edit mode** makes every box take clicks again, so the user can always move,
  resize or remove you.
- **A tab group** keeps taking clicks, so its tabs can still be pressed.
- **Open at full size** ([`expand`](#4e-filling-the-screen--expand-widget--host-v411)),
  your box takes clicks, so the ✕ can be pressed.
- **A widget that starts again** (a reload, an update) takes clicks until it asks
  again.

So nothing that can only be pressed should sit in a box that lets clicks
through. Ask for it while it is useful (a game is running) and give it back when
it is not, so the user can tap you again.

Errors: `bad_request` (`through` is not `true` or `false`), `not_in_layer`
(on a dashboard page, or from a service or ambient frame). On a Xenon older than
5.0.0 nothing answers: treat silence as "not available".

#### Sizing your box — `layer` with `fit` (v5.0.0)

On the desktop or over everything, the box is a share of the screen the user
drew. A counter wants the opposite: a box as big as what it shows. Declare
`"fit": true` in the manifest, measure what you drew and ask for that size in
CSS px:

```js
const r = document.querySelector('.row').getBoundingClientRect();
parent.postMessage({ xenonSdk: 1, type: 'layer', id: 2, fit: { w: Math.ceil(r.width), h: Math.ceil(r.height) } }, '*');
// → { xenonSdk: 1, type: 'layer_result', id: 2, ok: true }
```

The box keeps the corner it leans on (a counter in the top right grows to the
left and down), stays inside the screen, adds the tile's own edge around your
frame and is saved like a move the user makes. Ask again only when your size
changes (a reading switched on, another language), not every frame. Answers:
`not_allowed` (no `"fit": true`), `not_in_layer` (a dashboard tile: there the
tile's size is the user's), `unavailable` (beside an app, or in a tab group),
`busy` (edit mode is open), `bad_request` (not two positive numbers). Once
refused, keep drawing for the box you have and stop asking.

### 4e-ter. Your own options — `options` and `option` (v5.0.0)

What a widget shows is a choice the user makes once. Declare the choices in the
manifest `options` and Xenon draws them, in the user's language, in two places:
**Options** on the widget's row in the Store (Installed), on every screen, a
dashboard tile, a browser and a paired phone included; and its card in the Xenon
menu (Widgets) when it sits on the desktop or over a game. Xenon keeps the values
(they survive restarts and updates while the ids stay the same). Bit can list and
change them too (`list_widget_options`, `set_widget_option`).

```json
"options": [
  { "id": "form", "kind": "select", "label": { "en": "Shape", "it": "Forma" }, "default": "row",
    "choices": [{ "value": "min", "label": "Minimal" }, { "value": "row", "label": "Row" }] },
  { "id": "net", "kind": "group", "label": "Network" },
  { "id": "ping", "kind": "toggle", "label": "Ping", "default": true, "group": "net" },
  { "id": "look", "kind": "group", "label": "Look" },
  { "id": "accent", "kind": "color", "label": "Accent", "default": "#00e5ff", "group": "look" },
  { "id": "opacity", "kind": "number", "label": "Opacity", "min": 0, "max": 100, "step": 5, "unit": "%", "default": 80, "group": "look" },
  { "id": "caption", "kind": "text", "label": "Caption", "default": "", "group": "look" },
  { "id": "probe", "kind": "sensor", "label": "Sensor", "of": "temperature" },
  { "id": "backdrop", "kind": "media", "label": "Background", "accept": ["image", "video"], "group": "look" },
  { "id": "zone", "kind": "timezone", "label": "Time zone" },
  { "id": "city", "kind": "place", "label": "City" }
]
```

Each kind arrives as you would use it: a toggle `true`/`false`, a select its value, a color
`"#rrggbb"` (lowercase), a number a number within its range, a text a string (it may be empty),
a media option `{ url, type: 'image'|'video', width, height }` or `null` (none picked), a time zone
an IANA id or `""` (then use the PC's: leave `timeZone` out of `Intl.DateTimeFormat`), a place
`{ id, name, lat, lon }` (the PC's own when the person left it empty and allowed your `weather` stream) or `null`, a sensor an id from the [`sensors` stream](#3c-bis-every-sensor-and-which-one-the-user-chose--sensors-v500) or `""` when the
person left it to you: then pick one yourself, and say which in your widget. A sensor option lists
the PC's sensors in the panel; reading its value still needs the `sensors` stream in `streams`.
A picked file is served from your widget's own address, so it loads on every screen your widget
does, a paired phone included, with no permission and no `hosts` entry: put `url` in an `<img>` or a
muted `<video autoplay loop playsinline>`, and use `width` and `height` to lay it out before it
loads. Pictures are PNG, JPEG, WebP or GIF; videos WebM, or MP4 kept as WebM where the PC has
ffmpeg. A new pick is a new `url`.
`color`, `number`, `text`, `sensor`, `sensors`, `media`, `timezone` and `place` come in the next version (a Xenon before it leaves them out
of the panel and of `init.options`), as do selects of more than 8 choices and up to 48 options.

The values come in `init.options`, and in an `options` message whenever the user
(or another copy of your widget) changes one:

```js
// host → widget
{ xenonSdk: 1, type: 'options', values: { form: 'min', ping: true } }
```

A choice made inside your widget (a settings page of your own) goes to the same
place, so the menu shows it too: one change per message, toggles as `'on'` or
`'off'`, a select as one of its values, a color as `'#rrggbb'`, a number as a number or its
text, a text as itself (up to 200 characters), a sensor as its id or `''`, a sensor list as `id=#rrggbb,…` or `''`, a time zone as its IANA id or `''`, a place only as `''` (where the PC is), a media option only as `''`
(it clears the pick; a file is picked by the person in Options).

```js
parent.postMessage({ xenonSdk: 1, type: 'option', id: 3, option: 'ping', value: 'off' }, '*');
// → { xenonSdk: 1, type: 'option_result', id: 3, ok: true }
```

Only your own package's declared options can be set. Errors: `not_allowed` (no
`options` in the manifest), `bad_request` (`option` not a string, `value` neither a string nor a number),
`bad_option` (an id or value you did not declare), `rate_limited` (more than one
every 200 ms: send a list one after the other). Every copy then gets the
`options` message, the sender included. On a Xenon older than 5.0.0 nothing
answers and `init.options` is missing: keep your choices in your own store there.

### 4e-quater. Your copy number — `edition` (v5.0.0)

A widget sold for Sparks in the Store can show which copy this is ("No. 042").
The hub numbers every copy bought with Sparks, per Store entry, in the order they
were bought, and the number comes in `init.edition`: a whole number, the same on
every PC the buyer opens their copy on, and kept across updates. A number is
never given to two buyers: a copy taken back (a refund) leaves its number unused.

```js
const n = init.edition;   // 42, or null
if (Number.isInteger(n)) badge.textContent = 'No. ' + String(n).padStart(3, '0');
```

It is `null` for every copy that was not bought with Sparks (your own build, a
supporter's pass, an item code, the 7-day trial, an older Xenon) and is missing
before 5.0.0: draw nothing then, never a made-up number. It needs no permission
and nothing in the manifest. Say "numbered" in your Store text only when every
copy is sold with Sparks; how many copies exist is the Store entry's copy cap,
not something the widget knows.

### 4e-quinquies. The ring of lights around a pump — `pumpRing` (widget → host) (v5.3)

Many pump screens sit inside a ring of LEDs. While your widget draws a line of
a pump screen (as its [`pumpStyle`](#manifestjson), or as the face of one line)
and the user left that ring moving as the style draws (the pump's Lights → How
they move → Like the style), you can say how it moves:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'pumpRing', effect: 'level', level: 0.72 }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'pumpRing', effect: 'spin', colors: ['#00e5ff', '#ff2e88'] }, '*');
```

- `effect`: one of the light effects listed below, the same the user picks from
  in Lights. Never `'beat'` or `'meter'`: they read the sound, and only the user
  turns that on. Anything else keeps it still. How fast the moving ones go, how much
  of each (its tail, stars, drops), how lit its dark part stays and which way
  round stay the user's (Lights → Speed, Amount, Background light, The other way
  round). The effects that follow the PC (its load, its fans, today's sky,
  the weather, a timer) read it on their own: a widget only names them. `'fans'`
  stands still on a PC where Xenon reads no fan.
- `level`: 0 to 1, how far the line is, for `'level'` and `'heat'`. Without it
  Xenon uses the line's first reading, or the song's time.
- `colors`: up to three `#rrggbb`, the colours of what you show, used when the
  ring follows the screen. Without them the ring takes the line's own colours.

The effects, generated from Xenon's own list of light effects:

<!-- LIGHT-FX:START (auto-generated by tools/gen-sdk-reference.mjs — do not edit by hand) -->
- Calm: `'still'` (Your colours, standing still), `'breathe'` (All the lights fade in and out slowly), `'alternate'` (Two colours swap places slowly, like a tide), `'aurora'` (Soft curtains of colour drift, like northern lights), `'candle'` (Each light flickers on its own, like a flame), `'starry'` (A few lights at a time glow softly and fade, like stars), `'lava'` (Slow blobs of your colours drift and melt into each other), `'shift'` (Every light together, from one colour to the next).
- Moving: `'spin'` (A light with a long tail goes round), `'turn'` (Your colours turn round, every light on), `'comet'` (A bright head with a fading tail runs round), `'orbit'` (Two lights chase each other on opposite sides), `'scanner'` (A beam sweeps from one end to the other and back), `'chase'` (Small groups of lights step forward, like a theatre sign), `'bands'` (Bright and dim bands roll round), `'fill'` (The lights fill one by one, then empty, a new colour each time), `'ripple'` (Rings of light spread out from the top), `'sparkle'` (Quick white glints over your colours), `'rainbow'` (Every colour of the rainbow, turning; its own colours), `'heartbeat'` (Two beats and a rest, like a heart), `'fire'` (Flames rise from the bottom, hottest at the root), `'rain'` (Drops slide down and fade), `'lighthouse'` (One wide beam turns slowly, like a lighthouse).
- Following the line or the PC: `'level'` (Fills up to a reading, from your first colour to your last; follows `level`), `'heat'` (Warms from your colour to red as a reading rises; follows `level`), `'clock'` (An arc for the hours, a dot for the minutes, a spark for the seconds; follows the time), `'load'` (Turns faster and warmer the harder the PC works; follows how hard the PC works), `'fans'` (Blades of light that turn with your fans; follows the fans' speed), `'sky'` (Today's sky: dawn, day, sunset and night at your times; follows today's sunrise and sunset; its own colours), `'weather'` (The weather outside: sun, clouds, rain, snow, storms; follows the weather outside; its own colours), `'timer'` (Empties as a Xenon timer runs down; follows a Xenon timer running).
<!-- LIGHT-FX:END -->

Xenon takes it at most once a second and only from a widget on a pump screen;
anywhere else, or when the user picked how the ring moves, nothing happens and
nothing answers. Your last word holds until the line changes. Say it again when
what you show changes, not on every frame. Not a permission. On an older Xenon
nothing happens.

### 4e-sexies. The pump's alerts, your way — `pumpAlert` (host → widget) (v5.3)

A pump style that sets [`pumpAlerts`](#manifestjson) is told when an alert
comes and when it goes, and shows it its own way. Xenon then draws no card over
it: it writes the words in the band at the bottom, and your widget keeps the rest.

```js
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.xenonSdk !== 1 || d.type !== 'pumpAlert') return;
  // d.kind: 'notify' | 'call' | 'timer' | 'discord' | 'hot', or null when it is over
  // d.band: how much of the screen's height, from the bottom, Xenon writes in (0.38; 0 when over)
  // d.seconds: how long it stays; 0 for a call, which stays while it rings
});
```

- You get the kind only: never the app, the title, the words, who calls or a
  timer's name. Xenon writes those itself, and leaves a message's words off
  whenever the pump may not show them (as it does for every pump).
- Keep what you draw above `band` while an alert is up (the words sit there),
  and go back to the line when `kind` is `null`. A new alert can follow at once.
- It comes only while your widget draws a line of a pump screen as its style. If
  the screen changes while an alert shows (a game starts, your page loads late),
  Xenon follows: you are told again with the seconds left, or told `null` when
  another face takes over.
- With [`pumpRing`](#4e-quinquies-the-ring-of-lights-around-a-pump--pumpring-widget--host-v53)
  you can give the ring one calm effect for the alert (a `'ripple'` for a message,
  a `'chase'` for a call). Keep it calm: no flashing.

On an older Xenon, or without `pumpAlerts`, nothing comes and Xenon's own card
covers the screen as before.

### 5. `action` — widget → host, and `action_result` — host → widget

```js
window.parent.postMessage({
  xenonSdk: 1, type: 'action',
  id: 42,                                   // your correlation id
  action: { type: 'media', cmd: 'playpause' }
}, '*');
// later:
// { xenonSdk: 1, type: 'action_result', id: 42, ok: true }
// { xenonSdk: 1, type: 'action_result', id: 42, ok: false, error: 'not_allowed' | 'rate_limited' | …server error code }
```

Actions per category (validated again server-side by Xenon's action registry —
the same gate Deck keys go through):

| Category | Actions |
|----------|---------|
| `media` | `{ type: 'media', cmd: 'playpause' \| 'next' \| 'previous' }`, `{ type: 'mediaSeek', position }` — seek to an absolute position in seconds. `position` must be finite and non-negative; fractional values are rounded to the nearest whole second and the registry caps them at 24 hours before the active player may clamp them to the track. A live/non-seekable source returns `not_seekable` or `unavailable`. While dragging a timeline, preview locally and send one action on pointer release instead of fighting the bridge's 250 ms action rate limit. |
| `volume` | `{ type: 'volume', mode: 'mute' \| 'up' \| 'down' \| 'set', value }`, `{ type: 'appVolume', app, mode, value }`, `{ type: 'appMute', app, mode }` — `app` is the `proc` field from the `audio` stream. Note `appVolume` with `mode:'set'` does **not** unmute: raise a muted app and send `appMute` too, or nothing comes out. |
| `audioDevice` | `{ type: 'audioDevice', device }` — make an output device the default, i.e. move your sound to another set of speakers or headphones. `device` is the `id` of an entry in the `audio` stream's `speakers[]`; nothing else works. A **separate grant from `volume`** on purpose: approving "change the volume" is not approving "choose my speakers", and folding the two together would have widened every existing grant with no prompt. The server resolves the id against the live output enumeration before acting, so an id that is merely well-formed — or that names a microphone — is refused. There is no action to change the *input* device. `{ type: 'audioDeviceToggle', deviceA, deviceB }` (v4.11.10) flips between two of them in one call: see *Moving the sound between two outputs* below. `{ type: 'audioDeviceFirst', device1, device2, device3? }` (v4.11.12) moves it to the first of a list that is connected right now: see *The first output that is connected* below. |
| `mic` | `{ type: 'micMute', mode: 'toggle' \| 'mute' \| 'unmute' }` |
| `lighting` | `{ type: 'lightPower', state: 'toggle' \| 'on' \| 'off' }`, `{ type: 'lightColor', color: '#rrggbb' }`, `{ type: 'lightAuto' }`, `{ type: 'lightEffect', style, color }`, `{ type: 'lightDevice', device, mode, color }`, `{ type: 'lightPart', device, part, color }`, `{ type: 'signalRgbEffect', effect }` — the whole RGB system (iCUE + WLED/Hue/Nanoleaf/OpenRGB/Home Assistant lights/Chroma). `style`: `none\|solid\|breathing\|cycle\|wave\|aurora\|candle\|palette`; `mode`: `follow\|color\|animation\|temperature\|album\|off\|custom` (`custom` shows what the user set for each part and LED of that device in Settings → Lighting, a colour or an effect of its own; LEDs left unset, or a device without a map, follow Xenon like `follow`); `color`: `#rrggbb`. `lightColor` sets a fixed colour across the whole rig, `lightAuto` clears it back to your configured lighting. `lightPart` colours one part of a device (a fan, the pump, a strip: `part` is its `index` in the `lighting` stream) and leaves the rest of that device looking as it did; without `color` the part goes back to following Xenon. Requires lighting configured in Settings → Illuminazione. |
| `chroma` | `{ type: 'chromaColor', device, color }`, `{ type: 'chromaOff', device }` — Razer Chroma per-device lighting (`device`: `all` \| `keyboard` \| `mouse` \| `mousepad` \| `headset` \| `keypad` \| `chromalink`; `color`: `#rrggbb`). Requires the user to enable Razer Chroma in Settings. |
| `wavelink` | `{ type: 'wlInputVolume', mixId, mix, value }`, `{ type: 'wlInputMute', mixId, mix }`, `{ type: 'wlOutputVolume', mix, value }`, `{ type: 'wlOutputMute', mix }`, `{ type: 'wlMixVolume', mixId, value }`, `{ type: 'wlMixMute', mixId }`, `{ type: 'wlEffect', mixId, effectId, mode: 'toggle' \| 'on' \| 'off' }`, `{ type: 'wlSwitchMonitoring' }`, `{ type: 'wlSetMonitorMix', monitorMix }` — Elgato Wave Link mixer (`mix`: `stream` \| `local` \| `all`; `value`: 0–100; ids from the `wavelink` stream: `wlMixVolume` and `wlMixMute` take a `mixes[].id`, `wlEffect` a `channels[].id` and one of its `effects[].id`, Wave Link 3 only, `wl_unsupported` otherwise). Requires the user to enable Wave Link in Settings. |
| `wavelinkOutput` | `{ type: 'wlOutputDevice', deviceId }` — move the Wave Link output to another device, `deviceId` from `outputs.devices[].id` in the `wavelink` stream. Wave Link 3 only. Its own line in the permission dialog, for the reason `audioDevice` is apart from `volume`. |
| `sonar` | `{ type: 'sonarVolume', channel, mode?, value, mix? }`, `{ type: 'sonarMute', channel, mode, mix? }`, `{ type: 'sonarChatMix', value }`, `{ type: 'sonarMode', mode }` — the SteelSeries GG Sonar mixer. `channel`: `game`, `chatRender`, `media`, `aux`, `chatCapture` (the microphone) or `master`; `value`: 0…100 for a volume, −100…100 for the chat mix (Sonar's game and chat balance, 0 = even), clamped; `mode`: `set` (default) \| `up` \| `down` for a volume, where `value` is the step, `toggle` \| `mute` \| `unmute` for a mute, `toggle` \| `classic` \| `stream` for Sonar's mode; `mix`: `monitoring` \| `streaming`, only in stream mode (`monitoring` when left out). Windows only, Beta (Sonar's API is unofficial). Only while the user turned Sonar on in Settings and GG runs on this PC. See [Driving the SteelSeries Sonar mixer](#5h-driving-the-steelseries-sonar-mixer-sonar-v540-beta). Errors: `sonar_off`, `sonar_gg_missing`, `sonar_gg_not_running`, `sonar_not_running`, `sonar_bad_channel`, `sonar_bad_mix`, `sonar_bad_value`, `sonar_wrong_mode` (a mix named in classic mode), `sonar_not_applied` (Sonar answered but changed nothing, e.g. its audio devices are off), `sonar_chatmix_different_device` (Game and Chat use different output devices in Sonar, so it offers no chat mix), `sonar_chatmix_unavailable` (Sonar does not offer the chat mix right now, for any other reason), `sonar_unavailable`. |
| `timers` | `{ type: 'timerStart', label, minutes }`, `{ type: 'stopwatchStart', label }`, `{ type: 'timerToggle', label }`, `{ type: 'timerCancel', label }` — timers and stopwatches on the user's Timers tile, shown as `<your package id>: <label>`. A widget reaches only its own: the host adds the prefix, so asking for the name of a timer the user made answers `not_found` and never touches it. Up to 5 per widget (`max_timers`), 24 characters per label (the rest is cut), no `everyMinutes`. There is no stream of the Timers tile. Not available in manifest Deck macros. |
| `steam` | `{ type: 'launchSteamGame', gameId }` — start a game the user owns, by Steam AppID. `gameId` is digits only (it becomes `steam://rungameid/<id>`), so a widget names a number, never a command. Steam has to be installed for the protocol handler to exist; nothing happens otherwise. Not part of `url`: that category is http(s) links, and it stays that way. |
| `voicemeeter` | `{ type: 'vmStripMute', strip, mode }`, `{ type: 'vmStripGain', strip, mode, value }`, `{ type: 'vmStripBus', strip, bus, mode }`, `{ type: 'vmBusMute', bus, mode }`, `{ type: 'vmBusGain', bus, mode, value }`, `{ type: 'vmMacro', index, mode }` — Voicemeeter strips, buses and routing (`strip`: index; `bus`: a LABEL, `A1`…`B3`; `mode`: `toggle` \| `on` \| `off` for the flags, `set` \| `up` \| `down` for gain; gain in dB, clamped to −60…+12). Windows only, and only while Voicemeeter is running. `vmParam` is a Deck-key privilege and is **not** in this category: it names any parameter the mixer has, `Command.Shutdown` included. |
| `spotify` | `spotifyPlay`, `spotifyNext`, `spotifyPrev`, `spotifySave`, `spotifyLike`, `spotifyShuffle`, `spotifyRepeat`, `spotifyVolume`, `spotifySeek`, `spotifyPlaylist`, `spotifyPlayUri`, `spotifyDevice`, `spotifyLaunch` — control Spotify playback (params match the Deck Spotify actions; playback control needs Spotify Premium). `spotifyLaunch` (v5.5.1) opens the app when it is closed: see *Opening Spotify when it is closed* above. Requires the user to connect Spotify in Settings. |
| `obs` | `obsScene`, `obsSceneNext`, `obsRecord`, `obsStream`, `obsMute`, `obsInputVolume` — OBS scenes, recording/streaming and audio. Requires OBS connected (WebSocket) in Settings. |
| `discord` | `discordMute`, `discordDeafen`, `discordPtt`, `discordJoin`, `discordLeave`, `discordInputVol`, `discordOutputVol`, `discordUserVol`, `discordUserMute`, `discordOpenChat`, `discordAudioToggle`, `discordSoundboard` — Discord voice via the local RPC. Requires Discord running and connected. A sound Discord will not play (another server's sound without Nitro) answers `{ ok: false, error: 'sound_refused' }`. See [Turning one person up or down](#5d-turning-one-person-up-or-down-discorduservol-v411) for the per-user pair and [Replying to a message](#5d-bis-replying-to-a-message-discordopenchat-v500) for the chat one. |
| `homeassistant` | `haToggle`, `haLight`, `haMedia`, `haCover`, `haClimate`, `haFan`, `haVacuum`, `haLock`, `haAlarm`, `haScene`, `haScript`, `haButton` — control your Home Assistant devices (params/entity ids match the Deck HA actions). `haCallService` (arbitrary service calls) is deliberately **not** exposed to widgets. Requires HA configured. Exact values (v4.11.13), each with a `value` number: `haClimate` mode `temperature` (setpoint), `haLight` mode `kelvin`, `haMedia` cmd `volume_set` (0-100), `haCover` cmd `position` (0-100); an empty or non-numeric `value` refuses. Added in v5.0.0: `haClimate` mode `heat_cool`, `range` (`value` "20-24", sets both setpoints), `humidity` (0-100), `fan_mode` / `swing_mode` / `preset` (`value` must be one the entity lists in `fanModes` / `swingModes` / `presetModes`); `haMedia` cmd `on`, `off`, `source` / `sound_mode` (`value` from the entity's `sources` / `soundModes`), `seek` (seconds), `shuffle` (`on`/`off`, empty flips), `repeat` (`off`/`all`/`one`, empty steps). An unknown `mode` or `cmd`, or a mode the device does not offer, is refused (`bad_ha_action`) instead of falling back to another command. |
| `twitch` | `twitchClip`, `twitchMarker`, `twitchAd`, `twitchTitle`, `twitchGame`, `twitchChat`, `twitchShoutout`, `twitchChatMode` — control your Twitch channel. Requires Twitch connected. |
| `youtube` | `ytBroadcast` — start/stop your YouTube broadcast. Requires YouTube connected. |
| `youtubePlayer` | `ytPlayer` — a YouTube player **inside your own widget**, owned by Xenon and driven through validated messages. Not a `/actions/run` action: see [A YouTube player inside your widget](#3g-a-youtube-player-inside-your-widget--youtubeplayer-v4118). Separate from `youtube`, which is about the user's broadcast, and from `watch`, which plays in Xenon's own tile. |
| `streamerbot` | `sbDoAction`, `sbSendMessage`, `sbCodeTrigger` — trigger Streamer.bot actions, send chat, fire code triggers. Requires Streamer.bot connected. |
| `url` | `{ type: 'openUrl', url: 'https://…' }` (http/https only). Opens in the user's **default browser**, on whichever monitor Windows puts it. Use `browser` below when the page should stay on the dashboard screen. |
| `browser` | `{ type: 'browserOpen', url: 'https://…', expand?: true }` (http/https only). Shows the page in the **Browser tile** already on the dashboard. See [Opening a page on the dashboard](#opening-a-page-on-the-dashboard-browser) below. |
| `watch` | `{ type: 'twitchWatchPlay', channel }` and `{ type: 'ytWatchPlay', video }` — play a channel or a video in the **Twitch** and **YouTube** tiles already on the dashboard. Pair with the `twitchWatch` stream to know what is live. See [Playing in the Twitch and YouTube tiles](#playing-in-the-twitch-and-youtube-tiles-watch) below. |
| `tasks` | `{ type: 'taskAdd', text }`, `{ type: 'taskToggle', id }`, `{ type: 'taskDelete', id }` — add / complete-toggle / delete a to-do in the same list the Tasks tile shows (pair with the `tasks` **stream** to read the list and each task's `id`). `text` is capped at 200 chars server-side; a new task is created with default (medium) priority. No external service required. |
| `vitals` | `{ type: 'vitalsRefill', vital }` — mark a Vitals meter done, `vital` one of `hydration`, `energy`, `stamina`, `focus`, `posture` or `all` (every meter that is on). The same write as a tap on the bar. Errors: `vitals_off` (Vitals is off), `vital_off` (that meter is off). Pair with the `vitals` **stream** to read the meters. |
| `soundboard` | `{ type: 'playSound', file, mode?: 'play' \| 'toggle' \| 'stop', volume? }`, `{ type: 'soundStopAll' }` — play clips from an **installed sound pack** (the `sounds` preset kind). `file` MUST be a pack-relative reference of the exact shape `packs/<packId>/<clipId>.<mp3\|ogg\|wav>` — arbitrary local paths are rejected for widgets (that stays a Deck-key-only, user-configured privilege). Same rule applies to `playSound` steps inside manifest `deck.actions` macros (validated at install). Playback happens on the surface where your widget runs. Ship your clips as a companion sound pack, or document which pack the widget expects. |

The `wavelink` **stream** pushes the live mixer state — `{ enabled, connected, dialect, version, channels: [{ id, name, level, muted, effects: [{ id, name, enabled }], … }], mixes: [{ id, name, level, muted, icon, meter }], outputs: { devices: [{ id, name, kind, outputs }], … }, monitor, capabilities: { meters, effects, outputDevices, monitorSwitch, namedMixes } }` — so a widget can render real faders and read the ids to target. Check `capabilities` before offering effects or output devices. Razer Chroma is write-only (no stream): fire the actions or show a static control. The whole-rig `lighting` actions (`lightPower`/`lightColor`/`lightAuto`/`lightEffect`) need no ids; `lightDevice` and `lightPart` take device ids and part indexes from the `lighting` stream (a pull snapshot, requested like `network`).

The `voicemeeter` **stream** does the same for Voicemeeter: `{ type, edition, strips: [{ index, mute, gain, routes: { A1: true, B1: false, … } }], buses: [{ index, label, mute, gain }] }`, sized to the edition that is running (Voicemeeter 3 strips / 2 buses, Banana 5 / 5, Potato 8 / 8). Target a bus by its **label**, never by its index: `B1` is bus 1 on Voicemeeter, bus 3 on Banana and bus 5 on Potato, so an index stored in a widget would point at a different output on someone else's machine. The stream is polled from the mixer's own change flag and only while a dashboard is connected, so it costs nothing on a PC that has no Voicemeeter.

The `sonar` **stream** does the same for SteelSeries GG Sonar: `{ enabled, connected, mode, channels: [{ id, volume, muted }], mixes?: { monitoring: [...], streaming: [...] }, chatMix: { available, balance, state }, error? }`. `mode` is `classic` or `stream`; `volume` is a whole 0…100 and, in classic mode, a channel's volume **already includes the master** (Sonar reports what you hear: lowering the master from 100 to 50 makes a channel that read 80 read 40, and setting a channel sets that reported value). `mixes` exists only in stream mode, where `channels` is the monitoring mix. `chatMix.balance` is −100…100 and `available` is true only while Sonar's own state is `enabled`. `error` names why the mixer is out of reach (`sonar_gg_missing`, `sonar_gg_not_running`, `sonar_not_running`, `sonar_unavailable`, `sonar_wrong_mode`) or that the last change was not applied (`sonar_not_applied`). It is read about once a second, and only while Sonar is on in Settings, a dashboard is open and a widget was granted the stream; with Sonar off a widget gets `{ enabled: false, connected: false, mode: '', channels: [], chatMix: { available: false, balance: 0, state: '' } }`.

> Local-hardware note: apps like Razer Synapse, Wave Link and SteelSeries GG expose a **loopback** endpoint, which the sandbox and fetch proxy deliberately block. These `chroma`/`wavelink`/`sonar` categories are the supported path — Xenon's backend does the local talking, you request the category, the user grants it. Do **not** try to reach `127.0.0.1` from a widget; it won't work by design.

Actions are rate-limited to one per ~250 ms per widget instance.

An `action_result` error is always a short code (lower case, digits, underscores). When an action fails with anything else, such as the text of a system error, your widget gets `failed`: that text can name folders on the user's PC.

**Deck keys on the screen are not a widget's.** A person can put a Deck key on the screen as a small button (5.0.0). A widget cannot place one, press one or read one, and no permission changes that.

**Key sizes, live keys and conditions belong to the user's Deck.** A person can make any key larger, your widget's keys included, and give a step a condition ("only if the stream is off"). A manifest declares none of this: there is no field for a key's size, and a `when` on a macro step is dropped. For a key that acts differently by state, use a `deck.handlers` entry and decide in your widget.

#### `openUrl` and the destination prompt (v4.8)

`hosts` governs **fetch**, not links. A widget that opens articles, maps or
profiles sends the user to addresses it never declared and, for a feed-driven
widget, never chose: the destination comes from the data. So the **host** names
it: the first time your widget opens a given domain, Xenon shows the domain and
the user approves or cancels.

Consent is remembered per (widget, domain) for as long as Xenon is running, so a
reader is asked once per outlet, not once per headline. A domain listed in your
manifest `hosts` never prompts: the user already approved it at install.

A cancel comes back as a normal result, not an error to retry:

```js
{ xenonSdk: 1, type: 'action_result', id, ok: false, error: 'declined' }
```

Treat `declined` as "the user said no": return to the idle state, do not re-post
the action, and do not present it as a failure. Two things follow for your UI:

- **Show where a click leads**: the domain, next to the link. The prompt is a
  backstop, not a substitute for the user knowing before they tap.
- **Never fire `openUrl` without a user gesture.** An open the user did not ask
  for now produces a modal they did not ask for either.

### 5b. Opening a page on the dashboard: `browser` (v4.8)

Your widget cannot render a website itself. The sandbox serves `frame-src 'none'`
and `connect-src 'none'`, so there is no iframe, no embed and no fetch to a remote
origin; that is the core of the security model and it is not negotiable.

`openUrl` was the only way out, and it hands the address to Windows: the page opens
in the default browser, on the primary monitor. For a widget whose whole point is to
put something **on** the dashboard screen, that is the wrong screen.

The `browser` category fixes that without touching the sandbox. It has exactly the
shape of `openUrl` (you name an address, you never see the page) but the
destination is the **Browser tile** the user already has on their dashboard, which
renders the page for real and forwards touch, so pans, pinches and taps work.

```js
window.parent.postMessage({
  xenonSdk: 1, type: 'action', id: 7,
  action: { type: 'browserOpen', url: 'https://mapgenie.io/…', expand: true }
}, '*');
// { xenonSdk: 1, type: 'action_result', id: 7, ok: true }
// { xenonSdk: 1, type: 'action_result', id: 7, ok: false, error: 'no_browser_tile' }
```

| Field | |
|---|---|
| `url` | Required, `http:`/`https:` only. Anything else fails with `bad_url`. Public addresses only: loopback, LAN and intranet names fail with `blocked_host`. |
| `expand` | Optional. `true` paints the tile over the whole dashboard; in the kiosk app, the whole screen. The user leaves with Escape or the collapse button. |

Declare it in your manifest like any other category:

```json
{ "actions": ["browser"] }
```

Rules worth knowing before you build on it:

- **It navigates the tile the user is looking at, and brings one into view when
  there is none.** A Browser tile is never replaced out of sight. If none is on
  screen — it is the inactive tab of a tab group, or it lives on another dashboard
  page — Xenon activates that tab or scrolls to that page first, preferring a tile
  on the current page so a tab switch is chosen over a page change. This matters
  more than it sounds: a widget and the Browser it aims at are very often two tabs
  of one tile, which is the one arrangement in which they can never be visible
  together. `no_browser_tile` now means what it says, that the dashboard has no
  Browser tile at all; handle it by telling the user to add one. (Before v4.11 it
  also came back whenever the tile was merely hidden.)
- **Only a tap brings a hidden tile into view** (5.2+). Called while the user is
  not touching your widget, for example as it loads or from a timer, `browserOpen`
  uses a Browser tile that is already on screen and otherwise fails with
  `not_visible`, so it never changes the page the user is on. Open the page from a
  button instead.
- **It replaces the tile's active tab.** Treat it as "put this on screen", not as
  "open a window I own". The user can still use the tabs, the address bar and their
  own favourites afterwards.
- **You have no read access to that page.** No URL back, no content, no scroll
  position, no events. The Browser tile is a surface Xenon owns; your widget only
  ever names a destination.
- **Not available in manifest Deck macros.** `deck.actions` steps go through the
  Deck action validator, which does not know `browserOpen`; a macro declaring one
  fails at install rather than shipping a key that does nothing.
- **The user is told where you are sending them.** A host listed in your manifest
  `hosts` opens straight away, because they approved it at install. Any other
  address shows them the domain first and they can decline, which comes back as
  `error: 'declined'`, a normal answer rather than a failure to retry. Declare the hosts
  your widget really uses and the tile stays quiet.
- **Local addresses are refused.** `127.0.0.1`, `localhost`, `192.168.x`, `10.x`,
  `172.16-31.x`, `169.254.x`, `.local` names and bare intranet names all fail with
  `blocked_host`. The tile is a real browser with real cookies, so pointing it at
  the machine's own services would be a way around the sandbox, not a feature.

The user grants this at install time like every other category, listed as "Open web
pages in the Browser tile on your dashboard".

### 5c. Playing in the Twitch and YouTube tiles: `watch` (v4.11)

The same idea as `browser`, one step narrower. Your widget names a Twitch channel
or a YouTube video and the tile that already exists on the dashboard plays it.

```js
// Twitch
action: { type: 'twitchWatchPlay', channel: 'somechannel' }
// YouTube
action: { type: 'ytWatchPlay', video: 'dQw4w9WgXcQ' }
// { ok: true } — or { ok: false, error: 'unavailable' | 'bad_channel' | 'bad_video' }
```

```json
{ "actions": ["watch"] }
```

- `channel` is a Twitch login: lowercase letters, digits and underscore, up to 25.
  It does not have to be in the user's Followed list.
- `video` is a YouTube video id. It plays as a queue of one; you cannot load a
  playlist into someone's tile.
- `unavailable` means there is no such tile on any dashboard page. Say so rather
  than failing quietly.
- There is **no confirm dialog**, unlike `browserOpen`, and the reason is the
  shape of what travels: a channel login or a video id, re-validated by the tile
  against the same pattern its own rows use, landing in a player Xenon owns. No
  address, no cookies, no arbitrary destination.
- **It can start playing on a dashboard page the user is not looking at**, if that
  is where their Twitch tile lives. That is the point (a launcher widget on page 1,
  the player on page 2), but it does mean sound can start from a tap on a different
  page. Do not fire it on a timer.
- **You have no read access to the player.** What is playing comes back through the
  `twitchWatch` stream, if the user granted it, and never as an answer to this.
- **Not available in manifest Deck macros**, for the same reason as `browserOpen`:
  the Deck action validator does not know these types, so a macro declaring one
  fails at install instead of shipping a dead key.

Listed to the user as "Play a channel or a video in the Twitch and YouTube tiles".

### 5c-bis. Turning the dashboard's page: `pages` (v4.11.10)

The same move the global page shortcuts make (Settings → General → Page
shortcuts), reachable from a widget: a control-room tile with a button per page,
or one that brings the media page up when something starts playing.

```js
action: { type: 'dashboardPage', page: 'work' }   // one of THIS dashboard's page ids
action: { type: 'dashboardPage', page: 'next' }   // 'next' | 'prev' | 'back'
// { ok: true } — or { ok: false, error: 'not_found' | 'unavailable' | 'bad_page' }
```

```json
{ "actions": ["pages"] }
```

- `page` is a **page id from the layout this widget is running on**, or one of the
  three relative moves. `back` returns to the page the user was on before this
  one — which is what "flip between my two pages" means, and it keeps meaning it
  once there are three.
- **Only the screen your widget is on turns.** Pages belong to a device's own
  layout, so a phone and a desk PC do not have the same ones and neither should
  follow the other's widget. If your widget is open on two screens, each copy
  turns its own.
- `not_found` means this screen has no such page, or it is hidden. **A page id is
  not portable** — the same profile on another device may not have it — so treat
  that answer as normal and not as a failure to report loudly.
- Asking for the page you are already on is `ok: true`. `back` with nowhere to go
  back to is `ok: false`: the action did nothing and says so.
- There is **no confirm dialog**, for the same reason `watch` has none: what
  travels is one of the user's own page ids, it reaches nothing outside the
  dashboard, and the result is visible the instant it happens. The grant is what
  the user agreed to and the turning page is its own receipt.
- It is its **own grant**, not part of any other. A widget that can turn the page
  can take the screen away from what its owner was reading, which is a different
  kind of act from drawing inside your own tile.
- **Do not fire it on a timer.** A page that turns by itself while someone is
  reading is the one thing this capability can do that nobody wants. Tie it to a
  tap, or to something the user would expect to change the view.
- **You cannot read the page list**, and there is no event when the page turns.
  Use `visibility` (§4c) to know whether your own tile is the one being looked at.
- **Also a Deck action, and allowed in manifest Deck macros** (declare `pages` in
  the top-level `actions`, like any category a macro step uses). One difference
  from the bridge action: a macro runs on the server, which has no single "this
  screen", so it relays the page to **every dashboard watching**, exactly like a
  global page shortcut. Each dashboard still resolves the id against its own
  pages and ignores one it does not have. Pressed on a dashboard, a Deck key
  turns only that screen.

Listed to the user as "Turn the dashboard to another page".

### 5c-ter. Screenshots, recordings and the replay: `capture` (v5.0.0)

The capture keys of the Deck, reachable from a widget: a "clip that" button on a
game overlay, a timer that saves the replay when a round ends.

```js
action: { type: 'screenshot' }                          // the whole screen
action: { type: 'screenshot', target: 'window' }        // the window in front
action: { type: 'screenshot', target: 'region' }        // the user drags an area
action: { type: 'record', mode: 'toggle' }              // 'toggle' | 'start' | 'stop'
action: { type: 'record', target: 'window', audio: 'silent' }  // audio: 'sound' | 'silent'
action: { type: 'replay' }                              // save what the replay kept
action: { type: 'replay', seconds: '30' }               // only the last 30 s of it
action: { type: 'screenText' }                          // the user drags an area, its text goes to the clipboard
action: { type: 'screenPin' }                           // the user drags an area, it stays pinned over the windows
action: { type: 'screenColor', format: 'hex' }          // the user clicks a pixel, its colour goes to the clipboard
action: { type: 'screenMeasure' }                       // the user drags an area, its size goes to the clipboard
action: { type: 'captureMarker' }                       // a bookmark on the recording or replay that runs
// { ok: true }, or { ok: false, error: 'unavailable' | 'running' | 'not_recording' | 'off' | 'saving' | … }
```

A screenshot taken from a Deck key, a shortcut or Bit is also copied, ready to
paste. One taken by a widget is saved but not copied, because a widget can fire
without the user asking and must not rewrite the clipboard: only an area the user
drags (`target: 'region'`) reaches it.

```json
{ "actions": ["capture"] }
```

- **It starts a capture, it never sees one.** The answer is `ok` and an error
  code. The picture, the video, its name and its folder never reach the widget,
  and there is no stream that carries them.
- **Only the start.** `mode: 'reveal'` (open the file manager on the PC),
  turning the replay on or off, `audio: 'sound_mic'` (the microphone) and a
  `webcam` corner (the camera bubble; only `'off'` passes) are
  refused with `not_allowed`: those stay on the user's own keys and in Settings.
  Leave a field out and the Deck key's default applies.
- **Nothing is silent.** The user sees the same "Screenshot saved", "Recording"
  and "Replay saved" notices a Deck key shows, and the recording badge on the
  screen being recorded.
- **Text from the screen** puts the words of an area the user drags on the
  clipboard. The widget gets `{ ok: true, lines, chars, copied }` (or `empty`,
  or `cancelled` when the user pressed Esc), never the text. Only the dragged
  area: `target: 'window'` and `target: 'screen'` are refused with
  `not_allowed`, because they would rewrite the clipboard with no gesture of
  the user's. `no_ocr_language` means Windows has no text recognition for the
  user's language; the notice tells them where to add it.
- **Pin on screen** (`screenPin`) takes an area the user drags (saved and copied
  like a screenshot) and keeps it on the screen above the windows, or on the
  desktop with `surface: 'desktop'`. The user moves it, resizes it and unpins it
  themselves. The widget gets `{ ok: true, pinned, surface }` (or `cancelled`),
  never the picture. Only the dragged area: `source: 'last'` and an `id` are
  refused with `not_allowed`, because they would put a saved picture on the
  screen with no gesture of the user's. `too_many` means 24 widgets are on the
  screen already; `unavailable` also means the Xenon app is not running.
- **Colour picker and ruler** (`screenColor`, `screenMeasure`) freeze the
  screens; the user clicks a pixel (a magnifier shows it) or drags an area, and
  the colour (`format`: `hex`, `rgb` or `hsl`) or the size (`333 × 177`) goes on
  the clipboard, with a notice that shows it. The widget gets `ok` or an error
  code, never the colour or the size; `cancelled` means Esc or a right click.
- **Mark this moment** (`captureMarker`) drops a bookmark on the recording or
  Instant Replay that is running, the same as the user's Deck key: the saved
  video carries it and the gallery jumps to it. The widget gets `ok`, or
  `not_recording` when nothing records; it never learns the time or the video.
  Two presses within a second are one bookmark.
- **Not in this category:** the copies the gallery makes (vertical 9:16,
  smaller for a chat, GIF). Making one re-encodes a video of the user's for a
  minute or more, so it stays on the user's own Deck key, the gallery and Bit.
  The bug report package is not here either: it bundles the user's screen, the
  last seconds of video and system details, so only the user's Deck key and Bit
  make one. Sending a capture to the paired phone is not here either: it moves
  a file of the user's off the PC, so only the gallery, the Deck key and Bit do it.
  "Clips from marks" is not here either: it writes copies of the user's videos,
  so only the gallery, the Deck key and Bit make them.
- `unavailable` means this PC has no capture engine, or not that feature, so
  hide the button rather than report a failure. `off` means the Instant Replay
  is switched off in Settings; say so, the user turns it on.
- Allowed in manifest Deck macros, with the same limits.
- **Do not fire it on a timer.** A screenshot or a recording nobody asked for
  fills the user's disk; tie it to a tap or to an event the user set up.

Listed to the user as "Take screenshots, start and stop recordings, save the
replay, copy the text of an area you pick or pin it on the screen (it never
sees any of it)".

### 5c-quater. Benchmark, gallery and the widgets on the screen (v5.0.0)

Three small categories for the controls a game overlay or a control-room tile
wants next to the capture buttons. Each is its own line in the permission
dialog.

```js
// `benchmark`: every frame time of the running game, saved as a CSV on this PC
action: { type: 'benchmark', mode: 'toggle' }          // 'toggle' | 'start' | 'stop'
// { ok: true }, or { ok: false, error: 'no_game' | 'running' | 'not_running' | 'too_short' | 'unavailable' }

// `gallery`: open the screenshots and clips Xenon saved
action: { type: 'gallery' }                            // everything
action: { type: 'gallery', filter: 'video' }           // 'all' | 'video' | 'screenshot'

// `layers`: the widgets on the desktop and in the overlay
action: { type: 'layersToggle', surface: 'overlay' }   // mode: 'toggle' | 'on' | 'off'; surface: 'all' | 'overlay' | 'desktop'
action: { type: 'layerPage', page: 'next' }            // a page name or number; empty or 'next' = the next one
// { ok: false, error: 'no_pages' | 'unknown_page' | 'unavailable' }
action: { type: 'screenDraw', mode: 'toggle' }         // drawing on the screen; mode: 'toggle' | 'start' | 'stop'
// { ok: true, drawing: true } = open now; { ok: false, error: 'unsupported' | 'unavailable' }
action: { type: 'xenonMenu', mode: 'open', section: 'keys' } // mode: 'toggle' | 'open' | 'close'
// section: 'screens' | 'now' | 'airflow' | 'capture' | 'keys' ('airflow', the fans, only on a PC whose fans Xenon can reach; the old 'widgets', 'look', 'mode' and 'overlay' open 'screens')
// { ok: true, where: 'screen' | 'dashboard' | 'closed', section } ; { ok: false, error: 'unavailable' }
action: { type: 'gameCompanion' }                     // Bit's card for the game being played
// { ok: true } ; { ok: false, error: 'companion_off' | 'screen_alerts_off' | 'unavailable' }
```

```json
{ "actions": ["benchmark", "gallery", "layers"] }
```

- **Benchmark: the file stays on the PC.** The answer is `ok` and an error code;
  the CSV, its name and its numbers never reach the widget. `mode: 'reveal'`
  (open the folder) is refused with `not_allowed`. To show that a run is going,
  read `bench` in the `perf` stream (§3c-ter): `{ elapsedS }` while it records,
  `null` otherwise. A run also ends by itself when the game closes or after 30
  minutes. `unavailable` means this PC cannot read single frame times (macOS
  and Linux today): hide the button.
- **Gallery: it opens, the widget sees nothing.** On a dashboard it opens on
  that screen, like a Deck key pressed there; from the desktop, the overlay or
  the background it opens on the PC. Only `filter`: an `id` is refused with
  `not_allowed`, and there is no stream that lists the captures.
- **Layers: show, hide and switch pages, nothing else.** Placing, moving,
  attaching to an app and removing widgets stays with the user (the edit mode and
  the voice), so a widget can never rearrange another or learn which apps are open. Hiding the overlay hides your widget too if it
  sits there: give the user a way back that is not on the overlay (a Deck key,
  the shortcut). Switching page takes your widget off the screen as well when it
  is not on the new page. `no_pages` means the user made no pages yet; `unavailable`
  means this PC has no widgets on the screen (no Xenon app).
- **Drawing on the screen** (`screenDraw`, v5.0.0) lays a see-through sheet
  over the monitor under the pointer, with a small bar for colour, tool, undo and
  close: for a "Draw" button in a presenting or teaching widget. The strokes show
  in screenshots and recordings; on Windows the bar never does. Your widget gets
  back only whether it is open; nothing is read from the screen and nothing is
  saved. Esc or the bar's x closes it at any time. On macOS and Linux (Beta) it
  opens on the main screen where the app can put windows on the screen; elsewhere
  the answer is `unsupported`.
- **Xenon menu** (`xenonMenu`, v5.0.0) opens, closes or toggles the menu, like
  its Deck key: over the main screen when the Xenon app draws it there, otherwise
  as a panel on the open dashboards (`where` says which). `section` picks the page
  it opens on. `toggle` on a menu window that is minimized or behind another app
  brings it forward instead of closing it. Nothing is read: your widget gets back
  only where it opened. Every
  row inside the menu is the user's to press.
- **Game Companion** (`gameCompanion`, v5.0.0) opens Bit's card for the game
  being played, like its Deck key: on the dashboard, or on the main screen with
  Widgets only. Opening it sends nothing to the AI; the screen goes to Bit only
  when the user taps Analyze screen on the card. Your widget gets back `ok` and
  nothing else, not even the game (that is in the `perf` stream, behind its own
  permission). `companion_off` means Game Companion is turned off (Settings,
  Advanced AI features); `screen_alerts_off` means Widgets only with the on-screen alerts off.
- All of these are allowed in manifest Deck macros, with the same limits.

Listed to the user as "Start and stop a benchmark of your game (the file stays
on this PC)", "Open the gallery of your screenshots and clips (it never sees
them)" and "Show or hide your widgets on the screen, switch their pages, open drawing on the screen, the Xenon menu and Game Companion".

### 5c-quinquies. Game mode, Performance Mode and the sensor history: `performance` (v5.0.0)

The switches a game overlay or a system tile wants on a button. One line in
the permission dialog.

```js
// Game mode: Xenon pauses its animated effects while a game runs
action: { type: 'gameMode', mode: 'toggle' }            // 'toggle' | 'on' | 'off'
// { ok: true, gameMode: true }

// Performance Mode: busy apps moved aside for the game, like the Deck key
action: { type: 'perfMode', mode: 'toggle' }            // 'toggle' | 'on' | 'off'
// { ok: true } ; { ok: false, error: 'no_dashboard' | 'bad_mode' }

// "Not a game": the app in front is never treated as a game again
action: { type: 'gameIgnore', mode: 'current' }
// { ok: true, added: true } ; { ok: false, error: 'no_game' | 'list_full' }

// Sensor history: on, off, or how often it samples (minutes)
action: { type: 'sensorHistory', mode: 'on', every: '1' }  // mode: 'toggle' | 'on' | 'off' | 'interval'; every: '1' | '2' | '5' | '10' | '15'
// { ok: true, enabled: true, everyMin: 1 } ; { ok: false, error: 'bad_every' }
```

```json
{ "actions": ["performance"] }
```

- **Not a game: only the app in front.** A widget may add the app the user is
  looking at, never name one: `mode: 'add'`, `'remove'`, `'list'` and any `name`
  are refused with `not_allowed`. Your widget gets back `added` and nothing
  else, not the app's name and not the list. The user edits the list in
  Settings, Performance.
- **Performance Mode runs on a dashboard.** `no_dashboard` means no dashboard
  is open to run it: say so on your button.
- **Sensor history stays on the PC.** Turning it on starts the local record
  behind the System tile's History tab; the readings themselves reach a widget
  only through the `system` and `sensors` streams, behind their own permission.
- All four are allowed in manifest Deck macros, with the same limits.

Listed to the user as "Switch game mode, Performance Mode and the sensor
history, and tell Xenon the app in front is not a game".

### 5c-sexies. The fans' mode: `fans` (v5.3)

How Xenon drives the fans while Airflow is on, as a Deck key sets it. One line
in the permission dialog. A mode only: a widget never sets a speed and never
starts the fan check, and every speed still goes through Airflow's safety
layer (too hot always means full speed).

```js
action: { type: 'airflowMode', mode: 'quiet' }   // 'auto' | 'quiet' | 'balanced' | 'cool' | 'pc'
// { ok: true, mode: 'quiet' } ; { ok: false, error: 'airflow_off' }
```

```json
{ "actions": ["fans"], "streams": ["airflow"] }
```

- **`airflow_off`**: Airflow is switched off; the person turns it on in the
  Xenon menu, Fans. Say so on your button rather than retrying.
- **`pc`** hands every fan back to the PC's own settings with Airflow still on.
- Pair it with the `airflow` **stream** to show the mode in use.
- Allowed in manifest Deck macros, with the same limit.

Listed to the user as "Change how Xenon drives your fans: quieter, cooler or
back to the PC".

### 5c-octies. Out of the way: `desktop` (v5.5.1)

Puts the Xenon app away and shows the desktop, as the handle at the bottom of
the app and the Deck's "Show the desktop" key do. The round Xenon button brings
the dashboard back; a widget cannot.

```js
action: { type: 'showDesktop' }
// { ok: true } ; { ok: false, error: 'xenon_closed' } when the Xenon app is not open on the PC
```

Listed to the user as "Put the Xenon app away and show the desktop".

### 5c-septies. Your own Bit's moves: `bit` (v5.3)

Makes the person's own Bit do a move, as a Deck key does: every Bit on the
dashboard plays it, and so does a widget reading the `bit` stream. A move only:
never its clothes or its name, which are the person's own choices in Bit's room.

```js
action: { type: 'bitReact', move: 'wave' }
// 'surprise' (one at random) | 'wave' | 'dance' | 'hop' | 'spin' | 'moonwalk'
// | 'juggle' | 'bow' | 'wink' | 'airGuitar' | 'cheer'
// { ok: true, clip: 'wave' } ; { ok: false, error: 'egg' }
```

```json
{ "actions": ["bit"], "streams": ["bit"] }
```

- **`egg`**: Bit has not hatched yet; the person taps the egg on the dashboard.
- **`clip`** is the move it played (the one picked, for `surprise`).
- Bit keeps its own pace: a move asked for is played, but a widget that asks
  every second is noise nobody wants. Ask on a tap or a real moment.
- Allowed in manifest Deck macros.

Listed to the user as "Make your own Bit do a move".

### 5d. Turning one person up or down: `discordUserVol` (v4.11)

Two actions in the `discord` category act on ONE member of the voice channel the
user is in, exactly like dragging that person's slider in Discord's own
right-click menu. Both are **local playback**: they change what this machine
hears, they are invisible to everyone else in the channel, and they are not
moderation — no server permissions are involved.

```js
// Absolute volume, 0-200 (Discord's own per-user range; 100 is normal)
action: { type: 'discordUserVol', user: '123456789012345678', mode: 'set', value: '60' }
// Or nudge by 10
action: { type: 'discordUserVol', user: '123456789012345678', mode: 'up' }
// Local mute — you stop hearing them, their mic keeps working for everyone else
action: { type: 'discordUserMute', user: '123456789012345678', mode: 'toggle' }
```

```json
{ "streams": ["discord"], "actions": ["discord"] }
```

- `user` is the `id` of an entry in the `discord` stream's `members[]`. There is
  no name lookup: ask for the `discord` stream, draw the roster it gives you, and
  send back the id of the row the user touched.
- The same `members[]` entries carry **`volume`** (0-200, or `null` when Discord
  did not report it) and **`localMute`**, so a slider can open where the machine
  actually is instead of at a guessed 100. Do not confuse `localMute` with
  `mute`: `mute`/`deaf` are that person's OWN microphone state, which everyone in
  the channel sees, while `volume`/`localMute` are what YOU hear.
- Errors are named, and each one means something different to your UI:
  `not_in_channel` (the user is not in a voice call), `user_not_here` (that id is
  not in the current channel), `self_not_supported` (the user's own row, whose
  levels are `discordInputVol` / `discordOutputVol` instead), `bad_user`,
  `bad_value`. Hide the control on the user's own row rather than letting them
  discover it.
- Every call reads the channel before it writes, including an absolute `set`.
  Discord accepts settings for somebody who is not there and answers OK, so
  without that read a control on a stale row would report success and change
  nothing. It is one local round trip, and host-side rate limiting already caps
  a widget at four actions a second.
- **Discord restores per-user settings when the app that changed them
  disconnects.** Xenon holds its RPC connection open while any override is
  active, so a value the user set stays set — but it also means the whole thing
  resets if Discord is closed or the account is unlinked. Treat the stream as
  the truth and re-read it rather than caching what you last sent.

Requires Discord running and connected in Settings, like every other action in
the category.

### 5d-bis. Replying to a message: `discordOpenChat` (v5.0.0)

Discord gives apps no way to send a message, so the closest honest "Reply" is
taking the user to the conversation. This action brings Discord forward on the
PC with that chat open, and starts Discord first when it is closed.

```js
// channelId comes from an item of the discordNotifications stream
action: { type: 'discordOpenChat', channel: item.channelId }
```

Since v5.4.0 `channel` can also be the `id` of a server's text channel from
`guilds[].text` of the `discordChannels` stream: Discord opens that channel.

- `ok: true` means the chat is on screen. `ok: false` covers everything else,
  including Discord opening without the chat, so say the user has to find it
  there. Starting Discord can take up to ten seconds: wait that long for the result.
- It runs on the PC only and a paired phone is refused. Hide the button when the
  `init` message says `remote: true`, and also when `remote` is missing: that is
  a Xenon older than 5.0.0, which does not have this action.

### 5e. Driving the Voicemeeter mixer: `voicemeeter` (v4.11.7)

Windows shows Voicemeeter's virtual cards like any other sound device, so the
`volume` and `audioDevice` categories could always set "Voicemeeter Output"
loudness. Everything *inside* the mixer — per-strip gain, mute, and the
A1/A2/B1/B2 routing buttons — lives behind Voicemeeter's Remote API, which is
what this category reaches.

```js
// Mute the microphone strip
action: { type: 'vmStripMute', strip: '0', mode: 'toggle' }
// Set a strip's gain, in dB (-60…+12), or nudge it by 3
action: { type: 'vmStripGain', strip: '3', mode: 'set', value: '-6' }
action: { type: 'vmStripGain', strip: '3', mode: 'down', value: '3' }
// Routing: send strip 3 to bus B1 (the buttons on the mixer)
action: { type: 'vmStripBus', strip: '3', bus: 'B1', mode: 'toggle' }
// A whole bus
action: { type: 'vmBusMute', bus: 'A1', mode: 'on' }
action: { type: 'vmBusGain', bus: 'A1', mode: 'set', value: '0' }
// One of the user's own macro buttons
action: { type: 'vmMacro', index: '3', mode: 'toggle' }
```

```json
{ "streams": ["voicemeeter"], "actions": ["voicemeeter"] }
```

- **Read the stream before you draw anything.** It reports the edition and is
  sized to it: `{ type, edition, strips: [{ index, mute, gain, routes }],
  buses: [{ index, label, mute, gain }] }`. Voicemeeter has 3 strips and 2
  buses, Banana 5 and 5, Potato 8 and 8, so a widget that hardcodes eight faders
  draws five dead ones on most machines.
- **Target a bus by `label`, never by index.** `B1` is bus 1 on Voicemeeter,
  bus 3 on Banana and bus 5 on Potato. A widget that stored the index would
  mute a different output on somebody else's edition, silently. `routes` is
  keyed by the same labels, so `strips[3].routes.B1` and
  `{ type: 'vmStripBus', strip: 3, bus: 'B1' }` are the same button.
- `mode` is `toggle` / `on` / `off` for anything that is a flag, and
  `set` / `up` / `down` for gain, where `value` is dB for `set` and the step
  size for a nudge (default 3). Gain is clamped to the fader Voicemeeter really
  has, so sending 40 stores +12 rather than being clamped invisibly later.
- Errors say which part was wrong: `voicemeeter_not_installed`,
  `voicemeeter_not_running`, `voicemeeter_windows_only`, `voicemeeter_bad_strip`,
  `voicemeeter_bad_bus`, `voicemeeter_bad_macro`, `voicemeeter_bad_value`. An
  index the running edition does not have is refused rather than written: the
  DLL does not report a write to `Strip[7]` on a 3-strip mixer as an error, it
  just goes nowhere.
- **`vmParam` is not in this category.** A Deck key can set any named parameter
  the mixer has — the EQ, the compressor, the patch, the recorder — but so can
  `Command.Shutdown`, and closing the user's audio mixer is not something the
  typed actions above imply. If your widget needs a control that is not here,
  say which parameter and it can be added as a typed action rather than as a
  blanket grant.
- The stream is polled from Voicemeeter's own change flag, only while a
  dashboard is connected, and the payload is compared before it is sent — so a
  level meter moving does not re-render your widget. On a PC without
  Voicemeeter nothing runs and the category is never offered.

Windows only, and only while Voicemeeter is running. There is no setting to
switch on: having it installed is the whole opt-in.

### 5f. Moving the sound between two outputs: `audioDeviceToggle` (v4.11.10)

The Deck's *Switch between two outputs* key, reachable from a widget:
speakers and headphones, a monitor's speakers and a DAC, one button.

```js
action: { type: 'audioDeviceToggle', deviceA: speakersId, deviceB: headsetId }
// { ok: true } — or { ok: false, error: 'unknown_device' | 'no_device' | 'audio_unavailable' | … }
```

```json
{ "actions": ["audioDevice"], "streams": ["audio"] }
```

- **Which way it goes is decided by the host**, against the live list at the
  moment of the call: to `deviceB` when `deviceA` is the current default, to
  `deviceA` in every other case, including when the sound is on a third
  device. You do not need to know the current output to send it, which is the
  point: a widget that decides from its own last `audio` payload can be up to
  8 seconds out of date and go the wrong way.
- **Both ids are `speakers[].id` values** from the `audio` stream, exactly as
  for `audioDevice`, and both go through the same check against the live
  output list. If either one is not connected right now, nothing is switched
  and the answer is `unknown_device`: the toggle never quietly falls back to
  the one device that is left.
- **Same grant as `audioDevice`**, not a new one. It moves the sound to one of
  two devices your widget could already choose one at a time, so it does not
  ask the user for anything they have not already approved.
- To show which one is on, read `speaker.id` from the `audio` stream (or the
  entry in `speakers[]` with `isDefault: true`). The stream is polled about
  every 8 seconds, so a change made from the OS (the Windows sound settings,
  the Mac menu bar) shows within that. After your own action succeeds, expect
  the next `audio` push to carry the new device.
- On macOS, switching needs `SwitchAudioSource` (`brew install
  switchaudio-osx`), the same as the `audioDevice` action; without it the
  answer names what is missing.

### 5g. The first output that is connected: `audioDeviceFirst` (v4.11.12)

The Deck's *Switch to the first connected output* key, reachable from a widget:
an ordered list of outputs, and the sound goes to the first one that is
connected at the moment of the call. Headphones when they are on, the speakers
otherwise; a dock's DAC when the laptop is docked, its own speakers when it is
not.

```js
action: { type: 'audioDeviceFirst', device1: headsetId, device2: speakersId }
// { ok: true }, or { ok: false, error: 'none_connected' | 'no_device' | 'audio_unavailable' | … }
```

```json
{ "actions": ["audioDevice"], "streams": ["audio"] }
```

- **Two or three ids, in order of preference.** `device1` and `device2` are
  the usual pair, `device3` is optional. One id is accepted too, and then it
  behaves like `audioDevice`. Every id is a `speakers[].id` value from the
  `audio` stream and goes through the same check against the live output
  list, so nothing that is not an output can ever be chosen.
- **The host decides, at the moment of the call.** The first id that is
  connected wins. If it is already the default output, nothing is switched,
  so the sound does not drop out for a change that changes nothing, and the
  answer is still `{ ok: true }`.
- **None connected** is its own answer, `none_connected`, and nothing is
  switched. An empty or overlong id is `no_device`, as for `audioDevice`.
- **Same grant as `audioDevice`**: it moves the sound to devices your widget
  could already choose one at a time, so it asks the user for nothing new.
- The result does not say which device was chosen. Read `speaker.id` from the
  next `audio` push (or the entry in `speakers[]` with `isDefault: true`).
- On macOS, switching needs `SwitchAudioSource`, as for `audioDevice`.

### 5h. Driving the SteelSeries Sonar mixer: `sonar` (v5.4.0, Beta)

SteelSeries GG's Sonar mixer on Windows: each channel's volume and mute, the
master, ChatMix (the game and chat balance) and the mode, Classic or
Streamer. Xenon's backend talks to Sonar for you; a widget never reaches it
directly. **Beta**: Sonar's local API is not published by SteelSeries (their
documented API is GameSense, which has no mixer), so Xenon follows what GG
does today and a GG update may change it.

```js
// Set the game channel to 40%, or nudge the master down by 5 points
action: { type: 'sonarVolume', channel: 'game', value: '40' }
action: { type: 'sonarVolume', channel: 'master', mode: 'down', value: '5' }
// Mute or unmute the microphone
action: { type: 'sonarMute', channel: 'chatCapture', mode: 'toggle' }
// ChatMix: -100 all game, 0 even, 100 all chat
action: { type: 'sonarChatMix', value: '-30' }
// Classic or Streamer
action: { type: 'sonarMode', mode: 'stream' }
// Streamer mode: the stream mix instead of the personal one
action: { type: 'sonarVolume', channel: 'chatRender', value: '70', mix: 'streaming' }
```

```json
{ "streams": ["sonar"], "actions": ["sonar"] }
```

- **Where it works.** Windows, with SteelSeries GG installed and running and
  Sonar turned on inside GG, and only after the user turns on *SteelSeries
  Sonar* in Settings → Streaming (off by default). On macOS and Linux, and on
  a PC without GG, the Deck catalog (`GET /actions/catalog`) reports
  `capabilities.sonar: false`, the stream says `enabled: false` and the
  actions are refused. The permission dialog shows its own lines: *Read your
  SteelSeries Sonar mixer* for the stream, *Change your SteelSeries Sonar
  mixer* for the actions.
- **Channels.** `channel` is `game`, `chatRender` (Chat), `media`, `aux`,
  `chatCapture` (the microphone) or `master`. Anything else is refused.
  Media and Aux are optional in Sonar: until the user adds them in GG their
  Windows devices stay off, but Sonar still lists them and a write to them
  still answers, so draw what the stream reports.
- **`sonarVolume`.** `value` is 0…100 and is clamped (Sonar itself silently
  ignores a volume above 100%). `mode` is `set` (the default), `up` or `down`;
  for a step, `value` is the distance and its sign comes from `mode`. Values
  are plain decimals: `'0x10'` or `''` is `sonar_bad_value`.
- **`sonarMute`.** `mode` is `toggle`, `mute` or `unmute`, nothing else.
  Muting the `master` mutes every channel you hear (game, chat, media, aux)
  but **not the microphone**; unmuting one channel also unmutes the master.
  That is Sonar's own behaviour, so read the next push rather than assuming.
- **`sonarChatMix`.** `value` is −100…100, clamped. Sonar offers ChatMix only
  while `chatMix.available` is true (its own state is `enabled`). SteelSeries'
  help names the usual reason it is not: Game and Chat set to different
  playback devices in Sonar (`chatMix.state: 'differentDeviceSelected'`):
  then the action answers `sonar_chatmix_different_device`. In any other
  state (for example `noDeviceSelected`) it answers `sonar_chatmix_unavailable`,
  which names no cause.
- **`sonarMode`.** `mode` is `classic`, `stream` or `toggle`.
- **`mix` only in Streamer mode.** Streamer mode has two mixes, `monitoring`
  (what the user hears, the default) and `streaming` (what the audience
  hears). Naming a mix in Classic mode answers `sonar_wrong_mode`; a mix that
  is neither is `sonar_bad_mix`.
- **Volumes include the master.** In Classic mode a channel's `volume` is
  what Sonar reports, and that already includes the master: lowering the
  master from 100 to 50 makes a channel that read 80 read 40, and setting a
  channel sets that reported value. Do not multiply by the master again.
- **The stream.** `{ enabled, connected, mode, channels: [{ id, volume,
  muted }], mixes?: { monitoring: [...], streaming: [...] }, chatMix: {
  available, balance, state }, error? }`. `mixes` exists only in Streamer
  mode, where `channels` is the `monitoring` mix. It is read about once a
  second, and only while Sonar is on in Settings, a dashboard is open and
  either a widget was granted the stream or the Sonar tile is placed; a push
  comes only when something changed.
- **Errors**, in `action_result.error` and in the stream's `error`:
  `sonar_off` (the switch in Settings is off), `sonar_gg_missing` (SteelSeries
  GG is not installed on this computer), `sonar_gg_not_running` (GG is
  not running), `sonar_not_running` (Sonar is off in GG), `sonar_unavailable`
  (Sonar did not answer; it is looked up again on the next try, since its
  port changes on every restart), `sonar_bad_channel`, `sonar_bad_mix`,
  `sonar_bad_value`, `sonar_wrong_mode`, `sonar_chatmix_different_device`,
  `sonar_chatmix_unavailable`, and
  `sonar_not_applied`: Sonar answered but changed nothing, for example when
  its virtual audio devices are disabled. It is never reported as success.

<!-- SDK-REFERENCE:START (auto-generated by tools/gen-sdk-reference.mjs — do not edit by hand) -->
### Capability reference (auto-generated)

The exact set the SDK exposes today, generated from the code. Request
these in your manifest `streams` / `actions`; the host only forwards what
the user granted, and every action is re-validated server-side.

**Data streams** (`streams`): `agenda`, `airflow`, `audio`, `audioLevels`, `audioSpectrum`, `battery`, `bit`, `claude`, `codex`, `devStorage`, `discord`, `discordChannels`, `discordNotifications`, `discordSoundboard`, `diskIo`, `energy`, `files`, `football`, `gameSessions`, `homeEvents`, `homeassistant`, `lighting`, `media`, `netPath`, `network`, `news`, `notes`, `notificationCount`, `obs`, `perf`, `processes`, `scriptStates`, `sensors`, `sonar`, `spotify`, `status`, `stocks`, `streamerbot`, `system`, `tasks`, `twitchChat`, `twitchWatch`, `vitals`, `voicemeeter`, `wavelink`, `weather`, `youtube`, `youtubeLive`

**Action categories** (`actions`) → the action `type`s each unlocks:

| Category | Action types |
|----------|--------------|
| `audioDevice` | `audioDevice`, `audioDeviceToggle`, `audioDeviceFirst` |
| `benchmark` | `benchmark` |
| `bit` | `bitReact` |
| `browser` | `browserOpen` |
| `capture` | `screenshot`, `record`, `replay`, `screenText`, `screenPin`, `screenColor`, `screenMeasure`, `captureMarker` |
| `chroma` | `chromaColor`, `chromaOff` |
| `desktop` | `showDesktop` |
| `discord` | `discordMute`, `discordDeafen`, `discordPtt`, `discordJoin`, `discordLeave`, `discordInputVol`, `discordOutputVol`, `discordUserVol`, `discordUserMute`, `discordOpenChat`, `discordAudioToggle`, `discordSoundboard` |
| `fans` | `airflowMode` |
| `gallery` | `gallery` |
| `homeassistant` | `haToggle`, `haLight`, `haMedia`, `haCover`, `haClimate`, `haFan`, `haVacuum`, `haLock`, `haAlarm`, `haScene`, `haScript`, `haButton` |
| `layers` | `layersToggle`, `layerPage`, `screenDraw`, `xenonMenu`, `gameCompanion` |
| `lighting` | `lighting`, `lightPower`, `lightColor`, `lightAuto`, `lightEffect`, `lightDevice`, `lightPart`, `signalRgbEffect` |
| `media` | `media`, `mediaSeek` |
| `mic` | `micMute` |
| `obs` | `obsScene`, `obsSceneNext`, `obsRecord`, `obsStream`, `obsMute`, `obsInputVolume` |
| `pages` | `dashboardPage` |
| `performance` | `gameMode`, `perfMode`, `gameIgnore`, `sensorHistory` |
| `sonar` | `sonarVolume`, `sonarMute`, `sonarChatMix`, `sonarMode` |
| `soundboard` | `playSound`, `soundStopAll` |
| `spotify` | `spotifyPlay`, `spotifyNext`, `spotifyPrev`, `spotifySave`, `spotifyLike`, `spotifyShuffle`, `spotifyRepeat`, `spotifyVolume`, `spotifySeek`, `spotifyPlaylist`, `spotifyPlayUri`, `spotifyDevice`, `spotifyLaunch` |
| `steam` | `launchSteamGame` |
| `streamerbot` | `sbDoAction`, `sbSendMessage`, `sbCodeTrigger` |
| `tasks` | `taskAdd`, `taskToggle`, `taskDelete` |
| `timers` | `timerStart`, `stopwatchStart`, `timerToggle`, `timerCancel` |
| `twitch` | `twitchClip`, `twitchMarker`, `twitchAd`, `twitchTitle`, `twitchGame`, `twitchChat`, `twitchShoutout`, `twitchChatMode` |
| `url` | `openUrl` |
| `vitals` | `vitalsRefill` |
| `voicemeeter` | `vmStripMute`, `vmStripGain`, `vmStripBus`, `vmBusMute`, `vmBusGain`, `vmMacro` |
| `volume` | `volume`, `appVolume`, `appMute` |
| `watch` | `twitchWatchPlay`, `ytWatchPlay` |
| `wavelink` | `wlInputVolume`, `wlInputMute`, `wlOutputVolume`, `wlOutputMute`, `wlMixVolume`, `wlMixMute`, `wlEffect`, `wlSwitchMonitoring`, `wlSetMonitorMix` |
| `wavelinkOutput` | `wlOutputDevice` |
| `youtube` | `ytBroadcast` |
| `youtubePlayer` | `ytPlayer` |
<!-- SDK-REFERENCE:END -->

### 6. Network — `fetch` (widget → host) and `fetch_result` (host → widget)

Your page still has **zero direct network** (the CSP is never relaxed). Instead,
declare the hostnames you need in `manifest.json` `hosts`, and ask the host to
fetch on your behalf:

```js
window.parent.postMessage({
  xenonSdk: 1, type: 'fetch',
  id: 7,                                       // your correlation id
  url: 'https://api.example.com/v1/data',
  method: 'GET',                               // GET/POST/PUT/PATCH/DELETE/HEAD
  headers: { 'Accept': 'application/json', 'X-Api-Key': '…' },   // allowlisted names only
  body: undefined                              // string, POST/PUT/PATCH only, ≤ 256 KB
}, '*');
// later:
// { xenonSdk: 1, type: 'fetch_result', id: 7, ok: true, status: 200,
//   contentType: 'application/json', encoding: 'utf8'|'base64', body: '…' }
// { xenonSdk: 1, type: 'fetch_result', id: 7, ok: false, error: 'host_not_allowed' | 'rate_limited' | 'timeout' | … }
// { xenonSdk: 1, type: 'fetch_result', id: 7, ok: false, error: 'response_too_large', limit: 4194304 }
```

Rules (enforced server-side against your **manifest**, not just your grant):

- `https://` to any declared host; plain `http://` only to private-network
  targets (RFC1918 IPs, `*.local`, single-label names) — LAN gear rarely has TLS.
- Loopback and link-local are unreachable, even via DNS rebinding — a hostname
  that resolves to `127.0.0.1`/`169.254.*` fails at connect time.
  A program on the user's own PC (a local server, a game's stats port) is
  read by its port instead: see *A program on this PC* (6a), or have it push
  to your widget through a hook (section 7). The sandbox check lists such an
  address in your code as `local_program`.
- Redirects are **not** followed (you get `status` + `location` and decide).
- Request headers are limited to `accept`, `accept-language`, `content-type`,
  `authorization` and custom `x-*` names.
- Responses are capped at 4 MB (1 MB before v5.0); textual bodies arrive as UTF-8 (`encoding:
  'utf8'`), everything else as base64 (build a `data:` URI to display images).
- Rate limit: ~1 request/s per widget instance, plus a per-package floor.

**Host limits.** Every number above, and the store and secret caps
(Persistent storage, Secrets & API keys), arrives in `init.limits` (v5.0.0). Size your requests from it instead
of probing, and instead of mapping a Xenon version to what it allows:

```js
const init = await xenon.ready;
// Absent on Xenon before 5.0.0, where an answer was capped at 1 MB.
const maxBytes = init.limits?.fetch?.maxResponseBytes ?? 1024 * 1024;
const perPage = maxBytes >= 4 * 1024 * 1024 ? 1000 : 300;   // fewer pages when more fits
```

A fetch refused for size says which size fits: `response_too_large` and
`body_too_large` come with `limit`, the number of bytes allowed, so a widget that
never read `init.limits` can still step down and try again.

To poll an API, simply `setInterval` + `fetch` in your widget — data streams and
your visibility already gate how often you actually run.

### 6a. A program on this PC — `localPorts` (v5.5)

Some data comes from a program on the same PC: a game's telemetry
(`http://localhost:8111`), a small music server your widget ships, a local
build tool. Declare its port, and the person approves it on its own line in
the install window ("It can read a program on this PC and send it short messages: port 8111"):

```json
"localPorts": [8111]
```

Then ask the host as for any fetch, on `localhost`, `127.0.0.1` or `[::1]`:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'fetch', id: 1,
  url: 'http://localhost:8111/state', headers: { Accept: 'application/json' } }, '*');
```

For a WebSocket, the host holds the connection and passes its messages in:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'socket', op: 'open', id: 2, url: 'ws://localhost:16329/' }, '*');
// { type: 'socket_result', id: 2, op: 'open', ok: true, socket: 'ls_…' }
// { type: 'socket_event', socket: 'ls_…', event: 'message', data: '…' }   // binary: base64, binary: true
// { type: 'socket_event', socket: 'ls_…', event: 'close', reason: '…' }
window.parent.postMessage({ xenonSdk: 1, type: 'socket', op: 'send', id: 3, socket: 'ls_…', data: '{"subscribe":true}' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'socket', op: 'close', id: 4, socket: 'ls_…' }, '*');
```

With `xenon-client.js`: `xenon.fetch('http://localhost:8111/state')` and
`const s = xenon.socket('ws://localhost:16329/'); s.on('message', fn); s.send(text)`.
`init.localPorts` lists the ports the person approved.

Rules (enforced by the engine against your manifest and the person's approval):

- Only a declared port the person approved (`port_not_granted` otherwise), on
  plain `http://` or `ws://`. Approving `hosts` never approves a port.
- Read only: `GET`, no body, and `Accept` is the one header you may set
  (`local_read_only`, `bad_headers` otherwise); Xenon adds only its own `User-Agent`. No secrets are added.
- A WebSocket takes text of at most 8 KB (`bad_message`), 20 messages in any
  5 seconds (`rate_limited`), at most 4 open per widget. What the program sends
  reaches you in order, up to 1 MB a message and 30 messages a second; the rest
  are dropped, and a larger message closes the socket (`message_too_big`). It
  closes when your widget leaves the page, when the person pauses or removes your
  widget, and when Xenon stops. The numbers are in `init.limits.socket`; before
  v5.5.1, where it is absent, they were 64 KB in, 1 KB out and one message a second.
  `xenon-client.js` paces your sends for you.
- A socket that does not open says why: `program_refused` with the HTTP `status`
  when the program answered no, `connect_failed` when nothing answered (v5.5.1;
  `connect_failed` for both before).
- Refused at install and at every request: ports below 1024, Xenon's own ports,
  and ports where one request can take over the PC (Docker 2375/2376, adb 5037,
  WinRM 5985/5986, DevTools 9222, the Node inspector 9229). A program that
  answers as Xenon is never sent your request (`blocked_address`), and neither is
  a debugger on any port (Chrome or Edge DevTools, the Node inspector): a listener
  that answers `/json/version` as one is refused, and so are `/json` and
  `/devtools` paths.
- A socket carries `Origin: null`, the origin your frame has. Some programs let in
  apps and turn away every web page: with one of those you get `program_refused`
  and status 403. Declare `"localAsApp": true` and your sockets carry no origin,
  as an app's do (v5.5.1). The install window says it on the port's line, so ask only
  when the program needs it, and name the program in your listing. Such a socket is
  also refused on `/session` paths, where a browser takes commands.
- On a paired phone the request still runs on the PC: it is the PC's program.
- A new port in an update waits for the person's approval, like any new
  permission. A Store listing that uses `localPorts` must name the program.

### 6b. User-supplied addresses — `userHosts`

`hosts` works when you know the address at build time. It doesn't when the server
lives on **the user's** network — a NAS, a Docker host, a printer, a self-hosted
Plex. You can't know that address, and hard-coding your own makes the package
useless to everyone else, so such a widget could never be published.

Declare a **named blank** instead, and the user fills it in when they approve you:

```json
"userHosts": [
  { "id": "nas", "label": "NAS address", "scope": "private" }
]
```

| Key | Notes |
|-----|-------|
| `id` | What you read the value back under (`^[a-z0-9][a-z0-9-]{0,40}$`). |
| `label` | The text shown above the field — say what you want, e.g. "Plex server address". ≤ 60 chars. |
| `scope` | `"private"` (default) accepts only the user's own network — RFC1918 IPs, `*.local`, single-label names. `"any"` also accepts a public name, for a self-hosted service on its own domain. |

The address arrives in `init` (and only for slots the user actually filled), with
a `base` ready to concatenate a path onto:

```js
// { xenonSdk: 1, type: 'init', …,
//   userHosts: { nas: { host: '192.168.1.50', port: 32400, scheme: 'http',
//                       base: 'http://192.168.1.50:32400' } } }
const nas = init.userHosts.nas;
if (nas) fetchViaHost(nas.base + '/library/sections');   // normal proxied fetch
```

Notes that save you a debugging session:

- The user may type `192.168.1.50:32400`, `nas.local`, or `https://plex.example.com`
  — all three are accepted, and you always receive the parsed pieces plus `base`.
  **Use `base`**; don't rebuild it from `host` and `port` yourself.
- **Ports are not part of the allowlist**, so a slot covers any port on that host.
- `scheme` follows the same rule as the rest of the proxy: LAN keeps the user's
  choice (default `http`), a public host is always `https`.
- A slot the user left empty is **absent** from `init.userHosts`. Check before
  using it — though in practice the host won't mount you until every declared
  slot has an address, and it prompts the user for one instead.
- The address is stored with the user's grant, not in your package: it never
  travels when the widget is exported or shared, and it survives updates.
- Users can change it later from the Store's **Installed** list → *Address*.

Security, since this is the one place a widget influences where it can reach: it
still can't choose. Your manifest declares that you need an address and how wide
it may reach; the value only ever comes from the person at the keyboard. Every
value is re-validated server-side on every request against the same rules a
declared `hosts` entry passes — so loopback, link-local and `localhost` are
unreachable through a slot no matter what, `"private"` really does pin the value
to LAN space, and a name that *resolves* back to `127.0.0.1` still dies at
connect time.

### 7. Local webhooks — `hook` (host → widget)

Declare hook ids in `manifest.json` `hooks`, and any **local** process
(Streamer.bot, AutoHotkey, a script) can push you an event:

```text
POST http://127.0.0.1:3030/sdk/hook/<your-package-id>/<hook-id>
Content-Type: application/json

{ "anything": "up to 64 KB" }
```

You receive `{ xenonSdk: 1, type: 'hook', hook: '<hook-id>', data: … }` (JSON
payloads arrive parsed, anything else as a string). Delivery is **live-only**:
if no dashboard is open the event is dropped (the sender sees `delivered:
false`). Hooks are delivered to your widget even while it sits on a non-visible
dashboard page, so you can turn them into Deck states.

### 8. Deck integration — macros and published states

**Macros** (`deck.actions`): named multi-step actions your package contributes
to the Deck key editor. They appear under a "Widgets" category as
"*Your widget › Macro name*". Steps are restricted to the same low-risk action
set as bridge actions, are re-validated server-side on every key press, and run
only while the user has granted your package the categories the macro touches —
so **every category a macro step uses must also be listed in the top-level
`actions`** (otherwise the user is never asked to grant it and the macro can't
run). Per-step `delayMs` is capped at 5 s and the whole macro at ~8 s of waiting,
since it runs server-side inside one request.

**Published states** (`deck.states`): declare state ids in the manifest, then
publish values over the bridge whenever they change:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'state', id: 'alert', value: true }, '*');
```

In the Deck key editor, "Reflect a widget state" lets the user bind any key to
your state — the key stays lit while the value is truthy (or equals a chosen
value), exactly like the Streamer.bot global binding. Values may be a boolean,
number, or string (≤ 200 chars); publishes are rate-limited (~6/s per instance).

**Rich key faces (v4.4)**: a state publish may additionally carry display meta
the bound key can SHOW — `label` (≤ 24 chars, rendered as a live badge via the
key's "Live value" binding), `icon` (≤ 8 chars, an emoji), and `color` (a strict
`#hex`, used as the badge tint):

```js
window.parent.postMessage({ xenonSdk: 1, type: 'state', id: 'viewers', value: 1234, label: 'LIVE 1.2k', color: '#ff3355' }, '*');
```

### 9. Handler actions — code-run Deck keys (v4.4)

Where a macro composes *built-in* actions, a **handler** is a Deck key answered
by *your own code*. Declare up to 8 in the manifest:

```json
"deck": {
  "handlers": [
    { "id": "post-message", "name": "Post a message", "params": [
      { "name": "text", "label": "Message", "kind": "text" },
      { "name": "channel", "label": "Channel", "kind": "select", "options": ["general", "alerts"] },
      { "name": "count", "label": "Times", "kind": "number", "min": 1, "max": 10 }
    ] }
  ]
}
```

Each handler appears in the Deck editor as "*Your widget › Handler name*", and
its declared `params` (≤ 4; `text` / `select` / `number`) render as a real
config form on the key — no JSON editing for the user. When the key is pressed
**exactly one** live frame of your package receives the call — the service
frame when you declared `background: true`, otherwise the first mounted one —
so a mirrored tile can never double-run your side effects:

```text
{ xenonSdk: 1, type: 'handler', handler: '<id>', args: { text: '…', channel: 'general', count: 2 }, callId: '…' }
```

Handle it (you may use your granted actions/fetch/state as usual), then ack so
the key can report success — the first ack wins; no ack within ~3 s flashes the
key red with `no_frame`:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'handler_ack', callId, ok: true }, '*');
```

Handlers are granted per-id in the permission dialog (like hooks), args are
re-coerced server-side against your declared params on every press, and
dispatches are rate-limited (~4/s per handler).

**How the key was pressed (v5.0).** A call that comes from a key press also
carries `gesture`, so one handler can tell its keys apart:

```text
{ xenonSdk: 1, type: 'handler', handler: '<id>', args: { … }, callId: '…', gesture: { type: 'press' } }
```

| `gesture.type` | When |
|---|---|
| `tap` | A plain tap, the first run of a repeat key, or the tap that turns a switch on. |
| `tapOff` | The tap that turns a switch off, or the switch turning itself off after its set time. |
| `double`, `hold` | A double tap, or a press and hold. |
| `press`, `release` | A momentary key: the finger goes down, then lifts. `release` always comes after its `press`. |
| `repeat` | A repeat key still held: every run after the first. Repeats over the rate limit are dropped quietly. |
| `cycle` | A cycle key. `gesture.state` is the state whose action ran, from 1 (its first face) to 8. |

**Suggested keys (v5.0).** A handler that takes no params can run from a key
combination too: the user sets one in the widget's card of the Xenon menu
(*Keys*), and it shows under *Shortcuts and macros* with every other key. You
may suggest the combination with `key` on the handler:

```json
{ "id": "lap", "name": "Lap", "key": { "combo": "ctrl+shift+l" } }
```

It is only shown next to the function as a hint: nothing is set until the user
chooses. A handler with params stays on the Deck, where the user fills them in,
and a handler the user did not grant gets no key. The top-level `key` suggests
the combination that **shows or hides** your placed widget. Both follow the
rule of every Xenon combination: two of Ctrl, Alt, Shift and Win with a letter
or digit, or one of them with F1-F12; a reserved or malformed one is dropped and
your package still installs. The call your handler receives from such a key is
an ordinary key press (`gesture.type` is `tap`).

`gesture` is absent when the handler ran another way (an AI action, a macro
step with no key behind it), so treat it as optional. A `release` has its own
rate-limit lane, so a quick press and let-go always reaches you as a pair.

**Know which frame you are.** When a package declares `background: true` and a
tile is also on the dashboard, **both frames run your code at once**. `init`
carries `service: true|false` so you can tell them apart — put anything with a
side effect (a scheduled write, a badge refresh, a webhook) behind it, and let
the tile frame do nothing but draw:

```js
if (m.type === 'init') {
  isService = m.service === true;
  if (isService) startPolling();   // exactly one frame does the work
}
```

Handler dispatch already picks one frame for you; this is for everything else.

**Background service frames** (`"background": true`, top-level): normally your
code runs only while a tile is mounted. A package that declares handlers, a
`badge`, or advanced Dynamic Island activities may also ask to run **headless**:
the host mounts a hidden sandboxed frame (same CSP, same grants, capped at 4
packages) so those contributions remain live with no tile on screen. Shown to
the user in the permission dialog; meaningless (and normalized away) without
one of those capabilities. A service frame is fed every stream it holds, but it
may `refresh` only `energy`; the other pulled streams answer `not_visible`.

With **Widgets only** (no dashboard on the PC, v5.0) the service frame still
runs while one of your handlers is granted, so your Deck keys, their keyboard
shortcuts, your `state` values and your hooks keep working. Badges, the mini
slot, the bar button and the island have nowhere to show there, so they alone
do not start it. A tile of yours placed on the screen does not answer handlers
or hooks in that mode: declare `background: true` if your keys must work.

### 9b. Dynamic Island — `island` (widget → host) (v4.6 / v4.10)

There are three compatible levels. All are opt-in permissions, host-rendered and
available in **Full and Minimal** topbar styles. Style **None** has no island
surface, so updates are kept but not displayed.

#### Legacy short line (`"island": true`)

The v4.6 API remains unchanged. It is ideal for a teleprompter sentence, build
status or download percentage. The clock recedes and the short line takes its
place; `next` adds a dim follow-up row and `badge` adds a tiny meta column.

```js
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'show', text: 'Rendering… 42%' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'show', text: 'Current sentence.', next: 'The one after it.', badge: '1.5×' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'clear' }, '*');
```

Rules the host enforces (send whatever you like — this is what survives):

- **Plain text only.** The host renders your strings via `textContent` — never
  markup, links or images. Control characters are stripped; `text` and `next`
  are each capped at **160 chars**. `text` wraps in full (never clamped);
  `next` renders as a dimmed row below it. An optional `badge` (capped at
  **16 chars**) renders as a right-hand meta column split off by a hairline —
  a ` · ` inside it stacks two rows (accent on top, dim below), so
  `badge: '1.5× · 2:40'` reads as a speed over a countdown.
- **Chained shows glide.** When a `show`'s `text` equals the previous `next`,
  the host treats it as a prompter advance: the old line dims into a single
  ellipsized history row, the block slides up and the card height eases —
  karaoke-style. Unrelated text just replaces the card content.
- **Coalesced updates.** Bursts are rate-limited (~200 ms); the LATEST text
  always lands, intermediate ones may be skipped. Sending more than a few
  updates per second buys you nothing.
- **One visible live owner at a time.** Xenon keeps the latest live state per
  package; whichever package updated most recently is shown. Clearing it restores
  the previous eligible source instead of losing everybody else's state.
- **System notifications always win.** While a toast is showing your line
  recedes; it returns when the toast dismisses. No action needed on your side.
- **Auto-clear.** When your package's last frame goes away (tile removed,
  package uninstalled) the host clears your line within a few seconds.
- **Full and Minimal.** The same content replaces the centre clock in Full or the
  floating capsule in Minimal. In None it stays cached but is not drawn.
- An empty `text` on `show` counts as `clear`. There is no reply message.
- In a regular browser tab that's hidden, your frame's timers are throttled by
  the browser — island updates from a background tab will stall. Irrelevant on
  the always-visible kiosk app.

#### Structured Live Activities (`"island": { "dynamic": true }`)

This manifest form requests a **separate, visibly broader grant**. Existing
widgets approved only for a short line never inherit it during an update. The
widget describes a small layout, but Xenon rebuilds it from fixed primitives:
guest HTML, CSS, URLs and event handlers never cross the sandbox boundary.

A persistent music activity that keeps only the time, playback bars and title:

```js
window.parent.postMessage({
  xenonSdk: 1,
  type: 'island',
  op: 'present',
  mode: 'live',
  layout: 'compact',
  accent: '#6ee787',
  blocks: [
    { type: 'builtin', value: 'time' },
    { type: 'bars', values: [0.3, 0.8, 0.55, 1, 0.4], animated: true },
    { type: 'text', text: 'Midnight City', weight: 'strong', maxLines: 1 },
    { type: 'button', id: 'pause', label: 'Pause', emphasis: true }
  ]
}, '*');
```

A goal takeover temporarily replaces whatever live/default content is present,
plays its entrance, waits, plays its exit, then restores the previous state:

```js
window.parent.postMessage({
  xenonSdk: 1,
  type: 'island',
  op: 'present',
  mode: 'takeover',
  duration: 6000,
  enter: 'pop',
  exit: 'slide',
  accent: '#e31b23',
  blocks: [
    { type: 'icon', text: '⚽' },
    { type: 'text', text: 'GOAL · Arsenal 2–1', weight: 'strong', tone: 'accent' },
    { type: 'text', text: 'Saka · 78′', tone: 'muted' }
  ]
}, '*');
```

Clear only your persistent activity, only your pending takeover, or both:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'clear', scope: 'live' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'clear', scope: 'takeover' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'island', op: 'clear', scope: 'all' }, '*');
```

Allowed blocks (maximum **10** after validation):

| Block | Fields that survive |
|-------|---------------------|
| `text` | `text` (≤160 chars), `tone`: `primary\|muted\|accent\|success\|warning\|danger`, `weight`: `normal\|strong`, `maxLines`: `1\|2`; v5.2: optional `color: "#rrggbb"`, `size`: `small\|medium\|large` |
| `icon` | `text` (≤8 chars; glyph/emoji), optional strict `color: "#rrggbb"`; v5.2: `name` (an icon of Xenon's library), `path` (your own 24×24 SVG path), `size` |
| `progress` | `value` from `0` to `1`; v5.2: `color`, `orientation: "vertical"`, `width` (2–160 px), `height` (2–40 px) |
| `meter` (v5.2) | a glyph over a small bar, like Vitals: `value` 0–1, `icon` (glyph) / `name` / `path`, `label` (≤8 chars), `color`, `size`, optional `id` (its own tap) and `detail` (its own card); see *Block parts*, after 9b |
| `bars` | `values`: up to 12 numbers from `0` to `1`; `animated: true` uses a host animation that obeys reduced motion, game/idle and GPU pause modes |
| `builtin` | `value`: `time`, `date` or `weather`; these mirror Xenon's own live readout |
| `button` | `id` (`^[a-z0-9][a-z0-9_-]{0,31}$`), `label` (≤28 chars), optional `emphasis`; maximum **2** distinct buttons |
| `spacer` | `size`: `small\|large` |

Top-level fields:

- `mode`: `live` (default) or `takeover`.
- `layout`: `compact` (default), `expanded`, or `full` (requires `island: { "full": true }` — see below). An unrecognised value falls back to `compact`.
- `accent`: optional strict `#rrggbb`; it only colours Xenon's allowed accents.
- `enter`: `morph` (default), `slide`, `pop` or `fade`.
- `exit`: `morph` (default), `slide` or `fade`.
- `duration`: takeover lifetime, clamped to **1,200–30,000 ms** (default 5s).

When a host-rendered button (or a meter with an `id`) is tapped, the owning frame alone receives:

```js
addEventListener('message', (event) => {
  const message = event.data;
  if (message?.xenonSdk === 1 && message.type === 'island_action') {
    if (message.id === 'pause') togglePlayback();
  }
});
```

Bursts are coalesced to the latest state at roughly 200 ms. Xenon retains only
the newest takeover globally: a new goal or alert supersedes an older pending
event, then restores the live activity or normal island when it leaves. System
notifications remain above all SDK content.

#### Full-bar activities (`"island": { "full": true }`)

A third, separately approved step. It changes nothing about *what* you may draw —
the same bounded blocks, the same 10-block cap, the same host rendering — only
*how much room* the activity gets: `layout: "full"` is the widest step, for an
activity that genuinely needs it, in place of the clock, date and weather.

It stays a capsule. Xenon still sizes it to its content and only lets it grow
further than `expanded` does; it is never pinned edge to edge. Do not design for
a fixed full-screen width — you will not get one.

```json
{ "island": { "full": true } }
```

```js
parent.postMessage({
  xenonSdk: 1, type: 'island', op: 'present', mode: 'live', layout: 'full',
  blocks: [
    { type: 'icon', value: '🎧' },
    { type: 'text', text: 'Radio Nightwave', weight: 'strong' },
    { type: 'bars', values: [0.2, 0.6, 0.9, 0.5], animated: true },
    { type: 'spacer', size: 'large' },
    { type: 'button', id: 'skip', label: 'Skip' },
  ],
}, '*');
```

It is split from `dynamic` for the same reason `dynamic` was split from the
legacy line: taking the entire bar is visibly more than replacing the clock, so
an approval the user already gave must never grow into it after an update. A
package that declares `full` implies `dynamic` — there is no way to fill a bar
through the one-line text API — and both permissions are listed separately in the
install dialog.

**If the permission is missing, `full` is downgraded to `expanded`, not dropped.**
Your activity still appears, in the capsule. Design for that: a full-bar layout
must stay readable at capsule width, because a user who declined the permission
(or an older Xenon) will see exactly that. Do not rely on the extra width to make
essential information legible.

Xenon's own now-playing segment can do something similar (Settings → **Dynamic
Island** → Musica), but that is a built-in, not an SDK surface. An SDK activity
takes precedence over it while it is showing, and system notifications still win
over everything.

#### The user owns every contribution

Settings → **Top bar** lists only currently installed packages that
declare an island activity or badge. The user can disable any package's entire
contribution without uninstalling it, can hide/reorder Xenon's built-in items,
and can globally turn timed takeovers off. Treat the island as enhancement, not
the only place essential information or controls exist.

### Block parts: icons, colours, sizes and meters (v5.2)

The island (9b), the mini slot (9d) and a badge's `blocks` (9c) share one set of parts.
Every key below is optional; leave it out and the part looks exactly as before.

- **Icons.** Three ways, best first: `path` is one SVG path on a 24×24 box (the
  `d` attribute only: path commands and numbers, up to 1,200 characters; Xenon
  builds the `<svg>` around it and paints it in the part's colour). `name` is an
  icon of Xenon's own library, by id: `battery`, `batteryCharging`, `mouse`,
  `keyboard`, `cpu`, `storage`, `thermometer`, `gauge`, `bluetooth`, `cloud`,
  `drop`, `globe` and the rest of the Deck key icons. The glyph (`text` on an `icon`
  block, `icon` elsewhere) is the fallback for a name an older Xenon does not
  know. Lucide and similar sets draw on 24×24 too: copy the icon's path data
  into `path`, joining several paths into one `d` string. Stroke-only icons
  need their outline as a filled shape, because Xenon fills the path.
- **Colour per part.** `color` (strict `#rrggbb`) on a `text`, `icon`, `progress`
  or `meter` paints that part only; anything else is dropped.
- **Size.** `size: "small" | "medium" | "large"` on `text`, `icon` and `meter`.
- **Bar shape.** A `progress` takes `width`, `height` and `orientation: "vertical"`.
  In the mini slot and in a badge the bar is kept to the row's height.
- **Meters.** `{ type: 'meter', name: 'mouse', value: 0.35, label: '35%', color: '#22c55e', id: 'mouse' }`
  is a glyph over a small level bar, the same shape as Xenon's Vitals. Up to
  **4 meters with an `id`** per view, each with its own tap: it posts the action
  of the surface it sits on (`island_action`, `mini_action` or `badge_action`)
  with that `id`. Meter ids do not count against the button limit.
- **Detail cards.** A meter with `detail: { title, rows, note }` opens a card
  drawn by Xenon when tapped: `title` ≤40 characters, up to **6 rows**
  (`label` ≤32, `value` ≤24, optional `icon`/`name`/`path`, `color` and
  `progress` 0–1) and a `note` ≤160. Text only, like every part. The card opens
  even without a tap permission, since showing more of what is already on screen
  sends nothing to your widget; Escape, the close button or a tap outside closes it.
  Above the title the card shows your widget's name as installed, so the words
  in it always read as yours, never as a message from Xenon.

```js
parent.postMessage({ xenonSdk: 1, type: 'mini', op: 'present', tooltip: 'Batteries', blocks: [
  { type: 'meter', name: 'mouse', value: 0.8, color: '#22c55e', id: 'mouse',
    detail: { title: 'Mouse', rows: [{ label: 'Battery', value: '80%', progress: 0.8, name: 'battery' }] } },
  { type: 'meter', name: 'keyboard', value: 0.2, color: '#f59e0b', id: 'keyboard' },
  { type: 'meter', icon: '🎮', value: 0.6, color: '#a78bfa', id: 'pad' },
  { type: 'meter', icon: '🎧', value: 0.95, color: '#38bdf8', id: 'headset' },
] }, '*');
```

### 9c. Persistent badge — `badge` (widget → host) (v4.6)

Declare `"badge": true` and — once granted — your widget may show a small
**always-on** text chip next to the clock, in **both** the full and minimal
topbar chromes. Use it for something
that's true for a long time and worth a permanent glance — a repo's star
count, an unread count, a connection status — not a one-off event.

```js
window.parent.postMessage({ xenonSdk: 1, type: 'badge', op: 'set', text: '1.2k', icon: '★', color: '#f5c518', tooltip: 'owner/repo — GitHub stars' }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'badge', op: 'clear' }, '*');
```

Rules the host enforces:

- **Plain text only**, rendered via `textContent` — never markup, links or
  images. Control characters are stripped. `text` is capped at **32
  characters** (20 before v5.2) — this is a small persistent chip, not a
  sentence, so keep it tight (a star count, a short status word). An optional `tooltip` (capped at
  **48 characters**) renders as the chip's native title attribute.
- **An optional glyph in your own colour.** `icon` (capped at **8 characters** —
  a symbol or emoji) renders as the chip's leading glyph, and `color` (a strict
  `#hex`, same rule as a deck key's live badge) tints **the glyph only** — the
  value stays in the topbar's own text colour, so your chip sits in the user's
  theme while your mark stays yours (a star is gold, a battery is green).
  Anything that isn't plain hex is dropped and the glyph inherits the text
  colour. Prefer this over putting the symbol in `text`: a glyph inside `text`
  can't be tinted, and an emoji renders chunky next to the pill's typography.
  Since v5.2 the leading icon can also be `iconName` (an icon of Xenon's
  library) or `iconPath` (your own 24×24 SVG path), with `icon` as the fallback
  glyph; see *Block parts*, after 9b.
- **Size (v5.2).** `size: "small" | "medium" | "large"` scales the whole chip.
- **Several parts (v5.2).** `blocks` adds up to **4** independently styled parts
  after the value: `text` (≤32 chars), `icon`, `progress` and `meter`, with their
  own colour and size (*Block parts*, after 9b). No buttons and no `builtin`. A chip may be
  parts only, with no `text`:

  ```js
  parent.postMessage({ xenonSdk: 1, type: 'badge', op: 'set', tooltip: 'Batteries', blocks: [
    { type: 'meter', name: 'mouse', value: 0.35, label: '35%', color: '#22c55e', id: 'mouse' },
    { type: 'meter', name: 'keyboard', value: 0.9, label: '90%', color: '#38bdf8', id: 'keyboard' },
  ] }, '*');
  ```
- **Multiple owners, four on show.** Unlike Island's single shared slot, several
  *distinct* granted packages may each hold one badge at the same time, and the
  bar draws 4 chips, in the order they were first set. A fifth badge **waits**
  (v5.3): Xenon keeps its latest value and draws it as soon as a place frees up
  (one of the four is cleared, its widget goes, or the user switches one off in
  Settings → Top bar, where the waiting one is named). A package the user
  switched off there takes no place at all. This is a layout limit, not an
  error, and there's no reply message either way. Before 5.3 a fifth badge was
  dropped and did not come back on its own.
- **Coalesced updates.** Bursts are rate-limited (~500 ms); the latest text
  always lands.
- **Tappable, if you ask for it (v4.11.4).** `"badge": true` stays exactly what it
  has always been: a read-only chip that does nothing when pressed. Declare
  `"badge": { "action": true }` instead and the chip becomes a real button; a tap
  posts `{ type: 'badge_action' }` to your frame and your widget decides what
  happens. It is a **separate permission line** for the same reason the island's
  `dynamic` is: an approval the user gave to a number they can read must never
  grow into something they can press when your package updates. Without the
  grant, the chip renders as the plain text version and no message is sent.
  With the grant, a meter part that has an `id` is its own button and posts
  `{ type: 'badge_action', id }` (v5.2); the chip then stops being one big button,
  so each indicator answers on its own. Without the grant a meter's `detail`
  card still opens, and no message is sent.

  ```js
  addEventListener('message', (e) => {
    if (e.data && e.data.type === 'badge_action') refreshNow();
  });
  ```
- **The user owns the slot.** Settings → Top bar can hide the badge row
  globally or disable your package's island/badge contribution specifically.
  Treat the badge as a bonus glance, never as the only place your widget shows
  something.
- **Outliving the tile — declare `background: true`.** A badge is worth having
  precisely when the tile is *not* on screen, so a badge package may also ask to
  run headless: the host mounts a hidden service frame (same sandbox, same
  grants) that keeps your code — and therefore your chip — alive and refreshing
  with no tile anywhere. Without it your chip is dropped a few seconds after
  your last frame goes away. Note both frames run when a tile IS mounted, so
  keep polling cheap and idempotent.
- **Offer an in-widget control too.** Xenon's package switch is the universal way
  out; a contextual *Remove badge* or *Stop activity* control inside your own
  setup still makes the feature easier to understand.
- **Auto-clear.** When your package's last frame goes away (tile removed *and*
  no service frame, package uninstalled, SDK switched off) the host drops your
  chip within a few seconds.
- An empty `text` with no `blocks` on `set` counts as `clear`. There is no reply message.

### 9d. Mini slot — `mini` (widget → host) (v4.11.4)

Since v4.11.4 the user can hide the top bar's buttons they never use — Lock,
Ambient, Xenon, Search, Edit dashboard, Apps — reorder them and choose which side they
sit on. The room that frees up is not meant to stay empty, and the **mini slot**
is how a package can occupy it.

It is the third place a widget can appear outside its tile, and it is worth being
clear about which to reach for:

| | where | shape | lives for |
|---|---|---|---|
| Island | centre, replacing the clock | text, meters, buttons | an activity, transient |
| Badge | inside the clock | one chip: glyph + value + up to 4 parts | as long as you keep it |
| **Mini** | **among the bar's buttons, where the user put it** | **a small row of blocks** | **as long as you keep it** |

Declare it and send the same block payload the island takes:

```json
{ "mini": true, "background": true }
```

```js
parent.postMessage({
  xenonSdk: 1, type: 'mini', op: 'present',
  tooltip: 'Home Assistant',
  blocks: [
    { type: 'icon', text: '🌡', color: '#ffb03a' },
    { type: 'text', text: '21.4°', weight: 'strong' },
    { type: 'button', id: 'boost', label: 'Boost' },
  ],
}, '*');
```

`op: 'clear'` removes it. A tap on your button posts
`{ type: 'mini_action', id: 'boost' }` back to your frame, exactly like
`island_action`.

What differs from the island, and why:

- **4 blocks, 1 button.** The slot sits between real buttons on a bar that also
  has to hold a clock. Blocks past the fourth are dropped, as is a second button.
  Four `meter` blocks fit, each with its own `id` and `detail` (*Block parts*, after 9b); a
  tap on one posts `{ type: 'mini_action', id }`.
- **No `builtin`.** Mirroring the clock into a slot that may sit right next to the
  actual clock is a duplicate, not a feature.
- **No `mode`, no `duration`, no `layout`.** A slot in the bar is a **state**, not
  an announcement that expires. It stays until you clear it or your package goes
  away. If you want something that appears, says its piece and leaves, that is the
  island's takeover lane.
- **Long text is cut, not wrapped.** The bar has no room to give, and one package
  must never push the user's buttons off screen. Send the short form yourself
  rather than relying on the ellipsis.
- **3 packages at once.** A fourth is silently ignored, like the badge cap.

Everything else is the island's rules, unchanged: `accent` must be plain 6-digit
hex, updates are coalesced (~200 ms), every block is rebuilt by Xenon from the
allowlist — your HTML, CSS and event handlers never reach the bar — and the whole
thing is host-rendered, so the widget sandbox is untouched by any of it.

**The user owns the place, and whether it is there at all.** They choose which
side the slot sits on and its position among the buttons, they can hide the slot
entirely, and they can switch your package's contribution off on its own in
Settings → Top bar. Design for it being absent: the mini slot is a glance,
never the only place your widget says something.

**Outliving the tile — declare `background: true`.** Same reasoning as the badge:
a readout the user deliberately parked in their top bar is worth having precisely
when your tile is not on screen. Without it, your slot is dropped a few seconds
after your last frame goes away.

**Example: one mouse's charge.** `battery.devices` is sorted by name, so never take
the first entry for "my mouse": take the one whose `kind` is `'mouse'`, and when there are
several (or none says so) ask the user for the name they see in the Batteries widget. The
whole widget, with `{ "streams": ["battery"], "mini": true, "background": true }` in its manifest:

```js
window.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || msg.type !== 'data' || msg.stream !== 'battery') return;
  const device = msg.data.devices.find((d) => d.kind === 'mouse');
  if (!device) parent.postMessage({ xenonSdk: 1, type: 'mini', op: 'clear' }, '*');
  else parent.postMessage({
    xenonSdk: 1, type: 'mini', op: 'present', tooltip: device.name,
    blocks: [
      { type: 'icon', text: '🔋' },
      { type: 'text', text: `${device.percent}%`, weight: 'strong' },
      { type: 'progress', value: device.percent / 100 },
    ],
  }, '*');
});
parent.postMessage({ xenonSdk: 1, type: 'hello' }, '*');
```

In Xenon Maker the same readout needs no code: a source `battery.device.<name>.level`
(also `.charging`, `.name`, `.asleep` and `.kind`), fired once when the widget appears. What sits in the
bar then follows its data by itself.

### 9e. Bar button — `topbarButton` (widget → host) (v5.0)

A real button on the top bar, next to Lock and Search, that belongs to your
package. Reach for it when your widget has one thing worth a single tap from
anywhere (start a timer, toggle a scene, open your panel), and use the mini slot
instead when what you have is a readout.

**The top bar at a glance.** A widget can appear in four places there, and the
user owns every one of them:

| | where | shape | the user can |
|---|---|---|---|
| Island | centre, replacing the clock | text, meters, buttons | switch your package off |
| Badge | inside the clock | one chip: glyph + value | hide badges, switch your package off |
| Mini | among the buttons, in the mini slot | a small row of blocks | move, hide the slot, switch your package off |
| **Button** | **among the buttons, as its own button** | **glyph + label** | **move it, pick its side, hide it, rename it, recolour it, give it another icon, switch your package off** |

Declare it:

```json
{ "topbarButton": true, "background": true }
```

Set its face, and listen for taps:

```js
parent.postMessage({
  xenonSdk: 1, type: 'topbarButton', op: 'set',
  label: 'Focus',          // required, up to 24 characters
  icon: '⏱',               // optional, up to 8 characters (an emoji or a symbol)
  tooltip: 'Start a 25 minute focus session',   // optional, up to 48
}, '*');

window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'topbar_button_action') startFocus();
});
```

`op: 'clear'` takes the button away. Updates are coalesced (at most one every
half second), so you can send the latest label whenever it changes ("Focus" →
"12:40").

How it behaves, and why:

- **Text only.** Control characters are turned into spaces and the strings are
  cut to the limits above. Xenon builds the button itself, so your HTML, CSS and
  handlers never reach the bar.
- **No glyph → your manifest `icon`.** Without `icon`, the button shows the
  package's own manifest icon (see *Widget icon*), or the first letter of the
  label when there is none. An icon the user picks for the button wins over both.
- **Where it lands.** A new button goes at the end of the left side. In Minimal
  the left side is the left **side rail**, so your button lands in that rail; in
  None it is in the rail too, with no bar above it. Once the user moves it in
  Settings → Top bar → bar buttons, it stays where they put it.
- **The user owns the rails.** They can switch a side rail off, move it up or
  down the screen edge and have it slide away when idle. If they switch the left
  rail off, a button there is not on screen. Design for it being absent: the bar
  button is a shortcut, never the only way to reach something.
- **The user's label wins.** If the user renames your button, your `label` keeps
  updating the tooltip and the Settings list, but the button shows their word.
- **4 packages at once.** A fifth `set` is silently ignored, like the other caps.
- **Gone with your frame.** With no live frame, the button is removed after a few
  seconds. Declare `background: true` so a button the user placed keeps working
  with no tile on screen. Removing your package removes its button and the look
  the user gave it.
- **Switch per package.** Settings → Top bar → Apps and widgets turns your
  package's island, badge, mini slot and button off together.

## Shipping an update (v4.11.11)

When you publish a new version of your widget to the Store, people who installed it from there receive it on their own. Xenon takes it a day or more after the version goes live, replaces your package folder whole (a file you dropped in the new version is gone, nothing is merged), and keeps the user's saved settings, which live outside the package.

What you should know before you bump the version:

- **A new permission stops it.** If the new `manifest.json` asks for anything the user has not approved for the old version, Xenon does not install it by itself. That means a new stream, action, host, hook, handler, capability (`storage`, `secrets`, `island`, `badge`, `mini`, `clipboard`, `ai`, `accent`, `expand`), a new `userHosts` slot, or a different `surface`. The user is told an update is waiting, and gets the usual permission window when they update by hand. Everyone who stays on the old version keeps working.
- **Same id, higher version.** The catalog entry's `pkgId` has to be the `id` inside the package, and the version has to go up, or nobody receives it.
- **Allow for a day.** The delay is on purpose: a version that turns out wrong can be hidden from the catalog before it reaches anyone.
- **A package that fails its checks** (it does not validate, or the scan does not see it afterwards) is put back to the old version and is not retried by itself.

## Persistent storage

Declare `"storage": true` and your widget gets a small key/value store that
**survives updates** — it lives in `server/data/widget-store/`, outside your
package folder, so the updater that refreshes `server/data/widgets/<id>/` never
touches it (and an exported/shared package never carries it). This is where a
widget keeps its own settings: followed teams, chosen news sources, a map's last
centre and zoom. Ask the host over the bridge:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'store', id: 1, op: { op: 'set', key: 'teams', value: [64, 65] } }, '*');
window.parent.postMessage({ xenonSdk: 1, type: 'store', id: 2, op: { op: 'get', key: 'teams' } }, '*');
// later:
// { xenonSdk: 1, type: 'store_result', id: 1, ok: true }
// { xenonSdk: 1, type: 'store_result', id: 2, ok: true, value: [64, 65] }
```

Ops: `set` (`key`, `value`), `get` (`key` → `value`, `null` if absent), `delete`
(`key`), `keys` (→ `keys: [...]`), `clear`. Keys match
`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`; values are any JSON value. Caps (enforced
server-side): ≤ 16 KB per value, ≤ 128 keys, ≤ 256 KB per store. Errors come back
as `{ ok: false, error: 'value_too_large' | 'too_many_keys' | 'store_full' | … }`.

**Writes are rate-limited: one `set`/`delete`/`clear` per 100 ms per package.**
Reads, and saves of a value the store already holds, are not limited. A write that arrives inside another one's 100 ms answers
`{ ok: false, error: 'rate_limited' }` and **stores nothing** — so firing several
`set`s in the same tick keeps the first and silently loses the rest. If your
widget saves more than one key when something happens (a game saving progress
plus its stats, a settings panel saving several fields at once), queue them: one
write in flight at a time, spaced past the gate, and retry a `rate_limited` reply
instead of assuming it landed.

```js
// One write at a time, newest value per key wins, refusals retried.
const queue = new Map(); let busy = false, timer = 0;
function save(key, value) { queue.set(key, value); if (!busy && !timer) timer = setTimeout(drain, 0); }
async function drain() {
  timer = 0;
  const key = queue.keys().next().value; if (key === undefined) return;
  const value = queue.get(key); queue.delete(key);
  busy = true;
  const res = await storeSet(key, value);   // your bridge round-trip
  busy = false;
  if (!res.ok && !queue.has(key)) queue.set(key, value);   // bound the retries
  if (queue.size) timer = setTimeout(drain, 140);
}
```

**Always check `ok` on a write.** `store_result` is the only place the host can
tell you a save did not happen; a widget that ignores it will look like it saved
and come back empty on the next load.

**The same widget on two screens.** When a save changes a value, Xenon starts the
widget again on the person's other screens, so they read the new one: at most once
every 15 seconds, and a change that comes sooner waits its turn. Saving a value the
store already holds changes nothing: no disk write, no restart. A screen whose own
copy saved the same value does not restart either, so live state both copies keep,
such as a song's progress, leaves them alone; while both keep changing a key, neither
follows the other on it. Still, save what the person chose, not what a stream will
tell you again in a second, nor the time of your last refresh: a new value saved every
few seconds restarts the other screen every 15.

**Sharing across widgets.** Declare the same `"storageGroup": "my-set"` in
several packages and they read/write **one shared store** — the way a suite of
sibling widgets (say a Football set: live scores, standings, a club picker) keep
one list of followed teams. Without a group, each package's store is private to
it. The user sees the group in the permission dialog.

## Secrets & API keys

A published widget must ship **no** API keys, and the sandboxed frame should
never hold one in a variable an update could log. Declare `"secrets": true` and
you get a **write-only** vault: you can save a key and later use it, but you can
never read it back.

```js
// Store it once (e.g. from a settings field the user fills in):
window.parent.postMessage({ xenonSdk: 1, type: 'secret', id: 1, op: { op: 'set', name: 'apiKey', value: userInput } }, '*');
// Check/list without ever seeing the value:
window.parent.postMessage({ xenonSdk: 1, type: 'secret', id: 2, op: { op: 'names' } }, '*');
// { xenonSdk: 1, type: 'secret_result', id: 2, ok: true, names: ['apiKey'] }
```

Ops: `set` (`name`, `value`), `delete` (`name`), `names` (→ `names: [...]`),
`has` (`name` → `has: true|false`). There is deliberately **no `get`** — a read
never returns a value. Names match the key charset; ≤ 16 secrets, ≤ 4 KB each.

**Using a secret** — reference it with a `{{secret:NAME}}` placeholder anywhere
in a proxied `fetch`'s url, headers or body. The host substitutes the real value
server-side, just before the request leaves, so the key never travels through
your frame:

```js
window.parent.postMessage({ xenonSdk: 1, type: 'fetch', id: 7,
  url: 'https://api.football-data.org/v4/matches',
  headers: { 'X-Auth-Token': '{{secret:apiKey}}' }
}, '*');
// TheSportsDB-style key-in-path works too:
//   url: 'https://www.thesportsdb.com/api/v1/json/{{secret:apiKey}}/eventsnext.php?id=133604'
```

A placeholder for a secret you haven't stored fails the request
(`error: 'unknown_secret'`) — it's never sent literally. Substitution can never
move the request to a different host than the one you declared.

## Sound

Your widget **can** make sound, which surprises people who read "no network, no
storage, sandboxed" and assume otherwise. There is no grant for it and no bridge
message: it is ordinary web audio inside your frame, and the CSP allows it.

A clip you ship is an `.mp3`, `.ogg` or `.wav` file in your package, within the
usual 512 KB per file. Serving bundled clips needs Xenon 5.5.1: older versions
leave the file out at install, so treat a clip that does not play as normal.

Two ways, both needing nothing from the host:

```js
// 1. A bundled clip, or a data: URI.  media-src is 'self' data: blob:
const click = new Audio('click.mp3');   // shipped in your package
click.volume = 0.4;
click.play().catch(() => {});           // never let a rejection break your code

// 2. Synthesised — no asset to ship at all.
const ac = new (window.AudioContext || window.webkitAudioContext)();
const osc = ac.createOscillator(), gain = ac.createGain();
osc.frequency.value = 440;
gain.gain.setValueAtTime(0.05, ac.currentTime);
gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.15);
osc.connect(gain); gain.connect(ac.destination);
osc.start(); osc.stop(ac.currentTime + 0.2);
```

What you must respect:

- **A user gesture is required to start.** Autoplay policy applies inside your
  frame like anywhere else: the first sound has to come from a tap or click, and
  an `AudioContext` created earlier starts `suspended` (call `ac.resume()` from
  the tap). Sound that plays before the user has touched your widget will simply
  not play.
- **Default to silent, and offer a switch.** This dashboard lives on an
  always-on second screen next to someone who is usually doing something else.
  A widget that makes noise on arrival is a widget that gets uninstalled. Ship
  the toggle off, remember it in `storage`.
- **Go quiet when nobody is looking.** Stop sound on
  [`visibility`](#4c-visibility--host--widget) `false`.
- **Nothing is mixed for you.** Your audio is part of the browser's own output;
  it does not appear as a separate app in the `audio` stream and the user cannot
  set its level anywhere but inside your widget.

If instead you want to play the user's **installed sound packs**, that is a
different thing with a real grant: the `soundboard` action category and
`playSound` (see the action catalog). Use that for shared clips the user has
chosen; use the above for a widget's own feedback.

## Clipboard

Declare `"clipboard": true` and your widget may **ask** the host to copy text to
the system clipboard. It is deliberately not a silent write: your widget can never
put something on the clipboard on its own, and can never read the clipboard. Every
copy raises a small Xenon confirmation the user taps, so the copy is always a
visible, intentional action — the right shape for a password or a one-time code.

```js
// Ask to copy. `secret: true` masks the value in the confirmation (a password);
// `secret: false` shows it in full (a short-lived 2FA code you also want to read).
window.parent.postMessage({ xenonSdk: 1, type: 'clipboard', id: 1,
  text: 'S3cretPass!', label: 'GitHub password', secret: true }, '*');
// → { xenonSdk: 1, type: 'clipboard_result', id: 1, ok: true }
//   or { …, ok: false, error: 'declined' | 'rate_limited' | 'too_long' | 'bad_text' | 'not_allowed' }
```

- `text` is the value to copy (≤ 4096 chars). **Control characters are rejected**
  (`error: 'bad_text'`) rather than silently stripped — a scrubbed password is a
  wrong password you would not notice.
- `label` is a short, plain description shown in the confirmation ("GitHub
  password"). Display only; keep it under ~64 chars.
- `secret` (default `true`) decides whether the confirmation masks the value.
- You always get a `clipboard_result`. If the user dismisses or ignores the
  confirmation you get `ok: false, error: 'declined'` — the native clipboard
  promise would otherwise hang forever, so never assume success.
- Rate-limited to roughly one request per ~1.2s per tile (a copy needs a human
  tap anyway). `init` echoes your granted `clipboard` flag so you can render an
  honest copy affordance (or hide it) when the capability was declined.

Why the confirmation: a sandboxed iframe's tap propagates a live "user activation"
to the host for a few seconds, so a widget that copied on its own could rewrite
your clipboard off an unrelated tap. Tying every copy to a fresh host tap the user
reads removes that entirely.

## Asking the AI: `ai` (v5.0)

Declare `"ai": true` and your widget may ask a question to **the AI the user chose
for Bit**: Sparks when Bit runs on Sparks, otherwise their own key (OpenAI,
Anthropic, Gemini), their Ollama, or their Claude or ChatGPT plan. Your widget
never picks the provider, never sees a key and never learns which one answered.
If the user has no AI set up, switched Bit and the AI off, or chose Antigravity (which cannot
run with its own tools off, so it never gets a widget's question), you get `error: 'no_ai'`.

```js
window.parent.postMessage({ xenonSdk: 1, type: 'ai', id: 7,
  prompt: 'Give me one word that rhymes with "light".',
  system: 'Answer with a single lowercase word.', // optional
  maxTokens: 40,                                   // optional, 16 to 1024, default 400
  json: false }, '*');                             // optional: ask for a JSON answer
// → { xenonSdk: 1, type: 'ai_result', id: 7, ok: true, text: 'night', left: 49 }
//   or { …, ok: false, error: 'no_ai' | 'no_credits' | 'cap' | 'busy' | 'rate_limited'
//                             | 'too_long' | 'bad_prompt' | 'not_allowed' | 'failed' }

// With the helper (sdk-example/xenon-client.js):
const r = await xenon.ai('Summarise this headline in five words: ' + title, { maxTokens: 60 });
if (r.ok) line.textContent = r.text;
```

- **One question, one answer.** No tools, no history, no memory of earlier
  questions: the model sees only `system` and `prompt`. Send what it needs every time.
- `prompt` is required (≤ 8000 chars), `system` is optional (≤ 2000 chars). Text over
  the limit is refused with `too_long` rather than cut. Xenon puts a short fixed frame
  ahead of your `system` so every provider answers the same way: the answer only, plain
  text unless your instructions ask for JSON.
- `json: true` asks the provider for a JSON answer. `text` is still a string: parse it
  yourself, inside a `try`.
- The answer is at most 16000 characters. Render it with `textContent`, never
  `innerHTML`: it is text from a model, not markup you wrote.
- **One question at a time per widget** (`busy` while one is running), and a **daily
  number per widget** the user chooses in Settings → Bit → *Widget questions* (20, 50,
  100 or 200, default 50). `left` says how many your widget still has today; past it
  you get `cap` until midnight, local time. The count survives a restart. A question
  that reached the provider counts even if it failed; an empty Sparks balance does not.
- `no_credits`: Bit runs on Sparks and the balance is empty. Say so plainly and stop
  asking; the questions work again as soon as the user has Sparks.
- Every question can cost the user something (Sparks, the money of their key, their
  plan quota), so **ask when the person does something** (a tap, a new song, a new
  item), never on a timer. A widget that asks in a loop runs into its day in minutes.
- Answers can take a while on a local model or a plan: the helper waits up to three
  minutes. Show a quiet working state, and keep the previous answer on screen meanwhile.
- `init` echoes your granted `ai` flag, so you can hide the AI part of your widget
  when the user declined it.

## Dashboard accent

Declare `"accent": true` and your widget may tint the **whole dashboard's accent
colour** while it runs. This is the same runtime channel Xenon's album-art theme
uses, opened up for the sources Windows' media session never sees — a Plex or
Plexamp client, a console, a game overlay, anything your widget knows about and
the OS does not.

```js
// Tint everything from the artwork you just loaded.
window.parent.postMessage({ xenonSdk: 1, type: 'accent', hex: '#c94f2d' }, '*');

// Hand it back (playback stopped, nothing to theme from).
window.parent.postMessage({ xenonSdk: 1, type: 'accent', hex: null }, '*');
```

What it is, exactly:

- **The accent only.** Background, surfaces and text stay the user's. A widget
  cannot make the dashboard unreadable, by accident or otherwise.
- **Runtime only.** Nothing is written to settings. The user's saved theme is
  untouched and a reload restores it.
- **One owner.** The last widget to set a colour owns the tint. It is released
  automatically when that widget is removed, its package is suspended, safe mode
  is on, or the grant is withdrawn — so a widget that disappears can never leave
  the dashboard stuck on a colour with nothing on screen to explain it.
- **The user still has the switch.** Settings → *Tema dall'album* governs this
  too: with it off, your `accent` messages are accepted and do nothing. `init`
  echoes your granted `accent` flag, so check it before building UI around this.
- `hex` must be `#rrggbb`. Anything else — including `null` — releases the tint.

Tiles with a custom style follow the tint as well, so a themed tile and the
widget inside it stay in step with the rest of the dashboard.

## Map & radar tiles (`/sdk/tile/`)

A slippy map (Leaflet/MapLibre radar, weather overlays) needs many small image
tiles from a tile server. Base64-ing each one over the `fetch` bridge is too slow
for panning, so point the tile layer **straight at the same-origin tile proxy**,
which the widget CSP already allows (`img-src 'self'`, no relaxation):

```js
// init gives you your package id:
// { xenonSdk: 1, type: 'init', pkgId: 'weather-radar', … }
const tileUrl = (u) => `/sdk/tile/${pkgId}?u=${encodeURIComponent(u)}`;
L.tileLayer(tileUrl('https://tile.example.com/{z}/{x}/{y}.png'), { … });
// (build the concrete tile URL first, then wrap it — or template {z}/{x}/{y}
//  through the encoder in your layer.)
```

**Centre it where the user is.** Request the `weather` stream and centre the map
on its `lat` / `lon`: the place the user set for their weather, so a radar shows
their rain on any dashboard. Keep a place of your own only as the fallback for
the moment before the weather arrives, or a dashboard where `lat` is `null`.

The tile host must be in your manifest `hosts` (and granted), exactly like the
fetch proxy — same allowlist, same SSRF guard (loopback/link-local unreachable),
same 1 MB size cap. Responses are **images only**, cached briefly (a bounded LRU)
so panning back doesn't re-hit the origin, and rate-limited per package. Bundle
the map library itself (Leaflet's JS/CSS/marker images) in your package as usual.

## Artwork that stays cached (`/sdk/asset/`) (v4.11.8)

Album covers, game art, video thumbnails — images that are the same next week
and are worth not fetching again. Same shape as the tile proxy above, and the
same door: declared host, granted host, SSRF guard, 1 MB cap, images only. The
one difference is where the answer is kept.

```js
const assetUrl = (u) => `/sdk/asset/${pkgId}?u=${encodeURIComponent(u)}`;
img.src = assetUrl(track.albumArtUrl);
```

**Use `/sdk/asset/` when the image does not change, `/sdk/tile/` when it does.**
Tiles are held in a small memory cache for minutes, because a radar frame is
stale almost immediately and worthless tomorrow. Assets are written to disk and
survive a restart, because a cover is not.

**Do not put images in your store.** A store value caps at 16 KB and the whole
store at 256 KB, so base64 artwork does not fit, and this exists so it never has
to. The `<img>` is same-origin, so nothing crosses the bridge at all.

What the cache guarantees, and what it does not:

- **It is bounded, and it forgets.** Per widget and in total, oldest-used first,
  with the files actually deleted. Your artwork can disappear at any time — it is
  a cache, not storage. Ask again and it comes back.
- **Seven days, then re-fetched.** An image can change behind an unchanged URL,
  and a month of showing the old one is too long to be wrong.
- **A failure is remembered for an hour**, so a render loop does not re-ask a
  dead URL every frame. Handle `onerror` and draw a placeholder.
- **It is per widget.** Two widgets caching the same URL each keep their own
  copy; neither can see the other's.
- **Misses are rate-limited** (a miss costs a download and a file). Cache hits
  never are, so painting from cache is always free. A burst of new images can
  return 429 — retry later rather than looping.

Requested by a widget author caching Steam, Spotify and YouTube artwork, who had
already hit the store ceiling doing it by hand.

## Ambient scenes (`surface: "ambient"`)

Declare `"surface": "ambient"` in the manifest and your package becomes an
**Ambient scene** — a fullscreen screensaver the user picks in
Settings → Ambient / Screensaver instead of placing it as a tile. Everything
else stays identical: same folder shape, same sandbox and CSP, same bridge,
same permission dialog (shown when the user selects your scene), same
distribution (Export/Import, access-code locking, bundles — scenes travel in a
bundle's `widgets` array and export standalone as the `ambient` preset kind).

Scene-specific notes:

- **You render the whole viewport** (landscape, watched from arm's length —
  design big, calm and dim; near-black backgrounds are kind to the always-on
  display). No scrolling; `overflow: hidden`.
- **The host draws an exit ✕ over your top-right corner** (~20 px inset) and
  closes on Escape — keep that corner clear.
- **Taps reach your page, except the first one after an idle start.** When
  the user opened the scene (topbar button, AI command), every tap reaches
  your page, so tappable controls work. When the idle timer opened it, it is a
  screensaver: the first tap or key press closes it and never reaches your
  page. Show everything at a glance and treat controls as extras.
- **The clock is yours**: use `Date` in-frame (no stream needed). Live data
  (media, `weather`, system, …) arrives over the granted streams exactly like a
  tile, including the initial replay on `hello`.
- **Pause yourself when hidden**: gate your `requestAnimationFrame` loop on
  `document.hidden` — the scene may open right after long idle, and the mode
  is suppressed during games automatically.

### What can be touched on an Ambient screen

An Ambient screen is for looking at. On a canvas scene (the kind Xenon Maker
builds) every element is read-only except these four, and each one only while
its `controls` option is on:

| Element | `controls` default | A tap does |
|---|---|---|
| `media` (music) | off | previous, play or pause, next |
| `tasks` | off | ticks the task; with finished tasks shown, brings one back |
| `notifications` | on | shows a hidden notification; the next tap clears it from this screen (the feed and the tile keep it) |
| `volume` | on | down and up by the element's `step` (1 to 20, default 5); the value mutes and unmutes |

`notifications` also takes `count` (1 to 6, default 3) and `body` (show the
text, default on), and follows the user's "Hide content until tapped" setting.
These controls work on a screensaver the idle timer opened too: a tap on one
does its job and the scene stays, a tap anywhere else closes it. An SDK widget
placed on a canvas scene, like an SDK scene, gets taps only when the scene was
opened by hand.

### Canvas scene options

A canvas scene can be changed after it is installed: Settings → Ambient → My
scenes → **Edit** opens it full screen to move, resize, add, layer and delete
elements (built-in ones and installed widgets) and to change every option
below. New scenes are made in Xenon Maker or imported as codes.

All of these are optional and still `schema: 1`; a scene that leaves them out
looks exactly as before, and an older Xenon ignores what it does not know.

| Where | Field | Values |
|---|---|---|
| scene | `pages` | `{ count: 2-6, every: 5-3600 s (30), transition: "fade" \| "slide" \| "none" }`, a slideshow |
| `bg` | `type` | adds `"wallpaper"`: the user's own dashboard picture or video, `color`/`grad` when they have none |
| `bg` | `motion` | `"drift"` \| `"zoom"` \| `"pan"`, a slow move of the background |
| any gradient | `stops`, `kind` | 2 to 5 `{ color, at: 0-100 }`; `kind: "radial"` |
| element | `opacity`, `scale` | 0-100; 50-300 (% text size of the data elements) |
| element | `page` | the page it shows on (all pages when left out) |
| element | `anim` | `{ in, loop, speed: 0.25-4, delay: 0-10 s }`; `in`: `fade` `rise` `drop` `zoom` `pop` `slide-left` `slide-right`; `loop`: `float` `breathe` `pulse` `sway` `drift` `spin` `blink` |
| element | `show` | `{ from, to }` minutes after midnight (wraps past midnight), `days`: 0 (Sunday) to 6 |
| `clock` | `style`, `ampm`, `blink`, `weight`, `marks`, `align` | `digital` \| `stacked` \| `analog` |
| `date` | `variant`, `uppercase`, `align` | adds `long` and `day` |
| `weather` | `icon`, `cond`, `place`, `layout`, `align` | `layout`: `stack` \| `row` |
| `media` | `artist`, `layout` | `row` \| `stack` |
| `agenda` | `time` | show event times |
| `system` | `style` | `text` \| `bars` \| `rings` |
| `network` | `show`, `align` | `both` \| `down` \| `up` |
| `text` | `valign`, `spacing`, `lineHeight`, `glow` | -10-50 (hundredths of an em), 80-250 %, 0-40 px |
| `image` | `grayscale`, `focusX`, `focusY` | 0-100 |
| `shape` | `kind`, `blur` | adds `pill` and `ring`; `blur` 0-80 px for soft glows |

Entrances, loops and background motion never play under reduced motion, game
mode, performance mode, a low-power GPU or while the scene is being edited.

## Versioning

`api: 1` is the contract described here. Breaking changes will ship as `api: 2`
with a migration window; hosts reject manifests whose `api` they don't support,
so your widget never half-works.

## Distribution

A widget is just a folder — zip it and share it (the preset/community channels
work fine). Users install by unzipping into `server/data/widgets/`. Remind them
they'll be shown your requested permissions on first add.

### Shared as a code (standalone widget or inside a "package")

Your widget can be shared as a portable code/file two ways: on its own via
**Settings → Appearance → Share & Import → Export widget**, or bundled with a
theme and page layouts in a **Xenon package** (**Export package**). Either way,
on the sender's side the widget is read through `GET /sdk/export/<id>`, and on the
recipient's side it is written through `POST /sdk/install`, which re-runs the
**exact same validation as a folder scan** — the manifest is rebuilt, every file
path and extension is re-checked, and size/count caps are enforced *before a
single byte is written*. Importing a shared widget **never** auto-grants
anything: it stays hidden and reaches no stream, action or host until the user
enables the Community-widgets switch and approves its permissions, just like a
manual install. The recipient can also protect the shared code with access codes
(encrypted locally). Nothing about authoring changes — sharing is only a
transport.

## Security model (for the curious)

- The iframe is sandboxed without `allow-same-origin`, so the document has an
  opaque origin and cannot use the dashboard's origin or storage.
- Every asset response carries
  `Content-Security-Policy: … connect-src 'none'; sandbox allow-scripts`, so
  even opening the widget URL directly in a browser keeps it sandboxed and
  offline.
- Manifest fields are re-validated server-side (unknown keys, streams and
  actions are dropped); asset paths are allowlisted per segment and extension.
- The host forwards only granted streams and dispatches only granted action
  categories; every action re-validates in `server/actions/registry.js`.
- All network goes through the host-mediated proxy: the manifest host allowlist
  is the authority, loopback/link-local is unreachable even via DNS rebinding,
  redirects aren't followed, and request/response sizes are bounded. The widget
  itself never gets a network primitive.
- Webhook events only enter from loopback (like every Xenon route), only on
  hook ids the manifest declares, and only reach widgets the user granted them
  to. Deck macro steps and published states are rebuilt/validated on both the
  manifest boundary and every use.
