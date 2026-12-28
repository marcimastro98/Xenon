import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const ra = require('../paired/remote-access.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ── The allowlist ────────────────────────────────────────────────────────────

// A paired device IS the dashboard. The first version of this door was far
// narrower — read-only plus media/audio/mic — and it produced a tablet that drew
// the whole dashboard and then refused almost every control on it. These are the
// controls that make it a second screen rather than a photograph of one.
test('a paired device gets the dashboard, not a view of it', () => {
  const allowed = [
    ['/', 'GET'], ['/sse', 'GET'], ['/status', 'GET'], ['/system', 'GET'],
    ['/js/main.js', 'GET'], ['/styles/global.css', 'GET'],
    ['/vendor/gridstack.js', 'GET'], ['/shared/src/constants.js', 'GET'],
    ['/public/images/logo/logo-mark.png', 'GET'], ['/uploads/background-1.png', 'GET'],
    ['/sdk/widget/pkg/index.html', 'GET'], ['/icon-pack/set/a.png', 'GET'],
    // The controls
    ['/toggle', 'POST'], ['/volume/set', 'POST'], ['/speaker/mute', 'POST'],
    ['/media/playpause', 'POST'], ['/media/next', 'POST'],
    ['/notes/list', 'POST'], ['/tasks', 'POST'], ['/api/timers', 'POST'],
    ['/api/timers/abc', 'DELETE'], ['/api/timers/abc', 'PATCH'],
    // The things the narrow version refused, which are the whole point
    ['/actions/run', 'POST'],            // a Deck key really fires on the PC
    ['/deck-config', 'POST'],            // the Deck can be edited from here
    ['/settings', 'POST'],               // and so can the settings
    ['/windows', 'GET'], ['/windows/focus', 'POST'], ['/windows/launch', 'POST'],
    ['/search', 'GET'], ['/search/open', 'POST'],
    ['/api/ai', 'POST'], ['/api/tts', 'POST'], ['/api/transcribe', 'POST'],
    ['/api/screenshot', 'POST'],
    ['/sdk/install', 'POST'], ['/sdk/fetch', 'POST'],
    ['/disk/overview', 'GET'], ['/disk/scan', 'POST'],
    ['/background', 'POST'], ['/font', 'POST'],
    ['/api/community/catalog', 'POST'], ['/icon-pack', 'POST'],
    ['/deck/app-icon', 'GET'], ['/deck/popup/open', 'POST'],
    // The gallery: a phone looks at the captures and downloads them, and makes
    // new copies (trim, export, transcript); the original is never touched.
    ['/captures', 'GET'], ['/captures/thumb', 'GET'], ['/captures/file', 'GET'],
    ['/captures/trim', 'POST'], ['/captures/clips', 'POST'], ['/captures/export', 'POST'], ['/captures/export-cancel', 'POST'],
    ['/captures/transcribe', 'POST'], ['/captures/transcript', 'GET'],
  ];
  for (const [p, m] of allowed) {
    assert.equal(ra.remotePathAllowed(p, m), true, m + ' ' + p + ' must be allowed');
  }
});

// The deny list is short and every entry has the same reason: it needs a person
// standing at the PC. Anything that grows this list should be able to say that
// sentence about itself.
test('only what needs a person at the PC is refused', () => {
  const denied = [
    ['/system/enable-sensors', 'POST'],  // raises a UAC prompt nobody is at
    ['/update/prepare', 'POST'],         // swaps files and restarts the server
    ['/update/apply', 'POST'],
    ['/api/native/install', 'POST'],     // installers: download, then place an exe
    ['/api/gamemode/install-presentmon', 'POST'],
    ['/api/lighting/sdk-install', 'POST'],
    ['/api/ai-local/whisper-install', 'POST'],
    ['/embedded-browser/adblock/install', 'POST'],
    ['/remote/install', 'POST'],
    ['/second-screen/install', 'POST'],
    ['/second-screen/create-display', 'POST'],
    ['/api/claude/event', 'POST'],       // Claude Code's own token-gated ingest
    ['/api/claude/permission', 'POST'],
    ['/api/codex/event', 'POST'],        // the same for OpenAI Codex (codex-hook.js)
    ['/api/codex/permission', 'POST'],
    // …plus the pairing admin, which is loopback-only by being denied here: a
    // phone must not enrol another phone or revoke the device that kicks it off.
    ['/api/remote-access/status', 'GET'],
    ['/api/remote-access/enable', 'POST'],
    ['/api/remote-access/pair', 'POST'],
    ['/api/remote-access/revoke', 'POST'],
    ['/api/remote-access/revoke-all', 'POST'],
    // …and the transfer settings, which name a folder on the PC.
    ['/api/transfer/settings', 'POST'],
    ['/api/transfer/settings', 'GET'],
    // …and every GET that writes (see the dedicated test below).
    ['/toggle', 'GET'], ['/media/next', 'GET'], ['/notes', 'GET'],
    // …and the drawing sheet laid over this PC's screen, with its state.
    ['/draw', 'GET'], ['/screen-draw', 'GET'],
    ['/edit-screen', 'GET'],
  ];
  for (const [p, m] of denied) {
    assert.equal(ra.remotePathAllowed(p, m), false, m + ' ' + p + ' must be refused');
  }
  // Sending and receiving files IS the feature, so everything except the
  // folder-naming endpoint stays reachable from a paired device.
  for (const [p, m] of [['/api/transfer/upload', 'POST'], ['/api/transfer/open', 'POST'],
    ['/api/transfer/reveal', 'POST'], ['/api/transfer/delete', 'POST'],
    ['/api/transfer/list', 'GET'], ['/api/transfer/file', 'GET'],
    ['/api/transfer/file', 'HEAD'], ['/api/transfer/thumb', 'GET']]) {
    assert.equal(ra.remotePathAllowed(p, m), true,
      m + ' ' + p + ' must stay reachable — a phone that cannot send files has no feature');
  }
  // …and the download must NOT be a GET mutator, or tapping Download on the
  // phone refuses the very request it exists to serve.
  assert.equal(ra.remotePathAllowed('/api/transfer/upload', 'GET'), false,
    'the upload must be POST-only: a GET is what a top-level navigation looks like');

  // Redeem stays reachable — it is how a device becomes paired at all.
  assert.equal(ra.remotePathAllowed('/api/remote-access/redeem', 'POST'), true);
  assert.equal(ra.remotePathAllowed('/api/remote-access/whoami', 'GET'), true);
});

test('junk, traversal and exotic methods are refused', () => {
  for (const p of ['', 'js/main.js', null, undefined, 42, '/js/../server.js', '/../settings']) {
    assert.equal(ra.remotePathAllowed(p, 'GET'), false, String(p));
  }
  assert.equal(ra.remotePathAllowed('/status', 'PUT'), false);
  assert.equal(ra.remotePathAllowed('/status', 'TRACE'), false);
  assert.equal(ra.remotePathAllowed('/status', ''), false);
});

// THE contract test, inverted along with the model. Listing everything a paired
// device CAN reach is no longer meaningful — it is nearly the whole server, and
// that is the intent. What must stay reviewed is the other side: the exact set
// of real routes it cannot. A route that quietly joins this list (or drops off
// it) fails here instead of changing the product silently.
test("a phone reads Bit's inbox by GET and changes it by POST only", () => {
  assert.equal(ra.remotePathAllowed('/bit/messages', 'GET'), true);
  for (const p of ['/bit/messages/file', '/bit/messages/import', '/bit/messages/shown', '/bit/messages/read']) {
    assert.equal(ra.remotePathAllowed(p, 'GET'), false, p);
    assert.equal(ra.remotePathAllowed(p, 'POST'), true, p);
  }
});

test('the refused surface matches an explicit, reviewed list', () => {
  const src = engineSource();
  const routes = new Set();
  const re = /reqPath === '([^']+)' && req\.method === '([A-Z]+)'/g;
  let m;
  while ((m = re.exec(src))) routes.add(m[2] + ' ' + m[1]);
  assert.ok(routes.size > 200, 'route extraction broke: found only ' + routes.size);

  const refused = [...routes]
    .filter((r) => { const [meth, p] = r.split(' '); return !ra.remotePathAllowed(p, meth); })
    .sort();

  assert.deepEqual(refused, [
    // The hardware scan saves in the settings: the page asks it by POST.
    'GET /api/ai-local/scan',
    // The Claude Code mod /xenon check, token-gated like the ingest below.
    'GET /api/claude/mod',
    // Pairing admin — loopback-only so a phone cannot enrol another phone or
    // revoke the device that would kick it off.
    'GET /api/remote-access/status',
    // File transfer settings, both methods. Everything ELSE about transfers is
    // open to a paired device on purpose — sending a photo from the phone in
    // your hand to the PC in the next room is the entire feature — but this
    // endpoint names the FOLDER on that PC where every future arrival lands,
    // and its GET answers with that path. A device that could set it could aim
    // arrivals at the app's own directory or at the user's Documents; a device
    // that could read it learns a path it has no use for. The folder is chosen
    // at the PC with the picker, the Slideshow folder-source shape. (The POST
    // is further down: this list is sorted.)
    'GET /api/transfer/settings',
    // The backup file holds private calendar links, Deck webhooks and notes.
    'GET /backup/export',
    // The recordings folder on this PC is in the answer; the phone reads the
    // other options from the settings blob, where the folder is blanked.
    'GET /capture/settings',
    // The drawing sheet (macOS, Linux) lays over this PC's screen.
    // A key placed on the PC's screen: what it does, and pressing it, stay at the PC.
    'GET /deck/press',
    'GET /draw',
    // The Xenon menu over this PC's screen, and whether it is open: a phone opens
    // the same menu as a panel (GET /xenon-menu stays reachable).
    'GET /menu',
    // The GET that SAVES the whole notes store (the iCUE ?save= shape). Reading
    // notes goes through /notes/list, which is allowed.
    'GET /notes',
    // The desktop scene (wallpaper, screensaver) draws on this PC's screens.
    'GET /scene',
    // The on-screen alerts window draws on this PC's screen only.
    'GET /screen-alerts',
    // Whether that sheet is open: only the PC's own pages need it.
    'GET /screen-draw',
    'GET /screen-menu',
    // The hidden Store widget host of "widgets only": a phone would run every
    // widget's Deck actions a second time.
    'GET /sdk-service',
    // The hidden "widgets only" page belongs to the app's own window on this
    // PC; a phone has nothing to drive.
    'GET /shell-driver',
    // Whether the PC opens the dashboard in its browser when its user signs in:
    // asked and answered at the PC, where the tab opens. (The POST is further
    // down: this list is sorted.)
    'GET /startup/auto-open',
    // The channel's RTMP stream key. It is the one credential the dashboard is
    // asked to put on screen, and whoever reads it can broadcast to the user's
    // channel — so it stays on the PC rather than crossing the LAN in the clear.
    'GET /stream/youtube/streamkey',
    // PC Control's approved command: a phone that could reach it could also
    // ask for the command. Set up and approved at the PC (remote-actions.js).
    'POST /ai/pc-run',
    // Installers: each downloads something and puts it where it will be run.
    'POST /api/ai-local/whisper-install',
    // Claude Code's own ingest, posted by the `claude` process against a token
    // minted on the PC. Nothing in the dashboard calls these.
    'POST /api/claude/event',
    // Widens where Claude Code may start work on this PC: decided at the PC.
    'POST /api/claude/folder',
    // The Claude Code mod feed, posted by the claude process like /event.
    'POST /api/claude/mod',
    // The mod asking for a tile message: the answer IS the message text.
    'POST /api/claude/mod/inbox',
    'POST /api/claude/mod/permission',
    'POST /api/claude/permission',
    // Same family, and the sharper case for refusing them: /question returns
    // text that is put in front of the model, and /turn-end can tell a session
    // to keep going. Both are answered by the hub itself against the bridge
    // token — a paired device asking for them is a forged session, not a
    // feature. What the phone DOES get is /api/claude/answer and /reply, which
    // are the same actions taken by a person the hub has already authenticated.
    'POST /api/claude/question',
    // A new run: any prompt, and then a phone could approve its own commands.
    // Answering a card of a run started at the PC stays open.
    'POST /api/claude/run',
    'POST /api/claude/turn-end',
    // The OpenAI Codex twins: posted by codex-hook.js, which Codex runs, against
    // a token minted on the PC. A phone answers a Codex card through
    // /api/codex/decide, like any other dashboard.
    'POST /api/codex/event',
    'POST /api/codex/permission',
    // Paying, and below replacing what the PC pays with: Sparks are money.
    'POST /api/community/buy',
    // Forgetting the PC's saved Sparks code, same reason as the pass below.
    'POST /api/community/sparks/forget',
    'POST /api/community/sparks/save',
    // Forgetting the PC's saved pass: the phone cannot type it back.
    'POST /api/community/supporter/forget',
    'POST /api/community/supporter/save',
    // Dev cleanup: compaction raises a UAC prompt on the PC, and the unlock
    // spends one of the supporter pass's three device slots. Both are decided
    // by whoever sits at the PC; pruning and the overview stay open.
    'POST /api/devclean/compact',
    'POST /api/features/devclean/unlock',
    // Same supporter-slot decision, for the Lyrics widget.
    'POST /api/features/lyrics/unlock',
    'POST /api/gamemode/install-presentmon',
    'POST /api/lighting/sdk-install',
    'POST /api/native/install',
    // Performance Mode with no dashboard: the driver page and the on-screen
    // alerts window of THIS PC talk through these. A phone posting here would
    // answer a card it cannot see, or overwrite the session's saved power plan.
    'POST /api/performance/screen',
    'POST /api/performance/state',
    // Dialling. The phonebook, the call log and the live call state stay open
    // to a paired device — that is the dashboard being the dashboard — but the
    // call itself is placed where its audio comes out, which is the PC. A dial
    // button on a tablet in another room would start a call the user can
    // neither hear nor hang up, and it is the one action here that costs money
    // per use.
    'POST /api/phone/dial',
    // Sending a message. Reading them stays open to a paired device; sending
    // one goes out under the user's number to somebody else and cannot be
    // recalled, which is the same class as dialling.
    'POST /api/phone/send',
    'POST /api/remote-access/enable',
    // The T2 opt-in belongs to the pairing admin for the same reason as the
    // rest of it: a paired device must not be able to change the doors. Turning
    // HTTPS off from a phone would be a device deciding how other devices reach
    // the PC, and turning it ON needs someone reading the reason it did not.
    'POST /api/remote-access/https',
    // The guided setup installs software with an elevation prompt and opens a
    // browser sign-in — both of which happen at the PC and need someone there.
    'POST /api/remote-access/https/setup',
    'POST /api/remote-access/pair',
    'POST /api/remote-access/pair/cancel',
    'POST /api/remote-access/rename',
    'POST /api/remote-access/revoke',
    'POST /api/remote-access/revoke-all',
    // The other half of the transfer settings pair above: the only writer of
    // the folder arrivals land in.
    'POST /api/transfer/settings',
    // The same folder from the system dialog, which opens on the PC.
    'POST /api/transfer/settings/pick',
    // The Vitals state saved from a widget on the PC's screen; a phone saves through /settings.
    'POST /api/vitals/state',
    // Installs Xenon Helper from Settings: downloads an exe the server then
    // runs. Same class as the other installers, and done at the PC.
    'POST /audio/levels/install-helper',
    // A backup replaces the Deck, the settings and the stores at once, past every
    // per-route rule a phone is held to. Restored at the PC.
    'POST /backup/import',
    // Recording options and the folder dialog: both act on this PC's disk,
    // and the dialog opens on the PC, where only someone at it can answer.
    'POST /capture/settings',
    'POST /capture/settings/pick',
    // The gallery acts on files on the PC (delete, clipboard, show in folder);
    // a paired device looks, downloads and makes new copies.
    'POST /captures/copy',
    'POST /captures/delete',
    'POST /captures/reveal',
    // The screenshot editor: private spots read on the PC and the edited copy
    // written there.
    'POST /captures/save',
    // "To phone": the PC sends a capture; the phone downloads it directly.
    'POST /captures/send',
    'POST /captures/spots',
    // A Deck shortcut's sound/AI/mixer step is for a dashboard on the PC.
    'POST /deck/client-step',
    'POST /deck/press',
    'POST /deck/shortcut-claim',
    'POST /embedded-browser/adblock/install',
    // The shell says which virtual desktop is shown; a phone would switch pages.
    'POST /layers/desk',
    // The native shell's report of what it draws (widget layers, monitors). A
    // phone is not that shell, and a report from one would offer the AI
    // placements nothing on the PC will draw.
    'POST /layers/host',
    // The other end of a shortcut set in the desktop's settings: it runs a Deck key's
    // steps without the rules a phone's Deck is held to.
    'POST /pages/hotkey-press',
    // Remote desktop (Sunshine): pairing it hands a device the whole screen
    // and keyboard, so none of it is set up from a phone.
    'POST /remote/enable',
    'POST /remote/install',
    'POST /remote/ondemand',
    'POST /remote/pin',
    'POST /remote/sunshine/configure',
    // The Tailscale sign-in: whoever opens its link puts the PC on their own network.
    'POST /remote/tailscale/login',
    'POST /remote/unblock',
    // Opening or closing the menu over the PC's screen is the PC's own gesture.
    'POST /screen-menu',
    // Allow pressed on a widget on the PC's screen; a phone approves through /settings.
    'POST /sdk/grant',
    // The other end of the search shortcut set in the desktop's settings: it opens a window on the PC.
    'POST /search/hotkey-press',
    'POST /second-screen/create-display',
    'POST /second-screen/install',
    'POST /second-screen/remove-display',
    // A tile's choices saved from a widget on the PC's screen; a phone saves through /settings.
    'POST /settings/tile',
    // Asks for a browser tab on the PC at every sign-in. A phone that could ask
    // would open it on a screen it is not looking at.
    'POST /startup/auto-open',
    // Raises a UAC prompt on a PC nobody is standing at.
    'POST /system/enable-sensors',
    // The updater swaps files and restarts the server under the connection
    // making the request.
    'POST /tiles/play-claim',
    'POST /update/apply',
    'POST /update/prepare',
  ]);
});

