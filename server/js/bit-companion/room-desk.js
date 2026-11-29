'use strict';
// Bit on the other screens in its room's drawer (room-panels.js, the guided setup's, room-setup.js, and a new
// Bit's talk, birth-talk.js): on one screen, travelling across the screens the person picks, or not at all;
// which screens, how it gets around there (walks and teleports, only walks, stays put) and how it teleports,
// how big, and the way back to its usual spot. Shown where the shell can draw it (caps.bitDesk), also in the Xenon menu's window,
// where the shell hands the screens over as __XENON_BIT_SCREENS__ (it has no display state of its own); the
// desktop Bit itself is drawn from the main window (desk.js).
(() => {
  const DESKS = ['main', 'all', 'off']; // desk.js
  const DESK_SIZES = ['small', 'medium', 'large']; // desk-spot.js; the mouse wheel over it too

  const shown = () => window.__XENON_NATIVE__ === true && window.__XENON_NATIVE_CAPS__?.bitDesk === true;

  function screenState() {
    const native = window.XenonNative?.displayState?.();
    return native?.displays?.length ? native : window.__XENON_BIT_SCREENS__ || {};
  }

  // A screen by the name the first question and the Xenon menu give it (js/alerts/screen-name.js): its model,
  // or its size. The shell's own label ("Display 2 — 3840×2160") is the system's numbering, not a name.
  function named(d, all) {
    const n = window.ScreenName?.screenName(d, all);
    return n ? n.name || n.size : String(d.name || '');
  }

  /** The screens it may stand on, left to right, named: never the dashboard's, which has its own Bit. */
  function screens(h) {
    const state = screenState();
    const all = Array.isArray(state.displays) ? state.displays : [];
    // In 'widgets only' no screen has the dashboard (desk-screens.js); the menu's window may not load it.
    const active = window.BitDeskScreens ? window.BitDeskScreens.dashboardOf(state) : String(state.active || '');
    return all.slice().sort((a, b) => a.x - b.x || a.y - b.y)
      .map((d, i) => ({ id: String(d.id), primary: d.primary === true, name: named(d, all) || h.say('mybit_desk_screen_n', { n: i + 1 }) }))
      .filter((d) => d.id !== active);
  }

  const nameOf = (d, h) => (d.primary ? h.say('xmenu_screen_main_named', { name: d.name }) : d.name);

  /** One screen in all, the dashboard and the desktop sharing it: a laptop alone. */
  const alone = () => (screenState().displays || []).length === 1;

  // A row of screens: one pressed with desk 'main' (its screen, '' the main one), any number with 'all'
  // ([] every one; the last one left stays on).
  function screenRow(p, list, h, ui) {
    const travel = p.desk === 'all';
    const box = makeEl('div', 'bitc-choice');
    const title = h.say(travel ? 'mybit_desk_screens' : 'mybit_desk_screen');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', title);
    box.append(makeEl('span', 'bitc-choice-title', title));
    const row = makeEl('div', 'bitc-seg');
    const picked = p.deskScreens?.length ? list.filter((d) => p.deskScreens.includes(d.id)).map((d) => d.id) : list.map((d) => d.id);
    const mainId = list.find((d) => d.primary)?.id;
    for (const d of list) {
      const on = travel ? picked.includes(d.id) : (p.deskScreen || mainId) === d.id;
      const btn = makeEl('button', 'bitc-seg-btn', nameOf(d, h));
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(on));
      btn.addEventListener('click', () => {
        if (!travel) { ui.setPref({ deskScreen: d.primary ? '' : d.id, deskX: null, deskY: null }, h); return; }
        const next = on ? picked.filter((id) => id !== d.id) : [...picked, d.id];
        if (next.length) ui.setPref({ deskScreens: next.length === list.length ? [] : next }, h);
      }, { signal: h.signal });
      row.append(btn);
    }
    box.append(row);
    return box;
  }

  // Where it lives on the desktop; every screen in turn only with two to go to besides the dashboard's (or
  // when already chosen); dragged anywhere, a way back to its usual spot.
  function where(p, list, h, ui) {
    const options = DESKS.filter((v) => v !== 'all' || list.length > 1 || p.desk === 'all');
    const box = ui.choice(h.say('mybit_place'), 'desk', options, p.desk || 'all', (v) => h.say(`mybit_desk_${v}`), h);
    if (p.desk !== 'all') window.BitPerks?.mark(box.querySelector('[data-value="all"]'), 'allScreens'); // kept if it had it
    const moved = typeof p.deskX === 'number' || typeof p.deskY === 'number' || !!p.deskScreen;
    if (!moved || p.desk === 'off') return box;
    const back = makeEl('button', 'bitc-seg-btn bitc-spot-back', h.say('mybit_desk_reset'));
    back.type = 'button';
    back.addEventListener('click', () => ui.setPref({ deskX: null, deskY: null, deskScreen: '' }, h), { signal: h.signal });
    box.append(back);
    return box;
  }

  /** The screens it may go to, as a row to pick from; none with fewer than two (nothing to pick). */
  function screensOf(p, h, ui) {
    const list = screens(h);
    return p.desk !== 'off' && list.length > 1 ? screenRow(p, list, h, ui) : null;
  }

  /** On a Mac with a notch: in the notch (the usual, prefs.deskNotch) or over the Dock. None elsewhere. */
  function notchRow(p, h, ui) {
    const all = screenState().displays;
    if (p.desk === 'off' || !Array.isArray(all) || !all.some((d) => d.notch === true)) return null;
    const box = makeEl('div', 'bitc-choice');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', h.say('mybit_desk_notch'));
    const row = makeEl('div', 'bitc-seg');
    for (const on of [true, false]) {
      const btn = makeEl('button', 'bitc-seg-btn', h.say(on ? 'mybit_desk_notch_on' : 'mybit_desk_notch_off'));
      btn.type = 'button';
      btn.dataset.value = on ? 'on' : 'off';
      btn.setAttribute('aria-pressed', String((p.deskNotch !== false) === on));
      btn.addEventListener('click', () => ui.setPref({ deskNotch: on }, h), { signal: h.signal });
      row.append(btn);
    }
    box.append(makeEl('span', 'bitc-choice-title', h.say('mybit_desk_notch')), row);
    return box;
  }

  // How it gets around there, and how it teleports when it does (not when it stays put).
  function moves(p, h, ui) {
    const roam = ui.roam?.(p, h);
    return [roam, roam && p.roam !== 'stay' ? ui.warp?.(p, h) : null].filter(Boolean);
  }

  /**
   * Its rows under their title, where the shell draws it (on macOS and Linux a line says how it differs
   * there). A Windows app from before Bit on the desktop (its caps never name bitDesk) says what it takes; a
   * browser, a phone or a PC that cannot draw it, nothing.
   * @param {{ choice: Function, setPref: Function, roam?: Function, warp?: Function, brief?: boolean }} ui the
   *   drawer's own rows and save (room-panels.js); brief (the guided setup's first step): where and which
   *   screens only, no moves, size or line
   */
  function parts(p, h, ui) {
    const line = (key) => makeEl('p', 'bitc-line', h.say(key));
    const ua = String(window.navigator?.userAgent);
    const windows = /Windows/.test(ua);
    if (!shown()) {
      const caps = window.__XENON_NATIVE__ === true ? window.__XENON_NATIVE_CAPS__ || {} : null;
      return caps && windows && !('bitDesk' in caps) ? [line('mybit_desk_needs_app')] : [];
    }
    // How it differs off Windows: a Mac's own lines (over the Dock, or the notch, never dragged), the bottom edge under Wayland.
    const notch = notchRow(p, h, ui);
    const mac = /Macintosh|Mac OS X/.test(ua);
    const inNotch = mac && notch && p.deskNotch !== false;
    const guide = inNotch ? 'mybit_desk_wheel' : mac ? 'mybit_guide_desk_line_mac' : 'mybit_guide_desk_line';
    const more = p.desk !== 'off' && !ui.brief;
    const differs = inNotch ? 'mybit_desk_notch_line' : mac ? (more ? null : 'mybit_desk_mac') : windows ? null : 'mybit_desk_linux';
    const list = screens(h);
    return [
      makeEl('h3', 'bitc-part-title', h.say(list.length ? 'mybit_desk_others' : 'mybit_desk')), // one screen: its own desktop
      where(p, list, h, ui),
      screensOf(p, h, ui),
      notch,
      ...(more ? moves(p, h, ui) : []),
      more ? ui.choice(h.say('mybit_desk_size'), 'deskSize', DESK_SIZES, p.deskSize || 'medium', (v) => h.say(`mybit_desk_size_${v}`), h) : null,
      more ? line(guide) : null,
      differs ? line(differs) : null,
    ].filter(Boolean);
  }

  /** A screen with a notch (a MacBook's camera in its top edge): there it lives in the notch, not on the Dock. */
  const notched = () => (screenState().displays || []).some((d) => d.notch === true);

  window.BitRoomDesk = Object.freeze({ parts, screens, screensOf, shown, alone, notched });
})();
