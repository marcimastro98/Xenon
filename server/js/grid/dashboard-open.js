'use strict';

// One screen asked for when the dashboard loads: `/?open=update` (the update
// card of the alerts window, through the shell), `/?open=gallery` (Bit or a
// Deck key opening the gallery while "widgets only" had no dashboard; the
// driver, js/widget-sdk/shell-driver.js, loads the dashboard with it), or `mixer` and
// `chat` (a Deck key's shortcut with those steps, same way), `settings` with a
// category or plain `dashboard` (the Xenon menu over the screen, through the
// shell, see layers::spec::dashboard_page), `store` and `sparks` the same way,
// `macro` with a key's id (the Deck's key editor, from the menu's Keys section),
// `deckkey` with one slot of a Deck (its key editor, from the pencil of a Deck
// placed on the screen, whose window takes no typing), which is how someone
// using Xenon only on the screen reaches them. Read once,
// validated, then dropped from the address so a reload does not open it again.
// A question for the chat never rides in the address: the driver leaves it in
// this tab's sessionStorage (same window, same origin) and run() takes it once.
// The shell also calls run() directly when the dashboard is already loaded
// (monitor::open_dashboard).
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('../menu/xenon-pages.js') : root.XenonPages);
  if (node) module.exports = api;
  if (root) root.DashboardOpen = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Pages) {
  const PARAMS = ['open', 'filter', 'id', 'cat', 'kind', 'entry', 'deck', 'profile', 'path', 'page', 'slot'];
  const GALLERY_FILTERS = ['video', 'screenshot'];
  // The Ambient category is `lock` inside Settings; an unknown one hides every pane.
  const SETTINGS_PANES = { ambient: 'lock' };
  const CAPTURE_ID = /^[a-f0-9]{16}$/;
  const SIMPLE = ['update', 'mixer', 'chat', 'dashboard', 'sparks', 'supporters', 'import', 'whatsnew', 'pocket', 'bitroom', 'disk'];
  // What the Store may open on: the scenes, what is meant for the screen or for a pump's, or what you have.
  const STORE_KINDS = ['ambient', '__screen', '__pump', '__installed'];
  // One creation of the Store, the button of a message from Bit (js/ai/bit-messages.js).
  const ENTRY_ID = /^[a-z0-9][a-z0-9_-]{0,60}$/;
  // Settings categories the shell may ask for: the ones the Xenon menu's rows open
  // and a tile's Set up button on a widget on the screen (utils/page-and-text.js
  // openSettingsCategory), mirrored by SETTINGS_CATS in spec.rs. Its window's
  // rail opens any page of Settings in a sheet (js/menu/xenon-pages.js isCat).
  const SETTINGS_CATS = ['ambient', 'appearance', 'capture', 'general', 'notifications',
    'ai', 'smarthome', 'spotify', 'streaming', 'unifi', 'slideshow', 'phone', 'performance'];
  // The screens that open alone in the Xenon menu's window (js/ai/sheet-page.js).
  const SHEET_SCREENS = ['settings', 'store', 'sparks', 'gallery', 'chat', 'mixer', 'macro', 'deckkey', 'import', 'whatsnew', 'pocket', 'bitroom', 'disk'];
  const KEY_ID = /^[\w-]{1,64}$/;
  // A Deck tile or one of its copies (server.js reads the same shape from a key).
  const DECK_INSTANCE = /^deck(~[a-z0-9]{1,40})?$/;
  const FOLDER_DEPTH_MAX = 8;   // deck-model.js walks no deeper
  const INDEX = /^\d{1,3}$/;
  // A row of Settings, as its search names it (js/settings-search/index-of-rows.js).
  const ROW_ID = /^[a-z]{1,20}\|[A-Za-z0-9_]{1,80}(#\d{1,2})?$/;
  const ASK_KEY = 'xenon.deckAsk';
  const ASK_MAX_AGE_MS = 60 * 1000;
  const ASK_MAX_CHARS = 2000;

  const isCat = (cat) => SETTINGS_CATS.includes(cat) || !!Pages?.isCat(cat);

  // What a request may carry, from untrusted input (a URL or an SSE payload).
  // A page of Settings, and a row on it as Settings' search names rows.
  function settings(o) {
    if (!isCat(o.cat)) return { open: 'settings' };
    return typeof o.id === 'string' && ROW_ID.test(o.id) ? { open: 'settings', cat: o.cat, id: o.id } : { open: 'settings', cat: o.cat };
  }

  function normalize(o) {
    if (!o || typeof o !== 'object') return null;
    if (SIMPLE.includes(o.open)) return { open: o.open };
    if (o.open === 'store') {
      if (typeof o.entry === 'string' && ENTRY_ID.test(o.entry)) return { open: 'store', entry: o.entry };
      return STORE_KINDS.includes(o.kind) ? { open: 'store', kind: o.kind } : { open: 'store' };
    }
    if (o.open === 'settings') return settings(o);
    if (o.open === 'macro') return typeof o.id === 'string' && KEY_ID.test(o.id) ? { open: 'macro', id: o.id } : { open: 'macro' };
    if (o.open === 'deckkey') return deckKey(o);
    if (o.open !== 'gallery') return null;
    const out = { open: 'gallery' };
    if (GALLERY_FILTERS.includes(o.filter)) out.filter = o.filter;
    if (typeof o.id === 'string' && CAPTURE_ID.test(o.id)) out.id = o.id;
    return out;
  }

  // A page or slot number, from an address (text) or a page (a number).
  const indexOf = (v) => {
    const s = typeof v === 'number' && Number.isInteger(v) ? String(v) : v;
    return typeof s === 'string' && INDEX.test(s) ? String(Number(s)) : '';
  };

  // One slot of one Deck: the instance, the profile, the folders down to the page
  // (ids joined by '.'), the page and the slot. All of it or nothing.
  /** @returns {(DeckSlotRequest & { open: 'deckkey' }) | null} */
  function deckKey(o) {
    const page = indexOf(o.page);
    const slot = indexOf(o.slot);
    const path = typeof o.path === 'string' ? o.path : '';
    const folders = path ? path.split('.') : [];
    const ok = typeof o.deck === 'string' && DECK_INSTANCE.test(o.deck)
      && typeof o.profile === 'string' && KEY_ID.test(o.profile)
      && folders.length <= FOLDER_DEPTH_MAX && folders.every((id) => KEY_ID.test(id))
      && page !== '' && slot !== '';
    return ok ? { open: 'deckkey', deck: o.deck, profile: o.profile, path, page, slot } : null;
  }

  function parse(search) {
    const q = new URLSearchParams(search || '');
    return normalize(Object.fromEntries(PARAMS.map((k) => [k, q.get(k)])));
  }

  // `&open=…` for the driver's way to the dashboard; '' when nothing valid.
  function query(o) {
    const req = normalize(o);
    if (!req) return '';
    return PARAMS.filter((k) => req[k]).map((k) => '&' + k + '=' + encodeURIComponent(req[k])).join('');
  }

  // A request a sheet can show, cleaned; null for anything else.
  function sheet(o) {
    const req = normalize(o);
    return req && SHEET_SCREENS.includes(req.open) ? req : null;
  }

  function sheetAddress(o) {
    const req = sheet(o);
    return req ? '/?panel=sheet' + query(req) : '';
  }

  // The driver's question for the chat, kept for the dashboard it becomes.
  function storeAsk(text, store) {
    const msg = String(text == null ? '' : text).trim().slice(0, ASK_MAX_CHARS);
    if (!msg || !store) return false;
    try { store.setItem(ASK_KEY, JSON.stringify({ text: msg, at: Date.now() })); return true; } catch { return false; }
  }

  // Taken once; a stale one (a reload long after) is dropped, never asked.
  function takeAsk(store, now) {
    if (!store) return '';
    let raw = null;
    try { raw = store.getItem(ASK_KEY); store.removeItem(ASK_KEY); } catch { return ''; }
    try {
      const o = JSON.parse(raw);
      const fresh = o && typeof o.text === 'string' && Number.isFinite(o.at) && Math.abs((now || Date.now()) - o.at) <= ASK_MAX_AGE_MS;
      return fresh ? o.text.trim().slice(0, ASK_MAX_CHARS) : '';
    } catch { return ''; }
  }

  function openChat() {
    const ask = takeAsk(window.sessionStorage);
    if (ask && typeof window.aiAsk === 'function') { window.aiAsk(ask); return true; }
    if (window.SheetChat) { window.SheetChat.focus(); window.SheetChat.askWaiting(); return true; }
    if (typeof window.openMediaChat === 'function') { window.openMediaChat(); return true; }
    if (typeof window.openAiPanel === 'function') { window.openAiPanel(); return true; }
    return false;
  }

  // The disk screen in a window of its own, fetched the first time.
  function openDisk() {
    if (window.DiskWindow) { window.DiskWindow.open(); return true; }
    const tag = Object.assign(document.createElement('script'), { src: 'js/disk-widget/disk-window.js' });
    tag.addEventListener('load', () => window.DiskWindow.open(), { once: true });
    document.head.append(tag);
    return true;
  }

  function run(o) {
    const req = normalize(o);
    if (!req) return false;
    if (req.open === 'chat') return openChat();
    // Shown by the shell already: nothing more to open.
    if (req.open === 'dashboard') return true;
    if (req.open === 'store' || req.open === 'sparks' || req.open === 'supporters') {
      const store = window.CommunityGallery;
      if (!store) return false;
      if (req.entry) store.openEntryById(req.entry);
      else if (req.open === 'store') store.open(req.kind);
      else if (req.open === 'supporters') store.openSupporters();
      else store.openSparks();
      return true;
    }
    if (req.open === 'whatsnew') {
      if (!window.XenonWhatsNew) return false;
      window.XenonWhatsNew.reopen();
      return true;
    }
    // Always empty: what goes in it is pasted or chosen by the person, never read from an address.
    // Asked only by the Xenon menu's Widgets section, so a widget imported there goes straight on
    // the screen, as one from its Add list does (js/store-catalog/place-installed.js), not into Installed only.
    if (req.open === 'import') {
      if (!window.PresetShare) return false;
      window.PresetShare.openImport(undefined, { place: true });
      return true;
    }
    if (req.open === 'settings') {
      if (typeof window.openSettings !== 'function') return false;
      window.openSettings(SETTINGS_PANES[req.cat] || req.cat);
      const search = window.SettingsSearch;
      if (req.id && search) requestAnimationFrame(() => search.revealId(req.id));
      return true;
    }
    if (req.open === 'macro') {
      if (!window.Deck) return false;
      window.Deck.openMacro(req.id);
      return true;
    }
    if (req.open === 'deckkey') {
      const deck = window.Deck;
      if (!deck) return false;
      deck.openSlot(deckKey(req));   // req passed deckKey already: this gives it its typed shape
      return true;
    }
    if (req.open === 'disk') return openDisk();
    // Bit on the desktop tapped (js/bit-companion/desk.js): its pocket or its room, alone in the menu's window.
    if (req.open === 'pocket' || req.open === 'bitroom') {
      const own = window.BitCompanion;
      if (!own) return false;
      if (req.open === 'pocket') own.pocket({ sheet: true });
      else own.room();
      return true;
    }
    if (req.open === 'mixer') {
      if (typeof window.DeckClientRun !== 'function') return false;
      window.DeckClientRun({ type: 'appMixer' });
      return true;
    }
    if (req.open === 'gallery') {
      if (!window.CaptureGallery) return false;
      window.CaptureGallery.open({ filter: req.filter, id: req.id });
      return true;
    }
    // The update, as the native app's own update card starts it (native-bridge.js).
    const upd = window.XenonUpdate;
    if (!upd || typeof upd.check !== 'function' || typeof upd.nativeOrchestrate !== 'function') return false;
    // Not `updateAvailable`: that is the dashboard's half alone, and on a Mac the app is often the half left.
    upd.check(true).then((info) => { if (upd.hasUpdate(info)) upd.nativeOrchestrate(info); }).catch(() => {});
    return true;
  }

  function fromAddress() {
    const req = parse(window.location.search);
    if (!req) return;
    // Starting the update from the address is the native app's doing (its
    // update card opens /?open=update). In a plain browser the address could
    // come from a link on any site, so it is ignored there.
    if (req.open === 'update' && !window.__XENON_NATIVE_CAPS__) return;
    const url = new URL(window.location.href);
    PARAMS.forEach((k) => url.searchParams.delete(k));
    try { window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash); } catch { /* kept: run() still runs once */ }
    run(req);
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined'
      && !(document.documentElement && document.documentElement.hasAttribute('data-shell-driver'))) {
    // After every script's own DOMContentLoaded work (the gallery, update.js).
    window.addEventListener('load', fromAddress, { once: true });
  }

  return Object.freeze({ SETTINGS_CATS, SETTINGS_PANES, normalize, parse, query, sheet, sheetAddress, run, storeAsk, takeAsk });
});