// ── The gate, end to end ─────────────────────────────────────────────────────

// A request from a paired phone loading the dashboard: everything correct.
const GOOD = {
  enabled: true,
  host: '192.168.1.42:3030',
  origin: 'http://192.168.1.42:3030',
  fetchSite: 'same-origin',
  fetchMode: 'cors',
  method: 'GET',
  pathname: '/status',
  hasDevice: true,
  addresses: ['192.168.1.42'],
  port: 3030,
};
const gate = (over) => ra.gateDecision(Object.assign({}, GOOD, over || {}));

test('a correct request from a paired device passes', () => {
  assert.equal(gate(), 'ok');
  assert.equal(gate({ pathname: '/', fetchSite: 'none', fetchMode: 'navigate' }), 'ok');
});

// The feature is off by default, and "off" must be indistinguishable from a
// build that never had it — otherwise the switch advertises itself.
test('while disabled every single request is the plain old 403', () => {
  for (const over of [{}, { pathname: '/pair', hasDevice: false }, { pathname: '/sse' },
    { pathname: '/api/remote-access/redeem', method: 'POST', hasDevice: false }]) {
    assert.equal(gate(Object.assign({ enabled: false }, over)), 'forbidden');
  }
});

// THE ordering test. Each check must lose to the one before it, or a later
// check's success could paper over an earlier failure — a valid token must not
// rescue a rebound Host, and being on the allowlist must not rescue a
// cross-site request.
test('an earlier layer always beats a later one', () => {
  // A perfect token cannot rescue a Host we do not own…
  assert.equal(gate({ host: 'evil.example:3030', origin: 'http://evil.example:3030' }), 'forbidden');
  // …nor can it rescue a foreign Origin…
  assert.equal(gate({ origin: 'http://evil.example' }), 'bad_origin');
  // …nor a cross-site request…
  assert.equal(gate({ fetchSite: 'cross-site' }), 'bad_fetch_site');
  // …nor a path that is not allowlisted.
  assert.equal(gate({ pathname: '/update/apply', method: 'POST' }), 'remote_denied');
  // And a bad Host beats a bad Origin, which beats a bad site, which beats the
  // allowlist: the FIRST failure is the one reported.
  assert.equal(gate({ host: 'evil:3030', origin: 'null', fetchSite: 'cross-site', pathname: '/update/apply' }), 'forbidden');
  assert.equal(gate({ origin: 'null', fetchSite: 'cross-site', pathname: '/update/apply' }), 'bad_origin');
  assert.equal(gate({ fetchSite: 'cross-site', pathname: '/update/apply' }), 'bad_fetch_site');
});

