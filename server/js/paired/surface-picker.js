'use strict';

// ─────────────────────────────────────────────────────────────────────────
// "How do you want to use Xenon?" where no widgets can be drawn: in a browser,
// and in a shell too old to draw them. Asked once, on first run. The app asks it
// in js/usage-ask/usage-ask.js, and both look the same: one is the first thing a
// new install shows, wherever it opens. Without widgets the only choice is where
// the dashboard goes, so there are two answers:
//   • this PC             → the shell places the window on the screen tapped and
//                           remembers it; a browser stays where it is ('auto')
//   • my phone or tablet  → nothing on this PC changes yet; we land on the pairing panel,
//                           whose last step asks whether to keep Xenon on this PC too
// The first row is already chosen, so there is no "later".
//
// The monitor list only exists inside the native shell (see native-bridge.js);
// in a plain browser the picture is simply this screen, which is honest: a
// browser cannot move its own window to another display.
//
// State derived, no step cursor: the same shape as the Sunshine wizard in
// remote-control.js. There is nothing to get stuck halfway through.
// ─────────────────────────────────────────────────────────────────────────

(function () {
  // Translate via the global t() with a literal fallback (t returns the key when
  // it has no translation, so we never render a raw key to the user).
  function tr(key, fallback) {
    if (typeof t !== 'function') return fallback;
    const v = t(key);
    return (v && v !== key) ? v : fallback;
  }

  let overlay = null;
  let selectedId = '';
  let bit = null;
  let picture = null;
  let picked = '';
  let list = [];

  function surface() {
    return (typeof window.getSurfaceChoice === 'function')
      ? window.getSurfaceChoice()
      : { kind: 'auto', asked: false, monitor: '', label: '' };
  }

  function displays() {
    const native = window.XenonNative;
    if (!native || typeof native.displayState !== 'function') return { supported: false, displays: [] };
    return native.displayState();
  }

  // ── The dialog ───────────────────────────────────────────────────────
  // In the look of the app's own question, from the same pieces (js/usage-ask/pieces.js and
  // js/first-run/usage-ask-picture.js): the screens on the left with what each will show, the
  // rows on the right. A browser cannot list the screens, so it draws the one it is on.
  const PC = 'pc';
  const PHONE = 'phone';
  const MODES = Object.freeze([PC, PHONE]);
  const STEP = Object.freeze({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 });

  const P = () => window.UsageAsk.pieces;
  const plan = () => window.UsageAskPlan;

  function close() {
    if (!overlay) return;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    overlay = null;
    picture = null;
    if (bit && window.BitApp) window.BitApp.sweep();
    bit = null;
    document.body.classList.remove('first-run-asking');
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('surface-picker', false);
  }

  function finish(patch) {
    if (typeof window.setSurfaceChoice === 'function') window.setSurfaceChoice({ ...patch, asked: true });
    close();
  }

  function chooseScreen() {
    const state = displays();
    const picked = state.displays.find((d) => d.id === selectedId) || null;
    if (picked && window.XenonNative && typeof window.XenonNative.chooseScreen === 'function') {
      window.XenonNative.chooseScreen(picked.id, state.fullscreen);
    }
    finish({ kind: picked ? 'screen' : 'auto', monitor: picked ? picked.id : '', label: picked ? picked.label : '', shape: plan().sizeOf(picked) });
  }

  function choosePhone() {
    // Recorded as 'both', NOT 'phone', and nothing on this PC changes.
    //
    // "This PC shows nothing" is only safe once the phone can show something,
    // and at this instant nothing is paired: applying it here hid the very
    // window carrying the QR code the user is about to scan, and took the app
    // out of the login entry at the same time — so a restart brought back
    // nothing either. It is also not what everyone wants: plenty of people want
    // the dashboard on the phone AND on the PC. So the hiding is not part of
    // this answer at all — the guide asks for it at the end, once there is a
    // paired device to hand the dashboard over to, and Settings → Display moves
    // between the two afterwards.
    //
    // The network door also stays SHUT: choosing "my phone" says where the user
    // wants the dashboard, not that they authorise a LAN listener. That switch
    // has its own panel, and flipping it as a side effect of a wizard is what
    // the paired-device rules forbid. So we land them on it, one tap away, with
    // the step-by-step guide open on the switch itself.
    finish({ kind: 'both', monitor: '', label: '' });
    if (window.RemoteAccessGuide && typeof window.RemoteAccessGuide.open === 'function') {
      window.RemoteAccessGuide.open();
    }
    // 'phone', NOT 'remote'. 'remote' is the Sunshine/Moonlight wizard, which
    // pairing moved out of when the two were separated — so this landed the user
    // on a desktop-streaming panel while the highlight below aimed at a node in
    // a category that was hidden, and therefore did nothing at all. Measured on
    // the real dashboard. The same fix already lives on the Settings → Display
    // button (settingsSetCategory('phone')).
    if (typeof window.openSettings === 'function') window.openSettings('phone');
    // Let the panel render before pointing at it.
    setTimeout(() => {
      const panel = document.getElementById('settings-remote-access');
      if (!panel) return;
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      panel.classList.add('ra-highlight');
      setTimeout(() => panel.classList.remove('ra-highlight'), 2600);
    }, 260);
  }

  // The screen already in use — the Edge when there is one, because that is what
  // the shell would have chosen on its own.
  function preferredId(state) {
    const pick = state.displays.find((d) => d.edge)
      || state.displays.find((d) => d.id && d.id === state.active)
      || state.displays.find((d) => d.primary)
      || state.displays[0];
    return (pick && pick.id) || '';
  }

  // The screen this page is on, in the shell's words, where there is no list of screens.
  function thisScreen() {
    const s = window.screen || {};
    return [{ id: '', label: '', width: s.width || 16, height: s.height || 9, x: 0, y: 0, primary: true }];
  }

  function read() {
    const state = displays();
    list = state.supported && state.displays.length ? state.displays : thisScreen();
    if (!list.some((d) => d.id && d.id === selectedId)) selectedId = preferredId({ ...state, displays: list });
  }

  function bodyOf(mode) {
    if (mode === PHONE) return tr('usage_ask_phone_body', 'The dashboard on your phone or tablet, over your Wi-Fi. Then you choose whether to keep Xenon on this PC too.');
    if (!displays().supported) return tr('surface_pc_row_browser', 'The dashboard here, in this browser window.');
    if (!plan().several(list)) return tr('usage_ask_dash_one_body', 'The dashboard in a window, like an app.');
    const screen = list.find((d) => d.id === selectedId);
    return tr('usage_ask_dash_body', 'The whole dashboard on {dash}.').replace('{dash}', screen ? plan().nameOf(screen, list) : '');
  }

  // Until the guide's last step this PC keeps its window ('both'), so the phone only joins the picture.
  function paint() {
    const several = plan().several(list);
    const movable = several && picked === PC;
    P().paintRows(overlay, picked, bodyOf);
    const hint = overlay.querySelector('.ua-hint');
    hint.textContent = tr('usage_ask_screen_hint', 'Tap a screen to put the dashboard there.');
    hint.classList.toggle('is-on', movable);
    const shows = list.map((d) => (!several ? 'window' : d.id === selectedId ? 'dash' : 'plain'));
    picture.paint({ shows, chosen: selectedId, phoneOn: picked === PHONE, movable });
  }

  function choose(mode) {
    picked = mode;
    paint();
    overlay.querySelector('.ua-card.is-on')?.focus();
  }

  const answer = () => (picked === PHONE ? choosePhone() : chooseScreen());

  function rows() {
    const names = { [PC]: tr('surface_pc_title', 'On this PC'), [PHONE]: tr('surface_phone_title', 'On my phone or tablet') };
    const cards = P().el('div', 'ua-cards');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-labelledby', 'sp-title');
    cards.append(...MODES.map((mode) => P().choiceRow(mode, names[mode], { advised: mode === PC, onPick: choose, onGo: answer })));
    return cards;
  }

  function build() {
    const { el, subLine, meetBit } = P();
    overlay = el('div', 'sp-overlay ua-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'sp-title');
    picture = window.UsageAskPicture.create({
      nameOf: plan().nameOf,
      tapLabel: (name) => tr('usage_ask_screen_aria', 'Put the dashboard on {name}').replace('{name}', name),
      onTap: (id) => { selectedId = id || selectedId; paint(); },
    });
    const left = el('div', 'ua-left');
    left.append(picture.node, el('p', 'ua-hint'));
    const face = el('span', 'sp-bit');
    const title = el('h2', '', tr('usage_ask_title', 'How do you want to use Xenon?'));
    title.id = 'sp-title';
    const titles = el('div', 'ua-titles');
    titles.append(title);
    const head = el('div', 'ua-head');
    head.append(face, titles);
    const go = el('button', 'ua-go', tr('usage_ask_go', 'Continue'));
    go.type = 'button';
    go.addEventListener('click', answer);
    const right = el('div', 'ua-right');
    right.append(head, subLine(), rows(), go);
    const box = el('div', 'ua-box');
    box.append(left, right);
    overlay.append(box);
    document.body.appendChild(overlay);
    bit = meetBit(face);
  }

  // The picture follows the list of screens: the shell sends a new one when a screen is plugged
  // in or out, and its first a moment after the page loads.
  function redraw() {
    read();
    picture.draw(list);
    paint();
  }

  // Arrows move the choice like any radio group; Enter answers, unless it is on a screen, which
  // has its own click. No Esc and no "later", as in the app: the first row is already chosen.
  function onKey(e) {
    if (!overlay) return;
    overlay.classList.add('is-keyed');
    const on = /** @type {Element | null} */ (e.target);
    if (STEP[e.key]) choose(MODES[(MODES.indexOf(picked) + STEP[e.key] + MODES.length) % MODES.length]);
    else if (e.key === 'Enter' && !e.repeat && !on?.closest?.('.ua-screen')) answer();
    else return;
    e.preventDefault();
  }

  function start() {
    if (overlay?.isConnected) return true;
    if (!window.UsageAsk?.pieces || !window.UsageAskPicture) return false;
    close();
    picked = PC;
    selectedId = '';
    build();
    redraw();
    document.addEventListener('keydown', onKey, true);
    document.body.classList.add('first-run-asking');
    if (window.XenonToast) window.XenonToast.dismissAll();
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('surface-picker', true);
    overlay.querySelector('.ua-card.is-on')?.focus();
    return true;
  }

  // Only where the question can be answered honestly:
  //   • a paired phone already IS the answer, and cannot move the PC's window
  //   • the iCUE iframe is a panel inside another app, not a screen choice
  //   • phone-view is a viewport, and the dialog would have nowhere to sit
  function shouldAsk() {
    if (surface().asked) return false;
    if (window.__xenonRemote) return false;
    if (window.PhoneView && typeof window.PhoneView.isActive === 'function' && window.PhoneView.isActive()) return false;
    try { if (window.self !== window.top) return false; } catch (e) { return false; }
    return true;
  }

  // Called after settings hydrate, where js/usage-ask/usage-ask.js has not taken the question.
  //
  // Opens immediately. It used to wait 600ms for the shell's first
  // `push_display_state` to land (the caps injected before the page loads carry
  // `displayPicker` but no monitor list), which on a first run is 600ms of a
  // finished-looking dashboard with no question on it. The list is not needed to
  // draw the dialog: until the push arrives the picture is the screen the page is
  // on, and the display listener below redraws it when it does.
  function maybeStart() {
    return shouldAsk() && start();
  }

  // ── Relay a choice made somewhere the shell cannot hear ──────────────
  // A paired phone can write the choice into settings but cannot tell the native shell:
  // the only channel is a custom-scheme navigation inside the shell's own webview. So the
  // dashboard page RUNNING IN THE SHELL relays it, on every settings apply (settings.js, also
  // over SSE) and display push. Idempotent: nothing is sent while the shell agrees.
  // Has at least one phone or tablet actually been paired? Cached per call site
  // because phone mode is the only branch that asks, and only until it applies.
  async function hasPairedDevice() {
    try {
      const res = await fetch('/api/remote-access/status', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      return Array.isArray(data && data.devices) && data.devices.length > 0;
    } catch (e) {
      // Unreachable status is not "no devices" — it is "we do not know", and
      // hiding this PC on a guess is the one thing this gate exists to prevent.
      return false;
    }
  }
  window.__surfaceHasPairedDevice = hasPairedDevice;

  let lastRelayed = '';
  function reconcileShell() {
    // Answered on another surface (the app's own question, another tab): nothing is left to ask here.
    if (overlay && surface().asked) close();
    const native = window.XenonNative;
    if (!native || !native.isNative || typeof native.displayState !== 'function') return;
    const state = native.displayState();
    const want = surface();
    if (!state.supported || !want.asked) return;
    // A screen is compared with the shell's own, which its first push brings (`known`).
    if (want.kind === 'screen' && !state.known) return;
    // The same screen under a new Windows number (GitHub #186): take the shell's, relay nothing.
    const moved = plan().renumbered(want, state);
    if (moved) { window.setSurfaceChoice({ monitor: moved.id, label: moved.label || '', shape: plan().shapeOf(want) }); lastRelayed = 'screen|' + moved.id; return; }
    const key = want.kind + '|' + (want.monitor || '');
    if (key === lastRelayed) return;
    if (want.kind === 'phone') {
      if (state.mode === 'phone') { lastRelayed = key; return; }
      // Only once a device is paired. Applying it earlier hides the screen the
      // user is pairing FROM, and removes the app from the login entry, so
      // there is nothing on the PC and nothing on the phone either.
      hasPairedDevice().then((paired) => {
        if (!paired) return;                       // check again on the next settings apply
        if (surface().kind !== 'phone') return;    // they changed their mind meanwhile
        if (native.choosePhoneScreen()) lastRelayed = key;
      });
      return;
    }
    if (want.kind === 'screen' && want.monitor) {
      if (state.mode === 'screen' && state.monitor === want.monitor) { lastRelayed = key; return; }
      if (native.chooseScreen(want.monitor, state.fullscreen, plan().shapeOf(want))) lastRelayed = key;
      return;
    }
    // 'both' is 'auto' as far as the shell is concerned: the phone is paired and
    // this PC keeps its window. The distinction lives in the settings, so the
    // Screen panel and the phone guide can tell "I chose both" from "I never
    // said" — the shell has no third placement to be told about.
    if (want.kind === 'auto' || want.kind === 'both') {
      if (state.mode === 'auto') { lastRelayed = key; return; }
      if (native.chooseAutoScreen()) lastRelayed = key;
    }
  }

  // The shell pushes a fresh list when a display is plugged in or out. Repaint
  // whatever is on screen: a picker showing a monitor that has just been
  // unplugged is worse than no picker at all.
  if (window.XenonNative && typeof window.XenonNative.setDisplayListener === 'function') {
    window.XenonNative.setDisplayListener(() => {
      reconcileShell();
      if (overlay) redraw();
      if (window.UsageAsk) window.UsageAsk.onDisplays();
      if (typeof window.renderSurfaceSection === 'function') window.renderSurfaceSection();
    });
  }

  window.SurfacePicker = { start, close, maybeStart, shouldAsk, setUpPhone: choosePhone, reconcileShell, isOpen: () => !!overlay };
})();
