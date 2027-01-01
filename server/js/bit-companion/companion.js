'use strict';
// The person's own Bit on the dashboard (server/bit/, GET /api/bit and the 'bit'
// event, which BitApp passes on as 'xenon-bit'): in the top bar next to the clock, full or minimal, or
// nowhere (prefs.place 'topbar' | 'off'); a little computer until it is born (birth.js). The corner of the
// dashboard is gone (27 Nov 2026): walking and teleporting live on the desktop (desk.js). Tapping it opens its
// pocket (pocket.js), the chat or its room (sheet.js), as the person chose (prefs.tap).
//
// One Bit on screen: with the Vitals' Bit on, that one already stands there
// wearing the same look, so this one steps aside; in the clock it shares
// #clock-bit with a folded message, which goes in front (BitCompanion.css).
// Its buttons carry data-own-bit, so it moves with every moment (moments.js). In the shell it
// also brings Bit onto the desktop (desk.js).
(() => {
  let bit = null; // the last answer of the server, through BitApp
  let chip = null; // { node, btn, kind } while it stands by the clock

  const app = () => window.BitApp;

  function vitalsBitOn() {
    const v = typeof hubSettings === 'object' && hubSettings ? hubSettings.vitals : null;
    return !!(v && v.enabled !== false && v.pet && v.pet.enabled === true);
  }

  function clockSlot() {
    const noClock = ['topbar-noisland', 'topbar-hidden'].some((name) => document.body.classList.contains(name));
    return noClock ? null : document.getElementById('clock-bit');
  }

  /** Whether this Bit stands by the clock now (its computer too, until it is born on its stage). */
  function wanted() {
    if (bit?.ok !== true || !bit.prefs || vitalsBitOn() || window.BitBirth?.showing()) return false; // born on its stage first
    return bit.prefs.place !== 'off' && !!clockSlot();
  }

  function label() {
    return typeof t === 'function' ? t(bit?.hatched ? 'mybit_open' : 'mybit_egg_label') : 'Bit';
  }

  // In the clock only the small moves that keep inside the pill.
  const CHIP_FIDGETS = ['doubleBlink', 'lookAround', 'antennaSpark'];

  function mountBit(host, calm) {
    const A = app();
    if (!A) return;
    A.mount(host, {
      mood: bit?.hatched ? 'idle' : 'egg',
      fidgets: !bit?.hatched ? false : calm ? CHIP_FIDGETS : true,
      look: () => A.personal(),
    });
  }

  function open(e) {
    if (e) e.stopPropagation();
    tap(e?.currentTarget);
  }

  function button(cls) {
    const btn = makeEl('button', cls);
    btn.type = 'button';
    btn.setAttribute('aria-label', label());
    btn.setAttribute('data-own-bit', '');
    btn.addEventListener('click', open);
    return btn;
  }

  // In the clock: a calm Bit between moves, like every other mark of the bar.
  function mountChip(kind) {
    const slot = clockSlot();
    if (!slot) return;
    const btn = button('bitc-chip');
    slot.prepend(btn);
    slot.hidden = false;
    mountBit(btn, true);
    chip = { node: btn, btn, kind };
    window.BitSigns?.paint();
    reflow();
  }

  function reflow() {
    const bar = window.TopbarMinimal;
    if (bar?.reflowIsland) bar.reflowIsland();
  }

  function unmount() {
    if (!chip) return;
    const slot = chip.node.parentNode;
    chip.node.remove();
    chip = null;
    if (slot && !slot.children.length) { slot.hidden = true; reflow(); }
    if (app()) app().sweep();
  }

  // The egg and the Bit are different players: a hatch draws it again.
  function sync() {
    const want = wanted();
    const kind = bit?.hatched ? 'bit' : 'egg';
    if (chip && (!want || chip.kind !== kind || !chip.node.isConnected)) unmount();
    if (want && !chip) mountChip(kind);
    chip?.btn.setAttribute('aria-label', label());
  }

  // Once it hatched, a closed month (or year) is told once, with its card in the sheet (recap.js), and an
  // unread one goes when its month gives way to the next.
  const WEEK = 7 * 24 * 3600 * 1000;
  let met = false; // this page opened the room by itself
  let meetNow = null; // the meeting waiting for a gap: the first run melting away opens it at once
  let filed = null; // the ids last filed from this page
  let setupReady = null; // settles once room-setup.js has run (or failed to load)
  const BOOT_TRIES = 300; // a second each: a page that never reads its settings stops asking
  const say = (key, vars = {}) => String(t(key)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const num = (n) => Number(n).toLocaleString(typeof lang === 'string' ? lang : 'en');

  function tellRecaps(M) {
    const R = window.BitRecap;
    const wantsBit = bit.prefs?.place !== 'off';
    // While the story of Xenon's 2026 is told (year-story/year.js), it stands in for the year's recap.
    const story = window.XenonYear?.due() === true;
    const recaps = R && wantsBit ? R.recapsOf(bit).filter(({ kind }) => !story || kind !== 'year') : [];
    const ids = recaps.map(({ rec }) => `bit:recap:${rec.key}`);
    const fresh = Date.now() - Date.parse(bit.born) < WEEK;
    if ((!ids.length && !fresh && filed === null) || filed === ids.join()) return;
    filed = ids.join();
    const body = say('mybit_recap_msg');
    M.file(recaps.map(({ kind, rec }) => ({
      id: `bit:recap:${rec.key}`, kind: 'bit', surface: 'dashboard', title: R.words(rec, kind, bit, say, num, typeof lang === 'string' ? lang : 'en').title,
      line: M.firstLine(body), body, action: { type: 'bit', label: say('mybit_recap_open') },
    })), { bit: ids });
  }

  // Until its setup is done (room-setup.js), the room opens by itself once (the stage of its birth while it
  // is still to be born, birth.js), after the first-run choice and
  // anything else on screen: by the clock alone it is too small to be found. The engine keeps that it did
  // (prefs.met): closed, it waits by the clock and the setup waits in the room; opening at every page took
  // the whole screen from someone who had just updated (27 Nov 2026). Never where no Bit is wanted, nor in the
  // pocket's little window (js/ai/sheet-page.js), which holds the pocket alone.
  async function rememberMet() {
    try {
      const base = typeof SERVER === 'string' ? SERVER : '';
      await fetch(`${base}/api/bit/prefs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ met: true }) });
    } catch (err) {
      console.warn('[bit] that its room opened was not saved, it opens again next time:', err.message);
    }
  }

  function meetRoom() {
    const waiting = () => bit.prefs?.setup !== true;
    const pocketWindow = /[?&]alone=pocket(&|$)/.test(window.location?.search || ''); // sheet-page.js loads later
    if (met || pocketWindow || bit.prefs?.place === 'off' || bit.prefs?.met === true || !waiting()) return;
    met = true;
    const show = () => {
      if (!waiting() || bit.prefs?.met === true || window.BitSheet?.isOpen()) return;
      if (bit.hatched ? window.BitSheet?.open() : window.BitBirth?.open()) rememberMet();
    };
    const I = window.XenonInterrupts;
    // The Bit is often heard before the settings are read (js/settings/save.js) and before the first
    // run, where one is due, is on screen: opened then, the room sat under the question (27 Nov 2026).
    // Nor while the page's own scripts are still running: WebKit (the Mac app) answers a fetch between two
    // of them, and before usage-ask.js had run, no UsageAsk read as no question due (29 Nov 2026).
    const booted = () => document.readyState !== 'loading'
      && (typeof _hubHydratedFromServer === 'undefined' || _hubHydratedFromServer === true)
      && (!window.UsageAsk?.shouldAsk() || window.UsageAsk.isOpen());
    let tries = 0;
    const go = () => {
      if (!booted()) { if (++tries < BOOT_TRIES) setTimeout(go, 1000); return; }
      if (!I) { show(); return; }
      const cancel = I.whenIdle(() => { meetNow = null; show(); }, { priority: I.PRIORITY.message, maxTries: Infinity });
      meetNow = (here = true) => { meetNow = null; cancel(); if (here) show(); };
    };
    // Not before the file that draws it is in (loadSetup): its setup, or its birth.
    if (!(bit.hatched ? window.BitSetup : window.BitBirth) && setupReady) setupReady.then(go); else go();
  }

  function tellEgg() {
    if (bit?.ok !== true) return;
    meetRoom();
    const M = window.BitMessages;
    if (bit.hatched && M) tellRecaps(M);
  }

  function heard(next) {
    bit = next;
    sync();
    if (bit?.ok === true && (bit.prefs?.setup !== true || !bit.hatched)) loadSetup(); // a backup brings prefs, never a Bit
    tellEgg();
  }

  // The Vitals' Bit or the bar may change at any time: each status of the live
  // stream (grid/data-stream.js) puts the places right again.
  function listen(es) {
    es.addEventListener('status', () => sync());
  }

  if (typeof addEventListener === 'function') {
    addEventListener('xenon-bit', (e) => { if (e.detail) heard(e.detail); });
    addEventListener('xenon-bit-birth', () => sync()); // its stage opened or closed (birth.js)
    // The first question melts into the stage itself (usage-ask.js): left to the gap the queue finds a tick
    // later, the dashboard showed for two seconds in between and a card got in first (28 Nov 2026).
    addEventListener('xenon-first-run-done', () => meetNow?.());
  }
  // Scripts only some pages need, added once in this order; the last one's tag comes back.
  function load(srcs) {
    let tag = null;
    for (const src of srcs) {
      tag = document.createElement('script');
      tag.src = src;
      tag.async = false; // in this order
      document.head.append(tag);
    }
    return tag;
  }

  // The guided setup (room-setup.js) is fetched only while it is still due: a Bit not yet born, or not set up;
  // with a Bit not yet born, also the stage of its birth (birth-fx.js, birth-talk.js, birth.js).
  function loadSetup() {
    if (setupReady) return;
    const tag = load([...(bit?.hatched ? [] : ['js/bit-companion/birth-fx.js', 'js/bit-companion/birth-talk.js', 'js/bit-companion/birth.js']), 'js/bit-companion/room-setup.js']);
    setupReady = new Promise((done) => { tag.onload = done; tag.onerror = done; });
  }

  const known = app()?.state();
  if (known) heard(known);

  // Bit on the desktop (desk.js, its pictures desk-frames.js, its screens desk-screens.js, its place
  // desk-spot.js, a try-on desk-try.js, its strolls desk-stroll.js, their cells shared/src/bit-cells*.js)
  // is loaded only where the shell can draw it, so a browser, a phone or a layer page never fetches it.
  function loadDesk() {
    const caps = window.__XENON_NATIVE_CAPS__ || {};
    if (window.__XENON_NATIVE__ !== true || caps.bitDesk !== true || (typeof isLayerPage === 'function' && isLayerPage())) return;
    load(['shared/src/bit-cells.js', 'shared/src/bit-cells-warp.js', 'js/bit-companion/desk-frames.js', 'js/bit-companion/desk-screens.js', 'js/bit-companion/desk-spot.js', 'js/bit-companion/desk-try.js', 'js/bit-companion/desk-stroll.js', 'js/bit-companion/desk.js']);
  }
  loadDesk();

  // Desktop widgets offered once to a dashboard-only install (first-run/desk-offer.js): only the app draws them.
  if (window.__XENON_NATIVE__ === true && !(typeof isLayerPage === 'function' && isLayerPage())) load(['js/first-run/desk-offer.js']);
  // What Xenon can do, one tip at a time over the first weeks (first-run/tips.js), and once what this PC's
  // hardware can do (first-run/gear-offer.js): on the PC's own dashboard.
  if (!window.__xenonRemote && !(typeof isLayerPage === 'function' && isLayerPage())) load(['js/first-run/tips.js', 'js/first-run/gear.js', 'js/first-run/gear-offer.js']);

  // The signs it holds up (signals.js, signs.js on the shared table bit-signs.js) the timer it waits on (timer-now.js), the microphone (mic-now.js) and the one thing it tells a day (day.js) from the start, with their styles and the pocket's,
  // its extras (perks.js), its room's rows for the other screens (room-desk.js), the bar pictures (bar-pick.js), a tap's key (tap-key.js,
  // room-tap.js), its page on the site (room-site.js), its room's row in Settings (settings-room.js), the switch for Bit and the AI (bit-ai-switch.js)
  // and in its room the row of what it wears (wardrobe-worn.js, with BitWardrobe.css), the collection and the shop's sets (bit-sets.js,
  // wardrobe-looks.js) and what the pass gives (wardrobe-pass.js), with the styles of the supporter pass (store-supporters/supporter-pass.js);
  // the pocket itself (pocket.js) the first time it is asked for.
  let pocketReady = null;
  function loadSigns() {
    for (const href of ['components/BitPocket/BitPocket.css', 'components/BitCompanion/BitWardrobe.css', 'components/SupporterPass/SupporterPass.css']) {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    }
    load(['shared/src/bit-signs.js', 'js/bit-companion/signals.js', 'js/bit-companion/signs.js', 'js/bit-companion/timer-now.js', 'js/bit-companion/mic-now.js', 'js/bit-companion/day-words.js', 'js/bit-companion/day.js', 'js/bit-companion/day-line.js', 'js/bit-companion/perks.js', 'js/bit-companion/room-desk.js', 'js/bit-companion/bar-pick.js', 'js/bit-companion/tap-key.js', 'js/bit-companion/room-tap.js', 'js/bit-companion/room-site.js', 'js/bit-companion/settings-room.js', 'shared/src/bit-ai-parked.js', 'shared/src/bit-ai-layout.js', 'js/bit-companion/bit-ai-switch.js', 'js/bit-companion/wardrobe-worn.js', 'shared/src/bit-sets.js', 'js/bit-companion/wardrobe-looks.js', 'js/bit-companion/wardrobe-pass.js']);
  }
  loadSigns();

  /** The pocket's files, fetched the first time something needs them. */
  function pocketFiles() {
    if (!pocketReady) {
      const tag = load(['js/bit-companion/pocket-notch.js', 'js/bit-companion/pocket-ask.js', 'js/bit-companion/pocket-now.js', 'js/bit-companion/pocket.js']);
      pocketReady = new Promise((done) => { tag.onload = done; tag.onerror = done; });
    }
    return pocketReady;
  }

  /** Its pocket, beside `anchor` or alone in the menu's window (`sheet`). */
  const pocket = (o) => { pocketFiles().then(() => window.BitPocket?.open(o)); };

  /** Its room; in the menu's window its Bit may not be read yet, and the room opens once it is. */
  function room() {
    if (window.BitSheet?.open() === false) addEventListener('xenon-bit', () => window.BitSheet?.open(), { once: true });
  }

  /** A tap on one of its Bits: what the person chose (prefs.tap); its computer opens the stage of its birth. */
  function tap(anchor) {
    const choice = bit?.hatched ? bit.prefs?.tap || 'pocket' : 'birth';
    if (choice === 'chat') window.DashboardOpen?.run({ open: 'chat' });
    else if (choice === 'birth') { if (!window.BitBirth?.open()) room(); }
    else if (choice === 'room') room();
    else if (choice === 'key') window.BitTapKey?.run(bit.prefs.tapKey).then((ran) => { if (!ran) pocket({ anchor }); });
    else pocket({ anchor });
  }

  // Its birth on the stage, or waiting for the first run to end: a 'widgets only' page leaves after it (layers-shell.js).
  const meeting = () => meetNow !== null || window.BitBirth?.showing() === true;
  /** A phone just came in and shows the dashboard first (usage-ask/phone-step.js): Bit is born there, not on this page. */
  function bornElsewhere() { met = true; meetNow?.(false); }
  window.BitCompanion = { listen, sync, tap, pocket, pocketFiles, room, meeting, bornElsewhere, state: () => bit, spots: () => ({ chip: chip?.btn }) };
})();