// An ABSENT Sec-Fetch-Site must pass. This is the header's whole story on this
// transport: browsers append Sec-Fetch-* only to potentially trustworthy URLs,
// so plain HTTP to a LAN address carries none of them — verified against a real
// echo server (a navigation, a same-origin fetch() and a favicon request to
// http://192.168.1.3:8321 arrived with no Sec-Fetch-Site, no Sec-Fetch-Mode and
// no Origin; the same page on http://127.0.0.1:8321 carried all of them).
// Requiring it, as the first version did, refused 100% of real traffic: a
// paired iPhone could not load the dashboard at all, only the refusal page.
test('an absent Sec-Fetch-Site passes — it never arrives on this transport', () => {
  assert.equal(gate({ fetchSite: '', fetchMode: '' }), 'ok');
  assert.equal(gate({ fetchSite: undefined, fetchMode: undefined }), 'ok');
  // …including the shape a QR scan produces: a top-level navigation with no
  // fetch-metadata at all.
  assert.equal(gate({ pathname: '/pair', hasDevice: false, fetchSite: undefined, fetchMode: undefined }), 'pre_auth');
  assert.equal(gate({ pathname: '/', fetchSite: undefined, fetchMode: undefined }), 'ok');
});

// Still enforced when it IS present — which is the T2 (HTTPS) case, where the
// header comes back. Absent means "this transport cannot say", not "trust me".
test('a Sec-Fetch-Site that IS present must still say same-origin', () => {
  assert.equal(gate({ fetchSite: 'cross-site' }), 'bad_fetch_site');
  assert.equal(gate({ fetchSite: 'same-site' }), 'bad_fetch_site');
  assert.equal(gate({ fetchSite: 'none', fetchMode: 'cors' }), 'bad_fetch_site', 'only navigations may be `none`');
  assert.equal(gate({ fetchSite: 'none', fetchMode: 'navigate' }), 'ok');
  assert.equal(gate({ fetchSite: 'same-origin' }), 'ok');
  assert.equal(gate({ fetchSite: 'SAME-ORIGIN' }), 'ok', 'header case is not significant');
});

// THE rule that replaces the layer Fetch Metadata cannot provide here. A
// top-level navigation is the one shape that carries neither an Origin nor a
// cross-site marker, and it is always a GET — so as long as no GET on this door
// mutates anything, a page on another port of the same LAN address cannot use a
// navigation to change state. server.js's own CSRF_MUTATION_PATHS is the
// authoritative list of "GET that mutates", so read it from the source.
test('no GET reachable from a paired device can mutate anything', () => {
  const src = engineSource();
  const block = src.slice(src.indexOf('const CSRF_MUTATION_PATHS = new Set(['));
  const list = block.slice(0, block.indexOf(']);'));
  const paths = [...list.matchAll(/'(\/[^']*)'/g)].map((m) => m[1]);
  assert.ok(paths.length > 30, 'CSRF_MUTATION_PATHS extraction broke: ' + paths.length);
  // CSRF_MUTATION_PATHS answers a slightly wider question than this door needs:
  // it also lists reads whose only side effect is OUTBOUND (a catalog cache miss
  // that fetches, a screenshot that photographs). Those change nothing on the PC
  // and the dashboard needs them, so they are named back in — see
  // GET_READ_EXCEPTIONS. Everything else in the list must be refused.
  let checked = 0;
  for (const p of paths) {
    if (ra.GET_READ_EXCEPTIONS.has(p)) continue;
    checked++;
    assert.equal(ra.remotePathAllowed(p, 'GET'), false,
      'GET ' + p + ' changes state and must not be reachable from a paired device');
    assert.equal(ra.remotePathAllowed(p, 'HEAD'), false, 'HEAD ' + p);
  }
  assert.ok(checked > 25, 'almost everything was excepted away: ' + checked);
  // Every exception must actually BE in the list it excepts from, or it is a
  // stale name quietly doing nothing.
  for (const p of ra.GET_READ_EXCEPTIONS) {
    assert.ok(paths.includes(p), p + ' is not in CSRF_MUTATION_PATHS — stale exception');
  }
  // The controls the phone DOES need still work — as POSTs, which a navigation
  // can never be. (The dashboard's own client already POSTs all of these.)
  for (const p of ['/toggle', '/volume/set', '/speaker/mute', '/media/playpause', '/mic/volume']) {
    assert.equal(ra.remotePathAllowed(p, 'POST'), true, 'POST ' + p + ' must still work');
  }
});

// The hardware scan for local models answers a GET and saves what it found in
// the settings, so a page on another site must not be able to start it.
test('the hardware scan for local models is on the list of GETs that change something', () => {
  const src = engineSource();
  const block = src.slice(src.indexOf('const CSRF_MUTATION_PATHS = new Set(['));
  const list = block.slice(0, block.indexOf(']);'));
  assert.ok(list.includes("'/api/ai-local/scan'"), 'the engine list does not name the scan');
  assert.ok(ra.DEFAULT_GET_MUTATORS.has('/api/ai-local/scan'), 'the fallback list does not name the scan');
  assert.equal(ra.remotePathAllowed('/api/ai-local/scan', 'GET'), false);
  // The page still reaches it, by POST, from the PC and from a paired device.
  assert.equal(ra.remotePathAllowed('/api/ai-local/scan', 'POST'), true);
  const routes = readFileSync(new URL('../ai/routes.js', import.meta.url), 'utf8');
  assert.ok(routes.includes("branches['POST /api/ai-local/scan'] = branches['GET /api/ai-local/scan'];"), 'no POST spelling of the scan');
  const page = readFileSync(new URL('../js/settings/ai-local.js', import.meta.url), 'utf8');
  assert.ok(page.includes("fetch('/api/ai-local/scan', { method: 'POST' })"), 'the page does not ask by POST');
});

test('an unpaired device reaches exactly two paths, and is sent to pair from the root', () => {
  const un = { hasDevice: false, fetchSite: 'none', fetchMode: 'navigate' };
  assert.equal(gate(Object.assign({ pathname: '/pair' }, un)), 'pre_auth');
  assert.equal(gate(Object.assign({ pathname: '/api/remote-access/redeem', method: 'POST', fetchSite: 'same-origin', fetchMode: 'cors' }, { hasDevice: false })), 'pre_auth');
  assert.equal(gate(Object.assign({ pathname: '/' }, un)), 'redirect_pair');
  // Everything else it could name is refused, allowlisted or not.
  for (const p of ['/status', '/sse', '/settings', '/js/main.js', '/notes/list']) {
    assert.equal(gate(Object.assign({ pathname: p }, un, { fetchSite: 'same-origin', fetchMode: 'cors' })), 'unpaired', p);
  }
  // …and the pre-auth pair is exact in BOTH path and method: the same paths with
  // the other verb get no free pass, they fall through to the token check (or to
  // the GET-never-writes rule, which is why the redeem GET is refused outright).
  assert.equal(gate(Object.assign({ pathname: '/pair', method: 'POST' }, un)), 'unpaired');
  assert.equal(gate(Object.assign({ pathname: '/api/remote-access/redeem', method: 'GET' }, un)), 'remote_denied');
});

