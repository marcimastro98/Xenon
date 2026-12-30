// What the question about how Xenon is used is drawn from: its words and elements, the mode saved
// today, the screens of this PC, the line under the choices, the last step that has the person press
// the key opening Xenon (js/usage-ask/key-step.js), and the short show of the side buttons.
'use strict';

(() => {
  const TITLE = {
    both: 'usage_ask_both_title', widgets: 'usage_ask_widgets_title', dashboard: 'usage_ask_dash_title', phone: 'usage_ask_phone_title',
  };

  const plan = () => window.UsageAskPlan;

  function tr(key, fallback) {
    if (typeof t !== 'function') return fallback;
    const v = t(key);
    return (v && v !== key) ? v : fallback;
  }

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  const settings = () => (typeof hubSettings === 'object' && hubSettings) || {};
  const current = () => (window.UsageMode ? window.UsageMode.normalize(settings().usageMode) : '');

  // The key that opens Xenon over any app, as stored: 'off' when turned off.
  function menuCombo() {
    const layers = settings().layers || {};
    const combo = typeof layers.menuKey === 'string' && layers.menuKey ? layers.menuKey : 'alt+shift+x';
    return (combo !== 'off' && window.DeckShortcuts?.normalizeShortcut?.(combo)) || combo;
  }

  function displays() {
    const native = window.XenonNative;
    if (!native || typeof native.displayState !== 'function') return [];
    return native.displayState().displays || [];
  }

  function subLine() {
    return el('p', 'ua-sub', tr('usage_ask_sub', 'Change it any time in Xenon or by asking Bit.'));
  }

  // One answer of a first question, as a radio row: its title, "Recommended" on the advised one,
  // its line (paintRows fills it) and the ring. A tap picks it, a double tap answers. The browser's
  // question (js/paired/surface-picker.js) uses the same rows.
  function choiceRow(mode, title, { advised, onPick, onGo }) {
    const b = el('button', 'ua-card');
    b.type = 'button';
    b.dataset.mode = mode;
    b.setAttribute('role', 'radio');
    const head = el('span', 'ua-row-title');
    head.append(el('b', '', title));
    if (advised) head.append(el('span', 'ua-rec', tr('usage_ask_recommended', 'Recommended')));
    const words = el('span', 'ua-words');
    words.append(head, el('span', 'ua-body'));
    b.append(el('span', 'ua-ring'), words);
    b.addEventListener('click', () => onPick(mode));
    b.addEventListener('dblclick', () => onGo());
    return b;
  }

  function paintRows(overlay, picked, bodyOf) {
    overlay.querySelectorAll('.ua-card').forEach((b) => {
      const on = b.dataset.mode === picked;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.querySelector('.ua-body').textContent = bodyOf(b.dataset.mode);
    });
  }

  // Bit beside the title, saying hello once the splash has gone.
  function meetBit(host) {
    if (!window.BitApp || typeof window.BitApp.mount !== 'function') return null;
    const hold = window.BitApp.TILE_HOLD.filter((name) => name !== 'overlay-frozen');
    const bit = window.BitApp.mount(host, { mood: 'idle', fidgets: true, calm: true, label: 'Bit', hold });
    if (bit && window.BootSplash) window.BootSplash.whenGone(() => { if (host.isConnected) bit.play('hello'); });
    return bit;
  }

  // Above the title: the dots (stepMark fills them).
  function stepDots() {
    const dots = el('p', 'ua-step');
    dots.setAttribute('role', 'img');
    return dots;
  }

  // Back, for the steps after the question: an arrow beside each step's own buttons
  // (js/usage-ask/steps.js hands it to them), named for screen readers and on hover.
  function backButton() {
    const back = el('button', 'ua-back');
    back.type = 'button';
    back.setAttribute('aria-label', tr('usage_ask_back', 'Back'));
    back.title = back.getAttribute('aria-label');
    return back;
  }

  // Where the person is, as dots: nothing to read, "Step 2 of 4" for a screen reader. A step
  // that turns out not to come (no egg, no key) is simply not reached: the run ends sooner.
  function stepMark(overlay, n, total) {
    const mark = overlay?.querySelector('.ua-step');
    if (!mark) return;
    mark.setAttribute('aria-label', tr('usage_ask_step', 'Step {n} of {total}').replace('{n}', String(n)).replace('{total}', String(total)));
    mark.replaceChildren(...Array.from({ length: total }, (_, i) => el('span', i < n - 1 ? 'is-done' : i === n - 1 ? 'is-on' : '')));
  }

  // The steps after the question: what it is used for, what this PC's hardware can do where some was
  // found (js/usage-ask/gear-step.js), then the key or the code for the phone. Bit is
  // met afterwards, in its own room at full screen (js/bit-companion/companion.js), where the egg hatches.
  const gearDue = () => window.UsageAskSteps?.gearDue() === true;
  const stepsAfter = (answer) => 1 + (gearDue() ? 1 : 0) + (keyDue(answer) || answer.phone ? 1 : 0);

  // The last step where Xenon lives over the desktop: the person presses the key that opens it.
  // Before anything moves: the dialog is still on the screen they answered on, and "Widgets
  // only" would trade this page for the driver page. "Dashboard only" has a window with
  // everything in it, so there the key is one step more before the first look (tips.js tells it later).
  function keyDue(answer) {
    const caps = window.__XENON_NATIVE_CAPS__ || {};
    return !answer.phone && answer.usage !== 'dashboard' && caps.menu === true && menuCombo() !== 'off';
  }

  function keyStep(overlay, answer, back) {
    const combo = menuCombo();
    if (!keyDue(answer) || !window.UsageAskKey) return Promise.resolve('');
    const mac = /Mac/i.test(navigator.platform || '');
    const format = (c) => (window.DeckShortcuts ? window.DeckShortcuts.formatShortcut(c, mac) : c);
    // The picture now shows the answer: its screens are no longer there to tap.
    const left = /** @type {HTMLElement} */ (overlay.querySelector('.ua-left'));
    left.inert = true;
    left.querySelector('.ua-hint').classList.remove('is-on');
    left.querySelector('.ua-place')?.classList.remove('is-on');
    return window.UsageAskKey.run(overlay.querySelector('.ua-right'), { tr, combo, format, back });
  }

  // The ways under "Continue" that are not one of the rows, in one short line: the phone
  // (with more than one screen; with one it has its own row) and the browser.
  function otherWays(onPhone, onBrowser) {
    const way = (cls, text, onClick) => {
      const b = el('button', 'ua-phone-go ' + cls, text);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    const phone = el('span', 'ua-phone');
    phone.append(way('ua-to-phone', tr('usage_ask_other_phone', 'on a phone'), onPhone), el('span', 'ua-or-sep', '·'));
    const line = el('p', 'ua-other', tr('usage_ask_other', 'Or the dashboard:'));
    line.append(' ', phone, way('ua-browser', tr('usage_ask_other_browser', 'in the browser'), onBrowser));
    return line;
  }

  // The dashboard in the browser (starter-presets/browser.js): the engine keeps the choice and
  // opens the tab. Where no browser opened, the dashboard stays in the app instead of nowhere:
  // the answer becomes "Dashboard only", the dialog melts into it and a toast says why.
  async function inBrowser(answer, close) {
    let opened = false;
    try {
      const res = await fetch(SERVER + '/api/starter/browser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      opened = (await res.json().catch(() => null))?.opened === true;
    } catch (e) {
      console.warn('[usage-ask] the browser choice did not reach the engine', e);
    }
    if (opened) return { answer, toDriver: leavesForDriver(answer) };
    await window.XenonMelt(close);
    window.XenonToast?.show({ type: 'warn', message: tr('usage_ask_browser_failed', 'The browser did not open: the dashboard stays here, in the app.'), duration: 8000 });
    return { answer: { ...answer, usage: 'dashboard', browser: false }, toDriver: false };
  }

  // "Both" puts two things on the screens: a tap places the one chosen here.
  function placeSwitch(onPick) {
    const box = el('div', 'ua-place');
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-label', tr('usage_ask_place_aria', 'What a tap places'));
    for (const [what, key, fallback] of [['dash', 'usage_ask_place_dash', 'Dashboard'], ['desk', 'usage_ask_place_desk', 'Widgets']]) {
      const b = el('button', 'ua-place-opt', tr(key, fallback));
      b.type = 'button';
      b.dataset.what = what;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => onPick(what));
      box.append(b);
    }
    return box;
  }

  // Which screen takes the dashboard (dash) and which the widgets (desk), as the person taps
  // them; '' for desk leaves the widgets to the plan. A screen tapped stays through a late list
  // of screens, unless it left. `what`: in "Both", what a tap places ('dash' or 'desk').
  function screenChoice() {
    const at = { dash: '', desk: '', what: 'dash', tapped: false };
    const placesDesk = (mode) => mode === 'widgets' || (mode === 'both' && at.what === 'desk');
    const deskOf = (list, mode) => plan().deskScreen(list, mode === 'both' ? at.dash : '', at.desk);
    return Object.assign(at, {
      deskOf,
      reset() { Object.assign(at, { desk: '', what: 'dash', tapped: false }); },
      read(list) {
        if (!at.tapped || !list.some((d) => d.id === at.dash)) at.dash = plan().dashScreen(list);
        if (!list.some((d) => d.id === at.desk)) at.desk = '';
      },
      tap(mode, list, id) {
        Object.assign(at, plan().tap({ mode, list, dash: at.dash, desk: at.desk, what: at.what, id }), { tapped: true });
      },
      tapLabel: (mode, name) => (placesDesk(mode) ? tr('usage_ask_screen_aria_desk', 'Put the widgets on {name}')
        : tr('usage_ask_screen_aria', 'Put the dashboard on {name}')).replace('{name}', name),
      // The picture, its hint and, in "Both", the switch between what a tap places.
      paint(overlay, picture, mode, list, movable) {
        const desking = placesDesk(mode);
        const hint = overlay.querySelector('.ua-hint');
        hint.classList.toggle('is-on', movable);
        hint.textContent = desking ? tr('usage_ask_screen_hint_desk', 'Tap a screen to put the widgets there.')
          : tr('usage_ask_screen_hint', 'Tap a screen to put the dashboard there.');
        const choice = overlay.querySelector('.ua-place');
        choice.classList.toggle('is-on', movable && mode === 'both');
        choice.querySelectorAll('button').forEach((b) => {
          const on = b.dataset.what === at.what;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        picture.paint({
          shows: plan().scene({ mode, list, dash: at.dash, desk: at.desk }),
          chosen: desking ? deskOf(list, mode) : at.dash,
          phoneOn: mode === plan().PHONE,
          movable,
          desk: plan().deskPick({ usage: mode }, null, plan().shownNow()),
        });
      },
    });
  }

  // "Widgets only" in the app's own window (the splash opens it with shell=main): saving the
  // mode trades this page for the small driver page, which the shell hides (layers-shell.js).
  function leavesForDriver(answer) {
    if (answer.usage !== 'widgets' || answer.phone) return false;
    try { return new URLSearchParams(window.location.search).get('shell') === 'main'; } catch { return false; }
  }

  // Back from the first step: the question's own nodes again.
  function putBack(overlay, question) {
    overlay.querySelector('.ua-right').replaceChildren(...question);
    overlay.querySelector('.ua-head h2').textContent = tr('usage_ask_title', 'How do you want to use Xenon?');
    /** @type {HTMLElement} */ (overlay.querySelector('.ua-left')).inert = false;
  }

  window.UsageAskPieces = {
    TITLE, plan, tr, el, current, displays, subLine, keyStep, leavesForDriver, placeSwitch,
    screenChoice, stepDots, backButton, stepMark, stepsAfter, gearDue, keyDue, otherWays, inBrowser,
    choiceRow, paintRows, meetBit, putBack,
  };
})();
