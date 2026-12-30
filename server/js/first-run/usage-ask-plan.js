'use strict';

// What the first question offers on this PC and what an answer does. Pure, so the dialog
// (js/usage-ask/usage-ask.js) and the tests read the same rules. A display is the shell's own:
// { id, name, width, height, x, y, primary, edge }.
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node
    ? factory(require('./usage-mode.js'), require('../alerts/screen-name.js'))
    : factory(root.UsageMode, root.ScreenName);
  if (node) module.exports = api;
  if (root) root.UsageAskPlan = api;
})(typeof window !== 'undefined' ? window : globalThis, function (UsageMode, ScreenName) {
  const PHONE = 'phone';
  // The dashboard in the browser: widgets only in the app, the dashboard in a browser tab now
  // and at every sign-in (starter-presets/browser.js).
  const BROWSER = 'browser';
  // Someone who asks for widgets has to see widgets, and a new install has none. They go
  // behind the apps, where a desktop widget lives, so none covers what the person is doing.
  const STARTERS = Object.freeze(['weather', 'media', 'system']);
  const SPOT = Object.freeze({ surface: 'desktop', position: 'top-right', size: 'medium' });
  // The frame counter of a starter layout: over the game, in a corner, only while one runs.
  const HUD = Object.freeze({ type: 'layerPlace', widget: 'perf', surface: 'overlay', position: 'top-left', size: 'hud', show: 'gaming' });

  // With the dashboard beside them, the desktop gets at most two, and none it already shows.
  const BESIDE_DASH_MAX = 2;

  const several = (list) => list.length >= 2;
  const mainOf = (list) => list.find((d) => d.primary) || list[0] || null;
  const showsDashboard = (mode) => mode === 'both' || mode === 'dashboard';

  function advice(list) {
    return UsageMode.recommended({ screens: list.length, edge: list.some((d) => d.edge) });
  }

  // The recommended answer first. With one screen the way to give the dashboard a place of
  // its own is a phone, so the phone has a row of its own there, the last one.
  function cards(list) {
    const modes = several(list) ? ['both', 'widgets', 'dashboard'] : ['widgets', 'both', 'dashboard', PHONE];
    const first = advice(list);
    return [first, ...modes.filter((m) => m !== first)];
  }

  // Where the dashboard goes unless the person taps another screen: the Edge, made for it,
  // else a screen it can have to itself. A display with no id can never be remembered.
  function dashScreen(list) {
    const all = list.filter((d) => d.id);
    const pick = all.find((d) => d.edge) || all.find((d) => !d.primary) || all[0];
    return pick ? pick.id : '';
  }

  // Where the widgets go: the screen the person tapped for them, else the main screen, or the
  // next one when the dashboard took it. Never under the dashboard, which covers its screen.
  function deskScreen(list, dashId, wanted = '') {
    if (wanted && wanted !== dashId && list.some((d) => d.id === wanted)) return wanted;
    const main = mainOf(list);
    if (!main) return '';
    if (main.id !== dashId) return main.id;
    const other = list.find((d) => d.id && d.id !== dashId);
    return other ? other.id : main.id;
  }

  // The screen the dashboard takes for this answer. With one screen it takes none: it is a
  // window there, and the shell needs no place.
  const dashOf = (mode, list, dash) => (showsDashboard(mode) && several(list) ? dash : '');

  // Can a screen be tapped for this answer: with one screen nothing has a place to choose.
  const choosable = (mode, list) => several(list) && mode !== PHONE;

  // What a tap on screen `id` puts there: the widgets in "Widgets only", the dashboard in
  // "Dashboard only", and in "Both" what the person is placing (`what`, 'dash' or 'desk').
  // The other one leaves a screen it would share for the one just left.
  function tap({ mode, list, dash, desk = '', what = 'dash', id }) {
    if (!id || !choosable(mode, list)) return { dash, desk };
    const forDesk = mode === 'widgets' || (mode === 'both' && what === 'desk');
    if (!forDesk) {
      const was = deskScreen(list, dash, desk);
      return { dash: id, desk: id === was && mode === 'both' ? dash : desk };
    }
    if (mode === 'both' && id === dash) return { dash: deskScreen(list, dash, desk), desk: id };
    return { dash, desk: id };
  }

  // What each screen shows with this answer, in the order of the list.
  function scene({ mode, list, dash, desk: wanted = '' }) {
    const placed = dashOf(mode, list, dash);
    const desk = deskScreen(list, placed, wanted);
    return list.map((d) => {
      // With one screen the dashboard is a window, with the widgets beside it in "Both".
      if (!several(list) && showsDashboard(mode)) return mode === 'both' ? 'both' : 'window';
      if (placed && d.id === placed) return 'dash';
      return mode !== 'dashboard' && d.id === desk ? 'widgets' : 'plain';
    });
  }

  // The answer in the words of the app: usageMode, and the choice of screen. The phone is
  // recorded as 'both' and nothing on this PC moves (see choosePhone in surface-picker.js).
  // The browser is recorded as 'widgets': the app shows no dashboard, the browser does.
  function answer({ mode: asked, list, dash, desk = '' }) {
    const browser = asked === BROWSER;
    const mode = browser ? 'widgets' : asked;
    const phone = mode === PHONE;
    const screen = list.find((d) => d.id && d.id === dashOf(mode, list, dash)) || null;
    const surface = screen
      ? { kind: 'screen', monitor: screen.id, label: screen.label || '', shape: sizeOf(screen) }
      : { kind: phone ? 'both' : 'auto', monitor: '', label: '', shape: '' };
    const dashId = screen ? screen.id : '';
    return { usage: phone ? 'both' : mode, phone, browser, dash: dashId, desk: phone ? deskScreen(list, '') : deskScreen(list, dashId, desk), surface };
  }

  // The first widgets, as the actions the server runs. No monitor means the main screen.
  // `preset`: the starter layout picked (packages/core/src/starter-presets.js resolve), whose
  // widgets take the place of the three above; what it puts over a game keeps its own place.
  // `onPage`: the widgets the dashboard already shows (shownOn), or the preset's own page: beside it on this PC, the
  // desktop never repeats one (the same player on both screens, 29 Nov 2026).
  function starters(plan, list, preset, onPage = []) {
    if (plan.usage === 'dashboard') return [];
    const main = mainOf(list);
    const there = main && plan.desk && plan.desk !== main.id ? { monitor: plan.desk } : {};
    const onDesk = deskPick(plan, preset, onPage).map((widget) => ({ type: 'layerPlace', widget, ...SPOT, ...there }));
    return preset?.hud ? [...onDesk, HUD] : onDesk;
  }

  /** The desktop widgets an answer brings, by id (the picture shows the same ones). */
  function deskPick(plan, preset, onPage = []) {
    const wanted = preset ? preset.desk : STARTERS;
    if (plan.usage !== 'both' || plan.phone) return wanted.slice();
    // A starter layout replaces the page: what it shows counts, not the page it replaces.
    const shown = preset?.tiles ?? onPage;
    return wanted.filter((w) => !shown.includes(w)).slice(0, BESIDE_DASH_MAX);
  }

  // The one read of the page's state here: what the dashboard of this install shows now.
  function shownNow() {
    // eslint-disable-next-line no-undef -- the settings' own global, absent under node
    return shownOn(typeof hubSettings === 'object' && hubSettings ? hubSettings.dashboardLayout : null);
  }

  /** The widgets a dashboard layout shows: visible tiles and every member of a tabbed one. */
  function shownOn(layout) {
    const tiles = layout && typeof layout === 'object' ? layout.widgets : null;
    if (!tiles || typeof tiles !== 'object') return [];
    const out = Object.keys(tiles).filter((id) => tiles[id] && tiles[id].visible === true);
    for (const g of Object.values(layout.groups || {})) {
      for (const id of Array.isArray(g?.members) ? g.members : []) if (typeof id === 'string' && !out.includes(id)) out.push(id);
    }
    return out;
  }

  // A stored screen choice names its screen by id and by size. On Windows the id is `\\.\DISPLAYn`,
  // renumbered when the screens come up in another order, and the shell finds its own choice
  // again by size (pick.rs). A choice stored before `shape` existed has the size only in its label,
  // the shell's "Display 2 — 2560×720" (display_info.rs). `renumbered` is the shell's screen when it
  // is the same choice under a new number: the stored id no longer names a screen of that size
  // and the shell's has it (GitHub #186); null otherwise.
  const sizeOf = (d) => (d && d.width > 0 && d.height > 0 ? d.width + 'x' + d.height : '');
  function shapeOf(choice) {
    if (choice?.shape) return choice.shape;
    const m = /(?:^|\D)(\d{1,5})×(\d{1,5})\s*$/.exec(typeof choice?.label === 'string' ? choice.label : '');
    return m ? m[1] + 'x' + m[2] : '';
  }
  const hasShape = (d, shape) => !!d && (shape === d.width + 'x' + d.height || shape === d.height + 'x' + d.width);
  function renumbered(choice, state) {
    if (choice.kind !== 'screen' || state.mode !== 'screen' || !choice.monitor || state.monitor === choice.monitor) return null;
    const shape = shapeOf(choice);
    const chosen = state.displays.find((d) => d.id === state.monitor);
    if (!shape || hasShape(state.displays.find((d) => d.id === choice.monitor), shape) || !hasShape(chosen, shape)) return null;
    return chosen;
  }

  function nameOf(display, list) {
    const { name, size } = ScreenName.screenName(display, list);
    return name || size;
  }

  return Object.freeze({ PHONE, BROWSER, several, advice, cards, dashScreen, deskScreen, choosable, tap, scene, answer, starters, deskPick, shownOn, shownNow, nameOf, sizeOf, shapeOf, renumbered });
});