test('the gate never returns an unexpected verdict, whatever it is fed', () => {
  const OK = new Set(['forbidden', 'bad_origin', 'bad_fetch_site', 'app_launch', 'remote_denied', 'redirect_pair', 'unpaired', 'pre_auth', 'ok']);
  const junk = [undefined, null, {}, { enabled: true }, { enabled: 'yes' },
    { enabled: true, host: 42, addresses: 'x', port: 'p', pathname: {}, method: [] }];
  for (const input of junk) assert.ok(OK.has(ra.gateDecision(input)), JSON.stringify(input));
  // …and nothing malformed is ever waved through.
  for (const input of junk) assert.notEqual(ra.gateDecision(input), 'ok');
});

// ── Host: the anti-rebinding layer ───────────────────────────────────────────

const ADDR = ['192.168.1.42', '100.101.102.103'];

test('a Host that is one of our own IP literals on our port is accepted', () => {
  assert.equal(ra.isOwnAddressHost('192.168.1.42:3030', ADDR, 3030), true);
  assert.equal(ra.isOwnAddressHost('100.101.102.103:3030', ADDR, 3030), true);
  assert.equal(ra.isOwnAddressHost('192.168.1.42:3030'.toUpperCase(), ADDR, 3030), true);
});

// A DNS-rebinding attack needs a NAME that later resolves to a private address.
// Refusing every name is the whole defence, so it gets its own test.
test('a Host that is a NAME is always refused, however plausible', () => {
  for (const h of ['xenon.local:3030', 'my-pc:3030', 'attacker.example:3030',
    'localhost:3030', 'XENON-PC.lan:3030', '192.168.1.42.nip.io:3030']) {
    assert.equal(ra.isOwnAddressHost(h, ADDR, 3030), false, h);
  }
});

test('a Host we do not own, or on another port, is refused', () => {
  assert.equal(ra.isOwnAddressHost('192.168.1.99:3030', ADDR, 3030), false);
  assert.equal(ra.isOwnAddressHost('192.168.1.42:8080', ADDR, 3030), false);
  assert.equal(ra.isOwnAddressHost('192.168.1.42', ADDR, 3030), false, 'a portless Host is not ours');
  assert.equal(ra.isOwnAddressHost('', ADDR, 3030), false);
  assert.equal(ra.isOwnAddressHost(null, ADDR, 3030), false);
  assert.equal(ra.isOwnAddressHost('192.168.1.42:3030', [], 3030), false);
  assert.equal(ra.isOwnAddressHost('192.168.1.42:3030', null, 3030), false);
});

test('IPv6 literals keep their brackets straight', () => {
  const v6 = ['fd00::1'];
  assert.equal(ra.isOwnAddressHost('[fd00::1]:3030', v6, 3030), true);
  assert.equal(ra.isOwnAddressHost('[fd00::1]:9999', v6, 3030), false);
  assert.equal(ra.isOwnAddressHost('[fd00::1]', v6, 3030), false, 'no port');
  assert.equal(ra.isOwnAddressHost('[fd00::2]:3030', v6, 3030), false);
  assert.equal(ra.isOwnAddressHost('[fd00::1:3030', v6, 3030), false, 'unclosed bracket');
});

// ── Origin ───────────────────────────────────────────────────────────────────

test('Origin must be our own origin, and `null` is refused', () => {
  assert.equal(ra.originAllowed('http://192.168.1.42:3030', '192.168.1.42:3030'), true);
  assert.equal(ra.originAllowed(undefined, '192.168.1.42:3030'), true, 'absent = not a browser fetch');
  assert.equal(ra.originAllowed('', '192.168.1.42:3030'), true);
  // The loopback path accepts Origin:null for the iCUE WebView. That acceptance
  // must NOT reach the LAN, where a sandboxed iframe on any page would inherit it.
  assert.equal(ra.originAllowed('null', '192.168.1.42:3030'), false);
  assert.equal(ra.originAllowed('http://evil.example', '192.168.1.42:3030'), false);
  assert.equal(ra.originAllowed('https://192.168.1.42:3030', '192.168.1.42:3030'), false);
  assert.equal(ra.originAllowed('http://192.168.1.43:3030', '192.168.1.42:3030'), false);
  assert.equal(ra.originAllowed('http://192.168.1.42:3030', ''), false);
});

// ── Codes and tokens ─────────────────────────────────────────────────────────

test('a pairing code avoids characters people confuse', () => {
  for (let i = 0; i < 200; i++) {
    const c = ra.newCode();
    assert.equal(c.length, ra.CODE_LENGTH);
    assert.match(c, /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]+$/);
    assert.equal(/[01OIL]/.test(c), false, 'ambiguous character in ' + c);
  }
});

test('codes are canonicalised so a typed one still works', () => {
  assert.equal(ra.canonicalCode('abcd-2345'), 'ABCD2345');
  assert.equal(ra.canonicalCode(' ab cd 23 45 '), 'ABCD2345');
  assert.equal(ra.canonicalCode('ABCD2345EXTRA'), 'ABCD2345');
  assert.equal(ra.canonicalCode(null), '');
  assert.equal(ra.formatCode('ABCD2345'), 'ABCD-2345');
  assert.equal(ra.formatCode('short'), 'SHORT');
});

test('tokens are long, url-safe and never repeat', () => {
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const t = ra.newToken();
    assert.match(t, /^[A-Za-z0-9_-]{40,}$/);
    assert.equal(seen.has(t), false);
    seen.add(t);
  }
});

test('safeEqual refuses mismatches without throwing on odd lengths', () => {
  assert.equal(ra.safeEqual('abc', 'abc'), true);
  assert.equal(ra.safeEqual('abc', 'abd'), false);
  assert.equal(ra.safeEqual('abc', 'abcd'), false);
  assert.equal(ra.safeEqual('', ''), true);
  assert.equal(ra.safeEqual(null, undefined), true, 'both coerce to the empty string');
  assert.equal(ra.safeEqual('abc', null), false);
});

// ── Cookie ───────────────────────────────────────────────────────────────────

test('the cookie is HttpOnly + SameSite=Strict and clears with Max-Age=0', () => {
  const set = ra.cookieHeader('tok123');
  assert.match(set, /^xenon_device=tok123;/);
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Strict/);
  assert.match(set, /Path=\//);
  // Deliberately NOT Secure: T1 is plain HTTP, and a Secure cookie would never
  // be stored — pairing would silently do nothing.
  assert.equal(/Secure/.test(set), false);
  assert.match(ra.cookieHeader(''), /Max-Age=0/);
});

test('the cookie is read out of a crowded header', () => {
  assert.equal(ra.readCookie('a=1; xenon_device=tok; b=2', 'xenon_device'), 'tok');
  assert.equal(ra.readCookie('xenon_device=tok', 'xenon_device'), 'tok');
  assert.equal(ra.readCookie('xenon_device_other=nope', 'xenon_device'), '');
  assert.equal(ra.readCookie('', 'xenon_device'), '');
  assert.equal(ra.readCookie(null, 'xenon_device'), '');
  assert.equal(ra.readCookie('malformed', 'xenon_device'), '');
});

// ── Rate limiting ────────────────────────────────────────────────────────────

test('the limiter counts within a window and resets after it', () => {
  const lim = ra.createRateLimiter({ limit: 3, windowMs: 1000 });
  assert.equal(lim.take('a', 0), true);
  assert.equal(lim.take('a', 100), true);
  assert.equal(lim.take('a', 200), true);
  assert.equal(lim.take('a', 300), false);
  assert.equal(lim.take('b', 300), true, 'a different key has its own budget');
  assert.equal(lim.take('a', 1300), true, 'the window rolled over');
});

test('the limiter stays bounded under a flood of distinct keys', () => {
  const lim = ra.createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 32 });
  for (let i = 0; i < 5000; i++) lim.take('k' + i, i);
  assert.ok(lim.size() <= 33, 'unbounded map: ' + lim.size());
});

// ── The persisted store ──────────────────────────────────────────────────────

