'use strict';

// ── Shareable presets ───────────────────────────────────────────────────────
// Export a THEME (your colours/appearance), a PAGE LAYOUT (a page's widgets +
// geometry) or a DECK PROFILE (a full key layout) as a portable, versioned,
// self-contained code — a copyable link or a downloadable .json file — and
// import one back. The website gallery (docs/) hands out the same codes.
//
// Security: theme and page presets carry ONLY value fields — colours, and base
// widget ids + geometry — re-validated on import through the app's own
// normalizers (`normalizeSettings`, `DashboardPresets.normalizePresets`), so
// importing a stranger's theme/page can't execute anything.
//
// Deck profiles are different: their keys CARRY ACTIONS. The boundary is
// sanitizeDeckProfile(), applied on BOTH export and import: the profile is
// rebuilt through DeckModel.normalizeDeckConfig and every trigger is rebuilt
// from scratch through DeckActions.triggerSteps/compactTrigger — unknown action
// types are dropped, select params are coerced onto the catalog's options, and
// nothing outside a param's spec survives (normalizeKey alone copies raw
// trigger objects, so this explicit rebuild is what keeps arbitrary JSON out of
// the stored config). Imported actions still only ever run when the user taps
// the key, and each run re-validates through server/actions/registry.js — the
// same single gate as every locally-created key. The import dialog additionally
// shows WHAT actions the profile contains before anything is added.
(function () {
  'use strict';

  const PRESET_FORMAT = 1;
  // 'bundle' packs a theme + one or more page layouts + installable SDK widget
  // packages into a single code/file (a "Pacchetto Xenon"). Its data is
  // { theme?, pages?:[{name,data}], widgets?:[{id,name,…,payload}] }; each part
  // is re-validated through the SAME per-kind boundary on import (theme →
  // normalizeSettings, page → normalizePresets, widget → server /sdk/install
  // validateWidgetPayload + the normal grant flow — never auto-granted).
  // 'bg' shares JUST a code-defined animated background ({ name, code }) so people
  // can swap backgrounds without exporting a whole theme. On import the code goes
  // through normalizeBgCustom (capped) and still only ever runs inside the isolated
  // sandbox iframe (see js/custom-bg.js), exactly like a hand-typed one.
  // 'widget' shares ONE installed community widget as its validated file payload
  // (same shape as a bundle's widget entry). On import it re-installs through the
  // SAME server boundary (/sdk/install validateWidgetPayload) and is NEVER
  // auto-granted — the user approves its permissions after, exactly like a manual
  // install.
  // 'ambient' shares ONE installed Ambient scene (an SDK package whose manifest
  // declares surface:'ambient') as the same validated file payload a 'widget'
  // code carries. Import reuses the exact /sdk/install boundary and is never
  // auto-granted; the only extra is an opt-in "set as my ambient scene" step.
  // 'ambient-layout' shares ONE native canvas Ambient scene (js/ambient-scene.js)
  // — the JSON layout the in-app editor produces. Its data is { scene, widgets? }:
  // the scene has its /uploads images inlined to data: URIs (self-contained) and
  // every referenced SDK widget bundled as a validated /sdk/install payload. On
  // import the scene is re-normalized through AmbientScene (imported-marked, fresh
  // id) and its widgets install through the SAME server boundary, never
  // auto-granted — so a shared scene is lossless yet re-validated end to end.
  // 'icons' shares a Deck icon pack: { manifest:{id,name,author,version},
  // icons:[{id,label,type:'svg'|'png',data:base64}] }. Import installs it
  // through POST /icon-pack (icon-packs.js — SVG reject-list, PNG magic bytes,
  // strict id charsets, size caps; one bad icon rejects the whole pack). The
  // pack then shows as its own section in the Deck key icon picker; picking an
  // icon EMBEDS it into the key as a data: URI, so keys survive the pack's
  // uninstall and shared profiles stay self-contained.
  // 'sounds' shares a soundboard pack: { manifest:{id,name,author,version},
  // clips:[{id,label,ext:'mp3'|'ogg'|'wav',data:base64}] }. Import installs it
  // through POST /sound-pack (sound-packs.js — per-clip magic bytes, strict id
  // charsets, size caps) at DETERMINISTIC paths (packs/<id>/<clip>.<ext>), so a
  // shared Deck profile that references a pack clip plays again on any machine
  // with the pack installed — the fix for playSound files being stripped.
  // 'topbar' shares a whole top bar: { look, style, clock:{align,items,actions,
  // pageLabels}, rails, railsAutoHide } (js/presets/topbar-share.js shapes and reads it).
  // Settings only, no code and no files; import goes through normalizeSettings,
  // which keeps Settings and Layout on the bar whatever the code says.
  const PRESET_KINDS = ['theme', 'page', 'deck', 'bundle', 'bg', 'widget', 'ambient', 'ambient-layout', 'icons', 'sounds', 'topbar'];
  // A theme code carries the whole visual identity of the Aspetto tab — mode,
  // style/skin, colours, album-accent and surface (font travels separately as
  // fontData). Keep this in step with THEME_SETTING_KEYS in settings.js. Older
  // codes simply omit the newer fields and import as before.
  const THEME_KEYS = ['appearance', 'autoPalette', 'styleMode', 'retroScanlines', 'accent', 'background',
    'surface', 'surfaceAlt', 'controlColor', 'text', 'mutedText', 'lineColor', 'accentText',
    'successColor', 'warningColor', 'dangerColor', 'infoColor', 'paletteVariants',
    'contrastGuard', 'dynamicAlbumTheme',
    'panelAlpha', 'panelBorderStrength', 'tileShadowStrength',
    'uiRoundness', 'glassBlur', 'glassSaturate',
    'bgDim', 'bgBlur', 'bgAurora', 'bgGrid', 'bgStatic', 'bgCustom'];
  // The optional semantic roles of the palette: null means "derive from
  // background/text" (see theme-palette.js). Importing a theme must treat a
  // missing role as that null, never as "keep the previous theme's value" —
  // Xenon-exported codes carry every key explicitly, so an omission only occurs
  // in codes from older versions or written by hand, and inheriting across
  // themes splices palettes: a comic pack's cream surface and paper-tuned status
  // colours once survived under a dark theme imported after it, flipping the
  // whole UI to light-tone while Settings claimed "dark" (and the merged result
  // was then snapshotted into the imported theme's gallery card, making the
  // corruption permanent). Mode switches already reset these
  // (APPEARANCE_COLOR_KEYS in settings.js); imports follow the same rule.
  const THEME_OPTIONAL_ROLE_KEYS = ['surface', 'surfaceAlt', 'controlColor', 'mutedText',
    'lineColor', 'accentText', 'successColor', 'warningColor', 'dangerColor', 'infoColor'];

  // Pure patch builder for a theme import: the declared keys, plus explicit
  // nulls for every optional role a colour-carrying code omits. Codes that carry
  // no colours at all (e.g. background-effects-only) leave the roles untouched.
  function themeImportPatch(data) {
    if (!data || typeof data !== 'object') return {};
    const patch = {};
    for (const k of THEME_KEYS) if (k in data) patch[k] = data[k];
    // A hand-written code may switch its backdrop with a plain yes or no. The
    // settings read an object, and would take anything else for the factory value.
    for (const k of ['bgAurora', 'bgGrid']) if (typeof data[k] === 'boolean') patch[k] = { enabled: data[k] };
    if (data.bgStatic === false) patch.bgStatic = { style: 'none' };
    const carriesPalette = ['accent', 'background', 'text', 'paletteVariants', ...THEME_OPTIONAL_ROLE_KEYS]
      .some((k) => k in data);
    if (carriesPalette) {
      for (const k of THEME_OPTIONAL_ROLE_KEYS) if (!(k in data)) patch[k] = null;
      // Same rule for the light/dark pair of a dual-palette theme: a single-tone
      // code that lands on top of one must clear it, or the previous theme's other
      // half would keep repainting the new palette on every OS/mode flip.
      if (!('paletteVariants' in data)) patch.paletteVariants = null;
      // And for the wallpaper: an older or hand-written code was made for a plain
      // backdrop, and the factory wallpaper would hide its background colour.
      if (!('bgStatic' in data)) patch.bgStatic = { style: 'none' };
    }
    return patch;
  }
  // Hard decode guard (pre-JSON.parse). Theme/page presets are tiny, but a deck
  // profile can embed photo key-faces as data: URLs (up to ~1.5MB per key), so
  // the cap is sized for those while still rejecting absurd payloads.
  const MAX_CODE_BYTES = 4 * 1024 * 1024;
  // Above this a code is impractical as a LINK (chat apps truncate); the share
  // dialog switches to file-first and offers a no-images variant.
  const LINK_SOFT_MAX = 100 * 1024;
  // Folder nesting cap for imported deck profiles: real decks are 1–2 levels;
  // 6 is generous. Also keeps a crafted deeply-nested payload from recursing
  // the normalizer into a stack overflow — folders past the cap are emptied.
  const DECK_MAX_FOLDER_DEPTH = 6;
  // What one package (bundle) code carries at most. Top-level so Node sees
  // them too: the AI preset builder (server/ai/ai-presets.js) checks against them.
  const BUNDLE_MAX_WIDGETS = 12;
  const BUNDLE_MAX_DECKS = 6;
  // A deck code may embed the packages its keys reference (sdkMacro/sdkHandler/
  // sdkState) — a smaller cap than a bundle: dependencies, not a distribution.
  const DECK_EMBED_MAX_WIDGETS = 4;
  // The box a Sparks buy asks for, by version: the hub refuses a sale without it
  // (BUY_CONSENT in its src/buy.js), and new wording is a new version on both sides.
  const BUY_CONSENT = 'item-2026-11';
  // The community catalog caps a share code at 4 MB (hub MAX_CODE, and
  // community-catalog.js MAX_CODE_BYTES). A pack is always shareable as a FILE
  // regardless, so this only gates the "publish to catalog" reach — the builder
  // warns rather than blocks.
  const CATALOG_CODE_MAX = 4 * 1024 * 1024;

  // ── Sound packs (kind 'sounds') ────────────────────────────────────────────
  // Caps mirror server/store-catalog/sound-packs.js (the authority) and are sized so an
  // exported pack stays publishable (the catalog's ceiling is a 4 MB code).
  const SOUNDS_MAX_CLIPS = 24;
  const SOUNDS_CLIP_MAX = 512 * 1024;                    // decoded bytes per clip
  const SOUNDS_PACK_MAX = Math.floor(1.4 * 1024 * 1024); // decoded bytes per pack
  const SOUNDS_PACK_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
  const SOUNDS_CLIP_EXTS = ['mp3', 'ogg', 'wav'];
  // The pack-relative playSound.file shape that survives deck-profile
  // export/import (mirrors PACK_FILE_RE in server/store-catalog/sound-packs.js).
  const PACK_SOUND_FILE_RE = /^packs\/[a-z0-9][a-z0-9-]{1,40}\/[a-z0-9][a-z0-9_-]{0,40}\.(?:mp3|ogg|wav)$/;
  // openApp launch arguments travel ("--incognito") unless one of them is a path.
  const LOCAL_PATH_RE = /[a-z]:[\\/]|\\\\\w|(^|[\s"'=])(~[\\/]|\/(users|home|mnt|media|volumes)\/)/i;
  // A shared key's link loses what names a person (a chat id, a phone, a token):
  // js/presets/share-link-privacy.js, loaded first.
  const LinkPrivacy = (typeof window !== 'undefined' && window.ShareLinkPrivacy)
    || (typeof require === 'function' ? require('./share-link-privacy.js') : null);

  // ── Icon packs (kind 'icons') ──────────────────────────────────────────────
  // Caps mirror server/store-catalog/icon-packs.js (the authority) so the builder gives the
  // same verdict the install boundary will.
  const ICONS_MAX_COUNT = 120;
  const ICONS_ICON_MAX = 24 * 1024;        // decoded bytes per icon
  const ICONS_PACK_MAX = 2 * 1024 * 1024;  // decoded bytes per pack
  const ICONS_PACK_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
  const ICONS_ICON_ID_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/;
  // Client copy of server/store-catalog/icon-packs.js svgProblem() — MUST MATCH byte for byte
  // (test/icon-packs.test.mjs asserts agreement on a verdict matrix). It exists
  // here only for instant feedback in the pack builder; the server re-checks on
  // install and is the authority.
  function iconSvgProblem(text) {
    const s = String(text || '');
    if (!s.trim()) return 'empty';
    const head = s.replace(/^﻿/, '').replace(/^\s*<\?xml[^>]*\?>/i, '').trimStart();
    if (!/^<svg[\s>]/i.test(head)) return 'not_svg';
    if (/<!doctype|<!entity/i.test(s)) return 'doctype';
    if (/<script/i.test(s)) return 'script';
    if (/<foreignobject/i.test(s)) return 'foreign_object';
    if (/<(iframe|embed|object|image|video|audio)[\s>/]/i.test(s)) return 'embedded_content';
    if (/[\s"'<\/]on[a-z]+\s*=/i.test(s)) return 'event_handler';
    if (/javascript:/i.test(s)) return 'javascript_uri';
    if (/data:text/i.test(s)) return 'data_text_uri';
    if (/@import/i.test(s)) return 'css_import';
    if (/attributename\s*=\s*["']?\s*(?:xlink:)?href\b/i.test(s)) return 'animated_href';
    const hrefRe = /(?:xlink:)?href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m;
    while ((m = hrefRe.exec(s))) {
      const value = (m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] || '').trim();
      if (!value.startsWith('#')) return 'external_href';
    }
    const urlRe = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
    while ((m = urlRe.exec(s))) {
      if (!String(m[2] || '').trim().startsWith('#')) return 'external_url';
    }
    return '';
  }
  // Derive a valid icon id from a filename ("Play Button.svg" → "play-button").
  function iconIdFromFilename(fileName) {
    const base = String(fileName || '').replace(/\.[^.]+$/, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 41);
    return ICONS_ICON_ID_RE.test(base) ? base : '';
  }
  // Make an id unique against `taken`. Terminates even at the 41-char cap: the
  // numeric suffix truncates the BASE, never itself (the naive `(id+'-2')
  // .slice(0,41)` spins forever once id is already 41 chars).
  function uniquePackItemId(base, taken) {
    let id = base;
    let n = 2;
    while (taken.includes(id)) {
      const suffix = '-' + n++;
      id = base.slice(0, 41 - suffix.length) + suffix;
    }
    return id;
  }

  // ── Code-locked presets (envelope encryption) ────────────────────────────
  // A locked preset carries the SAME inner preset code, but AES-GCM-encrypted
  // under a random content key; that key is then wrapped once per recipient
  // "unlock code" (PBKDF2 → AES-GCM). Anyone holding ONE of the codes can
  // unwrap the content key and decrypt the theme; without a valid code the
  // payload is unrecoverable (not merely gated by a bypassable UI check). The
  // codes are the only secret — the bundle itself is public/shareable.
  const LOCK_FORMAT = 1;
  // v2 "remote-locked": the bundle carries ONLY the ciphertext (no wrapped-key
  // list) plus a redeem target. The content key lives on the supporter hub and
  // is handed out per one-time supporter code via POST /api/community/redeem —
  // so there is no offline unlock path and codes can't be reused once spent.
  // v1 offline codes remain fully supported (giveaways, friends).
  const LOCK_FORMAT_REMOTE = 2;
  const REDEEM_ENTRY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/; // catalog entry id shape
  const PBKDF2_ITER = 210000;      // stretch a short human code against offline attack
  const LOCK_MAX_KEYS = 200;       // ceiling on codes per export (and on entries we'll try on import)
  const LOCK_MAX_ITER = 5000000;   // reject a crafted bundle asking for absurd KDF work
  // Unlock-code alphabet: 32 unambiguous symbols (no O/0/I/1), so byte & 31 is a
  // uniform pick. A code is 12 chars ≈ 60 bits — plenty behind PBKDF2 with no
  // online oracle. The pretty dashed form is only for display; keys derive from
  // the canonical (letters+digits, upper-case) form so dashes/spaces/case don't matter.
  const UNLOCK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  // ── UTF-8-safe base64url (works in the browser and under node for tests) ──
  function b64urlEncode(str) {
    let b64;
    if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(b64url) {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ── Binary base64 (standard, not url) for the optional embedded custom font ──
  // Chunked String.fromCharCode.apply so a MB-scale pack (icon/sound builders)
  // doesn't do a million single-char string appends on the main thread — the
  // naive char-by-char concat froze the dialog on the Xeneon Edge WebView.
  function bytesToBase64(bytes) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }
  function base64ToBytes(b64) {
    const bin = atob(String(b64 || ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  // A theme code stays share-friendly; only embed a font small enough to keep the
  // code usable (the decode cap is MAX_CODE_BYTES). Larger fonts still travel in a
  // full backup — the theme just exports colours-only with a heads-up.
  const THEME_FONT_EMBED_MAX = 2 * 1024 * 1024;
  const FONT_EXT_RE = /\.(woff2|woff|ttf|otf)$/i;
  // A package may carry the user's wallpaper picture (never a video: too big for a
  // code). A raster picture lands through POST /background on import, the same
  // validated, server-named path as a manual upload; a pasted SVG stays a data: URI
  // that normalizeSettings checks like any other.
  const WALLPAPER_EMBED_MAX = 2 * 1024 * 1024;
  // Smaller pictures travel untouched; larger ones are re-encoded to fit.
  const WALLPAPER_KEEP_MAX = 1024 * 1024;
  const WALLPAPER_EXT_BY_TYPE = Object.freeze({ 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' });
  const WALLPAPER_SVG_PREFIX = 'data:image/svg+xml;base64,';
  const WALLPAPER_SVG_MAX_CHARS = 512 * 1024;
  // Untrusted wallpaper from a code → { type, ext, name, data } | { type, name, url } | null.
  function wallpaperPayload(w) {
    if (!w || typeof w !== 'object') return null;
    const type = String(w.type || '');
    const name = String(w.name || '').trim().slice(0, 120);
    if (type === 'image/svg+xml') {
      const url = typeof w.url === 'string' ? w.url : '';
      if (!url.startsWith(WALLPAPER_SVG_PREFIX) || url.length > WALLPAPER_SVG_MAX_CHARS) return null;
      return { type, name, url };
    }
    const ext = WALLPAPER_EXT_BY_TYPE[type];
    const data = typeof w.data === 'string' ? w.data : '';
    if (!ext || !data || data.length > Math.ceil(WALLPAPER_EMBED_MAX / 3) * 4) return null;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
    return { type, ext, name, data };
  }

  // ── Pure format helpers (exported for unit tests) ─────────────────
  // Encode a preset into a compact, shareable code (base64url of the JSON envelope).
  function encodePreset(kind, name, data, meta) {
    const env = {
      xenonPreset: PRESET_FORMAT,
      exportedAt: (meta && meta.exportedAt) || '',
      appVersion: (meta && meta.appVersion) || '',
      // Geometry units of the exported data. Codes from pre-24-column installs
      // lack this field and are scaled ×2 on import (see applyPage).
      gridCols: 24,
      kind,
      name: String(name == null ? '' : name).slice(0, 60),
      data,
    };
    return b64urlEncode(JSON.stringify(env));
  }

  // Turn a shared string — a raw code, a full link (…#preset=CODE) or pasted
  // JSON — into its raw JSON string (still untrusted), or null. Shared by
  // decodePreset() and peekLocked() so both accept the exact same input forms.
  function extractPresetPayload(input) {
    if (typeof input !== 'string') return null;
    let s = input.trim();
    if (!s) return null;
    // A bare "preset=CODE" counts too: it is what a link in the address bar
    // becomes once its # is stripped on the way to the import.
    const m = s.match(/(?:^|[#?&])preset=([A-Za-z0-9_\-]+)/);
    if (m) s = m[1];
    let json;
    if (s.charAt(0) === '{') {
      json = s;
    } else {
      try { json = b64urlDecode(s); } catch { return null; }
    }
    if (!json || json.length > MAX_CODE_BYTES) return null;
    return json;
  }

  // Decode a shared string into a STRUCTURALLY valid envelope, or null. Payload
  // values are NOT trusted here; the caller re-normalizes them through the app's
  // normalizers before applying anything.
  function decodePreset(input) {
    const json = extractPresetPayload(input);
    if (json == null) return null;
    let env;
    try { env = JSON.parse(json); } catch { return null; }
    if (!env || typeof env !== 'object') return null;
    if (env.xenonPreset !== PRESET_FORMAT) return null;
    if (!PRESET_KINDS.includes(env.kind)) return null;
    if (!env.data || typeof env.data !== 'object') return null;
    return {
      kind: env.kind,
      name: typeof env.name === 'string' ? env.name.slice(0, 60) : '',
      appVersion: typeof env.appVersion === 'string' ? env.appVersion : '',
      gridCols: Number(env.gridCols) || 0,
      data: env.data,
    };
  }

  // ── Deck-profile helpers (pure; deps = { model, actions } so node tests can
  //    inject require'd DeckModel/DeckActions and the browser passes the
  //    window globals) ──────────────────────────────────────────────────────

  // Truncate folder nesting beyond `depth` levels (crafted payloads only; a
  // too-deep folder becomes a single empty page instead of recursing forever).
  function capFolderDepth(folder, depth) {
    if (!folder || typeof folder !== 'object' || !Array.isArray(folder.pages)) return;
    for (const page of folder.pages) {
      if (!page || !Array.isArray(page.keys)) continue;
      for (const key of page.keys) {
        if (!key || typeof key !== 'object' || key.kind !== 'folder') continue;
        if (depth <= 1) key.folder = { pages: [{ keys: [] }] };
        else capFolderDepth(key.folder, depth - 1);
      }
    }
  }

  // Walk every key of a profile tree (root + nested folders), calling fn(key).
  function eachProfileKey(profile, fn) {
    const walk = (folder) => {
      if (!folder || !Array.isArray(folder.pages)) return;
      for (const page of folder.pages) {
        if (!page || !Array.isArray(page.keys)) continue;
        for (const key of page.keys) {
          if (!key) continue;
          fn(key);
          if (key.kind === 'folder') walk(key.folder);
        }
      }
    };
    walk(profile && profile.root);
  }

  function countProfileKeys(profile) {
    let n = 0;
    eachProfileKey(profile, () => { n++; });
    return n;
  }

  // The copy of one action step that may leave this PC: the owner's own paths,
  // numbers and device ids emptied (DeckActions.PERSONAL_PARAMS). playSound keeps
  // its file only as a sound-pack ref (packs/<packId>/<clipId>.<ext>, the same on
  // every machine, see server/store-catalog/sound-packs.js).
  function withoutPersonalParams(action, A) {
    if (action.type === 'playSound') {
      return PACK_SOUND_FILE_RE.test(String(action.file || '')) ? action : { ...action, file: '' };
    }
    const out = { ...action };
    for (const name of (A.PERSONAL_PARAMS || {})[action.type] || []) if (name in out) out[name] = '';
    if (action.type === 'openApp' && LOCAL_PATH_RE.test(String(action.args || ''))) delete out.args;
    if (action.type === 'openUrl' && LinkPrivacy) out.url = LinkPrivacy.shareableLink(out.url);
    return out;
  }

  // How many keys of a sanitized profile arrive waiting for the receiver's own
  // app, file, number or device (DeckActions.needsSetup on any step).
  function keysToFinish(profile, deps) {
    const A = deps && deps.actions, M = deps && deps.model;
    if (!A || !M || typeof A.needsSetup !== 'function') return 0;
    let n = 0;
    eachProfileKey(profile, (key) => {
      if (key.kind !== 'action' || !key.triggers) return;
      if (M.KEY_TRIGGERS.some((slot) => A.triggerSteps(key.triggers[slot]).some((s) => A.needsSetup(s.action)))) n++;
    });
    return n;
  }

  // A hotkey step in a SHARED profile is a shortcut, never typing. Dropping
  // typeText was not enough on its own: `hotkey` accepts a bare letter, digit,
  // space or Enter (server/actions/registry-values.js normalizeKeys), so a key of
  // chained one-letter "combos" could spell a command into whatever has focus
  // and press Enter on it. A combo travels only when it holds a real modifier
  // (Ctrl, Alt, Win, or the Mac names for them), or when it presses a key that
  // types nothing: F1 to F24, Esc, the arrows and the page keys. Shift does not
  // count as a modifier here: Shift plus a letter is just a capital letter.
  const HOTKEY_HARD_MODS = new Set(['ctrl', 'control', 'alt', 'win', 'cmd', 'command', 'meta', 'super', 'option', 'opt']);
  const HOTKEY_INERT_KEYS = new Set(['esc', 'escape', 'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown', 'insert']);
  const SHARED_HOTKEY_MAX_STEPS = 3;
  function hotkeyParts(keys) {
    return String(keys == null ? '' : keys).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
  }
  // Never shared at all: the Windows key opens the system (Win+R is the Run
  // box, Win+X the admin menu), and a combo on Enter confirms whatever was put
  // there (Ctrl+Shift+Enter runs it as administrator). Three such steps,
  // Win+R, Ctrl+V, Ctrl+Shift+Enter, would run the clipboard. A user who wants
  // them builds the key in the Deck editor.
  const HOTKEY_SYSTEM_MODS = new Set(['win']);   // the only name the registry gives the Windows key
  function hotkeyTypesText(keys) {
    const parts = hotkeyParts(keys);
    if (!parts.length) return true;
    if (parts.some((p) => HOTKEY_SYSTEM_MODS.has(p))) return true;
    if (parts.includes('enter') || parts.includes('return')) return true;
    if (parts.some((p) => HOTKEY_HARD_MODS.has(p))) return false;
    const main = parts.filter((p) => p !== 'shift');
    if (main.length !== 1) return true;
    const k = main[0];
    if (/^f([1-9]|1[0-9]|2[0-4])$/.test(k)) return false;
    return !HOTKEY_INERT_KEYS.has(k);
  }
  // The distinct combos a (sanitized) profile presses, as written, so the
  // import review can name them ("ctrl+shift+m") instead of only counting them.
  function profileHotkeys(profile, deps) {
    const M = deps && deps.model, A = deps && deps.actions;
    if (!A || !M) return [];
    const out = [];
    eachProfileKey(profile, (key) => {
      if (key.kind !== 'action' || !key.triggers) return;
      for (const name of M.KEY_TRIGGERS) {
        for (const step of A.triggerSteps(key.triggers[name])) {
          if (step.action.type !== 'hotkey') continue;
          const combo = hotkeyParts(step.action.keys).join('+');
          if (combo && !out.includes(combo)) out.push(combo);
        }
      }
    });
    return out;
  }

  // Rebuild an untrusted deck profile into a clean { name, root } (no id — the
  // importer assigns a fresh one), or null. Everything is rebuilt, never
  // spread: the profile through DeckModel's normalizer (full 8×8 grid so no key
  // is truncated), then each key's triggers from scratch through the action
  // validator (unknown types dropped, params coerced onto the catalog), state
  // bindings restricted to the known read-only sources, and blob: images
  // cleared (they are session-local object URLs — dead on any other machine).
  function sanitizeDeckProfile(raw, deps) {
    const M = deps && deps.model, A = deps && deps.actions;
    if (!raw || typeof raw !== 'object' || !M || !A) return null;
    try {
      const src = { name: raw.name, root: raw.root && typeof raw.root === 'object' ? raw.root : null };
      if (!src.root) return null;
      capFolderDepth(src.root, DECK_MAX_FOLDER_DEPTH);
      const probe = M.normalizeDeckConfig({ cols: 8, rows: 8, profiles: [src], activeProfile: 'p' });
      const prof = probe.profiles[0];
      eachProfileKey(prof, (key) => {
        if (key.kind === 'action') {
          const rawTriggers = (key.triggers && typeof key.triggers === 'object') ? key.triggers : {};
          const clean = {};
          // Every slot a key can hold (DeckModel.KEY_TRIGGERS): press/release and
          // the cycle states get the same filtering, and the same disclosure, as tap.
          for (const name of M.KEY_TRIGGERS) {
            // runScript and typeText are LOCAL-only actions and must never travel
            // inside a shared preset: runScript launches an arbitrary script, and
            // typeText injects arbitrary keystrokes into whatever app is focused —
            // with '\n' mapped to a real Enter that's runScript-class (a key could
            // type a command into a terminal/Run box and execute it). Drop those
            // steps on export AND import; the importer adds their own. Every
            // other step keeps its action with the sharer's own paths, numbers
            // and device ids emptied (withoutPersonalParams): they are dead on
            // any other PC and would leak the sharer's user folder or contacts.
            let steps = A.triggerSteps(rawTriggers[name])
              .filter((s) => s.action && s.action.type !== 'runScript' && s.action.type !== 'typeText')
              .filter((s) => s.action.type !== 'hotkey' || !hotkeyTypesText(s.action.keys))
              .map((s) => ({ ...s, action: withoutPersonalParams(s.action, A) }));
            // typeText by another name: a chain of combos is a macro, and even
            // with every bare key gone a long one can drive a dialog the user
            // never meant to open. A shortcut a profile shares is a few keys at
            // most, so a slot holding more than that loses its combos.
            if (steps.filter((s) => s.action.type === 'hotkey').length > SHARED_HOTKEY_MAX_STEPS) {
              steps = steps.filter((s) => s.action.type !== 'hotkey');
            }
            const t = A.compactTrigger(steps);
            if (t) clean[name] = t;
          }
          key.triggers = clean;
          if (key.state && !(M.DECK_STATE_SOURCES || []).includes(key.state.source)) delete key.state;
          if (key.live && !(M.DECK_LIVE_SOURCES || []).includes(key.live.source)) delete key.live;
        }
        // A keyboard shortcut is this PC's own choice: a shared profile must not
        // grab a combination on somebody else's keyboard.
        delete key.shortcut;
        if (key.icon && typeof key.icon.value === 'string' && /^blob:/i.test(key.icon.value)) key.icon.value = '';
        if (key.bgImage && typeof key.bgImage.value === 'string' && /^blob:/i.test(key.bgImage.value)) delete key.bgImage;
        // The second face and the cycle faces carry icons too, under the same rule.
        for (const face of [key.stateStyle].concat(Array.isArray(key.cycle) ? key.cycle : [])) {
          if (face && face.icon && typeof face.icon.value === 'string' && /^blob:/i.test(face.icon.value)) delete face.icon;
        }
      });
      const out = { name: prof.name, root: prof.root };
      // The author's grid shape travels with the profile (per-profile grids), so
      // an import reproduces the intended composition instead of guessing from
      // the key count. Shapeless/legacy codes stay valid — the importer falls
      // back to the receiving deck's shape and grows to fit.
      const minDim = M.DECK_MIN || 1, maxDim = M.DECK_MAX || 8;
      const shapeCols = Math.round(Number(raw.cols)), shapeRows = Math.round(Number(raw.rows));
      if (shapeCols >= minDim && shapeCols <= maxDim) out.cols = shapeCols;
      if (shapeRows >= minDim && shapeRows <= maxDim) out.rows = shapeRows;
      // Per-profile presentation travels with the profile. Rebuild it through
      // DeckModel so enum values and decoration URLs are validated on BOTH
      // export and import; provenance flags are assigned locally on import.
      if (raw.look && typeof raw.look === 'object') {
        const normalized = M.normalizeDeckLook ? M.normalizeDeckLook(raw.look) : null;
        if (normalized) {
          const look = Object.assign({}, normalized);
          for (const field of ['wellImage', 'mediaStyle']) {
            if (look[field] && typeof look[field] === 'object') {
              look[field] = Object.assign({}, look[field]);
              delete look[field].imported;
            }
          }
          out.look = look;
        }
      }
      return out;
    } catch { return null; }
  }

  // Distinct SDK package ids a (sanitized) profile references — sdkMacro /
  // sdkHandler steps plus sdkState state/live bindings all carry "pkg/…" refs.
  // Used by the deck export to offer embedding those packages in the code.
  function profileSdkPackages(profile, deps) {
    const M = deps && deps.model, A = deps && deps.actions;
    if (!A || !M) return [];
    const out = new Set();
    const addRef = (ref) => {
      const s = String(ref || '');
      const i = s.indexOf('/');
      if (i > 0) out.add(s.slice(0, i));
    };
    eachProfileKey(profile, (key) => {
      if (key.kind === 'action' && key.triggers) {
        for (const name of M.KEY_TRIGGERS) {
          for (const step of A.triggerSteps(key.triggers[name])) {
            if (!step.action) continue;
            if (step.action.type === 'sdkMacro') addRef(step.action.macro);
            if (step.action.type === 'sdkHandler') addRef(step.action.handler);
          }
        }
      }
      if (key.state && key.state.source === 'sdkState') addRef(key.state.name);
      if (key.live && key.live.source === 'sdkState') addRef(key.live.name);
    });
    return Array.from(out);
  }

  // The registry action each slider target drives — so slider keys are
  // DISCLOSED in the import review with the same labels as button actions.
  const SLIDER_TARGET_ACTION = {
    volume: 'volume', appVolume: 'appVolume', spotifyVolume: 'spotifyVolume',
    obsInput: 'obsInputVolume', haLight: 'haLight',
    discordInput: 'discordInputVol', discordOutput: 'discordOutputVol',
  };

  // Which action types a (sanitized) profile contains, as [{ type, count }]
  // sorted by count — shown to the user BEFORE an imported profile is added.
  function profileActionSummary(profile, deps) {
    const M = deps && deps.model, A = deps && deps.actions;
    if (!A || !M) return [];
    const counts = new Map();
    eachProfileKey(profile, (key) => {
      // Slider keys drive real registry actions too — disclose them under the
      // same label as the equivalent button action (a profile of pure faders
      // must never review as "no actions").
      if (key.kind === 'slider' && key.slider && SLIDER_TARGET_ACTION[key.slider.target]) {
        const type = SLIDER_TARGET_ACTION[key.slider.target];
        counts.set(type, (counts.get(type) || 0) + 1);
        return;
      }
      if (key.kind !== 'action' || !key.triggers) return;
      for (const name of M.KEY_TRIGGERS) {
        for (const step of A.triggerSteps(key.triggers[name])) {
          counts.set(step.action.type, (counts.get(step.action.type) || 0) + 1);
        }
      }
    });
    return Array.from(counts, ([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
  }

  // A copy of the profile with every embedded picture removed (photo key-faces
  // and image icons fall back to the default glyph) — the "share without
  // images" variant when the full code is too big to travel as a link.
  function stripProfileImages(profile) {
    const copy = JSON.parse(JSON.stringify(profile));
    eachProfileKey(copy, (key) => {
      delete key.bgImage;
      if (key.icon && key.icon.type === 'image') key.icon = { type: 'emoji', value: '' };
    });
    return copy;
  }

  // ── Envelope-encryption helpers (Web Crypto; work in the browser and under
  //    node ≥ 20 for tests — both expose globalThis.crypto.subtle) ───────────
  const subtleCrypto = () => (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;

  // Canonical form a wrapping key derives from: letters+digits, upper-case, no
  // separators — so a user typing "xnab cdef-ghjk" unlocks "XN-ABCD-EFGH-JKLM".
  function canonCode(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  // A preset paste is a base64url code, a share link, or JSON — none of which
  // contain a canvas draw() contract. When someone pastes raw animated-background
  // source into Import (a very common mix-up — the code goes in the "Code" editor,
  // not here), decodePreset just returns null and they'd see a generic "not valid"
  // error. Detect the draw() shape so we can point them to the right field instead.
  function looksLikeBgCode(input) {
    const s = String(input == null ? '' : input);
    return /function\s+draw\s*\(|\bdraw\s*=\s*(?:function|\()|\bctx\s*\.\s*(?:fillRect|createLinearGradient|beginPath|drawImage|arc|stroke|fill|clearRect)\b|\brequestAnimationFrame\s*\(/.test(s);
  }

  // The mirror mix-up, and the more expensive one: pasting an UNLOCK code where
  // the preset goes. A limited drop is delivered as a personal file plus a
  // personal code, and "I have a code" opens this dialog empty — so the one
  // thing the user is holding is the code, and it is the one thing that cannot
  // go in this box (the redeem needs the entry id, which lives inside the
  // bundle). Left as a generic "not a valid preset code" it is a dead end with
  // no next step. Matches every code shape we issue after canonCode strips the
  // dashes: XN (offline access code), XS (supporter pass), XL (per-drop code).
  // No real preset code is 14 characters long, so this can never shadow one.
  function looksLikeUnlockCode(input) {
    return /^X[NSL][A-Z0-9]{12}$/.test(canonCode(input));
  }

  function randBytes(n) {
    const b = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) { crypto.getRandomValues(b); return b; }
    throw new Error('no-random');
  }

  // A display unlock code: XN-XXXX-XXXX-XXXX (12 random symbols, dashed).
  function makeUnlockCode() {
    const bytes = randBytes(12);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += UNLOCK_ALPHABET[bytes[i] & 31];
      if (i === 3 || i === 7) out += '-';
    }
    return 'XN-' + out;
  }

  // PBKDF2(code) → an AES-GCM key used to wrap/unwrap the content key.
  async function deriveWrapKey(code, salt, iterations) {
    const subtle = subtleCrypto();
    if (!subtle) throw new Error('no-webcrypto');
    const base = await subtle.importKey('raw', new TextEncoder().encode(canonCode(code)), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  // Lock an inner preset code into a shareable bundle + the list of unlock codes
  // (shown once to the exporter — never stored). `count` clamps to 1…LOCK_MAX_KEYS.
  async function lockPreset(innerPreset, meta, count) {
    const subtle = subtleCrypto();
    if (!subtle) throw new Error('no-webcrypto');
    const n = Math.max(1, Math.min(LOCK_MAX_KEYS, Math.floor(Number(count)) || 10));
    const codes = [];
    const seen = new Set();
    while (codes.length < n) { const c = makeUnlockCode(); if (!seen.has(c)) { seen.add(c); codes.push(c); } }

    const cek = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const rawCek = new Uint8Array(await subtle.exportKey('raw', cek));
    const contentIv = randBytes(12);
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: contentIv }, cek, new TextEncoder().encode(String(innerPreset))));

    const keys = [];
    for (const c of codes) {
      const salt = randBytes(16);
      const wk = await deriveWrapKey(c, salt, PBKDF2_ITER);
      const iv = randBytes(12);
      const wrapped = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, wk, rawCek));
      keys.push({ salt: bytesToBase64(salt), iv: bytesToBase64(iv), wrapped: bytesToBase64(wrapped) });
    }

    const env = {
      xenonLocked: LOCK_FORMAT,
      kind: (meta && PRESET_KINDS.includes(meta.kind)) ? meta.kind : 'theme',
      name: String((meta && meta.name) || '').slice(0, 60),
      appVersion: (meta && meta.appVersion) || '',
      exportedAt: (meta && meta.exportedAt) || '',
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITER },
      enc: { iv: bytesToBase64(contentIv), ct: bytesToBase64(ct) },
      keys,
    };
    return { code: b64urlEncode(JSON.stringify(env)), codes };
  }

  // A code handed over whole (catalog, link, assistant) skips the paste step and
  // lands on its review. A protected one still waits for its code, and one with
  // a performance note stays so the note is read first.
  function skipsPasteStep(prefill, perfWarning) {
    return !!prefill && !peekLocked(prefill) && perfWarning !== true;
  }

  // The assistant's drafts: a new version closes the dialogs of the previous one
  // first, so voice mode, which runs each call as it arrives, never stacks them.
  function makeDraftTracker() {
    const closes = new Set();
    let capturing = false;
    return {
      track(close) { if (capturing) closes.add(close); },
      forget(close) { closes.delete(close); },
      open(run) {
        for (const close of [...closes]) close();
        closes.clear();
        capturing = true;
        try { return run(); } finally { capturing = false; }
      },
    };
  }

  // Recognise a locked bundle (before asking for a code) and normalise it into a
  // trusted shape, or null. Rejects malformed / out-of-bounds envelopes so the
  // unlock path only ever iterates a sane set of entries.
  function peekLocked(input) {
    const json = extractPresetPayload(input);
    if (json == null) return null;
    let env;
    try { env = JSON.parse(json); } catch { return null; }
    if (!env || typeof env !== 'object') return null;
    // v2 remote-locked: ciphertext + redeem target only. The supporter code is
    // validated by the hub (one-time, device-capped), never against the bundle.
    if (env.xenonLocked === LOCK_FORMAT_REMOTE) {
      if (!PRESET_KINDS.includes(env.kind)) return null;
      const rEnc = env.enc;
      if (!rEnc || typeof rEnc.iv !== 'string' || typeof rEnc.ct !== 'string') return null;
      const entryId = env.redeem && typeof env.redeem.entryId === 'string' ? env.redeem.entryId : '';
      if (!REDEEM_ENTRY_ID_RE.test(entryId)) return null;
      // Which of the entry's keys this file was sealed with (the hub keeps one key
      // per published version). Absent on a file that predates versions.
      const kv = env.redeem && Number.isInteger(env.redeem.kv) && env.redeem.kv >= 1 && env.redeem.kv <= 1000
        ? env.redeem.kv : null;
      return {
        remote: true,
        entryId,
        kv,
        kind: env.kind,
        name: typeof env.name === 'string' ? env.name.slice(0, 60) : '',
        appVersion: typeof env.appVersion === 'string' ? env.appVersion : '',
        enc: { iv: rEnc.iv, ct: rEnc.ct },
      };
    }
    if (env.xenonLocked !== LOCK_FORMAT) return null;
    if (!PRESET_KINDS.includes(env.kind)) return null;
    const enc = env.enc;
    if (!enc || typeof enc.iv !== 'string' || typeof enc.ct !== 'string') return null;
    if (!Array.isArray(env.keys) || !env.keys.length || env.keys.length > LOCK_MAX_KEYS) return null;
    for (const k of env.keys) {
      if (!k || typeof k.salt !== 'string' || typeof k.iv !== 'string' || typeof k.wrapped !== 'string') return null;
    }
    const iters = Math.floor(Number(env.kdf && env.kdf.iterations));
    if (!(iters > 0 && iters <= LOCK_MAX_ITER)) return null;
    return {
      kind: env.kind,
      name: typeof env.name === 'string' ? env.name.slice(0, 60) : '',
      appVersion: typeof env.appVersion === 'string' ? env.appVersion : '',
      iterations: iters,
      enc: { iv: enc.iv, ct: enc.ct },
      keys: env.keys.map((k) => ({ salt: k.salt, iv: k.iv, wrapped: k.wrapped })),
    };
  }

  // Try `code` against every wrapped entry; on the one that unwraps, decrypt the
  // payload and return the inner preset string (a normal code, fed back through
  // decodePreset by the caller). Wrong/absent code → null. `locked` is a
  // peekLocked() result. AES-GCM auth failure is expected per non-matching entry.
  async function unlockPreset(locked, code) {
    const subtle = subtleCrypto();
    if (!subtle || !locked || !code || !canonCode(code)) return null;
    let cek = null;
    for (const entry of locked.keys) {
      try {
        const wk = await deriveWrapKey(code, base64ToBytes(entry.salt), locked.iterations);
        const rawCek = await subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(entry.iv) }, wk, base64ToBytes(entry.wrapped));
        cek = await subtle.importKey('raw', rawCek, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        break;
      } catch { /* not this entry's code — keep trying */ }
    }
    if (!cek) return null;
    try {
      const plain = await subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(locked.enc.iv) }, cek, base64ToBytes(locked.enc.ct));
      return new TextDecoder().decode(plain);
    } catch { return null; }
  }

  // v2 companion of unlockPreset: the raw content key arrives from the
  // supporter hub after a successful redemption; decrypt the payload with it.
  // `locked` is a peekLocked() result with remote:true. Bad key/data → null.
  async function unlockWithCek(locked, cekB64) {
    const subtle = subtleCrypto();
    if (!subtle || !locked || !locked.enc || typeof cekB64 !== 'string' || !cekB64) return null;
    try {
      const rawCek = base64ToBytes(cekB64);
      if (rawCek.length !== 32) return null;
      const cek = await subtle.importKey('raw', rawCek, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const plain = await subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(locked.enc.iv) }, cek, base64ToBytes(locked.enc.ct));
      return new TextDecoder().decode(plain);
    } catch { return null; }
  }

  // What a /api/community/update answer means for the file we hold. Pure, so the
  // rule that matters is testable without a browser: the key must open a file made
  // FOR THE ENTRY THAT WAS ASKED ABOUT. `code` is the public locked file ('' for a
  // limited copy, whose file is private and comes inside the answer); the entry id
  // inside whichever file is used has to equal `entryId`, or a key for one entry
  // could be pointed at another entry's file.
  //   { kind: 'current' }                    nothing newer
  //   { kind: 'open', inner, version }       the new version, decrypted, for the review dialog
  //   { kind: 'unreadable' }                 an answer that does not open its file
  //   { kind: 'not_linked' }                 the hub does not know this install as an owner
  //   { kind: 'offline' }                    no usable answer
  async function ownedUpdateOutcome(entryId, code, answer) {
    if (answer && answer.ok === true && answer.upToDate === true) return { kind: 'current' };
    if (answer && answer.ok === true && typeof answer.cek === 'string' && answer.cek) {
      const bundle = typeof answer.bundle === 'string' && answer.bundle ? answer.bundle : (typeof code === 'string' ? code : '');
      const locked = bundle ? peekLocked(bundle) : null;
      const inner = locked && locked.remote && locked.entryId === entryId ? await unlockWithCek(locked, answer.cek) : null;
      return inner
        ? { kind: 'open', inner, version: typeof answer.version === 'string' ? answer.version : '' }
        : { kind: 'unreadable' };
    }
    if (!answer || typeof answer !== 'object' || answer.error === 'network') return { kind: 'offline' };
    return { kind: 'not_linked' };
  }

  // ── Browser controller (dialogs + apply) ──────────────────────────
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const tr = (k, fb) => (typeof t === 'function' && t(k) && t(k) !== k) ? t(k) : fb;
    const stamp = () => { try { return new Date().toISOString(); } catch { return ''; } };
    // hubSettings is a shared-script-scope global from settings.js (a top-level
    // `let`, NOT window.hubSettings) — reach it by bare name, guarded.
    const HS = () => { try { return (typeof hubSettings !== 'undefined' && hubSettings) ? hubSettings : {}; } catch { return {}; } };
    const appVersion = () => { try { return String(window.APP_VERSION || HS().appVersion || ''); } catch { return ''; } };
    const toast = (title, message, type) => {
      if (window.XenonToast) window.XenonToast.show({ type: type || 'info', title, message: message || '', duration: 3600 });
    };
    let importSource = { source: 'import', sourceId: '', sourceVersion: '' };
    // An official Xenon drop from the Store is an install, not a code someone
    // shared. Only the words change: the review, the sandbox and the permission
    // approval stay the same.
    const isOfficialInstall = () => importSource.official === true;
    const importTitle = () => (isOfficialInstall() ? tr('preset_official_title', 'Official Xenon drop') : tr('preset_import_title', 'Import preset'));
    const importApplyLabel = () => (isOfficialInstall() ? tr('preset_official_apply', 'Install') : tr('preset_import_apply', 'Import'));
    const importDoneLabel = () => (isOfficialInstall() ? tr('gallery_installed', 'Installed') : tr('preset_import_ok', 'Preset imported'));
    const addUnique = (list, value) => { if (value && !list.includes(value)) list.push(value); };
    function newInstallTransaction(kind, name) {
      const id = 'xi_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      return {
        id,
        name: String(name || '').trim().slice(0, 60),
        kind,
        installedAt: Date.now(),
        source: importSource.source === 'catalog' ? 'catalog' : 'import',
        sourceId: importSource.sourceId || '',
        sourceVersion: importSource.sourceVersion || '',
        // A copy bought with Sparks carries its number (the hub's copyNo).
        ...(Number.isInteger(importSource.copyNo) && importSource.copyNo > 0 ? { copyNo: importSource.copyNo } : {}),
        // Opened with the pass trial: marked, with the theme to go back to.
        ...(importSource.trial === true ? {
          trial: true,
          prevThemeId: typeof findActiveThemeId === 'function' ? String(findActiveThemeId() || '') : '',
        } : {}),
        resources: {
          themeIds: [], pagePresetIds: [], pageIds: [], deckProfiles: [],
          deckPresetIds: [], widgetIds: [], ambientSceneIds: [], iconPackIds: [],
          soundPackIds: [], fontUrls: [],
          background: false,
        },
      };
    }
    // Count one install of a catalog entry, at most once per entry on this
    // machine. The "have I already reported this?" question is answered from the
    // receipts we are about to add to — which is the whole reason no identifier
    // is sent: dedup lives where the identity already is, and never leaves.
    // Fire-and-forget: a lost count must never affect the install itself.
    function reportCatalogInstall(tx, priorList) {
      if (!tx || tx.source !== 'catalog' || !tx.sourceId) return;
      // The server refuses this when the setting is off, so the check here is not
      // what protects the user — it is what keeps the switch honest at the point
      // of use, so nothing is even attempted once they have said no.
      if (HS().catalogStats !== true) return;
      if (priorList.some((r) => r && r.source === 'catalog' && r.sourceId === tx.sourceId)) return;
      try {
        fetch('/api/community/installed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entryId: tx.sourceId }),
        }).catch(() => {});
      } catch { /* ignore */ }
    }

    function commitInstallTransaction(tx) {
      if (!tx || typeof ContentInstalls === 'undefined' || !ContentInstalls.resourceCount(tx.resources)) return false;
      const list = Array.isArray(HS().contentInstalls) ? HS().contentInstalls.slice() : [];
      hubSettings = normalizeSettings(Object.assign({}, HS(), { contentInstalls: list.concat([tx]) }));
      if (typeof saveHubSettings === 'function') saveHubSettings();
      reportCatalogInstall(tx, list);   // `list` is the state BEFORE this receipt
      // Let an open surface react to the fresh receipt — notably the Store, which
      // now stays open across an install and re-reads its install index so the
      // card flips to "Installed" (community-gallery.js). Decoupled + best-effort.
      try {
        window.dispatchEvent(new CustomEvent('xenon-content-installed', {
          detail: {
            sourceId: (tx.source === 'catalog' && tx.sourceId) ? tx.sourceId : '',
            // For "Put on screen" after an install (js/store-catalog/place-installed.js).
            name: tx.name,
            widgetIds: tx.resources.widgetIds.slice(),
            sceneIds: tx.resources.ambientSceneIds.slice(),
            place: importSource.place === true,
          },
        }));
      } catch { /* CustomEvent unavailable — the Store still updates on its next open */ }
      return true;
    }
    async function runTrackedInstall(kind, name, work) {
      const tx = newInstallTransaction(kind, name);
      let result = null;
      try { result = await work(tx); } catch { result = null; }
      if (result !== false && result != null) commitInstallTransaction(tx);
      return result;
    }

    function linkFor(code) { try { return location.origin + '/#preset=' + code; } catch { return '#preset=' + code; } }

    // "Save as" where the browser has one (js/save-file.js), else a download.
    function download(filename, text, mime) {
      const type = mime || 'application/json';
      const S = window.XenonSaveFile;
      S.save({ name: filename, types: [type === 'text/plain' ? S.TEXT_TYPE : S.JSON_TYPE], make: async () => new Blob([text], { type }) })
        .catch(() => toast(tr('save_file_failed', 'Could not save the file'), '', 'error'));
    }
    async function copy(text) {
      try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
    }

    // ---- capture the current theme / page ----
    function currentTheme() {
      const s = HS();
      const out = {};
      for (const k of THEME_KEYS) if (k in s) out[k] = s[k];
      // The bar's style travels with the theme when it was changed; never the
      // buttons, the rails or where notifications go (TopbarLook.themePart).
      const bar = window.TopbarLook ? TopbarLook.themePart(s.topbarLook) : null;
      if (bar) out.topbarLook = bar;
      return out;
    }
    function layoutNow() {
      return (typeof getDashboardLayout === 'function') ? getDashboardLayout() : HS().dashboardLayout;
    }
    function pageName(page, index) {
      const nm = (page.name || (page.nameKey ? tr(page.nameKey, '') : '') || '').trim();
      return nm || (tr('preset_kind_page', 'Page') + ' ' + (index + 1));
    }
    // Every page in the current layout, with a display name and its widget count —
    // so the export picker can label each page and disable the empty ones.
    function listPages() {
      const layout = layoutNow();
      const DP = window.DashboardPresets;
      if (!layout || !Array.isArray(layout.pages) || !DP || typeof DP.capture !== 'function') return [];
      return layout.pages.map((p, i) => {
        let count = 0;
        try { const d = DP.capture(layout, 'page', null, p.id); count = (d && Array.isArray(d.items)) ? d.items.length : 0; }
        catch { count = 0; }
        return { id: p.id, name: pageName(p, i), count, imported: p.imported === true };
      });
    }
    function capturePage(pageId) {
      const layout = layoutNow();
      const DP = window.DashboardPresets;
      if (!layout || !DP || typeof DP.capture !== 'function') return null;
      const idx = (layout.pages || []).findIndex(p => p.id === pageId);
      if (idx < 0) return null;
      const data = DP.capture(layout, 'page', null, pageId);
      return { data, name: pageName(layout.pages[idx], idx) };
    }

    // ---- deck-profile export ----
    const deckDeps = () => ({ model: window.DeckModel, actions: window.DeckActions });

    // How many keys of a listed profile would arrive empty somewhere else.
    function templateKeysToFinish(entry) {
      const D = window.Deck;
      const tpl = (D && D.getProfileTemplate) ? D.getProfileTemplate(entry.instanceId, entry.profileId) : null;
      const prof = tpl ? sanitizeDeckProfile(tpl, deckDeps()) : null;
      return prof ? keysToFinish(prof, deckDeps()) : 0;
    }
    // The import preview says which keys need the receiver's own app, file or device.
    function appendKeysToFinish(body, profiles) {
      const n = profiles.reduce((sum, prof) => sum + keysToFinish(prof, deckDeps()), 0);
      if (!n) return;
      const line = document.createElement('p');
      line.className = 'preset-modal-desc';
      line.textContent = tr('preset_deck_finish', 'Keys to set up after import: {n}. They used apps, files or devices on the PC they came from, so they arrive empty: pick your own in the Deck editor.').replace('{n}', n);
      body.appendChild(line);
    }

    // Share one profile object (from the deck's profile menu, or the picker
    // below). Sanitized BEFORE encoding, so an exported code never carries
    // anything the validator wouldn't accept back.
    async function shareDeckProfile(profileObj) {
      // Redistribution guard: a profile that arrived via a share code is someone
      // else's work — only original creations may leave as a new code.
      if (profileObj && profileObj.imported === true) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      const prof = sanitizeDeckProfile(profileObj, deckDeps());
      if (!prof || !countProfileKeys(prof)) {
        toast(tr('preset_share_empty_deck', 'This profile is empty: nothing to share.'), '', 'error');
        return;
      }
      const name = prof.name || tr('preset_kind_deck', 'Deck profile');
      const finish = keysToFinish(prof, deckDeps());
      if (finish) toast(name, tr('preset_deck_finish_meta', 'to set up after import: {n}').replace('{n}', finish), 'info');
      const shareWith = (widgets) => {
        const data = widgets && widgets.length ? Object.assign({}, prof, { widgets }) : prof;
        openShareDialog('deck', name, encodePreset('deck', name, data, { exportedAt: stamp(), appVersion: appVersion() }), prof);
      };
      // Keys referencing installed SDK widgets (macros/handlers/states) work on
      // another machine only if those packages travel too — offer to embed them.
      // Only the user's OWN packages are offered: community-installed ones can't
      // be redistributed (the receiver finds them in the gallery instead — and
      // /sdk/export would refuse them server-side anyway).
      const referenced = profileSdkPackages(prof, deckDeps());
      let pkgs = referenced.slice(0, DECK_EMBED_MAX_WIDGETS);
      if (pkgs.length) {
        const meta = new Map((await listSdkWidgets()).map((w) => [w.id, w]));
        pkgs = pkgs.filter((id) => { const w = meta.get(id); return !w || w.exportable !== false; });
      }
      if (!pkgs.length) { shareWith(null); return; }
      const { body, close } = buildModal(tr('preset_deck_deps_title', 'Include the widgets this profile uses?'));
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_deck_deps_desc', 'Some keys use installed community widgets. Embedding them makes the shared code work out of the box (the receiver still reviews and approves each widget).');
      body.appendChild(desc);
      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      pkgs.forEach((id) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = id; chips.appendChild(c); });
      body.appendChild(chips);
      const row = actionRow();
      const skip = document.createElement('button');
      skip.type = 'button'; skip.className = 'settings-btn';
      skip.textContent = tr('preset_deck_deps_skip', 'Without widgets');
      skip.addEventListener('click', () => { close(); shareWith(null); });
      const inc = document.createElement('button');
      inc.type = 'button'; inc.className = 'settings-btn primary';
      inc.textContent = tr('preset_deck_deps_include', 'Include ({n})').replace('{n}', pkgs.length);
      inc.addEventListener('click', async () => {
        inc.disabled = true;
        const meta = await listSdkWidgets();
        const byId = new Map(meta.map((w) => [w.id, w]));
        const widgets = [];
        for (const id of pkgs) {
          try {
            const res = await fetch('/sdk/export/' + encodeURIComponent(id));
            const d = await res.json();
            if (!res.ok || !d.ok || !d.payload) continue;
            const w = byId.get(id) || {};
            widgets.push({
              id,
              name: String(w.name || id).slice(0, 60),
              surface: w.surface === 'ambient' ? 'ambient' : 'tile',
              version: String(w.version || '').slice(0, 20),
              actions: Array.isArray(w.actions) ? w.actions.slice() : [],
              hosts: Array.isArray(w.hosts) ? w.hosts.slice() : [],
              payload: d.payload,
            });
          } catch { /* a package that won't export is simply skipped */ }
        }
        close();
        shareWith(widgets);
      });
      row.appendChild(skip); row.appendChild(inc);
      body.appendChild(row);
    }

    // Settings → Share & Import entry: pick which profile (across every deck).
    function exportDeck() {
      const D = window.Deck;
      const all = (D && D.listAllDeckProfiles) ? D.listAllDeckProfiles() : [];
      if (!all.length) {
        toast(tr('preset_share_empty_deck', 'This profile is empty: nothing to share.'), '', 'error');
        return;
      }
      // Nothing of the user's own to share → say why instead of an all-disabled picker.
      if (!all.some(p => p.imported !== true)) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      if (all.length === 1) { doExportDeck(all[0]); return; }
      openDeckProfilePicker(all);
    }
    function doExportDeck(entry) {
      const D = window.Deck;
      const profile = (D && D.getProfileTemplate) ? D.getProfileTemplate(entry.instanceId, entry.profileId) : null;
      if (profile) shareDeckProfile(profile);
    }
    function openDeckProfilePicker(profiles) {
      const { body, close } = buildModal(tr('preset_deck_pick', 'Which profile do you want to share?'));
      const list = document.createElement('div');
      list.className = 'preset-page-list';
      profiles.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-page-item';
        btn.disabled = p.imported === true;   // imported = someone else's work → not re-shareable
        const nm = document.createElement('span');
        nm.className = 'preset-page-name';
        nm.textContent = p.name;
        const meta = document.createElement('span');
        meta.className = 'preset-page-meta';
        meta.textContent = p.imported === true
          ? tr('preset_imported_hint', 'imported: not shareable')
          : p.keys + ' ' + tr('preset_deck_keys', 'keys');
        btn.appendChild(nm); btn.appendChild(meta);
        btn.addEventListener('click', () => { close(); doExportDeck(p); });
        list.appendChild(btn);
      });
      body.appendChild(list);
    }

    // ---- export entry points ----
    // The live look counts as imported when it exactly matches a theme card that
    // arrived via a share code (tweak any token and it's a derivative — yours).
    function currentThemeImported() {
      try {
        if (typeof findActiveThemeId !== 'function' || typeof getCustomThemes !== 'function') return false;
        const id = findActiveThemeId();
        const card = getCustomThemes().find(x => x.id === id);
        return !!(card && card.imported === true);
      } catch { return false; }
    }
    // Current look + embedded custom typeface, ready to encode. Shared by the
    // single theme export and the bundle build so both codes are self-contained.
    // Skips the font (with a heads-up) if it's too big to stay a practical share
    // code — colours still export, and the font remains available via backup.
    async function themeExportData() {
      const data = currentTheme();
      const font = (typeof hubSettings !== 'undefined' && hubSettings) ? hubSettings.uiFont : null;
      // The colours of a tweaked look are yours; an imported animated background
      // or font inside it is not, so those stay behind.
      const fontImported = !!(font && font.url && typeof getCustomThemes === 'function'
        && getCustomThemes().some(card => card && card.imported === true && card.uiFont && card.uiFont.url === font.url));
      const bgImported = !!(data.bgCustom && data.bgCustom.imported === true);
      if (bgImported) delete data.bgCustom;
      if (bgImported || fontImported) {
        toast(tr('preset_export_parts_skipped', 'Parts of this theme came from someone else, so it was shared without them.'), '', 'info');
      }
      if (!fontImported && font && typeof font.url === 'string' && FONT_EXT_RE.test(font.url)) {
        try {
          const buf = await (await fetch(getFontSource(font))).arrayBuffer();
          if (buf.byteLength && buf.byteLength <= THEME_FONT_EMBED_MAX) {
            data.fontData = {
              data: bytesToBase64(new Uint8Array(buf)),
              ext: (font.url.match(FONT_EXT_RE)[1] || '').toLowerCase(),
              name: String(font.name || '').slice(0, 120),
            };
          } else {
            toast(tr('preset_font_too_large', 'Font too large to embed: the theme was shared without it.'), '', 'error');
          }
        } catch { /* font unreadable → export colours only */ }
      }
      return data;
    }
    // Whether the wallpaper can go in a package: 'ok', 'video' (too big for a
    // code), 'imported' (someone else's picture), or null when none is set.
    function wallpaperState() {
      const m = HS().backgroundMedia;
      if (!m || !m.url) return null;
      if (m.imported === true) return 'imported';
      if (/^video\//.test(String(m.type || ''))) return 'video';
      return 'ok';
    }
    // Draws the picture smaller until it fits; WebP where the WebView encodes it,
    // JPEG where it does not (Safari/WKWebView hands back PNG for image/webp).
    async function reencodeWallpaper(blob) {
      const bitmap = await createImageBitmap(blob);
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        for (const [side, quality] of [[3840, 0.86], [2560, 0.8], [1920, 0.75]]) {
          const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.round(bitmap.width * scale);
          canvas.height = Math.round(bitmap.height * scale);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          let out = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
          if (!out || out.type !== 'image/webp') out = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
          if (out && out.size <= WALLPAPER_EMBED_MAX) return out;
        }
        return null;
      } finally { bitmap.close(); }
    }
    // The wallpaper as a package carries it, or null when it cannot travel.
    async function wallpaperExportData() {
      if (wallpaperState() !== 'ok') return null;
      const m = HS().backgroundMedia;
      const name = String(m.name || '').slice(0, 120);
      if (m.url.startsWith('data:')) return wallpaperPayload({ type: 'image/svg+xml', name, url: m.url });
      try {
        const blob = await (await fetch(m.url)).blob();
        // An animated GIF would lose its motion on a canvas, so it travels as is.
        const keep = blob.type === 'image/gif' || (blob.size <= WALLPAPER_KEEP_MAX && WALLPAPER_EXT_BY_TYPE[blob.type]);
        const packed = keep ? blob : await reencodeWallpaper(blob);
        if (!packed || packed.size > WALLPAPER_EMBED_MAX) return null;
        const data = bytesToBase64(new Uint8Array(await packed.arrayBuffer()));
        return wallpaperPayload({ type: packed.type, name, data });
      } catch { return null; }
    }
    async function exportTheme() {
      if (currentThemeImported()) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      const name = tr('preset_share_theme_name', 'My theme');
      const data = await themeExportData();
      openShareDialog('theme', name, encodePreset('theme', name, data, { exportedAt: stamp(), appVersion: appVersion() }));
    }
    // Share only the code-defined animated background as its own compact code, so
    // it can be swapped in without carrying (or overwriting) a whole theme. Its
    // bundled images (data: URIs) ride along, so the shared background stays
    // self-contained — no external hosts, no dead links.
    function exportBg() {
      const cb = HS().bgCustom;
      const code = (cb && typeof cb.code === 'string') ? cb.code.trim() : '';
      if (!code) {
        toast(tr('preset_share_empty_bg', 'No animated background to share yet: create or pick one first.'), '', 'error');
        return;
      }
      // Redistribution guard: an imported background is someone else's work.
      if (cb.imported === true) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      const name = (cb && cb.name && String(cb.name).trim()) || tr('preset_kind_bg', 'Animated background');
      const data = { name, code };
      const assets = (window.CustomBg && CustomBg.sanitizeBgAssets) ? CustomBg.sanitizeBgAssets(cb.assets) : {};
      if (Object.keys(assets).length) data.assets = assets;
      // Frame-rate cap rides along only when the author moved it off the default,
      // so older codes stay byte-identical and older app versions just ignore it.
      if (window.CustomBg && CustomBg.sanitizeBgFps) {
        const fps = CustomBg.sanitizeBgFps(cb.fps);
        if (fps !== CustomBg.FPS_DEFAULT) data.fps = fps;
      }
      openShareDialog('bg', name, encodePreset('bg', name, data, { exportedAt: stamp(), appVersion: appVersion() }), null, data);
    }
    // Share the whole top bar: its look, style, buttons and rails.
    function exportTopbar() {
      const name = tr('preset_share_topbar_name', 'My top bar');
      const data = TopbarShare.of(HS());
      openShareDialog('topbar', name, encodePreset('topbar', name, data, { exportedAt: stamp(), appVersion: appVersion() }), null, data);
    }
    // Build & share a Deck icon pack: pick SVG/PNG files, name the pack, get a
    // share code. Every file is checked here with the same rules the install
    // boundary enforces (iconSvgProblem, size caps), so a creator sees a bad
    // icon immediately — not when their first user's import fails.
    function exportIcons() {
      const { body, close } = buildModal(tr('iconpack_builder_title', 'Create icon pack'));
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('iconpack_builder_desc', 'Pick SVG or PNG icons (each up to 24 KB). Whoever imports the pack gets them as a new section in the Deck key icon picker.');
      body.appendChild(desc);

      const fieldRow = (labelKey, fallback, value, placeholder) => {
        const lab = document.createElement('label');
        lab.className = 'preset-unlock-label';
        const txt = document.createElement('span');
        txt.textContent = tr(labelKey, fallback);
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'preset-unlock-field';
        inp.value = value || '';
        if (placeholder) inp.placeholder = placeholder;
        lab.appendChild(txt); lab.appendChild(inp);
        body.appendChild(lab);
        return inp;
      };
      const nameField = fieldRow('iconpack_builder_name', 'Pack name', '', tr('iconpack_builder_name_ph', 'My icons'));
      const idField = fieldRow('iconpack_builder_id', 'Pack id', '', 'my-icons');
      const authorField = fieldRow('iconpack_builder_author', 'Author', '', '');
      const versionField = fieldRow('iconpack_builder_version', 'Version', '1.0.0', '1.0.0');
      // Keep the id in step with the name until the creator edits it by hand.
      let idTouched = false;
      idField.addEventListener('input', () => { idTouched = true; });
      nameField.addEventListener('input', () => {
        if (!idTouched) idField.value = iconIdFromFilename(nameField.value + '.x');
      });

      // Added icons: { id, label, type, data(base64), preview(dataURI) }.
      const icons = [];
      const listEl = document.createElement('div');
      listEl.className = 'preset-iconpack-list';
      const status = document.createElement('p');
      status.className = 'preset-modal-desc';
      const paintStatus = () => {
        const total = icons.reduce((s, ic) => s + Math.ceil(ic.data.length * 3 / 4), 0);
        status.textContent = icons.length
          ? icons.length + ' / ' + ICONS_MAX_COUNT + ', ' + Math.max(1, Math.round(total / 1024)) + ' KB'
          : tr('iconpack_builder_empty', 'No icons added yet.');
      };
      const paintList = () => {
        listEl.textContent = '';
        icons.forEach((ic, i) => {
          const row = document.createElement('span');
          row.className = 'preset-deck-act preset-iconpack-item';
          const img = document.createElement('img');
          img.src = ic.preview; img.alt = ''; img.width = 18; img.height = 18;
          const lab = document.createElement('span');
          lab.textContent = ic.id;
          const del = document.createElement('button');
          del.type = 'button'; del.className = 'preset-iconpack-del'; del.textContent = '×';
          del.setAttribute('aria-label', tr('iconpack_builder_remove', 'Remove'));
          del.addEventListener('click', () => { icons.splice(i, 1); paintList(); paintStatus(); });
          row.append(img, lab, del);
          listEl.appendChild(row);
        });
        paintStatus();
      };
      paintStatus();
      body.appendChild(status);
      body.appendChild(listEl);

      const file = document.createElement('input');
      file.type = 'file'; file.multiple = true;
      file.accept = '.svg,.png,image/svg+xml,image/png';
      file.style.display = 'none';
      file.addEventListener('change', async () => {
        const picked = Array.from(file.files || []);
        file.value = '';
        for (const f of picked) {
          if (icons.length >= ICONS_MAX_COUNT) { toast(tr('iconpack_builder_full', 'Pack is full (120 icons).'), '', 'error'); break; }
          const ext = (f.name.match(/\.([^.]+)$/) || [])[1];
          const type = /^svg$/i.test(ext) ? 'svg' : /^png$/i.test(ext) ? 'png' : '';
          if (!type) { toast(tr('iconpack_builder_badtype', 'Only .svg and .png icons are supported.'), f.name, 'error'); continue; }
          if (f.size > ICONS_ICON_MAX) { toast(tr('iconpack_builder_toobig', 'Icon over 24 KB: export a smaller one.'), f.name, 'error'); continue; }
          let bytes;
          try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { continue; }
          if (type === 'svg') {
            const problem = iconSvgProblem(new TextDecoder().decode(bytes));
            if (problem) {
              toast(tr('iconpack_builder_invalid_svg', 'SVG rejected: it contains scripts, external links or embedded content.'), f.name + ': ' + problem, 'error');
              continue;
            }
          }
          const total = icons.reduce((s, ic) => s + Math.ceil(ic.data.length * 3 / 4), 0) + bytes.length;
          if (total > ICONS_PACK_MAX) { toast(tr('iconpack_builder_packfull', 'Pack over 2 MB: remove some icons first.'), f.name, 'error'); continue; }
          const id = uniquePackItemId(iconIdFromFilename(f.name) || ('icon-' + (icons.length + 1)), icons.map(ic => ic.id));
          const data = bytesToBase64(bytes);
          icons.push({
            id, label: id, type, data,
            preview: 'data:' + (type === 'svg' ? 'image/svg+xml' : 'image/png') + ';base64,' + data,
          });
        }
        paintList();
      });
      body.appendChild(file);

      const row = actionRow();
      const addBtn = document.createElement('button');
      addBtn.type = 'button'; addBtn.className = 'settings-btn';
      addBtn.textContent = tr('iconpack_builder_add', 'Add icons…');
      addBtn.addEventListener('click', () => file.click());
      const goBtn = document.createElement('button');
      goBtn.type = 'button'; goBtn.className = 'settings-btn primary';
      goBtn.textContent = tr('iconpack_builder_create', 'Create share code');
      goBtn.addEventListener('click', () => {
        const name = nameField.value.trim().slice(0, 60);
        const id = idField.value.trim();
        if (!name) { nameField.focus(); return; }
        if (!ICONS_PACK_ID_RE.test(id)) {
          toast(tr('iconpack_builder_badid', 'Pack id must be lowercase letters, digits and dashes (2–41 chars).'), '', 'error');
          idField.focus(); return;
        }
        if (!icons.length) { toast(tr('iconpack_builder_empty', 'No icons added yet.'), '', 'error'); return; }
        const version = /^[0-9]+(\.[0-9]+){0,3}$/.test(versionField.value.trim()) ? versionField.value.trim() : '1.0.0';
        const data = {
          manifest: { id, name, author: authorField.value.trim().slice(0, 40), version },
          icons: icons.map(ic => ({ id: ic.id, label: ic.label, type: ic.type, data: ic.data })),
        };
        const code = encodePreset('icons', name, data, { exportedAt: stamp(), appVersion: appVersion() });
        close();
        // base64url re-encoding of already-base64 icon data inflates the code
        // well past the raw pack size — warn if it outgrows the catalog ceiling
        // (still fully shareable as a file / link).
        if (code.length > CATALOG_CODE_MAX) toast(tr('pack_too_big_for_catalog', 'This pack is too large to publish to the catalog, but you can still share it as a file or link.'), '', 'info');
        openShareDialog('icons', name, code);
      });
      row.appendChild(addBtn); row.appendChild(goBtn);
      body.appendChild(row);
    }
    // Build & share a soundboard pack: pick audio clips, name the pack, get a
    // share code. Checks mirror the install boundary (format by extension, size
    // caps) and the running total warns before the code outgrows the catalog.
    function exportSounds() {
      const { body, close } = buildModal(tr('soundpack_builder_title', 'Create sound pack'));
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('soundpack_builder_desc', 'Pick MP3, OGG or WAV clips (each up to 512 KB, 1.4 MB per pack). Whoever imports the pack can play them from Deck keys and widgets, and shared Deck profiles keep their sounds.');
      body.appendChild(desc);

      const fieldRow = (labelKey, fallback, value, placeholder) => {
        const lab = document.createElement('label');
        lab.className = 'preset-unlock-label';
        const txt = document.createElement('span');
        txt.textContent = tr(labelKey, fallback);
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'preset-unlock-field';
        inp.value = value || '';
        if (placeholder) inp.placeholder = placeholder;
        lab.appendChild(txt); lab.appendChild(inp);
        body.appendChild(lab);
        return inp;
      };
      const nameField = fieldRow('iconpack_builder_name', 'Pack name', '', tr('soundpack_builder_name_ph', 'My sounds'));
      const idField = fieldRow('iconpack_builder_id', 'Pack id', '', 'my-sounds');
      const authorField = fieldRow('iconpack_builder_author', 'Author', '', '');
      const versionField = fieldRow('iconpack_builder_version', 'Version', '1.0.0', '1.0.0');
      let idTouched = false;
      idField.addEventListener('input', () => { idTouched = true; });
      nameField.addEventListener('input', () => {
        if (!idTouched) idField.value = iconIdFromFilename(nameField.value + '.x');
      });

      // Added clips: { id, label, ext, data(base64) }.
      const clips = [];
      const listEl = document.createElement('div');
      listEl.className = 'preset-iconpack-list';
      const status = document.createElement('p');
      status.className = 'preset-modal-desc';
      const totalBytes = () => clips.reduce((s, c) => s + Math.ceil(c.data.length * 3 / 4), 0);
      const paintStatus = () => {
        const total = totalBytes();
        status.textContent = clips.length
          ? clips.length + ' / ' + SOUNDS_MAX_CLIPS + ', ' + Math.max(1, Math.round(total / 1024)) + ' / ' + Math.round(SOUNDS_PACK_MAX / 1024) + ' KB'
          : tr('soundpack_builder_empty', 'No clips added yet.');
      };
      const paintList = () => {
        listEl.textContent = '';
        clips.forEach((c, i) => {
          const row = document.createElement('span');
          row.className = 'preset-deck-act preset-iconpack-item';
          const lab = document.createElement('span');
          lab.textContent = c.id + '.' + c.ext;
          const del = document.createElement('button');
          del.type = 'button'; del.className = 'preset-iconpack-del'; del.textContent = '×';
          del.setAttribute('aria-label', tr('iconpack_builder_remove', 'Remove'));
          del.addEventListener('click', () => { clips.splice(i, 1); paintList(); paintStatus(); });
          row.append(lab, del);
          listEl.appendChild(row);
        });
        paintStatus();
      };
      paintStatus();
      body.appendChild(status);
      body.appendChild(listEl);

      const file = document.createElement('input');
      file.type = 'file'; file.multiple = true;
      file.accept = '.mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav';
      file.style.display = 'none';
      file.addEventListener('change', async () => {
        const picked = Array.from(file.files || []);
        file.value = '';
        for (const f of picked) {
          if (clips.length >= SOUNDS_MAX_CLIPS) { toast(tr('soundpack_builder_full', 'Pack is full (24 clips).'), '', 'error'); break; }
          const ext = ((f.name.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
          if (!SOUNDS_CLIP_EXTS.includes(ext)) { toast(tr('soundpack_builder_badtype', 'Only .mp3, .ogg and .wav clips are supported.'), f.name, 'error'); continue; }
          if (f.size > SOUNDS_CLIP_MAX) { toast(tr('soundpack_builder_toobig', 'Clip over 512 KB: export a shorter or more compressed one.'), f.name, 'error'); continue; }
          if (totalBytes() + f.size > SOUNDS_PACK_MAX) { toast(tr('soundpack_builder_packfull', 'Pack over 1.4 MB: remove some clips first.'), f.name, 'error'); continue; }
          let bytes;
          try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { continue; }
          const id = uniquePackItemId(iconIdFromFilename(f.name) || ('clip-' + (clips.length + 1)), clips.map(c => c.id));
          clips.push({ id, label: id, ext, data: bytesToBase64(bytes) });
        }
        paintList();
      });
      body.appendChild(file);

      const row = actionRow();
      const addBtn = document.createElement('button');
      addBtn.type = 'button'; addBtn.className = 'settings-btn';
      addBtn.textContent = tr('soundpack_builder_add', 'Add clips…');
      addBtn.addEventListener('click', () => file.click());
      const goBtn = document.createElement('button');
      goBtn.type = 'button'; goBtn.className = 'settings-btn primary';
      goBtn.textContent = tr('iconpack_builder_create', 'Create share code');
      goBtn.addEventListener('click', () => {
        const name = nameField.value.trim().slice(0, 60);
        const id = idField.value.trim();
        if (!name) { nameField.focus(); return; }
        if (!SOUNDS_PACK_ID_RE.test(id)) {
          toast(tr('iconpack_builder_badid', 'Pack id must be lowercase letters, digits and dashes (2–41 chars).'), '', 'error');
          idField.focus(); return;
        }
        if (!clips.length) { toast(tr('soundpack_builder_empty', 'No clips added yet.'), '', 'error'); return; }
        const version = /^[0-9]+(\.[0-9]+){0,3}$/.test(versionField.value.trim()) ? versionField.value.trim() : '1.0.0';
        const data = {
          manifest: { id, name, author: authorField.value.trim().slice(0, 40), version },
          clips: clips.map(c => ({ id: c.id, label: c.label, ext: c.ext, data: c.data })),
        };
        const code = encodePreset('sounds', name, data, { exportedAt: stamp(), appVersion: appVersion() });
        close();
        if (code.length > CATALOG_CODE_MAX) toast(tr('pack_too_big_for_catalog', 'This pack is too large to publish to the catalog, but you can still share it as a file or link.'), '', 'info');
        openShareDialog('sounds', name, code);
      });
      row.appendChild(addBtn); row.appendChild(goBtn);
      body.appendChild(row);
    }
    // Export a page. With more than one page, ask WHICH page first (defaulting the
    // highlight to the one you're viewing) instead of silently taking the current one.
    function exportPage() {
      const pages = listPages();
      if (!pages.some(p => p.count > 0)) {
        toast(tr('preset_share_empty_page', 'This page is empty: nothing to share.'), '', 'error');
        return;
      }
      // Only imported pages left → say why instead of an all-disabled picker.
      if (!pages.some(p => p.count > 0 && !p.imported)) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      if (pages.length === 1) { doExportPage(pages[0].id); return; }
      const pager = window.DashboardPager;
      const curId = (pager && pager.getCurrentPage && pager.getCurrentPage()) || '';
      openPagePicker(pages, curId);
    }
    // Per-tile decoration images uploaded locally live at /uploads/tileasset-* —
    // machine-local paths that don't exist on anyone else's install. Before a page
    // (or bundle) leaves as a code, inline those into base64 data: URIs so the
    // shared layout is self-contained. Curated `preset` ids and existing data: URIs
    // are already portable and untouched. Destination caps mirror normalizeTileDecor
    // (bg ≤1.5M, frame/overlay ≤900k chars, ~3.2M total under the 4MB envelope), so
    // nothing inlined here is rejected on import. Mutates items; resolves true if
    // anything had to be dropped for size/read failure.
    async function _fetchAsDataUri(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error('asset unreadable');
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onerror = () => reject(new Error('read failed'));
        fr.onload = () => resolve(String(fr.result || ''));
        fr.readAsDataURL(blob);
      });
    }
    async function inlineDecorAssets(items) {
      if (!Array.isArray(items)) return false;
      let total = 0; let warned = false;
      const cache = new Map();
      const conv = async (src, maxChars) => {
        if (typeof src !== 'string' || !src.startsWith('/uploads/')) return src;
        const key = src + '|' + maxChars;
        if (cache.has(key)) return cache.get(key);
        let out = '';
        try {
          const uri = await _fetchAsDataUri(src);
          if (uri.length <= maxChars && total + uri.length <= 3200000) { total += uri.length; out = uri; }
          else warned = true;
        } catch { warned = true; }
        cache.set(key, out); return out;
      };
      for (const it of items) {
        if (!it || !it.style || !it.style.decor) continue;
        // capturePage hands back a LIVE reference to the tile's style; clone it so
        // inlining images here never rewrites the running layout on disk.
        it.style = JSON.parse(JSON.stringify(it.style));
        const d = it.style.decor;
        // Drop only the image when it can't inline — a gradient living alongside
        // it is byte-free and must survive in the shared code (same rule as frame).
        if (d.bg && d.bg.src) { d.bg.src = await conv(d.bg.src, 1400000); if (!d.bg.src) { delete d.bg.src; if (!d.bg.grad) delete d.bg; } }
        if (d.frame && d.frame.src) { d.frame.src = await conv(d.frame.src, 850000); if (!d.frame.src && !d.frame.preset) delete d.frame; }
        if (Array.isArray(d.overlays)) {
          for (const ov of d.overlays) { if (ov && ov.src) ov.src = await conv(ov.src, 850000); }
          d.overlays = d.overlays.filter(ov => ov && (ov.preset || ov.src));
          if (!d.overlays.length) delete d.overlays;
        }
      }
      return warned;
    }
    async function doExportPage(pageId) {
      // Redistribution guard: a page inserted from a shared preset is someone
      // else's layout — only original pages may leave as a new code.
      const meta = listPages().find(p => p.id === pageId);
      if (meta && meta.imported) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      const cp = capturePage(pageId);
      if (!cp || !cp.data || !Array.isArray(cp.data.items) || !cp.data.items.length) {
        toast(tr('preset_share_empty_page', 'This page is empty: nothing to share.'), '', 'error');
        return;
      }
      const dropped = await inlineDecorAssets(cp.data.items);
      if (dropped) toast(tr('preset_decor_too_large', 'Some widget images were too large to fit in the code and were left out.'), '', 'error');
      const name = cp.name || tr('preset_kind_page', 'Page');
      openShareDialog('page', name, encodePreset('page', name, cp.data, { exportedAt: stamp(), appVersion: appVersion() }));
    }

    function openPagePicker(pages, currentId) {
      const { body, close } = buildModal(tr('preset_pick_title', 'Which page do you want to share?'));
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_pick_desc', 'Pick the page to export as a preset.');
      body.appendChild(desc);

      const list = document.createElement('div');
      list.className = 'preset-page-list';
      pages.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-page-item';
        btn.disabled = !p.count || p.imported === true;

        const nm = document.createElement('span');
        nm.className = 'preset-page-name';
        nm.textContent = p.name;
        if (p.id === currentId) {
          const cur = document.createElement('span');
          cur.className = 'preset-page-cur';
          cur.textContent = tr('preset_pick_current', 'current');
          nm.appendChild(cur);
        }

        const meta = document.createElement('span');
        meta.className = 'preset-page-meta';
        meta.textContent = p.imported === true
          ? tr('preset_imported_hint', 'imported: not shareable')
          : p.count
            ? p.count + ' ' + tr('preset_pick_widgets', 'widgets')
            : tr('preset_pick_empty', 'empty');

        btn.appendChild(nm);
        btn.appendChild(meta);
        if (p.count) btn.addEventListener('click', () => { close(); doExportPage(p.id); });
        list.appendChild(btn);
      });
      body.appendChild(list);
    }

    // ---- bundle ("Pacchetto Xenon") export ----
    // A package is a bundle of EVERYTHING you'd hand someone to reproduce your
    // whole setup: theme (font included), page layouts, Deck profiles, the
    // animated background, and your own widgets/Ambient scenes — in one
    // code/file. Widgets travel as their validated file payload (GET
    // /sdk/export) and re-install through the same server boundary. Only the
    // user's OWN creations are packable: imported items show up disabled.
    // The caps (BUNDLE_MAX_WIDGETS and friends) sit at the top of the file.

    async function listSdkWidgets() {
      try {
        const res = await fetch('/sdk/widgets');
        const d = await res.json();
        return (d && Array.isArray(d.packages)) ? d.packages : [];
      } catch { return []; }
    }

    // Present a checklist of everything installable into a bundle and let the user
    // pick. Nothing is captured until they confirm — widget payloads are only
    // fetched for the ones they keep.
    async function exportBundle() {
      const pages = listPages();
      const widgets = await listSdkWidgets();
      const D = window.Deck;
      const decks = (D && D.listAllDeckProfiles) ? D.listAllDeckProfiles() : [];
      openBundlePicker(pages, widgets, decks);
    }

    function checkRow(labelText, metaText, checked, disabled) {
      const row = document.createElement('label');
      row.className = 'preset-check-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!checked && !disabled;
      cb.disabled = !!disabled;
      const main = document.createElement('span');
      main.className = 'preset-check-main';
      const nm = document.createElement('span');
      nm.className = 'preset-check-name';
      nm.textContent = labelText;
      main.appendChild(nm);
      if (metaText) {
        const meta = document.createElement('span');
        meta.className = 'preset-check-meta';
        meta.textContent = metaText;
        main.appendChild(meta);
      }
      row.appendChild(cb); row.appendChild(main);
      return { row, cb };
    }

    function groupLabel(text) {
      const el = document.createElement('div');
      el.className = 'preset-check-group';
      el.textContent = text;
      return el;
    }

    function openBundlePicker(pages, widgets, decks) {
      const { body, close } = buildModal(tr('preset_bundle_title', 'Create a package'));
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_bundle_desc', 'Everything you created (theme, pages, Deck profiles, background, widgets and Ambient scenes) in one code or file. Pick what to include.');
      body.appendChild(desc);

      // The package's name is what the Store and whoever imports it will see, so it
      // is asked for here instead of stamped with a default nobody reads.
      const nameLabel = document.createElement('label');
      nameLabel.className = 'preset-unlock-label';
      const nameText = document.createElement('span');
      nameText.textContent = tr('preset_bundle_name', 'Package name');
      const nameField = document.createElement('input');
      nameField.type = 'text';
      nameField.className = 'preset-unlock-field';
      nameField.maxLength = 60;
      nameField.addEventListener('input', () => nameField.classList.remove('need'));
      nameLabel.appendChild(nameText); nameLabel.appendChild(nameField);
      body.appendChild(nameLabel);

      const list = document.createElement('div');
      list.className = 'preset-check-list';
      const importedMeta = tr('preset_imported_hint', 'imported: not shareable');
      // Live summary: every checkbox reports its kind so the footer can say
      // exactly what the package will contain, at a glance.
      const tracked = [];
      let hasImported = false;
      const track = (cb, kind) => { tracked.push({ cb, kind }); cb.addEventListener('change', refreshSummary); };

      // Theme (the current look; blocked when it IS an imported theme).
      list.appendChild(groupLabel(tr('preset_kind_theme', 'Theme')));
      const themeImported = currentThemeImported();
      hasImported = hasImported || themeImported;
      const themeRow = checkRow(tr('preset_bundle_theme', 'Colours & style'),
        themeImported ? importedMeta : tr('preset_bundle_theme_meta', 'current appearance'), true, themeImported);
      track(themeRow.cb, 'theme');
      list.appendChild(themeRow.row);

      // The wallpaper picture, optional: shown whenever one is set, so a video or
      // someone else's picture says why it stays behind instead of vanishing.
      const wallState = wallpaperState();
      let wallRow = null;
      if (wallState) {
        const off = wallState !== 'ok';
        hasImported = hasImported || wallState === 'imported';
        const meta = wallState === 'imported' ? importedMeta
          : wallState === 'video' ? tr('preset_bundle_wallpaper_video', 'a video is too big for a package')
            : String(HS().backgroundMedia.name || '');
        wallRow = checkRow(tr('preset_bundle_wallpaper', 'Wallpaper picture'), meta, !off, off);
        track(wallRow.cb, 'wallpaper');
        list.appendChild(wallRow.row);
      }

      // Pages — one row each; empty and imported pages disabled.
      const pageRows = [];
      if (pages.length) {
        list.appendChild(groupLabel(tr('preset_bundle_pages', 'Pages')));
        pages.forEach((p) => {
          const off = !p.count || p.imported === true;
          hasImported = hasImported || p.imported === true;
          const meta = p.imported === true ? importedMeta
            : p.count ? p.count + ' ' + tr('preset_pick_widgets', 'widgets')
              : tr('preset_pick_empty', 'empty');
          const r = checkRow(p.name, meta, !off, off);
          track(r.cb, 'page');
          list.appendChild(r.row);
          pageRows.push({ id: p.id, cb: r.cb });
        });
      }

      // Deck profiles — sanitized like a single deck export; imported ones disabled.
      const deckRows = [];
      if (decks && decks.length) {
        list.appendChild(groupLabel(tr('preset_bundle_decks', 'Deck profiles')));
        decks.slice(0, BUNDLE_MAX_DECKS).forEach((p) => {
          const off = p.imported === true;
          hasImported = hasImported || off;
          const finish = off ? 0 : templateKeysToFinish(p);
          const meta = off ? importedMeta : p.keys + ' ' + tr('preset_deck_keys', 'keys')
            + (finish ? ', ' + tr('preset_deck_finish_meta', 'to set up after import: {n}').replace('{n}', finish) : '');
          const r = checkRow(p.name, meta, !off, off);
          track(r.cb, 'deck');
          list.appendChild(r.row);
          deckRows.push({ instanceId: p.instanceId, profileId: p.profileId, cb: r.cb });
        });
      }

      // Animated background — only when one exists; imported ones disabled.
      let bgRow = null;
      const bgCur = HS().bgCustom;
      if (bgCur && typeof bgCur.code === 'string' && bgCur.code.trim()) {
        list.appendChild(groupLabel(tr('preset_kind_bg', 'Animated background')));
        const off = bgCur.imported === true;
        hasImported = hasImported || off;
        bgRow = checkRow(String(bgCur.name || '').trim() || tr('preset_kind_bg', 'Animated background'),
          off ? importedMeta : tr('preset_bundle_bg_meta', 'current background'), !off, off);
        track(bgRow.cb, 'bg');
        list.appendChild(bgRow.row);
      }

      // The top bar: look, buttons and side rails. Off by default, so a package
      // replaces the bar of whoever installs it only when its author means it to.
      list.appendChild(groupLabel(tr('preset_kind_topbar', 'Top bar')));
      const topbarRow = checkRow(tr('preset_kind_topbar', 'Top bar'),
        tr('preset_bundle_topbar_meta', 'look, buttons and side rails'), false, false);
      track(topbarRow.cb, 'topbar');
      list.appendChild(topbarRow.row);

      // Installed SDK widgets and Ambient scenes — separate groups (same payload
      // shape); only the user's OWN packages are selectable, capped so a bundle
      // stays a practical share code.
      const widgetRows = [];
      const addPkgRows = (arr, kind) => {
        arr.forEach((w) => {
          const off = w.exportable === false;
          hasImported = hasImported || off;
          const bits = [];
          if (Array.isArray(w.actions) && w.actions.length) bits.push(w.actions.length + ' ' + tr('preset_bundle_actions', 'actions'));
          if (Array.isArray(w.hosts) && w.hosts.length) bits.push(tr('preset_bundle_network', 'network'));
          const r = checkRow(w.name || w.id, off ? importedMeta : bits.join(', '), !off, off);
          track(r.cb, kind);
          list.appendChild(r.row);
          widgetRows.push({ id: w.id, cb: r.cb });
        });
      };
      const tiles = widgets.filter(w => w && w.surface !== 'ambient').slice(0, BUNDLE_MAX_WIDGETS);
      const scenes = widgets.filter(w => w && w.surface === 'ambient').slice(0, Math.max(0, BUNDLE_MAX_WIDGETS - tiles.length));
      if (tiles.length) {
        list.appendChild(groupLabel(tr('preset_bundle_widgets', 'Community widgets')));
        addPkgRows(tiles, 'widget');
      }
      if (scenes.length) {
        list.appendChild(groupLabel(tr('preset_bundle_scenes', 'Ambient scenes')));
        addPkgRows(scenes, 'scene');
      }
      body.appendChild(list);

      // Live summary footer: exactly what the code will contain.
      const summary = document.createElement('p');
      summary.className = 'preset-modal-desc preset-bundle-summary';
      body.appendChild(summary);
      // Singular/plural labels reuse the per-kind names already translated.
      const KIND_LABELS = {
        theme: [tr('preset_kind_theme', 'Theme'), tr('preset_kind_theme', 'Theme')],
        wallpaper: [tr('preset_bundle_wallpaper', 'Wallpaper picture'), tr('preset_bundle_wallpaper', 'Wallpaper picture')],
        page: [tr('preset_kind_page', 'Page'), tr('preset_bundle_pages', 'Pages')],
        deck: [tr('preset_kind_deck', 'Deck profile'), tr('preset_bundle_decks', 'Deck profiles')],
        bg: [tr('preset_kind_bg', 'Animated background'), tr('preset_kind_bg', 'Animated background')],
        widget: [tr('preset_kind_widget', 'Widget'), tr('preset_bundle_widgets', 'Community widgets')],
        scene: [tr('preset_kind_ambient', 'Ambient scene'), tr('preset_bundle_scenes', 'Ambient scenes')],
        topbar: [tr('preset_kind_topbar', 'Top bar'), tr('preset_kind_topbar', 'Top bar')],
      };
      function refreshSummary() {
        const counts = {};
        tracked.forEach(({ cb, kind }) => { if (cb.checked && !cb.disabled) counts[kind] = (counts[kind] || 0) + 1; });
        const parts = Object.keys(KIND_LABELS)
          .filter(k => counts[k])
          .map(k => counts[k] + ' ' + KIND_LABELS[k][counts[k] > 1 ? 1 : 0]);
        summary.textContent = parts.length
          ? tr('preset_bundle_summary', 'Your package will contain:') + ' ' + parts.join(', ')
          : tr('preset_bundle_empty', 'Pick at least one thing to include.');
      }
      refreshSummary();
      if (hasImported) {
        const note = document.createElement('p');
        note.className = 'preset-modal-desc preset-bundle-note';
        note.textContent = tr('preset_bundle_imported_note', 'Greyed-out items were installed from someone else and can\'t be redistributed: only your own creations travel in a package.');
        body.appendChild(note);
      }

      const row = actionRow();
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'settings-btn primary';
      go.textContent = tr('preset_bundle_create', 'Create package');
      go.addEventListener('click', async () => {
        const name = nameField.value.trim().slice(0, 60);
        if (!name) { nameField.classList.add('need'); nameField.focus(); return; }
        const picked = (r) => r.cb.checked && !r.cb.disabled;
        const sel = {
          theme: themeRow.cb.checked && !themeRow.cb.disabled,
          wallpaper: !!(wallRow && picked(wallRow)),
          pageIds: pageRows.filter(picked).map(r => r.id),
          deckRefs: deckRows.filter(picked).map(r => ({ instanceId: r.instanceId, profileId: r.profileId })),
          bg: !!(bgRow && picked(bgRow)),
          topbar: picked(topbarRow),
          widgetIds: widgetRows.filter(picked).map(r => r.id),
        };
        if (!sel.theme && !sel.wallpaper && !sel.pageIds.length && !sel.deckRefs.length && !sel.bg && !sel.topbar && !sel.widgetIds.length) {
          toast(tr('preset_bundle_empty', 'Pick at least one thing to include.'), '', 'error');
          return;
        }
        const prev = go.textContent;
        go.disabled = true; go.textContent = tr('preset_bundle_building', 'Packing…');
        try {
          const built = await buildBundle(sel, name);
          if (!built) { go.disabled = false; go.textContent = prev; toast(tr('preset_bundle_fail', 'Could not build the package.'), '', 'error'); return; }
          // A bundle that embeds widgets can be large; if it can't survive the
          // import decode guard, ask the user to drop some rather than hand out a
          // code that will never import.
          if (b64urlDecode(built.code).length > MAX_CODE_BYTES) {
            go.disabled = false; go.textContent = prev;
            toast(tr('preset_bundle_toobig', 'This package is too big to share: remove a widget and try again.'), '', 'error');
            return;
          }
          close();
          openShareDialog('bundle', built.name, built.code);
        } catch {
          go.disabled = false; go.textContent = prev;
          toast(tr('preset_bundle_fail', 'Could not build the package.'), '', 'error');
        }
      });
      row.append(cancelKey(close), go);
      body.appendChild(row);
    }

    // Gather the selected parts into a bundle envelope. Widget payloads are read
    // via GET /sdk/export/<id> (already-served files, same asset allowlist/caps —
    // and the server refuses packages that aren't the user's own).
    async function buildBundle(sel, name) {
      const data = {};
      if (sel.theme) data.theme = await themeExportData();
      if (sel.wallpaper) {
        const wallpaper = await wallpaperExportData();
        if (wallpaper) data.wallpaper = wallpaper;
        else toast(tr('preset_wallpaper_skipped', 'The wallpaper picture could not be added, so the package was made without it.'), '', 'error');
      }
      const pages = [];
      let decorDropped = false;
      for (const id of sel.pageIds) {
        const cp = capturePage(id);
        if (cp && cp.data && Array.isArray(cp.data.items) && cp.data.items.length) {
          if (await inlineDecorAssets(cp.data.items)) decorDropped = true;
          pages.push({ name: cp.name, data: cp.data });
        }
      }
      if (pages.length) data.pages = pages;
      if (decorDropped) toast(tr('preset_decor_too_large', 'Some widget images were too large to fit in the code and were left out.'), '', 'error');
      // Deck profiles: sanitized exactly like a single deck export, so the code
      // never carries anything the import validator wouldn't accept back.
      const decks = [];
      const D = window.Deck;
      for (const ref of (Array.isArray(sel.deckRefs) ? sel.deckRefs.slice(0, BUNDLE_MAX_DECKS) : [])) {
        const template = (D && D.getProfileTemplate) ? D.getProfileTemplate(ref.instanceId, ref.profileId) : null;
        if (!template || template.imported === true) continue;   // defense in depth: never pack imported work
        const prof = sanitizeDeckProfile(template, deckDeps());
        if (prof && countProfileKeys(prof)) decks.push(prof);
      }
      if (decks.length) data.decks = decks;
      // Animated background: same self-contained shape as the single bg export.
      if (sel.bg) {
        const cb = HS().bgCustom;
        const code = (cb && typeof cb.code === 'string') ? cb.code.trim() : '';
        if (code && cb.imported !== true) {
          const bg = { name: (cb.name && String(cb.name).trim()) || tr('preset_kind_bg', 'Animated background'), code };
          const assets = (window.CustomBg && CustomBg.sanitizeBgAssets) ? CustomBg.sanitizeBgAssets(cb.assets) : {};
          if (Object.keys(assets).length) bg.assets = assets;
          if (window.CustomBg && CustomBg.sanitizeBgFps) {
            const fps = CustomBg.sanitizeBgFps(cb.fps);
            if (fps !== CustomBg.FPS_DEFAULT) bg.fps = fps;
          }
          data.bg = bg;
        }
      }
      const widgetsMeta = await listSdkWidgets();
      const byId = new Map(widgetsMeta.map(w => [w.id, w]));
      const widgets = [];
      for (const id of sel.widgetIds.slice(0, BUNDLE_MAX_WIDGETS)) {
        try {
          const res = await fetch('/sdk/export/' + encodeURIComponent(id));
          const d = await res.json();
          if (!res.ok || !d.ok || !d.payload) continue;
          const w = byId.get(id) || {};
          widgets.push({
            id,
            name: String(w.name || id).slice(0, 60),
            surface: w.surface === 'ambient' ? 'ambient' : 'tile',
            actions: Array.isArray(w.actions) ? w.actions.slice() : [],
            hosts: Array.isArray(w.hosts) ? w.hosts.slice() : [],
            streams: Array.isArray(w.streams) ? w.streams.slice() : [],
            hooks: Array.isArray(w.hooks) ? w.hooks.slice() : [],
            payload: d.payload,
          });
        } catch { /* skip a widget that won't export */ }
      }
      if (widgets.length) data.widgets = widgets;
      if (sel.topbar && window.TopbarShare) data.topbar = TopbarShare.of(HS());
      if (!data.theme && !data.wallpaper && !data.pages && !data.decks && !data.bg && !data.topbar && !data.widgets) return null;
      return { name, code: encodePreset('bundle', name, data, { exportedAt: stamp(), appVersion: appVersion() }) };
    }

    // ---- single community-widget export ----
    // Share ONE installed widget on its own (a bundle is overkill for that). The
    // payload is the same validated file set a bundle carries, so import reuses
    // the /sdk/install boundary — never auto-granted.
    async function exportWidget() {
      // Ambient scenes have their own export (and their own artifact kind).
      const all = (await listSdkWidgets()).filter(w => w && w.surface !== 'ambient');
      if (!all.length) {
        toast(tr('preset_share_empty_widget', 'No community widgets installed to share.'), '', 'error');
        return;
      }
      // Only the user's own creations are shareable — installed-from-others
      // packages never appear in the picker (the server refuses them anyway).
      const widgets = all.filter(w => w.exportable !== false);
      if (!widgets.length) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      if (widgets.length === 1) { doExportWidget(widgets[0]); return; }
      openWidgetPicker(widgets, 'widget');
    }
    async function exportAmbient() {
      const all = (await listSdkWidgets()).filter(w => w && w.surface === 'ambient');
      if (!all.length) {
        toast(tr('preset_share_empty_ambient', 'No Ambient scenes installed to share.'), '', 'error');
        return;
      }
      const scenes = all.filter(w => w.exportable !== false);
      if (!scenes.length) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      if (scenes.length === 1) { doExportWidget(scenes[0], 'ambient'); return; }
      openWidgetPicker(scenes, 'ambient');
    }
    // Export ONE specific installed package (Settings → installed list row) —
    // no picker detour, and imported packages are refused with the reason.
    function exportWidgetPkg(pkg) {
      if (!pkg || !pkg.id) return;
      if (pkg.exportable === false) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      doExportWidget(pkg, pkg.surface === 'ambient' ? 'ambient' : undefined);
    }
    async function doExportWidget(meta, kind) {
      const presetKind = kind === 'ambient' ? 'ambient' : 'widget';
      const id = meta && meta.id;
      if (!id) return;
      let entry = null;
      try {
        const res = await fetch('/sdk/export/' + encodeURIComponent(id));
        const d = await res.json();
        if (res.ok && d.ok && d.payload) {
          entry = {
            id,
            name: String(meta.name || id).slice(0, 60),
            // Display-only summary of the payload (the manifest inside the
            // payload is the authority at install time).
            surface: meta.surface === 'ambient' ? 'ambient' : 'tile',
            actions: Array.isArray(meta.actions) ? meta.actions.slice() : [],
            hosts: Array.isArray(meta.hosts) ? meta.hosts.slice() : [],
            streams: Array.isArray(meta.streams) ? meta.streams.slice() : [],
            hooks: Array.isArray(meta.hooks) ? meta.hooks.slice() : [],
            payload: d.payload,
          };
        }
      } catch { /* fall through to the error toast below */ }
      if (!entry) { toast(tr('preset_widget_fail', 'Could not export this widget.'), '', 'error'); return; }
      const code = encodePreset(presetKind, entry.name, entry, { exportedAt: stamp(), appVersion: appVersion() });
      if (b64urlDecode(code).length > MAX_CODE_BYTES) {
        toast(tr('preset_widget_toobig', 'This widget is too big to share as a code.'), '', 'error');
        return;
      }
      openShareDialog(presetKind, entry.name, code);
    }

    // ── Native canvas Ambient scene (kind 'ambient-layout') ──────────────────
    // Inline a scene's machine-local /uploads images into base64 data: URIs so the
    // shared layout is self-contained on any install (mirrors inlineDecorAssets for
    // pages). Mutates the passed CLONE; resolves true if anything had to be dropped
    // for size/read failure. Caps mirror the tile-image allowlist so nothing inlined
    // here is rejected by the normalizer on import.
    async function inlineSceneAssets(scene) {
      let warned = false; let total = 0;
      const conv = async (src, maxChars) => {
        if (typeof src !== 'string' || !src.startsWith('/uploads/')) return src;
        try {
          const uri = await _fetchAsDataUri(src);
          // A picture the scene editor put inside the scene, which the server
          // keeps in a file of its own (server/ambient/scene-images.js): it goes back
          // exactly as it was, with the limits it always had (the share code
          // size check below), not the ones for uploaded tile pictures.
          if (/^\/uploads\/sceneimg-/.test(src)) return uri;
          if (uri.length <= maxChars && total + uri.length <= 3200000) { total += uri.length; return uri; }
          warned = true; return '';
        } catch { warned = true; return ''; }
      };
      if (scene.bg && scene.bg.url) {
        scene.bg.url = await conv(scene.bg.url, 1100000);
        if (!scene.bg.url && scene.bg.type === 'image') scene.bg.type = scene.bg.grad ? 'gradient' : 'color';
      }
      for (const comp of (Array.isArray(scene.components) ? scene.components : [])) {
        if (comp && comp.props && typeof comp.props.url === 'string' && comp.props.url) {
          comp.props.url = await conv(comp.props.url, 1100000);
        }
      }
      // Per-component decor images ride the shared tile-decor inliner (clones style,
      // owns its own byte budget) — same code the page/bundle export uses.
      if (await inlineDecorAssets(scene.components)) warned = true;
      return warned;
    }
    // Bundle every SDK widget a scene's 'sdk' components reference as a validated
    // /sdk/export payload, so the recipient's scene resolves without hunting the
    // widget down. A widget imported from someone else can't be re-exported (server
    // refuses) — it's skipped and counted so we can tell the user.
    async function collectSceneWidgets(scene) {
      const ids = [];
      for (const c of (Array.isArray(scene.components) ? scene.components : [])) {
        if (c && c.type === 'sdk' && c.props && c.props.pkgId && ids.indexOf(c.props.pkgId) < 0) ids.push(c.props.pkgId);
      }
      const widgets = []; let missing = 0;
      for (const id of ids.slice(0, BUNDLE_MAX_WIDGETS)) {
        try {
          const res = await fetch('/sdk/export/' + encodeURIComponent(id));
          const d = await res.json().catch(() => ({}));
          if (res.ok && d.ok && d.payload) widgets.push({ id, payload: d.payload });
          else missing++;
        } catch { missing++; }
      }
      return { widgets, missing };
    }
    // Share a native canvas Ambient scene from the Settings scene manager.
    async function exportAmbientLayout(sceneId) {
      const AS = window.AmbientScene;
      const scenes = Array.isArray(HS().ambientScenes) ? HS().ambientScenes : [];
      const src = scenes.find(s => s && s.id === sceneId);
      if (!src || !AS) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
      // Redistribution guard: a scene imported from someone else is not re-shareable.
      if (src.imported === true) {
        toast(tr('preset_export_imported', 'This was imported from someone else: you can only share your own creations.'), '', 'error');
        return;
      }
      const scene = AS.normalizeScene(JSON.parse(JSON.stringify(src)));
      delete scene.imported;
      const dropped = await inlineSceneAssets(scene);
      const { widgets, missing } = await collectSceneWidgets(scene);
      const data = { scene };
      if (widgets.length) data.widgets = widgets;
      const name = scene.name || tr('ambient_editor_untitled', 'Untitled scene');
      const code = encodePreset('ambient-layout', name, data, { exportedAt: stamp(), appVersion: appVersion() });
      if (b64urlDecode(code).length > MAX_CODE_BYTES) {
        toast(tr('preset_widget_toobig', 'This is too big to share as a code.'), '', 'error');
        return;
      }
      if (dropped) toast(tr('preset_decor_too_large', 'Some images were too large to fit in the code and were left out.'), '', 'error');
      if (missing) toast(tr('preset_ambient_widget_skipped', 'Some widgets you didn’t create were left out of the code.'), '', 'error');
      openShareDialog('ambient-layout', name, code);
    }

    function openWidgetPicker(widgets, kind) {
      const { body, close } = buildModal(tr('preset_widget_pick', 'Which widget do you want to share?'));
      const list = document.createElement('div');
      list.className = 'preset-page-list';
      widgets.forEach((w) => {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'preset-page-item';
        const nm = document.createElement('span');
        nm.className = 'preset-page-name';
        nm.textContent = w.name || w.id;
        const bits = [];
        if (Array.isArray(w.actions) && w.actions.length) bits.push(w.actions.length + ' ' + tr('preset_bundle_actions', 'actions'));
        if (Array.isArray(w.hosts) && w.hosts.length) bits.push(tr('preset_bundle_network', 'network'));
        const meta = document.createElement('span');
        meta.className = 'preset-page-meta';
        meta.textContent = bits.join(', ');
        btn.appendChild(nm); btn.appendChild(meta);
        btn.addEventListener('click', () => { close(); doExportWidget(w, kind); });
        list.appendChild(btn);
      });
      body.appendChild(list);
    }

    // ---- apply an imported preset (re-validated per kind) ----
    async function applyPreset(env) {
      if (!env) return false;
      if (env.kind === 'theme') return applyTheme(env.data, env.name);
      if (env.kind === 'page') return applyPage(env.data, env.name, env.gridCols);
      if (env.kind === 'bundle') { const r = await applyBundle(env.data, env.name, env.gridCols); return !!(r && (r.theme || r.wallpaper || r.pages || r.decks || r.bg || r.topbar || r.widgets.installed)); }
      if (env.kind === 'bg') return applyBg(env.data);
      if (env.kind === 'ambient-layout') return applyAmbientLayout(env.data, env.name);
      if (env.kind === 'icons') return applyIcons(env.data);
      if (env.kind === 'sounds') return applySounds(env.data);
      if (env.kind === 'topbar') return applyTopbar(env.data);
      // An ambient scene is the same validated /sdk/install payload as a widget.
      if (env.kind === 'widget' || env.kind === 'ambient') return applyWidget(env.data, null, { catalogStamp: true });
      return false;
    }
    // Install a sound pack through the server boundary (POST /sound-pack —
    // sound-packs.js re-validates every clip's magic bytes fail-closed).
    async function applySounds(data, tx) {
      if (!data || typeof data !== 'object' || !data.manifest || !Array.isArray(data.clips)) return false;
      try {
        const res = await fetch('/sound-pack', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ manifest: data.manifest, clips: data.clips }),
        });
        const d = await res.json().catch(() => ({}));
        const ok = !!(res.ok && d.ok);
        if (ok && tx) addUnique(tx.resources.soundPackIds, String(d.id || ''));
        return ok;
      } catch { return false; }
    }
    // Install an icon pack through the server boundary (POST /icon-pack —
    // icon-packs.js re-validates everything fail-closed; one bad icon rejects
    // the whole pack). Returns true on a confirmed install.
    async function applyIcons(data, tx) {
      if (!data || typeof data !== 'object' || !data.manifest || !Array.isArray(data.icons)) return false;
      try {
        const res = await fetch('/icon-pack', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ manifest: data.manifest, icons: data.icons }),
        });
        const d = await res.json().catch(() => ({}));
        const ok = !!(res.ok && d.ok);
        if (ok && tx) addUnique(tx.resources.iconPackIds, String(d.id || ''));
        return ok;
      } catch { return false; }
    }
    // Install a single imported widget through the server boundary (same validate +
    // no-auto-grant path as a bundle). Returns true on a confirmed install.
    async function applyWidget(w, tx, opts) {
      if (!w || typeof w !== 'object' || !w.payload) return false;
      try {
        // origin:'import' marks the package as someone else's work — the server
        // records it and refuses to re-export it as a new share code.
        // A catalog SINGLE-package install (kind widget/ambient) also stamps
        // WHICH catalog version this is: the package manifest can carry a
        // different number (set by the author), and comparing the two produced
        // the phantom "update available on every open" loop. The Installed
        // tab's Update button already stamps; without stamping here too, the
        // Store's own install/update path kept the loop. Bundles deliberately
        // do NOT stamp — a bundle's entry version is not its widgets' versions.
        const catalogVersion = catalogStampFor(opts);
        // A trial package is already in the local server's vault: this only puts it in place.
        // `replace` is only ever true after the user read "this replaces your
        // installed widget" in the review (openWidgetImport): the server refuses
        // to write over an installed id without it, and clears that widget's
        // permissions when it does.
        const install = w.payload.trialVault === true
          ? { trialVault: true, id: String(w.payload.id || '') }
          : Object.assign({}, w.payload, { origin: 'import', catalogVersion, replace: !!(opts && opts.replace === true) });
        const res = await fetch('/sdk/install', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(install),
        });
        const d = await res.json().catch(() => ({}));
        // A bundle, a Deck profile or a canvas scene that ships a widget the user
        // already has keeps THEIRS: nothing is written, nothing is asked, and the
        // pages that use it get the installed copy. It is not this import's to
        // undo either, so it stays out of the transaction. A single widget import
        // (catalogStamp) asked the user first and reports the refusal instead.
        if (d && d.error === 'id_exists' && !(opts && opts.catalogStamp === true)) return true;
        const ok = !!(res.ok && d.ok);
        if (ok && tx) addUnique(tx.resources.widgetIds, String(d.id || w.id || (w.payload && w.payload.id) || ''));
        // The server already dropped the replaced widget's grants; this surface
        // forgets them too, so its next settings save cannot write them back.
        if (ok && d.replaced && window.CustomWidget && typeof CustomWidget.forgetGrant === 'function') {
          try { CustomWidget.forgetGrant(String(d.id || '')); } catch { /* the server copy is already gone */ }
        }
        // Refresh the shared package list so a freshly installed widget/scene
        // appears in the picker, palette and Ambient list immediately — without a
        // full dashboard reload. Covers every install path (single widget, ambient
        // scene, bundle, deck dependencies) from the one place they share.
        // Best-effort: a failed refresh never turns a successful install into a
        // failure.
        if (ok && window.CustomWidget && typeof CustomWidget.getPackages === 'function') {
          try { await CustomWidget.getPackages(true); } catch { /* list refresh is best-effort */ }
        }
        return ok;
      } catch { return false; }
    }
    // Drop an imported animated background into bgCustom and enable it. Goes
    // through normalizeSettings (→ normalizeBgCustom: code capped, name trimmed,
    // assets rebuilt entry-by-entry against the data:image allowlist + size caps,
    // enabled only when code is non-empty), so an untrusted code can't set any
    // other field. The code itself only ever runs inside the sandbox iframe.
    function applyBg(data, tx) {
      if (!data || typeof data !== 'object' || typeof data.code !== 'string' || !data.code.trim()) return false;
      try {
        const cur = (HS().bgCustom && typeof HS().bgCustom === 'object') ? HS().bgCustom : {};
        const name = String(data.name || cur.name || '').slice(0, 60);
        hubSettings = normalizeSettings(Object.assign({}, HS(), {
          // imported: someone else's background — export refuses to re-share it
          // until the user replaces the code with their own.
          bgCustom: {
            code: data.code, name, assets: data.assets, fps: data.fps, enabled: true, imported: true,
            installId: tx ? tx.id : undefined,
          },
        }));
        if (tx) tx.resources.background = true;
        if (typeof saveHubSettings === 'function') saveHubSettings();
        if (typeof applyHubSettings === 'function') applyHubSettings();
        if (typeof syncBgFxControls === 'function') syncBgFxControls();
        if (typeof syncSettingsControls === 'function') syncSettingsControls();
        return true;
      } catch { return false; }
    }
    // Put a shared top bar on this dashboard. TopbarShare.read keeps known fields
    // only; applyTopbarSetup (settings/topbar-clock.js) writes through normalizeSettings.
    function applyTopbar(data) {
      const share = window.TopbarShare ? TopbarShare.read(data) : null;
      if (!share || typeof applyTopbarSetup !== 'function') return false;
      try { applyTopbarSetup(share); return true; } catch { return false; }
    }
    // Import a native canvas Ambient scene: install its bundled SDK widgets first
    // (same validated /sdk/install boundary, never auto-granted), then re-normalize
    // the scene through AmbientScene with a FRESH id + imported marker (so it can't
    // clobber a local scene or be re-shared as the user's own), add it to the scene
    // library, and set it as the active Ambient scene. Returns true on success.
    async function applyAmbientLayout(data, name, tx) {
      const AS = window.AmbientScene;
      if (!AS || !data || typeof data !== 'object' || !data.scene || typeof data.scene !== 'object') return false;
      // Bundled widgets — best-effort: a widget that fails to install renders as a
      // quiet placeholder in the scene, never a hard import failure.
      if (Array.isArray(data.widgets)) {
        for (const w of data.widgets.slice(0, BUNDLE_MAX_WIDGETS)) {
          if (!w || !w.payload) continue;
          await applyWidget(w, tx);
        }
        if (window.CustomWidget && typeof CustomWidget.getPackages === 'function') {
          try { await CustomWidget.getPackages(true); } catch { /* list refresh is best-effort */ }
        }
      }
      const norm = AS.normalizeScene(Object.assign({}, data.scene, {
        id: '',
        name: String(name || data.scene.name || '').slice(0, AS.MAX_NAME),
        imported: true,
        installId: tx ? tx.id : undefined,
      }));
      if (!norm) return false;
      try {
        const list = Array.isArray(HS().ambientScenes) ? HS().ambientScenes.slice() : [];
        if (!AS.sceneFits(norm, list)) return false;   // the review step already said why
        list.push(norm);
        hubSettings = normalizeSettings(Object.assign({}, HS(), {
          ambientScenes: list,
          ambientMode: Object.assign({}, HS().ambientMode, { sceneId: 'canvas:' + norm.id }),
        }));
        if (typeof saveHubSettings === 'function') saveHubSettings();
        if (typeof applyHubSettings === 'function') applyHubSettings();
        if (typeof window.onAmbientScenesChanged === 'function') window.onAmbientScenesChanged();
        if (tx) addUnique(tx.resources.ambientSceneIds, norm.id);
        return true;
      } catch { return false; }
    }
    // Install a bundle: theme, pages, Deck profiles, background, then each
    // widget package (server re-validates every file and does NOT auto-grant —
    // the user approves each widget's permissions afterwards). Every part is
    // re-validated by its own boundary and marked imported, so nothing that
    // arrives in a bundle can be re-exported as the user's own. Returns a
    // summary for the toast/dialog.
    async function applyBundle(data, name, gridCols, tx) {
      const out = { theme: false, wallpaper: false, pages: 0, decks: 0, decksAsPresets: false, bg: false, topbar: false, widgets: { installed: 0, failed: 0, ids: [], placed: [] } };
      const pageBinds = [];
      if (!data || typeof data !== 'object') return out;
      if (data.theme && typeof data.theme === 'object') {
        // Name the saved theme card after the package (e.g. "Cyberpunk / Neon"),
        // not the auto-numbered default — a bundle carries an identity too.
        out.theme = await applyTheme(data.theme, name || null, tx);
      }
      if (data.wallpaper) out.wallpaper = await applyWallpaper(data.wallpaper, tx);
      if (Array.isArray(data.pages)) {
        for (const p of data.pages) {
          if (p && p.data && applyPage(p.data, p.name, gridCols, tx, pageBinds)) out.pages++;
        }
      }
      // Deck profiles: rebuilt through sanitizeDeckProfile (untrusted!) and landed
      // on the first Deck — or the Deck preset library when none is on the
      // dashboard, so the import is never a dead end.
      if (Array.isArray(data.decks)) {
        const D = window.Deck;
        const targets = (D && D.listDeckTargets) ? D.listDeckTargets() : [];
        const tgt = targets.length ? targets[0].instanceId : '';
        for (const raw of data.decks.slice(0, BUNDLE_MAX_DECKS)) {
          const prof = sanitizeDeckProfile(raw, deckDeps());
          if (!prof || !countProfileKeys(prof) || !D || !D.importSharedProfile) continue;
          const r = D.importSharedProfile(tgt, prof, tx && tx.id);
          if (r && r.ok) {
            out.decks++;
            if (r.savedAsPreset) {
              out.decksAsPresets = true;
              if (tx) addUnique(tx.resources.deckPresetIds, r.presetId);
            } else if (tx && r.instanceId && r.profileId) {
              tx.resources.deckProfiles.push({ instanceId: r.instanceId, profileId: r.profileId });
            }
          }
        }
      }
      // Background AFTER the theme, so a bundle that ships both keeps its
      // explicit background (a theme snapshot can carry its own bgCustom).
      if (data.bg && typeof data.bg === 'object') out.bg = applyBg(data.bg, tx);
      // The whole bar AFTER the theme too: the theme's bar style gives way to it.
      if (data.topbar && typeof data.topbar === 'object') out.topbar = applyTopbar(data.topbar);
      if (Array.isArray(data.widgets)) {
        let firstScene = null;   // first ambient scene the bundle installs
        for (const w of data.widgets.slice(0, BUNDLE_MAX_WIDGETS)) {
          if (!w || !w.payload) { out.widgets.failed++; continue; }
          try {
            if (await applyWidget(w, tx)) {
              out.widgets.installed++;
              // Collected so the caller can ask for their permissions once the
              // import dialog is gone — a widget installed and never granted is
              // installed and dead, and a badge-only one has no tile to place.
              const wid = String((w && w.id) || (w.payload && w.payload.id) || '');
              if (wid) out.widgets.ids.push(wid);
              if (!firstScene && w.surface === 'ambient' && typeof w.id === 'string') firstScene = w.id;
            } else out.widgets.failed++;
          } catch { out.widgets.failed++; }
        }
        // A package that ships an Ambient scene should make it the active scene
        // on import — the same default as the standalone Ambient import — so it
        // "just works" instead of silently installing an unselected scene. Refresh
        // the package list first so the scene is in cachedPackages(), then set it:
        // updateAmbientSetting also prompts for the scene's permissions (grants).
        if (firstScene && typeof updateAmbientSetting === 'function') {
          if (window.CustomWidget && typeof CustomWidget.getPackages === 'function') {
            try { await CustomWidget.getPackages(true); } catch { /* refresh best-effort */ }
          }
          updateAmbientSetting('sceneId', firstScene);
          out.ambientScene = firstScene;
        }
        // The pages landed first, so any tile that names one of THIS bundle's widgets
        // could not be filled yet. Fill them now, so the page opens with its widget
        // instead of the chooser. Only the bundle's own packages are bound here.
        const mine = pageBinds.filter(b => out.widgets.ids.includes(b.pkg));
        if (mine.length && window.CustomWidget && typeof CustomWidget.bindPackages === 'function') {
          out.widgets.placed = CustomWidget.bindPackages(mine);
        }
      }
      return out;
    }
    // Persist an embedded font to this machine through POST /font (same validated,
    // server-generated-name path as a manual upload) and return its uiFont ref, or
    // null if there's nothing valid to write. Never throws — a bad font just means
    // the theme imports colours-only.
    async function writeEmbeddedFont(fd, tx) {
      if (!fd || typeof fd !== 'object' || typeof fd.data !== 'string') return null;
      const ext = String(fd.ext || '').toLowerCase();
      if (!/^(woff2|woff|ttf|otf)$/.test(ext)) return null;
      try {
        const bytes = base64ToBytes(fd.data);
        if (!bytes.length) return null;
        const form = new FormData();
        form.append('font', new Blob([bytes]), `imported.${ext}`);
        const res = await fetch('/font', { method: 'POST', body: form });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.url) return null;
        const font = { url: out.url, name: out.name || String(fd.name || '').slice(0, 120), version: String(Date.now()) };
        if (tx) addUnique(tx.resources.fontUrls, font.url);
        return font;
      } catch { return null; }
    }
    // A package's wallpaper picture becomes this machine's wallpaper. Marked
    // imported (never re-exported) and tied to the install receipt, so removing
    // the package puts the user's own background choice back to none.
    async function applyWallpaper(raw, tx) {
      const w = wallpaperPayload(raw);
      if (!w) return false;
      let media;
      if (w.url) {
        media = { url: w.url, name: w.name || 'svg', type: w.type };
      } else {
        try {
          const form = new FormData();
          form.append('background', new Blob([base64ToBytes(w.data)], { type: w.type }), 'wallpaper.' + w.ext);
          const res = await fetch('/background', { method: 'POST', body: form });
          const up = await res.json().catch(() => ({}));
          if (!res.ok || !up.url) return false;
          media = { url: up.url, name: w.name || 'wallpaper.' + w.ext, type: up.type || w.type };
        } catch { return false; }
      }
      media = Object.assign(media, { version: String(Date.now()), imported: true, installId: tx ? tx.id : undefined });
      try {
        const next = normalizeSettings(Object.assign({}, HS(), { backgroundMedia: media }));
        if (!next.backgroundMedia) return false;   // the settings boundary refused it
        hubSettings = next;
        if (typeof saveHubSettings === 'function') saveHubSettings();
        if (typeof applyHubSettings === 'function') applyHubSettings();
        if (tx) tx.resources.background = true;
        return true;
      } catch { return false; }
    }
    async function applyTheme(data, name, tx) {
      if (!data || typeof data !== 'object') return false;
      // Declared keys plus explicit nulls for omitted optional roles — an import
      // replaces the palette, it never merges with the previous theme's.
      const patch = themeImportPatch(data);
      // A theme can carry its own animated background (bgCustom.code). Mirror
      // applyBg: force the imported marker so the installer can use the backdrop
      // but the export guard refuses to let them re-share someone else's work as
      // their own. The payload's own flag is untrusted (a re-sharer could strip
      // it), so we always stamp it here rather than trusting what arrived.
      if (patch.bgCustom && typeof patch.bgCustom === 'object'
          && typeof patch.bgCustom.code === 'string' && patch.bgCustom.code.trim()) {
        patch.bgCustom = Object.assign({}, patch.bgCustom, { imported: true, installId: tx ? tx.id : undefined });
        if (tx) tx.resources.background = true;
      }
      // Only touch the font when the code actually carries one — a colours-only
      // theme must never wipe the user's current typeface.
      const uiFont = await writeEmbeddedFont(data.fontData, tx);
      if (uiFont) patch.uiFont = uiFont;
      // A theme's bar style lands on the user's own bar: their buttons, rails
      // and notification place are kept. A theme without one leaves the bar.
      if (data.topbarLook && window.TopbarLook) patch.topbarLook = TopbarLook.withThemePart(HS().topbarLook, data.topbarLook);
      if (!Object.keys(patch).length) return false;
      try {
        // normalizeSettings rebuilds known keys only, coercing each field (hex,
        // clamped numbers, aurora/grid, uiFont) — untrusted values can't slip through.
        hubSettings = normalizeSettings(Object.assign({}, HS(), patch));
        if (typeof saveHubSettings === 'function') saveHubSettings();
        if (typeof applyHubSettings === 'function') applyHubSettings();
        if (typeof syncSettingsControls === 'function') syncSettingsControls();
        // Keep the imported look as a card in the Temi gallery so it can be
        // re-applied later (snapshots the now-live settings; skips duplicates).
        const card = typeof saveImportedThemeCard === 'function' ? saveImportedThemeCard(name, tx && tx.id) : null;
        if (tx && card && card.id) addUnique(tx.resources.themeIds, card.id);
        return true;
      } catch { return false; }
    }
    // `bindSink`: a bundle passes an array to receive the tiles that name a package,
    // because the page lands BEFORE the bundle's widgets are installed and the bundle
    // binds them afterwards. Without one, binding happened at insert time.
    function applyPage(data, name, gridCols, tx, bindSink) {
      const DP = window.DashboardPresets;
      if (!DP || !data || !Array.isArray(data.items) || !data.items.length) return false;
      const raw = {
        id: 'ps_imp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        name: String(name || '').slice(0, 40) || tr('preset_kind_page', 'Page'),
        kind: 'page', createdAt: Date.now(), data,
        // Someone else's layout: the preset — and every page inserted from it —
        // is marked so it can't be re-exported as the user's own.
        imported: true,
        installId: tx ? tx.id : undefined,
      };
      // Codes exported on the 24-column grid say so; legacy 12-column codes are
      // left unflagged and normalizePresets scales them ×2.
      if (Number(gridCols) === 24) raw.gridCols = 24;
      let norm;
      try { norm = (typeof DP.normalizePresets === 'function') ? DP.normalizePresets([raw])[0] : raw; }
      catch { return false; }
      if (!norm || !norm.data || !Array.isArray(norm.data.items) || !norm.data.items.length) return false;
      try {
        if (typeof getDashboardPresets !== 'function' || typeof setDashboardPresets !== 'function') return false;
        const list = getDashboardPresets().slice();
        list.push(norm);
        setDashboardPresets(list);
        // Adds it to the saved-presets dock AND drops it onto a fresh page now.
        const inserted = typeof insertDashboardPreset === 'function' ? insertDashboardPreset(norm.id) : null;
        if (bindSink && inserted && Array.isArray(inserted.bind)) bindSink.push(...inserted.bind);
        if (tx) {
          addUnique(tx.resources.pagePresetIds, norm.id);
          if (inserted && inserted.pageId) addUnique(tx.resources.pageIds, inserted.pageId);
        }
        if (typeof refreshDashboardLayoutEditor === 'function') refreshDashboardLayoutEditor();
        return true;
      } catch { return false; }
    }

    // ---- minimal modal ----
    let presetModalSeq = 0;
    const aiDrafts = makeDraftTracker();
    function buildModal(titleText, onClose) {
      const seq = ++presetModalSeq;
      const overlay = document.createElement('div');
      overlay.className = 'preset-modal-overlay';
      const modal = document.createElement('div');
      modal.className = 'preset-modal';
      modal.tabIndex = -1;
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'preset-modal-title-' + seq);
      const head = document.createElement('div');
      head.className = 'preset-modal-head';
      const h = document.createElement('h3');
      h.className = 'preset-modal-title';
      h.id = 'preset-modal-title-' + seq;
      h.textContent = titleText;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'preset-modal-close';
      x.setAttribute('aria-label', tr('close', 'Close'));
      x.textContent = '✕';
      const body = document.createElement('div');
      body.className = 'preset-modal-body';
      head.appendChild(h); head.appendChild(x);
      modal.appendChild(head); modal.appendChild(body);
      overlay.appendChild(modal);
      let closed = false;
      // Preset dialogs stack (deck-deps → share, import → review), so each modal
      // freezes the dashboard under its own token; the reference-counted registry
      // thaws only when the LAST one closes. The `closed` flag keeps it 1:1.
      const freezeToken = 'preset-modal:' + seq;
      if (typeof window.ambientFreeze === 'function') window.ambientFreeze(freezeToken, true);
      const close = () => {
        if (closed) return;
        closed = true;
        aiDrafts.forget(close);
        overlay.remove();
        letGo();
        if (typeof window.ambientFreeze === 'function') window.ambientFreeze(freezeToken, false);
        // Run teardown on EVERY close path (✕, Escape, backdrop, Apply), so a
        // dialog that started something — e.g. the sound-preview <audio> and its
        // object URLs — always stops it (stop-what-you-start).
        if (typeof onClose === 'function') { try { onClose(); } catch { /* teardown best-effort */ } }
      };
      aiDrafts.track(close);
      x.addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
      document.body.appendChild(overlay);
      const letGo = window.DialogFocus.hold(modal, { onEsc: close });
      // `overlay`/`modal` are handed back so a caller can widen the dialog or —
      // the share card — hide the whole thing for the duration of a screen
      // capture without tearing down its state.
      return { body, close, overlay, modal };
    }

    function actionRow() { const r = document.createElement('div'); r.className = 'preset-modal-actions'; return r; }
    // The way out beside the main key of a window that asks before something lands.
    function cancelKey(close) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'settings-btn';
      b.textContent = tr('preset_cancel', 'Cancel');
      b.addEventListener('click', close);
      return b;
    }
    // Reminder shown when importing a community PACKAGE (widget / Ambient scene):
    // these live outside settings, so a backup carries their placement but NOT the
    // package itself — the user must keep the import code to reinstall it later.
    // A Store install is the exception: the Store reinstalls it, there is no code to keep.
    function appendKeepCodeNote(body) {
      if (importSource.source === 'catalog') return;
      const note = document.createElement('p');
      note.className = 'preset-modal-desc preset-keep-code';
      note.textContent = tr('preset_keep_code', 'Keep this import code somewhere safe: your backup saves your settings and layout, but not community widgets or scenes themselves. You\'ll need this code to reinstall it if you ever lose it.');
      body.appendChild(note);
    }
    function codeField(value, readOnly) {
      const f = document.createElement('textarea');
      f.className = 'preset-code-field';
      f.rows = 3;
      if (readOnly) { f.readOnly = true; f.value = value; f.addEventListener('focus', () => f.select()); }
      return f;
    }

    function openShareDialog(kind, name, code, deckProfile, bgData) {
      const { body, close } = buildModal(tr('preset_share_title', 'Share preset'));

      // Make it explicit WHAT is being shared — for a page this is the exact page
      // (the one currently open in the pager), so the user is never guessing which.
      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_' + kind, kind);
      what.appendChild(chip);
      if (name) {
        const nm = document.createElement('span');
        nm.className = 'preset-modal-whatname';
        nm.textContent = name;
        what.appendChild(nm);
      }
      body.appendChild(what);

      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_share_desc', 'Copy the link or download the file. The recipient imports it from Xenon → Create and share → Import.');
      body.appendChild(desc);

      // A background export has nothing to pick from — there is only ever ONE
      // code-defined background (the current setting), just like "Export theme"
      // exports the current theme. Spell out which one is going out, since the
      // button offers no selector.
      if (kind === 'bg') {
        const which = document.createElement('p');
        which.className = 'preset-modal-desc';
        which.textContent = tr('preset_share_bg_which', 'This is the animated background currently applied to your dashboard. Give it a name in Settings → Background so the recipient knows what it is.');
        body.appendChild(which);
      }

      // A code past the link-practical size (deck profiles with photo faces)
      // travels as a FILE: the link field is replaced by a plain note, and a
      // "share without images" alternative re-encodes with pictures stripped.
      const oversize = code.length > LINK_SOFT_MAX;
      const link = linkFor(code);
      let field = null;
      if (oversize) {
        const note = document.createElement('p');
        note.className = 'preset-modal-desc';
        note.textContent = tr('preset_share_toobig_link', 'This preset is large (it embeds images), so it travels as a file instead of a link.');
        body.appendChild(note);
      } else {
        field = codeField(link, true);
        body.appendChild(field);
      }

      // Quiet keys first, the main one last. A preset too big for a link travels as a
      // file, so the file is the main key then.
      const row = actionRow();
      if (oversize && kind === 'deck' && deckProfile) {
        const noImg = document.createElement('button');
        noImg.type = 'button'; noImg.className = 'settings-btn';
        noImg.textContent = tr('preset_share_noimg', 'Share without images');
        noImg.addEventListener('click', () => {
          close();
          const slim = stripProfileImages(deckProfile);
          openShareDialog('deck', name, encodePreset('deck', name, slim, { exportedAt: stamp(), appVersion: appVersion() }));
        });
        row.appendChild(noImg);
      }
      // Same escape hatch for a background whose bundled images push it past the
      // link-practical size: re-export just the code. (A snippet that uses an
      // image unguarded will surface the usual runtime status to the recipient —
      // same as any code edit; well-written snippets check `assets.name` first.)
      if (oversize && kind === 'bg' && bgData && bgData.assets) {
        const noImg = document.createElement('button');
        noImg.type = 'button'; noImg.className = 'settings-btn';
        noImg.textContent = tr('preset_share_noimg', 'Share without images');
        noImg.addEventListener('click', () => {
          close();
          const slim = { name: bgData.name, code: bgData.code };
          // Same sanitize + off-default gate as the primary export sites, so a
          // re-shared code never carries an unclamped fps.
          if (window.CustomBg && CustomBg.sanitizeBgFps) {
            const fps = CustomBg.sanitizeBgFps(bgData.fps);
            if (fps !== CustomBg.FPS_DEFAULT) slim.fps = fps;
          }
          openShareDialog('bg', name, encodePreset('bg', name, slim, { exportedAt: stamp(), appVersion: appVersion() }), null, slim);
        });
        row.appendChild(noImg);
      }
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button'; dlBtn.className = 'settings-btn' + (oversize ? ' primary' : '');
      dlBtn.textContent = tr('preset_download', 'Download file');
      dlBtn.addEventListener('click', () => {
        let pretty = link;
        try { pretty = JSON.stringify(JSON.parse(b64urlDecode(code)), null, 2); } catch { /* keep link */ }
        const safe = String(name || kind).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 40) || kind;
        download('xenon-' + kind + '-' + safe + '.json', pretty);
      });
      row.appendChild(dlBtn);
      if (!oversize) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button'; copyBtn.className = 'settings-btn primary';
        copyBtn.textContent = tr('preset_copy_link', 'Copy link');
        copyBtn.addEventListener('click', async () => {
          const ok = await copy(link);
          copyBtn.textContent = ok ? tr('preset_copied', 'Copied!') : tr('preset_copy_fail', 'Select & copy');
          if (!ok) field.select();
          setTimeout(() => { copyBtn.textContent = tr('preset_copy_link', 'Copy link'); }, 1600);
        });
        row.appendChild(copyBtn);
      }
      body.appendChild(row);

      // What else can happen to it, as a list: five keys in a row read as five equal choices.
      const more = document.createElement('div');
      more.className = 'preset-modal-more';
      // "Share card" — a canvas-composed PNG of the dashboard with theme
      // swatches and a QR that leads to this creation (public landing/gallery,
      // never 127.0.0.1). ShareCard degrades to a fully drawn card whenever the
      // screen cannot be captured, so the button is never a dead end.
      if (window.ShareCard) {
        const cardBtn = document.createElement('button');
        cardBtn.type = 'button'; cardBtn.className = 'settings-btn preset-more-row';
        cardBtn.textContent = tr('sharecard_open', 'Create share card');
        cardBtn.addEventListener('click', () => { ShareCard.open({ kind, name, code }); });
        more.appendChild(cardBtn);
      }
      // "Publish to the community catalog" — copies the code to the clipboard
      // and opens the site's submission portal prefilled (the code itself is
      // far too big for a URL, hence the paste step). Submissions land in a
      // human-reviewed queue; there is no self-publishing, by design. The
      // GitHub issue form (.github/ISSUE_TEMPLATE/community-submission.yml)
      // remains as the alternative channel — its kind dropdown, the portal's
      // kind select and the catalog kind lists must stay in step whenever a
      // preset kind is added.
      const pubBtn = document.createElement('button');
      pubBtn.type = 'button'; pubBtn.className = 'settings-btn preset-more-row';
      pubBtn.textContent = tr('preset_publish', 'Publish to the catalog');
      // Kinds the community catalog accepts (mirrors CATALOG_KINDS). Only these
      // prefill the portal's kind select; a non-listable kind (e.g.
      // ambient-layout) opens the portal without a kind so the user picks a
      // real one instead of it silently defaulting to "theme".
      const CATALOG_PUBLISH_KINDS = ['theme', 'bg', 'page', 'deck', 'widget', 'ambient', 'bundle', 'icons', 'sounds', 'topbar'];
      pubBtn.addEventListener('click', async () => {
        await copy(code);
        const params = new URLSearchParams({ name: String(name || '').slice(0, 60) });
        if (CATALOG_PUBLISH_KINDS.includes(kind)) params.set('kind', kind);
        window.open('https://xenon-app.com/submit/?' + params.toString(), '_blank', 'noopener');
        toast(tr('preset_publish_hint2', 'Code copied: paste it into the "Share code" field of the publish page.'), '', 'info');
      });
      more.appendChild(pubBtn);

      // ANY export can additionally be protected with a set of access codes: the
      // shared file installs only for someone who also has a code. The lock just
      // encrypts the inner code string, so it is kind-agnostic (unlock → decode →
      // the normal per-kind import path runs).
      addLockSection(more, close, kind, name, code, row.lastElementChild);
      body.appendChild(more);
    }

    // Optional "protect with access codes" panel under the theme share dialog.
    function addLockSection(body, closeDialog, kind, name, code, mainKey) {
      const wrap = document.createElement('div');

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'settings-btn preset-more-row preset-lock-toggle';
      toggle.textContent = tr('preset_lock_toggle', 'Protect with access codes');
      toggle.setAttribute('aria-expanded', 'false');
      wrap.appendChild(toggle);

      const form = document.createElement('div');
      form.className = 'preset-lock-form';
      form.hidden = true;

      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_lock_desc', 'Generate a set of access codes. Share the protected file with anyone: it only installs for someone who also has one of the codes. Hand a different code to each person.');
      form.appendChild(desc);

      const label = document.createElement('label');
      label.className = 'preset-lock-count';
      const labelText = document.createElement('span');
      labelText.textContent = tr('preset_lock_count', 'How many codes?');
      const num = document.createElement('input');
      num.type = 'number'; num.min = '1'; num.max = String(LOCK_MAX_KEYS); num.value = '10';
      num.className = 'preset-lock-count-input';
      label.appendChild(labelText); label.appendChild(num);
      form.appendChild(label);

      const genRow = actionRow();
      const gen = document.createElement('button');
      gen.type = 'button'; gen.className = 'settings-btn primary';
      gen.textContent = tr('preset_lock_generate', 'Generate codes');
      gen.addEventListener('click', async () => {
        const n = Math.max(1, Math.min(LOCK_MAX_KEYS, parseInt(num.value, 10) || 10));
        const prev = gen.textContent;
        gen.disabled = true; gen.textContent = tr('preset_lock_generating', 'Generating…');
        try {
          // Encrypt the raw envelope JSON, not the re-encoded code: locking the
          // b64url code would base64 an already-base64 payload, inflating a
          // font-embedded theme past MAX_CODE_BYTES so it could never be decoded
          // back on import. decodePreset() accepts the JSON form directly.
          let inner = code;
          try { inner = b64urlDecode(code); } catch { /* not b64url (already JSON) → lock as-is */ }
          const res = await lockPreset(inner, { kind, name, appVersion: appVersion(), exportedAt: stamp() }, n);
          closeDialog();
          openLockedShareDialog(kind, name, res.code, res.codes);
        } catch {
          gen.disabled = false; gen.textContent = prev;
          toast(tr('preset_lock_fail', 'Could not protect this export. Try again.'), '', 'error');
        }
      });
      genRow.appendChild(gen);
      form.appendChild(genRow);

      toggle.addEventListener('click', () => {
        form.hidden = !form.hidden;
        toggle.classList.toggle('is-open', !form.hidden);
        toggle.setAttribute('aria-expanded', String(!form.hidden));
        // One main key on screen: with the form open, it is the form's.
        mainKey.classList.toggle('primary', form.hidden);
      });
      wrap.appendChild(form);
      body.appendChild(wrap);
    }

    // Result dialog for a protected export: the shareable (encrypted) bundle plus
    // the one-time codes to hand out. The codes are shown ONCE — there is no copy
    // kept anywhere, so the exporter must save them now.
    function openLockedShareDialog(kind, name, lockedCode, codes) {
      const { body } = buildModal(tr('preset_share_title', 'Share preset'));

      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_' + kind, kind);
      what.appendChild(chip);
      const lockChip = document.createElement('span');
      lockChip.className = 'preset-modal-kind preset-locked-chip';
      lockChip.textContent = tr('preset_locked_chip', 'Protected');
      what.appendChild(lockChip);
      if (name) {
        const nm = document.createElement('span');
        nm.className = 'preset-modal-whatname';
        nm.textContent = name;
        what.appendChild(nm);
      }
      body.appendChild(what);

      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_lock_result_desc', 'Share this file or link with anyone. It only installs for someone who also has one of the access codes below: give a different code to each person.');
      body.appendChild(desc);

      const oversize = lockedCode.length > LINK_SOFT_MAX;
      const link = linkFor(lockedCode);
      let field = null;
      if (oversize) {
        const note = document.createElement('p');
        note.className = 'preset-modal-desc';
        note.textContent = tr('preset_share_toobig_link', 'This preset is large (it embeds images), so it travels as a file instead of a link.');
        body.appendChild(note);
      } else {
        field = codeField(link, true);
        body.appendChild(field);
      }

      const row = actionRow();
      const dlBtn = document.createElement('button');
      // This file IS the exported (protected) theme: the label says so, so it can't be
      // mistaken for a generic download.
      dlBtn.type = 'button'; dlBtn.className = 'settings-btn';
      dlBtn.textContent = tr('preset_lock_download', 'Download protected file');
      dlBtn.addEventListener('click', () => {
        let pretty = link;
        try { pretty = JSON.stringify(JSON.parse(b64urlDecode(lockedCode)), null, 2); } catch { /* keep link */ }
        const safe = String(name || kind).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 40) || kind;
        download('xenon-' + kind + '-' + safe + '-locked.json', pretty);
      });
      row.appendChild(dlBtn);
      if (!oversize) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button'; copyBtn.className = 'settings-btn';
        copyBtn.textContent = tr('preset_copy_link', 'Copy link');
        copyBtn.addEventListener('click', async () => {
          const ok = await copy(link);
          copyBtn.textContent = ok ? tr('preset_copied', 'Copied!') : tr('preset_copy_fail', 'Select & copy');
          if (!ok) field.select();
          setTimeout(() => { copyBtn.textContent = tr('preset_copy_link', 'Copy link'); }, 1600);
        });
        row.appendChild(copyBtn);
      }
      body.appendChild(row);

      const codesHead = document.createElement('p');
      codesHead.className = 'preset-modal-desc preset-lock-codes-head';
      codesHead.textContent = tr('preset_lock_codes_head', 'Access codes');
      body.appendChild(codesHead);

      const list = document.createElement('div');
      list.className = 'preset-lock-codes';
      codes.forEach((c, i) => {
        const rowc = document.createElement('div');
        rowc.className = 'preset-lock-code-row';
        const idx = document.createElement('span');
        idx.className = 'preset-lock-code-idx';
        idx.textContent = String(i + 1);
        const val = document.createElement('code');
        val.className = 'preset-lock-code-val';
        val.textContent = c;
        const cp = document.createElement('button');
        cp.type = 'button'; cp.className = 'settings-btn preset-lock-code-copy';
        cp.textContent = tr('preset_copy', 'Copy');
        cp.addEventListener('click', async () => {
          const ok = await copy(c);
          cp.textContent = ok ? tr('preset_copied', 'Copied!') : tr('preset_copy_fail', 'Select & copy');
          setTimeout(() => { cp.textContent = tr('preset_copy', 'Copy'); }, 1400);
        });
        rowc.appendChild(idx); rowc.appendChild(val); rowc.appendChild(cp);
        list.appendChild(rowc);
      });
      body.appendChild(list);

      const codesText = () => codes.map((c, i) => (i + 1) + '. ' + c).join('\n');
      const tools = actionRow();
      const dlCodes = document.createElement('button');
      dlCodes.type = 'button'; dlCodes.className = 'settings-btn';
      dlCodes.textContent = tr('preset_lock_download_codes', 'Download codes (.txt)');
      dlCodes.addEventListener('click', () => {
        const safe = String(name || kind).replace(/[^a-z0-9._-]+/gi, '-').slice(0, 40) || kind;
        const header = tr('preset_lock_codes_head', 'Access codes') + (name ? ' — ' + name : '') + '\n\n';
        download('xenon-' + kind + '-' + safe + '-codes.txt', header + codesText() + '\n', 'text/plain');
      });
      tools.appendChild(dlCodes);
      const copyAll = document.createElement('button');
      copyAll.type = 'button'; copyAll.className = 'settings-btn primary';
      copyAll.textContent = tr('preset_lock_copy_all', 'Copy all codes');
      copyAll.addEventListener('click', async () => {
        const ok = await copy(codesText());
        copyAll.textContent = ok ? tr('preset_lock_copied_all', 'Codes copied!') : tr('preset_copy_fail', 'Select & copy');
        setTimeout(() => { copyAll.textContent = tr('preset_lock_copy_all', 'Copy all codes'); }, 1600);
      });
      tools.appendChild(copyAll);
      body.appendChild(tools);

      const note = document.createElement('p');
      note.className = 'preset-modal-desc preset-lock-note';
      note.textContent = tr('preset_lock_codes_note', 'Save these codes now: they are shown only once. Each unlocks the theme and can be reused, so give one to each person and keep them private. If you lose them you cannot hand out new copies.');
      body.appendChild(note);
    }

    // Update something this install already unlocked, without asking for a code.
    //
    // `prefill` is the public locked file when the catalog has one ('' for a
    // limited copy, whose file is private). `sourceMeta.owner` = { entryId, have }
    // names what is installed. The hub answers only a device it already recorded
    // as an owner of that entry, so nothing is asked of the user and nothing a
    // stranger could ask for is handed out. What comes back is opened in the
    // normal import dialog, which is where the review and the permission check
    // happen: an update is never applied straight from here.
    //
    // Falls back instead of failing: with a public file the usual dialog opens and
    // asks for the code as before; a limited copy has no public file, so the user is
    // told how to bring the file in themselves. Resolves to what happened.
    async function updateOwned(prefill, sourceMeta) {
      const meta = sourceMeta && typeof sourceMeta === 'object' ? sourceMeta : {};
      const owner = meta.owner && typeof meta.owner === 'object' ? meta.owner : null;
      const code = typeof prefill === 'string' ? prefill : '';
      const entryId = owner && typeof owner.entryId === 'string' ? owner.entryId : '';
      const fallback = (why) => {
        if (code) { openImport(code, meta); return 'dialog'; }
        toast(tr(why === 'offline' ? 'preset_redeem_offline' : 'preset_update_not_linked',
          why === 'offline'
            ? 'Couldn’t reach the unlock service: check your connection and try again.'
            : 'This copy is not linked to this PC yet. Open the download link you were sent, choose the file here, and enter your code once.'), '', 'error');
        return 'none';
      };
      if (!REDEEM_ENTRY_ID_RE.test(entryId)) return fallback('not_linked');
      const locked = code ? peekLocked(code) : null;
      let r = null;
      try {
        const res = await fetch('/api/community/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entryId, have: typeof owner.have === 'string' ? owner.have : '', kv: (locked && locked.kv) || undefined }),
        });
        r = await res.json();
      } catch { r = null; }
      const outcome = await ownedUpdateOutcome(entryId, code, r);
      if (outcome.kind === 'current') {
        toast(tr('preset_update_current', 'You already have the latest version.'), '', 'info');
        return 'current';
      }
      if (outcome.kind === 'open') {
        openImport(outcome.inner, Object.assign({}, meta, { sourceVersion: meta.sourceVersion || outcome.version }));
        return 'opened';
      }
      if (outcome.kind === 'unreadable') {
        toast(tr('preset_update_failed', 'Could not open the update. Try again, or import it with your code.'), '', 'error');
        return code ? (openImport(code, meta), 'dialog') : 'none';
      }
      return fallback(outcome.kind);
    }

    // `draft: true` marks a code the assistant made: its dialogs replace the
    // previous draft's instead of opening on top of them.
    function openImport(prefill, sourceMeta) {
      if (sourceMeta && sourceMeta.draft === true) aiDrafts.open(() => openImportDialog(prefill, sourceMeta));
      else openImportDialog(prefill, sourceMeta);
    }

    function openImportDialog(prefill, sourceMeta) {
      const source = sourceMeta && typeof sourceMeta === 'object' ? sourceMeta : {};
      importSource = {
        source: source.source === 'catalog' ? 'catalog' : 'import',
        sourceId: typeof source.sourceId === 'string' ? source.sourceId.slice(0, 80) : '',
        // Catalog entry version — recorded in the install receipt so EVERY
        // kind (not just pkgId widgets) becomes update-checkable.
        sourceVersion: typeof source.sourceVersion === 'string' ? source.sourceVersion.slice(0, 20) : '',
        // Catalog-stamped performance note — repeated inside the import dialog
        // so it is seen at the moment of decision, not only on the store card.
        perfWarning: source.perfWarning === true,
        // The Maker's "Put on screen" link: placed as soon as it is installed.
        place: source.place === true,
        // Set by the Store for its own drops. Needs the Store's code: a pasted
        // one, a link or a file never reads as official.
        official: source.source === 'catalog' && source.official === true && !!prefill,
      };
      // The catalog's word that the pass trial may open this entry (supporter
      // tier, not limited, past its first 30 days); the hub has the last word.
      const trialEligible = source.trialEligible === true;
      // A supporter-tier drop from the Store (not a limited one, which a
      // membership does not open): someone without a code gets a way to join.
      const supporterDrop = source.supporterDrop === true;
      // Sold for Sparks (catalog `sparks`, 1 Spark = 1 US cent). A Sparks-only
      // drop is never opened by a pass or the trial, so redeem is not its way in.
      // Only a remote-locked Store entry has a sale: the sheet (js/store-catalog/buy-sheet.js) shows it.
      const sealed = prefill ? peekLocked(prefill) : null;
      const sparksPrice = window.BuySheet && sealed && sealed.remote && Number.isInteger(source.sparks) && source.sparks > 0 ? source.sparks : 0;
      // Becomes true when the hub refuses the pass on a drop it sells (passRefusedOnSale).
      let sparksOnly = sparksPrice > 0 && source.sparksOnly === true;
      let sale = null;
      const { body, close, overlay, modal } = buildModal(importTitle(), () => { if (sale) sale.destroy(); });
      const desc = document.createElement('p');
      desc.className = 'preset-modal-desc';
      desc.textContent = tr('preset_import_desc', 'Paste a preset link or code, or choose a .json file.');
      body.appendChild(desc);
      let perfNote = null;
      if (importSource.perfWarning) {
        perfNote = document.createElement('p');
        perfNote.className = 'preset-modal-desc preset-perf-note';
        perfNote.textContent = tr('preset_perf_warning', 'Heads up: this item may use more resources than most. You can pause it anytime from the Store, Installed tab.');
        body.appendChild(perfNote);
      }

      const field = codeField('', false);
      field.placeholder = tr('preset_import_placeholder', 'Paste the link or code here…');
      body.appendChild(field);
      // From the Store the code is already here: a wall of base64 and "paste a
      // code" say nothing to the person installing it. Its name does.
      const fromStore = !!prefill && importSource.source === 'catalog';
      if (fromStore) {
        desc.hidden = true;
        field.hidden = true;
        const itemName = typeof source.name === 'string' ? source.name.trim().slice(0, 80) : '';
        if (itemName) {
          const what = document.createElement('div');
          what.className = 'preset-modal-what';
          const nm = document.createElement('span');
          nm.className = 'preset-modal-whatname';
          nm.textContent = itemName;
          what.appendChild(nm);
          body.insertBefore(what, field);
        }
      }

      // A protected preset needs an unlock code too — reveal this field the
      // moment the pasted content is recognised as a locked bundle.
      const unlockWrap = document.createElement('div');
      unlockWrap.className = 'preset-unlock-wrap';
      unlockWrap.hidden = true;
      const unlockLabel = document.createElement('label');
      unlockLabel.className = 'preset-unlock-label';
      const unlockText = document.createElement('span');
      unlockText.textContent = tr('preset_unlock_label', 'Unlock code');
      const unlockField = document.createElement('input');
      unlockField.type = 'text';
      unlockField.className = 'preset-unlock-field';
      unlockField.placeholder = tr('preset_unlock_placeholder', 'Enter your code…');
      unlockLabel.appendChild(unlockText); unlockLabel.appendChild(unlockField);
      unlockWrap.appendChild(unlockLabel);
      // Hub codes are nominative — say so right where they get typed.
      const unlockNote = document.createElement('div');
      unlockNote.className = 'preset-unlock-note';
      unlockNote.hidden = true;
      unlockNote.textContent = tr('preset_redeem_note',
        'Your code is personal and works on up to 3 of your devices. Don’t share it: codes used beyond that are detected and blocked.');
      unlockWrap.appendChild(unlockNote);

      // A supporter pass opens every supporter drop, so typing it again for
      // each one was pure friction. The server remembers it after the first
      // successful unlock and fills it in from disk when this field is left
      // empty — the code itself never comes back to the browser, so all we get
      // here is whether there is one (GET /api/community/supporter).
      let savedPass = false;
      // True once both reads below have settled, so the join line never flashes
      // for a supporter whose saved code is still being looked up.
      let passKnown = false;
      // The pass trial on this PC ({ state, used, endsAt }); the code itself
      // stays on the server like the saved pass (GET /api/community/trial).
      let trialRun = null;
      const trialActive = () => !!(trialRun && trialRun.state === 'active');
      // An empty field works when the server has a code to fill in.
      const emptyOk = () => !sparksOnly && ((savedPass && !passLapsed) || trialActive());
      // Whether any saved code here can pay (a Sparks code, or a pass holding Sparks),
      // from GET /api/community/sparks.
      let savedCanBuy = false;
      const trialDate = (ms) => (window.TrialPass ? window.TrialPass.dateText(ms) : new Date(ms).toLocaleDateString());
      let askedSaved = false;
      // Asked the first time a remote-locked payload is actually recognised, not
      // on every Import dialog: most imports are an ordinary shared theme and
      // have no business asking about supporter passes.
      const askSavedOnce = () => {
        if (askedSaved) return;
        askedSaved = true;
        // Best-effort and unawaited: the dialog works either way, and a failed
        // read simply means the code gets typed as it always did.
        const pass = fetch('/api/community/supporter')
          .then((r) => r.json())
          .then((r) => { if (r && r.saved) { savedPass = true; syncUnlockVisibility(); } })
          .catch(() => {});
        const trial = fetch('/api/community/trial')
          .then((r) => r.json())
          .then((r) => { if (r && r.ok) { trialRun = r; syncUnlockVisibility(); } })
          .catch(() => {});
        const sparks = !sparksPrice ? Promise.resolve() : fetch('/api/community/sparks')
          .then((r) => r.json())
          .then((r) => { if (r && r.ok) { savedCanBuy = r.canBuy === true; syncUnlockVisibility(); } })
          .catch(() => {});
        Promise.all([pass, trial, sparks]).then(() => { passKnown = true; syncUnlockVisibility(); });
      };
      // With a saved pass or a running trial there is nothing to type: one line
      // says what will unlock it, and the field only comes back on request.
      // Forgetting the pass lives in Settings, next to where it is saved.
      let typingOther = false;
      const savedRow = document.createElement('div');
      savedRow.className = 'preset-unlock-saved';
      savedRow.hidden = true;
      const savedText = document.createElement('span');
      const otherBtn = document.createElement('button');
      otherBtn.type = 'button';
      otherBtn.className = 'settings-btn subtle preset-unlock-forget';
      otherBtn.textContent = tr('preset_redeem_other', 'Use another code');
      otherBtn.addEventListener('click', () => {
        typingOther = true;
        syncUnlockVisibility();
        unlockField.focus();
      });
      savedRow.appendChild(savedText); savedRow.appendChild(otherBtn);
      unlockWrap.appendChild(savedRow);

      // Only for someone with no code at all: no pass saved, no trial used yet,
      // and a drop the trial may open.
      const tryRow = document.createElement('div');
      tryRow.className = 'preset-unlock-saved preset-unlock-try';
      tryRow.hidden = true;
      const tryText = document.createElement('span');
      tryText.textContent = tr('trial_try_note', 'No code yet? Try the supporter pass free for 7 days.');
      const tryBtn = document.createElement('button');
      tryBtn.type = 'button';
      tryBtn.className = 'settings-btn subtle preset-unlock-forget';
      tryBtn.textContent = tr('trial_try_btn', 'Try 7 days free');
      tryBtn.addEventListener('click', () => { if (window.TrialPass) window.TrialPass.openTry('import', { onCode: (code) => { unlockField.value = code; importBtn.click(); } }); });
      tryRow.appendChild(tryText); tryRow.appendChild(tryBtn);
      unlockWrap.appendChild(tryRow);

      // No code and no trial to offer: say where a code comes from instead of
      // leaving an empty field as the only way forward.
      const joinRow = document.createElement('div');
      joinRow.className = 'preset-unlock-saved preset-unlock-try';
      joinRow.hidden = true;
      const joinText = document.createElement('span');
      joinText.textContent = tr('preset_join_note', 'No code yet? Supporters get one, and it opens the supporter drops, this one included.');
      const joinLink = document.createElement('a');
      joinLink.className = 'settings-btn subtle preset-unlock-forget';
      const consts = window.Xenon && window.Xenon.constants;
      joinLink.href = consts && typeof consts.supportUrl === 'function'
        ? consts.supportUrl('store-unlock') : 'https://www.buymeacoffee.com/marcimastro98/membership';
      joinLink.target = '_blank'; joinLink.rel = 'noopener noreferrer'; joinLink.dataset.supportSource = 'store-unlock';
      joinLink.textContent = tr('gallery_supporters_join', 'Become a supporter');
      joinRow.appendChild(joinText); joinRow.appendChild(joinLink);
      unlockWrap.appendChild(joinRow);

      // Bought with Sparks: a box the buyer ticks, then one press. The box asks for
      // delivery now and accepts that the right of withdrawal ends with it, so it
      // starts empty and is never remembered. The local server picks the code that
      // pays (the pass, else the Sparks code) and answers with the content key.
      let boughtCek = '';
      let boughtCopyNo = 0;
      // The hub said the pass opens it: from then on Import redeems as usual.
      let useRedeem = false;
      // The saved pass is past its window: it no longer opens new drops, so a
      // "supporters or Sparks" drop shows its price again.
      let passLapsed = false;
      // Until the hub has said whether this copy is already theirs, the sale waits.
      let ownedKnown = false;
      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.textContent = tr('sparks_buy_now', 'Buy now');
      // To the Store's Sparks tab, where the packs are sold: this window steps aside.
      const buyMore = document.createElement('button');
      buyMore.type = 'button';
      buyMore.textContent = tr('sparks_buy_more', 'Buy Sparks');
      buyMore.addEventListener('click', () => {
        if (!window.XenonCredits || typeof window.XenonCredits.openShop !== 'function') return;
        close();
        window.XenonCredits.openShop();
      });
      const buyBox = document.createElement('input');
      buyBox.type = 'checkbox';
      // The field comes back for a code the server does not have (or no longer accepts).
      const askForCode = () => { typingOther = true; syncUnlockVisibility(); unlockField.focus(); };
      const buyFailed = (r) => {
        const err = r && r.error;
        if (err === 'included') {
          useRedeem = true;
          syncUnlockVisibility();
          toast(tr('sparks_err_included', 'Your supporter code opens this one: no Sparks needed.'), '', 'info');
          importBtn.click();
        } else if (err === 'pc_only') {
          toast(tr('sparks_buy_pc_only', 'Buying works only on the PC'), '', 'error');
        } else if (err === 'no_code') {
          askForCode();
          toast(tr('sparks_err_no_code', 'Enter your Sparks code (XC-…) or your supporter code (XS-…).'), '', 'info');
        } else if (err === 'no_sparks') {
          sale.setHeld(r.balance);
          toast(Number.isInteger(r.balance)
            ? tr('sparks_err_short', 'Not enough Sparks: this costs {price}, you have {balance}.')
              .replace('{price}', String(Number.isInteger(r.price) ? r.price : sparksPrice)).replace('{balance}', String(r.balance))
            : tr('sparks_err_short_plain', 'Not enough Sparks for this one.'), '', 'error');
        } else if (err === 'consent_required') {
          toast(tr('sparks_tick_first', 'Tick the box to buy.'), '', 'info');
        } else if (err === 'not_for_sale') {
          toast(tr('sparks_err_not_for_sale', 'This drop is not sold for Sparks right now.'), '', 'error');
        } else if (err === 'sold_out') {
          toast(tr('sparks_err_sold_out', 'This drop is sold out.'), '', 'error');
        } else if (err === 'revoked') {
          toast(tr('sparks_err_revoked', 'This code was switched off. Use the newest one from your email.'), '', 'error');
        } else if (err === 'limit') {
          toast(tr('preset_redeem_limit', 'This code has reached its 3-device limit. Contact support to reset it.'), '', 'error');
        } else if (err === 'bad_code' || err === 'wrong_code' || err === 'bad_entry' || err === 'bad_request') {
          // A saved Sparks code the hub no longer knows was dropped by the server.
          if (err === 'bad_code' && !canonCode(unlockField.value)) savedCanBuy = false;
          askForCode();
          toast(tr('preset_unlock_bad', 'Wrong or invalid code.'), '', 'error');
        } else if (err === 'rate_limited' || err === 'busy') {
          toast(tr('devclean_unlock_rate', 'Too many attempts. Try again in a few minutes.'), '', 'error');
        } else {
          toast(tr('preset_redeem_offline', 'Couldn’t reach the unlock service: check your connection and try again.'), '', 'error');
        }
      };
      // The hub refused the pass (not an XL code) on a drop it sells for Sparks:
      // the pass never opens those. Instead of "wrong code", say so and show the
      // sale: here when this window sells it, else on the entry's Store page (a
      // window opened without the catalog's price, e.g. from a pasted code).
      const passRefusedOnSale = async (locked) => {
        if (canonCode(unlockField.value).startsWith('XL')) return false;
        const why = tr('sparks_err_pass_not_this', 'Your supporter code doesn’t open this one: it is bought with Sparks, and the Sparks on your pass can pay for it.');
        if (sale) {
          sparksOnly = true;
          syncUnlockVisibility();
          toast(why, '', 'info');
          return true;
        }
        let entry = null;
        try {
          const cat = await (await fetch('/api/community/catalog')).json();
          entry = cat && Array.isArray(cat.entries) ? cat.entries.find((e) => e && e.id === locked.entryId) : null;
        } catch { entry = null; }
        if (!entry || entry.limited || !(entry.sparks > 0) || !window.CommunityGallery) return false;
        close();
        toast(why, '', 'info');
        window.CommunityGallery.openEntryById(locked.entryId);
        return true;
      };
      const buyWithSparks = async (locked, again = false) => {
        // Nothing spends without the box, whichever button got here. `again` is a
        // copy the hub says is already theirs: no box, and no consent sent, so if
        // that turned out wrong the hub refuses instead of charging.
        if (!again && !buyBox.checked) {
          sale.askTick();
          return;
        }
        buyBox.checked = false;
        buyBtn.disabled = true; importBtn.disabled = true;
        sale.busy(true);
        const typed = canonCode(unlockField.value);
        let r = null;
        try {
          const res = await fetch('/api/community/buy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entryId: locked.entryId, code: /^X[CS]/.test(typed) ? unlockField.value : '', kv: locked.kv || 1, consent: again ? undefined : BUY_CONSENT }),
          });
          // A paired device is refused (REMOTE_ADMIN): nothing was spent.
          r = res.status === 403 ? { ok: false, error: 'pc_only' } : await res.json();
        } catch { r = null; }
        if (!r || !r.ok || typeof r.cek !== 'string' || !r.cek) {
          buyBtn.disabled = false; importBtn.disabled = false;
          sale.busy(false);
          // The check was only a shortcut: the sale simply stays.
          if (again) return;
          syncUnlockVisibility();
          buyFailed(r);
          return;
        }
        boughtCek = r.cek;
        boughtCopyNo = Number.isInteger(r.copyNo) && r.copyNo > 0 ? r.copyNo : 0;
        if (window.XenonCredits && typeof window.XenonCredits.refresh === 'function') window.XenonCredits.refresh(true);
        const balance = Number.isInteger(r.balance) ? r.balance : null;
        const shown = await sale.finish({ bought: r.bought === true, balance, emailed: r.emailed === true });
        buyBtn.disabled = false; importBtn.disabled = false;
        if (shown || again) return;
        // Closed while it went through: it is paid for, so it still gets said.
        const done = r.bought
          ? tr('sparks_bought', 'Bought for {n} Sparks: it is yours on up to 3 PCs.').replace('{n}', String(sparksPrice))
          : tr('sparks_owned', 'You already own it: installing it again, no Sparks spent.');
        const left = balance === null ? '' : ' ' + tr('sparks_left', '{n} Sparks left.').replace('{n}', String(balance));
        toast(done + left, '', 'success');
      };
      buyBtn.addEventListener('click', () => {
        const locked = peekLocked(field.value);
        if (locked && locked.remote) buyWithSparks(locked);
      });
      const askOwned = async () => {
        const locked = peekLocked(field.value);
        let owned = false;
        if (locked && locked.remote) {
          try {
            const res = await fetch('/api/community/sparks/owned?entryId=' + encodeURIComponent(locked.entryId));
            owned = (await res.json()).owned === true;
          } catch { /* unknown: the sale shows, and the hub never charges twice */ }
        }
        if (owned) await buyWithSparks(locked, true);
        ownedKnown = true;
        syncUnlockVisibility();
      };
      // The tick is for the code it was given with: a new code asks again.
      unlockField.addEventListener('input', () => {
        if (!sale) return;
        buyBox.checked = false;
        syncUnlockVisibility();
      });

      // Remote-locked (v2) bundles take a hub code redeemed via the local
      // server instead of an offline unlock code — same field, clearer label.
      // XS = supporter pass, XL = per-drop code (limited/purchased).
      const syncUnlockVisibility = () => {
        const locked = peekLocked(field.value);
        const remote = !!(locked && locked.remote);
        const useSaved = remote && emptyOk() && !typingOther;
        unlockWrap.hidden = !locked;
        unlockLabel.hidden = useSaved;
        unlockNote.hidden = !remote || useSaved;
        savedRow.hidden = !useSaved;
        savedText.textContent = savedPass
          ? tr('preset_redeem_saved_ready', 'Your supporter code saved on this PC unlocks it.')
          : tr('trial_import_ready', 'Your free trial unlocks it, until {date}.')
            .replace('{date}', trialRun && trialRun.endsAt ? trialDate(trialRun.endsAt) : '');
        tryRow.hidden = !(remote && trialEligible && !emptyOk() && trialRun && trialRun.used === false);
        joinRow.hidden = !(remote && supporterDrop && passKnown && !emptyOk() && tryRow.hidden);
        if (remote) {
          askSavedOnce();
          unlockText.textContent = sparksOnly ? tr('sparks_code_label', 'Your Sparks code') : tr('preset_unlock_label', 'Unlock code');
          unlockField.placeholder = sparksOnly
            ? tr('sparks_code_placeholder', 'XC-… / XS-… / XL-…')
            : tr('preset_redeem_placeholder2', 'XS-XXXX-XXXX-XXXX / XL-XXXX-XXXX-XXXX');
        } else {
          unlockText.textContent = tr('preset_unlock_label', 'Unlock code');
          unlockField.placeholder = tr('preset_unlock_placeholder', 'Enter your code…');
        }
        if (!sale) return;
        sale.sync({
          known: passKnown && ownedKnown,
          // With a pass saved, a "supporters or Sparks" drop opens with the pass:
          // nothing to buy.
          selling: remote && !boughtCek && !useRedeem && !(savedPass && !sparksOnly && !passLapsed),
          sparksOnly,
          opens: useSaved || useRedeem,
          opensText: savedText.textContent,
          trial: !tryRow.hidden,
          member: savedPass && !passLapsed,
          canPay: savedCanBuy,
          typing: typingOther,
          typed: canonCode(unlockField.value),
        });
      };
      field.addEventListener('input', syncUnlockVisibility);
      if (prefill) { field.value = prefill; syncUnlockVisibility(); }
      body.appendChild(unlockWrap);

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.json,application/json';
      fileInput.style.display = 'none';
      fileInput.addEventListener('change', () => {
        const f = fileInput.files && fileInput.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => { field.value = String(reader.result || ''); syncUnlockVisibility(); };
        reader.readAsText(f);
      });
      body.appendChild(fileInput);

      const row = actionRow();
      const fileBtn = document.createElement('button');
      fileBtn.type = 'button'; fileBtn.className = 'settings-btn subtle';
      fileBtn.textContent = tr('preset_import_file', 'Choose file…');
      fileBtn.hidden = fromStore;
      fileBtn.addEventListener('click', () => fileInput.click());
      const importBtn = document.createElement('button');
      importBtn.type = 'button'; importBtn.className = 'settings-btn primary';
      importBtn.textContent = importApplyLabel();
      importBtn.addEventListener('click', async () => {
        // Protected preset: unwrap it with the recipient's code first, then treat
        // the decrypted inner code exactly like a normal paste.
        const locked = peekLocked(field.value);
        let env;
        if (locked) {
          // A Sparks-only drop, or a Sparks code typed in the field, is bought,
          // not redeemed: Import asks for the same box the button does.
          const typedSparks = canonCode(unlockField.value).startsWith('XC');
          const typedItem = canonCode(unlockField.value).startsWith('XL');
          if (locked.remote && sparksPrice && !boughtCek && !useRedeem && !typedItem && (sparksOnly || typedSparks)) {
            syncUnlockVisibility();
            buyWithSparks(locked);
            return;
          }
          if (unlockWrap.hidden) {
            syncUnlockVisibility();
            // With a saved pass there is nothing to ask for — reveal the field
            // for the record and carry on with the unlock.
            if (!(locked.remote && emptyOk())) {
              unlockField.focus();
              toast(tr(locked.remote ? 'preset_redeem_needed2' : 'preset_unlock_needed',
                locked.remote
                  ? 'This drop is protected. Enter your personal code (XS-… or XL-…) to unlock it.'
                  : 'This preset is protected. Enter the access code to import it.'), '', 'info');
              return;
            }
          }
          // An empty field is a valid submission for a remote drop when this PC
          // has a saved pass: the server fills it in. Everywhere else it is
          // still nothing to work with.
          const usingSaved = locked.remote && emptyOk() && !canonCode(unlockField.value);
          // A trial code, typed or filled in by the server: its refusals mean
          // something else than a supporter pass's.
          const viaTrial = canonCode(unlockField.value).startsWith('XT') || (usingSaved && !savedPass);
          if (!boughtCek && !usingSaved && !canonCode(unlockField.value)) { unlockField.focus(); return; }
          let inner;
          if (locked.remote && boughtCek) {
            // Bought a moment ago: /api/community/buy already gave the key, and the
            // copy's number, which the receipt keeps for its widgets (init.edition).
            if (!importSource.sourceId) importSource = { source: 'catalog', sourceId: locked.entryId, sourceVersion: '' };
            if (boughtCopyNo) importSource = { ...importSource, copyNo: boughtCopyNo };
            importBtn.disabled = true;
            inner = await unlockWithCek(locked, boughtCek);
            importBtn.disabled = false;
          } else if (locked.remote) {
            if (!importSource.sourceId) importSource = { source: 'catalog', sourceId: locked.entryId, sourceVersion: '' };
            // One-time supporter code: the local server attaches the install id
            // and forwards to the hub, which returns the content key on success.
            importBtn.disabled = true;
            let r = null;
            try {
              const res = await fetch('/api/community/redeem', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // A file that names no key version was sealed before versions existed,
                // so it is sealed under the FIRST key. Saying so matters: with nothing
                // sent the hub answers with its LATEST key, which stops opening the
                // original download the day a newer version is published.
                // `enc` is the public locked content: a trial unlock is opened by the
                // local server, which keeps the key and the widgets (trial-vault.js).
                body: JSON.stringify({
                  entryId: locked.entryId, code: unlockField.value, kv: locked.kv || 1, enc: locked.enc,
                  catalogVersion: (locked.kind === 'widget' || locked.kind === 'ambient') ? importSource.sourceVersion : '',
                }),
              });
              r = await res.json();
            } catch { r = null; }
            importBtn.disabled = false;
            if (!r || !r.ok) {
              const err = r && r.error;
              if (r && r.forgot) {
                // The saved pass was replaced or revoked hub-side and has just
                // been dropped from this PC. Say that, rather than "wrong or
                // unknown code" about something the user never typed.
                savedPass = false;
                syncUnlockVisibility();
                unlockField.focus();
                toast(tr('preset_redeem_saved_stale', 'This code does not work. Paste the one from your latest supporter email.'), '', 'error');
              } else if (err === 'not_in_trial') {
                toast(tr('trial_err_not_in', 'This drop is not part of the trial. New drops usually join after their first 30 days; limited drops need their own code.'), '', 'error');
              } else if (err === 'trial_used') {
                toast(tr('trial_err_used', 'This PC has already had its free trial.'), '', 'error');
              } else if (viaTrial && err === 'expired') {
                toast(tr('trial_err_over', 'Your 7-day trial has ended. Support Xenon to keep unlocking drops.'), '', 'error');
                if (window.TrialPass) window.TrialPass.refresh();
              } else if (viaTrial && err === 'limit') {
                toast(tr('trial_err_other_pc', 'This trial code is already in use on another PC. A trial works on one install.'), '', 'error');
              } else if (err === 'expired') {
                passLapsed = true;
                syncUnlockVisibility();
                toast(tr('preset_redeem_expired', 'Your supporter period has ended: renew it to unlock new drops. Anything you already unlocked stays yours.'), '', 'error');
              } else if (err === 'limit') {
                toast(tr('preset_redeem_limit', 'This code has reached its 3-device limit. Contact support to reset it.'), '', 'error');
              } else if (err === 'wrong_code') {
                if (!(await passRefusedOnSale(locked))) {
                  toast(tr('preset_redeem_wrong', 'This code doesn’t unlock this drop. Supporter codes open supporter drops only; limited or purchased drops need their own code.'), '', 'error');
                }
              } else if (err === 'bad_code' || err === 'bad_entry' || err === 'bad_request') {
                toast(tr('preset_redeem_bad', 'Wrong or unknown code.'), '', 'error');
              } else if (err === 'rate_limited') {
                // The hub answered, so "couldn't reach" would send the user hunting
                // for a network problem that isn't there.
                toast(tr('devclean_unlock_rate', 'Too many attempts. Try again in a few minutes.'), '', 'error');
              } else {
                toast(tr('preset_redeem_offline', 'Couldn’t reach the unlock service: check your connection and try again.'), '', 'error');
              }
              // The saved pass was the one that failed, and the user typed
              // nothing: hand the field back rather than leave them re-pressing
              // Import against a code they cannot see.
              if (usingSaved) unlockField.focus();
              return;
            }
            if (r.saved) {
              toast(tr('preset_redeem_saved_toast', 'Code saved on this PC: you won’t have to paste it again.'), '', 'info');
            }
            if (Number.isFinite(r.trialEndsAt)) {
              // Installed with the trial: the receipt says so, and the end of
              // the trial takes it off again (js/store-supporters/trial-pass-ui.js).
              importSource = { ...importSource, trial: true };
              if (!trialActive()) {
                toast(tr('trial_started', 'Your 7-day trial is on until {date}.').replace('{date}', trialDate(r.trialEndsAt)), '', 'success');
              }
              if (window.TrialPass) window.TrialPass.refresh();
            }
            inner = typeof r.inner === 'string' && r.inner ? r.inner : await unlockWithCek(locked, r.cek);
          } else {
            inner = await unlockPreset(locked, unlockField.value);
          }
          if (!inner) { toast(tr('preset_unlock_bad', 'Wrong or invalid code.'), '', 'error'); return; }
          env = decodePreset(inner);
        } else {
          env = decodePreset(field.value);
        }
        if (!env) {
          // Pasting a raw draw() snippet here is a common mix-up — send them to
          // the "Code" editor instead of a bare "not a valid code" dead end.
          if (!locked && looksLikeBgCode(field.value)) {
            toast(tr('preset_import_looks_like_code', 'That looks like animated-background code: paste it into the "Code" box under Animated background, not here. Import only accepts a shared preset code, link, or .json file.'), '', 'info');
            return;
          }
          if (!locked && looksLikeUnlockCode(field.value)) {
            toast(tr('preset_import_looks_like_unlock', 'That is your unlock code, not the drop itself. Open the download link you were sent, choose the .json file here, and the unlock field will appear: your code goes there.'), '', 'info');
            return;
          }
          toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return;
        }
        // Deck profiles carry actions → their own review step (what's inside +
        // which deck it goes to), never applied straight from the paste box.
        if (env.kind === 'deck') {
          const prof = sanitizeDeckProfile(env.data, deckDeps());
          if (!prof || !countProfileKeys(prof)) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
          // Embedded widget dependencies (v4.4 codes): reviewed + installed via
          // the normal /sdk/install boundary; older codes simply have none.
          const deckWidgets = (env.data && Array.isArray(env.data.widgets)) ? env.data.widgets.slice(0, DECK_EMBED_MAX_WIDGETS) : [];
          close();
          openDeckImport(env.name || prof.name, prof, deckWidgets);
          return;
        }
        // A bundle can install community widgets → its own review step (what's
        // inside + the permission caution) before anything is written.
        if (env.kind === 'bundle') {
          close();
          openBundleImport(env.name, env.data, env.gridCols);
          return;
        }
        // A single community widget also installs code → its own review step
        // (name + what it can do + trust caution) before /sdk/install runs.
        if (env.kind === 'widget') {
          close();
          openWidgetImport(env.name, env.data);
          return;
        }
        // An Ambient scene installs code too → same review step, plus the
        // opt-in "use it as my scene" choice after install.
        if (env.kind === 'ambient') {
          close();
          openAmbientImport(env.name, env.data);
          return;
        }
        // A native canvas scene may bundle SDK widgets AND change the active
        // screensaver → its own review step (thumbnail + what's inside) first.
        if (env.kind === 'ambient-layout') {
          close();
          openAmbientLayoutImport(env.name, env.data);
          return;
        }
        // Theme / background / page don't install code, but the user should still
        // SEE what they're about to change before it happens — a preview step, so
        // every import kind feels the same (never apply-on-first-click).
        if (env.kind === 'theme') { close(); openThemeImport(env.name, env.data); return; }
        if (env.kind === 'bg') { close(); openBgImport(env.name, env.data); return; }
        if (env.kind === 'page') { close(); openPageImport(env.name, env.data, env.gridCols); return; }
        // Icon / sound packs write files (validated server-side) → preview first.
        if (env.kind === 'icons') { close(); openIconsImport(env.name, env.data); return; }
        if (env.kind === 'sounds') { close(); openSoundsImport(env.name, env.data); return; }
        if (env.kind === 'topbar') { close(); openTopbarImport(env.name, env.data); return; }
        // Defensive fallback: any future kind applies directly rather than silently
        // doing nothing.
        if (await applyPreset(env)) {
          close();
          const kindName = tr('preset_kind_' + env.kind, env.kind);
          toast(importDoneLabel(), env.name || kindName, 'success');
        } else {
          toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error');
        }
      });
      if (fromStore) row.appendChild(cancelKey(close));
      row.appendChild(fileBtn); row.appendChild(importBtn);
      body.appendChild(row);
      if (sparksPrice) {
        sale = window.BuySheet.mount({
          modal, overlay, close,
          item: { ...source.sale, name: source.name },
          price: sparksPrice, sparksOnly,
          box: buyBox, buy: buyBtn, more: buyMore, other: otherBtn,
          code: unlockLabel, codeNote: unlockNote, open: importBtn, note: perfNote,
          joinHref: joinLink.href,
          onBack: () => {
            typingOther = false;
            buyBox.checked = false;
            unlockField.value = '';
            syncUnlockVisibility();
          },
        });
        syncUnlockVisibility();
        askOwned();
      }
      if (skipsPasteStep(prefill, importSource.perfWarning)) importBtn.click();
    }

    // One action chip of an import review: "Media ×3", and for keyboard
    // shortcuts the combos themselves ("Keyboard shortcut: ctrl+shift+m, f5"),
    // because "×4" says nothing about which keys a profile will press on this PC.
    function actionChipLabel(label, type, count, profiles) {
      if (type === 'hotkey') {
        const combos = [];
        (profiles || []).forEach((p) => profileHotkeys(p, deckDeps()).forEach((c) => { if (!combos.includes(c)) combos.push(c); }));
        if (combos.length) {
          const shown = combos.slice(0, 8).join(', ') + (combos.length > 8 ? ', …' : '');
          return label + ': ' + shown;
        }
      }
      return label + (count > 1 ? ' ×' + count : '');
    }

    // Review step for an imported deck profile: shows the name, size and — the
    // part that matters — every ACTION TYPE the keys contain, with a plain-words
    // caution, before the user picks which deck it lands on. `prof` is already
    // sanitized; the summary therefore reflects exactly what would be stored.
    function openDeckImport(name, prof, deckWidgets) {
      const { body, close } = buildModal(importTitle());
      const widgets = Array.isArray(deckWidgets) ? deckWidgets.filter((w) => w && w.payload) : [];
      // Install the embedded dependencies (skipping same-id+version already
      // installed) BEFORE the profile lands, so its keys work right away. Each
      // payload goes through the normal /sdk/install validation; grants stay
      // per-user (approved when the widget is first assigned/used).
      const installDeps = async (tx) => {
        if (!widgets.length) return 0;
        let installed = 0;
        const have = new Map((await listSdkWidgets()).map((w) => [w.id, String(w.version || '')]));
        for (const w of widgets) {
          const id = String(w.id || (w.payload && w.payload.id) || '');
          if (id && have.has(id) && have.get(id) === String(w.version || '')) continue;   // same build present
          // applyWidget is the ONE client-side wrapper around /sdk/install —
          // a dependency install failure never blocks the profile itself.
          if (await applyWidget(w, tx)) installed++;
        }
        return installed;
      };

      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_deck', 'Deck profile');
      what.appendChild(chip);
      const nm = document.createElement('span');
      nm.className = 'preset-modal-whatname';
      nm.textContent = name || '';
      what.appendChild(nm);
      const keysCount = document.createElement('span');
      keysCount.className = 'preset-modal-kind';
      keysCount.textContent = countProfileKeys(prof) + ' ' + tr('preset_deck_keys', 'keys');
      what.appendChild(keysCount);
      body.appendChild(what);

      const summary = profileActionSummary(prof, deckDeps());
      const head = document.createElement('p');
      head.className = 'preset-modal-desc';
      head.textContent = summary.length
        ? tr('preset_deck_contains', 'This profile contains actions:')
        : tr('preset_deck_noactions', 'No actions: looks only.');
      body.appendChild(head);
      if (summary.length) {
        const acts = document.createElement('div');
        acts.className = 'preset-deck-acts';
        const DA = window.DeckActions;
        summary.forEach((s) => {
          const spec = DA && DA.actionSpec ? DA.actionSpec(s.type) : null;
          const chipEl = document.createElement('span');
          chipEl.className = 'preset-deck-act';
          chipEl.textContent = actionChipLabel(tr(spec && spec.labelKey, s.type), s.type, s.count, [prof]);
          acts.appendChild(chipEl);
        });
        body.appendChild(acts);
        const caution = document.createElement('p');
        caution.className = 'preset-modal-desc preset-deck-caution';
        caution.textContent = isOfficialInstall()
          ? tr('preset_official_deck_note', 'This profile comes from Xenon. Actions run only when you tap their key, and each one is re-checked by Xenon before it runs.')
          : tr('preset_deck_caution', 'Only import profiles from people you trust. Actions run only when you tap their key, and each one is re-checked by Xenon before it runs.');
        body.appendChild(caution);
        appendKeysToFinish(body, [prof]);
      }

      // Embedded widget dependencies: named + trust caution, like a bundle.
      if (widgets.length) {
        const wHead = document.createElement('p');
        wHead.className = 'preset-modal-desc';
        wHead.textContent = isOfficialInstall()
          ? tr('preset_official_deck_deps', 'It also installs the widgets its keys use:')
          : tr('preset_deck_deps_incoming', 'It also installs the community widgets its keys use:');
        body.appendChild(wHead);
        const wl = document.createElement('div');
        wl.className = 'preset-check-list preset-bundle-widgets';
        widgets.forEach((w) => {
          const bits = [];
          if (Array.isArray(w.actions) && w.actions.length) bits.push(w.actions.length + ' ' + tr('preset_bundle_actions', 'actions'));
          if (Array.isArray(w.hosts) && w.hosts.length) bits.push(tr('preset_bundle_network', 'network'));
          const r = document.createElement('div');
          r.className = 'preset-check-row is-static';
          const main = document.createElement('span');
          main.className = 'preset-check-main';
          const wnm = document.createElement('span');
          wnm.className = 'preset-check-name';
          wnm.textContent = String((w && w.name) || (w && w.id) || '');
          main.appendChild(wnm);
          if (bits.length) {
            const meta = document.createElement('span');
            meta.className = 'preset-check-meta';
            meta.textContent = bits.join(', ');
            main.appendChild(meta);
          }
          r.appendChild(main);
          wl.appendChild(r);
        });
        body.appendChild(wl);
        const wCaution = document.createElement('p');
        wCaution.className = 'preset-modal-desc preset-deck-caution';
        wCaution.textContent = isOfficialInstall()
          ? tr('preset_official_bundle_note', 'This package comes from Xenon. Its widgets run sandboxed with no network, stay hidden until you approve each one\'s permissions, and every action is re-checked by Xenon.')
          : tr('preset_bundle_caution', 'This package installs community widgets: code written by others. They run sandboxed with no network, stay hidden until you approve each one\'s permissions, and every action is re-checked by Xenon. Only import packages from people you trust.');
        body.appendChild(wCaution);
      }

      // Sound packs the profile's playSound keys reference (packs/<id>/<clip>).
      // Show them with an installed / "install it" hint so a shared profile's
      // soundboard keys aren't a silent no-op on a machine without the pack.
      const soundPackIds = Array.from(new Set(
        (JSON.stringify(prof).match(/packs\/([a-z0-9][a-z0-9-]{1,40})\//g) || [])
          .map((m) => m.slice('packs/'.length, -1))
      ));
      if (soundPackIds.length) {
        const spHead = document.createElement('p');
        spHead.className = 'preset-modal-desc';
        spHead.textContent = tr('preset_deck_soundpacks', 'Its keys play sounds from these packs:');
        body.appendChild(spHead);
        const spList = document.createElement('div');
        spList.className = 'preset-deck-acts';
        soundPackIds.forEach((id) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = id; spList.appendChild(c); });
        body.appendChild(spList);
        // Mark the ones not installed, so the user knows to grab them too.
        fetch('/deck/sound-packs').then((r) => r.json()).then((d) => {
          const have = new Set(((d && d.packs) || []).map((p) => p.id));
          const missing = soundPackIds.filter((id) => !have.has(id));
          if (missing.length) {
            const note = document.createElement('p');
            note.className = 'preset-modal-desc';
            note.textContent = tr('preset_deck_soundpacks_missing', 'Not installed yet. Get them from the community gallery so those keys play: ') + missing.join(', ');
            body.appendChild(note);
          }
        }).catch(() => { /* offline — skip the hint */ });
      }

      const D = window.Deck;
      const targets = (D && D.listDeckTargets) ? D.listDeckTargets() : [];
      const finish = (res) => {
        close();
        if (!res || !res.ok) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
        if (res.savedAsPreset) {
          toast(importDoneLabel(),
            tr('preset_deck_saved_preset', 'No Deck on the dashboard: saved to the Deck presets. Add a Deck widget and insert it from its profile menu.'), 'success');
        } else {
          toast(importDoneLabel(), name || tr('preset_kind_deck', 'Deck profile'), 'success');
        }
      };
      if (targets.length > 1) {
        const pickHead = document.createElement('p');
        pickHead.className = 'preset-modal-desc';
        pickHead.textContent = tr('preset_deck_target', 'Add to which Deck?');
        body.appendChild(pickHead);
        const list = document.createElement('div');
        list.className = 'preset-page-list';
        targets.forEach((tgt) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'preset-page-item';
          const tn = document.createElement('span');
          tn.className = 'preset-page-name';
          tn.textContent = tgt.label;
          const meta = document.createElement('span');
          meta.className = 'preset-page-meta';
          meta.textContent = tgt.profiles + ' ' + tr('deck_profiles', 'Profiles').toLowerCase();
          btn.appendChild(tn); btn.appendChild(meta);
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            const result = await runTrackedInstall('deck', name || prof.name, async (tx) => {
              await installDeps(tx);
              const imported = D.importSharedProfile(tgt.instanceId, prof, tx.id);
              if (imported && imported.ok) {
                if (imported.savedAsPreset) addUnique(tx.resources.deckPresetIds, imported.presetId);
                else if (imported.instanceId && imported.profileId) tx.resources.deckProfiles.push({ instanceId: imported.instanceId, profileId: imported.profileId });
              }
              return imported;
            });
            finish(result);
          });
          list.appendChild(btn);
        });
        body.appendChild(list);
      } else {
        const row = actionRow();
        const go = document.createElement('button');
        go.type = 'button'; go.className = 'settings-btn primary';
        go.textContent = importApplyLabel();
        go.addEventListener('click', async () => {
          if (!D || !D.importSharedProfile) { finish(null); return; }
          go.disabled = true;
          const result = await runTrackedInstall('deck', name || prof.name, async (tx) => {
            await installDeps(tx);
            const imported = D.importSharedProfile(targets.length ? targets[0].instanceId : '', prof, tx.id);
            if (imported && imported.ok) {
              if (imported.savedAsPreset) addUnique(tx.resources.deckPresetIds, imported.presetId);
              else if (imported.instanceId && imported.profileId) tx.resources.deckProfiles.push({ instanceId: imported.instanceId, profileId: imported.profileId });
            }
            return imported;
          });
          finish(result);
        });
        row.append(cancelKey(close), go);
        body.appendChild(row);
      }
    }

    // Review step for an imported bundle: shows WHAT it will do — apply a theme,
    // add N pages, and install M community widgets (with the same permission
    // caution as a manual widget install, since bundle widgets carry code) —
    // before anything is written. `data` is the raw envelope data; each part is
    // still re-validated by its own boundary when applied.
    function openBundleImport(name, data, gridCols) {
      const { body, close } = buildModal(importTitle());

      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_bundle', 'Package');
      what.appendChild(chip);
      if (name) {
        const nm = document.createElement('span');
        nm.className = 'preset-modal-whatname';
        nm.textContent = name;
        what.appendChild(nm);
      }
      body.appendChild(what);

      const d = (data && typeof data === 'object') ? data : {};
      const pages = Array.isArray(d.pages) ? d.pages : [];
      const widgets = Array.isArray(d.widgets) ? d.widgets.slice(0, BUNDLE_MAX_WIDGETS) : [];
      // Deck profiles are pre-sanitized HERE so the review reflects exactly what
      // would be stored (same boundary as a single deck import).
      const deckProfiles = (Array.isArray(d.decks) ? d.decks.slice(0, BUNDLE_MAX_DECKS) : [])
        .map(raw => sanitizeDeckProfile(raw, deckDeps()))
        .filter(p => p && countProfileKeys(p));

      const head = document.createElement('p');
      head.className = 'preset-modal-desc';
      head.textContent = tr('preset_bundle_contains', 'This package includes:');
      body.appendChild(head);

      const items = document.createElement('div');
      items.className = 'preset-deck-acts';
      const chipFor = (text) => {
        const c = document.createElement('span');
        c.className = 'preset-deck-act';
        c.textContent = text;
        items.appendChild(c);
      };
      // Ambient scenes travel in the same widgets array (surface is a display
      // hint; the manifest inside the payload is the authority) — name them
      // separately so the summary says what's really inside.
      const sceneCount = widgets.filter(w => w && w.surface === 'ambient').length;
      const tileCount = widgets.length - sceneCount;
      if (d.theme && typeof d.theme === 'object') chipFor(tr('preset_bundle_theme', 'Colours & style'));
      if (wallpaperPayload(d.wallpaper)) chipFor(tr('preset_bundle_wallpaper', 'Wallpaper picture'));
      if (pages.length) chipFor(pages.length + ' ' + tr('preset_bundle_pages', 'Pages'));
      if (deckProfiles.length) chipFor(deckProfiles.length + ' ' + tr('preset_bundle_decks', 'Deck profiles'));
      if (d.bg && typeof d.bg === 'object' && typeof d.bg.code === 'string' && d.bg.code.trim()) chipFor(tr('preset_kind_bg', 'Animated background'));
      if (window.TopbarShare && TopbarShare.read(d.topbar)) chipFor(tr('preset_kind_topbar', 'Top bar'));
      if (tileCount) chipFor(tileCount + ' ' + tr('preset_bundle_widgets', 'Community widgets'));
      if (sceneCount) chipFor(sceneCount + ' ' + tr('preset_bundle_scenes', 'Ambient scenes'));
      if (!items.childNodes.length) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); close(); return; }
      body.appendChild(items);

      // Deck profiles carry ACTIONS → the same transparency a single deck import
      // gets: every action type the keys contain, plus the plain-words caution.
      if (deckProfiles.length) {
        const merged = new Map();
        deckProfiles.forEach((prof) => {
          profileActionSummary(prof, deckDeps()).forEach((s) => merged.set(s.type, (merged.get(s.type) || 0) + s.count));
        });
        if (merged.size) {
          const dHead = document.createElement('p');
          dHead.className = 'preset-modal-desc';
          dHead.textContent = tr('preset_deck_contains', 'This profile contains actions:');
          body.appendChild(dHead);
          const acts = document.createElement('div');
          acts.className = 'preset-deck-acts';
          const DA = window.DeckActions;
          merged.forEach((count, type) => {
            const spec = DA && DA.actionSpec ? DA.actionSpec(type) : null;
            const chipEl = document.createElement('span');
            chipEl.className = 'preset-deck-act';
            chipEl.textContent = actionChipLabel(tr(spec && spec.labelKey, type), type, count, deckProfiles);
            acts.appendChild(chipEl);
          });
          body.appendChild(acts);
          const dCaution = document.createElement('p');
          dCaution.className = 'preset-modal-desc preset-deck-caution';
          dCaution.textContent = isOfficialInstall()
            ? tr('preset_official_deck_note', 'This profile comes from Xenon. Actions run only when you tap their key, and each one is re-checked by Xenon before it runs.')
            : tr('preset_deck_caution', 'Only import profiles from people you trust. Actions run only when you tap their key, and each one is re-checked by Xenon before it runs.');
          body.appendChild(dCaution);
          appendKeysToFinish(body, deckProfiles);
        }
      }

      // Name every widget and, when it declares them, its action/network needs —
      // the same transparency a manual install gets.
      if (widgets.length) {
        const wl = document.createElement('div');
        wl.className = 'preset-check-list preset-bundle-widgets';
        widgets.forEach((w) => {
          const bits = [];
          if (Array.isArray(w.actions) && w.actions.length) bits.push(w.actions.length + ' ' + tr('preset_bundle_actions', 'actions'));
          if (Array.isArray(w.hosts) && w.hosts.length) bits.push(tr('preset_bundle_network', 'network'));
          const r = document.createElement('div');
          r.className = 'preset-check-row is-static';
          const main = document.createElement('span');
          main.className = 'preset-check-main';
          const nm = document.createElement('span');
          nm.className = 'preset-check-name';
          nm.textContent = String(w && w.name || w && w.id || '') || tr('preset_kind_bundle', 'Package');
          main.appendChild(nm);
          if (bits.length) {
            const meta = document.createElement('span');
            meta.className = 'preset-check-meta';
            meta.textContent = bits.join(', ');
            main.appendChild(meta);
          }
          r.appendChild(main);
          wl.appendChild(r);
        });
        body.appendChild(wl);
        const caution = document.createElement('p');
        caution.className = 'preset-modal-desc preset-deck-caution';
        caution.textContent = isOfficialInstall()
          ? tr('preset_official_bundle_note', 'This package comes from Xenon. Its widgets run sandboxed with no network, stay hidden until you approve each one\'s permissions, and every action is re-checked by Xenon.')
          : tr('preset_bundle_caution', 'This package installs community widgets: code written by others. They run sandboxed with no network, stay hidden until you approve each one\'s permissions, and every action is re-checked by Xenon. Only import packages from people you trust.');
        body.appendChild(caution);
      }

      const row = actionRow();
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'settings-btn primary';
      go.textContent = importApplyLabel();
      go.addEventListener('click', async () => {
        go.disabled = true; go.textContent = tr('preset_bundle_installing', 'Installing…');
        const res = await runTrackedInstall('bundle', name, (tx) => applyBundle(d, name, gridCols, tx));
        close();
        // AFTER close(), never before: the grant dialog is a separate overlay, and
        // asking while this modal is still up is what made the prompt look like it
        // never appeared. Ungranted widgets are asked for one at a time here
        // because placing a tile is not a path every widget has — a badge-only
        // package would otherwise install and stay dead with nothing to tap.
        if (res && res.widgets && res.widgets.ids.length && window.CustomWidget
            && typeof CustomWidget.requestGrants === 'function') {
          try { await CustomWidget.getPackages(true); } catch { /* refresh best-effort */ }
          CustomWidget.requestGrants(res.widgets.ids.filter((id) => !/** @type {any} */ (window).CustomWidget.cachedPackages().some((p) => p && p.id === id && p.pumpStyle === true)));
        }
        if (!res || (!res.theme && !res.wallpaper && !res.pages && !res.decks && !res.bg && !res.topbar && !res.widgets.installed && !res.widgets.failed)) {
          toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error');
          return;
        }
        const parts = [];
        if (res.theme) parts.push(tr('preset_bundle_theme', 'Colours & style'));
        if (res.wallpaper) parts.push(tr('preset_bundle_wallpaper', 'Wallpaper picture'));
        if (res.pages) parts.push(res.pages + ' ' + tr('preset_bundle_pages', 'Pages'));
        if (res.decks) parts.push(res.decks + ' ' + tr('preset_bundle_decks', 'Deck profiles'));
        if (res.bg) parts.push(tr('preset_kind_bg', 'Animated background'));
        if (res.topbar) parts.push(tr('preset_kind_topbar', 'Top bar'));
        if (res.widgets.installed) parts.push(res.widgets.installed + ' ' + tr('preset_bundle_widgets', 'Community widgets'));
        toast(importDoneLabel(), parts.join(', ') || tr('preset_kind_bundle', 'Package'), 'success');
        if (res.decksAsPresets) {
          toast(importDoneLabel(),
            tr('preset_deck_saved_preset', 'No Deck on the dashboard: saved to the Deck presets. Add a Deck widget and insert it from its profile menu.'), 'info');
        }
        // A widget the page already carries needs no "add to this page" offer.
        if (res.widgets.installed) offerAddToPage(res.widgets.ids.filter(id => !res.widgets.placed.includes(id)));
        if (res.widgets.failed) {
          toast(tr('preset_bundle_widgets_failed', 'Some widgets could not be installed.'), '', 'error');
        }
      });
      row.append(cancelKey(close), go);
      body.appendChild(row);
    }

    // After a Store widget lands, say where it goes and offer to put it there.
    // One tile widget: a button that adds it to the page on screen now, through
    // the same path as the "+" panel (permissions asked there if needed). Several:
    // where to find them, "+" then "Installed". Ambient scenes and headless
    // widgets have no tile, so they are not offered a page.
    function offerAddToPage(pkgIds, single = false) {
      const CW = window.CustomWidget;
      if (!CW || typeof CW.cachedPackages !== 'function' || !window.XenonToast) return false;
      const ids = (pkgIds || []).filter(Boolean).map(String);
      const pkgs = (CW.cachedPackages() || []).filter((p) => p && ids.includes(p.id) && p.surface !== 'ambient' && p.tile !== false);
      if (!pkgs.length) return false;
      // One widget by itself goes into use, a pump style onto the pump; the rest is offered (js/store-catalog/place-installed.js).
      const PI = /** @type {any} */ (window).PlaceInstalled; if (PI) PI.useInstalled(pkgs, { link: importSource.place === true, single }, (left) => showInstalledToast(CW, left)); else if (importSource.place !== true) showInstalledToast(CW, pkgs);
      return true;
    }

    function askIfRunsWithoutTile(pkgId) {
      const CW = window.CustomWidget;
      if (!CW || typeof CW.cachedPackages !== 'function' || typeof CW.requestGrants !== 'function') return;
      const pkg = CW.cachedPackages().find((p) => p && p.id === pkgId);
      const offTile = !!pkg && pkg.tile === false && (pkg.background === true && (pkg.badge === true || pkg.mini === true
        || pkg.topbarButton === true || pkg.islandDynamic === true
        || !!(pkg.deck && Array.isArray(pkg.deck.handlers) && pkg.deck.handlers.length)));
      if (offTile) CW.requestGrants([pkg]);
    }

    async function showInstalledToast(CW, pkgs) {
      const screen = window.PlaceInstalled ? await window.PlaceInstalled.onScreenOption(pkgs.map((p) => p.id)) : null;
      if (screen && screen.only) {
        window.XenonToast.show({
          type: 'success', duration: 14000,
          title: pkgs.length === 1 ? String(pkgs[0].name) : tr('preset_bundle_widgets_note_title', 'Widgets installed'),
          message: screen.message,
          actions: [{ ...screen.action, primary: true }],
        });
        return;
      }
      if (pkgs.length === 1 && typeof CW.addToPage === 'function') {
        const pkg = pkgs[0];
        window.XenonToast.show({
          type: 'success', duration: 14000,
          title: tr('preset_widget_ready', '{name} is installed').replace('{name}', String(pkg.name)),
          message: tr('preset_widget_ready_msg', 'Put it on this page now, or later from + in Layout mode, under Installed.'),
          actions: [{ label: tr('preset_widget_add_here', 'Add to this page'), primary: true, onClick: () => CW.addToPage(pkg.id) }, ...(screen ? [screen.action] : [])],
        });
      } else {
        window.XenonToast.show({
          type: 'success', duration: 10000,
          title: tr('preset_bundle_widgets_note_title', 'Widgets installed'),
          message: tr('preset_widgets_ready_many', 'Add them from + in Layout mode, under Installed.'),
          actions: screen ? [screen.action] : [],
        });
      }
    }

    // Review step for a single imported community widget: its name, what it can
    // do, and the trust caution — before /sdk/install runs. Mirrors the bundle
    // widget review, scoped to one package.
    // What the SERVER reads in a widget payload, with nothing written: the
    // validated manifest and whether installing it would replace a widget that is
    // already here. The review is built from this, never from the share code's
    // own `actions`/`hosts`/`streams`, which are whatever its author typed and
    // need not match the package inside. A pass-trial package is already in the
    // local vault and has no files to send, so it keeps the envelope's summary.
    async function reviewWidgetPayload(w) {
      if (!w || typeof w !== 'object' || !w.payload) return null;
      if (w.payload.trialVault === true) {
        return { ok: true, trial: true, streams: w.streams, actions: w.actions, hosts: w.hosts, replaces: false };
      }
      try {
        const res = await fetch('/sdk/install', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({}, w.payload, {
            origin: 'import', catalogVersion: catalogStampFor({ catalogStamp: true }), dryRun: true,
          })),
        });
        const d = await res.json().catch(() => null);
        return (res.ok && d && d.ok && d.dryRun) ? d : null;
      } catch { return null; }
    }
    // The catalog version a single-package install stamps (see applyWidget).
    function catalogStampFor(opts) {
      return (opts && opts.catalogStamp === true
        && importSource && importSource.source === 'catalog' && importSource.sourceVersion)
        ? importSource.sourceVersion : '';
    }
    // "2 data feeds, 3 actions, network", from a reviewed package.
    function reviewedBits(r) {
      const bits = [];
      if (Array.isArray(r.streams) && r.streams.length) bits.push(r.streams.length + ' ' + tr('preset_ambient_streams', 'data feeds'));
      if (Array.isArray(r.actions) && r.actions.length) bits.push(r.actions.length + ' ' + tr('preset_bundle_actions', 'actions'));
      if ((Array.isArray(r.hosts) && r.hosts.length) || Number(r.userHosts) > 0) bits.push(tr('preset_bundle_network', 'network'));
      return bits;
    }
    // The line that says an installed widget is about to be replaced, and that
    // what the user allowed it does not carry over.
    function appendReplacesNote(body, r) {
      if (!r || !r.replaces) return;
      const note = document.createElement('p');
      note.className = 'preset-modal-desc preset-deck-caution';
      note.textContent = tr('preset_widget_replaces', 'This replaces {name}, a widget you already have. The permissions you gave it are cleared, and you approve the new one\'s from the start.')
        .replace('{name}', String(r.existingName || r.id || ''));
      body.appendChild(note);
    }

    async function openWidgetImport(name, w) {
      if (!w || typeof w !== 'object' || !w.payload) {
        toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return;
      }
      const review = await reviewWidgetPayload(w);
      if (!review) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
      const { body, close } = buildModal(importTitle());
      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_widget', 'Widget');
      what.appendChild(chip);
      const nm = document.createElement('span');
      nm.className = 'preset-modal-whatname';
      nm.textContent = String(review.name || name || w.name || w.id || '');
      what.appendChild(nm);
      body.appendChild(what);

      const bits = reviewedBits(review);
      if (bits.length) {
        const meta = document.createElement('p');
        meta.className = 'preset-modal-desc';
        meta.textContent = bits.join(', ');
        body.appendChild(meta);
      }
      appendReplacesNote(body, review);
      const caution = document.createElement('p');
      caution.className = 'preset-modal-desc preset-deck-caution';
      caution.textContent = isOfficialInstall()
        ? tr('preset_official_widget_note', 'This widget comes from Xenon. It runs sandboxed with no network, stays hidden until you approve its permissions, and every action is re-checked by Xenon.')
        : tr('preset_widget_caution', 'This is a community widget: code written by someone else. It runs sandboxed with no network, stays hidden until you approve its permissions, and every action is re-checked by Xenon. Only import widgets from people you trust.');
      body.appendChild(caution);
      appendKeepCodeNote(body);

      const row = actionRow();
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'settings-btn primary';
      go.textContent = importApplyLabel();
      go.addEventListener('click', async () => {
        go.disabled = true; go.textContent = tr('preset_bundle_installing', 'Installing…');
        const ok = await runTrackedInstall('widget', name || w.name || w.id, (tx) => applyWidget(w, tx, { catalogStamp: true, replace: review.replaces === true }));
        close();
        if (!ok) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
        const pkgId = review.id || w.id || (w.payload && w.payload.id);
        // A widget that works with no tile (a badge, a mini slot, an island
        // activity, Deck keys, all with `background`, kept off the page) asks for its permissions
        // now, as a bundle import does. Otherwise the only way to approve it was
        // placing a tile its owner never wanted, and it stayed dead in silence.
        askIfRunsWithoutTile(pkgId);
        // The installed widget says where it goes; a scene or a headless widget,
        // which has no tile, just gets the plain confirmation.
        if (!offerAddToPage([pkgId], true)) {
          toast(importDoneLabel(), String(name || w.name || ''), 'success');
        }
      });
      row.append(cancelKey(close), go);
      body.appendChild(row);
    }

    // Review step for an imported AMBIENT SCENE — the fullscreen screensaver
    // package. Same trust boundary as a widget (/sdk/install, never
    // auto-granted); the extra checkbox sets it as the active scene on success.
    async function openAmbientImport(name, w) {
      if (!w || typeof w !== 'object' || !w.payload) {
        toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return;
      }
      // Same server-read review as a widget (reviewWidgetPayload).
      const review = await reviewWidgetPayload(w);
      if (!review) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
      const { body, close } = buildModal(importTitle());
      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = tr('preset_kind_ambient', 'Ambient scene');
      what.appendChild(chip);
      const nm = document.createElement('span');
      nm.className = 'preset-modal-whatname';
      nm.textContent = String(review.name || name || w.name || w.id || '');
      what.appendChild(nm);
      body.appendChild(what);

      const bits = reviewedBits(review);
      if (bits.length) {
        const meta = document.createElement('p');
        meta.className = 'preset-modal-desc';
        meta.textContent = bits.join(', ');
        body.appendChild(meta);
      }
      appendReplacesNote(body, review);
      const caution = document.createElement('p');
      caution.className = 'preset-modal-desc preset-deck-caution';
      caution.textContent = isOfficialInstall()
        ? tr('preset_official_ambient_note', 'This Ambient scene comes from Xenon. It runs fullscreen but sandboxed with no network, and it only sees the data you approve.')
        : tr('preset_ambient_caution', 'This is a community Ambient scene: code written by someone else. It runs fullscreen but sandboxed with no network, and it only sees the data you approve. Only import scenes from people you trust.');
      body.appendChild(caution);
      appendKeepCodeNote(body);

      // Opt-in: make it the active scene right after installing.
      const setRow = document.createElement('label');
      setRow.className = 'preset-check-row';
      const setChk = document.createElement('input');
      setChk.type = 'checkbox'; setChk.checked = true; setChk.className = 'settings-check';
      const setTxt = document.createElement('span');
      setTxt.className = 'preset-check-name';
      setTxt.textContent = tr('preset_ambient_set_active', 'Use it as my Ambient scene');
      setRow.appendChild(setChk); setRow.appendChild(setTxt);
      body.appendChild(setRow);

      const row = actionRow();
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'settings-btn primary';
      go.textContent = importApplyLabel();
      go.addEventListener('click', async () => {
        go.disabled = true; go.textContent = tr('preset_bundle_installing', 'Installing…');
        const ok = await runTrackedInstall('ambient', name || w.name || w.id, async (tx) => {
          const installed = await applyWidget(w, tx, { catalogStamp: true, replace: review.replaces === true });
          // The id the server installed, not the one the envelope claims.
          const sceneId = typeof review.id === 'string' ? review.id : w.id;
          if (installed && setChk.checked && typeof updateAmbientSetting === 'function' && typeof sceneId === 'string') {
            updateAmbientSetting('sceneId', sceneId);
          }
          return installed;
        });
        close();
        if (!ok) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
        // applyWidget already refreshed the package list on success; selecting it
        // above also prompts for its permissions.
        toast(importDoneLabel(), String(name || w.name || ''), 'success');
        // A scene needs the SDK subsystem on, exactly like a tile widget —
        // without this hint an SDK-off user only ever sees the builtin fallback.
        const sdkOn = HS().sdkWidgets && HS().sdkWidgets.enabled;
        // Chosen as the scene: the permission dialog that just opened turns it on.
        if (!sdkOn && !setChk.checked) {
          toast(tr('preset_bundle_widgets_note_title', 'Widgets installed'),
            tr('preset_bundle_widgets_note', 'Enable the Community widgets switch and approve each one\'s permissions to use them.'), 'info');
        }
      });
      row.append(cancelKey(close), go);
      body.appendChild(row);
    }

    // Shared "kind chip + name" header for the preview dialogs below.
    function presetWhat(kindLabel, name) {
      const what = document.createElement('div');
      what.className = 'preset-modal-what';
      const chip = document.createElement('span');
      chip.className = 'preset-modal-kind';
      chip.textContent = kindLabel;
      what.appendChild(chip);
      if (name) {
        const nm = document.createElement('span');
        nm.className = 'preset-modal-whatname';
        nm.textContent = String(name);
        what.appendChild(nm);
      }
      return what;
    }
    // A small "Apply" action row wired to run `fn` (which returns truthy on
    // success) and then toast + close. Keeps the three preview dialogs uniform.
    function previewApplyRow(close, fn, okName, kindLabel, kind) {
      const row = actionRow();
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'settings-btn primary';
      go.textContent = importApplyLabel();
      go.addEventListener('click', async () => {
        go.disabled = true;
        let ok = false;
        try { ok = await runTrackedInstall(kind, okName || kindLabel, fn); } catch { ok = false; }
        close();
        if (!ok) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
        toast(importDoneLabel(), okName || kindLabel, 'success');
      });
      row.append(cancelKey(close), go);
      return row;
    }

    // Review step for an imported THEME: its accent/background/text colours, the
    // skin (Liquid Glass / Classic / Pixel Retro / Comic) and whether it bundles a font — shown
    // before the look changes, so a theme import is a choice, not a surprise.
    function openThemeImport(name, data) {
      const { body, close } = buildModal(importTitle());
      const d = (data && typeof data === 'object') ? data : {};
      const kindLabel = tr('preset_kind_theme', 'Theme');
      body.appendChild(presetWhat(kindLabel, name));

      const head = document.createElement('p');
      head.className = 'preset-modal-desc';
      head.textContent = tr('preset_theme_contains', 'This theme sets:');
      body.appendChild(head);

      // Colour swatches. Values are hex strings from the untrusted code — used only
      // as a CSS background (never markup), and each label comes via textContent.
      const sw = document.createElement('div');
      sw.className = 'preset-theme-swatches';
      const addSwatch = (val, labelKey, fallback) => {
        if (typeof val !== 'string' || !/^#?[0-9a-fA-F]{3,8}$/.test(val.trim())) return;
        const item = document.createElement('span');
        item.className = 'preset-theme-sw';
        const dot = document.createElement('span');
        dot.className = 'preset-swatch-dot';
        dot.style.background = val;
        const lab = document.createElement('span');
        lab.className = 'preset-swatch-label';
        lab.textContent = tr(labelKey, fallback);
        item.appendChild(dot); item.appendChild(lab);
        sw.appendChild(item);
      };
      addSwatch(d.accent, 'settings_accent', 'Accent');
      addSwatch(d.background, 'settings_background', 'Background');
      addSwatch(d.surface, 'settings_panel_surface', 'Panels');
      addSwatch(d.controlColor, 'settings_control_color', 'Controls');
      addSwatch(d.text, 'settings_text', 'Text');
      if (sw.childNodes.length) body.appendChild(sw);

      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const chipFor = (text) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = text; chips.appendChild(c); };
      chipFor(
        d.styleMode === 'retro' ? tr('settings_style_retro', 'Pixel Retro')
        : d.styleMode === 'comic' ? tr('settings_style_comic', 'Comic Book')
        : d.styleMode === 'liquid' ? tr('settings_style_liquid', 'Liquid Glass')
        : tr('settings_style_glass', 'Classic'));
      if (d.fontData && typeof d.fontData === 'object') chipFor(tr('preset_theme_font', 'Custom font'));
      body.appendChild(chips);

      body.appendChild(previewApplyRow(close, (tx) => applyTheme(d, name || null, tx), name, kindLabel, 'theme'));
    }

    // Review step for an imported BACKGROUND: name + a live mini-preview of the
    // animated code (same sandboxed srcdoc the real backdrop uses), before it's
    // enabled as the dashboard background.
    function openBgImport(name, data) {
      const { body, close } = buildModal(importTitle());
      const d = (data && typeof data === 'object') ? data : {};
      const kindLabel = tr('preset_kind_bg', 'Background');
      body.appendChild(presetWhat(kindLabel, name || d.name));

      const note = document.createElement('p');
      note.className = 'preset-modal-desc';
      note.textContent = tr('preset_bg_note', 'Animated background');
      body.appendChild(note);

      // Bundled images: say HOW MANY (and how big) ride inside this code, in the
      // same chip style the deck import uses for actions — the user sees what
      // they're importing. Counted after the same sanitizer the apply path uses.
      const assets = (window.CustomBg && CustomBg.sanitizeBgAssets) ? CustomBg.sanitizeBgAssets(d.assets) : {};
      const assetKeys = Object.keys(assets);
      if (assetKeys.length) {
        const chips = document.createElement('div');
        chips.className = 'preset-deck-acts';
        const c = document.createElement('span');
        c.className = 'preset-deck-act';
        const kb = Math.max(1, Math.round(assetKeys.reduce((s, k) => s + assets[k].length, 0) * 3 / 4 / 1024));
        c.textContent = assetKeys.length + ' ' + tr('preset_bg_images', 'images');
        chips.appendChild(c);
        const size = document.createElement('span');
        size.className = 'preset-deck-act';
        size.textContent = kb + ' KB';
        chips.appendChild(size);
        body.appendChild(chips);
      }

      // Mini live preview — reuse CustomBg.buildSrcdoc (code + images) so what
      // you see is exactly what will render. Sandboxed, null-origin, no network
      // (identical to the real backdrop frame). Silently skipped if the code is
      // missing/oversized.
      const code = (d && typeof d.code === 'string') ? d.code : '';
      if (code.trim() && window.CustomBg && typeof window.CustomBg.buildSrcdoc === 'function') {
        const frame = document.createElement('iframe');
        frame.className = 'preset-bg-preview';
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.setAttribute('aria-hidden', 'true');
        try { frame.srcdoc = window.CustomBg.buildSrcdoc(code, assets, d.fps, true, { layer: 'both' }); body.appendChild(frame); } catch { /* skip preview */ }
      }

      body.appendChild(previewApplyRow(close, (tx) => applyBg(d, tx), name || d.name, kindLabel, 'bg'));
    }

    // Review step for an imported TOP BAR: the style, the look and how many
    // buttons it shows, and a plain warning that it replaces the user's bar.
    function openTopbarImport(name, data) {
      const share = window.TopbarShare ? TopbarShare.read(data) : null;
      if (!share) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); return; }
      const { body, close } = buildModal(importTitle());
      const kindLabel = tr('preset_kind_topbar', 'Top bar');
      body.appendChild(presetWhat(kindLabel, name));

      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const chipFor = (text) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = text; chips.appendChild(c); };
      chipFor(tr('settings_topbar_' + share.style, share.style));
      const preset = TopbarLook.presetOf(share.look);
      chipFor(preset ? tr('tbl_preset_' + preset, preset) : tr('preset_topbar_own_look', 'Its own look'));
      if (share.style !== 'none') {
        const shown = share.clock.actions.filter((a) => !a.hidden).length;
        if (shown) chipFor(shown + ' ' + tr('preset_topbar_buttons', 'buttons'));
      }
      const styled = Object.keys(share.look.buttons).length;
      if (styled) chipFor(styled + ' ' + tr('preset_topbar_styled', 'with their own icon or label'));
      body.appendChild(chips);

      const note = document.createElement('p');
      note.className = 'preset-modal-desc';
      note.textContent = tr('preset_topbar_note', 'It replaces your top bar: its look, its buttons and the side rails. Settings and Layout always stay on it.');
      body.appendChild(note);

      body.appendChild(previewApplyRow(close, () => applyTopbar(data), name, kindLabel, 'topbar'));
    }

    // Review step for an imported ICON PACK: pack name/author/version, icon
    // count, and an inert thumbnail grid of the first icons (data: URIs in
    // <img> — SVG inside an <img> never runs scripts by spec) before anything
    // is written. The server re-validates every file on Apply.
    function openIconsImport(name, data) {
      const { body, close } = buildModal(importTitle());
      const d = (data && typeof data === 'object') ? data : {};
      const man = (d.manifest && typeof d.manifest === 'object') ? d.manifest : {};
      const kindLabel = tr('preset_kind_icons', 'Icon pack');
      body.appendChild(presetWhat(kindLabel, name || man.name));

      const icons = Array.isArray(d.icons) ? d.icons.filter(ic => ic && typeof ic === 'object') : [];
      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const chipFor = (text) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = text; chips.appendChild(c); };
      chipFor(icons.length + ' ' + tr('iconpack_import_count', 'icons'));
      if (man.author) chipFor(tr('cw_by', 'by {a}').replace('{a}', String(man.author).slice(0, 40)));
      if (man.version) chipFor('v' + String(man.version).slice(0, 20));
      body.appendChild(chips);

      const note = document.createElement('p');
      note.className = 'preset-modal-desc';
      note.textContent = tr('iconpack_import_note', 'The icons appear as a new section in the Deck key icon picker. Icons already placed on keys keep working even if you remove the pack later.');
      body.appendChild(note);

      // Thumbnail preview of the first icons — inert <img> data: URIs only.
      const grid = document.createElement('div');
      grid.className = 'preset-iconpack-grid';
      icons.slice(0, 12).forEach((ic) => {
        const type = ic.type === 'png' ? 'image/png' : 'image/svg+xml';
        const data64 = typeof ic.data === 'string' ? ic.data : '';
        if (!data64 || data64.length > ICONS_ICON_MAX * 1.4) return;
        const img = document.createElement('img');
        img.className = 'preset-iconpack-thumb';
        img.alt = ''; img.width = 28; img.height = 28;
        img.src = 'data:' + type + ';base64,' + data64;
        grid.appendChild(img);
      });
      if (grid.childNodes.length) body.appendChild(grid);

      body.appendChild(previewApplyRow(close, (tx) => applyIcons(d, tx), name || man.name, kindLabel, 'icons'));
    }

    // Review step for an imported SOUND PACK: pack meta, clip list with inert
    // pre-listen buttons (blob: URLs straight from the envelope — nothing is
    // written before Apply; the server re-validates every clip on install).
    function openSoundsImport(name, data) {
      // Preview <audio> + its object URLs, torn down on ANY close path via the
      // modal's onClose hook (✕, Escape, backdrop, Apply).
      const urls = [];
      let current = null;
      const cleanup = () => {
        if (current) { try { current.pause(); } catch { /* already stopped */ } current = null; }
        urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* revoked */ } });
        urls.length = 0;
      };
      const { body, close } = buildModal(importTitle(), cleanup);
      const d = (data && typeof data === 'object') ? data : {};
      const man = (d.manifest && typeof d.manifest === 'object') ? d.manifest : {};
      const kindLabel = tr('preset_kind_sounds', 'Sound pack');
      body.appendChild(presetWhat(kindLabel, name || man.name));

      const clips = Array.isArray(d.clips) ? d.clips.filter(c => c && typeof c === 'object') : [];
      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const chipFor = (text) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = text; chips.appendChild(c); };
      chipFor(clips.length + ' ' + tr('soundpack_import_clips', 'clips'));
      if (man.author) chipFor(tr('cw_by', 'by {a}').replace('{a}', String(man.author).slice(0, 40)));
      if (man.version) chipFor('v' + String(man.version).slice(0, 20));
      body.appendChild(chips);

      const note = document.createElement('p');
      note.className = 'preset-modal-desc';
      note.textContent = tr('soundpack_import_note', 'The clips appear in the Deck key editor under Soundboard. Keys in shared Deck profiles that use this pack start playing once it’s installed.');
      body.appendChild(note);

      // Pre-listen list: one small ▶ per clip, playing from an in-memory blob.
      // `current`/`urls` are declared above and torn down by the modal onClose.
      const MIME = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
      const listEl = document.createElement('div');
      listEl.className = 'preset-iconpack-list';
      clips.slice(0, SOUNDS_MAX_CLIPS).forEach((c) => {
        const ext = SOUNDS_CLIP_EXTS.includes(c.ext) ? c.ext : '';
        const data64 = typeof c.data === 'string' ? c.data : '';
        if (!ext || !data64 || data64.length > SOUNDS_CLIP_MAX * 1.4) return;
        const row = document.createElement('span');
        row.className = 'preset-deck-act preset-iconpack-item';
        const play = document.createElement('button');
        play.type = 'button'; play.className = 'preset-iconpack-del'; play.textContent = '▶';
        play.setAttribute('aria-label', tr('soundpack_import_listen', 'Play'));
        play.addEventListener('click', () => {
          try {
            if (current) { current.pause(); current = null; }
            const url = URL.createObjectURL(new Blob([base64ToBytes(data64)], { type: MIME[ext] }));
            urls.push(url);
            current = new Audio(url);
            current.play().catch(() => {});
          } catch { /* clip unplayable here — install still re-validates it */ }
        });
        const lab = document.createElement('span');
        lab.textContent = String(c.label || c.id || '').slice(0, 40);
        row.append(play, lab);
        listEl.appendChild(row);
      });
      if (listEl.childNodes.length) body.appendChild(listEl);
      // `close` runs cleanup via the modal onClose hook, so previewApplyRow can
      // use it directly — Apply, ✕, Escape and backdrop all stop the preview.
      body.appendChild(previewApplyRow(close, (tx) => applySounds(d, tx), name || man.name, kindLabel, 'sounds'));
    }

    // Review step for an imported PAGE layout: name + widget count, before it's
    // added to the saved presets and dropped onto a fresh page.
    function openPageImport(name, data, gridCols) {
      const { body, close } = buildModal(importTitle());
      const d = (data && typeof data === 'object') ? data : {};
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); close(); return; }
      const kindLabel = tr('preset_kind_page', 'Page');
      body.appendChild(presetWhat(kindLabel, name));

      const head = document.createElement('p');
      head.className = 'preset-modal-desc';
      head.textContent = tr('preset_page_contains', 'This page contains:');
      body.appendChild(head);
      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const c = document.createElement('span');
      c.className = 'preset-deck-act';
      c.textContent = items.length + ' ' + tr('preset_pick_widgets', 'widgets');
      chips.appendChild(c);
      body.appendChild(chips);

      body.appendChild(previewApplyRow(close, (tx) => applyPage(d, name, gridCols, tx), name, kindLabel, 'page'));
    }

    // Review step for an imported native canvas SCENE: a true scaled thumbnail
    // (rendered through the exact AmbientCanvas pipeline), the component count and
    // how many SDK widgets ride along — before it's added and set as the active
    // Ambient scene.
    function openAmbientLayoutImport(name, data) {
      const { body, close } = buildModal(importTitle());
      const AS = window.AmbientScene;
      const d = (data && typeof data === 'object') ? data : {};
      const scene = (AS && d.scene) ? AS.normalizeScene(JSON.parse(JSON.stringify(d.scene))) : null;
      if (!scene || !Array.isArray(scene.components)) { toast(tr('preset_import_bad', 'Not a valid preset code.'), '', 'error'); close(); return; }
      const kindLabel = tr('preset_kind_ambient-layout', 'Ambient scene');
      body.appendChild(presetWhat(kindLabel, name || scene.name));

      const head = document.createElement('p');
      head.className = 'preset-modal-desc';
      head.textContent = tr('preset_ambient_layout_contains', 'This scene contains:');
      body.appendChild(head);

      const chips = document.createElement('div');
      chips.className = 'preset-deck-acts';
      const chipFor = (text) => { const c = document.createElement('span'); c.className = 'preset-deck-act'; c.textContent = text; chips.appendChild(c); };
      chipFor(scene.components.length + ' ' + tr('preset_ambient_components', 'components'));
      const widgetCount = Array.isArray(d.widgets) ? d.widgets.length : 0;
      if (widgetCount) chipFor(widgetCount + ' ' + tr('preset_ambient_bundled', 'bundled widgets'));
      body.appendChild(chips);

      // True scaled thumbnail — same build pipeline the screensaver uses, one static
      // update pass (no rAF). SDK components render as quiet placeholders here (their
      // widgets aren't installed until the user confirms). Silently skipped if the
      // renderer isn't present.
      const ACP = window.AmbientCanvas && window.AmbientCanvas.preview;
      if (ACP) {
        try {
          const stage = document.createElement('div');
          stage.className = 'preset-ambient-preview';
          stage.appendChild(ACP.buildBg(scene.bg));
          scene.components.slice().sort((a, b) => (a.z || 0) - (b.z || 0)).forEach(comp => {
            const item = ACP.buildItem(comp, { noSdkFrame: true });
            if (item) { ACP.update(item); stage.appendChild(item.el); }
          });
          body.appendChild(stage);
        } catch { /* skip preview */ }
      }

      // Said before the Import button, never after: the server would keep the
      // settings without a scene past the store's limits.
      const stored = Array.isArray(HS().ambientScenes) ? HS().ambientScenes : [];
      if (!AS.sceneFits(scene, stored)) {
        const full = document.createElement('p');
        full.className = 'preset-modal-desc preset-ambient-full';
        full.textContent = tr('preset_ambient_no_room', 'There is no room for this scene. Delete a scene you no longer use in Settings, Ambient, then import it again.');
        body.appendChild(full);
        return;
      }
      body.appendChild(previewApplyRow(close, (tx) => applyAmbientLayout(d, name, tx), name || scene.name, kindLabel, 'ambient-layout'));
    }

    // ── Installed-content manager ────────────────────────────────────────
    function installResourceSummary(resources) {
      const r = (typeof ContentInstalls !== 'undefined') ? ContentInstalls.normalizeResources(resources) : resources;
      const parts = [];
      if (r.themeIds.length) parts.push(r.themeIds.length + ' ' + tr('installed_content_themes', 'themes'));
      if (r.pageIds.length || r.pagePresetIds.length) parts.push(Math.max(r.pageIds.length, r.pagePresetIds.length) + ' ' + tr('installed_content_pages', 'pages'));
      const decks = r.deckProfiles.length + r.deckPresetIds.length;
      if (decks) parts.push(decks + ' ' + tr('installed_content_decks', 'Deck profiles'));
      if (r.widgetIds.length) parts.push(r.widgetIds.length + ' ' + tr('installed_content_widgets', 'widgets'));
      if (r.ambientSceneIds.length) parts.push(r.ambientSceneIds.length + ' ' + tr('installed_content_scenes', 'Ambient scenes'));
      if (r.iconPackIds.length) parts.push(r.iconPackIds.length + ' ' + tr('installed_content_iconpacks', 'icon packs'));
      if (r.soundPackIds.length) parts.push(r.soundPackIds.length + ' ' + tr('installed_content_soundpacks', 'sound packs'));
      if (r.background) parts.push(tr('installed_content_background', 'background'));
      if (r.fontUrls.length) parts.push(r.fontUrls.length + ' ' + tr('installed_content_fonts', 'fonts'));
      return parts.join(', ');
    }

    async function legacyImportRecord(records, packages) {
      const trackedWidgets = new Set();
      (records || []).forEach(rec => (rec.resources.widgetIds || []).forEach(id => trackedWidgets.add(id)));
      const deckInventory = window.Deck && typeof Deck.listImportedResources === 'function'
        ? Deck.listImportedResources() : { profiles: [], presets: [] };
      const resources = {
        themeIds: (HS().customThemes || []).filter(x => x && x.imported === true && !x.installId).map(x => x.id),
        pagePresetIds: (HS().dashboardPresets || []).filter(x => x && x.imported === true && !x.installId).map(x => x.id),
        pageIds: (((HS().dashboardLayout || {}).pages) || []).filter(x => x && x.imported === true && !x.installId).map(x => x.id),
        deckProfiles: (deckInventory.profiles || []).filter(x => !x.installId).map(x => ({ instanceId: x.instanceId, profileId: x.profileId })),
        deckPresetIds: (deckInventory.presets || []).filter(x => !x.installId).map(x => x.presetId),
        widgetIds: (packages || []).filter(x => x && x.origin === 'import' && !trackedWidgets.has(x.id)).map(x => x.id),
        ambientSceneIds: (HS().ambientScenes || []).filter(x => x && x.imported === true && !x.installId).map(x => x.id),
        iconPackIds: [], // icon/sound packs postdate receipt tracking — never legacy
        soundPackIds: [],
        fontUrls: [],
        background: !!(HS().bgCustom && HS().bgCustom.imported === true && !HS().bgCustom.installId),
      };
      (HS().customThemes || []).forEach((theme) => {
        const url = theme && theme.imported === true && !theme.installId && theme.uiFont && theme.uiFont.url;
        if (url) addUnique(resources.fontUrls, url);
      });
      if (typeof ContentInstalls === 'undefined' || !ContentInstalls.resourceCount(resources)) return null;
      return {
        id: '__legacy__',
        name: tr('installed_content_legacy', 'Previous imports'),
        kind: 'bundle',
        installedAt: 0,
        source: 'import',
        legacy: true,
        resources: ContentInstalls.normalizeResources(resources),
      };
    }

    // opts.skipConfirm: the caller already took ONE confirmation for a whole
    // sweep (the Store's "Remove all") — never a way to remove without asking.
    async function uninstallContent(record, opts) {
      if (!record || !record.resources) return false;
      const summary = installResourceSummary(record.resources);
      const ok = (opts && opts.skipConfirm === true) || (typeof settingsPrompt === 'function'
        ? await settingsPrompt({
          type: 'confirm',
          title: tr('installed_content_remove_title', 'Remove downloaded content'),
          message: tr('installed_content_remove_confirm', 'Remove everything installed by “{name}”? This cannot be undone.')
            .replace('{name}', record.name || tr('installed_content_unnamed', 'Imported content'))
            + (summary ? '\n\n' + summary : ''),
          okLabel: tr('installed_content_remove_all', 'Remove all'),
        })
        : window.confirm(tr('installed_content_remove_confirm', 'Remove everything installed by this item?')));
      if (!ok) return false;

      const legacy = record.legacy === true;
      const records = Array.isArray(HS().contentInstalls) ? HS().contentInstalls : [];
      const remaining = legacy ? records.slice() : records.filter(x => x.id !== record.id);
      const r = ContentInstalls.normalizeResources(record.resources);
      const themeIds = new Set(r.themeIds);
      const pagePresetIds = new Set(r.pagePresetIds);
      const sceneIds = new Set(r.ambientSceneIds);
      const activeThemeId = typeof findActiveThemeId === 'function' ? findActiveThemeId() : '';

      const owns = (item) => legacy
        ? item && item.imported === true && !item.installId
        : item && item.installId === record.id;
      // A card saved on top of this content carries its installId (addThemeCard)
      // without being in the receipt: it goes with the content.
      const nextThemes = (HS().customThemes || []).filter(theme => !(owns(theme) && (themeIds.has(theme.id) || !legacy)));
      const nextPresets = (HS().dashboardPresets || []).filter(preset => !(pagePresetIds.has(preset.id) && owns(preset)));
      const nextScenes = (HS().ambientScenes || []).filter(scene => !(sceneIds.has(scene.id) && owns(scene)));
      const activeThemeRemoved = !!activeThemeId && (HS().customThemes || []).some(x => x && x.id === activeThemeId)
        && !nextThemes.some(x => x.id === activeThemeId);

      const otherWidgetRefs = new Set();
      remaining.forEach(rec => (rec.resources.widgetIds || []).forEach(id => otherWidgetRefs.add(id)));
      let packages = [];
      try { packages = (await fetch('/sdk/widgets').then(res => res.json())).packages || []; } catch { packages = []; }
      const packageById = new Map(packages.map(pkg => [pkg.id, pkg]));
      const widgetDeleteIds = r.widgetIds.filter(id => !otherWidgetRefs.has(id) && packageById.get(id) && packageById.get(id).origin === 'import');
      const widgetDeleteSet = new Set(widgetDeleteIds);

      const currentSdk = HS().sdkWidgets || {};
      const assign = Object.assign({}, currentSdk.assign || {});
      // keepTiles (the end of a trial): the tiles keep pointing at the widget, so
      // they show it was a trial, and a reinstall puts it straight back in place.
      if (!(opts && opts.keepTiles === true)) {
        for (const key of Object.keys(assign)) if (widgetDeleteSet.has(assign[key])) delete assign[key];
      }
      const grants = Object.assign({}, currentSdk.grants || {});
      widgetDeleteIds.forEach(id => { delete grants[id]; });

      const currentScene = HS().ambientMode && HS().ambientMode.sceneId;
      const removedActiveScene = (typeof currentScene === 'string' && currentScene.startsWith('canvas:') && sceneIds.has(currentScene.slice(7)))
        || widgetDeleteSet.has(currentScene);
      const bgOwned = r.background && HS().bgCustom && (legacy
        ? HS().bgCustom.imported === true && !HS().bgCustom.installId
        : HS().bgCustom.installId === record.id);
      // `background` also covers a wallpaper picture the package set.
      const wall = HS().backgroundMedia;
      const wallOwned = r.background && wall && wall.imported === true
        && (legacy ? !wall.installId : wall.installId === record.id);
      const fontSet = new Set(r.fontUrls);
      const fontStillUsedByCard = (url) => nextThemes.some(theme => theme && theme.uiFont && theme.uiFont.url === url);
      const clearLiveFont = HS().uiFont && fontSet.has(HS().uiFont.url) && !fontStillUsedByCard(HS().uiFont.url);

      hubSettings = normalizeSettings(Object.assign({}, HS(), {
        customThemes: nextThemes,
        dashboardPresets: nextPresets,
        ambientScenes: nextScenes,
        contentInstalls: remaining,
        bgCustom: bgOwned ? { enabled: false, name: '', code: '', assets: {} } : HS().bgCustom,
        backgroundMedia: wallOwned ? null : HS().backgroundMedia,
        uiFont: clearLiveFont ? null : HS().uiFont,
        ambientMode: removedActiveScene ? Object.assign({}, HS().ambientMode, { sceneId: 'builtin' }) : HS().ambientMode,
        sdkWidgets: Object.assign({}, currentSdk, { assign, grants }),
        ...(typeof withoutSdkTopbarButtons === 'function' ? withoutSdkTopbarButtons(HS(), widgetDeleteIds) : {}),
      }));
      if (typeof saveHubSettings === 'function') saveHubSettings();

      // Remove materialized pages and Deck data through their owning modules so
      // instance side stores and server outboxes are cleaned too.
      if (window.DashboardPages && typeof DashboardPages.remove === 'function') {
        for (const pageId of r.pageIds) {
          DashboardPages.remove(pageId, legacy
            ? { skipConfirm: true, replaceLast: true, legacy: true, skipReceipt: true }
            : { skipConfirm: true, replaceLast: true, installId: record.id, skipReceipt: true });
        }
      }
      if (window.Deck && typeof Deck.removeImportedResources === 'function') {
        Deck.removeImportedResources(r, record.id, legacy);
      }

      for (const id of widgetDeleteIds) {
        // Drain the ack (arrayBuffer): a discarded unread response pins its
        // pooled connection until GC — see postHubSettingsToServer.
        try { await fetch('/sdk/widget/' + encodeURIComponent(id), { method: 'DELETE' }).then(res => res.arrayBuffer()); } catch { /* continue cleanup */ }
      }
      if (window.CustomWidget && typeof CustomWidget.getPackages === 'function') {
        try { await CustomWidget.getPackages(true); } catch { /* best-effort */ }
      }

      // Icon/sound packs: a pack UPDATE re-imports under the same pack id, so a
      // newer receipt can reference the same pack — delete only packs no
      // remaining receipt still points at. Keys that embedded a pack icon keep
      // their copy; keys playing a removed pack's clip degrade to a no-op flash.
      const packRefs = (field) => {
        const refs = new Set();
        remaining.forEach(rec => ((rec.resources && rec.resources[field]) || []).forEach(id => refs.add(id)));
        return refs;
      };
      const otherIconPackRefs = packRefs('iconPackIds');
      for (const id of r.iconPackIds) {
        if (otherIconPackRefs.has(id)) continue;
        try { await fetch('/icon-pack/' + encodeURIComponent(id), { method: 'DELETE' }).then(res => res.arrayBuffer()); } catch { /* best-effort */ }
      }
      const otherSoundPackRefs = packRefs('soundPackIds');
      for (const id of r.soundPackIds) {
        if (otherSoundPackRefs.has(id)) continue;
        try { await fetch('/sound-pack/' + encodeURIComponent(id), { method: 'DELETE' }).then(res => res.arrayBuffer()); } catch { /* best-effort */ }
      }

      // Delete imported font files only when no remaining card/live setting uses
      // them. The endpoint accepts font filenames only.
      for (const url of r.fontUrls) {
        const stillLive = hubSettings.uiFont && hubSettings.uiFont.url === url;
        const stillCard = (hubSettings.customThemes || []).some(theme => theme && theme.uiFont && theme.uiFont.url === url);
        if (stillLive || stillCard) continue;
        const name = String(url).split('/').pop();
        if (name) { try { await fetch('/font/' + encodeURIComponent(name), { method: 'DELETE' }).then(res => res.arrayBuffer()); } catch { /* best-effort */ } }
      }

      const restoreThemeId = opts && typeof opts.restoreThemeId === 'string' ? opts.restoreThemeId : '';
      // Back to the theme that was on before the trial, when it still exists.
      const restorable = restoreThemeId && !themeIds.has(restoreThemeId)
        && (nextThemes.some(x => x && x.id === restoreThemeId)
          || (typeof BUILTIN_THEMES !== 'undefined' && BUILTIN_THEMES.some(x => x.id === restoreThemeId)))
        ? restoreThemeId : '';
      if (activeThemeRemoved && typeof applyThemeById === 'function') applyThemeById(restorable || 'glass');
      else {
        if (typeof applyHubSettings === 'function') applyHubSettings();
        if (typeof syncSettingsControls === 'function') syncSettingsControls();
      }
      if (typeof window.onAmbientScenesChanged === 'function') window.onAmbientScenesChanged();
      // One toast per sweep, not per item: the "Remove all" caller reports its
      // own outcome once it has finished.
      if (!(opts && opts.skipConfirm === true)) toast(tr('installed_content_removed', 'Downloaded content removed'), record.name || '', 'success');
      return true;
    }

    // ── Export picker ────────────────────────────────────────────────────
    // One door instead of nine buttons. Each row runs the SAME per-kind export
    // it always did — this only replaces the wall of buttons that used to sit in
    // Settings, so nothing about what gets exported (or the your-creations-only
    // rule each exporter enforces) changes here.
    const EXPORT_KINDS = [
      { label: ['settings_share_theme', 'Esporta tema'], desc: ['export_pick_theme', 'Colori, font e stile della dashboard.'], run: () => exportTheme() },
      { label: ['settings_bg_code_export', 'Esporta sfondo'], desc: ['export_pick_bg', 'Lo sfondo animato attivo.'], run: () => exportBg() },
      { label: ['settings_share_page', 'Esporta pagina'], desc: ['export_pick_page', 'La disposizione dei tile di una pagina.'], run: () => exportPage() },
      { label: ['settings_share_deck', 'Esporta profilo Deck'], desc: ['export_pick_deck', 'Tasti, icone e azioni di un profilo Deck.'], run: () => exportDeck() },
      { label: ['settings_share_widget', 'Esporta widget'], desc: ['export_pick_widget', 'Un widget SDK che hai creato tu.'], run: () => exportWidget() },
      { label: ['settings_share_ambient', 'Esporta scena Ambient'], desc: ['export_pick_ambient', 'Una scena della modalità Ambient.'], run: () => exportAmbient() },
      { label: ['settings_share_icons', 'Crea pacchetto icone'], desc: ['export_pick_icons', 'Raccogli icone Deck in un pacchetto.'], run: () => exportIcons() },
      { label: ['settings_share_sounds', 'Crea pacchetto suoni'], desc: ['export_pick_sounds', 'Raccogli clip audio in un pacchetto.'], run: () => exportSounds() },
      { label: ['settings_share_topbar', 'Esporta barra superiore'], desc: ['export_pick_topbar', 'Aspetto, bottoni e barre laterali della barra.'], run: () => exportTopbar() },
      { label: ['settings_share_bundle', 'Esporta pacchetto'], desc: ['export_pick_bundle', 'Tema, sfondo, pagine e widget insieme.'], run: () => exportBundle() },
    ];

    function openExport() {
      const { body, close } = buildModal(tr('settings_share_export_title', 'Esporta'));
      const intro = document.createElement('p');
      intro.className = 'preset-modal-desc';
      intro.textContent = tr('export_pick_desc', 'Cosa vuoi esportare? Puoi condividere solo le tue creazioni: ciò che hai installato da altri non è ridistribuibile.');
      body.appendChild(intro);

      const list = document.createElement('div');
      list.className = 'export-pick-list';
      EXPORT_KINDS.forEach((item) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'export-pick-row';
        const txt = document.createElement('span');
        txt.className = 'export-pick-txt';
        const name = document.createElement('b');
        name.textContent = tr(item.label[0], item.label[1]);
        const desc = document.createElement('span');
        desc.className = 'settings-hint';
        desc.textContent = tr(item.desc[0], item.desc[1]);
        txt.append(name, desc);
        row.append(txt);
        // Close first: every exporter opens its own modal on top.
        row.addEventListener('click', () => { close(); item.run(); });
        list.appendChild(row);
      });
      body.appendChild(list);
    }

    // A …/#preset=CODE link opens the dashboard straight into the import dialog,
    // prefilled (never auto-applied — the user confirms). Clear the hash so a
    // refresh doesn't re-prompt.
    function checkHash() {
      try {
        const h = location.hash || '';
        if (!/[#&?]preset=/.test(h)) return;
        const valid = decodePreset(h) || peekLocked(h);
        try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
        const place = /&place=screen$/.test(h);
        if (valid) openImport(h.replace(/^#/, '').replace(/&place=screen$/, ''), place ? { place } : undefined);
      } catch { /* ignore */ }
    }

    // uninstallContent / installResourceSummary / legacyImportRecord are the
    // receipt engine behind the Store's "Installed" tab (js/installed-manager/installed-manager.js)
    // — ONE removal path, so the two surfaces can never disagree about what a
    // download owns or reference-count it differently.
    window.PresetShare = { exportTheme, exportPage, exportCurrentPage: exportPage, exportDeck, exportBundle, exportBg, exportTopbar, exportIcons, exportSounds, exportWidget, exportAmbient, exportAmbientLayout, exportWidgetPkg, shareDeckProfile, openExport, openImport, updateOwned, uninstallContent, installResourceSummary, legacyImportRecord, encodePreset, decodePreset, peekLocked, buildModal, currentTheme, currentThemeImported, themeImportPatch, sanitizeDeckProfile };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkHash, { once: true });
    else checkHash();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ownedUpdateOutcome, encodePreset, decodePreset, sanitizeDeckProfile, profileActionSummary, keysToFinish, stripProfileImages, countProfileKeys, lockPreset, unlockPreset, unlockWithCek, peekLocked, skipsPasteStep, makeDraftTracker, canonCode, LOCK_FORMAT_REMOTE, iconSvgProblem, iconIdFromFilename, themeImportPatch,
      wallpaperPayload, WALLPAPER_EMBED_MAX, hotkeyTypesText, profileHotkeys, SHARED_HOTKEY_MAX_STEPS,
      PRESET_KINDS, THEME_KEYS, MAX_CODE_BYTES, DECK_MAX_FOLDER_DEPTH, BUNDLE_MAX_WIDGETS, BUNDLE_MAX_DECKS, DECK_EMBED_MAX_WIDGETS };
  }
})();