test('the store is rebuilt key-by-key, never spread from disk', () => {
  const out = ra.normalizeDeviceStore({
    version: 99,
    evil: 'passthrough',
    devices: [
      { id: 'a'.repeat(16), tokenHash: 'b'.repeat(64), name: 'Phone', createdAt: 5, lastSeenAt: 6, lastIp: '192.168.1.9', extra: 'x' },
      { id: 'bad', tokenHash: 'b'.repeat(64) },              // id shape
      { id: 'c'.repeat(16), tokenHash: 'short' },            // unusable hash
      { id: 'a'.repeat(16), tokenHash: 'd'.repeat(64) },     // duplicate id
      null, 'nope', 42,
    ],
  });
  assert.equal(out.version, ra.STORE_VERSION);
  assert.equal(out.evil, undefined);
  assert.equal(out.devices.length, 1);
  // The exact record, so a new field is a deliberate decision rather than
  // something that arrived with a spread. `assetKey` is the widget-asset
  // capability (see the section at the end of this file).
  assert.deepEqual(Object.keys(out.devices[0]).sort(),
    ['assetKey', 'createdAt', 'id', 'lastIp', 'lastSeenAt', 'name', 'tokenHash']);
  assert.equal(out.devices[0].extra, undefined);
  assert.deepEqual(ra.normalizeDeviceStore(null), { version: ra.STORE_VERSION, devices: [] });
  assert.deepEqual(ra.normalizeDeviceStore('junk'), { version: ra.STORE_VERSION, devices: [] });
});

test('device names are bounded and control characters cannot hide in them', () => {
  const out = ra.normalizeDeviceStore({
    devices: [{ id: 'a'.repeat(16), tokenHash: 'b'.repeat(64), name: 'Pixel' + String.fromCharCode(10) + '9  Pro' }],
  });
  assert.equal(out.devices[0].name, 'Pixel 9 Pro');
  const long = ra.normalizeDeviceStore({
    devices: [{ id: 'a'.repeat(16), tokenHash: 'b'.repeat(64), name: 'x'.repeat(500) }],
  });
  assert.equal(long.devices[0].name.length, ra.DEVICE_NAME_MAX);
  const empty = ra.normalizeDeviceStore({
    devices: [{ id: 'a'.repeat(16), tokenHash: 'b'.repeat(64), name: '   ' }],
  });
  assert.ok(empty.devices[0].name.length > 0, 'a nameless device still needs a label');
});

test('the device count is capped', () => {
  const devices = [];
  for (let i = 0; i < 100; i++) {
    devices.push({ id: String(i).padStart(16, '0').replace(/[^0-9a-f]/g, '0'), tokenHash: 'b'.repeat(64) });
  }
  assert.ok(ra.normalizeDeviceStore({ devices }).devices.length <= ra.MAX_DEVICES);
});

// ── The pairing lifecycle (against a real temp store) ────────────────────────

function tmpStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-ra-'));
  let clock = 1_000_000;
  const api = ra.createRemoteAccess({ dir, now: () => clock });
  return { dir, api, advance: (ms) => { clock += ms; }, at: () => clock };
}

test('a code redeems exactly once and yields a working token', async () => {
  const { api } = tmpStore();
  await api.load();
  assert.equal(api.authenticate('anything'), null);

  const { code } = api.startPairing();
  const first = await api.redeem(code, { name: 'Pixel', ip: '192.168.1.9' });
  assert.equal(first.ok, true);
  assert.match(first.token, /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(first.device.name, 'Pixel');
  assert.equal(first.device.tokenHash, undefined, 'the hash must never leave the server');

  const dev = api.authenticate(first.token);
  assert.ok(dev, 'the token must authenticate');
  assert.equal(dev.id, first.device.id);
  assert.equal(api.authenticate(first.token + 'x'), null);
  assert.equal(api.authenticate(''), null);

  const second = await api.redeem(code, { name: 'Attacker' });
  assert.equal(second.ok, false);
  assert.equal(second.error, 'no_pairing');
  assert.equal(api.count(), 1);
});

test('the plaintext token is never written to disk', async () => {
  const { api, dir } = tmpStore();
  await api.load();
  const { code } = api.startPairing();
  const r = await api.redeem(code, { name: 'Pixel' });
  const raw = readFileSync(path.join(dir, ra.STORE_FILENAME), 'utf8');
  assert.equal(raw.includes(r.token), false, 'the token itself is on disk');
  assert.equal(raw.includes(ra.hashToken(r.token)), true, 'the hash should be');
});

test('wrong codes burn the invitation instead of being ground down', async () => {
  const { api } = tmpStore();
  await api.load();
  api.startPairing();
  for (let i = 0; i < ra.CODE_MAX_ATTEMPTS - 1; i++) {
    assert.equal((await api.redeem('WRONGWRO', { ip: '1.2.3.' + i })).error, 'bad_code');
  }
  assert.equal((await api.redeem('WRONGWRO', { ip: '1.2.3.9' })).error, 'bad_code');
  // …and the invitation is gone, so even the RIGHT code no longer works.
  assert.equal((await api.redeem('WRONGWRO', { ip: '1.2.3.10' })).error, 'no_pairing');
  assert.equal(api.pairingState(), null);
});

test('a code expires on its own', async () => {
  const { api, advance } = tmpStore();
  await api.load();
  const { code } = api.startPairing();
  assert.ok(api.pairingState());
  advance(ra.CODE_TTL_MS + 1);
  assert.equal(api.pairingState(), null);
  assert.equal((await api.redeem(code, {})).error, 'no_pairing');
});

test('redeem attempts are rate-limited per source address', async () => {
  const { api } = tmpStore();
  await api.load();
  api.startPairing();
  let limited = 0;
  for (let i = 0; i < 30; i++) {
    const r = await api.redeem('WRONGWRO', { ip: '10.0.0.5' });
    if (r.error === 'rate_limited') limited++;
  }
  assert.ok(limited > 0, 'a flood from one address must be throttled');
});

test('revoking a device kills its token immediately', async () => {
  const { api } = tmpStore();
  await api.load();
  const a = await api.redeem(api.startPairing().code, { name: 'A' });
  const b = await api.redeem(api.startPairing().code, { name: 'B' });
  assert.equal(api.count(), 2);

  assert.deepEqual(await api.revoke(a.device.id), { ok: true });
  assert.equal(api.authenticate(a.token), null, 'a revoked token must stop working');
  assert.ok(api.authenticate(b.token), 'the other device is untouched');
  assert.equal((await api.revoke(a.device.id)).error, 'not_found');

  const all = await api.revokeAll();
  assert.equal(all.revoked, 1);
  assert.equal(api.authenticate(b.token), null);
  assert.equal(api.count(), 0);
});

test('renaming is bounded and survives a reload from disk', async () => {
  const { api, dir, at } = tmpStore();
  await api.load();
  const r = await api.redeem(api.startPairing().code, { name: 'A' });
  await api.rename(r.device.id, 'x'.repeat(200));
  assert.equal(api.list()[0].name.length, ra.DEVICE_NAME_MAX);
  assert.equal((await api.rename('nope', 'x')).error, 'not_found');

  // Same clock as the store that paired it: a device unused for 90 days
  // stops working, and the real clock is decades past tmpStore's.
  const reopened = ra.createRemoteAccess({ dir, now: at });
  await reopened.load();
  assert.equal(reopened.count(), 1);
  assert.ok(reopened.authenticate(r.token), 'the token must survive a restart');
  assert.equal(reopened.list()[0].tokenHash, undefined);
});

test('a damaged store starts empty rather than refusing to boot', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-ra-'));
  fs.writeFileSync(path.join(dir, ra.STORE_FILENAME), '{ not json');
  const api = ra.createRemoteAccess({ dir });
  await api.load();
  assert.equal(api.count(), 0);
  const r = await api.redeem(api.startPairing().code, { name: 'A' });
  assert.equal(r.ok, true, 'pairing still works after the reset');
});

test('the device cap is enforced at redeem time, not only on load', async () => {
  const { api } = tmpStore();
  await api.load();
  // A distinct address each time: the per-IP redeem limiter is stricter than
  // the device cap, and this test is about the cap.
  for (let i = 0; i < ra.MAX_DEVICES; i++) {
    assert.equal((await api.redeem(api.startPairing().code, { name: 'd' + i, ip: '10.0.0.' + i })).ok, true);
  }
  const over = await api.redeem(api.startPairing().code, { name: 'one too many', ip: '10.0.1.1' });
  assert.equal(over.ok, false);
  assert.equal(over.error, 'too_many_devices');
});

// ── Address discovery ────────────────────────────────────────────────────────

test('pairing addresses put the home LAN first and APIPA last', () => {
  const ifaces = {
    eth: [
      { address: '169.254.10.1', family: 'IPv4', internal: false },
      { address: '100.90.1.2', family: 'IPv4', internal: false },
      { address: '192.168.1.42', family: 'IPv4', internal: false },
      { address: '127.0.0.1', family: 'IPv4', internal: true },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
  };
  assert.deepEqual(ra.pairingAddresses(ifaces), ['192.168.1.42', '100.90.1.2', '169.254.10.1']);
});

// A PC with VirtualBox offered 192.168.56.1 in the QR code: it looks like the home's network, and no phone is on it.
test('the address of a virtual adapter never comes before a real one', () => {
  const card = (maker) => `${maker}:00:53:01`;
  const at = (address, mac = card('00:00:5e')) => [{ address, mac, family: 'IPv4', internal: false }];
  assert.deepEqual(ra.pairingAddresses({ 'VirtualBox Host-Only Network': at('192.168.56.1'), 'Wi-Fi': at('192.168.1.42') }), ['192.168.1.42', '192.168.56.1']);
  assert.deepEqual(ra.pairingAddresses({ 'Ethernet 3': at('192.168.56.1', card('0A:00:27')), Ethernet: at('10.0.0.5') }), ['10.0.0.5', '192.168.56.1'], 'an ordinary name: its maker says it');
  assert.deepEqual(ra.pairingAddresses({
    'VMware Network Adapter VMnet8': at('192.168.80.1', card('00:50:56')), 'vEthernet (WSL (Hyper-V firewall))': at('172.20.0.1', card('00:15:5d')),
    'Local Area Connection': at('100.90.1.2'), Ethernet: at('172.16.0.9'),
  }), ['172.16.0.9', '100.90.1.2', '192.168.80.1', '172.20.0.1']);
  assert.deepEqual(ra.pairingAddresses({ docker0: at('172.17.0.1'), virbr0: at('192.168.122.1'), bridge100: at('192.168.64.1'), enp3s0: at('10.1.1.4') })[0], '10.1.1.4');
  assert.deepEqual(ra.pairingAddresses({ 'vEthernet (External)': at('192.168.1.7'), 'vEthernet (Default Switch)': at('172.30.0.1', card('00:15:5d')) }), ['192.168.1.7', '172.30.0.1'],
    'the switch shared with the real card is the real network');
  assert.deepEqual(ra.pairingAddresses({ Ethernet0: at('192.168.80.128', card('00:50:56')) }), ['192.168.80.128'], 'the only one there is, inside a virtual machine');
});

test('address discovery drops loopback and link-local, and node 18+ numeric families', () => {
  const ifaces = {
    a: [{ address: '10.0.0.5', family: 4, internal: false },
      { address: 'fe80::abc%eth0', family: 6, internal: false },
      { address: '::1', family: 6, internal: true },
      { address: 'fd00::5', family: 6, internal: false }],
  };
  assert.deepEqual(ra.ownAddresses(ifaces), ['10.0.0.5', 'fd00::5']);
  assert.deepEqual(ra.ownAddresses({}), []);
});

// ── Widget assets: the capability that lives in the path ─────────────────────
//
// An SDK widget's iframe is `sandbox="allow-scripts"` with NO allow-same-origin,
// so its document has an opaque origin and the browser withholds the
// SameSite=Strict pairing cookie from every subresource it asks for — measured
// against an echo server: the iframe document carried the cookie, its
// widget.css and widget.js arrived with none, no Origin, no Referer and
// `Sec-Fetch-Site: cross-site`, while a non-sandboxed control carried all of
// them. Without a second credential the widget's HTML loads and its stylesheet
// and script are refused — a widget drawn as unstyled markup on a white canvas,
// which is what a real tablet showed. These tests pin the shape of the answer
// and, above all, its LIMITS.

const KEY32 = 'a'.repeat(32);
// Written this way so the character survives every tool between here and disk.
const BS = String.fromCharCode(92);

test('the asset path parses only a well-formed key plus a non-empty tail', () => {
  assert.deepEqual(
    ra.parseWidgetAssetPath('/sdk/wk/' + KEY32 + '/keyring/widget.css'),
    { key: KEY32, rest: 'keyring/widget.css' },
  );

  for (const bad of [
    '/sdk/wk/',                                  // nothing at all
    '/sdk/wk/' + KEY32,                          // key with no tail
    '/sdk/wk/' + KEY32 + '/',                    // empty tail
    '/sdk/wk//keyring/widget.css',               // empty key
    '/sdk/wk/' + 'a'.repeat(31) + '/x/y.css',    // key too short
    '/sdk/wk/' + 'a'.repeat(33) + '/x/y.css',    // key too long
    '/sdk/wk/' + 'A'.repeat(32) + '/x/y.css',    // not lowercase hex
    '/sdk/wk/' + 'z'.repeat(32) + '/x/y.css',    // not hex at all
    '/sdk/wk/' + KEY32 + '/../secrets.json',     // traversal
    '/sdk/wk/' + KEY32 + '/x' + BS + 'y.css',    // backslash
    '/sdk/widget/keyring/widget.css',            // the unkeyed spelling
    '/sdk/wkx/' + KEY32 + '/x/y.css',
    '', null, undefined, 42,
  ]) {
    assert.equal(ra.parseWidgetAssetPath(bad), null, JSON.stringify(bad));
  }
});

test('an asset key is minted per device, is not the token, and dies with it', async () => {
  const { api } = tmpStore();
  await api.load();
  const a = await api.redeem(api.startPairing().code, { name: 'tablet', ip: '10.0.0.9' });
  const b = await api.redeem(api.startPairing().code, { name: 'phone', ip: '10.0.0.10' });
  assert.ok(a.ok && b.ok);

  const devA = api.authenticate(a.token);
  const devB = api.authenticate(b.token);
  assert.match(devA.assetKey, /^[a-f0-9]{32}$/);
  assert.notEqual(devA.assetKey, devB.assetKey, 'two devices must not share a capability');

  // A DIFFERENT credential, not a second spelling of the token. Both directions,
  // because the whole safety argument is that this key buys only static files.
  assert.notEqual(devA.assetKey, a.token);
  assert.equal(api.authenticate(devA.assetKey), null, 'an asset key must never authenticate as a device');
  assert.equal(api.authenticateAssetKey(a.token), null, 'a device token is not an asset key');

  assert.equal(api.authenticateAssetKey(devA.assetKey).id, devA.id);
  assert.equal(api.authenticateAssetKey(devB.assetKey).id, devB.id);
  for (const junk of ['', 'x', 'a'.repeat(31), 'a'.repeat(33), 'Z'.repeat(32), null, undefined, 7]) {
    assert.equal(api.authenticateAssetKey(junk), null, JSON.stringify(junk));
  }

  await api.revoke(devA.id);
  assert.equal(api.authenticateAssetKey(devA.assetKey), null, 'revoking a device must revoke its assets');
  assert.equal(api.authenticateAssetKey(devB.assetKey).id, devB.id, 'and must not touch the others');
});

test('a device paired before the capability existed is given one on load', async () => {
  const { dir, api, at } = tmpStore();
  await api.load();
  const r = await api.redeem(api.startPairing().code, { name: 'old', ip: '10.0.0.1' });
  assert.ok(r.ok);

  // Rewrite the store the way a build without this feature left it.
  const file = path.join(dir, ra.STORE_FILENAME);
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  delete raw.devices[0].assetKey;
  fs.writeFileSync(file, JSON.stringify(raw));

  const reopened = ra.createRemoteAccess({ dir, now: at });
  await reopened.load();
  const dev = reopened.authenticate(r.token);
  assert.ok(dev, 'the token must still work');
  assert.match(dev.assetKey, /^[a-f0-9]{32}$/, 'a key is minted rather than left empty');
  assert.equal(reopened.authenticateAssetKey(dev.assetKey).id, dev.id);
});

test('normalizeDeviceStore keeps a valid key and drops a malformed one', () => {
  const base = { id: 'a'.repeat(16), tokenHash: 'b'.repeat(64) };
  const good = 'c'.repeat(32);
  const out = ra.normalizeDeviceStore({
    devices: [
      { ...base, assetKey: good },
      { ...base, id: 'd'.repeat(16), assetKey: 'nope' },
      { ...base, id: 'e'.repeat(16) },
    ],
  });
  assert.equal(out.devices[0].assetKey, good);
  assert.equal(out.devices[1].assetKey, '', 'a malformed key is dropped, never carried');
  assert.equal(out.devices[2].assetKey, '');
});

// The exemption exists because an opaque-origin subresource is stamped
// cross-site even when it is the same origin. It must be exactly that narrow.
test('the cross-site exemption covers the asset path and nothing else', () => {
  const base = {
    enabled: true, host: '192.168.1.5:3030', origin: undefined,
    fetchSite: 'cross-site', fetchMode: 'no-cors', method: 'GET',
    hasDevice: true, addresses: ['192.168.1.5'], port: 3030,
  };
  assert.equal(ra.gateDecision({ ...base, pathname: '/sdk/wk/' + KEY32 + '/keyring/widget.css' }), 'ok');
  // The same request in the unkeyed spelling → the ordinary rule applies again.
  assert.equal(ra.gateDecision({ ...base, pathname: '/sdk/widget/keyring/widget.css' }), 'bad_fetch_site');
  for (const p of ['/settings', '/deck-config', '/actions/run', '/', '/sdk/install', '/sdk/fetch']) {
    assert.equal(ra.gateDecision({ ...base, pathname: p }), 'bad_fetch_site', p);
  }
  // A malformed key gets no exemption — parse first, then decide.
  assert.equal(ra.gateDecision({ ...base, pathname: '/sdk/wk/short/keyring/widget.css' }), 'bad_fetch_site');
});

// A bearer credential in a URL: what it does NOT unlock is the safety argument.
test('the asset path is still subject to every other layer of the gate', () => {
  const p = '/sdk/wk/' + KEY32 + '/keyring/widget.css';
  const base = {
    enabled: true, host: '192.168.1.5:3030', method: 'GET', pathname: p,
    hasDevice: true, addresses: ['192.168.1.5'], port: 3030,
  };
  assert.equal(ra.gateDecision(base), 'ok');
  assert.equal(ra.gateDecision({ ...base, enabled: false }), 'forbidden');
  assert.equal(ra.gateDecision({ ...base, host: 'xenon.local:3030' }), 'forbidden');
  assert.equal(ra.gateDecision({ ...base, host: '10.9.9.9:3030' }), 'forbidden');
  assert.equal(ra.gateDecision({ ...base, origin: 'http://evil.example' }), 'bad_origin');
  // `null` is the ONE layer this path does not answer to, and this line used to
  // assert the opposite — which is how the bug shipped. A sandboxed document has
  // an opaque origin, so `Origin: null` is the only thing its subresources can
  // ever send; refusing it here refused every widget's own stylesheet. See the
  // dedicated test at the end of this file for the evidence.
  assert.equal(ra.gateDecision({ ...base, origin: 'null' }), 'ok');
  assert.equal(ra.gateDecision({ ...base, hasDevice: false }), 'unpaired');
});

test('the asset capability buys reads and nothing else', () => {
  const p = '/sdk/wk/' + KEY32 + '/keyring/widget.css';
  for (const m of ['GET', 'HEAD']) assert.equal(ra.remotePathAllowed(p, m), true, m);
  for (const m of ['POST', 'PATCH', 'DELETE']) assert.equal(ra.remotePathAllowed(p, m), false, m);
  // OPTIONS is the CORS preflight and answers before any path rule; assert the
  // decision that matters instead — a write never reaches the route.
  assert.equal(ra.gateDecision({
    enabled: true, host: '192.168.1.5:3030', method: 'DELETE', pathname: p,
    hasDevice: true, addresses: ['192.168.1.5'], port: 3030,
  }), 'remote_denied');
});

// The two spellings must resolve to the SAME asset, or a widget would behave
// differently depending on which screen it is on. The route regex below is
// asserted to be present VERBATIM in server.js and applied to `assetPath`, so
// this cannot pass while the route means something else. It is a contract test
// on the shapes: the running route is not exercised (server.js is not
// requireable, and a second live instance would share the user DATA_DIR).
test('the keyed and unkeyed asset paths resolve to the same package and file', () => {
  const src = engineSource();

  assert.ok(src.includes("reqPath.startsWith('/sdk/widget/') || reqPath.startsWith(remoteAccessLib.WIDGET_ASSET_PREFIX)"),
    'the asset route must serve both spellings from one branch');
  assert.ok(src.includes("const assetPath = keyed ? '/sdk/widget/' + keyed.rest : reqPath;"),
    'the keyed path must be rewritten onto the unkeyed one before matching');
  assert.ok(src.includes("const m = /^\\/sdk\\/widget\\/([^/]+)\\/(.+)$/.exec(assetPath);"),
    'the route regex changed — update this test with it, deliberately');
  const routeRe = /^\/sdk\/widget\/([^/]+)\/(.+)$/;

  const key = 'b'.repeat(32);
  for (const [pkg, file] of [['keyring', 'widget.css'], ['codex-vivaio', 'assets/leaf.png'], ['x', '__xenon-perf.js']]) {
    const plain = '/sdk/widget/' + pkg + '/' + file;
    const keyed = '/sdk/wk/' + key + '/' + pkg + '/' + file;

    const parsed = ra.parseWidgetAssetPath(keyed);
    assert.ok(parsed, keyed);
    // The rewrite server.js performs before matching, asserted above.
    const rewritten = '/sdk/widget/' + parsed.rest;

    const a = routeRe.exec(plain);
    const b = routeRe.exec(rewritten);
    assert.ok(a && b, plain);
    assert.equal(b[1], a[1], 'same package id');
    assert.equal(b[2], a[2], 'same file');
    assert.equal(a[1], pkg);
    assert.equal(a[2], file);
  }

  // And the unkeyed path is left exactly alone.
  assert.equal(ra.parseWidgetAssetPath('/sdk/widget/keyring/widget.css'), null);
});

// The marker is how the client learns its capability, and it is read at mount
// time — nothing arriving later can substitute for it.
test('the served document carries the asset key, and one helper uses it', () => {
  const src = engineSource();
  assert.ok(src.includes('window.__xenonRemote = { device: '), 'the remote marker must still be injected');
  assert.ok(src.includes(", assetKey: '") || src.includes("+ ', assetKey: '"), 'and it must carry assetKey');

  const client = readFileSync(path.join(HERE, '..', 'js', 'custom-widget/custom-widget.js'), 'utf8');
  assert.ok(client.includes('function sdkAssetBase('), 'one helper decides the asset base');
  // Every SDK frame must go through it. A second hand-built literal would be a
  // widget that loads unstyled on a phone and correctly everywhere else.
  for (const f of ['custom-widget/custom-widget.js', 'ambient/ambient-mode.js', 'ambient/ambient-canvas.js']) {
    const s = readFileSync(path.join(HERE, '..', 'js', f), 'utf8');
    assert.ok(!s.includes("frame.src = '/sdk/widget/'"), f + ' must not build the asset base by hand');
  }
});

// The check that took four rounds to find, because it is invisible to every
// test that does not use a real browser. A sandboxed widget document has an
// OPAQUE origin, so its subresource requests carry `Origin: null` — the parent
// page fetching the identical URL sends no Origin at all and got 200, which is
// why hand-made probes all passed while the widget stayed unstyled. Chromium
// named it in the end: the stylesheet request came back as our JSON refusal and
// DevTools reported "Response was blocked by CORB (Cross-Origin Read Blocking)"
// next to "failed to load a stylesheet", with the network row showing 403 on a
// correctly keyed /sdk/wk/<key>/codex-vivaio/widget.css.
test('a sandboxed widget subresource may present Origin: null — and only there', () => {
  const asset = "/sdk/wk/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/codex-vivaio/widget.css";
  const base = {
    enabled: true, host: '192.168.1.5:3030', method: 'GET',
    hasDevice: true, addresses: ['192.168.1.5'], port: 3030,
  };

  // The real shape: opaque origin => Origin: null AND Sec-Fetch-Site: cross-site.
  assert.equal(ra.gateDecision({
    ...base, pathname: asset, origin: 'null', fetchSite: 'cross-site', fetchMode: 'no-cors',
  }), 'ok', 'a widget must be able to load its own stylesheet');

  // Whitespace and case are the browser’s, not ours.
  for (const spelling of ['null', 'NULL', ' null ']) {
    assert.equal(ra.gateDecision({ ...base, pathname: asset, origin: spelling }), 'ok', spelling);
  }

  // Everywhere else `null` stays refused. This is the rule the exemption must
  // not erode: a sandboxed iframe on ANY site inherits a null origin, and the
  // cookie-authenticated surface would hand it the dashboard.
  for (const p of ['/', '/settings', '/deck-config', '/actions/run', '/sdk/widget/codex-vivaio/widget.css', '/sdk/fetch']) {
    assert.equal(ra.gateDecision({ ...base, pathname: p, origin: 'null' }), 'bad_origin', p);
  }

  // And the exemption is for `null` only — a real foreign origin is still a
  // foreign origin, on the asset path like everywhere else.
  for (const bad of ['http://evil.example', 'http://192.168.1.9:3030', 'https://192.168.1.5:3030']) {
    assert.equal(ra.gateDecision({ ...base, pathname: asset, origin: bad }), 'bad_origin', bad);
  }

  // A malformed key gets no exemption at all: parse first, then decide.
  assert.equal(ra.gateDecision({
    ...base, pathname: '/sdk/wk/short/codex-vivaio/widget.css', origin: 'null',
  }), 'bad_origin');
});

// The refusal a widget receives is INVISIBLE to it: the browser blocks the body
// (CORB) and the widget renders unstyled with nothing in its own console. So the
// asset path must never be able to fail for a reason that is merely procedural.
test('nothing but a missing capability can refuse a widget asset', () => {
  const key = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const p = '/sdk/wk/' + key + '/codex-vivaio/widget.css';
  const real = {
    enabled: true, host: '192.168.1.5:3030', origin: 'null',
    fetchSite: 'cross-site', fetchMode: 'no-cors', method: 'GET',
    pathname: p, hasDevice: true, addresses: ['192.168.1.5'], port: 3030,
  };
  assert.equal(ra.gateDecision(real), 'ok');
  // Only the token/capability may turn it down; everything else about the
  // request is fixed by the sandbox and cannot be corrected by the widget.
  assert.equal(ra.gateDecision({ ...real, hasDevice: false }), 'unpaired');
});

// ── T2: the HTTPS door ───────────────────────────────────────────────────────
// The LAN door refuses every Host that is not an IP literal, because a NAME can
// be pointed at us by someone else's DNS while the browser keeps treating the
// page as theirs. On the TLS listener that attack cannot begin — the handshake
// only completes for the name on the certificate, and the only certificate we
// hold is the one tailscaled issues for THIS machine. So exactly one name is
// accepted, and only there.

const FQDN = 'mypc.tail1234.ts.net';

test('isTlsNameHost accepts one exact name and nothing that merely resembles it', () => {
  assert.equal(ra.isTlsNameHost(FQDN + ':3443', FQDN, 3443), true);
  assert.equal(ra.isTlsNameHost(FQDN.toUpperCase() + ':3443', FQDN, 3443), true, 'Host is case-insensitive');

  // The whole family a suffix/prefix match would let through.
  for (const bad of [
    'evil-mypc.tail1234.ts.net:3443',      // prefix
    'mypc.tail1234.ts.net.evil.com:3443',  // our name as a LABEL of theirs
    'sub.mypc.tail1234.ts.net:3443',       // subdomain
    'mypc.tail9999.ts.net:3443',           // another tailnet
    'other.tail1234.ts.net:3443',          // another machine in OUR tailnet
    'tail1234.ts.net:3443',                // the suffix alone
  ]) {
    assert.equal(ra.isTlsNameHost(bad, FQDN, 3443), false, bad);
  }

  // The port is part of the check, exactly as it is for an IP host.
  assert.equal(ra.isTlsNameHost(FQDN + ':3030', FQDN, 3443), false, 'wrong port');
  assert.equal(ra.isTlsNameHost(FQDN, FQDN, 3443), false, 'a non-default port must be present');
  assert.equal(ra.isTlsNameHost(FQDN, FQDN, 443), true, 'omitted only when it IS the default');

  // Nothing to compare against is not a pass.
  assert.equal(ra.isTlsNameHost(FQDN + ':3443', '', 3443), false);
  assert.equal(ra.isTlsNameHost('', FQDN, 3443), false);
  // An IP belongs to the other rule; this one must not answer for it.
  assert.equal(ra.isTlsNameHost('192.168.1.5:3443', '192.168.1.5', 3443), false);
  assert.equal(ra.isTlsNameHost('[fd7a::1]:3443', FQDN, 3443), false);
});

test('the certificate name opens the HTTPS door and ONLY the HTTPS door', () => {
  const base = {
    enabled: true, method: 'GET', pathname: '/', hasDevice: true,
    addresses: ['192.168.1.5'], tlsHost: FQDN,
  };
  // On the TLS listener: accepted.
  assert.equal(ra.gateDecision({ ...base, secure: true, port: 3443, host: FQDN + ':3443' }), 'ok');
  // On the cleartext listener the very same Host is a NAME again, and names are
  // refused there. This is the regression that would quietly undo T1's DNS
  // rebinding defence, so it is asserted rather than assumed.
  assert.equal(ra.gateDecision({ ...base, secure: false, port: 3030, host: FQDN + ':3030' }), 'forbidden');
  assert.equal(ra.gateDecision({ ...base, port: 3030, host: FQDN + ':3030' }), 'forbidden', 'absent secure = not secure');
  // And a machine that has no certificate name yet gets no name-based door.
  assert.equal(ra.gateDecision({ ...base, secure: true, port: 3443, host: FQDN + ':3443', tlsHost: '' }), 'forbidden');
  // The IP path is untouched by any of this, on either listener.
  assert.equal(ra.gateDecision({ ...base, secure: true, port: 3443, host: '192.168.1.5:3443' }), 'ok');
  assert.equal(ra.gateDecision({ ...base, secure: false, port: 3030, host: '192.168.1.5:3030' }), 'ok');
});

test('the Origin must carry the listener\'s own scheme, not the other one', () => {
  assert.equal(ra.originAllowed('https://' + FQDN + ':3443', FQDN + ':3443', true), true);
  assert.equal(ra.originAllowed('http://' + FQDN + ':3443', FQDN + ':3443', true), false, 'cleartext origin on the TLS door');
  assert.equal(ra.originAllowed('https://192.168.1.5:3030', '192.168.1.5:3030', false), false, 'https origin on the cleartext door');
  assert.equal(ra.originAllowed('http://192.168.1.5:3030', '192.168.1.5:3030', false), true);
  // Absent stays absent (not a browser fetch) and null stays refused, on both.
  for (const secure of [true, false]) {
    assert.equal(ra.originAllowed(undefined, FQDN + ':3443', secure), true);
    assert.equal(ra.originAllowed('null', FQDN + ':3443', secure), false);
  }
});

test('a whole cross-origin page cannot reach the HTTPS door either', () => {
  const base = {
    enabled: true, method: 'GET', pathname: '/settings', hasDevice: true,
    addresses: ['192.168.1.5'], tlsHost: FQDN, secure: true, port: 3443, host: FQDN + ':3443',
  };
  assert.equal(ra.gateDecision({ ...base, origin: 'https://' + FQDN + ':3443' }), 'ok');
  assert.equal(ra.gateDecision({ ...base, origin: 'https://evil.example' }), 'bad_origin');
  assert.equal(ra.gateDecision({ ...base, origin: 'null' }), 'bad_origin');
  // On HTTPS the fetch-metadata headers come back, and there they DO fire.
  assert.equal(ra.gateDecision({ ...base, fetchSite: 'cross-site' }), 'bad_fetch_site');
  assert.equal(ra.gateDecision({ ...base, fetchSite: 'same-origin' }), 'ok');
  assert.equal(ra.gateDecision({ ...base, fetchSite: 'none', fetchMode: 'navigate' }), 'ok');
});

test('the pairing cookie takes Secure from the door it was issued on', () => {
  const lan = ra.cookieHeader('t');
  assert.ok(!/;\s*Secure/i.test(lan), 'a Secure cookie on plain HTTP is never stored — pairing would silently do nothing');
  assert.ok(/HttpOnly/.test(lan) && /SameSite=Strict/.test(lan));
  const tls = ra.cookieHeader('t', { secure: true });
  assert.ok(/;\s*Secure/i.test(tls));
  assert.ok(/HttpOnly/.test(tls) && /SameSite=Strict/.test(tls));
  // Clearing must keep the same attributes or the browser keeps the old cookie.
  assert.ok(/Max-Age=0/.test(ra.cookieHeader('', { secure: true })));
  assert.ok(/;\s*Secure/i.test(ra.cookieHeader('', { secure: true })));
});

test('a paired device gets a budget several dashboard loads wide', async () => {
  // The regression this pins: the budget used to be 900/min against a shell
  // that costs 250 requests to load, so the fourth reload inside a minute got
  // 429s — and what a load asks for LAST is the SDK widget stylesheets, so the
  // dashboard came up looking fine with white, unstyled widgets in it. Anything
  // under ~10 loads is back in the range a person reaches by hand.
  assert.ok(ra.DEVICE_RATE_LIMIT >= ra.DASHBOARD_LOAD_REQUESTS * 10,
    'the per-device budget must be many dashboard loads wide, not three');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xenon-rate-'));
  try {
    const store = ra.createRemoteAccess({ dir });
    store.startPairing();
    const code = store.pairingState().code;
    const r = await store.redeem(code, { name: 'phone', ip: '192.168.1.9' });
    assert.ok(r.ok);
    const id = r.device.id;
    const t = 1_700_000_000_000;
    // A burst the size of one load must not even approach the ceiling.
    for (let i = 0; i < ra.DASHBOARD_LOAD_REQUESTS; i++) {
      assert.ok(store.withinRate(id, t), 'a single load must never be throttled');
    }
    // The ceiling still exists: it is a runaway-client cap, not an absence.
    for (let i = ra.DASHBOARD_LOAD_REQUESTS; i < ra.DEVICE_RATE_LIMIT; i++) store.withinRate(id, t);
    assert.equal(store.withinRate(id, t), false, 'the budget must still end somewhere');
    // And it is a window, so the next minute starts clean.
    assert.equal(store.withinRate(id, t + 60_001), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a phone may subscribe to notifications, but only by POST', () => {
  // The phone IS the thing that subscribes, so these have to be reachable —
  // which makes them the first paths on this door that are both remote-allowed
  // and state-changing. The protection is the method: a top-level navigation is
  // always a GET, and it is the one request shape carrying neither an Origin
  // nor a cross-site marker.
  for (const p of ['/api/push/key', '/api/push/subscribe', '/api/push/unsubscribe', '/api/push/test']) {
    assert.equal(ra.remotePathAllowed(p, 'POST'), true, 'POST ' + p + ' must reach a paired device');
    assert.equal(ra.remotePathAllowed(p, 'GET'), false, 'GET ' + p + ' must not');
    assert.equal(ra.remotePathAllowed(p, 'HEAD'), false, 'HEAD ' + p + ' must not');
  }
  // The read is a read: it answers with counts and hosts, never an endpoint.
  assert.equal(ra.remotePathAllowed('/api/push/status', 'GET'), true);
});

// The pass trial: a paired phone reads its state and may ask the hub or record
// what came off, but only by POST, never by a navigation.
test('pass trial routes: the read is open, the hub call and the write are POST-only', () => {
  assert.equal(ra.remotePathAllowed('/api/community/trial', 'GET'), true);
  for (const p of ['/api/community/trial/check', '/api/community/trial/tried']) {
    assert.equal(ra.remotePathAllowed(p, 'POST'), true, p);
    assert.equal(ra.remotePathAllowed(p, 'GET'), false, p);
  }
});
